import { describe, expect, it } from 'vitest';
import {
  importedTitleFromFilename,
  MAX_IMPORT_BYTES,
  validateImportFile,
} from './import-file';

function input(name: string, content: string | Uint8Array, type: string) {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  return { name, type, size: bytes.byteLength, bytes };
}

describe('validateImportFile', () => {
  it('accepts a valid .txt file', () => {
    const result = validateImportFile(input('Meeting_Notes.txt', 'Line one\nLine two', 'text/plain'));
    expect(result).toMatchObject({
      ok: true,
      format: 'text',
      extension: '.txt',
      title: 'Meeting Notes',
      content: 'Line one\nLine two',
    });
  });

  it('accepts a valid .md file with Markdown MIME types', () => {
    const result = validateImportFile(
      input('Roadmap.md', '# Roadmap\n\n- Ship import', 'text/markdown')
    );
    expect(result).toMatchObject({
      ok: true,
      format: 'markdown',
      extension: '.md',
      title: 'Roadmap',
      content: '# Roadmap\n\n- Ship import',
    });
  });

  it('accepts empty MIME type reported by some browsers for Markdown', () => {
    const result = validateImportFile(input('notes.md', '# Notes', ''));
    expect(result.ok).toBe(true);
  });

  it('rejects unsupported extensions', () => {
    const result = validateImportFile(input('resume.pdf', 'not a pdf', 'application/pdf'));
    expect(result).toMatchObject({
      ok: false,
      status: 400,
      error: expect.stringContaining('Unsupported file type'),
    });
  });

  it('rejects a spoofed MIME type with a supported extension', () => {
    const result = validateImportFile(input('notes.txt', 'hello', 'application/pdf'));
    expect(result).toMatchObject({ ok: false, status: 400 });
  });

  it('rejects empty and whitespace-only files', () => {
    const empty = validateImportFile(input('empty.txt', '', 'text/plain'));
    expect(empty).toMatchObject({
      ok: false,
      status: 400,
      error: expect.stringContaining('File is empty'),
    });

    const whitespace = validateImportFile(input('blank.md', '   \n\t  ', 'text/markdown'));
    expect(whitespace).toMatchObject({
      ok: false,
      status: 400,
      error: expect.stringContaining('File is empty'),
    });
  });

  it('rejects files larger than 1 MiB', () => {
    const oversized = new Uint8Array(MAX_IMPORT_BYTES + 1).fill(65);
    const result = validateImportFile(input('large.txt', oversized, 'text/plain'));
    expect(result).toMatchObject({
      ok: false,
      status: 413,
      error: expect.stringContaining('too large'),
    });
  });

  it('rejects binary content and invalid UTF-8', () => {
    const nul = validateImportFile(
      input('binary.txt', new Uint8Array([65, 0, 66]), 'text/plain')
    );
    expect(nul).toMatchObject({
      ok: false,
      status: 400,
      error: expect.stringContaining('binary'),
    });

    const invalidUtf8 = validateImportFile(
      input('invalid.txt', new Uint8Array([0xff, 0xfe, 0xfd]), 'text/plain')
    );
    expect(invalidUtf8).toMatchObject({
      ok: false,
      status: 400,
      error: expect.stringContaining('UTF-8'),
    });

    const control = validateImportFile(
      input('control.txt', new Uint8Array([65, 1, 66]), 'text/plain')
    );
    expect(control).toMatchObject({ ok: false, status: 400 });
  });

  it('strips a UTF-8 BOM and derives clean titles from filenames', () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, 0x48, 0x69]);
    const result = validateImportFile(input('My_Document.md', bom, 'text/markdown'));
    expect(result).toMatchObject({ ok: true, content: 'Hi', title: 'My Document' });

    expect(importedTitleFromFilename('Q4_Planning.md')).toBe('Q4 Planning');
    expect(importedTitleFromFilename('team-notes.txt')).toBe('team-notes');
    expect(importedTitleFromFilename('C:\\docs\\Budget_2026.txt')).toBe('Budget 2026');
    expect(importedTitleFromFilename('.txt')).toBe('Imported document');
  });
});
