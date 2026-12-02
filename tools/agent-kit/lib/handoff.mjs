import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FILES, kinds } from '../ai-docs.mjs';
import { splitSections } from './sections.mjs';
import { git } from './repo.mjs';

const lines = (s) => (s ? s.split('\n').filter(Boolean) : []);

/** Trạng thái phiên lưu ngoài repo (thư mục tạm của máy), theo repo + session. */
function statePath(root, sessionId) {
  const key = createHash('sha1').update(`${root}\0${sessionId || 'no-session'}`).digest('hex').slice(0, 16);
  return join(tmpdir(), 'ltt-agent-kit', `${key}.json`);
}

export function loadState(root, sessionId) {
  try {
    return JSON.parse(readFileSync(statePath(root, sessionId), 'utf8'));
  } catch {
    return null;
  }
}

export function saveState(root, sessionId, state) {
  const p = statePath(root, sessionId);
  mkdirSync(join(tmpdir(), 'ltt-agent-kit'), { recursive: true });
  writeFileSync(p, JSON.stringify(state));
}

/** Dấu vân tay nội dung một file trong repo; file không còn thì là 'missing'. */
function fingerprint(root, file) {
  try {
    return createHash('sha1').update(readFileSync(join(root, file))).digest('hex');
  } catch {
    return 'missing';
  }
}

/** File đang khác HEAD (đã sửa, staged, chưa track) so với base. */
function dirtyFiles(root, base) {
  const tracked = lines(git(['diff', '--name-only', base], root));
  const untracked = lines(git(['ls-files', '--others', '--exclude-standard'], root));
  return [...new Set([...tracked, ...untracked])];
}

/**
 * Ghi mốc đầu phiên: commit hiện tại và dấu vân tay các file đã bẩn sẵn.
 * File bẩn sẵn chỉ tính là việc của phiên này nếu nội dung đổi thêm trong phiên.
 */
export function startState(root) {
  const preDirty = {};
  for (const f of dirtyFiles(root, 'HEAD')) preDirty[f] = fingerprint(root, f);
  return { startSha: git(['rev-parse', 'HEAD'], root), preDirty, remindedAt: null };
}

/**
 * Những gì phiên này đã đổi và docs/ai đã được cập nhật chưa.
 * Tính từ mốc đầu phiên (gồm commit mới, thay đổi staged, chưa staged, file mới), bỏ file bẩn sẵn mà nội dung không đổi;
 * không có mốc thì so với HEAD.
 */
export function handoffStatus(root, state) {
  const base = state?.startSha && git(['cat-file', '-e', `${state.startSha}^{commit}`], root) !== null ? state.startSha : 'HEAD';
  const pre = state?.preDirty ?? {};
  const changed = dirtyFiles(root, base)
    .filter((f) => !(f in pre) || pre[f] !== fingerprint(root, f))
    .sort();
  const code = changed.filter((f) => !f.startsWith('docs/ai/'));
  return {
    branch: git(['rev-parse', '--abbrev-ref', 'HEAD'], root) ?? '(không rõ)',
    base,
    changed,
    code,
    worklogUpdated: changed.includes(FILES.worklog),
    activeUpdated: changed.includes(FILES.active),
    needsHandoff: code.length > 0 && !(changed.includes(FILES.worklog) && changed.includes(FILES.active)),
  };
}

/** Mục của nhánh hiện tại trong ACTIVE_TASK.md (tối đa maxLines dòng), hoặc null. */
export function activeSection(root, branch, maxLines = 20) {
  const path = join(root, FILES.active);
  if (!existsSync(path)) return null;
  const { sections } = splitSections(readFileSync(path, 'utf8'), kinds.active.keyOf);
  const s = sections.find((x) => x.key === branch);
  if (!s) return null;
  return s.text.split('\n').slice(0, maxLines).join('\n');
}

/** n entry mới nhất của WORKLOG.md. */
export function latestWorklog(root, n = 3) {
  const path = join(root, FILES.worklog);
  if (!existsSync(path)) return [];
  return splitSections(readFileSync(path, 'utf8'), kinds.worklog.keyOf).sections.slice(0, n).map((s) => s.text);
}

/** Tiêu đề các quyết định trong DECISIONS.md. */
export function decisionTitles(root) {
  const path = join(root, FILES.decisions);
  if (!existsSync(path)) return [];
  return splitSections(readFileSync(path, 'utf8'), kinds.decisions.keyOf).sections.map((s) => s.heading);
}
