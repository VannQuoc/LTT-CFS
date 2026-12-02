import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { renderEnvArtifacts } from '../packages/service-kit/dist/index.js';

const services = Object.create(null);
for (const argument of process.argv.slice(2)) {
  const separator = argument.indexOf('=');
  if (separator < 1) throw new Error('Dùng tên-service=đường/dẫn/env.ts.');
  const name = argument.slice(0, separator);
  if (!/^[a-z][a-z0-9-]*$/.test(name) || Object.hasOwn(services, name)) {
    throw new Error('Tên service không hợp lệ hoặc bị trùng.');
  }
  const { env } = await import(
    pathToFileURL(resolve(argument.slice(separator + 1))).href
  );
  if (!env?.schema) throw new Error(`Thiếu export env từ defineEnv: ${name}`);
  services[name] = env.schema;
}

const { envExample, envCatalog } = renderEnvArtifacts(services);
const docs = new URL('../docs/architecture/', import.meta.url);
mkdirSync(docs, { recursive: true });
writeFileSync(new URL('../.env.example', import.meta.url), envExample);
writeFileSync(new URL('env-catalog.md', docs), envCatalog);
