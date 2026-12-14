import { expect, it } from 'vitest';
import { verifyVideo } from '../src/infrastructure/video.js';

it('từ chối video ngoài giới hạn và tệp không phải MP4', () => {
  const limits = {
    bytes: 12_000_000,
    seconds: 15,
    edge: 1080,
    fps: 60,
    threads: 1,
    timeoutMs: 90_000,
  };
  const streams = [{ width: 720, height: 1080, avg_frame_rate: '30/1' }];
  const format = { duration: '15.00', format_name: 'mov,mp4,m4a,3gp,3g2,mj2' };
  expect(verifyVideo({ format, streams }, limits)).toEqual({
    width: 720,
    height: 1080,
  });
  expect(() =>
    verifyVideo({ format: { ...format, duration: 15.1 }, streams }, limits),
  ).toThrow();
  expect(() =>
    verifyVideo(
      { format: { ...format, format_name: 'matroska' }, streams },
      limits,
    ),
  ).toThrow();
  expect(() =>
    verifyVideo(
      { format, streams: [{ ...streams[0], avg_frame_rate: '1/0' }] },
      limits,
    ),
  ).toThrow();
});
