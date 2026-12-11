import type { ReactionSummary } from '@/shared/api/p1-client';

/**
 * Nhãn của các loại trong `content.reaction.kinds` mặc định. Loại server có mà web
 * chưa biết vẫn được đếm, chỉ không có nút trong bảng chọn.
 */
export const reactionKinds = [
  { kind: 'like', emoji: '❤️', label: 'Thích' },
  { kind: 'love', emoji: '🥰', label: 'Thương' },
  { kind: 'haha', emoji: '😆', label: 'Haha' },
  { kind: 'wow', emoji: '😮', label: 'Wow' },
  { kind: 'sad', emoji: '😢', label: 'Buồn' },
  { kind: 'angry', emoji: '😠', label: 'Phẫn nộ' },
] as const;

export const defaultReaction = 'like';

export function reactionLabel(kind: string | null) {
  return reactionKinds.find((item) => item.kind === kind);
}

export const reactionKey = (id: string) => ['reaction', id] as const;

export function emptySummary(id: string): ReactionSummary {
  return { target: 'post', id, counts: {}, total: 0, mine: null };
}

/** Đổi cảm xúc của người xem trên bản tóm tắt, dùng cho cập nhật lạc quan. */
export function applyReaction(
  summary: ReactionSummary,
  kind: string | null,
): ReactionSummary {
  const counts = { ...summary.counts };
  if (summary.mine) {
    const left = (counts[summary.mine] ?? 1) - 1;
    if (left > 0) counts[summary.mine] = left;
    else delete counts[summary.mine];
  }
  if (kind) counts[kind] = (counts[kind] ?? 0) + 1;
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  return { ...summary, counts, total, mine: kind };
}

type Waiter = {
  resolve: (summary: ReactionSummary) => void;
  reject: (cause: unknown) => void;
};

/**
 * Gom các bài đang hiện trên màn trong cùng một nhịp thành một lần gọi
 * `GET /content/reactions` (tối đa `content.reaction.maxBatch`, mặc định 50 ID).
 */
export function createReactionLoader(
  load: (ids: string[]) => Promise<ReactionSummary[]>,
  maxBatch = 50,
) {
  let queue = new Map<string, Waiter[]>();
  let scheduled = false;

  function flush() {
    scheduled = false;
    const batch = queue;
    queue = new Map();
    const ids = [...batch.keys()];
    for (let start = 0; start < ids.length; start += maxBatch) {
      const chunk = ids.slice(start, start + maxBatch);
      load(chunk).then(
        (items) => {
          const found = new Map(items.map((item) => [item.id, item]));
          for (const id of chunk)
            for (const waiter of batch.get(id) ?? [])
              waiter.resolve(found.get(id) ?? emptySummary(id));
        },
        (cause: unknown) => {
          for (const id of chunk)
            for (const waiter of batch.get(id) ?? []) waiter.reject(cause);
        },
      );
    }
  }

  return (id: string) =>
    new Promise<ReactionSummary>((resolve, reject) => {
      queue.set(id, [...(queue.get(id) ?? []), { resolve, reject }]);
      if (!scheduled) {
        scheduled = true;
        setTimeout(flush, 0);
      }
    });
}
