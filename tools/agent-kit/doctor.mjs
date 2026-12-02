#!/usr/bin/env node
// Kiểm tra máy đã sẵn sàng cho bộ kit chưa. Chỉ đọc và báo, không cài gì, không sửa cấu hình, không in bí mật.
//   node tools/agent-kit/doctor.mjs           in bảng trạng thái
//   node tools/agent-kit/doctor.mjs --strict  thoát mã 1 nếu thiếu mục bắt buộc

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { checkAll } from './ai-docs.mjs';
import { git, repoRoot } from './lib/repo.mjs';
import { PINNED } from './mcp-launch.mjs';
import { diffClaudeCopies, lintAll } from './skills.mjs';

const root = repoRoot();
const rows = [];
const add = (status, item, detail) => rows.push({ status, item, detail });

function version(cmd, args = ['--version']) {
  // Windows: claude/codex/uv là file .cmd nên phải qua shell; ghép thành một chuỗi (tham số là hằng số)
  // để không truyền mảng args kèm shell: true (Node 24+ cảnh báo DEP0190).
  const opts = { encoding: 'utf8', timeout: 20000 };
  const r = process.platform === 'win32'
    ? spawnSync([cmd, ...args].join(' '), { ...opts, shell: true })
    : spawnSync(cmd, args, opts);
  if (r.error || r.status !== 0) return null;
  return (r.stdout || r.stderr).trim().split('\n')[0];
}

// Công cụ
const nodeMajor = Number(process.versions.node.split('.')[0]);
add(nodeMajor >= 22 ? 'OK' : 'THIẾU', 'node', `v${process.versions.node}${nodeMajor >= 22 ? '' : ' (cần 22 trở lên)'}`);
add(version('git') ? 'OK' : 'THIẾU', 'git', version('git') ?? 'chưa cài');
for (const [cmd, hint] of [
  ['claude', 'Claude Code: https://code.claude.com/docs'],
  ['codex', 'Codex CLI: npm install -g @openai/codex'],
]) {
  const v = version(cmd);
  add(v ? 'OK' : 'TUỲ', cmd, v ?? `chưa cài (${hint})`);
}
const uv = version('uv');
add(uv ? 'OK' : 'THIẾU', 'uv (cho Serena, Postgres MCP)', uv ?? 'chưa cài: https://docs.astral.sh/uv/getting-started/installation/');
const serena = version('serena');
const serenaWant = PINNED.serena.version;
const serenaInstall = `uv tool install -p 3.13 serena-agent==${serenaWant}`;
if (!serena) add('THIẾU', 'serena', `chưa cài: ${serenaInstall}`);
else if (!serena.includes(serenaWant)) add('NÊN', 'serena', `${serena}, repo ghim ${serenaWant}: ${serenaInstall} --force`);
else add('OK', 'serena', serena);

// Biến môi trường (chỉ báo có hay không)
add(process.env.CONTEXT7_API_KEY ? 'OK' : 'THIẾU', 'CONTEXT7_API_KEY', process.env.CONTEXT7_API_KEY ? 'đã đặt' : 'chưa đặt (tạo khoá miễn phí ở context7.com/dashboard)');
add(process.env.LTT_AGENT_DATABASE_URI ? 'OK' : 'TUỲ', 'LTT_AGENT_DATABASE_URI', process.env.LTT_AGENT_DATABASE_URI ? 'đã đặt' : 'chưa đặt (chỉ cần khi dùng Postgres MCP với DB dev, từ P0)');

// Codex: dự án đã trusted chưa (đọc config người dùng, không sửa)
const codexHome = process.env.CODEX_HOME || join(homedir(), '.codex');
const codexCfg = join(codexHome, 'config.toml');
if (existsSync(codexCfg)) {
  const text = readFileSync(codexCfg, 'utf8');
  const norm = (p) => p.replaceAll('\\\\', '/').replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
  const target = norm(root);
  let trusted = false;
  for (const m of text.matchAll(/^\[projects\.(?:"([^"]+)"|'([^']+)')\]\s*\n((?:(?!\[)[^\n]*\n?)*)/gm)) {
    if (norm(m[1] ?? m[2]) === target && /trust_level\s*=\s*"trusted"/.test(m[3])) trusted = true;
  }
  add(trusted ? 'OK' : 'THIẾU', 'Codex trust repo này', trusted ? 'đã trusted' : 'chưa: mở `codex` trong thư mục repo và chọn trust (không trust thì Codex bỏ qua AGENTS.md, .codex/config.toml, hook)');
} else {
  add('TUỲ', 'Codex trust repo này', `không thấy ${codexCfg}`);
}

// Git
add(git(['config', '--get', 'merge.ltt-ai-docs.driver'], root) ? 'OK' : 'NÊN', 'merge driver docs/ai', git(['config', '--get', 'merge.ltt-ai-docs.driver'], root) ? 'đã đăng ký' : 'chạy: node tools/agent-kit/ai-docs.mjs install-driver');

// Nội dung kit
const lintErrors = lintAll(root).flatMap((r) => r.errors.map((e) => `${r.dir}/${r.name}: ${e}`));
add(lintErrors.length ? 'LỖI' : 'OK', 'skill đúng luật', lintErrors.length ? `${lintErrors.length} lỗi: node tools/agent-kit/skills.mjs lint` : 'đạt');
const drift = diffClaudeCopies(root);
add(drift.length ? 'LỖI' : 'OK', 'bản sao skill cho Claude', drift.length ? `lệch ${drift.length} chỗ: node tools/agent-kit/skills.mjs sync` : 'khớp');
const docs = checkAll(root);
add(docs.length ? 'LỖI' : 'OK', 'docs/ai đúng định dạng', docs.length ? `${docs.length} lỗi: node tools/agent-kit/ai-docs.mjs check` : 'đạt');

const width = Math.max(...rows.map((r) => r.item.length));
for (const r of rows) console.log(`${r.status.padEnd(6)} ${r.item.padEnd(width)}  ${r.detail}`);
console.log('\nOK: sẵn sàng · THIẾU: cần để kit chạy đủ · NÊN: khuyến nghị · TUỲ: chỉ cần trong một số trường hợp · LỖI: nội dung kit sai');
const strictFail = rows.some((r) => r.status === 'THIẾU' || r.status === 'LỖI');
process.exitCode = process.argv.includes('--strict') && strictFail ? 1 : 0;
