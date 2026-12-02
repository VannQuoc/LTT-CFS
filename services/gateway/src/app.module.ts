import type { ServiceDefinition } from '@ltt/service-kit';

export const serviceName = 'gateway';

export function createGatewayService(): ServiceDefinition {
  return {
    routes() {},
    async initialize() {},
    async isReady() {
      return true;
    },
    async stop() {},
    async close() {},
  };
}
