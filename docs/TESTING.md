# Testing guide

The project uses three levels of verification:

| Layer | Tool | Command |
| :--- | :--- | :--- |
| Unit | Vitest | `npm test` |
| End-to-end | Playwright | `npm run test:e2e` |
| Realtime infrastructure | Custom Node scripts | `npm run test:scale`, `npm run test:load` |

Screenshots are generated with a separate Playwright script.

---

## Prerequisites

Before running any test that touches the app:

1. PostgreSQL is running and `DATABASE_URL` points at it.
2. Redis is running (`docker compose up -d redis`).
3. The schema is pushed and seeded (`npm run db:setup`).
4. The web app is running on `http://localhost:3001`.
5. The collaboration server is running on `ws://localhost:1234`.

For E2E, Playwright can start the dev server itself (`webServer` in `playwright.config.ts`), but the collaboration server must already be running. Start both with:

```bash
npm run dev
```

or run them in separate terminals:

```bash
npm run dev:collab
npm run dev:web
```

---

## Unit tests

```bash
npm test
```

Vitest runs in Node and covers pure logic:

| File | Coverage |
| :--- | :--- |
| `apps/shared/src/access.test.ts` | Page access resolution: owner, explicit permission, membership, archived pages, capability flags |
| `apps/shared/src/token.test.ts` | HMAC signing, verification, tampering, expiry and page scoping |
| `apps/shared/src/utils.test.ts` | Slugs, SHA-256 hashing, avatar colour selection |
| `apps/web/src/lib/yjs/diff.test.ts` | Word-level diff used by the version comparison modal |
| `apps/shared/src/documentContent.test.ts` | TXT paragraph parsing, BOM stripping, Markdown H1–H3/paragraphs/lists/quotes/code, inline bold/italic, unmatched markers, Y.XmlFragment construction and Yjs state round-trip |
| `apps/shared/src/documents.test.ts` | Ownership rules (`createdById` / workspace owner) and My Documents vs Shared With Me partitioning |
| `apps/web/src/lib/import-file.test.ts` | `.txt`/`.md` validation: extensions, MIME spoofing, empty/whitespace, 1 MiB limit, binary/NUL/control characters, invalid UTF-8, BOM, clean filename titles |
| `apps/collab-server/src/auth.test.ts` | Collaboration token authorization: missing/malformed/page-mismatched tokens, DB re-check, token role never overrides DB role, VIEW/COMMENT/EDIT roles |
| `apps/web/src/lib/popover-position.test.ts` | Viewport-aware profile menu placement: top-right header trigger opens below and stays inside; bottom sidebar trigger opens above; short viewports cap height for internal scrolling; narrow viewports shrink/clamp width; off-screen triggers stay non-negative |

The pre-existing test files above are unchanged; all new tests live in separate files.
Watch mode:

```bash
npm run test:watch
```

Expected result: **9 files, 49 tests passing**.

---

## End-to-end tests

```bash
npm run test:e2e
```

Playwright config:

- Base URL: `http://localhost:3001`
- Chromium desktop viewport
- `webServer` runs `npm run dev` unless one is already available
- Traces and screenshots are retained on failure

Specs:

- `e2e/collaboration.spec.ts` — original 3 scenarios (unchanged).
- `e2e/assignment-features.spec.ts` — 13 new assignment scenarios covering underline, import,
  dashboard partitioning, permissions, share dialog, unauthorized REST/token access and
  WebSocket authorization.
- `e2e/final-polish.spec.ts` — 8 new UI scenarios covering the manager-only archive action and
  confirmation, recursive descendant archiving, double-submit/error handling, navigation and
  sidebar/dashboard removal, non-manager denial, and profile menu viewport behavior.

Run one spec or test with `npx playwright test e2e/assignment-features.spec.ts`,
`npx playwright test e2e/final-polish.spec.ts` or
`npx playwright test -g "imports a .txt"`.

### New assignment scenarios (`e2e/assignment-features.spec.ts`)

1. **Underline formatting** — apply underline from the toolbar, type, verify `<u>` in the editor,
   refresh and verify the underlined text persists.
2. **TXT import** — upload a uniquely named `.txt`, verify the cleaned filename title, paragraphs,
   content after refresh, and navigation to the new page.
3. **Markdown import** — upload a uniquely named `.md` with H1/H2/H3, paragraph, bold/italic,
   bullet list, ordered list and blockquote; verify rendered HTML and refresh persistence.
4. **Rejected imports** — unsupported `.pdf` and empty `.txt` are rejected in the UI with an
   inline error and by the API with `400`; no page is created.
5. **My Documents vs Shared With Me** — sign in as Marcus; verify his created page is in My
   Documents, Alex's pages are in Shared With Me with owner name and effective role badges.
6. **Shared-only navigation** — register a fresh outsider user, create and share a fresh page as
   Alex, verify the outsider sees it in Shared With Me, can open it read-only, sees it in the
   sidebar, and can reach the workspace via the switcher.
7. **VIEW enforcement** — Marcus (VIEW) cannot type in the UI, gets `403` for rename, version
   save and comment creation, and WebSocket document updates are not applied/incremented.
8. **COMMENT enforcement** — Marcus (COMMENT) cannot type or rename/save versions, but can create
   and delete a comment; collab token reports `COMMENT`.
9. **EDIT enforcement** — Priya creates a page, edits content and renames it; edits and title
   persist after refresh.
10. **Read-only share dialog** — Marcus on the VIEW page sees a read-only notice, no invite input,
    no role selects and no Share button, while the access list remains visible.
11. **Manager share dialog** — Alex on Welcome to Notion sees the invite form and role selects.
12. **Unauthorized user** — freshly registered outsider gets `404` for page/permissions/token,
    `403` for page PATCH and workspace import, and is redirected away from the page route.
13. **WebSocket token rejection** — connecting without a token closes with code `4001`.

### UI polish scenarios (`e2e/final-polish.spec.ts`)

1. **Archive confirmation and cancel** — as Alex, open a fresh page's actions menu, verify the
   confirmation mentions recursive descendants and soft archive, cancel/Escape without any
   `DELETE` request, and confirm the page remains accessible.
2. **Archive page and descendants** — open a parent page with a child, confirm the action,
   observe the loading/disabled state and single `DELETE` request, land on workspace home, and
   verify the parent and child disappear from the sidebar/dashboard and return `404` from the
   API.
3. **Nested page navigation** — archive a child page and confirm navigation lands on its parent
   page with the parent still present.
4. **Non-manager denial** — an ordinary `EDIT` collaborator (Marcus) and an outsider see no page
   actions/archive control; direct `DELETE` calls return `403` (collaborator) or `404` (outsider)
   and the page remains accessible.
5. **Archive API error handling** — intercept `DELETE` with a `500` JSON error, verify the dialog
   shows the server error, stays open, re-enables the action for retry, and does not navigate or
   remove the page.
6. **Dashboard profile menu viewport checks** — at desktop, tablet and mobile widths verify the
   menu stays inside the viewport, opens below the header trigger, has internal scroll support,
   does not change document/body height or horizontal scroll, closes on Escape with focus
   returned to the trigger, and closes on outside click.
7. **Bottom sidebar profile menu** — in a short viewport verify the menu opens above the trigger,
   stays inside the viewport, caps height and scrolls internally without changing document
   dimensions.
8. **Mobile sidebar profile menu** — open the mobile sidebar, verify the menu stays inside the
   viewport with no horizontal overflow and closes with Escape.

Test data isolation: new tests use timestamped titles/filenames and freshly registered emails;
the shared-only scenario creates a fresh page instead of altering seeded permissions, and the
archive scenarios create their own pages. E2E runs assume a freshly seeded database
(`npm run db:setup`, or `npm run seed` to restore archived seed pages) and, like the original
suite, leave created demo/test rows in the local database. Existing tests were not edited.

Expected combined result: **24 tests passing** (3 existing + 13 assignment features + 8 final
polish).

### Original scenarios (`e2e/collaboration.spec.ts`)

### Scenario 1 - Authentication and seeded workspace

1. Open `/login`.
2. Sign in as **Alex Chen** using the demo button.
3. Assert the workspace card/link is visible.
4. Navigate to `/w/notion-hq`.
5. Assert the workspace heading and the seeded page.
6. Open `/w/notion-hq/p/page-welcome` and assert the editor contains "Welcome to Notion".

### Scenario 2 – Two users collaborate in real time

Two independent browser contexts sign in as Alex and Priya and open the same page.

1. Alex types a unique marker at the end of the document.
2. Priya's editor must contain the marker within 10 seconds (CRDT sync).
3. Alex moves the caret; Priya must see `.collaboration-cursor__label` containing "Alex" (awareness).
4. Alex selects text and posts a comment.
5. Priya opens the comments sidebar and must see the comment (relational event propagation).
6. Alex saves a named version.
7. Priya opens version history and must see the version name.
8. Alex opens "Compare with current" and the diff modal renders.

### Scenario 3 – View-only enforcement

1. Sign in as **Marcus Reed**.
2. Open `/w/notion-hq/p/page-roadmap`.
3. Assert the "View only" badge is visible.
4. Capture the editor text, type, wait, and assert the text is unchanged.

This verifies both the UI guard and the server-side permission check.

### Running a single test

```bash
npx playwright test -g "view-only"
```

### Debugging

```bash
npx playwright test --headed
npx playwright test --debug
npx playwright show-report
```

Traces are written under `test-results/`.

---

## Redis fan-out test

```bash
npm run test:scale
```

`scripts/redis-scale-test.mjs`:

1. Checks that Redis is reachable.
2. Connects to the primary collaboration instance on port `1234`.
3. Spawns a second instance from `apps/collab-server/dist/index.js` on port `1235` (so run `npm run build -w apps/collab-server` first if `dist/` is stale).
4. Opens one Yjs client against each instance on the same page id.
5. Applies an update on instance A and waits for it on instance B.
6. Applies an update on instance B and waits for it on instance A.
7. Prints the round-trip timings and exits non-zero on timeout.

Expected output is a short latency (tens of milliseconds locally), for example:

```text
A -> B: 33ms
B -> A: 31ms
Redis fan-out verified.
```

If the secondary instance cannot bind, check that port `1235` is free.

---

## Load test

```bash
npm run test:load
```

`scripts/load-test.mjs`:

- Creates eight Yjs clients against one page.
- Sends 24 updates.
- Measures how long the last update takes to reach every client.
- Prints connection and propagation statistics.

Use it as a quick smoke test after changing the collaboration server or Redis bridge.

---

## Screenshots

```bash
npm run screenshots
```

`scripts/capture-screenshots.mjs` uses Playwright to sign in and capture:

| File | View |
| :--- | :--- |
| `docs/screenshots/login.png` | Login with demo accounts |
| `docs/screenshots/workspaces.png` | Workspace dashboard |
| `docs/screenshots/workspace-home.png` | Workspace shell and page tree |
| `docs/screenshots/editor.png` | Collaborative editor |
| `docs/screenshots/comments.png` | Comment sidebar |
| `docs/screenshots/versions.png` | Version history |
| `docs/screenshots/version-diff.png` | Version diff modal |
| `docs/screenshots/editor-dark.png` | Dark mode editor |
| `docs/screenshots/workspaces-mobile.png` | Mobile dashboard |

Requirements: app on port `3001`, collaboration server on `1234`, seeded database. Override the base URL with `SCREENSHOT_BASE_URL`.

---

## Manual verification checklist

Useful before a release:

- [ ] Register a new account; a personal workspace and welcome page are created.
- [ ] Create a nested page and confirm it appears in the sidebar tree.
- [ ] Rename a page and confirm the title updates in the sidebar and breadcrumb.
- [ ] Open the same page in two browsers and type simultaneously.
- [ ] Confirm both cursors are visible with distinct colours and names.
- [ ] Disconnect the network in one browser, type, reconnect and confirm the edits merge.
- [ ] Create a comment, edit text above it and confirm the highlight follows the text.
- [ ] Reply to, resolve and delete a comment thread.
- [ ] Save a named version and compare it with the live document.
- [ ] Toggle underline from the toolbar, type, refresh and confirm the underline persists.
- [ ] Import a `.txt` and a `.md` file; confirm clean titles, Markdown structure, persistence and
      normal editing/sharing.
- [ ] Try importing `.pdf`, an empty `.txt`, an oversized file and a binary file; confirm each is
      rejected in the UI and via the API.
- [ ] Confirm My Documents and Shared With Me show the right pages, owners and effective roles.
- [ ] Sign in as a non-member with only a page share and confirm the workspace/page is reachable
      from the dashboard and switcher.
- [ ] Share a page with Marcus as `VIEW`; confirm the editor and Share dialog are read-only.
- [ ] Change Marcus to `COMMENT`; confirm he can comment but not edit.
- [ ] Change Marcus to `EDIT`; confirm typing works.
- [ ] Remove Marcus's permission; confirm a new connection is rejected.
- [ ] Confirm non-managers see no archive action and receive `403` from `DELETE /api/pages/:id`;
      as a manager use **Archive document**, cancel once, then confirm and verify the
      confirmation explains recursive descendants, double-submit is blocked, the UI navigates to
      the parent or workspace home, and parent/descendants disappear from sidebar/dashboard
      immediately.
- [ ] Open the profile menu from the dashboard header and sidebar at desktop, tablet, mobile and
      short viewport sizes: it stays inside the viewport, opens above/below as space allows,
      scrolls internally when capped, never changes document height or horizontal scroll, and
      closes on outside click/Escape with keyboard focus return.
- [ ] Stop Redis and confirm single-instance editing still works.
- [ ] Check `/health` and `/stats` on the collaboration server.
- [ ] Run the app in dark mode and on a mobile viewport.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
| :--- | :--- | :--- |
| Editor shows "Connecting" forever | Collaboration server not running | `npm run dev:collab` |
| `4001` WebSocket close | Token expired or access revoked | Reload the page to fetch a new token |
| `4004` WebSocket close | 20 editors already on the page | Close another session |
| Text does not sync | Redis down or instances misconfigured | Check `/health`; Redis is optional for one instance |
| E2E cannot log in | Dev compile raced the middleware | Re-run; the helper retries |
| Screenshots fail on login | Database not seeded | `npm run seed` |
| `test:scale` cannot start instance B | Port `1235` in use or `dist/` missing | Free the port; `npm run build -w apps/collab-server` |
