import { constants } from 'node:fs';
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const workspace = fileURLToPath(new URL('../../', import.meta.url));
const files = [
  'agents.md',
  'package.json',
  'tsconfig.json',
  'tsconfig.build.json',
  'src',
  'test',
];

export async function generateService(name, root = workspace) {
  if (
    typeof name !== 'string' ||
    !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name)
  ) {
    throw new Error('Tên service chỉ gồm chữ thường, số và dấu gạch nối.');
  }
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(name)) {
    throw new Error('Tên service trùng tên thiết bị dành riêng trên Windows.');
  }
  const services = await realpath(join(root, 'services'));
  const target = join(services, name);
  const template = join(services, 'sample');
  await mkdir(target);
  async function copy(path) {
    const source = join(template, path);
    const destination = join(target, path);
    const entries = await readdir(source, { withFileTypes: true }).catch(
      (error) => {
        if (error.code === 'ENOTDIR') return undefined;
        throw error;
      },
    );
    if (entries) {
      await mkdir(destination);
      for (const entry of entries) {
        if (entry.isFile() || entry.isDirectory())
          await copy(join(path, entry.name));
      }
      return;
    }
    if (path === 'package.json') {
      const manifest = JSON.parse(await readFile(source, 'utf8'));
      manifest.name = `@ltt/${name}`;
      await writeFile(destination, `${JSON.stringify(manifest, null, 2)}\n`, {
        flag: 'wx',
      });
    } else if (path === join('src', 'app.module.ts')) {
      const module = await readFile(source, 'utf8');
      const marker = "export const serviceName = 'sample';";
      if (!module.includes(marker))
        throw new Error('Service mẫu thiếu khai báo tên.');
      await writeFile(
        destination,
        module.replace(marker, `export const serviceName = '${name}';`),
        { flag: 'wx' },
      );
    } else {
      await copyFile(source, destination, constants.COPYFILE_EXCL);
    }
  }
  try {
    for (const path of files) await copy(path);
  } catch (error) {
    const created = await realpath(target);
    if (relative(services, created) === name) {
      await rm(created, { recursive: true, force: true });
    }
    throw error;
  }
  return target;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length !== 3)
    throw new Error(
      'Dùng: node tools/generators/new-service.mjs <tên-service>',
    );
  const target = await generateService(process.argv[2]);
  process.stdout.write(`Đã sinh service tại ${target}.\n`);
}
