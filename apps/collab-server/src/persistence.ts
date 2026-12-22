import * as Y from 'yjs';
import { prisma, computeStateHash, populateYDocFromContent, type ImportFormat } from '@notion/shared';

/** Loads the most recent durable snapshot for a page. */
export async function loadPageSnapshot(pageId: string): Promise<Uint8Array | null> {
  try {
    const snapshot = await prisma.documentSnapshot.findFirst({
      where: { pageId },
      orderBy: { createdAt: 'desc' },
      select: { ydocState: true },
    });
    if (!snapshot?.ydocState) return null;
    return new Uint8Array(snapshot.ydocState);
  } catch (error) {
    console.warn(`[persistence] Unable to load snapshot for ${pageId}:`, error);
    return null;
  }
}

/** Returns the starter content stored on the page row (used for fresh docs). */
export async function loadPageSeed(pageId: string): Promise<string | null> {
  try {
    const page = await prisma.page.findUnique({
      where: { id: pageId },
      select: { initialContent: true },
    });
    return page?.initialContent ?? null;
  } catch {
    return null;
  }
}

/**
 * Persists a Yjs state update with SHA-256 deduplication. Identical document
 * states (for example the 30-second autosave with no edits) never create a
 * second row.
 */
export async function savePageSnapshot(
  pageId: string,
  state: Uint8Array
): Promise<{ saved: boolean; hash: string }> {
  const hash = computeStateHash(state);

  try {
    const latest = await prisma.documentSnapshot.findFirst({
      where: { pageId },
      orderBy: { createdAt: 'desc' },
      select: { hash: true },
    });

    if (latest?.hash === hash) {
      return { saved: false, hash };
    }

    await prisma.documentSnapshot.create({
      data: {
        pageId,
        hash,
        ydocState: Buffer.from(state),
      },
    });

    await prisma.page.update({
      where: { id: pageId },
      data: { updatedAt: new Date() },
    });

    console.log(`[persistence] snapshot saved page=${pageId} hash=${hash.slice(0, 10)}`);
    return { saved: true, hash };
  } catch (error: any) {
    // P2002 = unique(pageId, hash): a concurrent instance already stored it.
    if (error?.code !== 'P2002') {
      console.error(`[persistence] snapshot failed for ${pageId}:`, error);
    }
    return { saved: false, hash };
  }
}

/** Removes old autosaves, keeping the newest `keep` snapshots per page. */
export async function pruneSnapshots(pageId: string, keep = 120): Promise<void> {
  try {
    const stale = await prisma.documentSnapshot.findMany({
      where: { pageId },
      orderBy: { createdAt: 'desc' },
      skip: keep,
      select: { id: true },
    });
    if (stale.length === 0) return;
    await prisma.documentSnapshot.deleteMany({
      where: { id: { in: stale.map((s) => s.id) } },
    });
  } catch {
    // best-effort maintenance only
  }
}

/**
 * Turns starter content or lightweight markdown into a ProseMirror-compatible
 * Y.XmlFragment using the shared parser. This means seeded pages open with
 * real content instead of an empty canvas.
 */
export function seedDocumentFromText(
  doc: Y.Doc,
  content: string,
  format: ImportFormat = 'markdown'
): void {
  populateYDocFromContent(doc, content, format);
}
