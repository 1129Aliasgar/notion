import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  createYDocStateFromContent,
  parseDocumentContent,
  parseInlineMarkdown,
  populateYDocFromContent,
} from './documentContent';

const MARKDOWN = `# Heading One

Intro paragraph with **bold** and *italic* text.

## Heading Two

### Heading Three

- Bullet one
- Bullet two

1. First item
2. Second item

> Quoted line

\`\`\`
const answer = 42;
\`\`\``;

describe('document content parsing', () => {
  it('parses plain text into trimmed non-empty paragraphs', () => {
    const blocks = parseDocumentContent('  First line  \r\n\r\nSecond line\r\n   \nThird line', 'text');

    expect(blocks).toEqual([
      { type: 'paragraph', runs: [{ text: 'First line' }] },
      { type: 'paragraph', runs: [{ text: 'Second line' }] },
      { type: 'paragraph', runs: [{ text: 'Third line' }] },
    ]);
  });

  it('strips a UTF-8 BOM from imported content', () => {
    const blocks = parseDocumentContent('\uFEFFHello world', 'text');
    expect(blocks).toEqual([{ type: 'paragraph', runs: [{ text: 'Hello world' }] }]);
  });

  it('parses Markdown headings, paragraphs, lists, quotes and code blocks', () => {
    const blocks = parseDocumentContent(MARKDOWN, 'markdown');

    expect(blocks).toHaveLength(8);
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 1 });
    expect(blocks[1]).toMatchObject({ type: 'paragraph' });
    expect(blocks[2]).toMatchObject({ type: 'heading', level: 2 });
    expect(blocks[3]).toMatchObject({ type: 'heading', level: 3 });
    expect(blocks[4]).toMatchObject({
      type: 'bulletList',
      items: [[{ text: 'Bullet one' }], [{ text: 'Bullet two' }]],
    });
    expect(blocks[5]).toMatchObject({
      type: 'orderedList',
      items: [[{ text: 'First item' }], [{ text: 'Second item' }]],
    });
    expect(blocks[6]).toMatchObject({
      type: 'blockquote',
      runs: [{ text: 'Quoted line' }],
    });
    expect(blocks[7]).toMatchObject({
      type: 'codeBlock',
      text: 'const answer = 42;',
    });
  });

  it('parses inline bold, italic and combined formatting', () => {
    expect(parseInlineMarkdown('**bold** and *italic* and ***both***')).toEqual([
      { text: 'bold', bold: true },
      { text: ' and ' },
      { text: 'italic', italic: true },
      { text: ' and ' },
      { text: 'both', bold: true, italic: true },
    ]);
  });

  it('keeps unmatched inline markers as literal text', () => {
    expect(parseInlineMarkdown('2 * 3 = 6 and **unclosed')).toEqual([
      { text: '2 * 3 = 6 and **unclosed' },
    ]);
  });

  it('builds a y-prosemirror compatible Y.XmlFragment with marks and lists', () => {
    const doc = new Y.Doc();
    const blocks = populateYDocFromContent(doc, MARKDOWN, 'markdown');
    const fragment = doc.getXmlFragment('default');

    expect(blocks).toHaveLength(8);
    expect(fragment.length).toBe(8);

    const h1 = fragment.get(0) as Y.XmlElement;
    expect(h1.nodeName).toBe('heading');
    expect(h1.getAttribute('level')).toBe(1);
    expect((h1.get(0) as Y.XmlText).toString()).toBe('Heading One');

    const paragraph = fragment.get(1) as Y.XmlElement;
    expect(paragraph.nodeName).toBe('paragraph');
    expect((paragraph.get(0) as Y.XmlText).toDelta()).toEqual([
      { insert: 'Intro paragraph with ' },
      { insert: 'bold', attributes: { bold: {} } },
      { insert: ' and ' },
      { insert: 'italic', attributes: { italic: {} } },
      { insert: ' text.' },
    ]);

    const h3 = fragment.get(3) as Y.XmlElement;
    expect(h3.nodeName).toBe('heading');
    expect(h3.getAttribute('level')).toBe(3);

    const bulletList = fragment.get(4) as Y.XmlElement;
    expect(bulletList.nodeName).toBe('bulletList');
    expect(bulletList.length).toBe(2);

    const orderedList = fragment.get(5) as Y.XmlElement;
    expect(orderedList.nodeName).toBe('orderedList');
    expect(orderedList.length).toBe(2);

    const blockquote = fragment.get(6) as Y.XmlElement;
    expect(blockquote.nodeName).toBe('blockquote');
    expect((blockquote.get(0) as Y.XmlElement).nodeName).toBe('paragraph');

    const codeBlock = fragment.get(7) as Y.XmlElement;
    expect(codeBlock.nodeName).toBe('codeBlock');
    expect((codeBlock.get(0) as Y.XmlText).toString()).toBe('const answer = 42;');
  });

  it('does not overwrite an existing fragment and round-trips encoded Yjs state', () => {
    const doc = new Y.Doc();
    populateYDocFromContent(doc, 'Existing content', 'text');
    expect(populateYDocFromContent(doc, 'Replacement', 'text')).toEqual([]);
    expect((doc.getXmlFragment('default').get(0) as Y.XmlElement).get(0).toString()).toBe('Existing content');

    const state = createYDocStateFromContent('Imported **bold** title', 'markdown');
    expect(state.byteLength).toBeGreaterThan(0);

    const restored = new Y.Doc();
    Y.applyUpdate(restored, state);
    const restoredParagraph = restored.getXmlFragment('default').get(0) as Y.XmlElement;
    expect(restoredParagraph.nodeName).toBe('paragraph');
    expect((restoredParagraph.get(0) as Y.XmlText).toDelta()).toEqual([
      { insert: 'Imported ' },
      { insert: 'bold', attributes: { bold: {} } },
      { insert: ' title' },
    ]);
  });
});
