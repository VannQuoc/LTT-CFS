import { describe, expect, it, vi } from 'vitest';
import type { ErasureLedgerEntry } from '@ltt/contracts';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  canCancelErasure,
  requestErasureDecision,
  runErasureBatch,
  runErasureRetries,
} from '../src/modules/erasure/application/erasure.js';
import { PgErasure } from '../src/modules/erasure/infrastructure/pg-erasure.js';
import { fresh } from '../src/modules/mfa/domain/fresh.js';
import { latestErasureEntries } from '../src/modules/erasure/domain/reconcile.js';

const now = new Date('2026-12-05T00:00:00Z');
const actor = { status: 'active', platformAdmin: false, createdAt: now };

describe('chính sách xoá tài khoản', () => {
  it('yêu cầu đăng nhập lại nếu phiên đã hết hạn xác thực hoặc nằm trong tương lai', () => {
    const createdAt = new Date(now.getTime() - 15 * 60_000);
    expect(requestErasureDecision(actor, fresh(createdAt, now, 15))).toBe(
      'p1.reauth_required',
    );
    expect(
      requestErasureDecision(actor, fresh(actor.createdAt, createdAt, 15)),
    ).toBe('p1.reauth_required');
    expect(requestErasureDecision(actor, true)).toBe('request');
  });

  it('chặn quản trị viên và giữ nguyên yêu cầu đang chờ', () => {
    expect(
      requestErasureDecision({ ...actor, platformAdmin: true }, true),
    ).toBe('p1.conflict');
    expect(
      requestErasureDecision({ ...actor, status: 'pending_erasure' }, false),
    ).toBe('pending');
    expect(canCancelErasure('active')).toBe(false);
    expect(canCancelErasure('pending_erasure')).toBe(true);
  });

  it('chuyển giới hạn lô và giờ hiện tại tới kho xoá', async () => {
    const eraseDue = vi.fn(async () => 3);
    const clock = vi.fn(() => now);
    await expect(runErasureBatch({ eraseDue }, 50, clock)).resolves.toBe(3);
    expect(eraseDue).toHaveBeenCalledExactlyOnceWith(now, 50);
  });

  it('dừng lượt xoá khi yêu cầu liên tục thay đổi sau khi chọn tài khoản', async () => {
    const batchSize = 2;
    let attempts = 0;
    const execute = vi.fn(async () => []);
    const db: ServiceDatabase = {
      execute,
      async transaction(run) {
        attempts += 1;
        if (attempts > 4) throw new Error('Vượt giới hạn số giao dịch.');
        const execute = vi
          .fn()
          .mockResolvedValueOnce([{ id: 'a', email: 'a@example.test' }])
          .mockResolvedValueOnce([]);
        return run({ execute });
      },
      listen: vi.fn(),
      close: vi.fn(),
    };

    await expect(
      new PgErasure(db, 'test-only-key').eraseDue(now, batchSize),
    ).resolves.toBe(0);
    expect(attempts).toBe(4);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('giữ sự kiện mới nhất theo tài khoản và yêu cầu gốc của lần xoá', () => {
    const request = {
      userId: 'a',
      action: 'requested',
      at: '2026-12-01T00:00:00Z',
      dueAt: '2026-12-31T00:00:00Z',
    } satisfies ErasureLedgerEntry;
    const erased = {
      ...request,
      action: 'erased',
      at: '2026-12-31T00:00:00Z',
    } as const;
    const cancelled = {
      ...request,
      userId: 'b',
      action: 'cancelled',
      at: now.toISOString(),
    } as const;
    const otherRequest = { ...request, userId: 'b' };
    const pending = { ...request, userId: 'c', at: now.toISOString() };
    expect([
      ...latestErasureEntries([
        request,
        otherRequest,
        cancelled,
        pending,
        erased,
      ]),
    ]).toEqual([
      { entry: erased, request, version: 2 },
      { entry: cancelled, request: otherRequest, version: 2 },
      { entry: pending, request: pending, version: 1 },
    ]);
  });
});

it('dùng cùng mốc đồng hồ để chọn lượt phát lại và ghi thời điểm mới', async () => {
  const retryIncomplete = vi.fn(async () => 1);
  const clock = vi.fn(() => now);
  await expect(
    runErasureRetries({ retryIncomplete }, 2, 60, clock),
  ).resolves.toBe(1);
  expect(clock).toHaveBeenCalledOnce();
  expect(retryIncomplete).toHaveBeenCalledExactlyOnceWith(
    now,
    new Date('2026-12-04T23:00:00Z'),
    2,
  );
});
