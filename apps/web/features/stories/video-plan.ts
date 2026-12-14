import type { StoryVideoOptions } from '../../shared/api/media-client';

/** Giới hạn video story đủ trường, đọc từ config quản trị. */
export type VideoLimits = {
  maxBytes: number;
  maxSeconds: number;
  maxLongEdge: number;
  maxFps: number;
  maxBitrateKbps: number;
};

/** Thông số video gốc đọc được trên máy người dùng (đã tính xoay). */
export type VideoSource = {
  width: number;
  height: number;
  seconds: number;
  audio: boolean;
};

export type VideoPlan = {
  width: number;
  height: number;
  /** Độ dài sau khi cắt, tính bằng giây. */
  seconds: number;
  trimmed: boolean;
  fps: number;
  videoBitrate: number;
  audioBitrate: number;
};

// Hệ số an toàn của bộ nén, không phải tham số vận hành: bộ mã hoá trình duyệt
// chỉ bám bitrate trung bình, và vỏ MP4 tốn thêm vài phần trăm.
const bitrateMargin = 0.85;
const sizeMargin = 0.9;
// Server tính độ dài theo track dài nhất; cắt sớm một chút để không vượt.
const trimMargin = 0.05;
const audioBitrate = 96_000;
const minVideoBitrate = 250_000;

/** Chỉ bật video khi backend cho phép và gửi đủ mọi giới hạn. */
export function videoLimits(options: StoryVideoOptions | undefined) {
  if (!options?.enabled) return null;
  const { maxBytes, maxSeconds, maxLongEdge, maxFps, maxBitrateKbps } = options;
  if (!maxBytes || !maxSeconds || !maxLongEdge || !maxFps || !maxBitrateKbps)
    return null;
  return {
    maxBytes,
    maxSeconds,
    maxLongEdge,
    maxFps,
    maxBitrateKbps,
  } satisfies VideoLimits;
}

const even = (value: number) => Math.max(2, Math.floor(value / 2) * 2);

/**
 * Tính kích thước, độ dài và bitrate đầu ra: cạnh dài không quá giới hạn, kích
 * thước chẵn (H.264 4:2:0), cắt bớt khi dài quá, bitrate vừa cả giới hạn trung
 * bình lẫn dung lượng tệp.
 */
export function planVideo(
  source: VideoSource,
  limits: VideoLimits,
  attempt = 0,
): VideoPlan {
  const scale = Math.min(
    1,
    limits.maxLongEdge / Math.max(source.width, source.height),
  );
  const trimmed = source.seconds > limits.maxSeconds;
  const seconds = trimmed ? limits.maxSeconds - trimMargin : source.seconds;
  const audio = source.audio ? audioBitrate : 0;
  const bySize = (limits.maxBytes * 8 * sizeMargin) / Math.max(seconds, 0.5);
  const byAverage = limits.maxBitrateKbps * 1000 * bitrateMargin;
  // Lần thử lại sau khi tệp vẫn quá nặng thì hạ thêm một phần tư mỗi lần.
  const budget = Math.min(bySize, byAverage) * 0.75 ** attempt - audio;
  return {
    width: even(source.width * scale),
    height: even(source.height * scale),
    seconds,
    trimmed,
    fps: limits.maxFps,
    videoBitrate: Math.max(minVideoBitrate, Math.floor(budget)),
    audioBitrate: audio,
  };
}

/**
 * Bỏ bớt khung hình để tốc độ trung bình không vượt `fps`. Trả hàm nhận dấu
 * thời gian (giây) của từng khung theo thứ tự, `true` nếu giữ.
 */
export function frameGate(fps: number) {
  const step = 1 / fps;
  let next = -Infinity;
  return (timestamp: number) => {
    // Cho lệch 1 ms để video đúng 60 fps không bị bỏ khung vì sai số làm tròn.
    if (timestamp + 0.001 < next) return false;
    next = Math.max(next, timestamp) + step;
    return true;
  };
}
