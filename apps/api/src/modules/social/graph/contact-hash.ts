import { Inject, Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { ENV } from '../../../config/config.module.js';
import type { Env } from '../../../config/env.js';

/** How long an uploaded contact is kept after the upload that sent it (each sync starts the clock again). */
export const CONTACT_RETENTION_MS = 180 * 86_400_000;

/**
 * The key for contact hashes at rest: CONTACT_HASH_SECRET, or (unset) a key derived from TOKEN_HASH_PEPPER, which
 * production already requires to be a real secret. Deriving keeps the two values independent.
 */
export function contactHashSecretOf(
  env: Pick<Env, 'CONTACT_HASH_SECRET' | 'TOKEN_HASH_PEPPER'>,
): string {
  return (
    env.CONTACT_HASH_SECRET ??
    createHmac('sha256', env.TOKEN_HASH_PEPPER).update('touchgrass/contact-hash/v1').digest('hex')
  );
}

/** Pure: re-keys a client's SHA-256 phone hash so stored values can't be brute-forced from phone numbers alone. */
export function keyContactHash(secret: string, clientHash: string): string {
  return createHmac('sha256', secret).update(clientHash.toLowerCase()).digest('hex');
}

/**
 * Contact hashes at rest (C2): clients keep sending SHA-256 of E.164; the server stores and matches only
 * HMAC-SHA256(secret, that hash), including the member's own phone hash used for the reverse lookup.
 */
@Injectable()
export class ContactHasher {
  private readonly secret: string;

  constructor(@Inject(ENV) env: Env) {
    this.secret = contactHashSecretOf(env);
  }

  key(clientHash: string): string {
    return keyContactHash(this.secret, clientHash);
  }
}
