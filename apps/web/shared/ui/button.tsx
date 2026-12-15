import { Slot, Slottable } from '@radix-ui/react-slot';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

const variants = {
  // Nút mực có bóng lệch màu nhấn như bản mẫu design lab (lớp .btn-ink ở app/app.css).
  primary: 'btn-ink',
  secondary:
    'border-[1.5px] border-border-strong bg-transparent text-fg hover:border-fg',
  ghost: 'bg-transparent text-accent-ink hover:bg-bg-subtle',
  danger: 'bg-danger text-on-danger hover:opacity-90',
} as const;

const sizes = {
  sm: 'min-h-11 gap-1 px-3.5 text-[length:var(--text-13)] rounded-[11px]',
  md: 'min-h-11 gap-2 px-[18px] text-[length:var(--text-15)] rounded-md',
} as const;

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  /** Đang xử lý: khoá nút, giữ nguyên nhãn (không spinner toàn màn hình, Plan 2 §2). */
  pending?: boolean;
  icon?: ReactNode;
  asChild?: boolean;
};

/** Nhãn nút là động từ ngắn ("Gửi confession"), không "OK" (Plan 2 §3.8). */
export function Button({
  variant = 'primary',
  size = 'md',
  pending = false,
  icon,
  asChild = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : 'button';
  return (
    <Component
      type={asChild ? undefined : type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cn(
        'inline-flex items-center justify-center font-semibold transition-[opacity,background-color,border-color,transform,box-shadow] duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {icon}
      {asChild ? <Slottable>{children}</Slottable> : children}
    </Component>
  );
}
