#!/usr/bin/env node
// Kiểm tra và gộp bộ nhớ dự án trong docs/ai/ (CONTEXT, ACTIVE_TASK, WORKLOG, DECISIONS).
//   node tools/agent-kit/ai-docs.mjs check            kiểm tra định dạng (CI chạy lệnh này)
//   node tools/agent-kit/ai-docs.mjs archive          dời entry WORKLOG cũ (quá 30) sang docs/ai/worklog/YYYY-MM.md
//   node tools/agent-kit/ai-docs.mjs resolve          gộp tự động các file docs/ai đang xung đột (khi rebase/merge)
//   node tools/agent-kit/ai-docs.mjs install-driver   đăng ký merge driver cục bộ để git tự gộp, không dừng lại hỏi
//   node tools/agent-kit/ai-docs.mjs merge-driver %O %A %B %P   (git gọi, không chạy tay)
// Lý do: hai worktree cùng chèn entry lên đầu WORKLOG.md và cùng sửa ACTIVE_TASK.md thì PR sau luôn xung đột;
// GitHub không chạy merge driver, nên xung đột được gộp theo mục ở máy, có quy tắc rõ ràng.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { git, parseStamp, repoRoot } from './lib/repo.mjs';
import { hasConflictMarkers, joinSections, mergeSections, splitSections } from './lib/sections.mjs';

export const AI_DIR = 'docs/ai';
export const FILES = {
  context: `${AI_DIR}/CONTEXT.md`,
  active: `${AI_DIR}/ACTIVE_TASK.md`,
  worklog: `${AI_DIR}/WORKLOG.md`,
  decisions: `${AI_DIR}/DECISIONS.md`,
};
export const WORKLOG_MAX = 30;
const CONTEXT_MAX_LINES = 150;
const STAMP = '\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} [+-]\\d{2}:\\d{2}';
export const WORKLOG_HEAD = new RegExp(`^(${STAMP}) · (claude|codex|người) · (\\S+)$`);
const DECISION_HEAD = /^(D-\d{3}) · \S.*$/;
const ACTIVE_HEAD = /^(\S+)$/;
const STATUSES = ['đang làm', 'chờ review', 'bị chặn', 'tạm dừng'];

const WORKLOG_FIELDS = ['Task', 'Đã làm', 'Kiểm tra', 'Tiếp theo'];
const ACTIVE_FIELDS = ['Issue', 'Agent', 'Trạng thái', 'Mục tiêu', 'Còn lại', 'Lệnh tiếp tục', 'Cập nhật'];
const DECISION_FIELDS = ['Ngày', 'Quyết định', 'Vì sao', 'Đừng đảo ngược khi', 'Nguồn'];

function fields(text) {
  const out = new Map();
  for (const m of text.matchAll(/^- \*\*([^*]+)\*\*:[ \t]*(.*)$/gm)) out.set(m[1].trim(), m[2].trim());
  return out;
}

export const kinds = {
  worklog: {
    keyOf: (h) => h,
    order: (s) => [...s].sort((a, b) => (stampOf(b) ?? 0) - (stampOf(a) ?? 0)),
    resolveBoth: () => null,
  },
  active: {
    keyOf: (h) => h,
    order: (s) => [...s].sort((a, b) => a.key.localeCompare(b.key)),
    // Cùng một nhánh bị sửa ở hai phía: lấy bản có "Cập nhật" muộn hơn.
    resolveBoth: (a, b) => {
      const ta = parseStamp(fields(a.text).get('Cập nhật') ?? '');
      const tb = parseStamp(fields(b.text).get('Cập nhật') ?? '');
      if (ta === null || tb === null || ta === tb) return null;
      return ta > tb ? a : b;
    },
  },
  decisions: {
    keyOf: (h) => h.split(' · ')[0],
    order: (s) => [...s].sort((a, b) => a.key.localeCompare(b.key)),
    resolveBoth: () => null,
  },
};

function stampOf(section) {
  const m = WORKLOG_HEAD.exec(section.heading);
  return m ? parseStamp(m[1]) : null;
}

export function kindOfPath(path) {
  const p = path.replaceAll('\\', '/');
  if (p.endsWith(FILES.worklog)) return 'worklog';
  if (p.endsWith(FILES.active)) return 'active';
  if (p.endsWith(FILES.decisions)) return 'decisions';
  return null;
}

/** Kiểm tra định dạng một file docs/ai; trả về danh sách lỗi. */
export function checkFile(kind, text) {
  const errors = [];
  if (hasConflictMarkers(text)) errors.push('còn dấu xung đột git (<<<<<<< ======= >>>>>>>).');
  if (text.includes('\r')) errors.push('có ký tự CR; dùng xuống dòng LF.');
  if (kind === 'context') {
    const n = text.split('\n').length;
    if (n > CONTEXT_MAX_LINES) errors.push(`dài ${n} dòng, tối đa ${CONTEXT_MAX_LINES}; chi tiết để trong docs/plan hoặc docs/architecture.`);
    return errors;
  }
  const { sections } = splitSections(text, kinds[kind].keyOf);
  const seen = new Set();
  let prev = Infinity;
  sections.forEach((s, idx) => {
    if (seen.has(s.key)) errors.push(`mục "${s.key}" bị lặp.`);
    seen.add(s.key);
    const f = fields(s.text);
    if (kind === 'worklog') {
      const m = WORKLOG_HEAD.exec(s.heading);
      if (!m) {
        errors.push(`tiêu đề "## ${s.heading}" phải có dạng "## YYYY-MM-DD HH:MM +07:00 · claude|codex|người · <nhánh>".`);
        return;
      }
      const t = parseStamp(m[1]);
      if (t > prev) errors.push(`entry "${s.heading}" mới hơn entry đứng trên; entry mới nhất phải ở trên cùng.`);
      prev = t;
      for (const k of WORKLOG_FIELDS) if (!f.get(k)) errors.push(`entry "${s.heading}" thiếu "- **${k}**:".`);
      if (idx === WORKLOG_MAX) errors.push(`có hơn ${WORKLOG_MAX} entry; chạy: node tools/agent-kit/ai-docs.mjs archive`);
    } else if (kind === 'active') {
      if (!ACTIVE_HEAD.test(s.heading)) errors.push(`tiêu đề "## ${s.heading}" phải là đúng tên nhánh, không có khoảng trắng.`);
      for (const k of ACTIVE_FIELDS) if (!f.get(k)) errors.push(`mục "${s.heading}" thiếu "- **${k}**:".`);
      const st = f.get('Trạng thái');
      if (st && !STATUSES.includes(st)) errors.push(`mục "${s.heading}": Trạng thái phải là một trong: ${STATUSES.join(', ')}.`);
      const up = f.get('Cập nhật');
      if (up && parseStamp(up) === null) errors.push(`mục "${s.heading}": Cập nhật phải có dạng YYYY-MM-DD HH:MM +07:00.`);
      const ag = f.get('Agent');
      if (ag && !['claude', 'codex', 'người'].includes(ag)) errors.push(`mục "${s.heading}": Agent phải là claude, codex hoặc người.`);
    } else if (kind === 'decisions') {
      if (!DECISION_HEAD.test(s.heading)) errors.push(`tiêu đề "## ${s.heading}" phải có dạng "## D-001 · <tên quyết định>".`);
      for (const k of DECISION_FIELDS) if (!f.get(k)) errors.push(`quyết định "${s.heading}" thiếu "- **${k}**:".`);
    }
  });
  return errors;
}

export function checkAll(root) {
  const problems = [];
  for (const [kind, rel] of Object.entries(FILES)) {
    const path = join(root, rel);
    if (!existsSync(path)) {
      problems.push(`${rel}: thiếu file.`);
      continue;
    }
    for (const e of checkFile(kind, readFileSync(path, 'utf8'))) problems.push(`${rel}: ${e}`);
  }
  return problems;
}

export function mergeText(kind, base, ours, theirs) {
  return mergeSections({ base, ours, theirs }, kinds[kind]);
}

function archive(root) {
  const path = join(root, FILES.worklog);
  const doc = splitSections(readFileSync(path, 'utf8'), kinds.worklog.keyOf);
  if (doc.sections.length <= WORKLOG_MAX) return 0;
  const keep = doc.sections.slice(0, WORKLOG_MAX);
  const old = doc.sections.slice(WORKLOG_MAX);
  const byMonth = new Map();
  for (const s of old) {
    const month = WORKLOG_HEAD.exec(s.heading)?.[1].slice(0, 7) ?? 'khong-ro';
    if (!byMonth.has(month)) byMonth.set(month, []);
    byMonth.get(month).push(s);
  }
  mkdirSync(join(root, AI_DIR, 'worklog'), { recursive: true });
  for (const [month, sections] of byMonth) {
    const file = join(root, AI_DIR, 'worklog', `${month}.md`);
    const existing = existsSync(file)
      ? splitSections(readFileSync(file, 'utf8'), kinds.worklog.keyOf)
      : { preamble: `# Worklog lưu trữ ${month}\n\nEntry cũ dời từ docs/ai/WORKLOG.md, mới nhất ở trên.`, sections: [] };
    const merged = new Map(existing.sections.map((s) => [s.key, s]));
    for (const s of sections) merged.set(s.key, s);
    writeFileSync(file, joinSections({ preamble: existing.preamble, sections: kinds.worklog.order([...merged.values()]) }));
  }
  writeFileSync(path, joinSections({ preamble: doc.preamble, sections: keep }));
  return old.length;
}

function resolveConflicts(root) {
  const out = git(['diff', '--name-only', '--diff-filter=U'], root) ?? '';
  const files = out.split('\n').filter((f) => f && kindOfPath(f));
  const results = [];
  for (const rel of files) {
    const kind = kindOfPath(rel);
    const stage = (n) => git(['show', `:${n}:${rel}`], root) ?? '';
    const { merged, conflicts } = mergeText(kind, stage(1), stage(2), stage(3));
    if (conflicts.length) {
      results.push({ rel, ok: false, conflicts });
      continue;
    }
    writeFileSync(join(root, rel), merged);
    git(['add', '--', rel], root);
    results.push({ rel, ok: true, conflicts: [] });
  }
  return results;
}

function main(argv) {
  const cmd = argv[2] ?? 'check';
  const root = repoRoot();
  if (cmd === 'check') {
    const problems = checkAll(root);
    for (const p of problems) console.log(`LỖI      ${p}`);
    console.log(problems.length ? `docs/ai có ${problems.length} lỗi định dạng.` : 'docs/ai đúng định dạng.');
    return problems.length ? 1 : 0;
  }
  if (cmd === 'archive') {
    const n = archive(root);
    console.log(n ? `Đã dời ${n} entry cũ sang ${AI_DIR}/worklog/.` : `WORKLOG có không quá ${WORKLOG_MAX} entry, không cần dời.`);
    return 0;
  }
  if (cmd === 'resolve') {
    const results = resolveConflicts(root);
    if (!results.length) console.log('Không có file docs/ai nào đang xung đột.');
    for (const r of results) {
      if (r.ok) console.log(`Đã gộp và git add: ${r.rel}`);
      else console.log(`KHÔNG gộp tự động được ${r.rel}: ${r.conflicts.join(' ')} Sửa tay rồi chạy check.`);
    }
    return results.every((r) => r.ok) ? 0 : 1;
  }
  if (cmd === 'install-driver') {
    execFileSync('git', ['config', 'merge.ltt-ai-docs.name', 'Gộp docs/ai theo mục (tools/agent-kit/ai-docs.mjs)'], { cwd: root });
    execFileSync('git', ['config', 'merge.ltt-ai-docs.driver', 'node tools/agent-kit/ai-docs.mjs merge-driver %O %A %B %P'], { cwd: root });
    console.log('Đã đăng ký merge driver "ltt-ai-docs" cho repo này (.gitattributes đã trỏ docs/ai tới driver).');
    return 0;
  }
  if (cmd === 'merge-driver') {
    const [, , , basePath, oursPath, theirsPath, rel = ''] = argv;
    const kind = kindOfPath(rel);
    if (!kind) return fallbackMerge(oursPath, basePath, theirsPath);
    const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
    const { merged, conflicts } = mergeText(kind, read(basePath), read(oursPath), read(theirsPath));
    if (conflicts.length) {
      console.error(`ai-docs: không gộp tự động được ${rel}: ${conflicts.join(' ')}`);
      return fallbackMerge(oursPath, basePath, theirsPath);
    }
    writeFileSync(oursPath, merged);
    return 0;
  }
  console.error('Dùng: node tools/agent-kit/ai-docs.mjs <check|archive|resolve|install-driver>');
  return 2;
}

function fallbackMerge(ours, base, theirs) {
  try {
    execFileSync('git', ['merge-file', ours, base, theirs], { stdio: 'ignore' });
    return 0;
  } catch {
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv);
}
