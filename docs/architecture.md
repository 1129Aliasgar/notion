# Architecture

Notion is an npm-workspace monorepo with three deployable/runtime packages and a shared PostgreSQL database.

```text
apps/web            Next.js 14 App Router UI + REST API
apps/collab-server  y-websocket server + auth + persistence + Redis bridge
apps/shared         Prisma client, types, access rules, tokens, utilities
```

The web app is stateless. The collaboration server keeps active `Y.Doc` instances in memory and persists encoded snapshots to PostgreSQL. Redis connects multiple collaboration instances.

---

## Runtime topology

```mermaid
flowchart TB
    subgraph Client["Browser"]
        direction TB
        Editor["TipTap editor<br/>ProseMirror schema"]
        YDoc["Y.Doc<br/>shared XML fragment"]
        Persistence["y-indexeddb<br/>editors only"]
        Awareness["Awareness<br/>cursor + user + typing"]
        Editor <--> YDoc
        YDoc <--> Persistence
        YDoc <--> Awareness
    end

    subgraph Web["Next.js :3001"]
        Pages["Server components<br/>/w/[slug]/p/[pageId]"]
        REST["Route handlers<br/>/api/*"]
        Auth["NextAuth JWT sessions"]
        Sign["signCollabToken<br/>HMAC-SHA256"]
    end

    subgraph Collab["Collaboration server :1234"]
        WS["WebSocketServer"]
        Room["DocRoom per page"]
        Guard["authorizeConnection<br/>token + DB check"]
        Store["snapshot persistence"]
        WS --> Guard
        Guard --> Room
        Room --> Store
    end

    subgraph Infra["Data tier"]
        PG[("PostgreSQL 16")]
        Redis[("Redis 7 pub/sub")]
    end

    YDoc <-->|"y-protocols sync + awareness"| WS
    Pages --> PG
    REST --> PG
    Auth --> PG
    Sign --> REST
    Store --> PG
    Room <-->|"notion:doc:&lt;pageId&gt;:u / :a"| Redis
```

---

## Packages

### `apps/shared`

The single source of truth for domain logic that both the web app and the collaboration server need:

- `prisma/client.ts` - singleton Prisma client.
- `access.ts` - `computePageAccess`, `resolvePageAccess` and `resolveWorkspaceRole`, used by API routes and WebSocket auth.
- `token.ts` - HMAC signing and verification for collaboration tokens.
- `utils.ts` - slugs, SHA-256 hashing, avatar colours.
- `types.ts` - `PageRole`, `WorkspaceRole`, `PageAccess`, DTOs and the `YDocEvent` type.
- `documents.ts` - `isDocumentOwnedBy` and `partitionDocuments`, the shared ownership model used by the dashboard (owned = page creator or workspace owner; everything else accessible is shared).
- `documentContent.ts` - plain-text and Markdown parser plus Yjs fragment seeding helpers shared by the import route and collaboration server. Headings store a numeric `level` attribute so `y-prosemirror` matches TipTap's heading schema.

Client components import **types only** from this package. This keeps Node-only modules (crypto, Prisma) out of the browser bundle.

### `apps/web`

- **Server components** load workspace/page data with Prisma and enforce access before rendering.
  `/workspaces` reuses `computePageAccess` and `partitionDocuments` to build My Documents and
  Shared With Me. The workspace layout adds a shared-only workspace to the switcher so users with
  only explicit page permissions can still navigate.
- **Route handlers** implement the REST API (`/api/*`), including
  `POST /api/workspaces/:id/import` for validated `.txt`/`.md` uploads.
- **Client components** own the editor, dialogs, sidebars and theme. The editor registers
  TipTap's `Underline` extension; `ImportFileButton` runs the shared file validation before
  uploading; `ShareDialog` renders read-only when `canManage` is false.
- `useCollab` creates the `Y.Doc`, fetches a collaboration token, connects `WebsocketProvider` and exposes status/awareness helpers.

### `apps/collab-server`

- Implements the standard `y-websocket` message format.
- Holds one `DocRoom` per page: document, awareness, connections and timers.
- Verifies tokens, re-checks page access in PostgreSQL and enforces read-only roles.
- Persists snapshots with debouncing, hashing and pruning.
- Bridges updates across instances through Redis.
- Exposes `GET /health` and `GET /stats`.

---

## Data model

```mermaid
erDiagram
    User ||--o{ Workspace : owns
    User ||--o{ WorkspaceMember : joins
    Workspace ||--o{ WorkspaceMember : has
    Workspace ||--o{ Page : contains
    Page ||--o{ Page : parent
    User ||--o{ Page : creates
    Page ||--o{ PagePermission : shares
    User ||--o{ PagePermission : receives
    Page ||--o{ DocumentSnapshot : autosaves
    Page ||--o{ NamedVersion : versions
    User ||--o{ NamedVersion : creates
    Page ||--o{ CommentThread : threads
    User ||--o{ CommentThread : starts
    CommentThread ||--o{ Comment : replies
    User ||--o{ Comment : writes
```

Key points:

- `Page.parentId` is a self-relation, giving a nested page tree.
- `PagePermission` is a composite primary key on `(pageId, userId)` and stores `VIEW | COMMENT | EDIT`.
- `DocumentSnapshot` has `@@unique([pageId, hash])`, which makes concurrent snapshot writes idempotent.
- `NamedVersion` stores the encoded Yjs state plus a hash. Named versions are never pruned automatically.
- `CommentThread.anchor` is a JSON string containing a Yjs relative position range and the original quote.

---

## Access control

`computePageAccess` is deterministic and shared by both services:

| Condition | Result |
| :--- | :--- |
| Page archived | No access |
| User is workspace owner | `EDIT` |
| Explicit page permission | That role (`VIEW`, `COMMENT`, `EDIT`) |
| User is a workspace member | `EDIT` |
| Otherwise | No access |

Derived capabilities:

- `canView` – any role.
- `canComment` – `COMMENT` or `EDIT`.
- `canEdit` – `EDIT`.
- `canManage` - workspace owner, workspace `ADMIN`, or page creator.

The API uses this for every page-scoped request. The WebSocket server uses it twice: when signing a token (in the web API) and again when a socket connects. The second check means a revoked collaborator cannot keep using an old token after the permission changes.

Page deletion (`DELETE /api/pages/:id`) requires `canManage` and recursively archives all
descendants in one transaction. The editor's page actions menu exposes **Archive document** only
when `canManage` is true, confirms the recursive soft archive in a dialog, prevents double
submissions, surfaces errors, and navigates to the parent page or workspace home then refreshes
server data so the sidebar and dashboard drop the archived pages immediately. Sharing mutations
require `canManage`; the sharing dialog shows a read-only notice and static roles to other users.

The profile dropdown (`UserMenu`) is portaled to `document.body` and positioned with the pure
`computePopoverPosition` helper, which chooses top/bottom placement from available space and
clamps coordinates, width and max height to the viewport (with internal scrolling) so opening it
never changes document height or horizontal scroll. Outside clicks and Escape close it, focus
returns to the trigger, Arrow/Home/End keys move between items, and resize/scroll events
reposition it. See `apps/web/src/lib/popover-position.ts` and
`apps/web/src/lib/popover-position.test.ts`.

For the dashboard, `partitionDocuments` classifies each accessible, non-archived page as **My
Documents** when the current user created it or owns its workspace, and **Shared With Me**
otherwise (workspace membership or explicit page permission). The dashboard still computes the
effective `PageAccess` for every row, so the role badge and subsequent page guards agree.

---

## Collaboration protocol

The server implements the protocol expected by `y-websocket`:

| Message | Direction | Handling |
| :--- | :--- | :--- |
| `sync` step 1 | client → server | Server replies with step 2 containing missing updates |
| `sync` step 2 / update | client → server | Applied only when the socket role is `EDIT` |
| update | server → clients | Broadcast to every socket except the origin |
| `awareness` | both | Applied to the room awareness and rebroadcast |

Implementation details in `apps/collab-server/src/server.ts`:

- **Handshake buffering.** The message listener is attached before the async authorization and room load. Incoming frames are buffered and replayed once the room is ready, so a fast client never loses its sync step 1.
- **Room lifecycle.** Rooms load lazily. When the last socket disconnects the room saves immediately, then closes after a 10-second idle TTL.
- **Editor cap.** `MAX_EDITORS_PER_PAGE = 20`.
- **Read-only enforcement.** `VIEW` and `COMMENT` sockets may request sync state and send awareness, but their document updates are dropped.
- **Awareness cleanup.** Tracked controlled client IDs are removed when a socket closes, so stale cursors disappear.

---

## Persistence

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Collab server
    participant P as PostgreSQL

    C->>S: Yjs update
    S->>S: apply to Y.Doc
    S-->>C: broadcast to peers
    S->>S: debounce 1.5s
    S->>S: SHA-256(state)
    S->>P: SELECT latest snapshot hash
    alt hash changed
        S->>P: INSERT DocumentSnapshot
        S->>P: UPDATE Page.updatedAt
    else identical state
        S->>S: skip write
    end
```

- Autosave runs on a 1.5-second debounce and every 30 seconds for active rooms.
- Disconnecting the last client flushes the room.
- `pruneSnapshots` keeps the newest 120 autosaves per page.
- When a page has no snapshot, `loadPageSeed` reads `Page.initialContent` and `seedDocumentFromText` delegates to the shared `populateYDocFromContent`, which converts plain text or Markdown (headings, paragraphs, bullet/ordered lists, blockquotes, fenced code, inline bold/italic) into the ProseMirror-compatible `Y.XmlFragment`.

### Document import flow

1. The user selects a `.txt` or `.md` file in the sidebar or workspace home.
2. `validateImportFile` checks extension, MIME allowlist, 1 MiB limit, emptiness, NUL/control
   bytes and strict UTF-8 decoding, and derives a clean title from the filename.
3. The valid file is uploaded as `multipart/form-data` to
   `POST /api/workspaces/:id/import`; the server repeats the exact same validation.
4. `parseDocumentContent` produces a block tree and `createYDocStateFromContent` encodes a
   complete Yjs state. The route creates a normal `Page` (root-level, owned by the uploader) and
   immediately inserts a `DocumentSnapshot` with that state in the same transaction.
5. Opening the page hydrates the room from that snapshot (see persistence above), so imported
   content is editable, saveable, shareable and durable immediately.

---

## Horizontal scaling with Redis

Each collaboration instance creates two ioredis connections (publisher + subscriber) when `REDIS_URL` or `REDIS_HOST` is set.

Channels:

```text
notion:doc:<url-encoded pageId>:u   Yjs document updates
notion:doc:<url-encoded pageId>:a   awareness updates
```

Message payload:

```json
{ "origin": "<instanceId>", "update": "<base64 Yjs update>" }
```

- A local update is published after it is applied and broadcast locally.
- Every instance pattern-subscribes to `notion:doc:*:u` and `notion:doc:*:a`.
- Receivers ignore messages whose `origin` matches their own `instanceId`.
- Remote updates are applied with `Y.applyUpdate(doc, update, 'redis')`; that origin is not re-published, preventing loops.
- If Redis is unavailable the server still works in single-instance mode.

`scripts/redis-scale-test.mjs` starts a second instance on port `1235` and verifies updates cross in both directions. `scripts/load-test.mjs` exercises concurrent clients on one page.

---

## Realtime events for relational data

Comments, named versions and page titles live in PostgreSQL, not in the Yjs document. To keep clients in sync without a second realtime channel, the editor uses a shared `Y.Array<YDocEvent>` named `events`:

```ts
type YDocEvent = {
  type: 'comments' | 'versions' | 'title' | 'page-updated';
  at: number;
  title?: string;
  actorId?: string;
};
```

When a client creates a comment, saves a version or renames a page, it appends an event. Every client observes the array, ignores its own event, and refetches the relevant REST resource. The same mechanism updates the page title in the sidebar and breadcrumbs.

---

## Offline behaviour

- Editors attach `y-indexeddb` persistence before connecting.
- Local edits are stored in IndexedDB and merged on reconnect by the CRDT.
- The status pill reflects the provider state (`connecting`, `connected`, `disconnected`).
- View-only users do not enable local persistence.

---

## Security notes

- Passwords are hashed with bcrypt (cost 10).
- Sessions are signed JWTs managed by NextAuth.
- Collaboration tokens are HMAC-SHA256 signed, scoped to one `pageId`, expire after 12 hours and are compared with `timingSafeEqual`.
- Every page-scoped API route resolves access from the database; there is no client-trusted role.
- The WebSocket server re-checks access on connect and enforces write permissions at the protocol layer.
- Import validates extension/MIME/type/size/encoding/binary content on both client and server and
  requires workspace access; uploaded content is never executed.
- Page deletion is restricted to managers in both the UI and API, archives descendants
  recursively, and keeps pages hidden everywhere through `archived: false` filters; sharing
  mutations validate the target user and are hidden/disabled for non-managers.
- Prisma parameterises all queries.
