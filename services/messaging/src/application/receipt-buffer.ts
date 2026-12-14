export type BufferedReceipt = {
  conversationId: string;
  userId: string;
  delivered: number;
  seen: number;
  due: number;
};

export class ReceiptBuffer {
  readonly #entries = new Map<string, BufferedReceipt>();
  readonly #now: () => number;

  constructor(now = () => performance.now()) {
    this.#now = now;
  }

  add(input: Omit<BufferedReceipt, 'due'>, delay: number, capacity: number) {
    const key = `${input.conversationId}:${input.userId}`;
    const current = this.#entries.get(key);
    if (current) {
      current.delivered = Math.max(current.delivered, input.delivered);
      current.seen = Math.max(current.seen, input.seen);
    } else {
      if (this.#entries.size >= capacity) return false;
      this.#entries.set(key, { ...input, due: this.#now() + delay });
    }
    return true;
  }

  take(batch: number, force: boolean) {
    const output: BufferedReceipt[] = [];
    const now = this.#now();
    for (const [key, entry] of this.#entries) {
      if (force || entry.due <= now) {
        this.#entries.delete(key);
        output.push(entry);
        if (output.length === batch) break;
      }
    }
    return output;
  }
}
