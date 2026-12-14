import { expect, it } from 'vitest';
import {
  pmtilesHeaderBytes,
  validPmtiles,
} from '../src/infrastructure/pmtiles-validation.js';

it('kiểm tra magic, loại tile và các vùng trong header PMTiles', () => {
  const header = Buffer.alloc(pmtilesHeaderBytes);
  header.write('PMTiles');
  header[7] = 3;
  header[99] = 1;
  for (const [offset, position] of [
    [8, 127],
    [24, 128],
    [56, 129],
  ] as const) {
    header.writeBigUInt64LE(BigInt(position), offset);
    header.writeBigUInt64LE(1n, offset + 8);
  }
  expect(validPmtiles(header, 130)).toBe(true);
  expect(validPmtiles(header, 129)).toBe(false);
  header[99] = 2;
  expect(validPmtiles(header, 130)).toBe(false);
  header[99] = 1;
  header.writeBigUInt64LE(127n, 24);
  expect(validPmtiles(header, 130)).toBe(false);
  expect(validPmtiles(Buffer.alloc(pmtilesHeaderBytes), 130)).toBe(false);
});
