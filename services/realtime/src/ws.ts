import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import uWS from 'uWebSockets.js';
import type { SessionHub, Socket } from './session-hub.js';

type Connection = { ip: string; socket?: Socket };

export function openWebSocket(input: {
  host: string;
  port: number;
  origin: string;
  maxPayload: number;
  maxBackpressure: number;
  enabled(): boolean;
  hub: SessionHub;
}) {
  const { hub } = input;
  const ws = uWS.App().ws<Connection>('/ws', {
    compression: uWS.DISABLED,
    maxPayloadLength: input.maxPayload,
    maxBackpressure: input.maxBackpressure,
    // Heartbeat và thời hạn đã do SessionHub quản lý theo registry.
    idleTimeout: 0,
    sendPingsAutomatically: false,
    upgrade(response, request, context) {
      if (!input.enabled()) {
        response.writeStatus('503 Service Unavailable').end();
        return;
      }
      const ip = request.getHeader('x-realtime-ip');
      if (
        !isIP(ip) ||
        request.getHeader('origin') !== input.origin ||
        request.getQuery()
      ) {
        response.writeStatus('403 Forbidden').end();
        return;
      }
      response.upgrade(
        { ip },
        request.getHeader('sec-websocket-key'),
        '',
        '',
        context,
      );
    },
    open(connection) {
      const data = connection.getUserData();
      const socket: Socket = {
        send: (value) => connection.send(value),
        buffered: () => connection.getBufferedAmount(),
        close: (code) => connection.end(code),
        ping: () => {
          connection.ping();
        },
      };
      data.socket = socket;
      hub.open(socket, data.ip, randomUUID());
    },
    message(connection, buffer, binary) {
      const socket = connection.getUserData().socket;
      if (socket)
        void hub
          .frame(socket, new Uint8Array(buffer), binary)
          .catch(() => hub.disconnect(socket));
    },
    pong(connection) {
      const socket = connection.getUserData().socket;
      if (socket) hub.pong(socket);
    },
    drain(connection) {
      const socket = connection.getUserData().socket;
      if (socket) hub.drain(socket);
    },
    close(connection) {
      const socket = connection.getUserData().socket;
      if (socket) hub.remove(socket);
    },
  });
  return new Promise<{ port: number; close: () => void }>((resolve, reject) => {
    ws.listen(input.host, input.port, (listener) => {
      if (!listener) reject(new Error('Không mở được cổng WebSocket.'));
      else
        resolve({
          port: uWS.us_socket_local_port(listener),
          close: () => {
            ws.close();
          },
        });
    });
  });
}
