<div align="center">

# Notion

**A Notion-style real-time collaborative workspace built with Next.js, Yjs CRDTs, `y-websocket`, PostgreSQL and Redis.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-14_App_Router-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![Yjs](https://img.shields.io/badge/CRDT-Yjs_v13-f97316)](https://github.com/yjs/yjs)
[![y-websocket](https://img.shields.io/badge/Transport-y--websocket-2563eb)](https://github.com/yjs/y-websocket)
[![TipTap](https://img.shields.io/badge/Editor-TipTap_2-0f766e)](https://tiptap.dev/)
[![Prisma](https://img.shields.io/badge/ORM-Prisma_5-2d3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7-dc382d?logo=redis&logoColor=white)](https://redis.io/)

<br />

<img src="docs/screenshots/editor.png" alt="Notion collaborative editor" width="920" style="border-radius: 14px;" />

*Two people editing the same page with live cursors, presence, comments and version history.*

</div>

---

## Overview

Notion is a complete, self-hosted collaborative workspace. It focuses on the parts that make a document editor feel real:

- **Conflict-free editing.** TipTap/ProseMirror is bound to a shared `Y.Doc` through `y-prosemirror`. Every keystroke is a Yjs CRDT update, so concurrent edits merge without locks or overwrite prompts.
- **Real WebSockets.** The collaboration server speaks the standard `y-websocket` protocol directly (`y-protocols/sync` + `y-protocols/awareness`). There is no Hocuspocus and no Socket.io.
- **Durable state.** Yjs updates are debounced into PostgreSQL snapshots with SHA-256 deduplication, so idle autosaves never create duplicate rows.
- **Horizontal scale.** Every instance publishes document and awareness updates to Redis pub/sub. Instances fan updates out to their own sockets and ignore their own messages.
- **Notion-style workspace UX.** Nested pages, breadcrumbs, search, a sidebar page tree, avatars, coloured cursors, comments, named versions and per-page permissions.

The repository is an npm-workspace monorepo with three packages:

| Package | Responsibility |
| :--- | :--- |
| `apps/web` | Next.js 14 App Router UI and REST API |
| `apps/collab-server` | `y-websocket` server, auth, persistence and Redis bridge |
| `apps/shared` | Prisma client, types, access rules, tokens and helpers |

---

## Features

### Authentication and workspaces
- Credentials login with bcrypt password hashes and NextAuth JWT sessions.
- Registration creates a personal workspace with a welcome page.
- Workspace dashboard with **My Documents** and **Shared With Me** sections, including owner,
  workspace and effective role for every accessible document.
- One-click demo accounts, plus nested page tree, breadcrumbs, create/rename pages and
  full-text title search.
- The profile menu is rendered in a viewport-aware portal: it positions above or below the
  trigger, clamps to the viewport with internal scrolling, never changes document layout height
  or horizontal scroll, and supports outside-click, Escape and keyboard navigation.
- Pages expose a manager-only actions menu with an **Archive document** action. The confirmation
  explains that archiving also recurses into all nested descendant pages; the soft archive
  removes the page from the sidebar and dashboard immediately and returns you to the parent page
  or workspace home.

### Real-time editing
- TipTap editor bound to `Y.XmlFragment` through `y-prosemirror`.
- Rich text including headings, lists, quotes, code blocks, bold, italic and **underline**.
- Import `.txt` and `.md` files from the workspace sidebar or workspace home. Client and server
  share the same validation: `.txt`/`.md` extension plus MIME allowlist, 1 MiB limit, empty and
  whitespace-only rejection, binary/control-character rejection and strict UTF-8 decoding.
- Markdown imports preserve H1–H3 headings, paragraphs, bullet and ordered lists, blockquotes,
  fenced code blocks, and inline bold/italic formatting. Imported pages are normal pages with a
  title derived from the filename and an immediate Yjs snapshot, so they can be edited, saved,
  reopened and shared.
- Presence avatars with connection status (`Live`, `Connecting`, `Offline`).
- Coloured remote cursors and selection labels.
- Typing indicators driven by Yjs awareness.
- Offline-first cache with `y-indexeddb` for editors; reconnects reconcile automatically.

### Comments
- Select text and create an anchored comment thread.
- Anchors use `Y.RelativePosition`, so they follow text when content is inserted or deleted above them.
- A quote-drift fallback re-finds text if a relative anchor cannot be resolved.
- Reply, resolve and delete threads; changes propagate to other clients through a shared Yjs `events` array.
- Inline ProseMirror decorations highlight commented ranges.

### Version history
- Create named versions from the live document at any time.
- Versions store the encoded Yjs state and a SHA-256 content hash.
- Side-by-side word-level diff between a historical version and the current document.
- Version list refreshes on every collaborator through the shared events array.

### Permissions
Three page roles: **VIEW**, **COMMENT** and **EDIT**.

Access resolution (shared by HTTP and WebSocket code):

1. Workspace owner → `EDIT`
2. Explicit `PagePermission` → that role
3. Workspace member → `EDIT`
4. Otherwise → no access

Page creators, workspace admins and the workspace owner can manage sharing. Other users see a
read-only sharing dialog with the current access list. Archiving an **Archive document** through
the editor's page actions menu is shown only when `canManage` is true and calls
`DELETE /api/pages/:id`, which soft-archives the page together with all descendants; non-managers
can neither see the action nor call the endpoint. The WebSocket server re-checks the database on
every connection, so revoking access takes effect on the next connect.

### Scaling
- One Redis pub/sub channel per document for updates (`notion:doc:<pageId>:u`) and one for awareness (`notion:doc:<pageId>:a`).
- Instance-origin filtering prevents echo loops.
- `/health` and `/stats` endpoints on the collaboration server.
- Room lifecycle: lazy load, idle TTL, save-on-close and 30-second autosave.

---

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["Next.js UI<br/>(TipTap + y-prosemirror)"]
        Doc["Y.Doc"]
        IDB["y-indexeddb<br/>(editors only)"]
        UI <--> Doc
        Doc <--> IDB
    end

    subgraph Web["apps/web · Next.js :3001"]
        API["REST API<br/>pages · comments · versions · permissions"]
        Token["/api/collab-token<br/>HMAC signed"]
        NextAuth["NextAuth<br/>credentials"]
    end

    subgraph Collab["apps/collab-server · :1234"]
        WS["y-websocket protocol<br/>sync + awareness"]
        Auth["authorizeConnection<br/>token + DB re-check"]
        Persist["snapshot persistence<br/>SHA-256 dedup"]
        WS --> Auth
        WS --> Persist
    end

    subgraph Data
        PG[("PostgreSQL 16")]
        Redis[("Redis 7<br/>pub/sub fan-out")]
    end

    Doc <-->|"WebSocket /pageId?token=..."| WS
    API <--> PG
    NextAuth <--> PG
    Token --> API
    Persist <--> PG
    WS <-->|"notion:doc:*"| Redis
```

### Connection flow

1. The browser asks `GET /api/collab-token?pageId=...`.
2. Next.js resolves page access from PostgreSQL and signs a 12-hour HMAC token containing `userId`, `pageId` and `role`.
3. `y-websocket` opens `ws://<collab>/<pageId>?token=...`.
4. The collaboration server verifies the signature, checks that the token's `pageId` matches the URL, then re-runs the database access check.
5. The server sends sync step 1, replays any messages buffered during the async handshake, and applies the client's updates.
6. `VIEW` and `COMMENT` sockets can pull document state but cannot mutate it. Awareness (presence/cursors) is allowed for every role.

### Persistence flow

- Updates are applied to the in-memory `Y.Doc` and broadcast to local sockets.
- A 1.5-second debounce schedules a snapshot write.
- The encoded state is hashed with SHA-256. If the latest snapshot for the page already has that hash, nothing is written.
- On room load the newest snapshot is replayed; if none exists, the page's `initialContent` is converted into a ProseMirror-compatible Yjs XML fragment.
- Snapshots are pruned to the newest 120 per page; named versions are never pruned.

---

## Tech stack

| Layer | Technology |
| :--- | :--- |
| Web framework | Next.js 14 (App Router, server components, route handlers) |
| Editor | TipTap 2 + ProseMirror |
| CRDT | Yjs 13, `y-prosemirror`, `y-protocols`, `y-indexeddb` |
| Transport | `y-websocket` over native `ws` |
| Auth | NextAuth (credentials) + bcryptjs |
| Database | PostgreSQL 16 |
| ORM | Prisma 5 |
| Fan-out | Redis 7 pub/sub via ioredis |
| Styling | Tailwind CSS 3 + custom design tokens |
| Tests | Vitest (unit), Playwright (multi-context E2E) |
| Load/scale | Custom Node scripts for Redis fan-out and concurrent clients |

---

## Getting started

### Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- Docker (recommended for Redis; optional for PostgreSQL)

### 1. Install

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

The defaults expect:

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/notion?schema=public` | PostgreSQL |
| `REDIS_HOST` / `REDIS_PORT` | `localhost` / `6379` | Redis fan-out |
| `PORT` | `1234` | Collaboration server |
| `NEXT_PUBLIC_COLLAB_WS_URL` | `ws://localhost:1234` | Browser WebSocket endpoint |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3001` | Public app URL |
| `NEXTAUTH_URL` | `http://localhost:3001` | NextAuth callback base |
| `NEXTAUTH_SECRET` | dev secret | Session encryption |
| `COLLAB_SECRET` | dev secret | HMAC signing for collab tokens |

### 3. Start infrastructure

This project is set up to reuse an existing PostgreSQL container and only start Redis:

```bash
docker compose up -d redis
```

If you need a fresh PostgreSQL too, use the optional full profile:

```bash
docker compose --profile full up -d db
```

Create the database once if it does not exist:

```bash
docker exec -it <postgres-container> psql -U postgres -c "CREATE DATABASE notion;"
```

### 4. Prepare the database

```bash
npm run db:setup
```

This generates the Prisma client, pushes the schema and seeds demo data.

### 5. Run

```bash
npm run dev
```

This starts both processes with `concurrently`:

- Web: [http://localhost:3001](http://localhost:3001)
- Collaboration server: `ws://localhost:1234`

You can also run them separately:

```bash
npm run dev:web
npm run dev:collab
```

### Demo accounts

All demo users share the password `password123`:

| Name | Email | Access |
| :--- | :--- | :--- |
| Alex Chen | `alex@notion.dev` | Owner of **Notion HQ** |
| Priya Sharma | `priya@notion.dev` | Workspace member, editor |
| Marcus Reed | `marcus@notion.dev` | Explicit **COMMENT** on Welcome to Notion and **VIEW** on Product roadmap |

The login screen also exposes one-click demo buttons.

---

## Trying collaboration

1. Sign in as **Alex Chen** in a normal window.
2. Sign in as **Priya Sharma** in a private window.
3. Open **Notion HQ → Welcome to Notion** in both.
4. Type in one window and watch the text, cursors and avatars update in the other.
5. Select text, add a comment, then open the comments sidebar in the second window.
6. Create a named version and compare it with the live document.
7. Open the roadmap page as Marcus to verify view-only enforcement.

---

## Testing

### Unit tests

```bash
npm test
```

Covers access resolution, HMAC token signing/verification, slug/hash helpers, the word diff,
TXT/Markdown parsing into Yjs structures, document ownership partitioning, import file
validation, collaboration token authorization and viewport-aware popover positioning. Current
result: **9 files, 49 tests passing**.

### End-to-end

```bash
npm run test:e2e
```

Playwright drives three specs with real browsers:

- `e2e/collaboration.spec.ts` (existing, unchanged): login and seeded workspace rendering;
  two independent users editing, seeing cursors, commenting and creating versions in real time;
  a view-only collaborator unable to mutate the document.
- `e2e/assignment-features.spec.ts` (new): underline persistence; `.txt` and `.md` import with
  refresh persistence; unsupported/empty import rejection; My Documents vs Shared With Me;
  shared-only workspace navigation; VIEW/COMMENT/EDIT enforcement via UI, REST and WebSocket;
  read-only vs editable share dialog; unauthorized REST/token/page access; WebSocket token
  rejection.
- `e2e/final-polish.spec.ts` (new): manager-only archive menu and confirmation, recursive
  descendant archiving, double-submit prevention, API error handling, parent/workspace-home
  navigation, sidebar/dashboard removal, non-manager UI and API denial, and profile-menu
  viewport containment, internal scrolling, layout stability, outside-click and Escape behavior
  across desktop, tablet and mobile viewports.

Expected result: **3 files, 24 tests passing** (3 existing + 13 assignment + 8 polish). See
[`docs/TESTING.md`](docs/TESTING.md) for the complete coverage table and test-isolation notes.

### Redis fan-out

```bash
npm run test:scale
```

Starts a second collaboration instance on port `1235`, connects one client to each instance and verifies that a Yjs update crosses Redis in both directions.

### Concurrent load

```bash
npm run test:load
```

Connects eight clients to one page, broadcasts 24 updates and reports propagation latency.

### Screenshots

```bash
npm run screenshots
```

Writes the images used in this README and in `docs/index.html` to `docs/screenshots/`.

---

## Repository layout

```text
notion/
├── apps/
│   ├── web/                     # Next.js app + REST API
│   │   └── src/
│   │       ├── app/
│   │       │   ├── api/         # auth, workspaces, pages, comments, versions, search
│   │       │   ├── w/[slug]/    # workspace shell and page routes
│   │       │   └── login, register, workspaces
│   │       ├── components/
│   │       │   ├── editor/      # PageEditor, toolbar (underline), presence, comments, versions
│   │       │   ├── workspace/   # shell, page tree, dialogs, ImportFileButton
│   │       │   └── ui/          # avatar, modal
│   │       ├── hooks/useCollab.ts
│   │       └── lib/
│   │           ├── import-file.ts   # shared client/server import validation
│   │           ├── popover-position.ts # viewport-aware profile popover placement
│   │           └── yjs/             # anchors, diff, events, offline, seeding
│   ├── collab-server/           # y-websocket server
│   │   └── src/
│   │       ├── server.ts        # protocol, rooms, permissions, buffering
│   │       ├── auth.ts          # token + database re-check
│   │       ├── persistence.ts   # snapshots, dedup, seed conversion
│   │       ├── redis.ts         # multi-instance pub/sub
│   │       └── index.ts         # HTTP health/stats, shutdown
│   └── shared/                  # Prisma client, types, access, tokens, utils
│       └── src/
│           ├── access.ts        # single source of truth for page access
│           ├── documentContent.ts # TXT/Markdown parser -> Yjs XML fragment
│           └── documents.ts     # My Documents vs Shared With Me partitioning
├── prisma/
│   ├── schema.prisma
│   └── seed.js
├── e2e/                         # Playwright specs (existing, assignment features, final polish)
├── scripts/                     # screenshots, scale test, load test
├── docs/                        # architecture, API, testing, static showcase
├── ARCHITECTURE.md              # root assignment architecture overview
├── AI-WORKFLOW.md               # AI-assisted development workflow and verification
├── SUBMISSION.md                # submission checklist, deployment guide, video script
├── docker-compose.yml           # Redis locally; optional full stack
├── docker-compose.release.yml   # production images
└── package.json
```

---

## Production build

```bash
npm run build
npm start
```

`npm run build` compiles the shared package, the collaboration server and the Next.js app. Docker images are provided for both services:

```bash
docker compose --profile full up --build
```

The release compose file runs the production images with environment-variable defaults.
This repository has **not** been deployed to a public URL from the current environment; see
[`SUBMISSION.md`](SUBMISSION.md) for the exact manual deployment steps and required credentials,
plus the Google Drive checklist and demo video script.

---

## Design notes

- **Why `y-websocket` instead of Hocuspocus?** The server implements the protocol directly with `y-protocols`. That keeps the transport small and makes the permission and Redis logic explicit.
- **Why an events array?** Comments, versions and title changes live in PostgreSQL, not in the document. A small `Y.Array` broadcasts "something changed" so every connected client refetches at the same time without a second realtime channel.
- **Why HMAC tokens?** WebSocket handshakes cannot easily reuse NextAuth cookies across ports. Short-lived signed tokens carry identity and role, and the server still re-checks the database so revocation is immediate.
- **Why hash snapshots?** Autosave runs every 30 seconds and after disconnects. SHA-256 deduplication prevents an idle document from filling the database with identical rows.
