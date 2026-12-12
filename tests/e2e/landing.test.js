import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

const origin = 'http://127.0.0.1:4197';

async function openHome(t, options) {
  const app = spawn(process.execPath, ['apps/api/src/server.js'], { env: { PATH: process.env.PATH, PORT: '4197' }, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(async () => { const stopped = once(app, 'exit'); app.kill(); await stopped; });
  await once(app.stdout, 'data');
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', error => assert.fail(error.message));
  await page.goto(origin);
  const board = page.getByLabel('Playable board', { exact: true });
  const note = text => board.locator('[data-element-type="sticky"]').filter({ hasText: text });
  return { context, page, board, note };
}

test('a visitor can play with the home page board, and undo never reverts a scripted teammate', async t => {
  const { page, board, note } = await openHome(t, { viewport: { width: 1440, height: 900 } });
  const button = name => page.getByRole('button', { name, exact: true });
  const start = await note('What breaks').boundingBox();
  await page.mouse.move(start.x + 60, start.y + 60);
  await page.mouse.down();
  await page.mouse.move(start.x + 110, start.y + 100, { steps: 6 });
  await page.mouse.up();
  assert.ok((await note('What breaks').boundingBox()).x > start.x + 30);
  await expect(board.getByText('me! - Alex')).toBeVisible({ timeout: 10_000 });
  await button('Undo').click();
  assert.ok(Math.abs((await note('What breaks').boundingBox()).x - start.x) < 2);
  await expect(board.getByText('me! - Alex')).toBeVisible();

  await button('Sticky note').click();
  await page.mouse.click(640, 640);
  await page.getByLabel('Note text').fill('My idea');
  await page.keyboard.press('Enter');
  await expect(note('My idea')).toBeVisible();
  await button('Start over').click();
  await expect(note('My idea')).toHaveCount(0);

  await button('Donut').click();
  await expect(page.getByRole('img', { name: 'Donut chart of signups by day' })).toBeVisible();
  await page.getByRole('link', { name: 'Create a board' }).first().click();
  await expect(page).toHaveURL(origin + '/signup');
});

test('on a phone, touching a note moves it and touching empty board scrolls the page', async t => {
  const { context, page, note } = await openHome(t, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const session = await context.newCDPSession(page);
  async function swipe([x, y], [dx, dy]) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step += 1) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * step / 8, y: y + dy * step / 8 }] });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  const before = await note('What breaks').boundingBox();
  await swipe([before.x + 60, before.y + 50], [30, 40]);
  await expect.poll(async () => (await note('What breaks').boundingBox()).y - before.y).toBeGreaterThan(20);
  assert.equal(await page.evaluate(() => scrollY), 0);
  await swipe([60, 720], [0, -300]);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
});

test('the assistant showcase plays a chosen example, can be paused, and holds still for reduced motion', async t => {
  const { page } = await openHome(t, { viewport: { width: 1440, height: 900 } });
  const bar = page.locator('.show-bar');
  const stage = page.locator('.show-art');
  await page.getByRole('button', { name: /^Group this feedback/ }).click();
  await expect(bar).toHaveAttribute('data-phase', 'typing');
  await expect(bar).toContainText('Arranging items', { timeout: 8000 });
  await expect(bar).toContainText('Keep it', { timeout: 12_000 });
  await expect(stage.locator('[data-element-type="sticky"]')).toHaveCount(8);
  await expect(stage.locator('[data-element-type="text"]')).toHaveCount(3);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(bar).toContainText('Arranged 8 items');
  await page.waitForTimeout(3500);
  await expect(page.getByRole('button', { name: /^Group this feedback/ })).toHaveAttribute('aria-pressed', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.getByRole('button', { name: /^Turn this note/ }).click();
  await expect(stage.locator('[data-element-type="chart"]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0);
});
