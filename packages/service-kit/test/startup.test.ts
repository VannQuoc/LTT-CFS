import { expect, it, vi } from 'vitest';
import { bootstrap } from '../src/bootstrap.js';
import { EnvError } from '../src/env.js';

it.each(['configure', 'create', 'initialize', 'listen'] as const)(
  'ghi giai đoạn %s và mã lỗi, giữ message khỏi stderr',
  async (phase) => {
    const lines: string[] = [];
    const warning = vi
      .spyOn(process, 'emitWarning')
      .mockImplementation(() => {});
    const write = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation((line) => {
        lines.push(String(line));
        return true;
      });
    const exit = process.exitCode;
    const error = Object.assign(
      new TypeError('postgres://alice:token@host/db?email=alice@example.test'),
      { code: '28P01' },
    );
    const closed = vi.fn(async () => {});
    try {
      await bootstrap(() => {
        if (phase === 'configure') throw error;
        return {
          name: 'test',
          host: '127.0.0.1',
          port: -1,
          logLevel: 'silent',
          drainMs: 1,
          create() {
            if (phase === 'create') throw error;
            return {
              routes() {},
              async initialize() {
                if (phase === 'initialize') throw error;
              },
              async isReady() {
                return true;
              },
              async stop() {},
              close: closed,
            };
          },
        };
      });
      expect(process.exitCode).toBe(1);
      expect(lines[0]).toBe('Không khởi động được service.\n');
      const diagnostic = JSON.parse(lines[1]!);
      expect(diagnostic.phase).toBe(phase);
      expect(diagnostic.name).toBe(
        phase === 'listen' ? 'RangeError' : 'TypeError',
      );
      if (phase !== 'listen') expect(diagnostic.code).toBe('28P01');
      expect(lines.join('')).not.toMatch(/alice|token|postgres|example|stack/u);
      if (phase === 'initialize' || phase === 'listen')
        expect(closed).toHaveBeenCalledOnce();
    } finally {
      warning.mockRestore();
      write.mockRestore();
      process.exitCode = exit;
    }
  },
);

it('chỉ hiện tên biến với EnvError, bỏ tên và mã chứa thông tin riêng', async () => {
  const lines: string[] = [];
  const write = vi.spyOn(process.stderr, 'write').mockImplementation((line) => {
    lines.push(String(line));
    return true;
  });
  const exit = process.exitCode;
  try {
    await bootstrap(() => {
      throw new EnvError([{ name: 'ERASURE_LEDGER_BUCKET', reason: 'thiếu' }]);
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('ERASURE_LEDGER_BUCKET');
    lines.length = 0;
    await bootstrap(() => {
      throw Object.assign(new Error('hidden-token'), {
        name: 'alice@example.test',
        code: 'https://secret.test/token',
      });
    });
    expect(JSON.parse(lines[1]!)).toEqual({
      phase: 'configure',
      name: 'Error',
    });
    expect(lines.join('')).not.toMatch(/hidden|alice|secret|token/u);
  } finally {
    write.mockRestore();
    process.exitCode = exit;
  }
});
