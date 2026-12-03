import type { ReactNode } from 'react';
import { Avatar } from '@/shared/ui';

export function PostCard({
  displayName,
  meta,
  body,
  action,
  anchor,
}: {
  displayName: string;
  meta?: ReactNode;
  body: string;
  action?: ReactNode;
  anchor: string;
}) {
  return (
    <article className="plain-post" id={anchor} tabIndex={-1}>
      <Avatar name={displayName} />
      <div className="post-main">
        <header className="post-heading">
          <strong>{displayName}</strong>
          {meta && <span className="post-meta">{meta}</span>}
        </header>
        <p className="post-body">{body}</p>
        {action && <footer className="post-actions">{action}</footer>}
      </div>
    </article>
  );
}
