import { useId } from 'react';
import type { InputHTMLAttributes } from 'react';
import { cn } from './cn';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  /** Lỗi nói chuyện gì xảy ra và làm gì tiếp (Plan 2 §3.8). */
  error?: string;
};

export function Input({
  label,
  hint,
  error,
  className,
  id,
  ...props
}: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const noteId = `${inputId}-note`;
  const note = error ?? hint;
  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={inputId}
        className="text-[length:var(--text-13)] font-medium text-fg"
      >
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={cn(
          'min-h-[52px] min-w-0 rounded-[16px] border-[1.5px] bg-bg-elevated px-3.5 text-[length:var(--text-15)] text-fg transition-[border-color,box-shadow] placeholder:text-fg-muted focus:border-accent focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-accent)_16%,transparent)] focus:outline-none',
          error ? 'border-danger' : 'border-border',
          className,
        )}
        {...props}
      />
      {note ? (
        <p
          id={noteId}
          className={cn(
            'text-[length:var(--text-13)]',
            error ? 'text-danger' : 'text-fg-muted',
          )}
        >
          {note}
        </p>
      ) : null}
    </div>
  );
}
