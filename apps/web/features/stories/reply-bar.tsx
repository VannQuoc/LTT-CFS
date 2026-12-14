'use client';

import { PaperPlaneRightIcon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { storyClient } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import type { Story, StoryInteraction } from '@/shared/api/story-client';
import { personName, reactions } from './model';

function failure(cause: unknown) {
  if (cause instanceof P1Error && cause.status === 403)
    return 'Bạn chưa nhắn được cho người này.';
  if (cause instanceof P1Error && cause.status === 404)
    return 'Story đã hết hạn.';
  if (cause instanceof P1Error && cause.status === 429)
    return 'Bạn gửi nhanh quá, chờ một chút nhé.';
  return 'Chưa gửi được, thử lại nhé.';
}

/** Trả lời hoặc thả cảm xúc story; server gửi thành tin nhắn trực tiếp. */
export function ReplyBar({
  story,
  onFocusChange,
}: {
  story: Story;
  onFocusChange: (focused: boolean) => void;
}) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  // Giữ mã tin khi thử lại để server không tạo tin trùng (stories.md).
  const retryId = useRef<string>(undefined);
  const name = personName(story.author);

  async function send(input: StoryInteraction) {
    if (pending) return;
    setPending(true);
    try {
      const result = await storyClient.interact(story.id, input);
      retryId.current = undefined;
      if (input.kind === 'reply') setText('');
      toast(
        input.kind === 'reply'
          ? 'Đã gửi trả lời tới ' + name + '.'
          : 'Đã gửi cảm xúc tới ' + name + '.',
        {
          action: {
            label: 'Xem tin nhắn',
            onClick: () =>
              router.push(
                '/messages/' + encodeURIComponent(result.conversationId),
              ),
          },
        },
      );
    } catch (cause) {
      toast.error(failure(cause));
    } finally {
      setPending(false);
    }
  }

  const clientMessageId = () => {
    retryId.current ??= crypto.randomUUID();
    return retryId.current;
  };

  return (
    <div className="story-reply">
      <ul className="story-reactions" aria-label="Thả cảm xúc">
        {reactions.map((reaction) => (
          <li key={reaction.id}>
            <button
              type="button"
              aria-label={reaction.label}
              title={reaction.label}
              disabled={pending}
              onClick={() =>
                void send({
                  kind: 'reaction',
                  reaction: reaction.id,
                  clientMessageId: crypto.randomUUID(),
                })
              }
            >
              {reaction.emoji}
            </button>
          </li>
        ))}
      </ul>
      <form
        className="story-reply-form"
        onSubmit={(event) => {
          event.preventDefault();
          const value = text.trim();
          if (value)
            void send({
              kind: 'reply',
              text: value,
              clientMessageId: clientMessageId(),
            });
        }}
      >
        <input
          className="story-reply-input"
          value={text}
          placeholder={'Trả lời ' + name + '…'}
          aria-label={'Trả lời story của ' + name}
          enterKeyHint="send"
          onFocus={() => onFocusChange(true)}
          onBlur={() => onFocusChange(false)}
          onChange={(event) => {
            setText(event.target.value);
            retryId.current = undefined;
          }}
        />
        <button
          type="submit"
          className="story-reply-send"
          aria-label="Gửi trả lời"
          disabled={pending || !text.trim()}
        >
          <PaperPlaneRightIcon size={20} weight="fill" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
