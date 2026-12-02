import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Gốc repo: ưu tiên git, nếu không có git thì lấy theo vị trí file này (tools/agent-kit/lib). */
export function repoRoot(cwd = process.cwd()) {
  try {
    const out = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return resolve(out.trim());
  } catch {
    return resolve(HERE, '..', '..', '..');
  }
}

/** Chạy git, trả về stdout (đã bỏ khoảng trắng cuối) hoặc null nếu lỗi. */
export function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024 }).replace(/\s+$/, '');
  } catch {
    return null;
  }
}

/** Liệt kê mọi file (đường dẫn tương đối, dấu "/") trong một thư mục, sắp xếp ổn định. */
export function listFiles(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (st.isFile()) out.push(relative(dir, full).split(sep).join('/'));
    }
  };
  walk(dir);
  return out;
}

export function readText(path) {
  return readFileSync(path, 'utf8');
}

/** Thời điểm hiện tại theo giờ Việt Nam, dạng "2026-12-02 14:30 +07:00" (định dạng của WORKLOG và ACTIVE_TASK). */
export function nowVN(date = new Date()) {
  const vn = new Date(date.getTime() + 7 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${vn.getUTCFullYear()}-${p(vn.getUTCMonth() + 1)}-${p(vn.getUTCDate())} ${p(vn.getUTCHours())}:${p(vn.getUTCMinutes())} +07:00`;
}

/** Đổi "YYYY-MM-DD HH:MM +HH:MM" sang mili giây UTC; null nếu sai định dạng. */
export function parseStamp(stamp) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) ([+-])(\d{2}):(\d{2})$/.exec(stamp);
  if (!m) return null;
  const [, y, mo, d, h, mi, sign, oh, om] = m;
  const utc = Date.UTC(+y, +mo - 1, +d, +h, +mi);
  const offset = (sign === '-' ? -1 : 1) * (+oh * 60 + +om) * 60000;
  return utc - offset;
}
