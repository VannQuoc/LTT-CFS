import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { settingsRegistry } from '@ltt/contracts';
import { validateMp4 } from '../src/infrastructure/video.js';

const fixture = new URL('./fixtures/story-video.mp4', import.meta.url);
const defaults = settingsRegistry['media.worker.videoValidation'].default;
const limits = {
  ...defaults,
  maxBytes: 12_000_000,
  maxSeconds: 15,
  maxLongEdge: 1080,
  maxFps: 60,
};
async function* stream(data: Buffer) {
  for (let offset = 0; offset < data.length; offset += 71)
    yield data.subarray(offset, offset + 71);
}
const validate = (data: Buffer, policy = limits) =>
  validateMp4(stream(data), data.length, policy);

it('đọc MP4 H.264/AAC qua nhiều đoạn và xác minh kích thước SPS', async () => {
  const source = await readFile(fixture);
  await expect(validate(source)).resolves.toMatchObject({
    width: 64,
    height: 48,
    hash: expect.stringMatching(/^[a-f0-9]{64}$/u),
  });
  const edited = Buffer.from(source);
  edited.writeUInt16BE(32, edited.lastIndexOf('avc1') + 4 + 24);
  await expect(validate(edited)).rejects.toThrow();
});

it('từ chối nhãn QuickTime, codec HEVC và tham chiếu dữ liệu ngoài', async () => {
  const source = await readFile(fixture);
  for (const [offset, replacement] of [
    [8, 'qt  '],
    [source.lastIndexOf('avc1'), 'hvc1'],
    [source.indexOf('url ') + 4, '\0\0\0\0'],
  ] as const) {
    expect(offset).toBeGreaterThan(0);
    const edited = Buffer.from(source);
    edited.write(replacement, offset, 'latin1');
    await expect(validate(edited)).rejects.toThrow();
  }
});

it('từ chối udta, meta, GPS, XMP và kiểu hộp lạ', async () => {
  const source = await readFile(fixture);
  for (const type of ['udta', 'meta', '©xyz', 'loci', 'XMP_', 'uuid']) {
    const extra = Buffer.alloc(8);
    extra.writeUInt32BE(extra.length);
    extra.write(type, 4, 'latin1');
    await expect(validate(Buffer.concat([source, extra]))).rejects.toThrow();
  }
  const inside = Buffer.from(source);
  const label = inside.indexOf('VideoHandler');
  expect(label).toBeGreaterThan(0);
  inside.write('GPSLongitude', label);
  await expect(validate(inside)).rejects.toThrow();
});

it('từ chối tệp cắt cụt, kích thước giả và giới hạn vượt mức', async () => {
  const source = await readFile(fixture);
  await expect(validate(source.subarray(0, -1))).rejects.toThrow();
  const huge = Buffer.from(source);
  huge.writeUInt32BE(1);
  huge.writeBigUInt64BE(2n ** 63n, 8);
  await expect(validate(huge)).rejects.toThrow();
  for (const cap of [
    { maxBytes: source.length - 1 },
    { maxSeconds: 0.1 },
    { maxLongEdge: 32 },
    { maxFps: 5 },
    { maxBitrateKbps: 1 },
    { maxBoxes: 5 },
    { maxDepth: 3 },
    { maxMetadataKiB: 1 },
  ])
    await expect(validate(source, { ...limits, ...cap })).rejects.toThrow();
});
