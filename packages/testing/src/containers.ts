import { GenericContainer, Wait } from 'testcontainers';

export function startNats() {
  return new GenericContainer('nats:2.12-alpine')
    .withCommand(['-js'])
    .withExposedPorts(4222)
    .withWaitStrategy(Wait.forLogMessage('Server is ready'))
    .start();
}

export function startPostgres(image = 'postgres:18') {
  return new GenericContainer(image)
    .withEnvironment({
      POSTGRES_USER: 'ltt',
      POSTGRES_PASSWORD: 'test-only',
      POSTGRES_DB: 'ltt',
    })
    .withExposedPorts(5432)
    .withWaitStrategy(
      Wait.forLogMessage('database system is ready to accept connections', 2),
    )
    .start();
}

export function startValkey() {
  return new GenericContainer('valkey/valkey:9-alpine')
    .withExposedPorts(6379)
    .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
    .start();
}

export function portOf(
  container: { getHost(): string; getMappedPort(port: number): number },
  port: number,
) {
  const name = container.getHost();
  const host = name.includes(':') && !name.startsWith('[') ? `[${name}]` : name;
  return `${host}:${container.getMappedPort(port)}`;
}
