import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateService, workspace } from './new-service.mjs';

test('sinh service độc lập và chạy typecheck, test của package đã sinh', async () => {
  const localPath = join(workspace, '.local');
  await mkdir(localPath, { recursive: true });
  const local = await realpath(localPath);
  const fixture = await mkdtemp(join(local, 'new-service-'));
  try {
    const tracked = (source) =>
      !relative(workspace, source)
        .split(sep)
        .some((part) => ['node_modules', 'dist', '.turbo'].includes(part));
    for (const name of [
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'tsconfig.base.json',
      'eslint.config.mjs',
      '.prettierrc.json',
      'turbo.json',
      'packages',
      'services/sample',
    ]) {
      await cp(join(workspace, name), join(fixture, name), {
        recursive: true,
        filter: tracked,
      });
    }

    await assert.rejects(generateService('../outside', fixture), /Tên service/);
    const target = await generateService('generator-check', fixture);
    const packageName = JSON.parse(
      await readFile(join(target, 'package.json'), 'utf8'),
    ).name;
    assert.equal(packageName, '@ltt/generator-check');
    assert.match(
      await readFile(join(target, 'src', 'app.module.ts'), 'utf8'),
      /serviceName = 'generator-check'/,
    );
    await assert.rejects(generateService('generator-check', fixture), {
      code: 'EEXIST',
    });

    const pnpm = process.env.npm_execpath;
    assert.ok(
      pnpm?.endsWith('pnpm.cjs'),
      'Chạy bằng npx -y pnpm@10.32.1 test:generator',
    );
    const run = (...args) =>
      execFileSync(process.execPath, [pnpm, ...args], {
        cwd: fixture,
        stdio: 'inherit',
      });
    run('install', '--no-frozen-lockfile');
    run('turbo', 'run', 'typecheck', 'test', `--filter=${packageName}`);
  } finally {
    const target = await realpath(fixture);
    const subdir = relative(local, target);
    if (
      subdir.startsWith('new-service-') &&
      !subdir.includes(sep) &&
      !isAbsolute(subdir)
    ) {
      await rm(target, { recursive: true, force: true });
    }
  }
});
