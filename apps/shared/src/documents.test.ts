import { describe, expect, it } from 'vitest';
import { isDocumentOwnedBy, partitionDocuments } from './documents';

const docs = [
  { id: 'created-by-me', createdById: 'me', workspaceOwnerId: 'other-owner' },
  { id: 'in-my-workspace', createdById: 'teammate', workspaceOwnerId: 'me' },
  { id: 'shared-with-me', createdById: 'other-owner', workspaceOwnerId: 'other-owner' },
  { id: 'workspace-colleague', createdById: 'colleague', workspaceOwnerId: 'other-owner' },
];

describe('document ownership partitioning', () => {
  it('treats page creators and workspace owners as document owners', () => {
    expect(isDocumentOwnedBy('me', docs[0])).toBe(true);
    expect(isDocumentOwnedBy('me', docs[1])).toBe(true);
    expect(isDocumentOwnedBy('me', docs[2])).toBe(false);
  });

  it('splits accessible documents into My Documents and Shared With Me', () => {
    const result = partitionDocuments('me', docs);

    expect(result.myDocuments.map((doc) => doc.id)).toEqual([
      'created-by-me',
      'in-my-workspace',
    ]);
    expect(result.sharedDocuments.map((doc) => doc.id)).toEqual([
      'shared-with-me',
      'workspace-colleague',
    ]);
  });

  it('handles an empty document list', () => {
    expect(partitionDocuments('me', [])).toEqual({
      myDocuments: [],
      sharedDocuments: [],
    });
  });
});
