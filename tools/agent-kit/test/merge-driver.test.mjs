import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkFile } from '../ai-docs.mjs';
import { gitIn, tempRepo, writeFiles } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../ai-docs.mjs', import.meta.url));
const pre = '# WORKLOG\n\n> mở đầu';
const entry = (stamp, agent, branch) => `## ${stamp} · ${agent} · ${branch}\n- **Task**: t\n- **Đã làm**: x\n- **Kiểm tra**: y\n- **Tiếp theo**: z`;
const doc = (...e) => `${[pre, ...e].join('\n\n')}\n`;

function setup() {
  const base = entry('2026-12-01 09:00 +07:00', 'claude', 'main');
  const root = tempRepo({
    // Giống .gitattributes của repo: ép LF để máy Windows (core.autocrlf=true) không đổi xuống dòng khi checkout.
    '.gitattributes': '* text=auto eol=lf\ndocs/ai/WORKLOG.md merge=ltt-ai-docs\n',
    'docs/ai/WORKLOG.md': doc(base),
  });
  gitIn(root, 'checkout', '-q', '-b', 'feat/a');
  writeFiles(root, { 'docs/ai/WORKLOG.md': doc(entry('2026-12-02 08:00 +07:00', 'codex', 'feat/a'), base) });
  gitIn(root, 'commit', '-qam', 'a');
  gitIn(root, 'checkout', '-q', 'main');
  gitIn(root, 'checkout', '-q', '-b', 'feat/b');
  writeFiles(root, { 'docs/ai/WORKLOG.md': doc(entry('2026-12-02 09:30 +07:00', 'claude', 'feat/b'), base) });
  gitIn(root, 'commit', '-qam', 'b');
  gitIn(root, 'checkout', '-q', 'main');
  gitIn(root, 'merge', '-q', 'feat/a');
  return root;
}

test('không có driver: rebase PR thứ hai xung đột, lệnh resolve gộp được và git add', () => {
  const root = setup();
  gitIn(root, 'checkout', '-q', 'feat/b');
  assert.notEqual(spawnSync('git', ['rebase', 'main'], { cwd: root }).status, 0);
  const r = spawnSync(process.execPath, [SCRIPT, 'resolve'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const merged = readFileSync(join(root, 'docs/ai/WORKLOG.md'), 'utf8');
  assert.deepEqual(checkFile('worklog', merged), []);
  assert.equal((merged.match(/^## /gm) ?? []).length, 3);
  execFileSync('git', ['-c', 'core.editor=true', 'rebase', '--continue'], { cwd: root, stdio: 'ignore' });
});

test('có driver: git tự gộp khi rebase, không dừng lại', () => {
  const root = setup();
  gitIn(root, 'config', 'merge.ltt-ai-docs.driver', `"${process.execPath}" "${SCRIPT}" merge-driver %O %A %B %P`);
  gitIn(root, 'checkout', '-q', 'feat/b');
  const r = spawnSync('git', ['rebase', 'main'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const merged = readFileSync(join(root, 'docs/ai/WORKLOG.md'), 'utf8');
  assert.deepEqual(checkFile('worklog', merged), []);
  assert.match(merged, /feat\/a[\s\S]*main/);
  assert.match(merged.split('\n').find((l) => l.startsWith('## ')), /feat\/b/);
});
