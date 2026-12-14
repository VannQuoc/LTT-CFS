import { describe, expect, it } from 'vitest';
import { frameGate, planVideo, videoLimits } from '../video-plan';

const limits = {
  maxBytes: 12 * 1024 * 1024,
  maxSeconds: 15,
  maxLongEdge: 1080,
  maxFps: 60,
  maxBitrateKbps: 8000,
};

describe('videoLimits', () => {
  it('chỉ bật khi backend cho phép và gửi đủ giới hạn', () => {
    expect(videoLimits(undefined)).toBeNull();
    expect(videoLimits({ ...limits, enabled: false })).toBeNull();
    expect(
      videoLimits({ ...limits, enabled: true, maxFps: undefined }),
    ).toBeNull();
    expect(videoLimits({ ...limits, enabled: true })).toEqual(limits);
  });
});

describe('planVideo', () => {
  it('thu nhỏ theo cạnh dài, giữ kích thước chẵn', () => {
    const plan = planVideo(
      { width: 2160, height: 3840, seconds: 10, audio: true },
      limits,
    );
    expect(plan.height).toBe(1080);
    expect(plan.width).toBe(606);
    expect(plan.width % 2).toBe(0);
  });

  it('không phóng to video nhỏ và làm tròn kích thước lẻ xuống số chẵn', () => {
    const plan = planVideo(
      { width: 481, height: 853, seconds: 5, audio: false },
      limits,
    );
    expect(plan).toMatchObject({ width: 480, height: 852, trimmed: false });
  });

  it('cắt video dài hơn giới hạn và để chừa sai số', () => {
    const plan = planVideo(
      { width: 1080, height: 1920, seconds: 40, audio: true },
      limits,
    );
    expect(plan.trimmed).toBe(true);
    expect(plan.seconds).toBeLessThan(15);
    expect(plan.seconds).toBeGreaterThan(14.9);
  });

  it('bitrate vừa cả giới hạn trung bình lẫn dung lượng tệp', () => {
    const plan = planVideo(
      { width: 1080, height: 1920, seconds: 15, audio: true },
      limits,
    );
    const total = plan.videoBitrate + plan.audioBitrate;
    expect(total).toBeLessThanOrEqual(limits.maxBitrateKbps * 1000);
    expect((total * plan.seconds) / 8).toBeLessThan(limits.maxBytes);
  });

  it('dung lượng nhỏ thì bitrate theo dung lượng, mỗi lần thử lại hạ thêm', () => {
    const small = { ...limits, maxBytes: 2 * 1024 * 1024 };
    const source = { width: 720, height: 1280, seconds: 15, audio: false };
    const first = planVideo(source, small);
    const retry = planVideo(source, small, 1);
    expect((first.videoBitrate * 15) / 8).toBeLessThan(small.maxBytes);
    expect(retry.videoBitrate).toBeLessThan(first.videoBitrate);
  });
});

describe('frameGate', () => {
  it('bỏ bớt khung của video 120 fps còn 60 fps', () => {
    const keep = frameGate(60);
    const kept = Array.from({ length: 240 }, (_, i) => i / 120).filter(keep);
    expect(kept.length).toBe(120);
  });

  it('giữ nguyên mọi khung của video 30 fps và 60 fps', () => {
    const thirty = frameGate(60);
    expect(
      Array.from({ length: 60 }, (_, i) => i / 30).filter(thirty).length,
    ).toBe(60);
    const sixty = frameGate(60);
    expect(
      Array.from({ length: 120 }, (_, i) => i / 60).filter(sixty).length,
    ).toBe(120);
  });
});
