import { readFile } from 'node:fs/promises';
import { settingsRegistry } from '@ltt/contracts';
import { expect, it } from 'vitest';
import { readTimetableRows } from '../src/infrastructure/timetable.js';
import { createTimetableXlsxReader } from '../src/infrastructure/timetable-xlsx.js';

const fixture = (name: string) =>
  readFile(new URL(`./fixtures/timetable-${name}.xlsx`, import.meta.url));
const budget = settingsRegistry['campus.timetable.xlsxBudget'].default;
const template = settingsRegistry['campus.timetable.template'].default;
const parse = (data: Buffer, bytes = data.length, rows = 2, options = budget) =>
  createTimetableXlsxReader()(
    data.toString('base64'),
    bytes,
    rows,
    50,
    template,
    options,
  );

it('đọc ngày, tiết và giờ Excel rồi kiểm cùng mẫu CSV', async () => {
  const rows = await parse(await fixture('valid'));
  expect(readTimetableRows(rows, template, 2, 50)).toMatchObject([
    { day: 1, period: 1, subject: 'Toán', start: '07:00', end: '07:45' },
    { day: 1, period: 2, subject: 'Văn', start: '08:00', end: '08:45' },
  ]);
  const wrong = await parse(await fixture('template'));
  expect(() => readTimetableRows(wrong, template, 2, 50)).toThrow();
});

it.each(['formula', 'external'])(
  'chặn tệp Excel %s trước khi đọc giá trị',
  async (name) => {
    await expect(parse(await fixture(name))).rejects.toMatchObject({
      code: 'p1.invalid_request',
    });
  },
);

it('chặn tệp quá lớn, quá nhiều dòng, quá nhiều phần và ZIP hỏng', async () => {
  const data = await fixture('valid');
  await expect(parse(data, data.length - 1)).rejects.toMatchObject({
    code: 'p1.invalid_request',
  });
  await expect(parse(data, data.length, 1)).rejects.toMatchObject({
    code: 'p1.invalid_request',
  });
  await expect(
    parse(data, data.length, 2, { ...budget, entries: 4 }),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  const truncated = data.subarray(0, data.length - 5);
  await expect(parse(truncated)).rejects.toMatchObject({
    code: 'p1.invalid_request',
  });
  const corrupt = Buffer.from(data);
  corrupt[60] = corrupt[60]! ^ 0xff;
  await expect(parse(corrupt)).rejects.toMatchObject({
    code: 'p1.invalid_request',
  });
});
