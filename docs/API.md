# API reference

All routes are Next.js App Router route handlers under `apps/web/src/app/api`. Requests and responses are JSON unless noted. Authentication uses the NextAuth session cookie; unauthenticated requests receive `401`.

Errors use a consistent shape:

```json
{ "error": "Human readable message" }
```

---

## Authentication

### NextAuth

| Method | Route | Purpose |
| :--- | :--- | :--- |
| `GET/POST` | `/api/auth/[...nextauth]` | Credentials sign-in, session and sign-out |

The credentials provider accepts `email` and `password`, verifies the bcrypt hash and issues a JWT session containing the user id, name, email and avatar colour.

### Register

`POST /api/register`

```json
{
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "password": "at-least-8-characters"
}
```

Creates the user, a personal workspace and a welcome page.

```json
{
  "user": { "id": "...", "email": "ada@example.com", "name": "Ada Lovelace" },
  "workspace": { "slug": "ada" }
}
```

| Status | Meaning |
| :--- | :--- |
| `201` | Created |
| `400` | Validation failed |
| `409` | Email already exists |

---

## Workspaces

### List workspaces

`GET /api/workspaces`

Returns workspaces the current user owns or belongs to, newest activity first.

```json
[
  {
    "id": "ws_...",
    "name": "Notion HQ",
    "slug": "notion-hq",
    "icon": "🏢",
    "role": "OWNER",
    "pageCount": 8,
    "memberCount": 3,
    "updatedAt": "2026-11-07T10:00:00.000Z"
  }
]
```

### Create workspace

`POST /api/workspaces`

```json
{ "name": "Product", "icon": "🚀" }
```

Creates the workspace, an `OWNER` membership and a "Getting started" page.

```json
{
  "id": "ws_...",
  "name": "Product",
  "slug": "product",
  "icon": "🚀",
  "firstPageId": "page_..."
}
```

### Update workspace

`PATCH /api/workspaces/:id`

Requires `OWNER` or `ADMIN`.

```json
{ "name": "Product Studio", "icon": "🛠️" }
```

Returns the updated workspace row.

### Delete workspace

`DELETE /api/workspaces/:id`

Requires the workspace owner. Cascades to members, pages, snapshots, versions and comments.

```json
{ "ok": true }
```

### Create page

`POST /api/workspaces/:id/pages`

Requires any workspace role.

```json
{
  "title": "Design notes",
  "parentId": null,
  "icon": "📐"
}
```

`parentId` must belong to the same workspace. The new page receives starter content and the next sibling position.

```json
{
  "id": "page_...",
  "workspaceId": "ws_...",
  "parentId": null,
  "title": "Design notes",
  "icon": "📐",
  "position": 3,
  "archived": false,
  "initialContent": "..."
}
```

### Import a document

`POST /api/workspaces/:id/import`

Requires an authenticated workspace member, owner or admin (any workspace role). The request body
is `multipart/form-data` with a single `file` field.

Allowed files:

- Extension: `.txt` or `.md` (case-insensitive)
- MIME type: `text/plain` for `.txt`; `text/plain`, `text/markdown`, `text/x-markdown`,
  `application/octet-stream` or an empty browser-reported MIME type for `.md`. A spoofed MIME
  type is rejected even with a supported extension.
- Maximum size: **1 MiB** (`1,048,576` bytes)
- Strict UTF-8 with optional BOM stripping, non-empty after trimming, no NUL or control
  characters (tab, LF and CR are allowed), and no binary content.

The server parses `.txt` as paragraphs and `.md` with the shared Markdown parser (H1–H3 headings,
paragraphs, bullet/ordered lists, blockquotes, fenced code blocks, inline bold/italic), creates a
normal `Page` whose title is derived from the filename (underscores become spaces, extension
removed, truncated to 120 characters), and immediately stores the initial encoded Yjs
`DocumentSnapshot`. The returned page can be edited, saved, reopened and shared like any other
page.

Success `201` returns the created page row (same shape as create page).

| Status | Meaning |
| :--- | :--- |
| `400` | Missing file, unsupported extension/MIME type, empty/whitespace-only file, binary/control characters, invalid UTF-8, or malformed multipart form |
| `401` | Not authenticated |
| `403` | Not a member/owner/admin of the workspace |
| `413` | File exceeds 1 MiB |
| `500` | Unexpected persistence failure |

```json
{ "error": "Unsupported file type. Please upload a .txt or .md file." }
```

The browser performs the same validation locally before uploading so obvious invalid files never
reach the server; the server repeats all checks for direct API callers.

---

## Pages

### Get page

`GET /api/pages/:id`

Requires any page role.

```json
{
  "page": {
    "id": "page_...",
    "workspaceId": "ws_...",
    "parentId": "page_...",
    "title": "Welcome to Notion",
    "icon": "👋",
    "position": 0,
    "archived": false,
    "createdAt": "...",
    "updatedAt": "...",
    "workspace": { "id": "ws_...", "name": "Notion HQ", "slug": "notion-hq", "icon": "🏢" },
    "createdBy": { "id": "user_...", "name": "Alex Chen", "avatarColor": "#6366f1" }
  },
  "access": {
    "role": "EDIT",
    "canView": true,
    "canComment": true,
    "canEdit": true,
    "canManage": true,
    "workspaceId": "ws_...",
    "workspaceSlug": "notion-hq",
    "workspaceName": "Notion HQ",
    "workspaceOwnerId": "user_...",
    "pageCreatedById": "user_..."
  },
  "ancestors": [{ "id": "page_...", "title": "Home", "icon": "🏠" }]
}
```

### Update page

`PATCH /api/pages/:id`

Requires `canEdit`.

```json
{
  "title": "Roadmap",
  "icon": "🗺️",
  "parentId": null,
  "position": 2
}
```

A page cannot be its own parent, and a new parent must be in the same workspace.

### Archive page

`DELETE /api/pages/:id`

Requires `canManage` (workspace owner, workspace admin or page creator). Performs a soft delete
(`archived: true`) on the page and recursively archives all of its descendant pages in a single
transaction, so nested pages cannot remain accessible after their parent is removed.

| Status | Meaning |
| :--- | :--- |
| `401` | Not authenticated |
| `403` | Authenticated but not a manager of the page |
| `404` | Page does not exist or is already archived |

```json
{ "ok": true }
```

The editor exposes this action only to users with `canManage`: the page actions menu shows
**Archive document**, which opens a confirmation dialog explaining that descendant pages are
archived recursively and that this is a soft archive. The dialog shows a loading state, surfaces
API errors, prevents double submission, and on success navigates to the parent page (or the
workspace home for a top-level page) and refreshes the page tree and dashboard so the archived
pages disappear immediately. Non-managers never see the action, and the API still rejects direct
requests with `403`.

---

## Permissions

### Read sharing state

`GET /api/pages/:id/permissions`

Requires any page role.

```json
{
  "access": { "role": "EDIT", "canManage": true, "...": "..." },
  "canManage": true,
  "workspaceOwnerId": "user_...",
  "members": [
    {
      "userId": "user_...",
      "role": "OWNER",
      "user": { "id": "user_...", "name": "Alex Chen", "email": "alex@notion.dev", "avatarColor": "#6366f1" }
    }
  ],
  "permissions": [
    {
      "userId": "user_...",
      "role": "VIEW",
      "user": { "id": "user_...", "name": "Marcus Reed", "email": "marcus@notion.dev", "avatarColor": "#f59e0b" }
    }
  ]
}
```

### Share with an existing user

`POST /api/pages/:id/permissions`

Requires `canManage`.

```json
{ "email": "marcus@notion.dev", "role": "VIEW" }
```

`role` must be `VIEW`, `COMMENT` or `EDIT`. The user must already have an account.

```json
{
  "pageId": "page_...",
  "userId": "user_...",
  "role": "VIEW",
  "user": { "id": "user_...", "name": "Marcus Reed", "email": "marcus@notion.dev", "avatarColor": "#f59e0b" }
}
```

### Change a role

`PATCH /api/pages/:id/permissions`

Requires `canManage`. Upserts the permission. The target user must exist (`404` if not found),
and the workspace owner's access cannot be changed (`400`).

```json
{ "userId": "user_...", "role": "COMMENT" }
```

### Remove a permission

`DELETE /api/pages/:id/permissions?userId=user_...`

Requires `canManage`.

```json
{ "ok": true }
```

---

## Comments

### List threads

`GET /api/pages/:id/comments`

Requires `canView`.

```json
[
  {
    "id": "thread_...",
    "pageId": "page_...",
    "anchor": "{\"range\":{...},\"quote\":\"...\"}",
    "quote": "the quoted text",
    "resolved": false,
    "createdById": "user_...",
    "createdAt": "...",
    "comments": [
      {
        "id": "comment_...",
        "threadId": "thread_...",
        "userId": "user_...",
        "content": "Can we tighten this?",
        "createdAt": "...",
        "user": { "id": "user_...", "name": "Priya Sharma", "email": "priya@notion.dev", "avatarColor": "#8b5cf6" }
      }
    ]
  }
]
```

### Create thread

`POST /api/pages/:id/comments`

Requires `canComment`.

```json
{
  "anchor": { "range": { "type": "...", "index": 12 }, "quote": "selected text" },
  "quote": "selected text",
  "content": "Can we tighten this?"
}
```

`anchor` may be a JSON value or a JSON string. The server stores it as a string and returns the thread with its first comment.

### Reply

`POST /api/pages/:id/comments/:threadId`

Requires `canComment`.

```json
{ "content": "Good catch — updated." }
```

Returns the created comment.

### Resolve / reopen

`PATCH /api/pages/:id/comments/:threadId`

Requires `canComment`.

```json
{ "resolved": true }
```

### Delete thread

`DELETE /api/pages/:id/comments/:threadId`

Requires `canManage` or thread authorship. Cascades to replies.

```json
{ "ok": true }
```

---

## Versions

### List named versions

`GET /api/pages/:id/versions`

Requires `canView`.

```json
[
  {
    "id": "version_...",
    "pageId": "page_...",
    "name": "Draft 1",
    "hash": "9f86d081884c7d65...",
    "createdAt": "...",
    "createdBy": { "id": "user_...", "name": "Alex Chen", "avatarColor": "#6366f1" }
  }
]
```

### Save a named version

`POST /api/pages/:id/versions`

Requires `canEdit`. The client sends the current encoded document state as base64.

```json
{
  "name": "Draft 1",
  "state": "<base64 Yjs update>"
}
```

Limits: name is truncated to 120 characters; state must be non-empty and at most 8 MiB.

Returns the version summary (`201`).

### Read a version's state

`GET /api/pages/:id/versions/:versionId`

Requires `canView`. Adds the base64 document state used by the diff viewer.

```json
{
  "id": "version_...",
  "pageId": "page_...",
  "name": "Draft 1",
  "hash": "...",
  "createdAt": "...",
  "createdBy": { "id": "user_...", "name": "Alex Chen", "avatarColor": "#6366f1" },
  "state": "<base64 Yjs update>"
}
```

---

## Search

`GET /api/search?q=road`

Case-insensitive title search across workspaces the user can access. Returns up to 12 pages.

```json
[
  {
    "id": "page_...",
    "title": "Roadmap",
    "icon": "🗺️",
    "updatedAt": "...",
    "workspaceSlug": "notion-hq",
    "workspaceName": "Notion HQ",
    "workspaceIcon": "🏢",
    "href": "/w/notion-hq/p/page_..."
  }
]
```

---

## Collaboration token

`GET /api/collab-token?pageId=:pageId`

Requires any page role. Returns a signed token used by `y-websocket`.

```json
{
  "token": "<base64url payload>.<hmac>",
  "role": "EDIT",
  "wsUrl": "ws://localhost:1234",
  "expiresIn": 43200
}
```

The token payload is:

```json
{
  "userId": "user_...",
  "pageId": "page_...",
  "role": "EDIT",
  "iat": 1762500000,
  "exp": 1762543200
}
```

Tokens are HMAC-SHA256 signed with `COLLAB_SECRET` (falling back to `NEXTAUTH_SECRET`) and expire after 12 hours. The collaboration server verifies the signature, checks the page id and re-runs the database access check before accepting the socket.

---

## Collaboration server endpoints

These are served by `apps/collab-server`, not Next.js.

### Health

`GET http://localhost:1234/health`

```json
{
  "ok": true,
  "service": "notion-collab-server",
  "instanceId": "collab-1234-abcde",
  "redis": true,
  "uptimeSeconds": 42
}
```

### Stats

`GET http://localhost:1234/stats`

```json
{
  "instanceId": "collab-1234-abcde",
  "rooms": 1,
  "connections": 2,
  "updates": 17,
  "documents": [
    {
      "pageId": "page-welcome",
      "connections": 2,
      "awarenessStates": 2,
      "updates": 17,
      "ageSeconds": 61
    }
  ]
}
```

### WebSocket

```text
ws://localhost:1234/<pageId>?token=<collab-token>
```

The server speaks the standard `y-websocket` protocol (`y-protocols/sync` and `y-protocols/awareness`).

| Close code | Meaning |
| :--- | :--- |
| `4000` | Missing page id |
| `4001` | Invalid or expired token, or access revoked |
| `4004` | Page is at the 20-editor limit |
| `1011` | Document could not be loaded |

`VIEW` and `COMMENT` sockets receive document state and may send awareness updates, but their document updates are ignored.
