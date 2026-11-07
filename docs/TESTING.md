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

Watch mode:

```bash
npm run test:watch
```

Expected result: **4 files, 20 tests passing**.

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

Spec: `e2e/collaboration.spec.ts`.

### Scenario 1 – Authentication and seeded workspace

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
- [ ] Share a page with Marcus as `VIEW`; confirm the editor is read-only.
- [ ] Change Marcus to `COMMENT`; confirm he can comment but not edit.
- [ ] Change Marcus to `EDIT`; confirm typing works.
- [ ] Remove Marcus's permission; confirm a new connection is rejected.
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
