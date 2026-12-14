import * as argon2 from 'argon2';
import { settingsRegistry } from '@ltt/contracts';
import type { SettingValue } from '@ltt/contracts';
import { PasswordHashBusy } from '../application/ports.js';
import type { PasswordHasher } from '../application/ports.js';

type HashLimits = {
  maxConcurrent: number;
  maxQueued: number;
  retryAfterSeconds: number;
};

type Cost = SettingValue<'auth.hash.argon2Cost'>;

export class Argon2Passwords implements PasswordHasher {
  readonly #limits: () => Readonly<HashLimits>;
  readonly #cost: () => Cost;
  readonly #waiting: Array<() => void> = [];
  #running = 0;

  constructor(
    limits: HashLimits | (() => HashLimits),
    cost = () => settingsRegistry['auth.hash.argon2Cost'].default,
  ) {
    this.#cost = cost;
    if (typeof limits === 'function') {
      this.#limits = limits;
      return;
    }
    if (
      !settingsRegistry['auth.hash.maxConcurrent'].schema.safeParse(
        limits.maxConcurrent,
      ).success ||
      !settingsRegistry['auth.hash.maxQueued'].schema.safeParse(
        limits.maxQueued,
      ).success ||
      !settingsRegistry['auth.hash.retryAfterSeconds'].schema.safeParse(
        limits.retryAfterSeconds,
      ).success
    ) {
      throw new Error('Giới hạn hàng đợi xác minh không hợp lệ.');
    }
    const fixed = { ...limits };
    this.#limits = () => fixed;
  }

  hash(password: string) {
    return this.#run(() => this.#hash(password));
  }

  #hash(password: string) {
    const { memoryKiB, timeCost, parallelism } = this.#cost();
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: memoryKiB,
      timeCost,
      parallelism,
    });
  }

  verify(passwordHash: string | undefined, password: string) {
    return this.#run(async () => {
      if (passwordHash === undefined) {
        await this.#hash(password);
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
