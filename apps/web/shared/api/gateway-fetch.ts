import { useLocalFixtures } from '../config/env';

export const gatewayFetch: typeof fetch = async (input, init) => {
  if (useLocalFixtures && typeof window !== 'undefined') {
    const { fakeGateway } = await import('./p1-fixtures');
    return fakeGateway(input, init);
  }
  return fetch(input, init);
};
