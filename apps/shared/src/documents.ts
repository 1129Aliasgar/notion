export interface OwnableDocument {
  createdById: string;
  workspaceOwnerId: string;
}

export interface DocumentPartition<T> {
  myDocuments: T[];
  sharedDocuments: T[];
}

/**
 * Uses the existing ownership model: a document belongs to its creator and to
 * the owner of the containing workspace. Everything else the user can access
 * was shared with them (through a PagePermission or workspace membership).
 */
export function isDocumentOwnedBy(userId: string, document: OwnableDocument): boolean {
  return document.createdById === userId || document.workspaceOwnerId === userId;
}

export function partitionDocuments<T extends OwnableDocument>(
  userId: string,
  documents: T[]
): DocumentPartition<T> {
  const myDocuments: T[] = [];
  const sharedDocuments: T[] = [];

  for (const document of documents) {
    if (isDocumentOwnedBy(userId, document)) myDocuments.push(document);
    else sharedDocuments.push(document);
  }

  return { myDocuments, sharedDocuments };
}
