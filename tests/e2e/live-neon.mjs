// Opt-in smoke test. Creates one synthetic Neon user and a private test board.
import { launchWithBlockedNeon } from '../support/blocked-neon.js';
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { requireDevBranch } from '../support/require-dev-branch.js';

requireDevBranch();

const base = 'http://localhost:4173';
const endpoints = [process.env.NEON_AUTH_BASE_URL || process.env.NEON_AUTH_URL, process.env.AWS_ENDPOINT_URL_S3];
const browser = await launchWithBlockedNeon(endpoints);
try {
  const page = await browser.newPage();
  const directRequests = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== base) directRequests.push(url.hostname);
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
  const unsignedUrl = new URL(signedUrl, base);
  assert.equal(unsignedUrl.origin, base);
  assert.match(unsignedUrl.pathname, /^\/api\/media\//);
  await image.evaluate(async node => {
    const bitmap = new Image();
    bitmap.src = node.getAttribute('href');
    await bitmap.decode();
  });
  unsignedUrl.search = '';
  const anonymousResponse = await page.request.get(unsignedUrl.href);
  assert.ok([401, 403, 404].includes(anonymousResponse.status()), 'Unsigned object read must be denied');
  const signedDownload = await page.request.get(new URL(signedUrl, base).href);
  assert.equal(signedDownload.status(), 200);
  assert.deepEqual(await signedDownload.body(), png);
  console.log('PASS Neon private Object Storage proxied upload, reload and byte-for-byte signed read');

  for (const format of ['SVG', 'PNG']) {
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export ' + format, exact: true }).click();
    const file = await downloading;
    const bytes = await readFile(await file.path());
    if (format === 'SVG') assert.ok(bytes.toString().includes(png.toString('base64')));
    else assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  }
  console.log('PASS both exports with Neon Auth and Storage DNS blocked');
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
