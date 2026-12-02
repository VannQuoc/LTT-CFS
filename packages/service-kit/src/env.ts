import { readFileSync } from 'node:fs';
import type { z } from 'zod';

type EnvField = {
  schema: z.ZodType;
  description: string;
  required: boolean;
  secret: boolean;
};

export type EnvSchema = Readonly<Record<string, EnvField>>;

type EnvValues<S extends EnvSchema> = {
  readonly [K in keyof S]:
    | z.output<S[K]['schema']>
    | (S[K]['required'] extends true ? never : undefined);
};

type EnvIssue = {
  name: string;
  reason: 'thiếu' | 'sai kiểu hoặc giá trị' | 'không đọc được file bí mật';
};

export class EnvError extends Error {
  readonly issues: readonly EnvIssue[];

  constructor(issues: readonly EnvIssue[]) {
    super(
      `Biến môi trường không hợp lệ: ${issues.map(({ name, reason }) => `${name} (${reason})`).join(', ')}`,
    );
    this.name = 'EnvError';
    this.issues = issues;
  }
}

export function envVariableName(name: string, field: EnvField) {
  return field.secret ? `${name}_FILE` : name;
}

export function defineEnv<const S extends EnvSchema>(schema: S) {
  const fields = Object.entries(schema);
  for (const [name, field] of fields) {
    if (
      !/^[A-Z][A-Z0-9_]*$/.test(name) ||
      name.endsWith('_FILE') ||
      !field.description.trim()
    ) {
      throw new Error(`Khai báo biến môi trường không hợp lệ: ${name}`);
    }
  }

  return {
    schema,
    read(
      source: Readonly<Record<string, string | undefined>> = process.env,
    ): EnvValues<S> {
      const values: Record<string, unknown> = Object.create(null);
      const issues: EnvIssue[] = [];
      for (const [name, field] of fields) {
        const variable = envVariableName(name, field);
        let input = Object.hasOwn(source, variable)
          ? source[variable]
          : undefined;
        if (input === undefined || input === '') {
          if (field.required) issues.push({ name: variable, reason: 'thiếu' });
          continue;
        }
        if (field.secret) {
          try {
            input = readFileSync(input, 'utf8').replace(/\r?\n$/, '');
          } catch {
            issues.push({
              name: variable,
              reason: 'không đọc được file bí mật',
            });
            continue;
          }
        }
        // Zod issues and exceptions may contain raw input or values from custom refinements.
        try {
          const result = field.schema.safeParse(input);
          if (result.success) {
            values[name] = result.data;
            continue;
          }
        } catch {
          // Report a fixed reason without attaching the unsafe exception.
        }
        issues.push({ name: variable, reason: 'sai kiểu hoặc giá trị' });
      }
      if (issues.length) throw new EnvError(issues);
      return Object.freeze(values) as EnvValues<S>;
    },
  };
}
