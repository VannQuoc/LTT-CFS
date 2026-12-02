import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFile, mergeText } from '../ai-docs.mjs';

const pre = '# WORKLOG\n\n> mở đầu';
const entry = (stamp, agent, branch, task = 'việc') =>
  `## ${stamp} · ${agent} · ${branch}\n- **Task**: ${task}\n- **Đã làm**: x\n- **Kiểm tra**: y\n- **Tiếp theo**: z`;
const doc = (...entries) => `${[pre, ...entries].join('\n\n')}\n`;

test('WORKLOG: entry mới ở trên thì đạt, sai thứ tự hoặc thiếu trường thì lỗi', () => {
  assert.deepEqual(checkFile('worklog', doc(entry('2026-12-02 10:00 +07:00', 'codex', 'b'), entry('2026-12-01 10:00 +07:00', 'claude', 'a'))), []);
  const wrongOrder = checkFile('worklog', doc(entry('2026-12-01 10:00 +07:00', 'claude', 'a'), entry('2026-12-02 10:00 +07:00', 'codex', 'b')));
  assert.ok(wrongOrder.some((e) => e.includes('mới hơn')));
  const missing = checkFile('worklog', doc('## 2026-12-02 10:00 +07:00 · codex · b\n- **Task**: x'));
  assert.ok(missing.some((e) => e.includes('Đã làm')));
  assert.ok(checkFile('worklog', doc('<<<<<<< HEAD')).some((e) => e.includes('xung đột')));
});

test('WORKLOG: hai nhánh cùng chèn entry lên đầu thì gộp đủ cả hai, sắp mới nhất trước', () => {
  const base = doc(entry('2026-12-01 09:00 +07:00', 'claude', 'main'));
  const ours = doc(entry('2026-12-02 08:00 +07:00', 'codex', 'feat/a'), entry('2026-12-01 09:00 +07:00', 'claude', 'main'));
  const theirs = doc(entry('2026-12-02 09:30 +07:00', 'claude', 'feat/b'), entry('2026-12-01 09:00 +07:00', 'claude', 'main'));
  const { merged, conflicts } = mergeText('worklog', base, ours, theirs);
  assert.deepEqual(conflicts, []);
  assert.deepEqual(checkFile('worklog', merged), []);
  const heads = merged.split('\n').filter((l) => l.startsWith('## '));
  assert.deepEqual(heads, [
    '## 2026-12-02 09:30 +07:00 · claude · feat/b',
    '## 2026-12-02 08:00 +07:00 · codex · feat/a',
    '## 2026-12-01 09:00 +07:00 · claude · main',
  ]);
});

const act = (branch, stamp, extra = '') =>
  `## ${branch}\n- **Issue**: #1\n- **Agent**: codex\n- **Trạng thái**: đang làm\n- **Mục tiêu**: m${extra}\n- **Còn lại**: r\n- **Lệnh tiếp tục**: l\n- **Cập nhật**: ${stamp}`;
const adoc = (...s) => `${['# ACTIVE_TASK', ...s].join('\n\n')}\n`;

test('ACTIVE_TASK: mỗi nhánh sửa mục riêng, một nhánh xoá mục của mình, gộp đúng', () => {
  const base = adoc(act('feat/a', '2026-12-01 10:00 +07:00'), act('feat/b', '2026-12-01 10:00 +07:00'));
  const ours = adoc(act('feat/a', '2026-12-02 10:00 +07:00', ' mới'), act('feat/b', '2026-12-01 10:00 +07:00'));
  const theirs = adoc(act('feat/a', '2026-12-01 10:00 +07:00'));
  const { merged, conflicts } = mergeText('active', base, ours, theirs);
  assert.deepEqual(conflicts, []);
  assert.match(merged, /m mới/);
  assert.doesNotMatch(merged, /## feat\/b/);
  assert.deepEqual(checkFile('active', merged), []);
});

test('ACTIVE_TASK: cùng một mục bị sửa ở hai phía thì lấy bản Cập nhật muộn hơn', () => {
  const base = adoc(act('feat/a', '2026-12-01 10:00 +07:00'));
  const ours = adoc(act('feat/a', '2026-12-02 10:00 +07:00', ' ours'));
  const theirs = adoc(act('feat/a', '2026-12-02 11:00 +07:00', ' theirs'));
  const { merged, conflicts } = mergeText('active', base, ours, theirs);
  assert.deepEqual(conflicts, []);
  assert.match(merged, /m theirs/);
});

test('ACTIVE_TASK: trạng thái hoặc agent sai giá trị thì lỗi', () => {
  const bad = adoc(act('feat/a', '2026-12-01 10:00 +07:00').replace('đang làm', 'xong rồi'));
  assert.ok(checkFile('active', bad).some((e) => e.includes('Trạng thái')));
});

test('phần mở đầu bị sửa khác nhau ở hai phía thì báo xung đột, không tự chọn', () => {
  const { conflicts } = mergeText('worklog', doc(), doc().replace('mở đầu', 'A'), doc().replace('mở đầu', 'B'));
  assert.equal(conflicts.length, 1);
});

test('DECISIONS: đủ trường thì đạt', () => {
  const d = '# D\n\n## D-001 · Tên\n- **Ngày**: 2026-12-02\n- **Quyết định**: q\n- **Vì sao**: v\n- **Đừng đảo ngược khi**: k\n- **Nguồn**: n\n';
  assert.deepEqual(checkFile('decisions', d), []);
  assert.ok(checkFile('decisions', d.replace('- **Nguồn**: n\n', '')).length);
});
