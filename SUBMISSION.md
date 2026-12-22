# Submission Guide — Ajaia LLC AI-Native Full Stack Assignment

## 1. Project summary

Notion is a Notion-style real-time collaborative workspace built on the existing stack:

- Next.js 14 (App Router, TypeScript), Tailwind CSS
- TipTap 2 + ProseMirror + Yjs + `y-websocket`
- PostgreSQL 16 + Prisma 5, Redis 7 pub/sub, NextAuth credentials auth
- npm workspaces monorepo (`apps/web`, `apps/collab-server`, `apps/shared`)
- Vitest + Playwright

### Assignment features completed

| Requirement                    | Implementation                                                                                                                                                                                                                                                                                                                                                 | Evidence                                                                                         |
| :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------- |
| Underline formatting           | `@tiptap/extension-underline` registered in `PageEditor`; toolbar toggle in `EditorToolbar`; Yjs sync/persistence                                                                                                                                                                                                                                              | Unit/type build + E2E "underline formatting..."                                                  |
| `.txt` / `.md` import          | Shared validation in `apps/web/src/lib/import-file.ts`; client `ImportFileButton` in sidebar/home; server `POST /api/workspaces/[id]/import`; shared parser/Yjs seeding in `apps/shared/src/documentContent.ts`; immediate `DocumentSnapshot`                                                                                                                  | Unit `import-file.test.ts`, `documentContent.test.ts`; E2E TXT/MD/rejection tests                |
| Import validation              | Extension `.txt`/`.md`, MIME allowlist/spoof rejection, 1 MiB max, empty/whitespace rejection, binary/NUL/control rejection, strict UTF-8, clean title from filename, BOM handling                                                                                                                                                                             | Unit `import-file.test.ts`; E2E UI + API rejection                                               |
| Markdown preservation          | H1-H3 headings (parser accepts `#`-`######` but clamps rendered levels to H1-H3), paragraphs, bullet/ordered lists, blockquotes, fenced code, inline bold/italic; unmatched markers stay literal                                                                                                                                                               | Unit `documentContent.test.ts`; E2E Markdown structure + refresh                                 |
| Normal page persistence/share  | Import creates normal `Page` + initial Yjs `DocumentSnapshot`; opens in standard editor; editable/saveable/reopened/shareable                                                                                                                                                                                                                                  | E2E TXT/MD edit + refresh + page routing                                                         |
| My Documents vs Shared With Me | Shared `documents.ts` ownership helpers; `/workspaces` reuses `computePageAccess`; owner/workspace/role details; shared-only workspace in switcher                                                                                                                                                                                                             | Unit `documents.test.ts`; E2E dashboard + shared-only navigation                                 |
| Permission-aware ShareDialog   | Read-only notice/static roles when `!canManage`; invite/role controls only for managers                                                                                                                                                                                                                                                                        | E2E read-only + manager share dialog                                                             |
| Backend permission hardening   | Delete requires `canManage` and recursively archives descendants; permission PATCH verifies target user; existing REST/WS enforcement verified                                                                                                                                                                                                                 | Unit `collab-server/auth.test.ts`; E2E VIEW/COMMENT/EDIT + unauthorized                          |
| Manager-only archive UI        | `PageEditor` page actions menu renders only when `access.canManage`; reused `Modal` confirmation explains descendant recursion and soft archive; loading/error/double-submit guard; navigates to parent or workspace home and calls `router.refresh()`; reuses existing `DELETE /api/pages/[id]`                                                               | New E2E `final-polish.spec.ts`                                                                   |
| Profile dropdown viewport fix  | Root cause: absolute always-above/left menu had no viewport measurement or scroll cap. Fixed with `UserMenu` portal on `document.body` + pure `computePopoverPosition` helper: above/below placement, viewport clamping, width/max-height cap with internal scroll, z-index, outside-click/Escape/focus restore, keyboard navigation, no document layout shift | Unit `popover-position.test.ts`; E2E `final-polish.spec.ts` desktop/tablet/mobile/short viewport |
| New tests only                 | Existing test files untouched; new test files only                                                                                                                                                                                                                                                                                                             | `git diff --name-only -- '*test*' 'e2e/*'` shows no modifications to existing tests              |
| Docs and submission package    | Updated README/API/TESTING/architecture; root ARCHITECTURE, AI-WORKFLOW, SUBMISSION; video URL placeholder in SUBMISSION.md; stale video-link file removed at owner's request                                                                                                                                                                                  | This repository                                                                                  |

## 2. Demo credentials (verified locally)

Seed data is created by `npm run db:setup` (`prisma/seed.js`). All demo accounts use the password
`password123` and were exercised by the Playwright suite:

| Name         | Email               | Password      | Access                                                                                              |
| :----------- | :------------------ | :------------ | :-------------------------------------------------------------------------------------------------- |
| Alex Chen    | `alex@notion.dev`   | `password123` | Owner of **Notion HQ** (workspace owner, can manage sharing)                                        |
| Priya Sharma | `priya@notion.dev`  | `password123` | Workspace member with `EDIT` (ADMIN role in workspace seed)                                         |
| Marcus Reed  | `marcus@notion.dev` | `password123` | Workspace member with explicit `COMMENT` on **Welcome to Notion** and `VIEW` on **Product roadmap** |

Demo buttons on `/login` sign in these accounts in one click. The seeded workspace is
**Notion HQ** (`/w/notion-hq`). If you deploy publicly, consider changing demo passwords or
removing demo seed users after recording the demo.

## 3. Local run commands

Prerequisites: Node.js 20+, npm 10+, PostgreSQL 16, Redis 7 (Docker recommended).

```bash
# 1. Install dependencies
npm ci

# 2. Configure environment
#    Copy .env.example to .env and adjust if needed.
#    Default expects PostgreSQL on localhost:5432 and Redis on localhost:6379.

# 3. Start Redis (and optionally the bundled PostgreSQL via --profile full)
docker compose up -d redis

# 4. Generate Prisma client, push schema and seed demo data
npm run db:setup

# 5. Run web (:3001) + collaboration server (:1234)
npm run dev
```

Open <http://localhost:3001>. Demo screenshots are in `docs/screenshots/`.

Useful commands:

```bash
npm test                 # Vitest unit tests
npm run lint             # Next.js ESLint
npm run build            # shared -> collab-server -> web production build
npm start                # run built web + collab servers
npm run test:e2e         # Playwright (needs app/collab available or started by config)
npm run test:scale       # Redis multi-instance fan-out test
npm run test:load        # Concurrent client load test
```

For E2E against already running servers:

```bash
PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test e2e/collaboration.spec.ts
PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test e2e/assignment-features.spec.ts
PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test e2e/final-polish.spec.ts
```

## 4. Actual verification results (2026-12-22)

All commands below were executed in this workspace:

| Check                         | Command                                                                           | Result                                                                                     |
| :---------------------------- | :-------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| Unit tests                    | `npm test`                                                                        | **9 files passed, 49 tests passed** (4 existing files / 20 tests + 5 new files / 29 tests) |
| Type check (web)              | `npx tsc -p apps/web/tsconfig.json --noEmit`                                      | Passed (no output, exit 0)                                                                 |
| Shared build                  | `npm run build:shared`                                                            | Passed                                                                                     |
| Collab build                  | `npm run build -w apps/collab-server`                                             | Passed                                                                                     |
| Lint                          | `npm run lint`                                                                    | **No ESLint warnings or errors**                                                           |
| Production build              | `npm run build`                                                                   | **Passed** (Next.js optimized build)                                                       |
| Existing E2E                  | `PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test e2e/collaboration.spec.ts`       | **3 passed**                                                                               |
| New E2E (assignment features) | `PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test e2e/assignment-features.spec.ts` | **13 passed**                                                                              |
| New E2E (UI polish)           | `PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test e2e/final-polish.spec.ts`        | **8 passed**                                                                               |
| Compose config                | `docker compose -f docker-compose.release.yml config --quiet`                     | Valid                                                                                      |

New unit test files:

- `apps/shared/src/documentContent.test.ts` (7 tests)
- `apps/shared/src/documents.test.ts` (3 tests)
- `apps/web/src/lib/import-file.test.ts` (9 tests)
- `apps/web/src/lib/popover-position.test.ts` (6 tests)
- `apps/collab-server/src/auth.test.ts` (4 tests)

New E2E specs: `e2e/assignment-features.spec.ts` (13 tests) and `e2e/final-polish.spec.ts`
(8 tests).

Existing tests modified: **none**.

## 5. Deployment

### Status: NOT deployed to a public URL

No deployment credentials, cloud platform tokens, or authenticated deployment CLIs were
available in this environment. No live URL is claimed; the demo video URL remains a placeholder
in this file. The production build and release compose configuration were validated locally.

### Required user actions before submission

1. Choose a hosting target that supports a long-lived WebSocket process for `apps/collab-server`
   (Vercel/serverless alone cannot host the collaboration server).
2. Provision PostgreSQL and Redis; set strong `NEXTAUTH_SECRET` and `COLLAB_SECRET` (the same
   `COLLAB_SECRET` on web and collab, e.g. `openssl rand -base64 32`).
3. Initialize schema/seed against the production database.
4. Build and deploy web + collab with public HTTPS/WSS URLs set **before building web**
   (`NEXT_PUBLIC_COLLAB_WS_URL` is inlined by Next.js at build time).
5. Add the resulting live URL below and verify login/import/collaboration.
6. Optional for real production data: change demo credentials/remove demo seed users.

### Option A — Single VPS with Docker Compose (recommended, uses provided Dockerfiles)

Assumptions: Linux VPS with Docker + Compose, repository cloned at `/opt/notion`, and DNS
records pointing `app.example.com` and `collab.example.com` at the VPS. Replace example domains
with real ones.

1. Create an untracked `.env` next to `docker-compose.release.yml` (Compose substitutes these
   values):

```dotenv
POSTGRES_USER=postgres
POSTGRES_PASSWORD=<strong-database-password>
POSTGRES_DB=notion
NEXTAUTH_URL=https://app.example.com
NEXTAUTH_SECRET=<openssl rand -base64 32>
COLLAB_SECRET=<openssl rand -base64 32>
NEXT_PUBLIC_APP_URL=https://app.example.com
NEXT_PUBLIC_COLLAB_WS_URL=wss://collab.example.com
WEB_IMAGE=notion-web:latest
COLLAB_IMAGE=notion-collab:latest
```

2. Build the production images with the public Next.js variables baked in:

```bash
docker build \
  --build-arg NEXT_PUBLIC_APP_URL=https://app.example.com \
  --build-arg NEXT_PUBLIC_COLLAB_WS_URL=wss://collab.example.com \
  -f apps/web/Dockerfile -t notion-web:latest .

docker build -f apps/collab-server/Dockerfile -t notion-collab:latest .
```

3. Start the stack (db, Redis, one-shot migrate/seed, collab, web):

```bash
docker compose -f docker-compose.release.yml up -d
```

The `migrate` service runs `npm ci`, `prisma generate`, `prisma db push` and `node
prisma/seed.js` once against the release database, then collab and web start. Watch progress
with:

```bash
docker compose -f docker-compose.release.yml logs -f migrate collab web
```

4. Put TLS in front of ports `3001` (web) and `1234` (collab), preserving WebSocket upgrade
   headers. Example Caddyfile:

```caddyfile
app.example.com {
    reverse_proxy 127.0.0.1:3001
}

collab.example.com {
    reverse_proxy 127.0.0.1:1234
}
```

Caddy provisions HTTPS/WSS automatically. Keep firewall ports 80/443 open; do not expose
PostgreSQL/Redis publicly. If not using a reverse proxy for a port, open `3001`/`1234`
deliberately.

5. Verify:

```bash
curl https://collab.example.com/health
curl https://collab.example.com/stats
```

Then open `https://app.example.com`, sign in with a demo account, import a `.txt`/`.md` file,
open the same page in two browsers, and verify real-time collaboration and permissions. Run E2E
against a staging URL only if you accept test data being written:

```bash
PLAYWRIGHT_SKIP_WEBSERVER=1 PLAYWRIGHT_TEST_BASE_URL=https://app.example.com \
  npx playwright test
```

### Option B — Managed services (Render / Railway / Fly.io + managed PostgreSQL + Redis)

1. Provision managed PostgreSQL 16 and Redis 7; copy `DATABASE_URL` (with `?schema=public`) and
   `REDIS_URL`.
2. Initialize schema/seed from your local checkout once, targeting production:

```bash
DATABASE_URL="postgresql://.../notion?schema=public" npm ci
DATABASE_URL="postgresql://.../notion?schema=public" npm run prisma:generate
DATABASE_URL="postgresql://.../notion?schema=public" npx prisma db push --schema=prisma/schema.prisma
DATABASE_URL="postgresql://.../notion?schema=public" node prisma/seed.js
```

3. **Collab service** (long-lived Web Service with WebSocket support, not serverless):
   - Build: `npm ci && npm run prisma:generate && npm run build:shared && npm run build -w apps/collab-server`
   - Start: `node apps/collab-server/dist/index.js`
   - Environment: `DATABASE_URL`, `REDIS_URL` (or `REDIS_HOST`/`REDIS_PORT`), `COLLAB_SECRET`,
     `PORT` (if platform injects it, the server reads `process.env.PORT || 1234`).
   - Health check path: `/health`; expose it publicly over TLS as `wss://<collab-host>`.

4. **Web service**:
   - Build: `npm ci && npm run prisma:generate && npm run build:shared && npm run build -w apps/web`
   - Start: `cd apps/web && npx next start -p ${PORT:-3001}` (or `npm run start -w apps/web`
     when the host routes to port `3001`).
   - Environment set **before build**: `DATABASE_URL`, `REDIS_URL` or `REDIS_HOST`/`REDIS_PORT`,
     `NEXTAUTH_URL=https://<web-host>`, `NEXTAUTH_SECRET`, `COLLAB_SECRET` (same as collab),
     `NEXT_PUBLIC_APP_URL=https://<web-host>`, `NEXT_PUBLIC_COLLAB_WS_URL=wss://<collab-host>`.
   - Vercel note: the Next.js web app can be hosted on Vercel, but `apps/collab-server` must be
     deployed separately on a WebSocket-capable host; set the two public env vars in Vercel
     before building.

5. Record the live web URL and collab `/health` URL in this file, then rerun the smoke checks
   above.

### Live URLs (fill after manual deployment)

- Web app: `TODO - add deployed HTTPS URL`
- Collaboration health: `TODO - add https://<collab-host>/health`
- Demo video: `TODO - add video URL`

## 6. Google Drive submission folder

The Drive upload must be done by the user; no Drive credentials/access were available here.

1. Create a folder named `Ajaia — AI-Native Full Stack — <Your Name>` in Google Drive.
2. Upload/link the following:
   - Source code: either a ZIP of the repository **excluding** `node_modules/`, `.next/`,
     `dist/`, `.env`, `test-results/`, `playwright-report/`, `build.log`, or a link to the public
     GitHub repository (`https://github.com/1129Aliasgar/notion`).
   - `README.md`, `ARCHITECTURE.md`, `AI-WORKFLOW.md`, `SUBMISSION.md`.
   - `docs/` folder including `API.md`, `TESTING.md`, `architecture.md`, and the `screenshots/`
     images.
   - Optionally the Playwright HTML report (`npx playwright show-report` / `playwright-report/`)
     and terminal logs for test/build results.
3. Ensure the demo video is uploaded to Drive or YouTube/Loom and its URL is recorded in
   `SUBMISSION.md`. Make the video and folder accessible to reviewers ("Anyone with the link can
   view" unless Ajaia specifies otherwise).
4. Copy the Drive folder link and include it in your submission email/form along with the live
   app URL and demo video URL.
5. Sanity check: open the Drive link in an incognito window to confirm all files and the video
   are viewable.

## 7. Demo video script (3–5 minutes)

Target length: ~4 minutes. Do not include secrets, environment files or production database
credentials on screen.

| Time      | Section                          | What to show / say                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| :-------- | :------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:20 | Intro                            | "This is Notion, a real-time collaborative workspace built with Next.js, TipTap, Yjs, y-websocket, PostgreSQL, Prisma and Redis. I'll demo the assignment features, permission enforcement, tests and architecture."                                                                                                                                                                                                                                                                             |
| 0:20–0:45 | Architecture                     | Briefly show `ARCHITECTURE.md` diagram: Next.js web/API, collab server, shared package, PostgreSQL snapshots, Redis fan-out; note single shared access-control and import validation.                                                                                                                                                                                                                                                                                                            |
| 0:45–1:05 | Login + dashboard                | Login as Alex (`alex@notion.dev` / `password123`). Show **My Documents** (owned/workspace-owned docs) vs **Shared With Me**, with owner and role badges.                                                                                                                                                                                                                                                                                                                                         |
| 1:05–1:50 | Import `.txt` and `.md`          | From the workspace sidebar or home, import a sample `.txt` and a sample `.md` containing H1–H3, paragraph, bold/italic, bullet/ordered lists, blockquote. Show clean filename titles, rendered structure, edit the imported page, apply **Underline** from the toolbar, refresh and confirm content/underline persist. Show normal page sidebar/breadcrumb.                                                                                                                                      |
| 1:50–2:15 | Import validation                | Attempt an unsupported `.pdf` and an empty `.txt`; show inline rejection message. Optionally note the API repeats validation and returns `400`/`413`.                                                                                                                                                                                                                                                                                                                                            |
| 2:15–2:55 | Sharing + permissions            | As Alex open Share dialog on Welcome to Notion (editable invite form). Show Marcus's dashboard: **My Documents** contains his Meeting notes; **Shared With Me** shows Welcome (COMMENT) and Roadmap (VIEW) with owner names. Open Welcome as Marcus: "Comment only" and read-only Share dialog (no invite controls). Open Roadmap as Marcus: "View only"; typing does not change content. Optionally log in as Priya in incognito and type to show live cursors/real-time merge and persistence. |
| 2:55-3:35 | Backend/security                 | Briefly show terminal/API checks: unauthorized outsider receives `404`/`403` for page, permissions, collab token and import; tokenless WebSocket closes with `4001`; VIEW socket updates ignored. Show the manager-only **Archive document** menu and explanation that confirmation soft-archives descendants; mention non-managers get no UI action and `403` from the API.                                                                                                                     |
| 3:35-4:10 | Verification + deployment status | Show `npm test` (9 files / 49 tests), `npm run build` success and Playwright summary (3 existing + 13 assignment + 8 polish tests). State deployment status truthfully: "The app builds and runs; live deployment requires platform credentials and is documented in SUBMISSION.md" - or show the live URL if you deploy before recording.                                                                                                                                                       |
| 4:10–4:25 | Wrap                             | Summarize features, docs (`README`, `ARCHITECTURE`, `AI-WORKFLOW`, `SUBMISSION`) and thank the reviewer.                                                                                                                                                                                                                                                                                                                                                                                         |

Optional screenshot/sample files to use while recording:

- A `.txt` file with a couple of unique lines.
- A `.md` file with:
  `# Imported Title`, `## Section`, `### Subsection`, a paragraph with `**bold**` and
  `*italic*`, a bullet list, an ordered list, and a `> quote`.

## 8. Remaining limitations and notes

- **No live deployment/video/Drive upload** was possible with the credentials available; these
  remain explicit manual actions.
- **Import scope:** up to 1 MiB; only `.txt`/`.md`; Markdown subset renders headings H1-H3 (the
  parser accepts `#`-`######` but clamps rendered levels to H1-H3), paragraphs, bullet/ordered
  lists, blockquotes, fenced code blocks and inline bold/italic (no tables, images, links or
  nested lists). Unmatched inline markers are kept literally.
- **Archive UI/API:** the page actions menu shows **Archive document** only to users with
  `canManage`; its confirmation explains recursive descendant archiving and soft-archive
  semantics. `DELETE /api/pages/:id` soft-archives the page and descendants (`archived: true`)
  rather than hard-deleting rows; the UI navigates to the parent page or workspace home and
  refreshes the sidebar/dashboard so archived pages disappear immediately. Non-managers see no
  action and receive `403` from the API.
- **Permission changes:** WebSocket authorization re-checks the database on each connection;
  already-connected sockets are not forcibly disconnected mid-session when a permission is
  revoked (new connections/tokens are denied). Non-EDIT document updates are ignored server-side.
- **Editor cap:** 20 concurrent editors per page (`4004` when exceeded).
- **Tests:** E2E tests require a seeded database and running web/collab servers; like the
  original suite, they create timestamped pages and fresh test users in the local database. New
  tests use unique titles/emails and do not modify existing tests.
- **Public demo data:** `prisma/seed.js` creates known demo accounts with `password123`; suitable
  for review/demo, change before using with sensitive production data.
- **Deployment secrets:** set unique strong `NEXTAUTH_SECRET` and shared `COLLAB_SECRET`; never
  reuse the development defaults in `.env.example`.

## 9. Final Ajaia checklist

- [x] Existing stack, branding, architecture and features preserved.
- [x] Underline formatting implemented, synced through Yjs and persisted.
- [x] `.txt`/`.md` import with shared client/server validation (extension, MIME, empty, binary/
      control chars, invalid UTF-8, 1 MiB limit, clean title).
- [x] Markdown H1–H3, paragraphs, bullet/ordered lists, blockquotes and inline bold/italic
      preserved.
- [x] Imported documents use normal Page/Yjs persistence and support edit/save/reopen/share.
- [x] My Documents vs Shared With Me implemented from existing ownership/access models.
- [x] Share dialog read-only when user cannot manage sharing.
- [x] VIEW/COMMENT/EDIT enforced in UI, REST and WebSocket; unauthorized REST/WS rejected.
- [x] Manager-only recursive archive UI with confirmation, loading/error/double-submit guard,
      parent/workspace-home navigation and immediate sidebar/dashboard update; API enforces
      `canManage` and soft-archives descendants.
- [x] Profile dropdown stays inside the viewport with top/bottom placement, internal scrolling,
      outside-click/Escape/focus/keyboard handling and no document layout or horizontal scroll.
- [x] New unit and E2E tests added in new files; existing tests untouched.
- [x] `npm test` passes: 9 files, 49 tests.
- [x] Playwright passes: original 3 + assignment 13 + polish 8 = 24 tests.
- [x] `npm run build` production build passes; `npm run lint` clean.
- [x] README, API, TESTING and architecture docs updated; root `ARCHITECTURE.md`,
      `AI-WORKFLOW.md`, `SUBMISSION.md` added; stale video-link placeholder removed.
- [x] No secrets committed; truthful deployment status documented.
- [ ] User: deploy live app/collab (instructions above) and record live URL.
- [ ] User: record 3-5 minute video and record its URL in `SUBMISSION.md`.
- [ ] User: upload final files/video link to Google Drive folder and submit link.
- [ ] User: commit/push working tree if remote repository submission is expected.
