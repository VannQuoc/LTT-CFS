import { sql } from '@ltt/db-kit';

export const exportProjection = (user: string) => ({
  academic: sql`SELECT selection, grade, cohort, school_id, class_id FROM student_profiles WHERE user_id = ${user}`,
  profile: sql`
    SELECT id, handle, display_name, bio, school_id, status, created_at, updated_at
    FROM accounts
    WHERE user_id = ${user}
  `,
  profileSocialLinks: sql`
    SELECT l.platform, l.url, l.position, l.visible
    FROM profile_social_links l JOIN accounts a ON a.id = l.account_id
    WHERE a.user_id = ${user} ORDER BY l.position
  `,
  profileMedia: sql`
    SELECT m.avatar_media_id, m.banner_media_id
    FROM account_profile_media m JOIN accounts a ON a.id = m.account_id WHERE a.user_id = ${user}
  `,
  memberships: sql`
    SELECT group_id, status, joined_at, timeout_until
    FROM memberships
    WHERE user_id = ${user}
  `,
  follows: sql`
    SELECT account_id, status, created_at
    FROM follows
    WHERE follower_user_id = ${user}
  `,
  friendships: sql`
    SELECT CASE WHEN user_low = ${user} THEN user_high ELSE user_low END AS user_id, created_at
    FROM friendships
    WHERE user_low = ${user} OR user_high = ${user}
  `,
  blocks: sql`
    SELECT blocked_user_id, created_at
    FROM blocks
    WHERE blocker_user_id = ${user}
  `,
  mutes: sql`
    SELECT account_id, created_at
    FROM mutes
    WHERE muter_user_id = ${user}
  `,
  joinRequests: sql`
    SELECT group_id, status, created_at
    FROM join_requests
    WHERE user_id = ${user}
  `,
});
