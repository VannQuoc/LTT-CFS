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
          'min-h-11 min-w-0 rounded-sm border bg-bg-subtle px-3 text-[length:var(--text-15)] text-fg placeholder:text-fg-muted',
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
