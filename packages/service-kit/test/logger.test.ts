import { expect, test } from 'vitest';
import { createLogger } from '../src/index.js';

test('Pino chỉ ghi mã sự kiện và định danh theo dõi hợp lệ', () => {
  const lines: string[] = [];
  const logger = createLogger('info', {
    write: (message) => lines.push(message),
  });
  const trace = {
    request_id: '1857f61a-2288-4389-8bb3-72cdad7e40e5',
    trace_id: 'a'.repeat(32),
    password: 'one-secret',
    anonymous_author: 'hidden-author',
  };
  logger.log('info', 'service.started', trace);
  logger.log('debug', 'service.started', trace);
  logger.log('warn', 'settings.invalid', {
    request_id: 'raw-message',
    trace_id: 'raw-location',
  });
  expect(lines).toHaveLength(2);
  expect(JSON.parse(lines[0] ?? '')).toMatchObject({
    msg: 'service.started',
    request_id: trace.request_id,
    trace_id: trace.trace_id,
  });
  expect(JSON.parse(lines[1] ?? '')).toMatchObject({ msg: 'settings.invalid' });
  expect(lines.join('')).not.toMatch(
    /password|secret|hidden-author|anonymous_author|raw-message|raw-location/,
  );
});
