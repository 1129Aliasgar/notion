import * as Y from 'yjs';
import { YJS_FRAGMENT_FIELD } from './relativePosition';
import { decodeBase64 } from './base64';

export interface DiffSegment {
  type: 'added' | 'removed' | 'unchanged';
  value: string;
}

/** Extracts readable text from the collaborative ProseMirror fragment. */
export function extractTextFromYDoc(ydoc: Y.Doc): string {
  const fragment = ydoc.getXmlFragment(YJS_FRAGMENT_FIELD);
  const blocks: string[] = [];

  const traverse = (node: any) => {
    if (!node) return;
    if (node instanceof Y.XmlText) {
      blocks.push(node.toString());
    } else if (node instanceof Y.XmlElement) {
      for (let i = 0; i < node.length; i++) traverse(node.get(i));
      blocks.push('\n');
    } else if (typeof node.forEach === 'function') {
      node.forEach((child: any) => traverse(child));
    }
  };

  for (let i = 0; i < fragment.length; i++) traverse(fragment.get(i));

  return blocks.join('').replace(/\n{3,}/g, '\n\n').trim();
}

export function createYDocFromState(state: Uint8Array | string): Y.Doc {
  const doc = new Y.Doc();
  const binary = typeof state === 'string' ? decodeBase64(state) : state;
  Y.applyUpdate(doc, binary);
  return doc;
}

/** Word-level LCS diff. */
export function computeWordDiff(oldText: string, newText: string): DiffSegment[] {
  const oldWords = oldText.split(/(\s+)/);
  const newWords = newText.split(/(\s+)/);
  const n = oldWords.length;
  const m = newWords.length;

  const matrix: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      matrix[i + 1][j + 1] =
        oldWords[i] === newWords[j]
          ? matrix[i][j] + 1
          : Math.max(matrix[i + 1][j], matrix[i][j + 1]);
    }
  }

  const segments: DiffSegment[] = [];
  let i = n;
  let j = m;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldWords[i - 1] === newWords[j - 1]) {
      segments.unshift({ type: 'unchanged', value: oldWords[i - 1] });
      i -= 1;
      j -= 1;
    } else if (j > 0 && (i === 0 || matrix[i][j - 1] >= matrix[i - 1][j])) {
      segments.unshift({ type: 'added', value: newWords[j - 1] });
      j -= 1;
    } else if (i > 0) {
      segments.unshift({ type: 'removed', value: oldWords[i - 1] });
      i -= 1;
    }
  }

  return segments;
}

export function generateDiffHtml(oldText: string, newText: string): string {
  const segments = computeWordDiff(oldText, newText);
  let html =
    '<div class="whitespace-pre-wrap text-[15px] leading-7 text-notion-800 dark:text-notion-100">';

  for (const segment of segments) {
    const escaped = segment.value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    if (segment.type === 'added') {
      html += `<ins class="rounded border-b-2 border-emerald-500 bg-emerald-100 px-1 text-emerald-900 no-underline dark:bg-emerald-950/70 dark:text-emerald-200">${escaped}</ins>`;
    } else if (segment.type === 'removed') {
      html += `<del class="rounded bg-rose-100 px-1 text-rose-800 line-through opacity-80 dark:bg-rose-950/70 dark:text-rose-300">${escaped}</del>`;
    } else {
      html += escaped;
    }
  }

  return `${html}</div>`;
}

function cloneXmlNode(node: Y.XmlElement | Y.XmlText): Y.XmlElement | Y.XmlText {
  if (node instanceof Y.XmlText) {
    return node.clone();
  }

  const element = new Y.XmlElement(node.nodeName);
  for (const [key, value] of Object.entries(node.getAttributes())) {
    if (typeof value === 'string') element.setAttribute(key, value);
  }

  const children: Array<Y.XmlElement | Y.XmlText> = [];
  for (let i = 0; i < node.length; i++) {
    const child = node.get(i);
    if (child instanceof Y.XmlElement || child instanceof Y.XmlText) {
      children.push(cloneXmlNode(child));
    }
  }
  if (children.length > 0) element.insert(0, children);

  return element;
}

/** Replaces the live document content with a historical snapshot (new ops). */
export function restoreYDocFromState(ydoc: Y.Doc, state: Uint8Array): void {
  const source = new Y.Doc();
  Y.applyUpdate(source, state);
  const sourceFragment = source.getXmlFragment(YJS_FRAGMENT_FIELD);
  const targetFragment = ydoc.getXmlFragment(YJS_FRAGMENT_FIELD);

  ydoc.transact(() => {
    if (targetFragment.length > 0) targetFragment.delete(0, targetFragment.length);
    const clones: Array<Y.XmlElement | Y.XmlText> = [];
    sourceFragment.forEach((child: any) => {
      if (child instanceof Y.XmlElement || child instanceof Y.XmlText) {
        clones.push(cloneXmlNode(child));
      }
    });
    if (clones.length > 0) targetFragment.insert(0, clones);
  }, 'restore');

  source.destroy();
}
