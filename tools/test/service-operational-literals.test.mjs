import assert from 'node:assert/strict';
import test from 'node:test';
import { checkServiceOperationalLiterals } from '../service-operational-literals.mjs';

test('bắt literal vận hành ở service mới, gồm công tắc, định thời và SQL', () => {
  const path = 'services/future/src/worker.ts';
  const content = [
    'const batchSize = 25;',
    'const policy = { enabled: false };',
    'setTimeout(run, 1);',
    'db.execute(sql`SELECT id FROM records LIMIT 60`);',
    'db.execute(sql`SELECT make_interval(secs => 10)`);',
    'const safeBatch = settings.get("future.batchSize");',
  ].join('\n');
  const errors = checkServiceOperationalLiterals([[path, content]], {});
  assert.equal(errors.length, 5);
  assert.ok(
    errors.every((error, index) => error.startsWith(`${path}:${index + 1}:`)),
  );
});

test('ngoại lệ theo đường dẫn và số lần xuất hiện, kèm lý do', () => {
  const path = 'services/future/src/http.ts';
  const content = 'return reply.status(204);';
  const exceptions = {
    [path]: {
      reason: 'Mã trạng thái HTTP.',
      literals: { 'ReturnStatement: 204': 1 },
    },
  };
  assert.deepEqual(
    checkServiceOperationalLiterals([[path, content]], exceptions),
    [],
  );
  assert.equal(
    checkServiceOperationalLiterals([[path, content.repeat(2)]], exceptions)
      .length,
    1,
  );
  assert.equal(
    checkServiceOperationalLiterals([[path, '']], exceptions).length,
    1,
  );
});
