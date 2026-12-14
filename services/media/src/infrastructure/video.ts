import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { RejectedImage } from './images.js';

const execute = promisify(execFile);
const metadata = z.object({
  format: z.object({
    duration: z.coerce.number().positive(),
    format_name: z.string(),
  }),
  streams: z
    .array(
      z.object({
        width: z.int().positive(),
        height: z.int().positive(),
        avg_frame_rate: z.string().regex(/^\d+\/\d+$/u),
      }),
    )
    .length(1),
});
type Limits = {
  bytes: number;
  seconds: number;
  edge: number;
  fps: number;
  threads: number;
  timeoutMs: number;
};
const commandOptions = ['-v', 'error', '-protocol_whitelist', 'file,pipe'];

export function verifyVideo(input: unknown, limits: Limits) {
  const parsed = metadata.safeParse(input);
  if (!parsed.success) throw new RejectedImage('Thông tin video không hợp lệ.');
  const {
    format,
    streams: [video],
  } = parsed.data;
  const [frames = 0, scale = 0] = video!.avg_frame_rate.split('/').map(Number);
  if (
    !format.format_name.split(',').includes('mp4') ||
    format.duration > limits.seconds ||
    Math.max(video!.width, video!.height) > limits.edge ||
    !scale ||
    !frames ||
    frames / scale > limits.fps
  )
    throw new RejectedImage(
      'Video vượt giới hạn định dạng, thời lượng hoặc khung hình.',
    );
  return { width: video!.width, height: video!.height };
}

export async function processVideo(data: Uint8Array, limits: Limits) {
  const dir = await mkdtemp(join(tmpdir(), 'ltt-video-'));
  const input = join(dir, 'input.mp4');
  const output = join(dir, 'output.mp4');
  const signal = AbortSignal.timeout(limits.timeoutMs);
  const options = { signal, windowsHide: true };
  try {
    await writeFile(input, data, { signal });
    const probe = async (path: string) =>
      JSON.parse(
        (
          await execute(
            'ffprobe',
            [
              ...commandOptions,
              '-select_streams',
              'V',
              '-show_entries',
              'format=duration,format_name:stream=width,height,avg_frame_rate',
              '-of',
              'json',
              path,
            ],
            options,
          )
        ).stdout,
      ) as unknown;
    await verifyVideo(await probe(input), limits);
    await execute(
      'ffmpeg',
      [
        ...commandOptions,
        '-nostdin',
        '-threads',
        String(limits.threads),
        '-i',
        input,
        '-map',
        '0:V:0',
        '-map',
        '0:a:0?',
        '-map_metadata',
        '-1',
        '-map_chapters',
        '-1',
        '-t',
        String(limits.seconds),
        '-fs',
        String(limits.bytes),
        '-threads',
        String(limits.threads),
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        output,
      ],
      options,
    );
    const dimensions = verifyVideo(await probe(output), limits);
    const body = await readFile(output, { signal });
    if (!body.length || body.length > limits.bytes)
      throw new RejectedImage('Dung lượng video đầu ra không hợp lệ.');
    return { ...dimensions, body };
  } catch (error) {
    if (error instanceof RejectedImage) throw error;
    if (
      error instanceof Error &&
      'code' in error &&
      typeof error.code === 'string' &&
      ['ENOENT', 'EACCES', 'EPERM'].includes(error.code)
    )
      throw error;
    throw new RejectedImage('Không chuyển mã được video.');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
