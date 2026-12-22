# AI-Assisted Development Workflow

This document records how AI was used on this assignment and how the output was verified. The
repository remains the source of truth; every claim below was checked locally.

## 1. Tooling and responsibilities

- **AI coding agent:** OpenCode (DeepSeek V4.1 Flash) running as an autonomous coding agent in
  the repository. It audited the codebase, implemented the missing features, wrote new tests,
  ran verification commands, fixed failures, updated documentation and prepared the submission
  checklist.

## 2. Workflow phases

### Phase 1 — Repository audit and gap analysis
- Read the monorepo structure, scripts, Prisma schema/seed, access control, REST routes,
  collaboration server, editor components and existing tests.
- Verified the existing stack and features: Next.js 14, TypeScript, TipTap 2, Yjs,
  y-websocket, PostgreSQL, Prisma, Redis, NextAuth, Tailwind, Vitest, Playwright, npm
  workspaces.
- Confirmed existing tests passed before changes (`vitest`: 4 files / 20 tests).
- Identified assignment gaps: missing underline formatting; no `.txt`/`.md` import; no My
  Documents / Shared With Me separation; sharing dialog editable for non-managers; over-broad
  delete permission.

### Phase 2 — Requirements and design decisions
- Kept existing stack, branding, structure and features; did not rewrite the app.
- **Existing tests untouched:** `apps/shared/src/access.test.ts`, `token.test.ts`,
  `utils.test.ts`, `apps/web/src/lib/yjs/diff.test.ts` and `e2e/collaboration.spec.ts` were not
  modified. All new tests were added in separate files.
- **Shared parsing:** put TXT/Markdown parsing and Yjs seeding in `apps/shared` so the import
  route and collab server seed path use one implementation.
- **Import persistence:** import creates a normal `Page` plus an immediate `DocumentSnapshot`
  from the encoded Yjs state, ensuring imported content is durable even before the page is
  opened.
- **Ownership:** encode the existing ownership model in shared helpers (`createdById` or
  workspace owner = owned; otherwise shared) and reuse `computePageAccess` for effective roles.
- **Least privilege:** keep sharing UI read-only for non-managers; restrict deletion to
  `canManage`; archive descendants recursively.

### Phase 3 — Implementation
- Added `@tiptap/extension-underline` and registered it in `PageEditor`, with a toolbar button.
- Added `apps/shared/src/documentContent.ts` and `apps/shared/src/documents.ts`, exported from
  the shared package; refactored collab persistence seeding to use the shared parser.
- Added `apps/web/src/lib/import-file.ts`, `ImportFileButton.tsx` and
  `POST /api/workspaces/[id]/import`.
- Reworked `/workspaces` into workspace cards plus My Documents / Shared With Me sections.
- Updated workspace layout switcher to include shared-only workspaces and workspace home/sidebar
  import actions.
- Updated `ShareDialog` read-only behavior, page delete permission/recursive archive, and
  permission target-user validation.
- Added release compose migrate service and documentation.

### Phase 4 — Verification loop
Repeated audit → fix → rerun until clean:

```bash
npm test
npm run build:shared
npm run build -w apps/collab-server
npx tsc -p apps/web/tsconfig.json --noEmit
npm run lint
npm run build
# with app + collab dev servers running:
PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test e2e/assignment-features.spec.ts
PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test e2e/collaboration.spec.ts
PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test e2e/final-polish.spec.ts
```

Defects caught and fixed during verification:
- Yjs `XmlText.insert` inherited the previous run's bold/italic marks when attributes were
  omitted; fixed by always passing an attributes object.
- Heading levels were stored as strings in `Y.XmlElement`, which y-prosemirror passed into the
  TipTap schema and rendered all headings as `h1`; fixed by storing numeric levels (with a narrow
  type cast at the Yjs boundary) and covered by unit + E2E tests.
- The My Documents E2E regex used an ASCII hyphen while the seed title uses an em dash; fixed the
  new test (existing seed/test data untouched).
- Adjusted the new shared-only test to create and share a fresh page instead of mutating seeded
  page permissions, improving test isolation.

### Phase 5 - Documentation and submission package
- Updated `README.md`, `docs/API.md`, `docs/TESTING.md`, `docs/architecture.md`.
- Created root `ARCHITECTURE.md`, `AI-WORKFLOW.md` and `SUBMISSION.md`.
- Kept deployment status truthful: no live URL was fabricated; exact manual deployment steps and
  remaining human actions are listed in `SUBMISSION.md`. The demo video URL placeholder lives in
  `SUBMISSION.md`.

### Phase 6 - Manager archive UI, profile menu fix and doc reconciliation
- **Root-cause fix for the profile dropdown:** `UserMenu` was an absolutely positioned
  always-above, always-left `w-64` menu with no viewport measurement or height cap, so it could
  render outside the viewport (especially in the top-right dashboard header) or overflow
  horizontally. Extracted the pure `computePopoverPosition` helper
  (`apps/web/src/lib/popover-position.ts`), portaled the menu to `document.body` with fixed
  positioning, added above/below placement from available space, viewport clamping, width/max
  height caps with internal scrolling, repositioning on resize/scroll, outside-click and Escape
  close with focus restoration, and Arrow/Home/End navigation.
- **Manager-only archive frontend:** added a page actions menu in `PageEditor` visible only when
  `access.canManage`, a confirmation dialog (reusing `Modal`) explaining recursive descendant
  archiving and soft-archive semantics, loading/error/double-submit states, reuse of the existing
  `DELETE /api/pages/[id]` endpoint, and navigation to the immediate parent page or workspace
  home plus `router.refresh()` so the sidebar/dashboard drop archived pages immediately. Passed
  `parentId` from the page server component.
- **New tests only:** added `apps/web/src/lib/popover-position.test.ts` (6 unit tests) and
  `e2e/final-polish.spec.ts` (8 Playwright tests) without editing existing test files.
- **Documentation reconciliation:** updated README/API/TESTING/architecture/SUBMISSION/AI-WORKFLOW
  to describe the manager-only soft archive UI, recursive descendants, profile dropdown fix and
  accurate Markdown scope (headings render as H1-H3; parser clamps `#`-`######`). Removed the
  stale video-link placeholder file at the owner's request; no video URL was fabricated.
- **Final verification:** `npm test` **9 files / 49 tests passed**; `npx tsc -p
  apps/web/tsconfig.json --noEmit`, `npm run lint` and `npm run build` passed; Playwright passed
  **3 + 13 + 8 = 24 tests** across `collaboration.spec.ts`, `assignment-features.spec.ts` and
  `final-polish.spec.ts`.

## 3. Guardrails used

- Do not modify or weaken existing tests.
- Do not fabricate test results, deployment URLs, credentials or video links.
- Do not commit `.env`, secrets or generated artifacts.
- Prefer shared helpers over duplicated business logic.
- Verify behavior with real runs (unit, build, lint, typecheck, browser E2E), not inspection
  alone.
