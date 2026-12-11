import { ChatCircleDotsIcon } from '@phosphor-icons/react/dist/ssr';
import type { Metadata } from 'next';
import { EmptyState } from '@/shared/ui';

export const metadata: Metadata = { title: 'Tin nhắn' };

/** Chat thuộc P2: route trả màn "chưa mở" thay vì 404 (screens.md, tính năng tắt). */
export default function MessagesPage() {
  return (
    <main className="page" aria-labelledby="messages-title">
      <div className="page-bar">
        <h1 id="messages-title" className="page-title">
          Tin nhắn
        </h1>
      </div>
      <EmptyState
        icon={<ChatCircleDotsIcon size={24} aria-hidden="true" />}
        title="Tin nhắn chưa mở"
        description="Nhắn tin riêng và nhóm sẽ có ở bản sau. Trong lúc chờ, bạn bình luận dưới bài nhé."
      />
    </main>
  );
}
