#!/usr/bin/env node
// Kiểm tra toàn bộ bộ kit, dùng trong CI và trước khi mở PR có sửa kit:
//   node tools/agent-kit/check.mjs
// Gồm: luật skill, bản sao cho Claude khớp bản gốc, định dạng docs/ai, cấu hình MCP hai bên khớp nhau.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkAll } from './ai-docs.mjs';
import { codexHookCommand, codexMcpArgs } from './lib/bootstrap.mjs';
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

// Lệnh của Codex phải tìm gốc repo (Codex chạy lệnh ở thư mục của phiên, có thể là thư mục con); xem lib/bootstrap.mjs.
const HOOK_EVENTS = { SessionStart: 'session-start', PostCompact: 'post-compact', PreCompact: 'pre-compact', Stop: 'stop' };
const codexHooks = join(root, '.codex/hooks.json');
if (existsSync(codexHooks)) {
  const hooks = JSON.parse(readFileSync(codexHooks, 'utf8')).hooks ?? {};
  for (const [name, event] of Object.entries(HOOK_EVENTS)) {
    const cmds = (hooks[name] ?? []).flatMap((g) => g.hooks ?? []).map((h) => h.command);
    if (!cmds.includes(codexHookCommand(event))) problems.push(`.codex/hooks.json: ${name} phải chạy đúng lệnh codexHookCommand('${event}') trong tools/agent-kit/lib/bootstrap.mjs.`);
  }
} else {
  problems.push('thiếu .codex/hooks.json.');
}
if (existsSync(codexToml)) {
  const toml = readFileSync(codexToml, 'utf8');
  for (const m of toml.matchAll(/^\[mcp_servers\.([A-Za-z0-9_-]+)\]\s*\n((?:(?!\[)[^\n]*\n?)*)/gm)) {
    const [, server, body] = m;
    if (!/^command\s*=\s*"node"\s*$/m.test(body)) continue; // server HTTP không có lệnh
    const line = body.match(/^args\s*=\s*(\[.*\])\s*$/m);
    let args = null;
    try { args = line && JSON.parse(line[1]); } catch { args = null; }
    if (JSON.stringify(args) !== JSON.stringify(codexMcpArgs(server))) problems.push(`.codex/config.toml: mcp_servers.${server}.args phải là codexMcpArgs('${server}') trong tools/agent-kit/lib/bootstrap.mjs.`);
  }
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
