import * as Y from 'yjs';

export type ImportFormat = 'text' | 'markdown';

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

export type DocumentBlock =
  | { type: 'paragraph'; runs: InlineRun[] }
  | { type: 'heading'; level: 1 | 2 | 3; runs: InlineRun[] }
  | { type: 'blockquote'; runs: InlineRun[] }
  | { type: 'bulletList'; items: InlineRun[][] }
  | { type: 'orderedList'; items: InlineRun[][] }
  | { type: 'codeBlock'; text: string };

const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET_RE = /^\s*[-*+]\s+(.*)$/;
const ORDERED_RE = /^\s*\d+[.)]\s+(.*)$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;
const FENCE_RE = /^\s*```/;

function pushRun(runs: InlineRun[], text: string, bold = false, italic = false): void {
  if (!text) return;
  const last = runs[runs.length - 1];
  if (last && Boolean(last.bold) === bold && Boolean(last.italic) === italic) {
    last.text += text;
    return;
  }
  runs.push({
    text,
    ...(bold ? { bold: true } : {}),
    ...(italic ? { italic: true } : {}),
  });
}

/**
 * Parses simple inline Markdown: **bold**, __bold__, *italic*, _italic_ and
 * ***bold italic***. Unmatched markers are kept as literal text.
 */
export function parseInlineMarkdown(input: string): InlineRun[] {
  const runs: InlineRun[] = [];
  let buffer = '';
  let i = 0;

  const flush = () => {
    if (buffer) {
      pushRun(runs, buffer);
      buffer = '';
    }
  };

  while (i < input.length) {
    const char = input[i];

    if (char === '\\' && i + 1 < input.length) {
      buffer += input[i + 1];
      i += 2;
      continue;
    }

    if (input.startsWith('***', i) || input.startsWith('___', i)) {
      const marker = input.slice(i, i + 3);
      const end = input.indexOf(marker, i + 3);
      if (end > i + 3) {
        flush();
        pushRun(runs, input.slice(i + 3, end), true, true);
        i = end + 3;
        continue;
      }
    }

    if (input.startsWith('**', i) || input.startsWith('__', i)) {
      const marker = input.slice(i, i + 2);
      const end = input.indexOf(marker, i + 2);
      if (end > i + 2 && input[i + 2] !== ' ' && input[end - 1] !== ' ') {
        flush();
        pushRun(runs, input.slice(i + 2, end), true, false);
        i = end + 2;
        continue;
      }
    }

    if (char === '*' || char === '_') {
      const prev = i === 0 ? '' : input[i - 1];
      const wordBoundary = char === '*' || !/\w/.test(prev);
      if (wordBoundary && input[i + 1] && input[i + 1] !== ' ') {
        let end = input.indexOf(char, i + 1);
        while (end !== -1 && char === '_' && /\w/.test(input[end + 1] ?? '')) {
          end = input.indexOf(char, end + 1);
        }
        if (end > i + 1 && input[end - 1] !== ' ') {
          flush();
          pushRun(runs, input.slice(i + 1, end), false, true);
          i = end + 1;
          continue;
        }
      }
    }

    buffer += char;
    i += 1;
  }

  flush();
  return runs;
}

function isBlockStart(line: string): boolean {
  return (
    line.trim() === '' ||
    HEADING_RE.test(line) ||
    BULLET_RE.test(line) ||
    ORDERED_RE.test(line) ||
    QUOTE_RE.test(line) ||
    FENCE_RE.test(line)
  );
}

/** Converts plain text or simple Markdown into a serialisable block tree. */
export function parseDocumentContent(content: string, format: ImportFormat): DocumentBlock[] {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  if (format === 'text') {
    return normalized
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({ type: 'paragraph', runs: [{ text: line }] }));
  }

  const lines = normalized.split('\n');
  const blocks: DocumentBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    if (FENCE_RE.test(line)) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE_RE.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'codeBlock', text: codeLines.join('\n') });
      continue;
    }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = Math.min(heading[1].length, 3) as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, runs: parseInlineMarkdown(heading[2]) });
      i += 1;
      continue;
    }

    if (BULLET_RE.test(line)) {
      const items: InlineRun[][] = [];
      while (i < lines.length) {
        const match = BULLET_RE.exec(lines[i]);
        if (!match) break;
        items.push(parseInlineMarkdown(match[1].trim()));
        i += 1;
      }
      blocks.push({ type: 'bulletList', items });
      continue;
    }

    if (ORDERED_RE.test(line)) {
      const items: InlineRun[][] = [];
      while (i < lines.length) {
        const match = ORDERED_RE.exec(lines[i]);
        if (!match) break;
        items.push(parseInlineMarkdown(match[1].trim()));
        i += 1;
      }
      blocks.push({ type: 'orderedList', items });
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const match = QUOTE_RE.exec(lines[i]);
        if (!match) break;
        quoteLines.push(match[1].trim());
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        runs: parseInlineMarkdown(quoteLines.filter(Boolean).join(' ')),
      });
      continue;
    }

    const paragraphLines: string[] = [line.trim()];
    i += 1;
    while (i < lines.length && !isBlockStart(lines[i])) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'paragraph', runs: parseInlineMarkdown(paragraphLines.join(' ')) });
  }

  return blocks;
}

function createTextNode(runs: InlineRun[]): Y.XmlText {
  const text = new Y.XmlText();
  let offset = 0;

  if (runs.length === 0) {
    text.insert(0, '');
    return text;
  }

  for (const run of runs) {
    if (!run.text) continue;
    const attrs: Record<string, unknown> = {};
    if (run.bold) attrs.bold = {};
    if (run.italic) attrs.italic = {};
    // Always pass an attributes object: Y.XmlText inherits the previous
    // insert's formatting when attributes are omitted.
    text.insert(offset, run.text, attrs);
    offset += run.text.length;
  }

  return text;
}

function appendBlock(fragment: Y.XmlFragment, block: DocumentBlock): void {
  if (block.type === 'paragraph') {
    const element = new Y.XmlElement('paragraph');
    element.insert(0, [createTextNode(block.runs)]);
    fragment.insert(fragment.length, [element]);
    return;
  }

  if (block.type === 'heading') {
    const element = new Y.XmlElement('heading');
    // y-prosemirror passes Y attributes straight into the ProseMirror node, so
    // the heading level must stay numeric to match the Heading schema. Yjs
    // types the attribute value as string, but accepts numbers at runtime.
    element.setAttribute('level', block.level as unknown as string);
    element.insert(0, [createTextNode(block.runs)]);
    fragment.insert(fragment.length, [element]);
    return;
  }

  if (block.type === 'blockquote') {
    const quote = new Y.XmlElement('blockquote');
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.insert(0, [createTextNode(block.runs)]);
    quote.insert(0, [paragraph]);
    fragment.insert(fragment.length, [quote]);
    return;
  }

  if (block.type === 'bulletList' || block.type === 'orderedList') {
    const list = new Y.XmlElement(block.type);
    block.items.forEach((runs, index) => {
      const listItem = new Y.XmlElement('listItem');
      const paragraph = new Y.XmlElement('paragraph');
      paragraph.insert(0, [createTextNode(runs)]);
      listItem.insert(0, [paragraph]);
      list.insert(index, [listItem]);
    });
    fragment.insert(fragment.length, [list]);
    return;
  }

  const codeBlock = new Y.XmlElement('codeBlock');
  const codeText = new Y.XmlText();
  codeText.insert(0, block.text, {});
  codeBlock.insert(0, [codeText]);
  fragment.insert(fragment.length, [codeBlock]);
}

/**
 * Inserts parsed content into the Yjs XML fragment used by y-prosemirror.
 * Existing fragment content is left untouched.
 */
export function populateYDocFromContent(
  doc: Y.Doc,
  content: string,
  format: ImportFormat = 'markdown'
): DocumentBlock[] {
  const fragment = doc.getXmlFragment('default');
  if (fragment.length > 0) return [];

  const blocks = parseDocumentContent(content, format);
  doc.transact(() => {
    for (const block of blocks) appendBlock(fragment, block);
  });
  return blocks;
}

/** Builds a complete encoded Yjs state for an imported document. */
export function createYDocStateFromContent(content: string, format: ImportFormat): Uint8Array {
  const doc = new Y.Doc();
  try {
    populateYDocFromContent(doc, content, format);
    return Y.encodeStateAsUpdate(doc);
  } finally {
    doc.destroy();
  }
}
