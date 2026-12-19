import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { academicState } from '@ltt/contracts';
import type { z } from 'zod';
import { AccountFailure } from '../application/accounts.js';
import type {
  ProfileMedia,
  PublicAccount,
  SocialLink,
} from '../application/accounts.js';

type Preferences = {
  visibility: 'public' | 'school' | 'followers';
  socialLinks: 'public' | 'signed_in' | 'self';
  schoolInfo?: 'self' | 'school' | 'public';
  cohort?: 'everyone' | 'school' | 'off';
};

export class PgProfiles {
  private readonly db: ServiceDatabase;
  private readonly preferences: (
    target: string,
  ) => Promise<Preferences | undefined>;
  private readonly showSocialLinks: () => boolean;

  private readonly academic:
    ((user: string) => Promise<z.infer<typeof academicState>>) | undefined;

  constructor(
    db: ServiceDatabase,
    preferences: (target: string) => Promise<Preferences | undefined>,
    showSocialLinks: () => boolean = () => true,
    academic?: (user: string) => Promise<z.infer<typeof academicState>>,
  ) {
    this.academic = academic;
    this.db = db;
    this.preferences = preferences;
    this.showSocialLinks = showSocialLinks;
  }

  async postTarget(key: string, viewer: string | null, byId = false) {
    const account = await this.read(key, viewer, byId);
    const [target] = await this.db.execute<{
      accountId: string;
      ownerId: string | null;
    }>(sql`
      SELECT id AS "accountId", user_id AS "ownerId"
      FROM accounts WHERE id = ${account.id} AND status = 'active'
    `);
    if (!target) throw new AccountFailure('p1.not_found');
    return target;
  }

  async read(key: string, viewer: string | null, byId = false) {
    const filter = byId ? sql`a.id = ${key}` : sql`a.handle = ${key}`;
    const [row] = await this.db.execute<
      PublicAccount &
        ProfileMedia & {
          owner: string | null;
          sameSchool: boolean;
          follows: boolean;
          socialLinks: SocialLink[];
        }
    >(sql`
      SELECT a.id, a.type, a.handle, a.display_name AS "displayName",
        a.bio, a.school_id AS "schoolId", a.user_id AS owner,
        media.avatar_media_id AS "avatarMediaId", media.banner_media_id AS "bannerMediaId",
        EXISTS (
          SELECT 1 FROM memberships owner_membership
          JOIN groups g ON g.id = owner_membership.group_id
          JOIN memberships viewer_membership ON viewer_membership.group_id = g.id
          WHERE g.type = 'school' AND g.status = 'active'
            AND owner_membership.user_id = a.user_id AND owner_membership.status = 'active'
            AND viewer_membership.user_id = ${viewer} AND viewer_membership.status = 'active'
        ) AS "sameSchool",
        EXISTS (
          SELECT 1 FROM follows WHERE account_id = a.id AND follower_user_id = ${viewer}
            AND status = 'active'
        ) AS follows,
        coalesce((
          SELECT jsonb_agg(jsonb_build_object('platform', l.platform, 'url', l.url, 'visible', l.visible)
            ORDER BY l.position)
          FROM profile_social_links l WHERE l.account_id = a.id
        ), '[]'::jsonb) AS "socialLinks"
      FROM accounts a LEFT JOIN account_profile_media media ON media.account_id = a.id
      WHERE ${filter} AND a.status = 'active'
        AND NOT EXISTS (
          SELECT 1 FROM blocks
          WHERE (blocker_user_id = a.user_id AND blocked_user_id = ${viewer})
            OR (blocker_user_id = ${viewer} AND blocked_user_id = a.user_id)
        )
    `);
    if (!row) throw new AccountFailure('p1.not_found');
    const { owner, sameSchool, follows, socialLinks, ...account } = row;
    if (owner !== null && owner === viewer)
      return { ...account, socialLinks, ...(await this.academic?.(owner)) };
    if (!owner && viewer) return account;
    const policy = owner && (await this.preferences(owner));
    if (
      !policy ||
      (policy.visibility !== 'public' &&
        !(policy.visibility === 'school' ? sameSchool : follows))
    )
      throw new AccountFailure('p1.not_found');
    const showLinks =
      this.showSocialLinks() &&
      (policy.socialLinks === 'public' ||
        (policy.socialLinks === 'signed_in' && viewer !== null));
    const academic =
      owner &&
      (policy.schoolInfo === 'public' ||
        (policy.schoolInfo === 'school' && sameSchool))
        ? await this.academic?.(owner)
        : undefined;
    const showCohort =
      policy.cohort === 'everyone' ||
      (policy.cohort === 'school' && sameSchool);
    return {
      ...account,
      schoolId: null,
      ...(academic && {
        class: academic.class,
        ...(showCohort && { grade: academic.grade, cohort: academic.cohort }),
      }),
      ...(showLinks && {
        socialLinks: socialLinks.filter((link) => link.visible),
      }),
    };
  }
}
