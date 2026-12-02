#!/usr/bin/env node
// Quản lý skill dùng chung giữa Codex và Claude Code.
//   node tools/agent-kit/skills.mjs lint    kiểm tra skill gốc trong .agents/skills theo luật chung
//   node tools/agent-kit/skills.mjs sync    sinh bản sao cho Claude vào .claude/skills
//   node tools/agent-kit/skills.mjs check   báo lỗi nếu bản sao lệch bản gốc (dùng trong CI)
// Bản gốc duy nhất là .agents/skills/<tên>/ (Codex đọc trực tiếp). Claude Code không đọc .agents/skills
// và repo không dùng symlink (Plan 1 §4.4 mục 4), nên bản cho Claude là bản sao có đánh dấu.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseFrontmatter, stringifyFrontmatter } from './lib/frontmatter.mjs';
import { listFiles, repoRoot } from './lib/repo.mjs';

export const SHARED_DIR = '.agents/skills';
export const CLAUDE_DIR = '.claude/skills';
export const OVERRIDES_FILE = 'tools/agent-kit/claude-overrides.json';
export const MARKER = (name) => `<!-- agent-kit: bản sinh tự động từ ${SHARED_DIR}/${name}/SKILL.md. Sửa ở bản gốc rồi chạy: node tools/agent-kit/skills.mjs sync -->`;
const MARKER_RE = /^<!-- agent-kit: bản sinh tự động từ \.agents\/skills\/([a-z0-9-]+)\/SKILL\.md\./m;

const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHARED_KEYS = new Set(['name', 'description', 'metadata']);
// Trường chỉ Claude hiểu: được phép trong claude-overrides.json, cấm trong skill dùng chung.
const CLAUDE_ONLY_KEYS = new Set([
  'disable-model-invocation', 'user-invocable', 'allowed-tools', 'disallowed-tools', 'when_to_use',
  'argument-hint', 'arguments', 'model', 'effort', 'context', 'agent', 'background', 'hooks', 'paths', 'shell',
]);
const MAX_LINES = 500;
const MAX_DESC = 1024;
const SOFT_DESC = 500;
const CODEX_ONLY_FILES = new Set(['agents/openai.yaml']);

function skillNames(root, dir) {
  const base = join(root, dir);
  if (!existsSync(base)) return [];
  const names = new Set(listFiles(base).filter((f) => f.endsWith('/SKILL.md') && f.split('/').length === 2).map((f) => f.split('/')[0]));
  return [...names].sort();
}

/** Kiểm tra một skill gốc; trả về danh sách lỗi và cảnh báo. */
export function lintSkill(root, name, { dir = SHARED_DIR, shared = true } = {}) {
  const errors = [];
  const warnings = [];
  const skillDir = join(root, dir, name);
  const files = listFiles(skillDir);
  if (!NAME_RE.test(name) || name.length > 64) errors.push(`Tên thư mục "${name}" phải là chữ thường, số, gạch nối, tối đa 64 ký tự.`);
  for (const f of files) {
    const buf = readFileSync(join(skillDir, f));
    if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) errors.push(`${f}: có BOM UTF-8; lưu lại không BOM.`);
    if (/\.(md|mjs|js|ts|json|ya?ml|txt|sh)$/.test(f) && buf.includes(13)) errors.push(`${f}: có ký tự CR; dùng xuống dòng LF.`);
  }
  const lower = new Map();
  for (const f of files) {
    const k = f.toLowerCase();
    if (lower.has(k)) errors.push(`"${f}" và "${lower.get(k)}" chỉ khác chữ hoa/thường (hỏng trên Windows).`);
    lower.set(k, f);
  }
  const text = readFileSync(join(skillDir, 'SKILL.md'), 'utf8');
  const { data, body, errors: fmErrors } = parseFrontmatter(text.replaceAll('\r\n', '\n'));
  errors.push(...fmErrors.map((e) => `SKILL.md: ${e}`));
  if (shared) {
    for (const key of Object.keys(data)) {
      if (CLAUDE_ONLY_KEYS.has(key)) errors.push(`SKILL.md: "${key}" là trường chỉ Claude hiểu; đưa vào ${OVERRIDES_FILE} thay vì skill dùng chung.`);
      else if (!SHARED_KEYS.has(key)) errors.push(`SKILL.md: trường "${key}" không thuộc tập dùng chung (name, description, metadata).`);
    }
    for (const f of files) {
      if (f.startsWith('agents/') && !CODEX_ONLY_FILES.has(f)) errors.push(`${f}: trong agents/ chỉ có openai.yaml (cấu hình riêng của Codex).`);
    }
  }
  if (typeof data.name !== 'string' || data.name === '') errors.push('SKILL.md: thiếu "name".');
  else if (data.name !== name) errors.push(`SKILL.md: name "${data.name}" phải trùng tên thư mục "${name}".`);
  if (typeof data.description !== 'string' || data.description.trim() === '') {
    errors.push('SKILL.md: thiếu "description".');
  } else {
    const desc = data.description.trim();
    if (desc.length > MAX_DESC) errors.push(`SKILL.md: description dài ${desc.length} ký tự, tối đa ${MAX_DESC}.`);
    else if (desc.length > SOFT_DESC) warnings.push(`SKILL.md: description dài ${desc.length} ký tự; nên dưới ${SOFT_DESC} vì danh mục skill của Codex có trần token.`);
    if (/^(I|I'm|You|We|Tôi|Bạn|Mình|Chúng ta)\b/.test(desc)) errors.push('SKILL.md: description viết ở ngôi thứ ba ("Writes…", "Kiểm tra…"), không bắt đầu bằng I/You/Tôi/Bạn.');
    if (!/\b(when|use (it|this) (when|before|after)|khi)\b/i.test(desc)) warnings.push('SKILL.md: description nên nói rõ khi nào dùng (when… / khi…).');
  }
  const lines = text.split('\n').length;
  if (lines > MAX_LINES) errors.push(`SKILL.md dài ${lines} dòng, tối đa ${MAX_LINES}; chuyển phần tham khảo sang references/.`);
  const refs = new Set([...body.matchAll(/(?<![\w/.-])((?:references|scripts|assets)\/[\w./-]*[\w])/g)].map((m) => m[1]));
  for (const ref of refs) {
    if (!files.includes(ref) && !files.some((f) => f.startsWith(`${ref}/`))) errors.push(`SKILL.md nhắc tới "${ref}" nhưng file không tồn tại.`);
  }
  return { errors, warnings };
}

function loadOverrides(root) {
  const path = join(root, OVERRIDES_FILE);
  if (!existsSync(path)) return {};
  const json = JSON.parse(readFileSync(path, 'utf8'));
  const skills = json.skills ?? {};
  for (const [name, fields] of Object.entries(skills)) {
    for (const key of Object.keys(fields)) {
      if (!CLAUDE_ONLY_KEYS.has(key)) throw new Error(`${OVERRIDES_FILE}: "${name}.${key}" không phải trường riêng của Claude.`);
    }
  }
  return skills;
}

/** Nội dung mong đợi của bản sao cho Claude: Map<đường dẫn tương đối từ gốc repo, nội dung>. */
export function expectedClaudeFiles(root) {
  const overrides = loadOverrides(root);
  const out = new Map();
  for (const name of skillNames(root, SHARED_DIR)) {
    const src = join(root, SHARED_DIR, name);
    for (const f of listFiles(src)) {
      if (CODEX_ONLY_FILES.has(f)) continue;
      const target = `${CLAUDE_DIR}/${name}/${f}`;
      if (f === 'SKILL.md') {
        const { data, body } = parseFrontmatter(readFileSync(join(src, f), 'utf8'));
        const fm = { ...data, ...(overrides[name] ?? {}) };
        out.set(target, `${stringifyFrontmatter(fm)}${MARKER(name)}\n${body.startsWith('\n') ? '' : '\n'}${body}`);
      } else {
        out.set(target, readFileSync(join(src, f)));
      }
    }
  }
  for (const name of Object.keys(overrides)) {
    if (!out.has(`${CLAUDE_DIR}/${name}/SKILL.md`)) throw new Error(`${OVERRIDES_FILE}: không có skill "${name}" trong ${SHARED_DIR}.`);
  }
  return out;
}

/** Thư mục trong .claude/skills do script sinh (có dấu MARKER). Skill riêng của Claude không có dấu nên không bị đụng. */
function generatedClaudeSkills(root) {
  return skillNames(root, CLAUDE_DIR).filter((name) => {
    const text = readFileSync(join(root, CLAUDE_DIR, name, 'SKILL.md'), 'utf8');
    return MARKER_RE.test(text);
  });
}

export function diffClaudeCopies(root) {
  const expected = expectedClaudeFiles(root);
  const problems = [];
  const expectedSkills = new Set([...expected.keys()].map((p) => p.split('/')[2]));
  for (const [path, content] of expected) {
    const full = join(root, path);
    if (!existsSync(full)) {
      problems.push(`thiếu ${path}`);
      continue;
    }
    const actual = readFileSync(full);
    const want = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    if (!actual.equals(want)) problems.push(`lệch ${path}`);
  }
  for (const name of skillNames(root, CLAUDE_DIR)) {
    const generated = generatedClaudeSkills(root).includes(name);
    if (!expectedSkills.has(name)) {
      if (generated) problems.push(`thừa ${CLAUDE_DIR}/${name} (bản gốc đã bị xoá)`);
      continue;
    }
    if (!generated) problems.push(`${CLAUDE_DIR}/${name} trùng tên skill dùng chung nhưng không phải bản sinh tự động`);
    for (const f of listFiles(join(root, CLAUDE_DIR, name))) {
      if (!expected.has(`${CLAUDE_DIR}/${name}/${f}`)) problems.push(`thừa ${CLAUDE_DIR}/${name}/${f}`);
    }
  }
  return problems;
}

export function syncClaudeCopies(root) {
  const expected = expectedClaudeFiles(root);
  const expectedSkills = new Set([...expected.keys()].map((p) => p.split('/')[2]));
  for (const name of generatedClaudeSkills(root)) {
    rmSync(join(root, CLAUDE_DIR, name), { recursive: true, force: true });
  }
  for (const name of expectedSkills) {
    const dir = join(root, CLAUDE_DIR, name);
    if (existsSync(join(dir, 'SKILL.md'))) {
      throw new Error(`${CLAUDE_DIR}/${name} là skill riêng của Claude trùng tên skill dùng chung; đổi tên một trong hai.`);
    }
  }
  for (const [path, content] of expected) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return expectedSkills.size;
}

export function lintAll(root) {
  const results = [];
  for (const name of skillNames(root, SHARED_DIR)) results.push({ name, dir: SHARED_DIR, ...lintSkill(root, name) });
  const generated = new Set(generatedClaudeSkills(root));
  for (const name of skillNames(root, CLAUDE_DIR)) {
    if (!generated.has(name)) results.push({ name, dir: CLAUDE_DIR, ...lintSkill(root, name, { dir: CLAUDE_DIR, shared: false }) });
  }
  return results;
}

function main(argv) {
  const cmd = argv[2] ?? 'check';
  const root = repoRoot();
  if (cmd === 'lint') {
    const results = lintAll(root);
    let failed = false;
    for (const r of results) {
      for (const w of r.warnings) console.log(`cảnh báo  ${r.dir}/${r.name}: ${w}`);
      for (const e of r.errors) {
        console.log(`LỖI      ${r.dir}/${r.name}: ${e}`);
        failed = true;
      }
    }
    console.log(`${results.length} skill đã kiểm tra${failed ? ', có lỗi' : ', đạt'}.`);
    return failed ? 1 : 0;
  }
  if (cmd === 'sync') {
    const n = syncClaudeCopies(root);
    console.log(`Đã sinh ${n} skill vào ${CLAUDE_DIR}.`);
    return 0;
  }
  if (cmd === 'check') {
    const problems = diffClaudeCopies(root);
    if (problems.length) {
      for (const p of problems) console.log(`LỖI      ${p}`);
      console.log(`Bản sao cho Claude lệch bản gốc. Chạy: node tools/agent-kit/skills.mjs sync`);
      return 1;
    }
    console.log(`Bản sao trong ${CLAUDE_DIR} khớp ${SHARED_DIR}.`);
    return 0;
  }
  console.error('Dùng: node tools/agent-kit/skills.mjs <lint|sync|check>');
  return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv);
}
