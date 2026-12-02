#!/usr/bin/env node
// Khởi động MCP server qua stdio giống nhau trên Windows và Linux, với phiên bản ghim.
//   node tools/agent-kit/mcp-launch.mjs <serena|playwright|postgres> --client <claude|codex>
// Vì sao cần: trên Windows, `npx`/`uvx` là file .cmd nên agent phải bọc `cmd /c` mới chạy được, còn Linux thì không;
// một file cấu hình MCP dùng chung cho cả hai hệ điều hành thì gọi `node` (chạy được ở mọi nơi) rồi để script này lo phần còn lại.
// Phiên bản ghim ở đây; đổi phiên bản qua PR như đổi thư viện (Plan 5 §4.5).

import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const PINNED = {
  serena: { pkg: 'serena-agent', version: '2.1.0' },
  playwright: { pkg: '@playwright/mcp', version: '0.0.86' },
  postgres: { pkg: 'postgres-mcp', version: '0.3.0' },
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
// Tên role bắt buộc: chặn nối nhầm bằng tài khoản có quyền rộng (postgres, admin, chính chủ DB...).
// Restricted mode của Postgres MCP Pro vẫn đọc được mọi thứ role được cấp, nên quyền phải nằm ở role.
const AGENT_ROLE = /^agent_ro(_[a-z0-9_]+)?$/;

/** Chỉ cho Postgres MCP nối DB trên chính máy dev bằng role agent_ro; trả về thông báo lỗi hoặc null. */
export function checkDatabaseUri(uri) {
  if (!uri) return 'Chưa đặt LTT_AGENT_DATABASE_URI (chuỗi kết nối tới DB dev cục bộ, role chỉ đọc). Xem docs/process/mcp.md.';
  let url;
  try {
    url = new URL(uri);
  } catch {
    return 'LTT_AGENT_DATABASE_URI không phải URL hợp lệ (dạng postgresql://agent_ro:...@localhost:5432/<db>).';
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) return 'LTT_AGENT_DATABASE_URI phải bắt đầu bằng postgresql://';
  if (!LOCAL_HOSTS.has(url.hostname)) return `Postgres MCP chỉ được nối DB dev trên máy này (localhost); "${url.hostname}" bị từ chối. Không bao giờ trỏ vào staging hay production.`;
  const user = decodeURIComponent(url.username);
  if (!AGENT_ROLE.test(user)) return `Postgres MCP chỉ dùng role chỉ đọc tên agent_ro (hoặc agent_ro_<tên>); "${user || '(trống)'}" bị từ chối. Tạo role theo docs/process/mcp.md mục 3.`;
  return null;
}

export function commandFor(server, client, env = process.env) {
  if (server === 'serena') {
    const context = client === 'codex' ? 'codex' : 'claude-code';
    return { cmd: 'serena', args: ['start-mcp-server', `--context=${context}`, '--project-from-cwd'], hint: `Cài Serena: cài uv (https://docs.astral.sh/uv/) rồi chạy \`uv tool install -p 3.13 serena-agent==${PINNED.serena.version}\`.` };
  }
  if (server === 'playwright') {
    const { pkg, version } = PINNED.playwright;
    return { cmd: 'npx', args: ['-y', `${pkg}@${version}`], hint: 'Cần Node.js 20 trở lên (có sẵn npx).' };
  }
  if (server === 'postgres') {
    const problem = checkDatabaseUri(env.LTT_AGENT_DATABASE_URI);
    if (problem) return { error: problem };
    const { pkg, version } = PINNED.postgres;
    return {
      cmd: 'uvx',
      args: [`${pkg}==${version}`, '--access-mode=restricted'],
      env: { DATABASE_URI: env.LTT_AGENT_DATABASE_URI },
      hint: 'Cần uv (https://docs.astral.sh/uv/) để có lệnh uvx.',
    };
  }
  return { error: `Không biết MCP server "${server}". Có: serena, playwright, postgres.` };
}

function main(argv) {
  const server = argv[2];
  const client = argv.includes('--client') ? argv[argv.indexOf('--client') + 1] : 'claude';
  const spec = commandFor(server, client);
  if (spec.error) {
    process.stderr.write(`mcp-launch: ${spec.error}\n`);
    process.exit(1);
  }
  const isWin = process.platform === 'win32';
  // Windows: npx/uvx là .cmd, phải chạy qua shell. Tham số đều là hằng số không có khoảng trắng nên ghép chuỗi an toàn.
  const child = isWin
    ? spawn([spec.cmd, ...spec.args].join(' '), { stdio: 'inherit', shell: true, env: { ...process.env, ...spec.env } })
    : spawn(spec.cmd, spec.args, { stdio: 'inherit', env: { ...process.env, ...spec.env } });
  child.on('error', (err) => {
    process.stderr.write(`mcp-launch: không chạy được "${spec.cmd}" (${err.code ?? err.message}). ${spec.hint}\n`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv);
}
