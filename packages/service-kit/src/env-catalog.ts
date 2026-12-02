import { z } from 'zod';
import { envVariableName } from './env.js';
import type { EnvSchema } from './env.js';

function oneLine(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

export function renderEnvArtifacts(
  services: Readonly<Record<string, EnvSchema>>,
) {
  const example = ['# Sinh tự động từ schema env.'];
  const catalog = [
    '# Danh mục biến môi trường',
    '',
    '<!-- Sinh tự động từ schema env. -->',
  ];
  const variables = new Set<string>();
  for (const service of Object.keys(services).sort()) {
    const schema = services[service];
    if (!schema) continue;
    example.push('', `# ${oneLine(service)}`);
    catalog.push('', `## ${oneLine(service)}`, '');
    for (const name of Object.keys(schema).sort()) {
      const field = schema[name];
      if (!field) continue;
      const variable = envVariableName(name, field);
      const description = oneLine(field.description);
      if (!variables.has(variable)) {
        const placeholder = field.secret
          ? `/run/secrets/${name.toLowerCase()}`
          : '';
        example.push(`# ${description}`, `${variable}=${placeholder}`);
        variables.add(variable);
      }
      const required = field.required ? 'bắt buộc' : 'tuỳ chọn';
      const secret = field.secret ? ', file bí mật' : '';
      const type = z.toJSONSchema(field.schema, {
        unrepresentable: 'any',
      }).type;
      catalog.push(
        `- \`${variable}\` (${required}${secret}) · ${type ?? 'schema tuỳ chỉnh'} · ${description}`,
      );
    }
  }
  return {
    envExample: `${example.join('\n')}\n`,
    envCatalog: `${catalog.join('\n')}\n`,
  };
}
