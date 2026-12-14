import { realtimeFrame, realtimeUpdate } from '@ltt/contracts';

export type Principal = {
  userId: string;
  sessionId: string;
  expiresAt: number;
};
export type Socket = {
  send: (value: string) => number;
  buffered: () => number;
  close: (code: number) => void;
  ping: () => void;
};
type Limits = {
  authMs: number;
  warnMs: number;
  graceMs: number;
  leaseMs: number;
  heartbeatMs: number;
  frames: number;
  frameBytes: number;
  perSocketBytes: number;
  totalBytes: number;
  perIp: number;
  connections: number;
  subscriptions: number;
  presenceAuthorizationMs: number;
  typingMs: number;
  typingIntervalMs: number;
};
type Typing = { conversationId: string; active: boolean };
type Hooks = {
  consume: (ticket: string) => Promise<Principal | undefined>;
  online: (principal: Principal, connectionId: string) => Promise<void>;
  offline: (principal: Principal, connectionId: string) => void;
  presence: (actor: string, users: string[]) => Promise<string[]>;
  watch: (actor: string, id: string) => Promise<boolean>;
  typing: (actor: string, input: Typing) => Promise<void>;
};
type State = {
  id: string;
  ip: string;
  start: number;
  since: number;
  count: number;
  pong: number;
  principal?: Principal;
  busy?: boolean;
  warned?: boolean;
  waiting?: boolean;
  watches?: string[];
  presence?: Map<string, boolean>;
  presenceCheckedAt?: number;
  room?: string | null;
  typingAt?: number;
  buffered: number;
};

const secondMs = 1000;
const closed = {
  authentication: 4401,
  forbidden: 4403,
  slow: 1013,
  protocol: 1008,
} as const;

export class SessionHub {
  readonly #sockets = new Map<Socket, State>();
  readonly #users = new Map<string, Set<Socket>>();
  readonly #ips = new Map<string, number>();
  readonly #limits: () => Limits;
  readonly #hooks: Hooks;
  readonly #now: () => number;
  #queued = 0;
  #heartbeat = 0;

  constructor(limits: () => Limits, hooks: Hooks, now = Date.now) {
    this.#limits = limits;
    this.#hooks = hooks;
    this.#now = now;
  }

  users() {
    return this.#users.keys();
  }
  watchers() {
    return new Set(
      [...this.#sockets.values()].flatMap(({ watches }) => watches ?? []),
    );
  }
  open(socket: Socket, ip: string, id: string) {
    const { connections, perIp } = this.#limits();
    const count = this.#ips.get(ip) ?? 0;
    if (this.#sockets.size >= connections || count >= perIp) {
      socket.close(closed.slow);
      return;
    }
    const now = this.#now();
    this.#sockets.set(socket, {
      ip,
      id,
      start: now,
      since: now,
      pong: now,
      count: 0,
      buffered: 0,
    });
    this.#ips.set(ip, count + 1);
  }

  private releaseIp(ip: string) {
    const count = this.#ips.get(ip) ?? 0;
    if (count <= 1) this.#ips.delete(ip);
    else this.#ips.set(ip, count - 1);
  }
  remove(socket: Socket) {
    const connection = this.#sockets.get(socket);
    if (!connection) return;
    this.#sockets.delete(socket);
    this.#queued -= connection.buffered;
    if (!connection.principal) this.releaseIp(connection.ip);
    else {
      const { userId } = connection.principal;
      const sockets = this.#users.get(userId);
      sockets?.delete(socket);
      if (!sockets?.size) this.#users.delete(userId);
      this.#hooks.offline(connection.principal, connection.id);
    }
  }
  private close(socket: Socket, code: number) {
    this.remove(socket);
    socket.close(code);
  }
  disconnect(socket: Socket) {
    this.close(socket, closed.slow);
  }
  closeAll(code: number = closed.slow) {
    for (const socket of this.#sockets.keys()) this.close(socket, code);
  }
  revoke(sessionId: string) {
    for (const [socket, state] of this.#sockets)
      if (state.principal?.sessionId === sessionId)
        this.close(socket, closed.forbidden);
  }
  pong(socket: Socket) {
    const state = this.#sockets.get(socket);
    if (state) state.pong = this.#now();
  }
  drain(socket: Socket) {
    const state = this.#sockets.get(socket);
    if (!state) return;
    const bytes = socket.buffered();
    this.#queued += bytes - state.buffered;
    state.buffered = bytes;
  }
  private send(socket: Socket, frame: object) {
    if (!this.#sockets.has(socket)) return;
    this.drain(socket);
    const value = JSON.stringify(frame);
    const limits = this.#limits();
    if (
      socket.buffered() + Buffer.byteLength(value) > limits.perSocketBytes ||
      socket.send(value) === 2
    ) {
      this.close(socket, closed.slow);
      return;
    }
    this.drain(socket);
    while (this.#queued > limits.totalBytes) {
      let largest: [Socket, State] | undefined;
      for (const entry of this.#sockets)
        if (!largest || entry[1].buffered > largest[1].buffered)
          largest = entry;
      if (!largest) return;
      this.close(largest[0], closed.slow);
    }
  }
  private live(state: State) {
    return state.principal && state.principal.expiresAt > this.#now()
      ? state.principal
      : undefined;
  }

  async frame(socket: Socket, data: Uint8Array, binary = false) {
    const state = this.#sockets.get(socket);
    if (!state) return;
    const limits = this.#limits();
    if (binary || data.byteLength > limits.frameBytes)
      return this.close(socket, closed.protocol);
    const now = this.#now();
    if (now - state.since >= secondMs) {
      state.since = now;
      state.count = 0;
    }
    if (++state.count > limits.frames)
      return this.close(socket, closed.protocol);
    let input: unknown;
    try {
      input = JSON.parse(Buffer.from(data).toString('utf8'));
    } catch {
      return this.close(socket, closed.protocol);
    }
    const frame = realtimeFrame.safeParse(input);
    if (!frame.success || state.busy) return;
    const { t } = frame.data;
    if (t === 'auth') {
      state.busy = true;
      try {
        const next = await this.#hooks.consume(frame.data.d.ticket);
        if (!this.#sockets.has(socket)) return;
        if (!next || next.expiresAt <= this.#now())
          return this.close(socket, closed.authentication);
        const old = state.principal;
        if (
          old &&
          (old.userId !== next.userId || old.sessionId !== next.sessionId)
        )
          return this.close(socket, closed.forbidden);
        if (!old) this.releaseIp(state.ip);
        state.principal = next;
        state.warned = false;
        state.waiting = false;
        const sockets = this.#users.get(next.userId) ?? new Set();
        sockets.add(socket);
        this.#users.set(next.userId, sockets);
        await this.#hooks.online(next, state.id);
        if (!this.#sockets.has(socket)) {
          this.#hooks.offline(next, state.id);
          return;
        }
        this.send(socket, {
          t: 'auth.ok',
          d: { expiresAt: new Date(next.expiresAt).toISOString() },
        });
      } catch {
        if (this.#sockets.has(socket))
          this.close(socket, closed.authentication);
      } finally {
        state.busy = false;
      }
      return;
    }
    const principal = this.live(state);
    if (!principal) return;
    state.busy = true;
    try {
      if (t === 'ping') this.send(socket, { t: 'pong' });
      if (t === 'presence.subscribe') {
        const users = [...new Set(frame.data.d.userIds)];
        if (users.length > limits.subscriptions)
          return this.close(socket, closed.protocol);
        state.watches = await this.#hooks.presence(principal.userId, users);
        delete state.presence;
        delete state.presenceCheckedAt;
      }
      if (t === 'conversation.watch') {
        const id = frame.data.d.conversationId;
        state.room =
          id && (await this.#hooks.watch(principal.userId, id)) ? id : null;
      }
      if (
        t === 'typing' &&
        state.room === frame.data.d.conversationId &&
        (state.typingAt === undefined ||
          now - state.typingAt >= limits.typingIntervalMs)
      ) {
        state.typingAt = now;
        await this.#hooks.typing(principal.userId, frame.data.d);
      }
    } finally {
      state.busy = false;
    }
  }

  deliver(userId: string, input: unknown) {
    const update = realtimeUpdate.safeParse(input);
    if (!update.success) return;
    const { type, pts, ...data } = update.data;
    for (const socket of this.#users.get(userId) ?? []) {
      const state = this.#sockets.get(socket);
      if (state && this.live(state))
        this.send(socket, { t: type, d: data, pts });
    }
  }
  typing(userId: string, input: Typing) {
    for (const socket of this.#users.get(userId) ?? []) {
      const state = this.#sockets.get(socket);
      if (state && this.live(state) && state.room === input.conversationId)
        this.send(socket, {
          t: 'typing',
          d: { ...input, ttlMs: this.#limits().typingMs },
        });
    }
  }
  async presence(states: ReadonlyMap<string, boolean>) {
    const audiences = new Map<string, Promise<string[]>>();
    const now = this.#now();
    const refreshBefore = now - this.#limits().presenceAuthorizationMs;
    for (const [socket, state] of this.#sockets) {
      const principal = this.live(state);
      if (!principal || !state.watches?.length) continue;
      const watching = state.watches;
      if (
        state.presenceCheckedAt !== undefined &&
        state.presenceCheckedAt > refreshBefore &&
        watching.every(
          (id) =>
            state.presence?.has(id) &&
            state.presence.get(id) === states.get(id),
        )
      )
        continue;
      const key = JSON.stringify([principal.userId, watching]);
      let lookup = audiences.get(key);
      if (!lookup) {
        lookup = this.#hooks.presence(principal.userId, watching);
        audiences.set(key, lookup);
      }
      const permitted = await lookup;
      if (
        !this.#sockets.has(socket) ||
        !this.live(state) ||
        state.watches !== watching
      )
        continue;
      const snapshot = new Map<string, boolean>();
      for (const id of permitted) {
        const status = states.get(id);
        if (status !== undefined) snapshot.set(id, status);
      }
      const removed = watching.filter(
        (id) => !permitted.includes(id) && state.presence?.get(id) === true,
      );
      const items = permitted.flatMap((userId) => {
        const online = snapshot.get(userId);
        return online !== undefined && online !== state.presence?.get(userId)
          ? [{ userId, online }]
          : [];
      });
      state.presence = snapshot;
      state.presenceCheckedAt = now;
      state.watches = permitted;
      items.push(...removed.map((userId) => ({ userId, online: false })));
      if (items.length) this.send(socket, { t: 'presence', d: { items } });
    }
  }
  async tick() {
    const now = this.#now();
    const limits = this.#limits();
    const heartbeat = now - this.#heartbeat >= limits.heartbeatMs;
    const leases: Promise<void>[] = [];
    if (heartbeat) this.#heartbeat = now;
    for (const [socket, state] of this.#sockets) {
      const principal = state.principal;
      if (!principal && now - state.start >= limits.authMs)
        this.close(socket, closed.authentication);
      else if (principal && now >= principal.expiresAt + limits.graceMs)
        this.close(socket, closed.authentication);
      else if (principal && now >= principal.expiresAt && !state.waiting) {
        state.waiting = true;
        this.#hooks.offline(principal, state.id);
        this.send(socket, { t: 'auth.required' });
      } else if (
        principal &&
        now >= principal.expiresAt - limits.warnMs &&
        !state.warned &&
        !state.waiting
      ) {
        state.warned = true;
        this.send(socket, { t: 'auth.expiring' });
      }
      if (heartbeat && this.#sockets.has(socket)) {
        if (now - state.pong >= limits.leaseMs)
          this.close(socket, closed.authentication);
        else {
          socket.ping();
          if (principal && this.live(state))
            leases.push(
              this.#hooks.online(principal, state.id).catch(() => {
                if (this.#sockets.has(socket)) this.disconnect(socket);
              }),
            );
        }
      }
    }
    await Promise.all(leases);
  }
}
