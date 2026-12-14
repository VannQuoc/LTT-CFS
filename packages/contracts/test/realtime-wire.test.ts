import { expect, it } from 'vitest';
import { internalRoutes } from '../src/internal-routes.js';
import {
  realtimeEventAudienceRoute,
  realtimePresenceRoute,
  realtimeRoutes,
  realtimeTypingAudienceRoute,
} from '../src/realtime-wire.js';

it('khai báo quyền Gateway và giới hạn tuyến audience cho Realtime', () => {
  for (const route of Object.values(realtimeRoutes)) {
    expect(route.permission).toBe('OWN_SESSION');
    expect(internalRoutes.allows(route.target, route, 'gateway')).toBe(true);
  }
  for (const route of [
    realtimeEventAudienceRoute,
    realtimePresenceRoute,
    realtimeTypingAudienceRoute,
  ]) {
    expect(route.permission).toBe('SERVICE');
    expect(internalRoutes.allows(route.target, route, 'gateway')).toBe(false);
    expect(internalRoutes.allows(route.target, route, 'realtime')).toBe(true);
  }
});
