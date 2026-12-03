import { confessionColorFor } from '@ltt/design-tokens';
import { MaskHappyIcon } from '@phosphor-icons/react/dist/ssr';
import type { ReactNode } from 'react';

export function ConfessionCard({
  body,
  colorSeed,
  number,
  meta,
  action,
  anchor,
}: {
  body: string;
  colorSeed: number;
  number?: number;
  meta?: ReactNode;
  action?: ReactNode;
  anchor?: string;
}) {
  const color = confessionColorFor(number ?? colorSeed);
  return (
    <article
      id={anchor}
      tabIndex={anchor ? -1 : undefined}
      className="confession-card"
      style={{
        background: 'var(--color-' + color + ')',
        color: 'var(--color-' + color + '-fg)',
      }}
    >
      <header className="post-heading">
        <MaskHappyIcon aria-hidden="true" size={24} />
        <strong>
          {number === undefined ? 'Confession' : '#CFS ' + number}
        </strong>
        {meta && <span className="post-meta">{meta}</span>}
      </header>
      <p className="post-body">{body}</p>
      {action && <footer className="post-actions">{action}</footer>}
    </article>
  );
}
