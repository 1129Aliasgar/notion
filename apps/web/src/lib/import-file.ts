export const MAX_IMPORT_BYTES = 1024 * 1024;
export const SUPPORTED_IMPORT_EXTENSIONS = ['.txt', '.md'] as const;

export type ImportExtension = (typeof SUPPORTED_IMPORT_EXTENSIONS)[number];
export type ImportFormat = 'text' | 'markdown';

export interface ImportFileInput {
  name: string;
  type: string;
  size: number;
  bytes: Uint8Array;
}

export type ImportValidationResult =
  | {
      ok: true;
      format: ImportFormat;
      extension: ImportExtension;
      title: string;
      content: string;
    }
  | { ok: false; status: number; error: string };

export function importedTitleFromFilename(filename: string): string {
  const basename = filename.split(/[\\/]/).pop() ?? '';
  const withoutExtension = basename.replace(/\.[^.]+$/, '');
  const cleaned = withoutExtension
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'Imported document').slice(0, 120);
}

function allowedMimeTypes(extension: ImportExtension): string[] {
  if (extension === '.md') {
    return [
      'text/markdown',
      'text/x-markdown',
      'text/plain',
      'application/octet-stream',
      '',
    ];
  }
  return ['text/plain', 'application/octet-stream', ''];
}

function hasBinaryOrControlCharacters(content: string): boolean {
  for (let i = 0; i < content.length; i += 1) {
    const code = content.charCodeAt(i);
    if (code === 0) return true;
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) return true;
  }
  return false;
}

/** Shared validation used by both the browser dialog and the import route. */
export function validateImportFile(file: ImportFileInput): ImportValidationResult {
  const extension = `.${(file.name.split('.').pop() ?? '').toLowerCase()}`;
  if (!SUPPORTED_IMPORT_EXTENSIONS.includes(extension as ImportExtension)) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported file type. Please upload a .txt or .md file.',
    };
  }

  const typedExtension = extension as ImportExtension;

  if (file.size > MAX_IMPORT_BYTES || file.bytes.byteLength > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'File is too large. Maximum size is 1 MB.',
    };
  }

  const mime = (file.type || '').split(';')[0].trim().toLowerCase();
  if (!allowedMimeTypes(typedExtension).includes(mime)) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported file type. Please upload a plain text or Markdown file.',
    };
  }

  if (file.size === 0 || file.bytes.byteLength === 0) {
    return { ok: false, status: 400, error: 'File is empty. Please choose a file with content.' };
  }

  for (const byte of file.bytes) {
    if (byte === 0) {
      return {
        ok: false,
        status: 400,
        error: 'File contains binary data and cannot be imported as text.',
      };
    }
  }

  let content: string;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
  } catch {
    return { ok: false, status: 400, error: 'File is not valid UTF-8 text.' };
  }

  content = content.replace(/^\uFEFF/, '');
  if (hasBinaryOrControlCharacters(content)) {
    return {
      ok: false,
      status: 400,
      error: 'File contains binary or invalid control characters.',
    };
  }

  if (content.trim().length === 0) {
    return { ok: false, status: 400, error: 'File is empty. Please choose a file with content.' };
  }

  return {
    ok: true,
    format: typedExtension === '.md' ? 'markdown' : 'text',
    extension: typedExtension,
    title: importedTitleFromFilename(file.name),
    content,
  };
}
