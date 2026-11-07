import * as Y from 'yjs';
import { YJS_FRAGMENT_FIELD } from './relativePosition';

function appendBlock(
  fragment: Y.XmlFragment,
  tag: string,
  text: string,
  attrs: Record<string, string> = {}
): void {
  const element = new Y.XmlElement(tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  const xmlText = new Y.XmlText();
  if (text.length > 0) xmlText.insert(0, text);
  element.insert(0, [xmlText]);
  fragment.insert(fragment.length, [element]);
}

/**
 * Client-side fallback that converts a page's plain-text starter content into
 * a ProseMirror-compatible Y.XmlFragment. The collaboration server performs
 * the same operation when it creates a room; this keeps a brand new page
 * populated even when the browser wins the race to initialise the document.
 */
export function seedDocumentFromText(doc: Y.Doc, content: string): boolean {
  const fragment = doc.getXmlFragment(YJS_FRAGMENT_FIELD);
  if (fragment.length > 0) return false;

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

      if (line.startsWith('### ')) appendBlock(fragment, 'heading', line.slice(4), { level: '3' });
      else if (line.startsWith('## ')) appendBlock(fragment, 'heading', line.slice(3), { level: '2' });
      else if (line.startsWith('# ')) appendBlock(fragment, 'heading', line.slice(2), { level: '1' });
      else if (line.startsWith('> ')) appendBlock(fragment, 'blockquote', line.slice(2));
      else appendBlock(fragment, 'paragraph', line);
    }
    flushBullets();
  });

  return true;
}
