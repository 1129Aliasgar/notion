import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';

const WORKSPACE_ID = 'workspace-notion-hq';
const WORKSPACE_URL = '/w/notion-hq';
const COLLAB_WS = process.env.NEXT_PUBLIC_COLLAB_WS_URL || 'ws://localhost:1234';
const COLLAB_HTTP = COLLAB_WS.replace(/^ws/, 'http');

async function loginAs(page: Page, name: string) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.goto('/login');
    const button = page.getByRole('button', { name: new RegExp(name) });
    await expect(button).toBeVisible({ timeout: 20_000 });
    await expect(button).toBeEnabled({ timeout: 20_000 });
    await button.click();

    try {
      await page.waitForURL('**/workspaces', { timeout: 20_000 });
      return;
    } catch {
      await page.waitForTimeout(800);
    }
  }

  throw new Error(`Could not log in as ${name}`);
}

async function loginWithCredentials(page: Page, email: string, password: string) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.goto('/login');
    await page.locator('form input[type="email"]').fill(email);
    await page.locator('form input[type="password"]').fill(password);
    await page.locator('form button[type="submit"]').click();

    try {
      await page.waitForURL('**/workspaces', { timeout: 20_000 });
      return;
    } catch {
      await page.waitForTimeout(800);
    }
  }

  throw new Error(`Could not log in as ${email}`);
}

async function registerUser(request: APIRequestContext, name: string) {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const user = {
    name,
    email: `e2e-${stamp}@example.com`,
    password: 'password123',
  };
  const response = await request.post('/api/register', { data: user });
  expect(response.status()).toBe(201);
  return user;
}

function waitForOpen(ws: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
}

function waitForClose(ws: WebSocket): Promise<{ code: number; reason: string }> {
  return new Promise((resolve) => {
    ws.once('close', (code, reason) => resolve({ code, reason: reason.toString() }));
  });
}

async function sendViewerUpdate(token: string, pageId: string) {
  const ws = new WebSocket(`${COLLAB_WS}/${pageId}?token=${encodeURIComponent(token)}`);
  ws.on('message', () => {
    // Ignore the initial sync handshake.
  });
  await waitForOpen(ws);
  await new Promise((resolve) => setTimeout(resolve, 300));

  const doc = new Y.Doc();
  doc.getText('probe').insert(0, 'unauthorized mutation');
  const update = Y.encodeStateAsUpdate(doc);
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, 0); // MESSAGE_SYNC
  syncProtocol.writeUpdate(encoder, update);
  ws.send(encoding.toUint8Array(encoder));

  await new Promise((resolve) => setTimeout(resolve, 400));
  ws.close();
  doc.destroy();
}

test.describe('Assignment features', () => {
  test('underline formatting works in the collaborative editor and persists after refresh', async ({
    page,
  }) => {
    await loginAs(page, 'Alex Chen');
    const title = `Underline ${Date.now()}`;
    const createdResponse = await page.request.post(
      `/api/workspaces/${WORKSPACE_ID}/pages`,
      { data: { title } }
    );
    expect(createdResponse.status()).toBe(201);
    const created = await createdResponse.json();

    await page.goto(`${WORKSPACE_URL}/p/${created.id}`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#connection-status')).toContainText('Live', {
      timeout: 30_000,
    });

    const marker = `underlined-${Date.now()}`;
    await page.locator('.ProseMirror').click();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    await page.getByRole('button', { name: 'Underline' }).click();
    await page.keyboard.type(marker, { delay: 10 });

    await expect(page.locator('.ProseMirror u')).toContainText(marker, { timeout: 10_000 });

    await page.waitForTimeout(2_000);
    await page.reload();
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.ProseMirror u')).toContainText(marker, { timeout: 20_000 });
  });

  test('imports a .txt file and persists after refresh', async ({ page }) => {
    await loginAs(page, 'Alex Chen');
    await page.goto(WORKSPACE_URL);

    const stamp = Date.now();
    const lineOne = `TXT line one ${stamp}`;
    const lineTwo = `TXT line two ${stamp}`;

    await page.locator('#import-file-input-sidebar').setInputFiles({
      name: `Imported_Text_${stamp}.txt`,
      mimeType: 'text/plain',
      buffer: Buffer.from(`${lineOne}\n\n${lineTwo}`),
    });

    await page.waitForURL(/\/w\/notion-hq\/p\/[^/]+$/, { timeout: 30_000 });
    await expect(page.locator('input[aria-label="Page title"]')).toHaveValue(
      `Imported Text ${stamp}`
    );
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.ProseMirror')).toContainText(lineOne, { timeout: 20_000 });
    await expect(page.locator('.ProseMirror')).toContainText(lineTwo);
    await expect(page.locator('.ProseMirror p')).toHaveCount(2);

    await page.reload();
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.ProseMirror')).toContainText(lineOne, { timeout: 20_000 });
    await expect(page.locator('.ProseMirror')).toContainText(lineTwo);
    await expect(page.locator('input[aria-label="Page title"]')).toHaveValue(
      `Imported Text ${stamp}`
    );
  });

  test('imports Markdown structure and inline formatting and persists after refresh', async ({
    page,
  }) => {
    await loginAs(page, 'Alex Chen');
    await page.goto(WORKSPACE_URL);

    const stamp = Date.now();
    const markdown = [
      `# Imported Title ${stamp}`,
      '',
      'Paragraph with **bold text** and *italic text*.',
      '',
      '## Section Two',
      '',
      '### Subsection Three',
      '',
      '- Bullet alpha',
      '- Bullet beta',
      '',
      '1. Ordered one',
      '2. Ordered two',
      '',
      '> Quoted insight',
    ].join('\n');

    await page.locator('#import-file-input-sidebar').setInputFiles({
      name: `Markdown_Doc_${stamp}.md`,
      mimeType: 'text/markdown',
      buffer: Buffer.from(markdown),
    });

    await page.waitForURL(/\/w\/notion-hq\/p\/[^/]+$/, { timeout: 30_000 });
    await expect(page.locator('input[aria-label="Page title"]')).toHaveValue(
      `Markdown Doc ${stamp}`
    );
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.ProseMirror h1')).toContainText(
      `Imported Title ${stamp}`,
      { timeout: 20_000 }
    );
    await expect(page.locator('.ProseMirror h2')).toContainText('Section Two');
    await expect(page.locator('.ProseMirror h3')).toContainText('Subsection Three');
    await expect(page.locator('.ProseMirror ul li')).toHaveCount(2);
    await expect(page.locator('.ProseMirror ul li').first()).toContainText('Bullet alpha');
    await expect(page.locator('.ProseMirror ol li')).toHaveCount(2);
    await expect(page.locator('.ProseMirror ol li').first()).toContainText('Ordered one');
    await expect(page.locator('.ProseMirror blockquote')).toContainText('Quoted insight');
    await expect(page.locator('.ProseMirror strong')).toContainText('bold text');
    await expect(page.locator('.ProseMirror em')).toContainText('italic text');

    await page.reload();
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.ProseMirror h1')).toContainText(
      `Imported Title ${stamp}`,
      { timeout: 20_000 }
    );
    await expect(page.locator('.ProseMirror h2')).toContainText('Section Two');
    await expect(page.locator('.ProseMirror h3')).toContainText('Subsection Three');
    await expect(page.locator('.ProseMirror ul li')).toHaveCount(2);
    await expect(page.locator('.ProseMirror ol li')).toHaveCount(2);
    await expect(page.locator('.ProseMirror blockquote')).toContainText('Quoted insight');
  });

  test('rejects unsupported and empty files in the UI and API', async ({ page }) => {
    await loginAs(page, 'Alex Chen');
    await page.goto(WORKSPACE_URL);

    const input = page.locator('#import-file-input-sidebar');
    await input.setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4'),
    });
    await expect(page.locator('#import-error-sidebar')).toContainText('Unsupported file type');
    await expect(page).toHaveURL(/\/w\/notion-hq$/);

    await input.setInputFiles({
      name: 'empty.txt',
      mimeType: 'text/plain',
      buffer: Buffer.alloc(0),
    });
    await expect(page.locator('#import-error-sidebar')).toContainText('File is empty');

    const unsupported = await page.request.post(
      `/api/workspaces/${WORKSPACE_ID}/import`,
      {
        multipart: {
          file: {
            name: 'resume.pdf',
            mimeType: 'application/pdf',
            buffer: Buffer.from('%PDF'),
          },
        },
      }
    );
    expect(unsupported.status()).toBe(400);
    expect((await unsupported.json()).error).toContain('Unsupported file type');

    const empty = await page.request.post(`/api/workspaces/${WORKSPACE_ID}/import`, {
      multipart: {
        file: {
          name: 'empty.txt',
          mimeType: 'text/plain',
          buffer: Buffer.alloc(0),
        },
      },
    });
    expect(empty.status()).toBe(400);
    expect((await empty.json()).error).toContain('File is empty');
  });

  test('separates My Documents from Shared With Me with owner and role details', async ({
    page,
  }) => {
    await loginAs(page, 'Marcus Reed');

    const myDocuments = page.locator('#my-documents');
    const sharedWithMe = page.locator('#shared-with-me');

    await expect(myDocuments.getByRole('heading', { name: 'My Documents' })).toBeVisible();
    await expect(sharedWithMe.getByRole('heading', { name: 'Shared With Me' })).toBeVisible();
    await expect(myDocuments.getByRole('link', { name: /Meeting notes/ })).toBeVisible();
    await expect(myDocuments.getByRole('link', { name: /Welcome to Notion/ })).toHaveCount(0);

    const welcome = sharedWithMe.getByRole('link', { name: /Welcome to Notion/ });
    await expect(welcome).toBeVisible();
    await expect(welcome).toContainText('Owner: Alex Chen');
    await expect(welcome.locator('[data-role="COMMENT"]')).toBeVisible();

    const roadmap = sharedWithMe.getByRole('link', { name: /Product roadmap/ });
    await expect(roadmap).toBeVisible();
    await expect(roadmap.locator('[data-role="VIEW"]')).toBeVisible();
  });

  test('shared-only documents are discoverable and navigable for non-members', async ({
    browser,
    request,
  }) => {
    const outsider = await registerUser(request, 'External Reviewer');

    const alexContext = await browser.newContext();
    const alexPage = await alexContext.newPage();
    await loginAs(alexPage, 'Alex Chen');
    const sharedTitle = `Shared Handbook ${Date.now()}`;
    const createResponse = await alexPage.request.post(
      `/api/workspaces/${WORKSPACE_ID}/pages`,
      { data: { title: sharedTitle } }
    );
    expect(createResponse.status()).toBe(201);
    const sharedPage = await createResponse.json();
    const shareResponse = await alexPage.request.post(
      `/api/pages/${sharedPage.id}/permissions`,
      {
        data: { email: outsider.email, role: 'VIEW' },
      }
    );
    expect(shareResponse.status()).toBe(201);
    await alexContext.close();

    const userContext = await browser.newContext();
    const page = await userContext.newPage();
    await loginWithCredentials(page, outsider.email, outsider.password);

    const sharedWithMe = page.locator('#shared-with-me');
    const sharedLink = sharedWithMe.getByRole('link', { name: new RegExp(sharedTitle) });
    await expect(sharedLink).toBeVisible();
    await expect(sharedLink).toContainText('Owner: Alex Chen');
    await expect(sharedLink.locator('[data-role="VIEW"]')).toBeVisible();

    await sharedLink.click();
    await expect(page).toHaveURL(new RegExp(`/w/notion-hq/p/${sharedPage.id}$`));
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('View only')).toBeVisible();
    await expect(
      page.locator('aside').getByRole('link', { name: new RegExp(sharedTitle) })
    ).toBeVisible();

    await page.locator('aside').getByRole('button', { name: /Notion HQ/ }).first().click();
    await expect(page.locator('a[href="/w/notion-hq"]').first()).toBeVisible();

    await userContext.close();
  });

  test('VIEW collaborators cannot edit via UI, REST or WebSocket updates', async ({ page }) => {
    await loginAs(page, 'Marcus Reed');

    const tokenResponse = await page.request.get('/api/collab-token?pageId=page-roadmap');
    expect(tokenResponse.status()).toBe(200);
    const tokenPayload = await tokenResponse.json();
    expect(tokenPayload.role).toBe('VIEW');

    const statsBefore = await (await fetch(`${COLLAB_HTTP}/stats`)).json();
    await sendViewerUpdate(tokenPayload.token, 'page-roadmap');
    const statsAfter = await (await fetch(`${COLLAB_HTTP}/stats`)).json();
    expect(statsAfter.updates).toBe(statsBefore.updates);

    await page.goto(`${WORKSPACE_URL}/p/page-roadmap`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('View only')).toBeVisible();

    const before = await page.locator('.ProseMirror').innerText();
    await page.locator('.ProseMirror').click();
    await page.keyboard.type('BLOCKED VIEW EDIT');
    await page.waitForTimeout(300);
    expect(await page.locator('.ProseMirror').innerText()).toBe(before);

    const patch = await page.request.patch('/api/pages/page-roadmap', {
      data: { title: 'Changed by viewer' },
    });
    expect(patch.status()).toBe(403);

    const version = await page.request.post('/api/pages/page-roadmap/versions', {
      data: { name: 'viewer version', state: 'AAAA' },
    });
    expect(version.status()).toBe(403);

    const comment = await page.request.post('/api/pages/page-roadmap/comments', {
      data: { content: 'viewer comment', anchor: { from: 0, to: 0, quote: 'test' } },
    });
    expect(comment.status()).toBe(403);
  });

  test('COMMENT collaborators can comment but cannot edit content', async ({ page }) => {
    await loginAs(page, 'Marcus Reed');
    await page.goto(`${WORKSPACE_URL}/p/page-welcome`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Comment only')).toBeVisible();

    const before = await page.locator('.ProseMirror').innerText();
    await page.locator('.ProseMirror').click();
    await page.keyboard.type('BLOCKED COMMENT EDIT');
    await page.waitForTimeout(300);
    expect(await page.locator('.ProseMirror').innerText()).toBe(before);

    const patch = await page.request.patch('/api/pages/page-welcome', {
      data: { title: 'Changed by commenter' },
    });
    expect(patch.status()).toBe(403);

    const version = await page.request.post('/api/pages/page-welcome/versions', {
      data: { name: 'commenter version', state: 'AAAA' },
    });
    expect(version.status()).toBe(403);

    const tokenResponse = await page.request.get('/api/collab-token?pageId=page-welcome');
    expect((await tokenResponse.json()).role).toBe('COMMENT');

    const commentResponse = await page.request.post('/api/pages/page-welcome/comments', {
      data: {
        content: `Commenter note ${Date.now()}`,
        anchor: { from: 0, to: 0, quote: 'Commenter check' },
        quote: 'Commenter check',
      },
    });
    expect(commentResponse.status()).toBe(201);
    const thread = await commentResponse.json();
    const cleanup = await page.request.delete(
      `/api/pages/page-welcome/comments/${thread.id}`
    );
    expect(cleanup.status()).toBe(200);
  });

  test('EDIT collaborators can edit and their changes persist', async ({ page }) => {
    await loginAs(page, 'Priya Sharma');

    const title = `Editor Page ${Date.now()}`;
    const createdResponse = await page.request.post(
      `/api/workspaces/${WORKSPACE_ID}/pages`,
      { data: { title } }
    );
    expect(createdResponse.status()).toBe(201);
    const created = await createdResponse.json();

    await page.goto(`${WORKSPACE_URL}/p/${created.id}`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#connection-status')).toContainText('Live', {
      timeout: 30_000,
    });

    const marker = `editor-change-${Date.now()}`;
    await page.locator('.ProseMirror').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type(marker, { delay: 10 });
    await expect(page.locator('.ProseMirror')).toContainText(marker, { timeout: 10_000 });

    const rename = await page.request.patch(`/api/pages/${created.id}`, {
      data: { title: `${title} Renamed` },
    });
    expect(rename.status()).toBe(200);

    await page.waitForTimeout(2_000);
    await page.reload();
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.ProseMirror')).toContainText(marker, { timeout: 20_000 });
    await expect(page.locator('input[aria-label="Page title"]')).toHaveValue(
      `${title} Renamed`
    );
  });

  test('share dialog is read-only for users who cannot manage access', async ({ page }) => {
    await loginAs(page, 'Marcus Reed');
    await page.goto(`${WORKSPACE_URL}/p/page-roadmap`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Sharing is\s+read-only/)).toBeVisible();
    await expect(dialog.getByPlaceholder('teammate@example.com')).toHaveCount(0);
    await expect(dialog.locator('select')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Share' })).toHaveCount(0);
    await expect(dialog.getByText('People with access')).toBeVisible();
    await expect(dialog.getByText('Priya Sharma')).toBeVisible();
  });

  test('share dialog remains editable for page managers', async ({ page }) => {
    await loginAs(page, 'Alex Chen');
    await page.goto(`${WORKSPACE_URL}/p/page-welcome`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByPlaceholder('teammate@example.com')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Share' })).toBeVisible();
    await expect(dialog.locator('select').first()).toBeVisible();
  });

  test('unauthorized users are denied page access, REST mutations, imports and collab tokens', async ({
    page,
    request,
  }) => {
    const outsider = await registerUser(request, 'Outsider User');
    await loginWithCredentials(page, outsider.email, outsider.password);

    const getPage = await page.request.get('/api/pages/page-welcome');
    expect(getPage.status()).toBe(404);

    const patch = await page.request.patch('/api/pages/page-welcome', {
      data: { title: 'Hacked by outsider' },
    });
    expect(patch.status()).toBe(403);

    const permissions = await page.request.get('/api/pages/page-welcome/permissions');
    expect(permissions.status()).toBe(404);

    const token = await page.request.get('/api/collab-token?pageId=page-welcome');
    expect(token.status()).toBe(404);

    const importResponse = await page.request.post(
      `/api/workspaces/${WORKSPACE_ID}/import`,
      {
        multipart: {
          file: {
            name: 'hack.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('not allowed'),
          },
        },
      }
    );
    expect(importResponse.status()).toBe(403);

    await page.goto(`${WORKSPACE_URL}/p/page-welcome`);
    await page.waitForURL('**/workspaces', { timeout: 20_000 });
    await expect(page).toHaveURL(/\/workspaces$/);
    await expect(page.locator('.ProseMirror')).toHaveCount(0);
  });

  test('collaboration WebSocket rejects connections without a valid token', async () => {
    const ws = new WebSocket(`${COLLAB_WS}/page-welcome`);
    const result = await waitForClose(ws);
    expect(result.code).toBe(4001);
  });
});
