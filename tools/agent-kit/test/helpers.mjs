import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** Tạo repo git tạm với các file cho trước; trả về đường dẫn. */
export function tempRepo(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-kit-test-'));
  const run = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  run('init', '-q', '-b', 'main');
  run('config', 'user.email', 'test@example.invalid');
  run('config', 'user.name', 'test');
  run('config', 'commit.gpgsign', 'false');
  writeFiles(dir, files);
  if (Object.keys(files).length) {
    run('add', '-A');
    run('commit', '-q', '-m', 'init');
  }
  return dir;
}

export function writeFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
}

export function gitIn(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
}
