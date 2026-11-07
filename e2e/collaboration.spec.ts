import { test, expect, type Page } from '@playwright/test';

const WORKSPACE_URL = '/w/notion-hq';
const WELCOME_URL = '/w/notion-hq/p/page-welcome';

async function loginAs(page: Page, name: string) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    // Reload between attempts so a hung sign-in request cannot leave the
    // form permanently disabled.
    await page.goto('/login');
    const button = page.getByRole('button', { name: new RegExp(name) });
    await expect(button).toBeVisible({ timeout: 20_000 });
    await expect(button).toBeEnabled({ timeout: 20_000 });
    await button.click();

    try {
      await page.waitForURL('**/workspaces', { timeout: 20_000 });
      return;
    } catch {
      // A cold Next.js dev compile can race the middleware cookie check.
      await page.waitForTimeout(800);
    }
  }

  throw new Error(`Could not log in as ${name}`);
}

async function openWelcome(page: Page) {
  await page.goto(WELCOME_URL);
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#connection-status')).toContainText(/Live|Connecting/, {
    timeout: 20_000,
  });
}

test.describe('Notion collaborative workspace', () => {
  test('authenticates and renders the seeded workspace', async ({ page }) => {
    await loginAs(page, 'Alex Chen');
    await expect(page.getByRole('link', { name: /Notion HQ/ }).first()).toBeVisible();
    await page.goto(WORKSPACE_URL);
    await expect(page.getByRole('heading', { name: 'Notion HQ' })).toBeVisible();
    await expect(page.getByText('Welcome to Notion').first()).toBeVisible();

    await openWelcome(page);
    await expect(page.locator('.ProseMirror')).toContainText('Welcome to Notion');
  });

  test('two users edit, see cursors, comment and save versions in real time', async ({
    browser,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    await loginAs(pageA, 'Alex Chen');
    await loginAs(pageB, 'Priya Sharma');

    await Promise.all([openWelcome(pageA), openWelcome(pageB)]);

    const editorA = pageA.locator('.ProseMirror');
    const editorB = pageB.locator('.ProseMirror');

    // Real-time CRDT text sync.
    const marker = `Live sync ${Date.now()}`;
    await editorA.click();
    await editorA.press('Control+End');
    await editorA.press('Enter');
    await editorA.type(marker, { delay: 8 });
    await expect(editorB).toContainText(marker, { timeout: 10_000 });

    // Presence: Priya should see Alex's coloured cursor label.
    await editorA.press('Home');
    await expect(pageB.locator('.collaboration-cursor__label').first()).toBeVisible({
      timeout: 10_000,
    });
    await expect(pageB.locator('.collaboration-cursor__label').first()).toContainText('Alex');

    // Anchored comments propagate to the other collaborator.
    await editorA.press('Control+End');
    await editorA.press('Shift+Home');
    await pageA.locator('#btn-add-comment').click();
    const commentText = `Review this paragraph ${Date.now()}`;
    await pageA.locator('#new-comment-input').fill(commentText);
    await pageA.locator('#btn-post-comment').click();

    await pageB.locator('#btn-comment-sidebar').click();
    await expect(pageB.locator('#comment-sidebar')).toContainText(commentText, {
      timeout: 10_000,
    });

    // Named versions propagate to the other collaborator.
    await pageA.locator('#btn-version-history').click();
    const versionName = `Draft ${Date.now()}`;
    await pageA.locator('#named-version-input').fill(versionName);
    await pageA.locator('#btn-save-version').click();

    await pageB.locator('#btn-version-history').click();
    await expect(pageB.locator('#version-history-sidebar')).toContainText(versionName, {
      timeout: 10_000,
    });

    // Version diff viewer opens against the live document.
    await pageA.locator('#version-history-sidebar').getByText('Compare with current').first().click();
    await expect(pageA.locator('#version-diff-modal')).toBeVisible();
    await expect(pageA.locator('#diff-rendered-content')).toBeVisible();

    await contextA.close();
    await contextB.close();
  });

  test('view-only collaborators cannot edit the page', async ({ page }) => {
    await loginAs(page, 'Marcus Reed');
    await page.goto('/w/notion-hq/p/page-roadmap');
    await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('View only')).toBeVisible();

    const before = await page.locator('.ProseMirror').innerText();
    await page.locator('.ProseMirror').click();
    await page.keyboard.type('THIS SHOULD NOT APPEAR');
    await page.waitForTimeout(500);
    const after = await page.locator('.ProseMirror').innerText();
    expect(after).toBe(before);
  });
});
