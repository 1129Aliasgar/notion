import { Extension, type Editor } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { normaliseQuote } from '@/lib/yjs/commentAnchors';

export interface CommentAnchor {
  threadId: string;
  from: number;
  to: number;
  quote?: string | null;
  resolved?: boolean;
  active?: boolean;
}

export const COMMENT_HIGHLIGHT_META = 'notion:comment-anchors';
export const commentHighlightKey = new PluginKey<CommentHighlightState>('notionCommentHighlight');

interface CommentHighlightState {
  anchors: CommentAnchor[];
  decorations: DecorationSet;
}

function normalise(value: string): string {
  return normaliseQuote(value);
}

/**
 * If the document changed since a comment was anchored, the numeric
 * ProseMirror offsets can drift. We fall back to locating the quoted text so
 * the highlight stays attached to the sentence the reviewer selected.
 */
function findQuoteRange(doc: ProseMirrorNode, quote: string): { from: number; to: number } | null {
  const target = normalise(quote);
  if (!target) return null;

  let match: { from: number; to: number } | null = null;

  doc.descendants((node, pos) => {
    if (match || !node.isText || !node.text) return;
    const index = normalise(node.text).indexOf(target);
    if (index >= 0) {
      // Quote offsets are only exact for a single text node; this is the
      // common case for a selection inside a paragraph.
      const rawIndex = node.text.indexOf(target);
      const offset = rawIndex >= 0 ? rawIndex : index;
      match = { from: pos + offset, to: pos + offset + target.length };
    }
  });

  return match;
}

function resolveAnchor(
  doc: ProseMirrorNode,
  anchor: CommentAnchor
): { from: number; to: number } | null {
  const max = doc.content.size;

  if (anchor.from >= 0 && anchor.to <= max && anchor.to > anchor.from) {
    const current = normalise(doc.textBetween(anchor.from, anchor.to, ' '));
    if (!anchor.quote || current === normalise(anchor.quote)) {
      return { from: anchor.from, to: anchor.to };
    }
  }

  if (anchor.quote) {
    const found = findQuoteRange(doc, anchor.quote);
    if (found) return found;
  }

  if (anchor.from >= 0 && anchor.to <= max && anchor.to > anchor.from) {
    return { from: anchor.from, to: anchor.to };
  }

  return null;
}

function buildDecorations(doc: ProseMirrorNode, anchors: CommentAnchor[]): DecorationSet {
  const decorations: Decoration[] = [];

  for (const anchor of anchors) {
    const range = resolveAnchor(doc, anchor);
    if (!range) continue;

    decorations.push(
      Decoration.inline(range.from, range.to, {
        class: [
          'comment-highlight',
          anchor.resolved && 'is-resolved',
          anchor.active && 'is-active',
        ]
          .filter(Boolean)
          .join(' '),
        'data-thread-id': anchor.threadId,
        title: anchor.resolved ? 'Resolved comment' : 'Open comment',
      })
    );
  }

  return DecorationSet.create(doc, decorations);
}

/**
 * TipTap extension that renders persisted comment threads as ProseMirror
 * inline decorations. Anchors are updated through a transaction meta key so
 * the React layer never has to recreate the editor.
 */
export const CommentHighlight = Extension.create({
  name: 'commentHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<CommentHighlightState>({
        key: commentHighlightKey,
        state: {
          init: (_config, state) => ({
            anchors: [],
            decorations: DecorationSet.empty,
          }),
          apply: (tr, previous, _oldState, newState) => {
            const meta = tr.getMeta(COMMENT_HIGHLIGHT_META) as CommentAnchor[] | undefined;
            const anchors = meta ?? previous.anchors;

            if (!meta && !tr.docChanged) return previous;

            return {
              anchors,
              decorations: buildDecorations(newState.doc, anchors),
            };
          },
        },
        props: {
          decorations(state) {
            return commentHighlightKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

export function updateCommentDecorations(editor: Editor, anchors: CommentAnchor[]): void {
  editor.view.dispatch(editor.state.tr.setMeta(COMMENT_HIGHLIGHT_META, anchors));
}
