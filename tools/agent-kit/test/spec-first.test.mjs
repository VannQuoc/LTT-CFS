import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gitIn, tempRepo, writeFiles } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../../../.agents/skills/spec-first/scripts/verify-tests-unchanged.mjs', import.meta.url));
const run = (cwd, sha) => spawnSync(process.execPath, [SCRIPT, sha], { cwd, encoding: 'utf8' });

test('verify-tests-unchanged: đạt khi chỉ sửa code, lỗi khi sửa test của spec', () => {
  const root = tempRepo({ 'src/post.ts': 'export {}\n' });
  writeFiles(root, { 'src/__tests__/post.test.ts': 'test("a", () => {})\n' });
  gitIn(root, 'add', '-A');
  gitIn(root, 'commit', '-q', '-m', 'test: spec');
  const spec = gitIn(root, 'rev-parse', 'HEAD');
  writeFiles(root, { 'src/post.ts': 'export const post = 1;\n' });
  gitIn(root, 'commit', '-qam', 'feat: code');
  assert.equal(run(root, spec).status, 0);
  writeFiles(root, { 'src/__tests__/post.test.ts': 'test.skip("a", () => {})\n' });
  gitIn(root, 'commit', '-qam', 'lách test');
  const r = run(root, spec);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /post\.test\.ts/);
});
