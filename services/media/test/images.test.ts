import sharp from 'sharp';
import { expect, it } from 'vitest';
import { processImage } from '../src/infrastructure/images.js';

const deadline = () => Date.now() + 20_000;
const limits = { pixels: 40_000_000, edge: 1600 };

it('xoay ảnh theo EXIF, xoá EXIF/GPS và ghi ba cỡ WebP có blurhash', async () => {
  const image = await sharp({
    create: { width: 1200, height: 600, channels: 3, background: '#567890' },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD0: { Artist: 'tác giả thử' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '10/1 30/1 0/1' },
    })
    .toBuffer();
  const original = await sharp(image).metadata();
  expect(original.exif).toBeDefined();
  expect(original.orientation).toBe(6);
  const output = await processImage(image, 'image/jpeg', limits, deadline());
  expect(output.blurhash).toHaveLength(28);
  expect(output.phash).toMatch(/^[a-f\d]{16}$/u);
  expect(output.variants.map(({ info }) => [info.width, info.height])).toEqual([
    [160, 320],
    [360, 720],
    [540, 1080],
  ]);
  for (const variant of output.variants) {
    const metadata = await sharp(variant.data).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.exif).toBeUndefined();
    expect(metadata.orientation).toBeUndefined();
    expect(metadata.xmp).toBeUndefined();
  }
});

it('từ chối ảnh vượt giới hạn pixel và nội dung sai loại', async () => {
  const png = await sharp({
    create: { width: 64, height: 64, channels: 3, background: '#555' },
  })
    .png()
    .toBuffer();
  await expect(
    processImage(png, 'image/png', { ...limits, pixels: 4095 }, deadline()),
  ).rejects.toThrow();
  await expect(
    processImage(png, 'image/jpeg', limits, deadline()),
  ).rejects.toThrow('Định dạng');
});
