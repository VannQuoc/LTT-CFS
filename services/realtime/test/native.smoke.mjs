import assert from 'node:assert/strict';
import { get } from 'node:http';
import { test } from 'node:test';
import { SessionHub } from '../dist/session-hub.js';
import { openWebSocket } from '../dist/ws.js';

test('kiểm tra Origin và từ chối query ở điểm nâng cấp WebSocket native', async () => {
  const hub = new SessionHub(() => ({ connections: 10, perIp: 5 }), {});
  const origin = 'https://web.example';
  const listener = await openWebSocket({
    host: '127.0.0.1',
    port: 0,
    origin,
    maxPayload: 16_384,
    maxBackpressure: 65_536,
    enabled: () => true,
    hub,
  });
  async function status(path, source, ip) {
    return new Promise((resolve, reject) => {
      const request = get({
        hostname: '127.0.0.1',
        port: listener.port,
        path,
        headers: {
          Origin: source,
          'X-Realtime-IP': ip,
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        },
      });
      request.on('response', (response) => {
        response.resume();
        resolve(response.statusCode);
      });
      request.on('upgrade', (response, socket) => {
        socket.destroy();
        resolve(response.statusCode);
      });
      request.on('error', reject);
    });
  }
  try {
    assert.equal(
      await status('/ws', 'https://other.example', '127.0.0.1'),
      403,
    );
    assert.equal(await status('/ws', origin, 'invalid'), 403);
    assert.equal(await status('/ws?ticket=value', origin, '127.0.0.1'), 403);
    assert.equal(await status('/ws', origin, '127.0.0.1'), 101);
  } finally {
    hub.closeAll();
    listener.close();
  }
});
