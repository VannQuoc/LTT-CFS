import { readFileSync, writeFileSync } from 'node:fs';
import { internalRoutes } from '../packages/contracts/dist/index.js';

const path = new URL('../docs/architecture/internal-calls.md', import.meta.url);
const rows = internalRoutes.routes.map((route) => {
  const endpoint =
    'subject' in route
      ? `NATS ${route.subject}`
      : `${route.method} ${route.path}`;
  const callers =
    route.callers.map((caller) => `\`${caller}\``).join(', ') || '—';
  return `| \`${route.target}\` | \`${endpoint}\` | \`${route.permission}\` | ${callers} |`;
});
const document = [
  '# Ma trận gọi nội bộ',
  '',
  '<!-- Sinh từ packages/contracts/src/internal-routes.ts bằng pnpm contracts:generate. -->',
  '',
  'Cột bên gọi áp dụng cho token dịch vụ. Tuyến có cờ `SERVICE` chỉ cần token dịch vụ. Các tuyến khác kiểm tra quyền người dùng theo cờ của tuyến.',
  '',
  '| Service đích | Tuyến | Cờ quyền | Bên gọi được phép |',
  '|---|---|---|---|',
  ...rows,
  '',
].join('\n');

if (process.argv.includes('--check')) {
  if (readFileSync(path, 'utf8') !== document) {
    console.error('Ma trận gọi nội bộ đã lệch. Chạy pnpm contracts:generate.');
    process.exitCode = 1;
  }
} else {
  writeFileSync(path, document);
}
