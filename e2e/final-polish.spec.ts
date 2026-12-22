import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const WORKSPACE_ID = 'workspace-notion-hq';
const WORKSPACE_URL = '/w/notion-hq';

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
    email: `e2e-polish-${stamp}@example.com`,
    password: 'password123',
  };
  const response = await request.post('/api/register', { data: user });
  expect(response.status()).toBe(201);
  return user;
}

async function createPage(
  request: APIRequestContext,
  title: string,
  parentId: string | null = null
) {
  const response = await request.post(`/api/workspaces/${WORKSPACE_ID}/pages`, {
    data: { title, parentId },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; title: string };
}

async function openPageActions(page: Page) {
  const trigger = page.locator('#btn-page-actions');
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(page.locator('#page-actions-menu')).toBeVisible();
  await page.locator('#btn-archive-document').click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

function boxInsideViewport(
  box: { x: number; y: number; width: number; height: number },
  viewport: { width: number; height: number }
) {
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
}

test.describe('Document archive and profile menu polish', () => {
  test('manager sees archive action, confirmation explains descendants, and cancel keeps the page', async ({
    page,
  }) => {
    await loginAs(page, 'Alex Chen');
    const title = `Archive Cancel ${Date.now()}`;
    const created = await createPage(page.request, title);

    await page.goto(`${WORKSPACE_URL}/p/${created.id}`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });

    const deleteRequests: string[] = [];
    page.on('request', (request) => {
      if (
        request.method() === 'DELETE' &&
        request.url().endsWith(`/api/pages/${created.id}`)
      ) {
        deleteRequests.push(request.url());
      }
    });

    await expect(page.locator('#btn-page-actions')).toBeVisible();
    await openPageActions(page);

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Archive this document?');
    await expect(dialog).toContainText(/also archives all of its descendant/i);
    await expect(dialog).toContainText(/soft archive/i);

    await page.locator('#btn-cancel-archive').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/w/notion-hq/p/${created.id}$`));
    expect(deleteRequests).toHaveLength(0);

    const stillThere = await page.request.get(`/api/pages/${created.id}`);
    expect(stillThere.status()).toBe(200);

    await openPageActions(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(deleteRequests).toHaveLength(0);
  });

  test('manager archives a page and its descendants, updates navigation/dashboard and prevents double submit', async ({
    page,
  }) => {
    await loginAs(page, 'Alex Chen');
    const stamp = Date.now();
    const parentTitle = `Archive Parent ${stamp}`;
    const childTitle = `Archive Child ${stamp}`;
    const parent = await createPage(page.request, parentTitle);
    const child = await createPage(page.request, childTitle, parent.id);

    await page.goto(`${WORKSPACE_URL}/p/${parent.id}`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });

    let deleteCount = 0;
    await page.route(`**/api/pages/${parent.id}`, async (route) => {
      if (route.request().method() === 'DELETE') {
        deleteCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      await route.continue();
    });

    await openPageActions(page);
    await page.locator('#btn-confirm-archive').click();
    await expect(page.locator('#btn-confirm-archive')).toBeDisabled();
    await expect(page.locator('#btn-confirm-archive')).toContainText('Archiving');
    await expect(page.locator('#btn-cancel-archive')).toBeDisabled();

    await page.waitForURL(`${WORKSPACE_URL}`, { timeout: 30_000 });
    expect(deleteCount).toBe(1);

    // The archived parent and child are gone from the sidebar and workspace home.
    await expect(
      page.locator('aside').getByRole('link', { name: new RegExp(parentTitle) })
    ).toHaveCount(0);
    await expect(
      page.locator('aside').getByRole('link', { name: new RegExp(childTitle) })
    ).toHaveCount(0);
    await expect(page.getByText(parentTitle)).toHaveCount(0);
    await expect(page.getByText(childTitle)).toHaveCount(0);

    const parentCheck = await page.request.get(`/api/pages/${parent.id}`);
    expect(parentCheck.status()).toBe(404);
    const childCheck = await page.request.get(`/api/pages/${child.id}`);
    expect(childCheck.status()).toBe(404);

    await page.goto(`${WORKSPACE_URL}/p/${child.id}`);
    await page.waitForURL('**/workspaces', { timeout: 20_000 });
    await expect(page).toHaveURL(/\/workspaces$/);

    // Dashboard no longer lists the archived document or its descendant.
    const myDocuments = page.locator('#my-documents');
    await expect(myDocuments).toBeVisible();
    await expect(
      myDocuments.getByRole('link', { name: new RegExp(parentTitle) })
    ).toHaveCount(0);
    await expect(
      myDocuments.getByRole('link', { name: new RegExp(childTitle) })
    ).toHaveCount(0);
  });

  test('archiving a nested page navigates to its parent page', async ({ page }) => {
    await loginAs(page, 'Alex Chen');
    const stamp = Date.now();
    const parentTitle = `Parent Target ${stamp}`;
    const childTitle = `Nested To Archive ${stamp}`;
    const parent = await createPage(page.request, parentTitle);
    const child = await createPage(page.request, childTitle, parent.id);

    await page.goto(`${WORKSPACE_URL}/p/${child.id}`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });

    await openPageActions(page);
    await page.locator('#btn-confirm-archive').click();

    await page.waitForURL(new RegExp(`/w/notion-hq/p/${parent.id}$`), { timeout: 30_000 });
    await expect(page.locator('input[aria-label="Page title"]')).toHaveValue(parentTitle, {
      timeout: 20_000,
    });
    await expect(
      page.locator('aside').getByRole('link', { name: new RegExp(childTitle) })
    ).toHaveCount(0);
    await expect(
      page.locator('aside').getByRole('link', { name: new RegExp(parentTitle) })
    ).toBeVisible();

    const childCheck = await page.request.get(`/api/pages/${child.id}`);
    expect(childCheck.status()).toBe(404);
    const parentCheck = await page.request.get(`/api/pages/${parent.id}`);
    expect(parentCheck.status()).toBe(200);
  });

  test('non-managers, including ordinary EDIT collaborators, do not see or execute archive', async ({
    browser,
    request,
  }) => {
    const alexContext = await browser.newContext();
    const alexPage = await alexContext.newPage();
    await loginAs(alexPage, 'Alex Chen');
    const title = `Shared Editor Page ${Date.now()}`;
    const sharedPage = await createPage(alexPage.request, title);
    const shareResponse = await alexPage.request.post(
      `/api/pages/${sharedPage.id}/permissions`,
      { data: { email: 'marcus@notion.dev', role: 'EDIT' } }
    );
    expect(shareResponse.status()).toBe(201);
    await alexContext.close();

    const marcusContext = await browser.newContext();
    const page = await marcusContext.newPage();
    await loginAs(page, 'Marcus Reed');

    await page.goto(`${WORKSPACE_URL}/p/${sharedPage.id}`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.ProseMirror')).toBeEditable();
    await expect(page.locator('#btn-page-actions')).toHaveCount(0);
    await expect(page.locator('#btn-archive-document')).toHaveCount(0);

    const forbidden = await page.request.delete(`/api/pages/${sharedPage.id}`);
    expect(forbidden.status()).toBe(403);
    expect((await forbidden.json()).error).toMatch(/Only page managers/i);

    const assignedPage = await page.request.delete('/api/pages/page-welcome');
    expect(assignedPage.status()).toBe(403);

    const stillThere = await page.request.get(`/api/pages/${sharedPage.id}`);
    expect(stillThere.status()).toBe(200);
    await marcusContext.close();

    // An outsider without any page access must not be able to delete it either.
    const outsider = await registerUser(request, 'Unauthorized Deleter');
    const outsiderContext = await browser.newContext();
    const outsiderPage = await outsiderContext.newPage();
    await loginWithCredentials(outsiderPage, outsider.email, outsider.password);
    const denied = await outsiderPage.request.delete(`/api/pages/${sharedPage.id}`);
    expect(denied.status()).toBe(404);
    await outsiderContext.close();
  });

  test('archive API errors are shown in the dialog and the action can be retried', async ({
    page,
  }) => {
    await loginAs(page, 'Alex Chen');
    const title = `Archive Error Page ${Date.now()}`;
    const created = await createPage(page.request, title);

    await page.goto(`${WORKSPACE_URL}/p/${created.id}`);
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 30_000 });

    let attempts = 0;
    await page.route(`**/api/pages/${created.id}`, async (route) => {
      if (route.request().method() === 'DELETE') {
        attempts += 1;
        await new Promise((resolve) => setTimeout(resolve, 250));
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Archive service unavailable' }),
        });
        return;
      }
      await route.continue();
    });

    await openPageActions(page);
    await page.locator('#btn-confirm-archive').click();
    await expect(page.locator('#btn-confirm-archive')).toBeDisabled();
    await expect(page.locator('#archive-error')).toHaveText('Archive service unavailable', {
      timeout: 10_000,
    });
    expect(attempts).toBe(1);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('#btn-confirm-archive')).toBeEnabled();
    await expect(page.locator('#btn-confirm-archive')).toContainText('Archive document');

    // The failed request did not navigate away or remove the page.
    await expect(page).toHaveURL(new RegExp(`/w/notion-hq/p/${created.id}$`));
    const stillThere = await page.request.get(`/api/pages/${created.id}`);
    expect(stillThere.status()).toBe(200);
  });

  test('dashboard profile menu stays within the viewport without resizing the page', async ({
    page,
  }) => {
    await loginAs(page, 'Alex Chen');
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1024, height: 600 },
      { width: 768, height: 600 },
      { width: 390, height: 844 },
    ];

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await page.goto('/workspaces');
      const trigger = page.locator('#btn-user-menu-compact');
      await expect(trigger).toBeVisible();

      const before = await page.evaluate(() => ({
        docHeight: document.documentElement.scrollHeight,
        docWidth: document.documentElement.scrollWidth,
        bodyHeight: document.body.scrollHeight,
        bodyWidth: document.body.scrollWidth,
      }));

      await trigger.click();
      const menu = page.locator('#user-menu');
      await expect(menu).toBeVisible();
      await expect(trigger).toHaveAttribute('aria-expanded', 'true');

      const menuBox = await menu.boundingBox();
      const triggerBox = await trigger.boundingBox();
      expect(menuBox).not.toBeNull();
      expect(triggerBox).not.toBeNull();
      boxInsideViewport(menuBox!, viewport);
      expect(menuBox!.y).toBeGreaterThanOrEqual(triggerBox!.y + triggerBox!.height);
      await expect(menu.getByRole('menuitem', { name: /All workspaces/ })).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: /Sign out/ })).toBeVisible();

      const overflowY = await menu.evaluate((element) => getComputedStyle(element).overflowY);
      expect(['auto', 'scroll']).toContain(overflowY);

      const after = await page.evaluate(() => ({
        docHeight: document.documentElement.scrollHeight,
        docWidth: document.documentElement.scrollWidth,
        bodyHeight: document.body.scrollHeight,
        bodyWidth: document.body.scrollWidth,
      }));
      expect(after).toEqual(before);

      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    }

    // Outside click closes the menu.
    await page.locator('#btn-user-menu-compact').click();
    await expect(page.locator('#user-menu')).toBeVisible();
    await page.mouse.click(10, 300);
    await expect(page.locator('#user-menu')).toHaveCount(0);
  });

  test('sidebar profile menu opens above near the bottom and scrolls internally in short viewports', async ({
    page,
  }) => {
    await loginAs(page, 'Alex Chen');
    await page.setViewportSize({ width: 1024, height: 220 });
    await page.goto(WORKSPACE_URL);

    const trigger = page.locator('#btn-user-menu');
    await expect(trigger).toBeVisible({ timeout: 20_000 });

    const before = await page.evaluate(() => ({
      docHeight: document.documentElement.scrollHeight,
      docWidth: document.documentElement.scrollWidth,
      bodyHeight: document.body.scrollHeight,
      bodyWidth: document.body.scrollWidth,
    }));

    await trigger.click();
    const menu = page.locator('#user-menu');
    await expect(menu).toBeVisible();

    const viewport = { width: 1024, height: 220 };
    const menuBox = await menu.boundingBox();
    const triggerBox = await trigger.boundingBox();
    expect(menuBox).not.toBeNull();
    expect(triggerBox).not.toBeNull();
    boxInsideViewport(menuBox!, viewport);
    expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(triggerBox!.y + 0.5);

    const metrics = await menu.evaluate((element) => ({
      overflowY: getComputedStyle(element).overflowY,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    expect(metrics.overflowY).toBe('auto');
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    const scrolled = await menu.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);

    const after = await page.evaluate(() => ({
      docHeight: document.documentElement.scrollHeight,
      docWidth: document.documentElement.scrollWidth,
      bodyHeight: document.body.scrollHeight,
      bodyWidth: document.body.scrollWidth,
    }));
    expect(after).toEqual(before);

    await page.mouse.click(700, 100);
    await expect(menu).toHaveCount(0);
  });

  test('mobile sidebar profile menu stays inside the viewport', async ({ page }) => {
    await loginAs(page, 'Alex Chen');
    const viewport = { width: 390, height: 844 };
    await page.setViewportSize(viewport);
    await page.goto(WORKSPACE_URL);

    await page.getByRole('button', { name: 'Open sidebar' }).click();
    const trigger = page.locator('#btn-user-menu');
    await expect(trigger).toBeVisible();
    await trigger.click();

    const menu = page.locator('#user-menu');
    await expect(menu).toBeVisible();
    const menuBox = await menu.boundingBox();
    expect(menuBox).not.toBeNull();
    boxInsideViewport(menuBox!, viewport);

    const horizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(horizontalOverflow).toBeLessThanOrEqual(0);

    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });
});
