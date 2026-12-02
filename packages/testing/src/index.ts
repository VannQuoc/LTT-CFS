export function deferred<T>() {
  return Promise.withResolvers<T>();
}
export * from './containers.js';
export * from './p0-fixture.js';
