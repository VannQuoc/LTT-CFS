import type { ServiceDefinition } from '@ltt/service-kit';
import { registerProxyRoutes } from './proxy-routes.js';
import type { GatewayProxy } from './proxy-routes.js';

export const serviceName = 'gateway';

export function createGatewayService(
  proxy: GatewayProxy & Omit<ServiceDefinition, 'routes'>,
): ServiceDefinition {
  return {
    ...proxy,
    routes(server) {
      registerProxyRoutes(server, proxy);
    },
  };
}
