import type {
  RealtimeClient,
  RealtimeUpdate,
} from '../../shared/api/realtime-client';
import { realtimeUpdate } from '../../shared/api/realtime-client';
import { backoff, judge } from './sequence';

export type RealtimeStatus = 'off' | 'connecting' | 'live' | 'offline';
export type TypingEvent = {
  conversationId: string;
  active: boolean;
  ttlMs: number;
};
type Events = {
  status: RealtimeStatus;
  update: RealtimeUpdate;
  /** Vừa đồng bộ lại sau khi mất kết nối hoặc mốc bị đặt lại. */
  resync: { reset: boolean };
  typing: TypingEvent;
  presence: { userId: string; online: boolean }[];
};
type Listener<K extends keyof Events> = (value: Events[K]) => void;

const closeCodes = { invalidTicket: 4401, revoked: 4403 } as const;

/**
 * Một kết nối WebSocket cho mỗi tab. Xin vé qua Gateway, xác thực bằng frame
 * `auth`, giữ thứ tự `pts`, gọi đồng bộ khi có khoảng trống hoặc kết nối lại.
 * Không giữ nội dung tin: chỉ báo cho màn hình đọc lại qua HTTP.
 */
export class RealtimeConnection {
  #socket: WebSocket | null = null;
  #status: RealtimeStatus = 'off';
  #pts: number | null = null;
  #attempt = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #stopped = true;
  #queue: Promise<void> = Promise.resolve();
  #listeners = new Map<keyof Events, Set<(value: never) => void>>();
  #watch: string | null = null;
  #presence: string[] = [];

  constructor(
    private readonly client: RealtimeClient,
    private readonly url: () => string,
  ) {}

  get status() {
    return this.#status;
  }

  on<K extends keyof Events>(event: K, listener: Listener<K>) {
    const set = this.#listeners.get(event) ?? new Set();
    set.add(listener as (value: never) => void);
    this.#listeners.set(event, set);
    return () => set.delete(listener as (value: never) => void);
  }

  #emit<K extends keyof Events>(event: K, value: Events[K]) {
    for (const listener of this.#listeners.get(event) ?? [])
      (listener as Listener<K>)(value);
  }

  #setStatus(status: RealtimeStatus) {
    if (this.#status === status) return;
    this.#status = status;
    this.#emit('status', status);
  }

  start() {
    if (!this.#stopped) return;
    this.#stopped = false;
    void this.#open();
  }

  stop() {
    this.#stopped = true;
    clearTimeout(this.#timer);
    this.#socket?.close(1000);
    this.#socket = null;
    this.#setStatus('off');
  }

  /** Đang mở đoạn chat nào (để nhận `typing`); null khi rời màn hình. */
  watch(conversationId: string | null) {
    this.#watch = conversationId;
    this.#send({ t: 'conversation.watch', d: { conversationId } });
  }

  subscribePresence(userIds: string[]) {
    this.#presence = userIds;
    this.#send({ t: 'presence.subscribe', d: { userIds } });
  }

  typing(conversationId: string, active: boolean) {
    this.#send({ t: 'typing', d: { conversationId, active } });
  }

  #send(frame: object) {
    if (this.#status === 'live' && this.#socket?.readyState === WebSocket.OPEN)
      this.#socket.send(JSON.stringify(frame));
  }

  async #authenticate(socket: WebSocket) {
    const { ticket } = await this.client.ticket();
    if (socket.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ t: 'auth', d: { ticket } }));
  }

  async #open() {
    if (this.#stopped) return;
    this.#setStatus('connecting');
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url());
    } catch {
      this.#retry();
      return;
    }
    this.#socket = socket;
    socket.addEventListener('open', () => {
      this.#authenticate(socket).catch(() => socket.close(4000));
    });
    socket.addEventListener('message', (event) => {
      if (typeof event.data === 'string') this.#receive(socket, event.data);
    });
    socket.addEventListener('close', (event) => {
      if (this.#socket !== socket) return;
      this.#socket = null;
      if (this.#stopped) return;
      if (event.code === closeCodes.revoked) {
        // Phiên bị thu hồi: không tự kết nối lại; trang sẽ về đăng nhập.
        this.#setStatus('offline');
        return;
      }
      this.#retry();
    });
  }

  #retry() {
    this.#setStatus('offline');
    if (this.#stopped) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#open(), backoff(this.#attempt));
    this.#attempt += 1;
  }

  #receive(socket: WebSocket, raw: string) {
    let frame: { t?: unknown; d?: unknown; pts?: unknown };
    try {
      frame = JSON.parse(raw);
    } catch {
      return;
    }
    switch (frame.t) {
      case 'auth.ok':
        this.#attempt = 0;
        this.#setStatus('live');
        if (this.#watch) this.watch(this.#watch);
        if (this.#presence.length) this.subscribePresence(this.#presence);
        this.#enqueue(() => this.#sync());
        return;
      case 'auth.expiring':
      case 'auth.required':
        this.#authenticate(socket).catch(() => socket.close(4000));
        return;
      case 'typing': {
        const d = frame.d as Partial<TypingEvent> | undefined;
        if (d?.conversationId && typeof d.active === 'boolean')
          this.#emit('typing', {
            conversationId: d.conversationId,
            active: d.active,
            ttlMs: typeof d.ttlMs === 'number' ? d.ttlMs : 0,
          });
        return;
      }
      case 'presence': {
        const items = (frame.d as { items?: unknown })?.items;
        if (Array.isArray(items))
          this.#emit(
            'presence',
            items.filter(
              (item): item is { userId: string; online: boolean } =>
                typeof item?.userId === 'string' &&
                typeof item?.online === 'boolean',
            ),
          );
        return;
      }
      case 'pong':
        return;
      default: {
        const parsed = realtimeUpdate.safeParse({
          ...(frame.d as object),
          type: frame.t,
          pts: frame.pts,
        });
        if (parsed.success) this.#enqueue(() => this.#apply(parsed.data));
      }
    }
  }

  #enqueue(task: () => Promise<void>) {
    this.#queue = this.#queue.then(task).catch(() => undefined);
  }

  async #apply(update: RealtimeUpdate) {
    const verdict = judge(this.#pts, update.pts);
    if (verdict === 'duplicate') return;
    if (verdict === 'gap') return this.#sync();
    this.#pts = update.pts;
    this.#emit('update', update);
  }

  /** Đồng bộ từ mốc đã áp dụng; mốc chưa có thì lấy mốc mới của server. */
  async #sync() {
    let reset = this.#pts === null;
    for (let page = 0; page < 50; page += 1) {
      const result = await this.client.sync(this.#pts ?? 0);
      if (result.reset) {
        reset = true;
        this.#pts = result.pts;
        break;
      }
      for (const item of result.items) {
        if (this.#pts !== null && item.pts <= this.#pts) continue;
        // Lần đầu chỉ lấy mốc; màn hình tự tải trạng thái hiện tại qua HTTP.
        if (!reset) this.#emit('update', item);
        this.#pts = item.pts;
      }
      this.#pts = Math.max(this.#pts ?? 0, result.pts);
      if (!result.more) break;
    }
    this.#emit('resync', { reset });
  }
}
