import type { Namespace, Socket } from 'socket.io';
import { sessionRoom } from '../common/auth/revocation.service.js';
import { RedisIoAdapter } from './redis-io.adapter.js';

/**
 * Installs JWT auth middleware on a namespace. Unauthenticated sockets, and sockets presenting a token whose
 * session was revoked (logout, suspension, deletion), never reach a handler. Each socket joins its session's room
 * so a later revocation disconnects it (`SessionRevocationService.revoke`).
 */
export function installAuth(
  nsp: Namespace,
  secret: string,
  isRevoked: (sessionId: string) => Promise<boolean>,
): void {
  nsp.use((socket, next) => {
    const data = RedisIoAdapter.authenticate(
      (socket.handshake.auth as Record<string, unknown>).token,
      secret,
    );
    if (!data) {
      next(new Error('UNAUTHENTICATED'));
      return;
    }
    isRevoked(data.sessionId).then(
      async (revoked) => {
        // Same message as a bad token: the app refreshes, which fails for a revoked session and signs out.
        if (revoked) {
          next(new Error('UNAUTHENTICATED'));
          return;
        }
        Object.assign(socket.data as object, data);
        await socket.join(sessionRoom(data.sessionId));
        next();
      },
      () => {
        next(new Error('UNAVAILABLE'));
      },
    );
  });
}

/**
 * Per-socket fixed-window throttle for client-sent events (each one costs database reads): a client spamming
 * `chat:typing` or joins is ignored past `limit` per `windowMs`. Kept on the socket itself (no shared state).
 */
export function socketAllows(
  socket: Socket,
  key: string,
  limit: number,
  windowMs: number,
): boolean {
  const data = socket.data as { throttle?: Map<string, { start: number; n: number }> };
  data.throttle ??= new Map();
  const now = Date.now();
  const cur = data.throttle.get(key);
  if (!cur || now - cur.start >= windowMs) {
    data.throttle.set(key, { start: now, n: 1 });
    return true;
  }
  cur.n += 1;
  return cur.n <= limit;
}
