import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bboxAround,
  buildDates,
  parseArgs,
  parseBbox,
  pickRelease,
  validName,
} from './build.mjs';

test('đọc đối số dạng --khoá giá trị và --khoá=giá trị', () => {
  assert.deepEqual(parseArgs(['--name', 'ltt', '--bbox=1,2,3,4']), {
    name: 'ltt',
    bbox: '1,2,3,4',
  });
  assert.throws(() => parseArgs(['--name']), /Thiếu giá trị/u);
  assert.throws(() => parseArgs(['ltt']), /Không hiểu/u);
});

test('vùng phải đúng thứ tự tây,nam,đông,bắc và trong phạm vi', () => {
  assert.deepEqual(parseBbox('105.7,10.0,105.8,10.1'), {
    west: 105.7,
    south: 10,
    east: 105.8,
    north: 10.1,
  });
  assert.throws(() => parseBbox('105.8,10.0,105.7,10.1'), /thứ tự/u);
  assert.throws(() => parseBbox('200,10,201,11'), /phạm vi/u);
  assert.throws(() => parseBbox('1,2,3'), /4 số/u);
});

test('vùng quanh tâm rộng đúng bán kính theo cả hai chiều', () => {
  const box = bboxAround('10.0341,105.7835', '3');
  assert.ok(Math.abs((box.north - box.south) * 111.32 - 6) < 0.01);
  const width =
    (box.east - box.west) * 111.32 * Math.cos((10.0341 * Math.PI) / 180);
  assert.ok(Math.abs(width - 6) < 0.01);
  assert.throws(() => bboxAround('10,105', '0'), /radius-km/u);
});

test('tên thư mục chỉ gồm ký tự an toàn cho đường dẫn bucket', () => {
  assert.equal(validName('ltt-school'), 'ltt-school');
  assert.throws(() => validName('LTT school'), /--name/u);
  assert.throws(() => validName('../x'), /--name/u);
});

test('dò bản dựng theo ngày UTC, mới nhất trước', () => {
  assert.deepEqual(buildDates(new Date('2026-12-01T03:00:00Z'), 2), [
    '20261201',
    '20261130',
    '20261129',
  ]);
});

test('chọn đúng file go-pmtiles theo hệ điều hành và kiến trúc', () => {
  const hash = (c) => c.repeat(64);
  const sums = [
    hash('a') + '  go-pmtiles_1.31.2_Linux_x86_64.tar.gz',
    hash('b') + '  go-pmtiles-1.31.2_Windows_x86_64.zip',
    hash('c') + '  go-pmtiles-1.31.2_Darwin_arm64.zip',
    hash('d') + '  go-pmtiles_1.31.2_Linux_arm64.tar.gz.sbom.json',
  ].join('\n');
  assert.deepEqual(pickRelease(sums, 'win32', 'x64'), {
    file: 'go-pmtiles-1.31.2_Windows_x86_64.zip',
    sha256: hash('b'),
  });
  assert.equal(pickRelease(sums, 'linux', 'x64').sha256, hash('a'));
  assert.equal(pickRelease(sums, 'darwin', 'arm64').sha256, hash('c'));
  assert.throws(() => pickRelease(sums, 'linux', 'arm64'), /Không thấy/u);
  assert.throws(() => pickRelease(sums, 'sunos', 'x64'), /--pmtiles/u);
});
