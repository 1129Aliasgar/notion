import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  computeWordDiff,
  createYDocFromState,
  extractTextFromYDoc,
  generateDiffHtml,
  restoreYDocFromState,
} from './diff';
import { encodeBase64 } from './base64';
import { normaliseQuote, parseCommentAnchor } from './commentAnchors';

function makeDoc(paragraphs: string[]): Y.Doc {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('default');
  paragraphs.forEach((paragraph) => {
    const element = new Y.XmlElement('paragraph');
    const text = new Y.XmlText();
    text.insert(0, paragraph);
    element.insert(0, [text]);
    fragment.insert(fragment.length, [element]);
  });
  return doc;
}

describe('Yjs diff helpers', () => {
  it('extracts text from a ProseMirror fragment', () => {
    const doc = makeDoc(['Hello world', 'Second line']);
    expect(extractTextFromYDoc(doc)).toContain('Hello world');
    expect(extractTextFromYDoc(doc)).toContain('Second line');
    doc.destroy();
  });

  it('round-trips a base64 encoded state', () => {
    const doc = makeDoc(['Snapshot text']);
    const state = Y.encodeStateAsUpdate(doc);
    const restored = createYDocFromState(encodeBase64(state));
    expect(extractTextFromYDoc(restored)).toContain('Snapshot text');
    doc.destroy();
    restored.destroy();
  });

  it('restores a snapshot into a live document', () => {
    const live = makeDoc(['Current text']);
    const historical = makeDoc(['Historical text']);
    restoreYDocFromState(live, Y.encodeStateAsUpdate(historical));

    expect(extractTextFromYDoc(live)).toContain('Historical text');
    expect(extractTextFromYDoc(live)).not.toContain('Current text');
    live.destroy();
    historical.destroy();
  });

  it('computes a word diff and escapes HTML', () => {
    const segments = computeWordDiff('one two', 'one three');
    expect(segments.some((segment) => segment.type === 'removed' && segment.value === 'two')).toBe(
      true
    );
    expect(
      segments.some((segment) => segment.type === 'added' && segment.value === 'three')
    ).toBe(true);

    const html = generateDiffHtml('a < b', 'a < c');
    expect(html).toContain('&lt;');
    expect(html).not.toContain('<b>');
  });
});

describe('comment anchors', () => {
  it('parses JSON anchors', () => {
    expect(parseCommentAnchor('{"from":4,"to":12,"quote":"hello"}')).toEqual({
      from: 4,
      to: 12,
      quote: 'hello',
    });
  });

  it('falls back to legacy plain-text anchors', () => {
    expect(parseCommentAnchor('a quoted sentence')).toEqual({ quote: 'a quoted sentence' });
    expect(parseCommentAnchor('')).toEqual({});
  });

  it('normalises whitespace for drift-tolerant quote matching', () => {
    expect(normaliseQuote('  two   people\ntype  ')).toBe('two people type');
  });
});
