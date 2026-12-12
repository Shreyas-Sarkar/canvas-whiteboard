// Opt-in smoke test. Creates one synthetic Neon user and a private test board.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { requireDevBranch } from '../support/require-dev-branch.js';

requireDevBranch();

const base = 'http://localhost:4173';
const authHost = new URL(process.env.NEON_AUTH_BASE_URL || process.env.NEON_AUTH_URL).hostname;
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--host-resolver-rules=MAP ' + authHost + ' ~NOTFOUND'],
});
try {
  const probe = await browser.newPage();
  await assert.rejects(probe.goto('https://' + authHost + '/'), /ERR_NAME_NOT_RESOLVED/);
  console.log('PASS Chrome cannot resolve the development Neon Auth host');
  await probe.close();
  const page = await browser.newPage();
  const directRequests = [];
  page.on('request', request => {
    if (new URL(request.url()).hostname === authHost) directRequests.push(request.method());
  });
  const email = 'canvas-smoke-' + crypto.randomUUID() + '@example.com';
  const password = crypto.randomUUID() + 'Aa1!';
  await page.goto(base + '/sample');
  await page.getByRole('button', { name: 'Create your board' }).click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await Promise.race([page.waitForURL('**/boards/*'), page.getByRole('alert').waitFor()]);
  assert.ok(page.url().includes('/boards/'), await page.getByRole('alert').allTextContents());
  const boardUrl = page.url();
  console.log('PASS Neon signup and owner-scoped board creation');
  const canvas = page.getByLabel('Whiteboard canvas');
  const savedNote = canvas.locator('[data-element-type="sticky"]');
  const expectSavedNote = () => expect(savedNote).toContainText(/Phase\s*1\s*smoke\s*check/);
  await canvas.click({position: {x: 300, y: 220}});
  await page.getByRole('textbox', {name:'Sticky note', exact:true}).fill('Phase 1 smoke check');
  await page.getByRole('button', {name:'Save note'}).click();
  await page.locator('.noteForm').waitFor({state:'hidden'});
  await page.reload();
  await expectSavedNote();
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
  await page.mouse.move(250, 190);
  await page.mouse.down();
  await page.mouse.move(440, 300, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Canvas background', exact: true }).click();
  await page.getByRole('button', { name: 'Grid', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible();
  await page.reload();
  await expect(canvas.locator('[data-element-type="rect"]')).toHaveCount(1);
  await expect(canvas).toHaveClass(/pattern-grid/);
  console.log('PASS Neon Phase 2 rectangle and grid persist after reload');

  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 16;
    const context = canvas.getContext('2d');
    context.fillStyle = '#276d4c';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  const currentUploads = await page.getByRole('button', { name: 'Upload image', exact: true }).count() > 0;
  await page.locator('input[type=file]').setInputFiles({ name: 'smoke.png', mimeType: 'image/png', buffer: png });
  const added = currentUploads ? 'Image added.' : 'PNG uploaded.';
  await Promise.race([page.getByText(added, { exact: true }).waitFor(), page.getByRole('alert').waitFor()]);
  assert.equal(await page.getByRole('alert').count(), 0, await page.getByRole('alert').allTextContents());
  await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible();
  await page.reload();
  const imageLabel = currentUploads ? 'Uploaded image' : 'Uploaded board image';
  const image = page.getByLabel(imageLabel);
  await image.waitFor();
  const signedUrl = await image.getAttribute('href');
  const unsignedUrl = new URL(signedUrl);
  unsignedUrl.search = '';
  const anonymousResponse = await page.request.get(unsignedUrl.href);
  assert.ok([401, 403, 404].includes(anonymousResponse.status()), 'Unsigned object read must be denied');
  const signedDownload = await page.request.get(signedUrl);
  assert.equal(signedDownload.status(), 200);
  assert.deepEqual(await signedDownload.body(), png);
  console.log('PASS Neon private Object Storage direct upload, reload and byte-for-byte signed read');

  await page.getByLabel('Dashboard').click();
  await page.locator('.card svg').first().waitFor();
  await page.getByLabel(imageLabel).first().waitFor();
  console.log('PASS Neon Postgres save, reload and dashboard preview');
  await page.getByRole('button', {name:'Sign out'}).click();
  await page.waitForURL(base + '/');
  await page.goto(boardUrl);
  await page.waitForURL('**/login?*');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', {name:'Sign in', exact:true}).click();
  await page.waitForURL(boardUrl);
  await expectSavedNote();
  await expect(canvas).toBeVisible();
  assert.deepEqual(directRequests, []);
  console.log('PASS Neon sign-out, private route protection and email/password sign-in');
} finally {
  await browser.close();
}
