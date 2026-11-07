import crypto from 'crypto';
import type { CollabTokenPayload } from './types';

const DEFAULT_TTL_SECONDS = 60 * 60 * 12; // 12 hours

function getSecret(): string {
  return (
    process.env.COLLAB_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    'notion-dev-collab-secret'
  );
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded + '='.repeat((4 - (padded.length % 4)) % 4), 'base64');
}

function sign(payloadPart: string): string {
  return base64url(crypto.createHmac('sha256', getSecret()).update(payloadPart).digest());
}

/** Creates a short-lived HMAC token that authorizes a WebSocket connection. */
export function signCollabToken(
  input: Pick<CollabTokenPayload, 'userId' | 'pageId' | 'role'>,
  ttlSeconds = DEFAULT_TTL_SECONDS
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: CollabTokenPayload = {
    ...input,
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadPart = base64url(JSON.stringify(payload));
  return `${payloadPart}.${sign(payloadPart)}`;
}

export function verifyCollabToken(token: string | null | undefined): CollabTokenPayload | null {
  if (!token) return null;

  const [payloadPart, signature] = token.split('.');
  if (!payloadPart || !signature) return null;

  const expected = sign(payloadPart);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(fromBase64url(payloadPart).toString('utf8')) as CollabTokenPayload;
    if (!payload.userId || !payload.pageId || !payload.role) return null;
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
