import type { SettingsClient } from '@ltt/service-kit';

export function storyVideoPolicy(
  settings: Pick<SettingsClient, 'get'>,
  school?: string,
) {
  return {
    enabled: settings.get('release.storyVideo', school ? { school } : {}),
    maxBytes: settings.get('media.upload.maxVideoMB') * 1024 * 1024,
    maxSeconds: settings.get('media.upload.maxVideoSeconds'),
    maxLongEdge: settings.get('media.worker.maxVideoHeight'),
    maxFps: settings.get('media.worker.maxVideoFps'),
    ...settings.get('media.worker.videoValidation'),
    timeoutMs: settings.get('media.worker.videoTimeoutSeconds') * 1000,
  };
}
