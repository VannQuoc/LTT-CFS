#!/usr/bin/env node
// Tạo bộ nền bản đồ tự host cho một vùng quanh trường (Plan 2 §5: MapLibre GL + PMTiles trên R2).
//
// Kết quả nằm trong `<out>/<name>-<ngày bản dựng>/`:
//   tiles.pmtiles                 dữ liệu OpenStreetMap của vùng (bản dựng hằng ngày của Protomaps)
//   fonts/<fontstack>/<range>.pbf  font cho nhãn (Noto Sans, lấy từ protomaps/basemaps-assets)
//   sprites/v4/<flavor>*.{json,png} biểu tượng của style
//   manifest.json                 vùng, mức zoom, nguồn và SHA-256 từng file
// Tải nguyên thư mục lên bucket công khai rồi đặt `campus.map.basemap` trỏ vào đó
// (ops/runbooks/basemap.md). Script chỉ dùng thư viện chuẩn của Node.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { arch, platform } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const defaults = {
  maxZoom: 15,
  out: 'dist/basemap',
  pmtilesVersion: '1.31.2',
  assetsRef: 'main',
  lookbackDays: 7,
  buildsBase: 'https://build.protomaps.com',
  // Font mà @protomaps/basemaps dùng cho nhãn, và sprite cho hai chủ đề sáng, tối.
  fonts: ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic'],
  flavors: ['light', 'dark'],
};

const usage = `Cách dùng:
  node tools/basemap/build.mjs --name <tên> --bbox <tây,nam,đông,bắc> [tuỳ chọn]
  node tools/basemap/build.mjs --name <tên> --center <vĩ độ,kinh độ> --radius-km <km> [tuỳ chọn]

Tuỳ chọn:
  --maxzoom <n>          Mức zoom lớn nhất của tiles (mặc định ${defaults.maxZoom}; zoom lớn hơn
                         MapLibre phóng to từ mức này)
  --source <url|file>    File PMTiles nguồn (mặc định: bản dựng mới nhất trong ${defaults.lookbackDays} ngày
                         ở ${defaults.buildsBase})
  --out <thư mục>        Thư mục kết quả (mặc định ${defaults.out})
  --pmtiles <đường dẫn>  Dùng sẵn CLI pmtiles thay vì tải go-pmtiles v${defaults.pmtilesVersion}
  --assets-ref <ref>     Nhánh hoặc commit của protomaps/basemaps-assets (mặc định ${defaults.assetsRef})
  --assets <thư mục>     Dùng bản basemaps-assets đã tải sẵn thay vì tải từ GitHub`;

/** Đọc `--khoá giá trị` và `--khoá=giá trị`. */
export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) throw new Error('Không hiểu đối số: ' + token);
    const [key, inline] = token.slice(2).split(/=(.*)/su);
    const value = inline ?? argv[(i += 1)];
    if (value === undefined || value.startsWith('--'))
      throw new Error('Thiếu giá trị cho --' + key);
    args[key] = value;
  }
  return args;
}

function numbers(text, count, label) {
  const values = String(text)
    .split(',')
    .map((part) => Number(part.trim()));
  if (values.length !== count || values.some((n) => !Number.isFinite(n)))
    throw new Error(label + ' cần ' + count + ' số cách nhau bằng dấu phẩy.');
  return values;
}

/** Vùng `tây,nam,đông,bắc` theo độ, kiểm tra thứ tự và phạm vi. */
export function parseBbox(text) {
  const [west, south, east, north] = numbers(text, 4, '--bbox');
  const okLng = (n) => n >= -180 && n <= 180;
  const okLat = (n) => n >= -85 && n <= 85;
  if (![west, east].every(okLng) || ![south, north].every(okLat))
    throw new Error('--bbox nằm ngoài phạm vi kinh độ, vĩ độ.');
  if (west >= east || south >= north)
    throw new Error('--bbox phải theo thứ tự tây,nam,đông,bắc.');
  return { west, south, east, north };
}

/** Hình vuông bao quanh tâm, cạnh bằng hai lần bán kính (xấp xỉ trên mặt cầu). */
export function bboxAround(centerText, radiusText) {
  const [lat, lng] = numbers(centerText, 2, '--center');
  const km = Number(radiusText);
  if (!Number.isFinite(km) || km <= 0 || km > 200)
    throw new Error('--radius-km cần một số lớn hơn 0 và không quá 200.');
  const dLat = km / 111.32;
  const dLng = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  const round = (n) => Math.round(n * 1e6) / 1e6;
  return parseBbox(
    [lng - dLng, lat - dLat, lng + dLng, lat + dLat].map(round).join(','),
  );
}

export function validName(name) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/u.test(name ?? ''))
    throw new Error(
      '--name chỉ gồm chữ thường, số và gạch nối, ví dụ ltt-school.',
    );
  return name;
}

/** Tên file bản dựng hằng ngày của Protomaps: YYYYMMDD.pmtiles theo giờ UTC. */
export function buildDates(today, days) {
  return Array.from({ length: days + 1 }, (_, i) => {
    const day = new Date(today.getTime() - i * 86_400_000);
    return day.toISOString().slice(0, 10).replaceAll('-', '');
  });
}

/** Chọn file go-pmtiles đúng hệ điều hành và kiến trúc trong checksums.txt của bản phát hành. */
export function pickRelease(checksums, os = platform(), cpu = arch()) {
  const osName = { win32: 'Windows', linux: 'Linux', darwin: 'Darwin' }[os];
  const cpuName = { x64: 'x86_64', arm64: 'arm64' }[cpu];
  if (!osName || !cpuName)
    throw new Error(
      'Chưa có go-pmtiles dựng sẵn cho ' + os + '/' + cpu + '. Dùng --pmtiles.',
    );
  const rows = checksums
    .split(/\r?\n/u)
    .map((line) => line.trim().split(/\s+/u))
    .filter(([hash, file]) => /^[a-f0-9]{64}$/u.test(hash ?? '') && file);
  const match = rows.find(
    ([, file]) =>
      file.includes('_' + osName + '_' + cpuName) &&
      /\.(zip|tar\.gz)$/u.test(file),
  );
  if (!match)
    throw new Error(
      'Không thấy go-pmtiles cho ' + osName + '_' + cpuName + '.',
    );
  return { file: match[1], sha256: match[0] };
}

async function download(url, target) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok)
    throw new Error('Tải ' + url + ' lỗi HTTP ' + response.status + '.');
  const bytes = Buffer.from(await response.arrayBuffer());
  writeFileSync(target, bytes);
  return bytes;
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function sha256File(path) {
  return new Promise((done, fail) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', fail)
      .on('end', () => done(hash.digest('hex')));
  });
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(command + ' dừng với mã ' + result.status + '.');
}

// `tar` có sẵn trên Linux, macOS và Windows 10 trở lên (bsdtar đọc được cả .zip).
function extract(archive, into) {
  mkdirSync(into, { recursive: true });
  run('tar', ['-xf', archive, '-C', into]);
}

function findFile(dir, name) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFile(path, name);
      if (found) return found;
    } else if (entry.name === name) return path;
  }
  return null;
}

async function pmtilesCli(cache, version) {
  const dir = join(cache, 'go-pmtiles-' + version);
  const exe = platform() === 'win32' ? 'pmtiles.exe' : 'pmtiles';
  const existing = existsSync(dir) ? findFile(dir, exe) : null;
  if (existing) return existing;
  const base =
    'https://github.com/protomaps/go-pmtiles/releases/download/v' +
    version +
    '/';
  mkdirSync(dir, { recursive: true });
  const sums = (
    await download(base + 'checksums.txt', join(dir, 'checksums.txt'))
  ).toString();
  const release = pickRelease(sums);
  console.log('Tải go-pmtiles ' + release.file);
  const archive = join(dir, release.file);
  const bytes = await download(base + release.file, archive);
  if (sha256(bytes) !== release.sha256)
    throw new Error(
      'SHA-256 của ' + release.file + ' không khớp checksums.txt.',
    );
  extract(archive, dir);
  const found = findFile(dir, exe);
  if (!found) throw new Error('Không thấy ' + exe + ' sau khi giải nén.');
  return found;
}

async function latestBuild(base, days) {
  for (const date of buildDates(new Date(), days)) {
    const url = base + '/' + date + '.pmtiles';
    const response = await fetch(url, { method: 'HEAD' });
    if (response.ok) return { url, date };
  }
  throw new Error(
    'Không thấy bản dựng nào trong ' +
      days +
      ' ngày qua ở ' +
      base +
      '. Dùng --source.',
  );
}

async function assets(cache, ref) {
  const dir = join(cache, 'basemaps-assets-' + ref.replace(/[^\w.-]/gu, '_'));
  // Nhánh (như main) có thể đổi nên tải lại mỗi lần; commit cố định thì dùng lại bản đã tải.
  if (!existsSync(dir) || !/^[0-9a-f]{40}$/u.test(ref)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const archive = join(dir, 'assets.tar.gz');
    console.log('Tải font và sprite (protomaps/basemaps-assets@' + ref + ')');
    const bytes = await download(
      'https://codeload.github.com/protomaps/basemaps-assets/tar.gz/' + ref,
      archive,
    );
    writeFileSync(join(dir, 'archive.sha256'), sha256(bytes));
    extract(archive, dir);
  }
  const root = readdirSync(dir, { withFileTypes: true }).find(
    (entry) => entry.isDirectory() && entry.name.startsWith('basemaps-assets'),
  );
  if (!root) throw new Error('Gói basemaps-assets không đúng cấu trúc.');
  return { root: join(dir, root.name), archiveSha256: readSum(dir) };
}

function readSum(dir) {
  const path = join(dir, 'archive.sha256');
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : null;
}

function copyAssets(from, to) {
  for (const font of defaults.fonts) {
    const source = join(from, 'fonts', font);
    if (!existsSync(source)) throw new Error('Thiếu font ' + font + '.');
    cpSync(source, join(to, 'fonts', font), { recursive: true });
  }
  const sprites = join(from, 'sprites', 'v4');
  mkdirSync(join(to, 'sprites', 'v4'), { recursive: true });
  for (const flavor of defaults.flavors)
    for (const suffix of ['', '@2x'])
      for (const ext of ['.json', '.png']) {
        const file = flavor + suffix + ext;
        const source = join(sprites, file);
        if (!existsSync(source)) throw new Error('Thiếu sprite ' + file + '.');
        cpSync(source, join(to, 'sprites', 'v4', file));
      }
}

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.length === 0) {
    console.log(usage);
    return;
  }
  const args = parseArgs(argv);
  const name = validName(args.name);
  const bbox = args.bbox
    ? parseBbox(args.bbox)
    : args.center
      ? bboxAround(args.center, args['radius-km'])
      : (() => {
          throw new Error('Cần --bbox hoặc --center với --radius-km.');
        })();
  const maxZoom = Number(args.maxzoom ?? defaults.maxZoom);
  if (!Number.isInteger(maxZoom) || maxZoom < 10 || maxZoom > 15)
    throw new Error(
      '--maxzoom cần số nguyên từ 10 tới 15 (bản dựng Protomaps tới 15).',
    );
  const out = resolve(args.out ?? defaults.out);
  const cache = join(out, '.cache');
  mkdirSync(cache, { recursive: true });

  const source = args.source
    ? {
        url: args.source,
        date: new Date().toISOString().slice(0, 10).replaceAll('-', ''),
      }
    : await latestBuild(defaults.buildsBase, defaults.lookbackDays);
  const target = join(out, name + '-' + source.date);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });

  const cli =
    args.pmtiles ?? (await pmtilesCli(cache, defaults.pmtilesVersion));
  const box = [bbox.west, bbox.south, bbox.east, bbox.north].join(',');
  console.log(
    'Cắt ' + source.url + ' theo vùng ' + box + ', zoom tối đa ' + maxZoom,
  );
  run(cli, [
    'extract',
    source.url,
    join(target, 'tiles.pmtiles'),
    '--bbox=' + box,
    '--maxzoom=' + maxZoom,
  ]);

  const ref = args.assets
    ? 'local'
    : (args['assets-ref'] ?? defaults.assetsRef);
  const pack = args.assets
    ? { root: resolve(args.assets), archiveSha256: null }
    : await assets(cache, ref);
  copyAssets(pack.root, target);

  const files = {};
  for (const path of listFiles(target).sort()) {
    const key = relative(target, path).split(sep).join('/');
    files[key] = { bytes: statSync(path).size, sha256: await sha256File(path) };
  }
  const manifest = {
    name,
    folder: name + '-' + source.date,
    bbox,
    maxZoom,
    source: source.url,
    pmtiles: args.pmtiles ? 'custom' : 'go-pmtiles ' + defaults.pmtilesVersion,
    assets: {
      repo: 'protomaps/basemaps-assets',
      ref,
      archiveSha256: pack.archiveSha256,
    },
    attribution: '© OpenStreetMap contributors (ODbL), Protomaps',
    createdAt: new Date().toISOString(),
    files,
  };
  writeFileSync(
    join(target, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
  );
  const tiles = files['tiles.pmtiles'].bytes;
  console.log(
    '\nXong: ' +
      target +
      '\n  tiles.pmtiles ' +
      (tiles / 1024 / 1024).toFixed(1) +
      ' MB, ' +
      Object.keys(files).length +
      ' file.\n' +
      'Bước tiếp theo: tải thư mục này lên bucket công khai ở basemap/' +
      manifest.folder +
      '/ rồi đặt campus.map.basemap (ops/runbooks/basemap.md).',
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  main().catch((error) => {
    console.error('Lỗi: ' + error.message);
    process.exitCode = 1;
  });
