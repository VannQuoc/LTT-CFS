import * as argon2 from 'argon2';
import { PasswordHashBusy } from '../application/ports.js';
import type { PasswordHasher } from '../application/ports.js';

type HashLimits = {
  maxConcurrent: number;
  maxQueued: number;
  retryAfterSeconds: number;
};

// Cost floor from Plan 3 §4.1 and node-argon2's defaults at the pinned version.
const argon2id = { type: argon2.argon2id, memoryCost: 64 * 1024 };

export class Argon2Passwords implements PasswordHasher {
  readonly #limits: () => Readonly<HashLimits>;
  readonly #waiting: Array<() => void> = [];
  #running = 0;

  constructor(limits: HashLimits | (() => HashLimits)) {
    if (typeof limits === 'function') {
      this.#limits = limits;
      return;
    }
    if (
      !Number.isSafeInteger(limits.maxConcurrent) ||
      limits.maxConcurrent < 1 ||
      limits.maxConcurrent > 2 ||
      !Number.isSafeInteger(limits.maxQueued) ||
      limits.maxQueued < 0 ||
      !Number.isSafeInteger(limits.retryAfterSeconds) ||
      limits.retryAfterSeconds < 1
    ) {
      throw new Error('Giới hạn hàng đợi xác minh không hợp lệ.');
    }
    const fixed = { ...limits };
    this.#limits = () => fixed;
  }

  hash(password: string) {
    return this.#run(() => argon2.hash(password, argon2id));
  }

  verify(passwordHash: string | undefined, password: string) {
    return this.#run(async () => {
      if (passwordHash === undefined) {
        await argon2.hash(password, argon2id);
        return false;
      }
      return argon2.verify(passwordHash, password);
    });
  }

  async #run<T>(work: () => Promise<T>): Promise<T> {
    this.#resumeWaiting();
    const { maxConcurrent, maxQueued, retryAfterSeconds } = this.#limits();
    if (this.#running < maxConcurrent) {
      this.#running++;
    } else {
      if (this.#waiting.length >= maxQueued) {
        throw new PasswordHashBusy(retryAfterSeconds);
      }
      await new Promise<void>((resume) => this.#waiting.push(resume));
    }

    try {
      return await work();
    } finally {
      this.#running--;
      this.#resumeWaiting();
    }
  }

  #resumeWaiting() {
    const { maxConcurrent } = this.#limits();
    while (this.#running < maxConcurrent) {
      const resume = this.#waiting.shift();
      if (!resume) return;
      this.#running++;
      resume();
    }
  }
}
