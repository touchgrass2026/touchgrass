import { Inject, Injectable } from '@nestjs/common';
import { Emitter } from '@socket.io/redis-emitter';
import { LIMITS, SOCKET_NAMESPACES } from '@touchgrass/shared';
import type { Redis } from 'ioredis';
import { REDIS } from '../../infra/redis/redis.module.js';

/** Every realtime socket joins the room of the session it signed in with, so revoking it can drop the socket. */
export const sessionRoom = (sessionId: string): string => `session:${sessionId}`;

/**
 * Access tokens live 15 minutes. When a session is revoked (logout, reuse detection, suspension, deletion)
 * its id is written here for the remaining token lifetime, so the guard rejects it immediately on every instance,
 * and any realtime socket opened with it is disconnected (it would otherwise keep receiving chat fan-out).
 */
@Injectable()
export class SessionRevocationService {
  private readonly sockets: Emitter;

  constructor(@Inject(REDIS) private readonly redis: Redis) {
    this.sockets = new Emitter(redis);
  }

  async revoke(sessionIds: string[]): Promise<void> {
    if (sessionIds.length === 0) return;
    const pipeline = this.redis.pipeline();
    for (const id of sessionIds)
      pipeline.set(`revoked-session:${id}`, '1', 'EX', LIMITS.tokens.accessTtlSeconds + 60);
    await pipeline.exec();
    const rooms = sessionIds.map(sessionRoom);
    for (const ns of Object.values(SOCKET_NAMESPACES))
      this.sockets.of(ns).in(rooms).disconnectSockets(true);
  }

  async isRevoked(sessionId: string): Promise<boolean> {
    return (await this.redis.exists(`revoked-session:${sessionId}`)) === 1;
  }
}
