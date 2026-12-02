import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tempRepo, writeFiles } from './helpers.mjs';

const HOOKS = fileURLToPath(new URL('../hooks.mjs', import.meta.url));
const AI = {
  'docs/ai/CONTEXT.md': '# CONTEXT\n',
  'docs/ai/ACTIVE_TASK.md': '# ACTIVE\n\n## main\n- **Issue**: #1\n- **Agent**: claude\n- **Trạng thái**: đang làm\n- **Mục tiêu**: m\n- **Còn lại**: r\n- **Lệnh tiếp tục**: l\n- **Cập nhật**: 2026-12-02 10:00 +07:00\n',
  'docs/ai/WORKLOG.md': '# WORKLOG\n',
  'docs/ai/DECISIONS.md': '# DECISIONS\n',
};

function hook(cwd, event, input, env = {}) {
  const out = execFileSync(process.execPath, [HOOKS, event, '--agent', 'codex'], {
    cwd, input: JSON.stringify({ cwd, ...input }), encoding: 'utf8', env: { ...process.env, AGENT_KIT_STOP: '', ...env },
  });
  return out.trim() ? JSON.parse(out) : null;
}

test('session-start nạp lời nhắc handoff-start và mục ACTIVE_TASK của nhánh', () => {
  const root = tempRepo(AI);
  const r = hook(root, 'session-start', { session_id: `s-${Date.now()}`, source: 'startup' });
  assert.equal(r.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(r.hookSpecificOutput.additionalContext, /\$handoff-start/);
  assert.match(r.hookSpecificOutput.additionalContext, /## main/);
});

test('stop: không đổi gì thì không chặn; đổi code chưa ghi docs/ai thì chặn đúng một lần', () => {
  const root = tempRepo(AI);
  const sid = `s-${Date.now()}-stop`;
  hook(root, 'session-start', { session_id: sid });
  assert.equal(hook(root, 'stop', { session_id: sid, stop_hook_active: false }), null);
  writeFiles(root, { 'src/a.ts': 'export const a = 1;\n' });
  const first = hook(root, 'stop', { session_id: sid, stop_hook_active: false });
  assert.equal(first.decision, 'block');
  assert.match(first.reason, /\$handoff-end/);
  assert.equal(hook(root, 'stop', { session_id: sid, stop_hook_active: false }), null);
});

test('stop: đã cập nhật WORKLOG và ACTIVE_TASK thì không chặn; stop_hook_active hoặc AGENT_KIT_STOP=off thì không chặn', () => {
  const root = tempRepo(AI);
  const sid = `s-${Date.now()}-ok`;
  hook(root, 'session-start', { session_id: sid });
  writeFiles(root, { 'src/a.ts': 'x\n' });
  assert.equal(hook(root, 'stop', { session_id: `${sid}-x`, stop_hook_active: true }), null);
  assert.equal(hook(root, 'stop', { session_id: `${sid}-y` }, { AGENT_KIT_STOP: 'off' }), null);
  writeFiles(root, { 'docs/ai/WORKLOG.md': '# WORKLOG\n\nđã ghi\n', 'docs/ai/ACTIVE_TASK.md': `${AI['docs/ai/ACTIVE_TASK.md']}\n` });
  assert.equal(hook(root, 'stop', { session_id: sid }), null);
});

test('stop: file đã bẩn sẵn trước phiên không tính, trừ khi phiên sửa thêm', () => {
  const root = tempRepo({ ...AI, 'src/old.ts': 'a\n' });
  writeFiles(root, { 'src/old.ts': 'b\n', 'notes/draft.md': 'nháp\n' });
  const sid = `s-${Date.now()}-predirty`;
  hook(root, 'session-start', { session_id: sid });
  assert.equal(hook(root, 'stop', { session_id: sid }), null);
  writeFiles(root, { 'src/old.ts': 'c\n' });
  const r = hook(root, 'stop', { session_id: sid });
  assert.equal(r.decision, 'block');
  assert.match(r.reason, /src\/old\.ts/);
  assert.doesNotMatch(r.reason, /notes\/draft\.md/);
});

test('hook không làm hỏng phiên khi stdin rỗng hoặc ngoài repo git', () => {
  const out = execFileSync(process.execPath, [HOOKS, 'stop', '--agent', 'claude'], { cwd: join(fileURLToPath(new URL('.', import.meta.url))), input: '', encoding: 'utf8' });
  assert.equal(typeof out, 'string');
});
