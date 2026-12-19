import { campusRoutes } from './campus-wire.js';
import { timetableRoutes, campusClassesRoute } from './timetable-wire.js';
import {
  schoolNewsRoutes,
  schoolNewsAccountRoute,
} from './school-news-wire.js';
import { basemapRoutes } from './basemap-wire.js';
import {
  postOptionsRoute,
  storyDirectMessageRoute,
  storyRoutes,
  storyProfilesRoute,
  storyMediaTypesRoute,
} from './story-wire.js';
import {
  realtimeEventAudienceRoute,
  realtimeRoutes,
  realtimeTypingAudienceRoute,
} from './realtime-wire.js';
import {
  messagingNotificationRecipients,
  messagingRoutes,
} from './messaging-wire.js';
import { mediaRoutes, mediaServiceRoutes } from './media-wire.js';
import {
  moderationContentRoutes,
  messagingModerationRoutes,
  campusModerationRoutes,
  moderationRoutes,
} from './moderation-wire.js';
import {
  appealNotificationRoute,
  contentNotificationRoute,
  moderationNotificationRoute,
  notificationRoutes,
} from './notification-wire.js';
import { settingsHttpRoutes } from './settings-api.js';
import { identityRoutes } from './identity-wire.js';
import { emailRoutes } from './email-wire.js';
import { communityRoutes } from './community-wire.js';
import { academicRoutes } from './academic-wire.js';
import { guestPlaceRoute } from './guest-wire.js';
import { p1Routes } from './p1-wire.js';

export type InternalRoute =
  | {
      readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      readonly path: `/internal/${string}`;
    }
  | { readonly subject: string };

export type InternalRouteDefinition = InternalRoute & {
  readonly target: string;
  readonly permission: string;
  readonly callers: readonly string[];
  readonly actAs?: boolean;
};

function routeKey(target: string, route: InternalRoute) {
  if ('subject' in route) return JSON.stringify([target, route.subject]);
  return JSON.stringify([target, route.method, route.path]);
}

export function defineInternalRoutes(
  definitions: readonly InternalRouteDefinition[],
) {
  const byRoute = new Map<string, InternalRouteDefinition>();
  const patterns = new Set<string>();
  for (const definition of definitions) {
    const pattern =
      'path' in definition
        ? {
            ...definition,
            path: definition.path.replace(
              /:[^/]+/gu,
              ':param',
            ) as typeof definition.path,
          }
        : definition;
    const key = routeKey(definition.target, pattern);
    if (patterns.has(key)) throw new Error(`Tuyến nội bộ trùng: ${key}`);
    patterns.add(key);
    const callers = [...new Set(definition.callers)];
    if (callers.length !== definition.callers.length)
      throw new Error(`Bên gọi nội bộ trùng: ${key}`);
    byRoute.set(
      routeKey(definition.target, definition),
      Object.freeze({ ...definition, callers: Object.freeze(callers) }),
    );
  }
  return Object.freeze({
    routes: Object.freeze([...byRoute.values()]),
    allows(target: string, route: InternalRoute, caller: string) {
      return (
        byRoute.get(routeKey(target, route))?.callers.includes(caller) ?? false
      );
    },
  });
}

export const internalRoutes = defineInternalRoutes([
  {
    target: 'sample',
    method: 'PUT',
    path: '/internal/v1/records/:id',
    permission: 'PLATFORM_ADMIN',
    callers: [],
  },
  ...settingsHttpRoutes.map(
    ({ method, path, target, permission, callers }) => ({
      method,
      path,
      target,
      permission,
      callers,
    }),
  ),
  ...identityRoutes.map((route) => ({ ...route, target: 'identity' })),
  ...Object.values(emailRoutes),
  ...Object.values(p1Routes),
  ...Object.values(communityRoutes),
  ...Object.values(academicRoutes),
  ...Object.values(campusRoutes),
  ...Object.values(messagingRoutes),
  ...Object.values(storyRoutes),
  ...Object.values(timetableRoutes),
  ...Object.values(schoolNewsRoutes),
  ...Object.values(basemapRoutes),
  schoolNewsAccountRoute,
  campusClassesRoute,
  postOptionsRoute,
  storyProfilesRoute,
  storyMediaTypesRoute,
  ...Object.values(messagingModerationRoutes),
  storyDirectMessageRoute,
  ...Object.values(realtimeRoutes),
  realtimeEventAudienceRoute,
  realtimeTypingAudienceRoute,
  messagingNotificationRecipients,
  guestPlaceRoute,
  ...Object.values(moderationContentRoutes),
  ...Object.values(campusModerationRoutes),
  contentNotificationRoute,
  appealNotificationRoute,
  moderationNotificationRoute,
  ...Object.values(notificationRoutes),
  ...Object.values(mediaRoutes),
  ...Object.values(mediaServiceRoutes),
  ...Object.values(moderationRoutes).map(
    ({ method, path, target, permission, callers }) => ({
      method,
      path,
      target,
      permission,
      callers,
    }),
  ),
]);
