import {
  appearancePreferences,
  defaultAppearance,
  p1Routes,
} from '@ltt/contracts';
import type { SessionActor } from '../../sessions/domain/session.js';
import {
  authorizedCaller,
  identityJson,
  p1FailureResponse as failure,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';
import type { PgPreferences } from '../infrastructure/pg-preferences.js';

export function createPreferencesHandler({
  preferences,
  verifyService,
  verifyAccess,
  allowed,
}: {
  preferences: PgPreferences;
  verifyService: VerifyService;
  verifyAccess(token: string): Promise<SessionActor | undefined>;
  allowed(): { accents: readonly string[]; fonts: readonly string[] };
}) {
  return async (request: Request, token: string, access: string) => {
    try {
      const route =
        request.method === 'PUT'
          ? p1Routes.updatePreferences
          : p1Routes.preferences;
      if (!(await authorizedCaller(verifyService, token, route)))
        return failure('p1.invalid_session');
      const actor = await verifyAccess(access);
      if (!actor) return failure('p1.invalid_session');

      if (route.method === 'GET') {
        const row = await preferences.read(actor);
        if (!row) return failure('p1.invalid_session');
        return identityJson(
          appearancePreferences.parse({
            appearance:
              row.appearance === null ? defaultAppearance : row.appearance,
          }),
        );
      }

      const input = appearancePreferences.safeParse(
        await request.json().catch(() => undefined),
      );
      if (!input.success) return failure('p1.invalid_request');
      const selected = input.data.appearance;
      const { accents, fonts } = allowed();
      if (!accents.includes(selected.accent) || !fonts.includes(selected.font))
        return failure('p1.invalid_request');
      const row = await preferences.save(actor, selected);
      return row
        ? identityJson(appearancePreferences.parse(row))
        : failure('p1.invalid_session');
    } catch {
      return failure('p1.unavailable');
    }
  };
}
