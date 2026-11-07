import 'dotenv/config';
import { mkdir } from 'fs/promises';
import path from 'path';
import { chromium } from '@playwright/test';

const BASE_URL = process.env.SCREENSHOT_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3001';
const OUT_DIR = path.resolve('docs/screenshots');

async function shot(page, name) {
  const file = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log(`  saved ${path.relative(process.cwd(), file)}`);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  console.log(`Capturing screenshots from ${BASE_URL}`);

  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await shot(page, 'login');

  await page.getByRole('button', { name: /Alex Chen/ }).click();
  await page.waitForURL('**/workspaces', { timeout: 30_000 });
  await page.waitForTimeout(700);
  await shot(page, 'workspaces');

  await page.goto(`${BASE_URL}/w/notion-hq`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await shot(page, 'workspace-home');

  await page.goto(`${BASE_URL}/w/notion-hq/p/page-welcome`, { waitUntil: 'networkidle' });
  await page.locator('.ProseMirror').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1_200);
  await shot(page, 'editor');

  await page.locator('#btn-comment-sidebar').click();
  await page.waitForTimeout(600);
  await shot(page, 'comments');
  await page.locator('#btn-comment-sidebar').click();

  await page.locator('#btn-version-history').click();
  await page.waitForTimeout(600);
  await shot(page, 'versions');

  const compare = page.locator('#version-history-sidebar').getByText('Compare with current').first();
  if (await compare.count()) {
    await compare.click();
    await page.locator('#version-diff-modal').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(500);
    await shot(page, 'version-diff');
    await page.keyboard.press('Escape');
  }

  // Dark mode editor.
  await page.addInitScript(() => localStorage.setItem('notion-theme', 'dark'));
  await page.goto(`${BASE_URL}/w/notion-hq/p/page-welcome`, { waitUntil: 'networkidle' });
  await page.locator('.ProseMirror').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1_000);
  await shot(page, 'editor-dark');

  // Mobile dashboard.
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  await mobilePage.getByRole('button', { name: /Alex Chen/ }).click();
  await mobilePage.waitForURL('**/workspaces', { timeout: 30_000 });
  await mobilePage.waitForTimeout(600);
  await shot(mobilePage, 'workspaces-mobile');

  await mobile.close();
  await context.close();
  await browser.close();
  console.log('Done.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
