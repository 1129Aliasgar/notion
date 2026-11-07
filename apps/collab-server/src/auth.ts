import { resolvePageAccess, verifyCollabToken, type PageRole } from '@notion/shared';

export interface AuthorizedConnection {
  userId: string;
  role: PageRole;
}

/**
 * Verifies the HMAC collaboration token and then re-checks the database.
 * Re-checking means revoked permissions take effect on the next connection
 * instead of waiting for a token to expire.
 */
export async function authorizeConnection(
  token: string | null,
  pageId: string
): Promise<AuthorizedConnection | null> {
  const payload = verifyCollabToken(token);
  if (!payload || payload.pageId !== pageId) return null;

  const access = await resolvePageAccess(payload.userId, pageId);
  if (!access?.role) return null;

  return { userId: payload.userId, role: access.role };
}
