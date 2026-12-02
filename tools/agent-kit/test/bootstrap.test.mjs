import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { codexMcpArgs } from '../lib/bootstrap.mjs';

// Chạy từ một thư mục con của repo, như khi mở Codex ở thư mục con.
const SUBDIR = fileURLToPath(new URL('.', import.meta.url));
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const isWin = process.platform === 'win32';
const hookCommands = () => Object.values(JSON.parse(readFileSync(join(ROOT, '.codex/hooks.json'), 'utf8')).hooks)
  .flatMap((groups) => groups.flatMap((g) => g.hooks.map((h) => h.command)));

function assertSessionStart(r, label) {
  assert.equal(r.status, 0, `${label}: ${r.stderr}`);
  const out = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart', label);
}

test('lệnh hook của Codex chạy được từ thư mục con qua shell của hệ điều hành', () => {
  const cmd = hookCommands().find((c) => c.includes(' session-start '));
  assert.ok(cmd, 'thiếu hook SessionStart trong .codex/hooks.json');
  const input = JSON.stringify({ session_id: `boot-${Date.now()}` });
  const env = { ...process.env, AGENT_KIT_STOP: 'off' };
  // shell: true là /bin/sh trên Linux, cmd.exe trên Windows.
  assertSessionStart(spawnSync(cmd, { cwd: SUBDIR, shell: true, input, encoding: 'utf8', env, timeout: 30000 }), isWin ? 'cmd' : 'sh');
  if (isWin) {
    const ps1 = join(mkdtempSync(join(tmpdir(), 'agent-kit-ps-')), 'hook.ps1');
    writeFileSync(ps1, `'${input}' | ${cmd}\n`);
    for (const ps of ['powershell', 'pwsh']) {
      const r = spawnSync(ps, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1], { cwd: SUBDIR, encoding: 'utf8', env, timeout: 60000 });
      if (r.error?.code === 'ENOENT') continue;
      assertSessionStart(r, ps);
    }
  }
});

test('tham số MCP của Codex nạp mcp-launch từ gốc repo khi chạy ở thư mục con', () => {
  const r = spawnSync(process.execPath, codexMcpArgs('khong-co'), { cwd: SUBDIR, encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Không biết MCP server "khong-co"/);
});
