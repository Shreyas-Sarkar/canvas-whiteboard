import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { mkdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';
import { startBoardServer } from '../support/board-server.js';
import { startLocalStorage } from '../support/local-storage.js';
import { demoUsers, seededArtwork } from '../support/collaboration-board.js';

test('two independent sessions share and edit one board, then enforce role changes', { timeout: 90_000 }, async t => {
  let failedDeletePath;
  const storageEnv = await startLocalStorage(t, { failDelete: path => path === failedDeletePath });
  const { base, request, databaseUrl } = await startBoardServer(t, {
    port: 4194, dbPort: 55487, hostname: 'localhost', users: demoUsers, storageEnv,
  });
  const id = crypto.randomUUID();
  const path = '/' + id;
  const editorOrigin = 'http://127.0.0.1:4194';
  const editorUrl = editorOrigin + '/boards' + path;
  const ownerUrl = base + '/boards' + path;
  const guest = demoUsers['127.0.0.1'];
  assert.equal((await request('', 'POST', { id })).status, 201);
  assert.equal((await request(path, 'PUT', {
    title: 'Quarterly review', revision: 0, background: 'dots', elements: seededArtwork(),
  })).status, 200);
  assert.equal((await request(path, 'GET', undefined, guest.id)).status, 404);

  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const [ownerSession, editorSession] = await Promise.all([
    browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }),
    browser.newContext({ viewport: { width: 1440, height: 900 } }),
  ]);
  const [owner, editor] = await Promise.all([ownerSession.newPage(), editorSession.newPage()]);
  for (const page of [owner, editor]) {
    page.on('pageerror', error => console.error('Browser:', error.message));
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  const canvas = page => page.getByLabel('Whiteboard canvas');
  const note = (page, value) => canvas(page).locator('[data-element-type="sticky"]').filter({ hasText: value });
  const dialog = owner.getByRole('dialog');
  const closeShare = () => owner.keyboard.press('Escape');

  await owner.goto(base);
  await expect(owner.getByRole('heading', {name:/A whiteboard for/})).toBeVisible();
  await owner.getByRole('link', {name:'Explore the sample', exact:true}).click();
  await expect(canvas(owner)).toBeVisible();
  await expect(owner.getByText('View only', {exact:true})).toBeVisible();
  await expect(button(owner, 'Rectangle')).toHaveCount(0);
  await button(owner, 'Zoom in').click();
  await button(owner, 'Fit board').click();
  await button(owner, 'Create your board').click();
  await expect(owner.getByLabel('Email', {exact:true})).toBeVisible();
  console.log('PASS public landing, read-only sample, zoom and sign-up entry');

  await Promise.all([owner.goto(ownerUrl), editor.goto(editorUrl)]);
  await expect(canvas(owner)).toBeVisible();
  await expect(editor.getByRole('alert')).toContainText('unavailable');
  await button(owner, 'Share').click();
  const ownerRow = dialog.getByRole('listitem').filter({ hasText: demoUsers.localhost.email });
  await expect(ownerRow.getByText('Owner', { exact: true })).toBeVisible();
  await expect(ownerRow.getByRole('button')).toHaveCount(0);
  await dialog.getByLabel('Invite by email', { exact: true }).fill(guest.email);
  await dialog.getByLabel('Invite role', { exact: true }).selectOption('editor');
  await dialog.getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(dialog.getByLabel('Role for ' + guest.email)).toHaveValue('editor');
  await dialog.getByRole('button', { name: 'Copy link', exact: true }).click();
  assert.equal(await owner.evaluate(() => navigator.clipboard.readText()), ownerUrl);
  await closeShare();
  await editor.goto(editorOrigin + '/boards');
  await editor.getByRole('link', { name: /Quarterly review/ }).click();
  await expect(canvas(editor)).toBeVisible();
  await expect(owner.getByRole('img', { name: guest.name })).toBeVisible();
  await expect(editor.getByRole('img', { name: 'Maya Rao' })).toBeVisible();
  await editor.mouse.move(1100, 470);
  await expect(owner.locator('.boardPeerLabel').filter({ hasText: guest.name })).toBeVisible();
  console.log('PASS verified-email invitation, unrelated account denial, shared dashboard, presence and live cursor');

  async function addNote(page, message, x, y) {
    await button(page, 'Place or edit sticky note').click();
    await page.mouse.click(x, y);
    await page.getByRole('textbox', { name: 'Sticky note', exact: true }).fill(message);
    await button(page, 'Save note').click();
    await expect(page.locator('.noteForm')).toHaveCount(0);
  }

  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  let arrivals = 0;
  const holdFirstWrite = page => page.route('**/api/boards/' + id, async route => {
    if (route.request().method() !== 'PUT' || arrivals >= 2) return route.continue();
    arrivals += 1;
    if (arrivals === 2) release();
    await waiting;
    return route.continue();
  });
  await Promise.all([holdFirstWrite(owner), holdFirstWrite(editor)]);
  await Promise.all([addNote(owner, 'From Maya', 1240, 525), addNote(editor, 'From Alex', 1230, 375)]);
  for (const page of [owner, editor]) {
    await expect(note(page, 'From Maya')).toBeVisible();
    await expect(note(page, 'From Alex')).toBeVisible();
    await page.unroute('**/api/boards/' + id);
  }
  assert.equal(arrivals, 2);
  console.log('PASS concurrent edits survive on both screens without a refresh');

  await button(owner, 'Undo').click();
  await expect(note(owner, 'From Maya')).toHaveCount(0);
  await expect(note(editor, 'From Maya')).toHaveCount(0);
  await expect(note(owner, 'From Alex')).toBeVisible();
  await button(owner, 'Redo').click();
  for (const page of [owner, editor]) {
    await expect(note(page, 'From Maya')).toBeVisible();
    await expect(note(page, 'From Alex')).toBeVisible();
  }
  console.log('PASS undo and redo after a teammate edit change only your own work');

  const makePng = async color => Buffer.from(await editor.evaluate(color => {
    const bitmap = document.createElement('canvas');
    bitmap.width = 140;
    bitmap.height = 100;
    const ctx = bitmap.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 140, 100);
    return bitmap.toDataURL('image/png').split(',')[1];
  }, color), 'base64');
  const png = await makePng('#276d4c');
  await editor.getByLabel('Choose an image').setInputFiles({ name:'shared.png', mimeType:'image/png', buffer:png });
  await expect(canvas(owner).getByLabel('Uploaded image')).toBeVisible({ timeout: 12_000 });
  await expect(canvas(editor).getByLabel('Uploaded image')).toBeVisible();

  const chartCard = canvas(editor).locator('[data-element-type="chart"]').first();
  const chartBounds = await chartCard.boundingBox();
  await button(editor, 'Select').click();
  await editor.mouse.dblclick(chartBounds.x + 50, chartBounds.y + 55);
  const chart = editor.getByRole('dialog');
  await chart.getByRole('textbox', { name: 'Title', exact: true }).fill('Live revenue');
  await chart.getByRole('spinbutton', { name: 'Row 1 value' }).fill('78');
  await button(editor, 'Save chart').click();
  await expect(canvas(owner).getByText('Live revenue', { exact: true })).toBeVisible();
  await button(editor, 'Add emoji').click();
  await button(editor, 'Sparkles').click();
  await editor.mouse.click(1040, 550);
  await expect(canvas(owner).locator('[data-element-type="emoji"]')).toHaveCount(2);
  console.log('PASS editor image upload, chart edit and emoji are visible in owner session');

  await editor.goto('about:blank');
  await expect(owner.getByRole('img', { name: guest.name })).toHaveCount(0);
  await addNote(owner, 'While offline', 1045, 680);
  await editor.goto(editorUrl);
  await expect(note(editor, 'While offline')).toBeVisible();
  await expect(owner.getByRole('img', { name: guest.name })).toBeVisible();
  console.log('PASS presence clears on disconnect and the returning session loads missed edits');

  let failedRefresh = false;
  const refreshPath = '**/api/boards/' + id;
  await editor.route(refreshPath, route => {
    if (route.request().method() !== 'GET' || failedRefresh) return route.continue();
    failedRefresh = true;
    return route.fulfill({ status: 503, json: { error: 'Temporary test error' } });
  });
  await addNote(owner, 'Retry worked', 1100, 710);
  await expect(editor.getByLabel('Board updates delayed. Retrying.', { exact: true })).toBeVisible();
  await expect(note(editor, 'Retry worked')).toBeVisible();
  await expect(editor.getByLabel('Board updates delayed. Retrying.', { exact: true })).toHaveCount(0);
  await editor.unroute(refreshPath);
  console.log('PASS a transient board refresh retries even when no more edits arrive');

  const evidence = '.impeccable/review/collaboration';
  await mkdir(evidence, { recursive: true });
  await editor.mouse.move(1150, 620);
  await expect(owner.locator('.boardPeerLabel').filter({ hasText: guest.name })).toBeVisible();
  await owner.screenshot({ path: evidence + '/maya-owner.png' });
  await owner.mouse.move(1070, 460);
  await expect(editor.locator('.boardPeerLabel').filter({ hasText: 'Maya Rao' })).toBeVisible();
  await editor.screenshot({ path: evidence + '/alex-editor.png' });
  for (const format of ['SVG', 'PNG']) {
    await button(owner, 'Export').click();
    const downloading = owner.waitForEvent('download');
    await button(owner, 'Export ' + format).click();
    const download = await downloading;
    const bytes = await readFile(await download.path());
    if (format === 'SVG') {
      assert.match(bytes.toString(), /Live revenue/);
      assert.match(bytes.toString(), /data:image\/png;base64,/);
      assert.match(bytes.toString(), /From Alex/);
    } else {
      assert.equal(bytes.subarray(1,4).toString(), 'PNG');
      assert.ok(bytes.readUInt32BE(16) > 1000);
    }
  }
  console.log('PASS both exports use the shared board, including the remote chart and image');

  async function openNote(page, text) {
    await button(page, 'Place or edit sticky note').click();
    const bounds = await note(page, text).boundingBox();
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(page.getByRole('textbox', { name: 'Sticky note', exact: true })).toHaveValue(text);
  }
  for (const page of [owner, editor]) {
    await openNote(page, 'From Maya');
  }
  await owner.getByRole('textbox', { name: 'Sticky note', exact: true }).fill('Saved by Maya');
  await button(owner, 'Save note').click();
  await expect(owner.getByText('All changes saved', { exact: true })).toBeVisible();
  await editor.getByRole('textbox', { name: 'Sticky note', exact: true }).fill('Stale Alex draft');
  await button(editor, 'Save note').click();
  await expect(editor.getByRole('alert')).toContainText('Someone else changed the same item');
  let unloadWarnings = 0;
  const dismissUnload = async message => {
    if (message.type() === 'beforeunload') unloadWarnings += 1;
    await message.dismiss();
  };
  editor.on('dialog', dismissUnload);
  await editor.getByLabel('Dashboard', { exact: true }).click({ noWaitAfter: true });
  await expect.poll(() => unloadWarnings).toBe(1);
  await expect(note(editor, 'Stale Alex draft')).toBeVisible();
  await button(editor, 'Discard draft and reload').click({ noWaitAfter: true });
  await expect(note(editor, 'Saved by Maya')).toBeVisible();
  assert.equal(unloadWarnings, 1, 'Explicitly discarding the draft should not prompt again');
  editor.off('dialog', dismissUnload);
  console.log('PASS same-note conflict protects the unsaved draft and reloads the committed version on request');

  const firstSave = Promise.withResolvers();
  const resumeFirst = Promise.withResolvers();
  const rebasedSave = Promise.withResolvers();
  const resumeRebased = Promise.withResolvers();
  let saveRequests = 0;
  const savePath = '**/api/boards/' + id;
  await editor.route(savePath, async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    saveRequests += 1;
    if (saveRequests === 1) {
      firstSave.resolve();
      await resumeFirst.promise;
      return route.continue();
    }
    if (saveRequests !== 2) return route.continue();
    const response = await route.fetch();
    rebasedSave.resolve(response.status());
    await resumeRebased.promise;
    await route.fulfill({ response });
  });
  try {
    await addNote(editor, 'Alex first save', 1200, 697);
    await firstSave.promise;
    await openNote(owner, 'Saved by Maya');
    await owner.getByRole('textbox', { name: 'Sticky note', exact: true }).fill('Maya wins race');
    await button(owner, 'Save note').click();
    await expect(owner.getByText('All changes saved', { exact: true })).toBeVisible();
    resumeFirst.resolve();
    assert.equal(await rebasedSave.promise, 200);
    await openNote(editor, 'Saved by Maya');
    await editor.getByRole('textbox', { name: 'Sticky note', exact: true }).fill('Alex later draft');
    await button(editor, 'Save note').click();
    resumeRebased.resolve();
    await expect(editor.getByRole('alert')).toContainText('Someone else changed the same item');
    await expect(note(editor, 'Alex later draft')).toBeVisible();
    await expect(button(editor, 'Retry save')).toHaveCount(0);
    await expect(note(owner, 'Maya wins race')).toBeVisible();
    await expect(note(owner, 'Alex first save')).toBeVisible();
  } finally {
    resumeFirst.resolve();
    resumeRebased.resolve();
    await editor.unroute(savePath);
  }
  await button(editor, 'Discard draft and reload').click();
  await expect(note(editor, 'Maya wins race')).toBeVisible();
  console.log('PASS a delayed rebased response preserves both versions and does not overwrite the teammate’s edit');

  async function replaceLegacyImage(bytes) {
    const image = await request(path + '/image', 'POST', { size: bytes.length });
    assert.equal(image.status, 200);
    const { url } = await image.json();
    const uploaded = await fetch(new URL(url, base), { method: 'PUT', body: bytes, headers: { 'Content-Type': 'image/png' } });
    assert.equal(uploaded.status, 200);
    const completed = await request(path + '/image/complete', 'POST', { sha256: createHash('sha256').update(bytes).digest('hex') });
    assert.equal(completed.status, 200);
  }
  await replaceLegacyImage(png);
  const oldImage = await request(path + '/image', 'GET', undefined, guest.id);
  assert.equal(oldImage.status, 200);
  const oldImageUrl = new URL((await oldImage.json()).url, base);
  const oldVersion = oldImageUrl.pathname.split('/').at(-1).replace(/\.png$/, '');
  assert.deepEqual(Buffer.from(await (await fetch(oldImageUrl)).arrayBuffer()), png);

  const editorLibrary = await editorSession.newPage();
  const libraryConnected = editorLibrary.waitForResponse(response => response.url() === editorOrigin + '/api/boards?offset=0'
    && response.status() === 200);
  await editorLibrary.goto(editorOrigin + '/boards');
  await libraryConnected;
  await expect(editorLibrary.getByRole('link', { name: /Quarterly review/ })).toBeVisible();

  await button(editor, 'Insert chart').click();
  await expect(editor.getByRole('dialog')).toBeVisible();
  await button(owner, 'Share').click();
  await dialog.getByLabel('Role for ' + guest.email).selectOption('viewer');
  await expect(dialog.getByLabel('Role for ' + guest.email)).toHaveValue('viewer');
  await expect(editor.getByText('View only', { exact: true })).toBeVisible();
  await expect(editor.getByRole('dialog')).toHaveCount(0);
  await expect(button(editor, 'Rectangle')).toHaveCount(0);
  await expect(button(editor, 'Upload image')).toHaveCount(0);
  const latest = await (await request(path)).json();
  assert.equal((await request(path, 'PUT', { ...latest, title:'Blocked viewer write' }, guest.id)).status, 403);
  const imageAssetId = latest.elements.find(element => element.type === 'image').assetId;
  assert.equal((await request(path + '/assets/' + imageAssetId, 'GET', undefined, guest.id)).status, 200);
  await closeShare();
  await addNote(owner, 'After demotion', 1230, 755);
  await expect(note(editor, 'After demotion')).toBeVisible();
  await button(owner, 'Share').click();
  await dialog.getByRole('button', { name: 'Remove ' + guest.email, exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText('no longer have access');
  await expect(canvas(editor)).toHaveCount(0);
  await expect(editorLibrary.getByRole('link', { name: /Quarterly review/ })).toHaveCount(0);
  assert.equal((await request(path + '/assets/' + imageAssetId, 'GET', undefined, guest.id)).status, 404);
  console.log('PASS live demotion blocks writes and revocation closes the open board and media access');

  failedDeletePath = oldImageUrl.pathname.replace('/api/media/', '/uploads/');
  await replaceLegacyImage(await makePng('#1b78df'));
  await replaceLegacyImage(await makePng('#cf241d'));
  const oldRead = await fetch(oldImageUrl);
  assert.equal(oldRead.status, 200);
  assert.deepEqual(Buffer.from(await oldRead.arrayBuffer()), png);
  assert.equal((await request(path + '/image', 'GET', undefined, guest.id)).status, 404);
  console.log('PASS a revoked reader’s old legacy image URL cannot return later replacements');

  const pool = new pg.Pool({ connectionString: databaseUrl });
  try {
    const queued = await pool.query('SELECT version FROM board_image_versions WHERE board_id=$1 AND version=$2', [id, oldVersion]);
    assert.equal(queued.rowCount, 1);
    failedDeletePath = undefined;
    Object.assign(process.env, storageEnv);
    const { removeRetiredImage } = await import('../../apps/api/src/features/boards/image-versions.js');
    await removeRetiredImage(pool, id, oldVersion);
    assert.equal((await fetch(oldImageUrl)).status, 404);
    assert.equal((await pool.query('SELECT version FROM board_image_versions WHERE board_id=$1 AND version=$2', [id, oldVersion])).rowCount, 0);
  } finally { await pool.end(); }
  console.log('PASS a storage deletion failure leaves durable cleanup intent and a later attempt succeeds');

  await editor.getByRole('link', { name: 'Your whiteboards', exact: true }).click();
  await expect(editor.getByText('0 boards', { exact: true })).toBeVisible();
  await expect(editor.getByRole('link', { name: /Quarterly review/ })).toHaveCount(0);
  await editor.goto(editorUrl);
  await expect(editor.getByRole('alert')).toContainText('unavailable');
  await closeShare();
  await addNote(owner, 'Solo edit', 1260, 710);
  await expect(owner.getByText('All changes saved', { exact: true })).toBeVisible();
  await button(owner, 'Share').click();
  await dialog.getByLabel('Invite by email', { exact: true }).fill(guest.email);
  await dialog.getByLabel('Invite role', { exact: true }).selectOption('editor');
  await dialog.getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(dialog.getByLabel('Role for ' + guest.email)).toHaveValue('editor');
  await expect(editorLibrary.getByRole('link', { name: /Quarterly review/ })).toBeVisible();
  await closeShare();
  await editor.getByRole('link', { name: 'Your whiteboards', exact: true }).click();
  await editor.getByRole('link', { name: /Quarterly review/ }).click();
  await expect(note(editor, 'Solo edit')).toBeVisible();
  await addNote(editor, 'Alex rejoined', 1180, 610);
  await expect(note(owner, 'Alex rejoined')).toBeVisible();
  console.log('PASS re-invited editor finds the board and can make a live edit again');
});
