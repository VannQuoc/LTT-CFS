#!/usr/bin/env node
// Kiểm tra toàn bộ bộ kit, dùng trong CI và trước khi mở PR có sửa kit:
//   node tools/agent-kit/check.mjs
// Gồm: luật skill, bản sao cho Claude khớp bản gốc, định dạng docs/ai, cấu hình MCP hai bên khớp nhau.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkAll } from './ai-docs.mjs';
import { repoRoot } from './lib/repo.mjs';
import { diffClaudeCopies, lintAll } from './skills.mjs';

const root = repoRoot();
const problems = [];
const warnings = [];

for (const r of lintAll(root)) {
  for (const e of r.errors) problems.push(`skill ${r.dir}/${r.name}: ${e}`);
  for (const w of r.warnings) warnings.push(`skill ${r.dir}/${r.name}: ${w}`);
}
for (const p of diffClaudeCopies(root)) problems.push(`bản sao Claude: ${p} (chạy: node tools/agent-kit/skills.mjs sync)`);
for (const p of checkAll(root)) problems.push(`docs/ai: ${p}`);

// Hai agent phải có cùng bộ MCP server.
const mcpJson = join(root, '.mcp.json');
const codexToml = join(root, '.codex/config.toml');
if (existsSync(mcpJson) && existsSync(codexToml)) {
  const claudeServers = Object.keys(JSON.parse(readFileSync(mcpJson, 'utf8')).mcpServers ?? {}).sort();
  const codexServers = [...readFileSync(codexToml, 'utf8').matchAll(/^\[mcp_servers\.([A-Za-z0-9_-]+)\]\s*$/gm)].map((m) => m[1]).sort();
  if (claudeServers.join(',') !== codexServers.join(',')) {
    problems.push(`MCP lệch nhau: .mcp.json có [${claudeServers}] còn .codex/config.toml có [${codexServers}].`);
  }
} else {
  problems.push('thiếu .mcp.json hoặc .codex/config.toml.');
}

// Chuỗi AGENTS.md của Codex có trần 32 KiB (project_doc_max_bytes mặc định).
const agents = join(root, 'AGENTS.md');
if (existsSync(agents)) {
  const size = Buffer.byteLength(readFileSync(agents, 'utf8'));
  if (size > 24 * 1024) problems.push(`AGENTS.md gốc ${size} byte; giữ dưới 24 KiB để cả chuỗi AGENTS.md dưới trần 32 KiB của Codex.`);
} else {
  problems.push('thiếu AGENTS.md.');
}
const claudeMd = join(root, 'CLAUDE.md');
if (!existsSync(claudeMd) || !readFileSync(claudeMd, 'utf8').startsWith('@AGENTS.md')) {
  problems.push('CLAUDE.md phải bắt đầu bằng dòng "@AGENTS.md" (Claude chỉ tự đọc AGENTS.md khi không có CLAUDE.md).');
}

for (const w of warnings) console.log(`cảnh báo  ${w}`);
for (const p of problems) console.log(`LỖI      ${p}`);
console.log(problems.length ? `Kit có ${problems.length} lỗi.` : 'Kit đạt.');
process.exitCode = problems.length ? 1 : 0;
