import { describe, expect, it, vi } from 'vitest';
import { SaveRecord } from '../src/modules/records/application/save-record.js';
import type { RecordWriter } from '../src/modules/records/application/save-record.js';

describe('SaveRecord', () => {
  it('chuẩn hoá nhãn và tăng version theo bản ghi đã lưu', async () => {
    const save = vi.fn<RecordWriter['save']>(async (id, decide) =>
      decide({ id, label: 'cũ', version: 4 }),
    );
    const useCase = new SaveRecord({ save });
    await expect(useCase.execute('a', '  mới  ', 'request')).resolves.toEqual({
      id: 'a',
      label: 'mới',
      version: 5,
    });
    expect(save).toHaveBeenCalledWith('a', expect.any(Function), 'request');
  });

  it('từ chối nhãn rỗng ngay cả khi đi ngoài HTTP', async () => {
    const useCase = new SaveRecord({ save: async (_id, decide) => decide() });
    await expect(useCase.execute('a', ' ', 'request')).rejects.toThrow(
      RangeError,
    );
  });
});
