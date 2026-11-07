import * as Y from 'yjs';
import { prisma, computeStateHash } from '@notion/shared';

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

function appendBlock(
  fragment: Y.XmlFragment,
  tag: string,
  text: string,
  attrs: Record<string, string> = {}
): void {
  const element = new Y.XmlElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    element.setAttribute(key, value);
  }
  const xmlText = new Y.XmlText();
  if (text.length > 0) xmlText.insert(0, text);
  element.insert(0, [xmlText]);
  fragment.insert(fragment.length, [element]);
}

/**
 * Turns the plain-text / lightweight markdown starter content into a
 * ProseMirror-compatible Y.XmlFragment. This means seeded pages open with
 * real content instead of an empty canvas.
 */
export function seedDocumentFromText(doc: Y.Doc, content: string): void {
  const fragment = doc.getXmlFragment('default');
  if (fragment.length > 0) return;

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let bulletBuffer: string[] = [];

  const flushBullets = () => {
    if (bulletBuffer.length === 0) return;
    const list = new Y.XmlElement('bulletList');
    bulletBuffer.forEach((item, index) => {
      const listItem = new Y.XmlElement('listItem');
      const paragraph = new Y.XmlElement('paragraph');
      const text = new Y.XmlText();
      if (item.length > 0) text.insert(0, item);
      paragraph.insert(0, [text]);
      listItem.insert(0, [paragraph]);
      list.insert(index, [listItem]);
    });
    fragment.insert(fragment.length, [list]);
    bulletBuffer = [];
  };

  doc.transact(() => {
    for (const rawLine of lines) {
      const line = rawLine.trimEnd();

      if (line.startsWith('- ')) {
        bulletBuffer.push(line.slice(2).trim());
        continue;
      }
      flushBullets();

      if (line.trim() === '') continue;

      if (line.startsWith('### ')) {
        appendBlock(fragment, 'heading', line.slice(4), { level: '3' });
      } else if (line.startsWith('## ')) {
        appendBlock(fragment, 'heading', line.slice(3), { level: '2' });
      } else if (line.startsWith('# ')) {
        appendBlock(fragment, 'heading', line.slice(2), { level: '1' });
      } else if (line.startsWith('> ')) {
        appendBlock(fragment, 'blockquote', line.slice(2));
      } else {
        appendBlock(fragment, 'paragraph', line);
      }
    }
    flushBullets();
  });
}
