# Architecture — Notion Collaborative Workspace

This document is the assignment-level architecture overview. The detailed implementation reference
lives in [`docs/architecture.md`](docs/architecture.md); the REST surface is documented in
[`docs/API.md`](docs/API.md).

## 1. System at a glance

Notion is an npm-workspaces monorepo with three packages and two runtime services sharing one
PostgreSQL database:

```text
apps/web             Next.js 14 App Router UI + REST API (default :3001)
apps/collab-server   y-websocket server + auth + snapshot persistence + Redis bridge (default :1234)
apps/shared          Prisma client, types, access rules, tokens, document parser, ownership helpers
```

```mermaid
flowchart LR
    subgraph Browser
        Editor["TipTap / ProseMirror"]
        YDoc["Y.Doc<br/>XmlFragment('default')"]
        IDB["y-indexeddb<br/>editors only"]
        Editor <--> YDoc
        YDoc <--> IDB
    end

    subgraph Web["apps/web · Next.js"]
        UI["Server components<br/>dashboard / workspace / page"]
        API["REST route handlers<br/>pages · comments · versions · permissions · import"]
        Auth["NextAuth JWT sessions + bcrypt"]
        Token["GET /api/collab-token<br/>HMAC-SHA256 token"]
    end

    subgraph Collab["apps/collab-server"]
        WS["y-websocket protocol<br/>sync + awareness"]
        Guard["authorizeConnection<br/>token verify + DB access re-check"]
        Persist["DocumentSnapshot persistence<br/>debounce + SHA-256 dedup"]
        WS --> Guard --> Persist
    end

    PG[("PostgreSQL 16")]
    Redis[("Redis 7 pub/sub<br/>multi-instance fan-out")]

    YDoc <-->|"WebSocket /pageId?token=..."| WS
    UI --> PG
    API --> PG
    Auth --> PG
    Token --> PG
    Persist --> PG
    WS <-->|"notion:doc:<pageId>:u / :a"| Redis
```

## 2. Package responsibilities

### `apps/shared`
The single source of truth imported by both services:

- `access.ts` — `computePageAccess`, `resolvePageAccess`, `resolveWorkspaceRole`.
- `documents.ts` — `isDocumentOwnedBy`, `partitionDocuments` (My Documents vs Shared With Me).
- `documentContent.ts` — `parseInlineMarkdown`, `parseDocumentContent`,
  `populateYDocFromContent`, `createYDocStateFromContent`. Builds y-prosemirror compatible
  `Y.XmlElement`/`Y.XmlText` trees with numeric heading levels and inline bold/italic marks.
- `token.ts` — HMAC-SHA256 collaboration token signing and verification.
- `prisma/client.ts`, `types.ts`, `utils.ts` — database client, DTO/access types and helpers.

Client components import types only from this package so Prisma/crypto never enter browser
bundles.

### `apps/web`
- **Server components** enforce access before rendering: `/workspaces` (dashboard), `/w/[slug]`
  (workspace home), `/w/[slug]/p/[pageId]` (editor page).
- **REST route handlers** under `/api` implement auth, workspaces, pages, import, permissions,
  comments, versions and search. Every page-scoped route resolves access from the database via
  the shared access helpers.
- **Client components** own the TipTap editor (`Underline` registered), toolbar, presence,
  comments, version history, sharing dialog, sidebar and import button.
- `apps/web/src/lib/import-file.ts` is the shared validation module used by both the browser
  import control and the server import route.

### `apps/collab-server`
- Implements the standard `y-websocket` protocol using `y-protocols/sync` and awareness.
- Maintains one in-memory `DocRoom` per page (document, awareness, connections, timers) with a
  20-editor cap.
- Authorizes every WebSocket connection: verifies the HMAC token, checks page id match, then
  re-runs `resolvePageAccess` in PostgreSQL and uses the **current DB role**, not the token role.
- Drops document sync updates from `VIEW`/`COMMENT` sockets; allows state pull and awareness.
- Persists Yjs state to `DocumentSnapshot` with debounce, SHA-256 deduplication and pruning.
- Publishes/subscribes to Redis channels for multi-instance fan-out; degrades to single-instance
  operation if Redis is unavailable.
- Exposes `GET /health` and `GET /stats`.

## 3. Data and access model

Core relations: `User`, `Workspace`, `WorkspaceMember`, `Page` (self-relation via `parentId`),
`PagePermission`, `DocumentSnapshot`, `NamedVersion`, `CommentThread`, `Comment`.

Access resolution (`computePageAccess`):

| Condition | Effective role |
| :--- | :--- |
| Page archived | No access |
| Workspace owner | `EDIT` |
| Explicit `PagePermission` | That role (`VIEW` / `COMMENT` / `EDIT`) |
| Workspace member | `EDIT` |
| Otherwise | No access |

Capabilities: `canView` (any role), `canComment` (`COMMENT`/`EDIT`), `canEdit` (`EDIT`),
`canManage` (workspace owner, workspace `ADMIN` or page creator).

Dashboard partitioning reuses the same model: an accessible non-archived page is in **My
Documents** when `page.createdById === userId` or `workspace.ownerId === userId`; all other
accessible pages (through workspace membership or an explicit share) are in **Shared With Me**.
Effective roles shown in the dashboard come from `computePageAccess`, so UI badges and API/WS
checks cannot diverge. The workspace layout adds a shared-only workspace to the switcher when the
user is not a workspace member but has explicit page access.

## 4. Key feature flows

### Real-time editing and persistence
1. Browser fetches `GET /api/collab-token?pageId=...` → signed token valid 12 hours.
2. `y-websocket` connects to `ws://<collab>/<pageId>?token=...`.
3. Collab server verifies signature/page id, re-checks DB access, loads the newest snapshot (or
   seeds from `Page.initialContent`), then syncs.
4. Edits are applied to the `Y.Doc`, broadcast locally, published to Redis, and debounced into
   PostgreSQL snapshots with SHA-256 dedup (newest 120 autosaves kept).
5. Relational changes (comments, versions, titles) are broadcast through a shared Yjs `events`
   array; clients refetch REST resources on events.

### Underline formatting
TipTap's `@tiptap/extension-underline` is registered in `PageEditor`. The toolbar toggles it,
ProseMirror serializes `<u>`, and the mark is stored inside the shared Yjs XML fragment so it
syncs and persists like other formatting.

### `.txt` / `.md` import
1. `ImportFileButton` (sidebar and workspace home) reads the file and runs
   `validateImportFile` client-side: extension `.txt`/`.md`, MIME allowlist, 1 MiB max, non-empty
   after trim, no NUL/control bytes, strict UTF-8 decode, clean title from filename.
2. It uploads `multipart/form-data` to `POST /api/workspaces/:id/import`.
3. The route requires authentication and workspace access, repeats the same validation, parses
   the content with `documentContent.ts`, encodes a complete Yjs state, and creates a normal
   `Page` plus an immediate `DocumentSnapshot` in one transaction.
4. `.txt` becomes trimmed non-empty paragraphs. `.md` supports H1–H3 headings, paragraphs,
   bullet/ordered lists, blockquotes, fenced code blocks, and inline bold/italic. Unmatched
   inline markers remain literal text.
5. The created page routes to the normal editor, so editing, saving, reopening, sharing,
   permissions and real-time sync work unchanged.

### Sharing and deletion
- `ShareDialog` displays the access list to every viewer, but the invite form, editable role
  selects and remove buttons render only when `data.canManage` is true; otherwise it shows a
  read-only notice and static role labels.
- Permission mutations (`POST`/`PATCH`/`DELETE`) require `canManage`; `PATCH` verifies the target
  user exists and refuses to change the workspace owner.
- `DELETE /api/pages/:id` requires `canManage` and recursively archives all descendant pages in
  one transaction. The editor renders a page actions menu with **Archive document** only when
  `access.canManage` is true. Its confirmation dialog explains recursive descendant archiving
  and the soft-archive semantics, shows loading/error state, guards against double submits, and
  on success navigates to the parent page or workspace home followed by `router.refresh()`. The
  sidebar and dashboard query only non-archived pages, so archived pages disappear without a
  manual reload. Non-managers do not see the action and direct API calls still return `403`.

### Profile menu positioning
- `UserMenu` renders its dropdown in a portal on `document.body` with fixed positioning instead
  of an absolutely positioned element inside the sidebar/header. The previous always-above,
  always-left placement could overflow the viewport top/right on the dashboard header and had no
  internal scrolling.
- A pure `computePopoverPosition` helper measures the trigger rect, viewport and menu content
  height to choose above/below placement, clamp horizontal/vertical coordinates inside the
  viewport, shrink the width on narrow screens and cap `maxHeight` with internal scrolling.
- The menu repositions on window resize, scroll and `visualViewport` resize, keeps a z-index
  above app chrome/modals, closes on outside click and Escape with focus restored to the
  trigger, and supports Arrow/Home/End keyboard navigation among its items.

## 5. Security properties

- bcrypt password hashes; NextAuth JWT session cookies.
- HMAC-SHA256 collaboration tokens scoped to one page, expiry checked, `timingSafeEqual`
  comparison; WebSocket server re-checks database permissions on connect.
- Non-EDIT WebSocket document updates are ignored server-side (not merely hidden in the UI).
- Every page-scoped API route resolves access from PostgreSQL; no client-trusted role.
- Import validates on both sides, requires workspace membership, and never executes uploads.
- Secrets are environment variables only; `.env` is gitignored and no credentials are committed.

## 6. Deployment topology

The Next.js web app is stateless and can run on a container host or serverless platform, but the
`y-websocket` collaboration server needs a long-lived process with WebSocket support, plus
PostgreSQL and Redis. Both services must share `DATABASE_URL`, the same `COLLAB_SECRET`, and
`NEXT_PUBLIC_COLLAB_WS_URL` must point to the public `ws://`/`wss://` collab endpoint **at web
build time** (Next.js inlines `NEXT_PUBLIC_*`). Production images and a release compose stack
(with a one-shot Prisma migrate/seed service) are provided in `apps/*/Dockerfile` and
`docker-compose.release.yml`.

Exact manual deployment steps, credential requirements and verification are in
[`SUBMISSION.md`](SUBMISSION.md#deployment).
