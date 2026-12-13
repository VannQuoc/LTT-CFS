import { createHash } from 'node:crypto';
import { mediaVariantWidths, settingsRegistry } from '@ltt/contracts';
import type { SettingValue } from '@ltt/contracts';
import { encode } from 'blurhash';
import sharp from 'sharp';

type Native = SettingValue<'media.worker.native'>;
let native: Native | undefined;

function configureNative(next: Native) {
  if (
    native?.threads === next.threads &&
    native.cacheMemoryMiB === next.cacheMemoryMiB &&
    native.cacheFiles === next.cacheFiles &&
    native.cacheItems === next.cacheItems
  )
    return;
  sharp.concurrency(next.threads);
  sharp.cache({
    memory: next.cacheMemoryMiB,
    files: next.cacheFiles,
    items: next.cacheItems,
  });
  native = next;
}

export const imageFormats = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
} as const;
export type ImageType = keyof typeof imageFormats;
export class RejectedImage extends Error {}

const hashSide = 32;
const frequencies = 8;
const cosine = Array.from({ length: frequencies }, (_, frequency) =>
  Array.from({ length: hashSide }, (_, point) =>
    Math.cos(((2 * point + 1) * frequency * Math.PI) / (2 * hashSide)),
  ),
);

function perceptualHash(gray: Buffer) {
  const coefficients = cosine.flatMap((vertical) =>
    cosine.map((horizontal) => {
      let sum = 0;
      for (let y = 0; y < hashSide; y++)
        for (let x = 0; x < hashSide; x++)
          sum += gray[y * hashSide + x]! * horizontal[x]! * vertical[y]!;
      return sum;
    }),
  );
  const ordered = coefficients.slice(1).sort((left, right) => left - right);
  const middle = ordered[Math.floor(ordered.length / 2)]!;
  return BigInt(
    '0b' + coefficients.map((value) => (value > middle ? '1' : '0')).join(''),
  )
    .toString(16)
    .padStart(16, '0');
}

export async function processImage(
  input: Uint8Array,
  type: ImageType,
  limits: {
    pixels: number;
    edge: number;
    native?: Native;
    blurhash?: SettingValue<'media.worker.blurhash'>;
    webp?: SettingValue<'media.worker.webp'>;
  },
  deadline: number,
) {
  configureNative(
    limits.native ?? settingsRegistry['media.worker.native'].default,
  );
  const signal = () => {
    const seconds = Math.ceil((deadline - Date.now()) / 1000);
    if (seconds < 1) throw new RejectedImage('Ảnh vượt quá thời gian xử lý.');
    return seconds;
  };
  const source = sharp(input, {
    limitInputPixels: limits.pixels,
    pages: 1,
    failOn: 'warning',
  });
  const { previewEdge, componentsX, componentsY } =
    limits.blurhash ?? settingsRegistry['media.worker.blurhash'].default;
  const webp = limits.webp ?? settingsRegistry['media.worker.webp'].default;
  try {
    const { format } = await source.timeout({ seconds: signal() }).metadata();
    if (format !== imageFormats[type])
      throw new RejectedImage('Định dạng ảnh không khớp.');
    const image = source.autoOrient().toColourspace('srgb');
    const preview = await image
      .clone()
      .resize(previewEdge, previewEdge, { fit: 'inside' })
      .ensureAlpha()
      .raw()
      .timeout({ seconds: signal() })
      .toBuffer({ resolveWithObject: true });
    const gray = await image
      .clone()
      .resize(hashSide, hashSide, { fit: 'fill' })
      .flatten({ background: '#fff' })
      .grayscale()
      .raw()
      .timeout({ seconds: signal() })
      .toBuffer();
    const variants = [];
    for (const width of mediaVariantWidths) {
      const edge = Math.min(width, limits.edge);
      const variant = await image
        .clone()
        .resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
        .webp(webp)
        .timeout({ seconds: signal() })
        .toBuffer({ resolveWithObject: true });
      variants.push({ width, ...variant });
    }
    signal();
    return {
      variants,
      hash: createHash('sha256').update(input).digest('hex'),
      phash: perceptualHash(gray),
      blurhash: encode(
        new Uint8ClampedArray(preview.data),
        preview.info.width,
        preview.info.height,
        componentsX,
        componentsY,
      ),
    };
  } catch (error) {
    if (error instanceof RejectedImage) throw error;
    throw new RejectedImage('Không thể giải mã ảnh.', { cause: error });
  }
}
