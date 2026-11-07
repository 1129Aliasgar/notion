/* eslint-disable no-console */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Y = require('yjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const PASSWORD = 'password123';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 10);

const USERS = [
  {
    id: 'user-alex',
    email: 'alex@notion.dev',
    name: 'Alex Chen',
    avatarColor: '#6366f1',
  },
  {
    id: 'user-priya',
    email: 'priya@notion.dev',
    name: 'Priya Sharma',
    avatarColor: '#0ea5e9',
  },
  {
    id: 'user-marcus',
    email: 'marcus@notion.dev',
    name: 'Marcus Reed',
    avatarColor: '#10b981',
  },
];

const WELCOME_CONTENT = `# Welcome to Notion

Notion is a real-time collaborative workspace. Every keystroke is merged with Yjs CRDTs and streamed over y-websocket, so two people can type in the same paragraph without ever creating a conflict.

## Try it in two windows

- Log in as Alex in one browser and Priya in another
- Open this page in both windows and type at the same time
- Watch the coloured cursors, presence avatars and typing indicator
- Select a sentence, press Comment, and reply from the other window
- Open History to save a named version and compare it with the live page

## How it works

Yjs keeps a conflict-free replica of the document in each browser. The collaboration server persists compact binary updates to PostgreSQL, while Redis fans out updates between server instances.

> Permissions are enforced twice: when the browser requests a short-lived collab token and again when the WebSocket connects. View-only users receive document updates but cannot send mutations.

## What is included

- Nested pages with a Notion-style sidebar
- Rich text, headings, lists, quotes and code blocks
- Live cursors, avatars and typing indicators
- Anchored comment threads with resolve and reopen
- Named versions with a visual word-level diff
- View, comment and edit permissions per page
- Offline-first editing through IndexedDB`;

const ROADMAP_CONTENT = `# Product roadmap

## Now

- Polish the collaborative editor and comment anchors
- Ship the Redis multi-instance fan-out
- Add keyboard shortcuts for block types

## Next

- Database-backed page templates
- Inline mentions and notifications
- Public read-only share links

## Later

- Mobile applications
- AI writing assistant
- Offline conflict inspector

> Priorities are reviewed every second Tuesday. Add a comment if something is missing.`;

const PLANNING_CONTENT = `# Q4 planning

## Goals

- Reach 10,000 weekly active workspaces
- Keep p95 document sync latency below 120 ms
- Ship granular page permissions to every plan

## Risks

- Cross-region Redis latency
- Snapshot storage growth
- Browser memory pressure on very large pages

## Owners

- Alex: collaboration core
- Priya: editor experience
- Marcus: permissions and security review`;

const DESIGN_CONTENT = `# Design system

## Principles

- Quiet interface, strong typography
- Content first, chrome second
- Every interaction should feel instant

## Tokens

- Neutral canvas with a warm paper tint
- Accent reserved for primary actions and presence
- 4 px spacing scale with generous line height

## Components

- Sidebar page tree
- Presence avatar stack
- Comment thread card
- Version diff viewer`;

const HANDBOOK_CONTENT = `# Team handbook

## Communication

We default to written, asynchronous updates. Decisions live in pages, not in chat threads.

## Working hours

Everyone keeps a four-hour overlap with the team. The rest of the day is protected focus time.

## Reviews

Every change to the collaboration protocol needs a second pair of eyes. Small documentation fixes can merge directly.

## On-call

The on-call rotation is weekly. Check the runbook before paging anyone.`;

const MEETING_CONTENT = `# Meeting notes — 7 November

## Attendees

- Alex Chen
- Priya Sharma
- Marcus Reed

## Decisions

- Use y-websocket instead of a higher-level framework so the protocol stays transparent
- Keep Redis optional for local development
- Deduplicate autosave snapshots with SHA-256

## Action items

- Alex: finish the permission re-check on WebSocket connect
- Priya: polish the version diff viewer
- Marcus: write the security review checklist`;

function appendBlock(fragment, tag, text, attrs = {}) {
  const element = new Y.XmlElement(tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  const xmlText = new Y.XmlText();
  if (text.length > 0) xmlText.insert(0, text);
  element.insert(0, [xmlText]);
  fragment.insert(fragment.length, [element]);
}

function buildYDocState(content) {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('default');
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let bullets = [];

  const flush = () => {
    if (bullets.length === 0) return;
    const list = new Y.XmlElement('bulletList');
    bullets.forEach((item, index) => {
      const listItem = new Y.XmlElement('listItem');
      const paragraph = new Y.XmlElement('paragraph');
      const text = new Y.XmlText();
      if (item.length > 0) text.insert(0, item);
      paragraph.insert(0, [text]);
      listItem.insert(0, [paragraph]);
      list.insert(index, [listItem]);
    });
    fragment.insert(fragment.length, [list]);
    bullets = [];
  };

  doc.transact(() => {
    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (line.startsWith('- ')) {
        bullets.push(line.slice(2).trim());
        continue;
      }
      flush();
      if (line.trim() === '') continue;

      if (line.startsWith('### ')) appendBlock(fragment, 'heading', line.slice(4), { level: '3' });
      else if (line.startsWith('## ')) appendBlock(fragment, 'heading', line.slice(3), { level: '2' });
      else if (line.startsWith('# ')) appendBlock(fragment, 'heading', line.slice(2), { level: '1' });
      else if (line.startsWith('> ')) appendBlock(fragment, 'blockquote', line.slice(2));
      else appendBlock(fragment, 'paragraph', line);
    }
    flush();
  });

  const state = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return state;
}

function hashState(state) {
  return crypto.createHash('sha256').update(Buffer.from(state)).digest('hex');
}

async function seed() {
  console.log('Seeding Notion workspace…');

  for (const user of USERS) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: { name: user.name, avatarColor: user.avatarColor, passwordHash: PASSWORD_HASH },
      create: { ...user, passwordHash: PASSWORD_HASH },
    });
  }

  const workspace = await prisma.workspace.upsert({
    where: { slug: 'notion-hq' },
    update: { name: 'Notion HQ', icon: '🪐' },
    create: {
      id: 'workspace-notion-hq',
      name: 'Notion HQ',
      slug: 'notion-hq',
      icon: '🪐',
      ownerId: 'user-alex',
    },
  });

  for (const member of [
    { userId: 'user-alex', role: 'OWNER' },
    { userId: 'user-priya', role: 'ADMIN' },
    { userId: 'user-marcus', role: 'MEMBER' },
  ]) {
    await prisma.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: member.userId } },
      update: { role: member.role },
      create: { workspaceId: workspace.id, ...member },
    });
  }

  const pages = [
    {
      id: 'page-welcome',
      title: 'Welcome to Notion',
      icon: '👋',
      parentId: null,
      position: 0,
      createdById: 'user-alex',
      initialContent: WELCOME_CONTENT,
    },
    {
      id: 'page-roadmap',
      title: 'Product roadmap',
      icon: '🚀',
      parentId: null,
      position: 1,
      createdById: 'user-priya',
      initialContent: ROADMAP_CONTENT,
    },
    {
      id: 'page-planning',
      title: 'Q4 planning',
      icon: '🎯',
      parentId: 'page-roadmap',
      position: 0,
      createdById: 'user-alex',
      initialContent: PLANNING_CONTENT,
    },
    {
      id: 'page-design',
      title: 'Design system',
      icon: '🎨',
      parentId: 'page-roadmap',
      position: 1,
      createdById: 'user-priya',
      initialContent: DESIGN_CONTENT,
    },
    {
      id: 'page-handbook',
      title: 'Team handbook',
      icon: '📚',
      parentId: null,
      position: 2,
      createdById: 'user-alex',
      initialContent: HANDBOOK_CONTENT,
    },
    {
      id: 'page-meeting',
      title: 'Meeting notes — 7 Nov',
      icon: '📝',
      parentId: 'page-handbook',
      position: 0,
      createdById: 'user-marcus',
      initialContent: MEETING_CONTENT,
    },
  ];

  for (const page of pages) {
    await prisma.page.upsert({
      where: { id: page.id },
      update: {
        title: page.title,
        icon: page.icon,
        parentId: page.parentId,
        position: page.position,
        initialContent: page.initialContent,
        archived: false,
      },
      create: { ...page, workspaceId: workspace.id },
    });
  }

  // Explicit permissions override the workspace-member default. Marcus is a
  // commenter on the welcome page and a viewer on the roadmap.
  const permissions = [
    { pageId: 'page-welcome', userId: 'user-marcus', role: 'COMMENT' },
    { pageId: 'page-roadmap', userId: 'user-marcus', role: 'VIEW' },
  ];

  for (const permission of permissions) {
    await prisma.pagePermission.upsert({
      where: {
        pageId_userId: { pageId: permission.pageId, userId: permission.userId },
      },
      update: { role: permission.role },
      create: permission,
    });
  }

  // Anchored comment threads. The quote is used as a resilient fallback when
  // the document changes and numeric positions drift.
  const threads = [
    {
      id: 'thread-welcome-1',
      pageId: 'page-welcome',
      createdById: 'user-priya',
      quote: 'two people can type in the same paragraph without ever creating a conflict',
      anchor: JSON.stringify({
        from: 0,
        to: 0,
        quote: 'two people can type in the same paragraph without ever creating a conflict',
      }),
      comments: [
        {
          id: 'comment-welcome-1',
          userId: 'user-priya',
          content: 'This is the clearest explanation of CRDTs we have written so far.',
        },
        {
          id: 'comment-welcome-2',
          userId: 'user-alex',
          content: 'Thanks! I added the two-window exercise below it so people can try it immediately.',
        },
      ],
    },
    {
      id: 'thread-welcome-2',
      pageId: 'page-welcome',
      createdById: 'user-marcus',
      quote: 'Permissions are enforced twice',
      anchor: JSON.stringify({ from: 0, to: 0, quote: 'Permissions are enforced twice' }),
      resolved: true,
      comments: [
        {
          id: 'comment-welcome-3',
          userId: 'user-marcus',
          content: 'Can we mention that the DB is re-checked on every WebSocket connect?',
        },
      ],
    },
    {
      id: 'thread-roadmap-1',
      pageId: 'page-roadmap',
      createdById: 'user-priya',
      quote: 'Add a comment if something is missing.',
      anchor: JSON.stringify({ from: 0, to: 0, quote: 'Add a comment if something is missing.' }),
      comments: [
        {
          id: 'comment-roadmap-1',
          userId: 'user-priya',
          content: 'Please add any customer requests from this week before Tuesday.',
        },
      ],
    },
  ];

  for (const thread of threads) {
    await prisma.commentThread.upsert({
      where: { id: thread.id },
      update: {
        quote: thread.quote,
        anchor: thread.anchor,
        resolved: thread.resolved ?? false,
      },
      create: {
        id: thread.id,
        pageId: thread.pageId,
        createdById: thread.createdById,
        quote: thread.quote,
        anchor: thread.anchor,
        resolved: thread.resolved ?? false,
        comments: {
          create: thread.comments.map((comment) => ({
            id: comment.id,
            userId: comment.userId,
            content: comment.content,
          })),
        },
      },
    });
  }

  // Named versions are real Yjs states so the diff viewer can compare them.
  const versions = [
    {
      id: 'version-welcome-kickoff',
      pageId: 'page-welcome',
      name: 'Kickoff draft',
      createdById: 'user-alex',
      content: `# Welcome to Notion

Notion is a collaborative workspace for teams who think in pages.

## What is included

- Nested pages
- Rich text editing
- Live cursors`,
    },
    {
      id: 'version-welcome-expanded',
      pageId: 'page-welcome',
      name: 'Expanded intro',
      createdById: 'user-priya',
      content: `# Welcome to Notion

Notion is a real-time collaborative workspace. Every keystroke is merged with Yjs CRDTs and streamed over y-websocket.

## Try it in two windows

- Log in as Alex in one browser and Priya in another
- Open this page in both windows and type at the same time
- Watch the coloured cursors and presence avatars

## What is included

- Nested pages with a Notion-style sidebar
- Rich text, headings, lists and quotes
- Anchored comment threads`,
    },
  ];

  for (const version of versions) {
    const state = buildYDocState(version.content);
    await prisma.namedVersion.upsert({
      where: { id: version.id },
      update: {
        name: version.name,
        hash: hashState(state),
        ydocState: Buffer.from(state),
      },
      create: {
        id: version.id,
        pageId: version.pageId,
        name: version.name,
        hash: hashState(state),
        ydocState: Buffer.from(state),
        createdById: version.createdById,
      },
    });
  }

  console.log('Seed complete.');
  console.log('  Workspace : Notion HQ (/w/notion-hq)');
  console.log('  Accounts  : alex@notion.dev · priya@notion.dev · marcus@notion.dev');
  console.log(`  Password  : ${PASSWORD}`);
}

seed()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
