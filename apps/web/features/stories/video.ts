'use client';

import type * as MediaModule from 'mediabunny';
import { frameGate, planVideo } from './video-plan';
import type { VideoLimits, VideoPlan } from './video-plan';

/** Lỗi nén video có câu báo sẵn cho người dùng. */
export class VideoCompressError extends Error {
  override name = 'VideoCompressError';
}

export type CompressedVideo = {
  video: File;
  poster: File;
  plan: VideoPlan;
  /** Trình duyệt không mã hoá được AAC nên đã bỏ tiếng. */
  mutedByBrowser: boolean;
};

const posterQuality = 0.9;

async function canvasBlob(canvas: HTMLCanvasElement | OffscreenCanvas) {
  if ('convertToBlob' in canvas)
    return canvas.convertToBlob({ type: 'image/jpeg', quality: posterQuality });
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error('poster_encode_failed')),
      'image/jpeg',
      posterQuality,
    ),
  );
}

/**
 * Nén video story ngay trên máy bằng WebCodecs (mediabunny, tải khi cần): giải
 * mã từng khung, thu nhỏ và xoay sẵn, mã hoá lại H.264 + AAC-LC vào MP4 thường
 * (một `moov`, một `mdat`). Không chép thẻ, tên track hay metadata nào của tệp
 * gốc, nên GPS, XMP, `udta`, `meta` không theo sang. Poster là khung đầu tiên.
 */
export async function compressStoryVideo(
  file: File,
  limits: VideoLimits,
  onProgress?: (fraction: number) => void,
): Promise<CompressedVideo> {
  const media = await import('mediabunny');
  if (!('VideoEncoder' in globalThis))
    throw new VideoCompressError(
      'Trình duyệt này chưa nén được video. Thử Chrome, Edge hoặc Safari mới nhé.',
    );
  const input = new media.Input({
    source: new media.BlobSource(file),
    formats: media.ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode()))
      throw new VideoCompressError(
        'Máy chưa đọc được video này. Thử quay lại hoặc chọn video khác nhé.',
      );
    const sound = await input.getPrimaryAudioTrack();
    const channels = Math.min(2, (await sound?.getNumberOfChannels()) ?? 2);
    const audio =
      sound !== null &&
      (await sound.canDecode()) &&
      (await media.canEncodeAudio('aac', {
        numberOfChannels: channels,
        sampleRate: await sound.getSampleRate(),
      }));
    const source = {
      width: await track.getDisplayWidth(),
      height: await track.getDisplayHeight(),
      seconds: await input.computeDuration(),
      audio,
    };
    if (!source.seconds) throw new VideoCompressError('Video trống hoặc hỏng.');

    for (let attempt = 0; attempt < 3; attempt++) {
      const plan = planVideo(source, limits, attempt);
      if (
        !(await media.canEncodeVideo('avc', {
          width: plan.width,
          height: plan.height,
          bitrate: plan.videoBitrate,
        }))
      )
        throw new VideoCompressError(
          'Trình duyệt này chưa nén được video H.264.',
        );
      const result = await encode(media, track, audio ? sound : null, {
        plan,
        channels,
        onProgress,
      });
      if (result.video.size <= limits.maxBytes)
        return {
          ...result,
          plan,
          mutedByBrowser: sound !== null && !audio,
        };
    }
    throw new VideoCompressError(
      'Video vẫn quá nặng sau khi nén. Thử video ngắn hơn nhé.',
    );
  } finally {
    input.dispose();
  }
}

type Media = typeof MediaModule;
type VideoTrack = NonNullable<
  Awaited<ReturnType<InstanceType<Media['Input']>['getPrimaryVideoTrack']>>
>;
type AudioTrack = NonNullable<
  Awaited<ReturnType<InstanceType<Media['Input']>['getPrimaryAudioTrack']>>
>;

async function encode(
  media: Media,
  track: VideoTrack,
  sound: AudioTrack | null,
  {
    plan,
    channels,
    onProgress,
  }: {
    plan: VideoPlan;
    channels: number;
    onProgress?: (fraction: number) => void;
  },
) {
  const target = new media.BufferTarget();
  const output = new media.Output({
    format: new media.Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });
  const videoSource = new media.VideoSampleSource({
    codec: 'avc',
    bitrate: plan.videoBitrate,
    keyFrameInterval: 2,
  });
  // Track không đặt tên, ngôn ngữ hay thẻ nào để MP4 không có `udta`.
  output.addVideoTrack(videoSource, { frameRate: plan.fps });
  const audioSource = sound
    ? new media.AudioSampleSource({
        codec: 'aac',
        bitrate: plan.audioBitrate,
        transform: { numberOfChannels: channels },
      })
    : null;
  if (audioSource) output.addAudioTrack(audioSource);
  await output.start();

  let poster: Blob | null = null;
  try {
    const frames = new media.CanvasSink(track, {
      width: plan.width,
      height: plan.height,
      fit: 'contain',
    });
    const keep = frameGate(plan.fps);
    for await (const frame of frames.canvases(0, plan.seconds)) {
      if (!keep(frame.timestamp)) continue;
      poster ??= await canvasBlob(frame.canvas);
      const sample = new media.VideoSample(frame.canvas, {
        timestamp: frame.timestamp,
        duration: Math.min(frame.duration, 1 / plan.fps),
      });
      await videoSource.add(sample);
      sample.close();
      onProgress?.(Math.min(0.99, frame.timestamp / plan.seconds));
    }
    videoSource.close();
    if (sound && audioSource) {
      for await (const sample of new media.AudioSampleSink(sound).samples(
        0,
        plan.seconds,
      )) {
        if (sample.timestamp < plan.seconds) await audioSource.add(sample);
        sample.close();
      }
      audioSource.close();
    }
    await output.finalize();
  } catch (cause) {
    await output.cancel();
    throw cause;
  }
  if (!target.buffer || !poster)
    throw new VideoCompressError('Không lấy được khung hình nào từ video.');
  onProgress?.(1);
  return {
    video: new File([target.buffer], 'story.mp4', { type: 'video/mp4' }),
    poster: new File([poster], 'story-poster.jpg', { type: 'image/jpeg' }),
  };
}
