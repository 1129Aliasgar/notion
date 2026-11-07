export interface ParsedCommentAnchor {
  from?: number;
  to?: number;
  quote?: string;
}

/** Parses the JSON anchor stored on a comment thread. Legacy rows may be plain text. */
export function parseCommentAnchor(value: string): ParsedCommentAnchor {
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object') {
      return {
        from: typeof parsed.from === 'number' ? parsed.from : undefined,
        to: typeof parsed.to === 'number' ? parsed.to : undefined,
        quote: typeof parsed.quote === 'string' ? parsed.quote : undefined,
      };
    }
  } catch {
    // fall through to legacy plain-text handling
  }

  return value.trim() ? { quote: value.trim() } : {};
}

export function normaliseQuote(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}
