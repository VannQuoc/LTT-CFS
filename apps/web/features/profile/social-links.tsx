import {
  DiscordLogoIcon,
  FacebookLogoIcon,
  GithubLogoIcon,
  GlobeIcon,
  InstagramLogoIcon,
  LinkSimpleIcon,
  SpotifyLogoIcon,
  TelegramLogoIcon,
  ThreadsLogoIcon,
  TiktokLogoIcon,
  XLogoIcon,
  YoutubeLogoIcon,
} from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';

/**
 * Nút logo mạng xã hội trong hồ sơ (F04.R15). Zalo và Locket chưa có logo được phép
 * dùng (Q17) nên tạm dùng icon liên kết chung kèm tên.
 */
const platforms: Record<string, { label: string; icon: Icon }> = {
  facebook: { label: 'Facebook', icon: FacebookLogoIcon },
  instagram: { label: 'Instagram', icon: InstagramLogoIcon },
  threads: { label: 'Threads', icon: ThreadsLogoIcon },
  tiktok: { label: 'TikTok', icon: TiktokLogoIcon },
  telegram: { label: 'Telegram', icon: TelegramLogoIcon },
  x: { label: 'X', icon: XLogoIcon },
  youtube: { label: 'YouTube', icon: YoutubeLogoIcon },
  discord: { label: 'Discord', icon: DiscordLogoIcon },
  github: { label: 'GitHub', icon: GithubLogoIcon },
  spotify: { label: 'Spotify', icon: SpotifyLogoIcon },
  zalo: { label: 'Zalo', icon: LinkSimpleIcon },
  locket: { label: 'Locket', icon: LinkSimpleIcon },
  website: { label: 'Trang web', icon: GlobeIcon },
};

export function SocialLinks({
  links,
}: {
  links: readonly { platform: string; url: string; visible: boolean }[];
}) {
  const shown = links.filter(
    (link) => link.visible && link.url.startsWith('https://'),
  );
  if (!shown.length) return null;
  return (
    <ul className="social-links" aria-label="Mạng xã hội">
      {shown.map((link) => {
        const platform = platforms[link.platform] ?? {
          label: link.platform,
          icon: LinkSimpleIcon,
        };
        const PlatformIcon = platform.icon;
        return (
          <li key={link.platform + link.url}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="social-link"
              aria-label={platform.label}
              title={platform.label}
            >
              <PlatformIcon size={18} aria-hidden="true" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
