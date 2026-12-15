import type { CSSProperties } from 'react';
import { UserIcon } from '@phosphor-icons/react/dist/ssr';
import { cn } from './cn';
import { initials as toInitials } from './initials';

const sizes = {
  sm: 'size-8 text-[length:var(--text-13)]',
  md: 'size-10 text-[length:var(--text-15)]',
  lg: 'size-16 text-[length:var(--text-20)]',
  xl: 'size-24 text-[length:var(--text-28)]',
} as const;

export type AvatarProps = {
  size?: keyof typeof sizes;
  online?: boolean;
} & (
  | { anonymous: true; name?: never; src?: never }
  | { anonymous?: false; name: string; src?: string }
);

/** Sắc độ pastel cố định theo tên, giống avatar chữ của bản mẫu design lab. */
export function avatarHue(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) % 360;
  return hash;
}

/**
 * Avatar người dùng. Ẩn danh luôn là một hình chung, không suy ra từ người đăng
 * để không lộ danh tính (AGENTS.md §5).
 */
export function Avatar(props: AvatarProps) {
  const { size = 'md', online = false } = props;
  const initials = props.anonymous ? '' : toInitials(props.name);
  return (
    <span className={cn('relative inline-flex shrink-0', sizes[size])}>
      <span
        className={cn(
          'inline-flex size-full items-center justify-center overflow-hidden rounded-full font-heading font-semibold',
          props.anonymous || props.src
            ? 'bg-bg-subtle text-fg-muted'
            : 'avatar-tint',
        )}
        style={
          props.anonymous || props.src
            ? undefined
            : ({ '--av-h': avatarHue(props.name) } as CSSProperties)
        }
      >
        {props.anonymous ? (
          <UserIcon aria-label="Ẩn danh" size="55%" weight="fill" />
        ) : props.src ? (
          <img
            src={props.src}
            alt={props.name}
            className="size-full object-cover"
          />
        ) : (
          <span aria-label={props.name}>{initials}</span>
        )}
      </span>
      {online ? (
        <span
          aria-label="Đang hoạt động"
          className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-bg bg-success"
        />
      ) : null}
    </span>
  );
}
