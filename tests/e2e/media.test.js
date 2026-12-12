import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchWithBlockedNeon } from '../support/blocked-neon.js';
import { expect } from '@playwright/test';
import pg from 'pg';
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import test from 'node:test';
import { startBoardServer } from '../support/board-server.js';
import { requireDevBranch } from '../support/require-dev-branch.js';
import { maxElements } from '../../packages/board-elements/validation.js';

test('uploads images, edits every chart type, transforms emoji and exports the full board', { timeout: 100_000 }, async t => {
  requireDevBranch();
  const storageEnv = Object.fromEntries(
    ['AWS_ENDPOINT_URL_S3', 'AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'].map(key => {
      assert.ok(process.env[key], 'Missing Neon storage configuration: ' + key);
      return [key, process.env[key]];
    }),
  );
  const { base, request, databaseUrl } = await startBoardServer(t, { hostname: 'localhost', port: 4173, storageEnv });
  const boardId = crypto.randomUUID();
  const otherBoardId = crypto.randomUUID();
  const assetsPrefix = `boards/${boardId}/assets/`;
  const s3 = new S3Client({ forcePathStyle: true });
  t.after(async () => {
    const list = new ListObjectsV2Command({ Bucket: 'uploads', Prefix: assetsPrefix });
    try {
      const { Contents = [] } = await s3.send(list);
      if (Contents.length) {
        const { Errors = [] } = await s3.send(new DeleteObjectsCommand({
          Bucket: 'uploads',
          Delete: { Objects: Contents.map(({ Key }) => ({ Key })) },
        }));
        assert.equal(Errors.length, 0);
        assert.equal((await s3.send(list)).Contents?.length ?? 0, 0);
        console.log('PASS removed synthetic Neon storage objects');
      }
    } finally {
      s3.destroy();
    }
  });
  assert.equal((await request('', 'POST', { id: boardId })).status, 201);
  assert.equal((await request('', 'POST', { id: otherBoardId })).status, 201);

  const browser = await launchWithBlockedNeon([storageEnv.AWS_ENDPOINT_URL_S3]);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  page.on('pageerror', error => console.error('Browser:', error.message));
  page.on('response', response => {
    if (response.status() >= 400) console.error('Browser HTTP', response.status(), new URL(response.url()).pathname);
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const canvas = page.getByLabel('Whiteboard canvas');
  const items = type => canvas.locator(`[data-element-type="${type}"]`);
  const item = id => canvas.locator(`[data-element-id="${id}"]`);
  const worldMidpoint = locator => locator.evaluate(node => {
    const { x, y, width, height } = node.getBBox();
    const point = new DOMPoint(x + width / 2, y + height / 2).matrixTransform(node.getScreenCTM());
    return { x: point.x, y: point.y };
  });
  const drag = async (x, y, toX, toY) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 8 });
    await page.mouse.up();
  };
  const saved = async () => {
    await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible();
    const response = await request('/' + boardId);
    assert.equal(response.status, 200);
    return response.json();
  };
  const makeImage = async (color, mime) => Buffer.from(await page.evaluate(({ color, mime }) => {
    const bitmap = document.createElement('canvas');
    bitmap.width = 120;
    bitmap.height = 80;
    const ctx = bitmap.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 120, 80);
    return bitmap.toDataURL(mime).split(',')[1];
  }, { color, mime }), 'base64');

  await page.goto(base + '/boards/' + boardId);
  await expect(canvas).toBeVisible();
  await page.getByLabel('Board title', { exact: true }).fill('Quarterly review');
  await page.getByLabel('Board title', { exact: true }).press('Enter');
  await button('Zoom out').click();
  const input = page.locator('input[type="file"][aria-label="Choose an image"]');
  const png = await makeImage('#079d76', 'image/png');
  const jpeg = await makeImage('#1b78df', 'image/jpeg');
  await input.setInputFiles({ name: 'green.png', mimeType: 'image/png', buffer: png });
  await expect(items('image')).toHaveCount(1, { timeout: 15_000 });
  const first = (await saved()).elements[0];
  const center = await worldMidpoint(item(first.id));
  await drag(center.x, center.y, 405, 132);
  await input.setInputFiles({ name: 'blue.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await expect(items('image')).toHaveCount(2, { timeout: 15_000 });
  const secondCenter = await worldMidpoint(items('image').last());
  await drag(secondCenter.x, secondCenter.y, 1010, 132);
  const withImages = await saved();
  assert.notEqual(withImages.elements[0].x, first.x);
  const assetUrls = Object.values(withImages.assets);
  assert.equal(assetUrls.length, 2);
  for (const href of assetUrls) {
    const unsigned = new URL(href, base);
    assert.equal(unsigned.origin, base);
    assert.match(unsigned.pathname, /^\/api\/media\//);
    const altered = new URL(href.replace(boardId, otherBoardId), base);
    assert.equal((await page.request.get(altered.href)).status(), 403);
    assert.equal((await page.request.put(unsigned.href, { data: png })).status(), 403);
    unsigned.search = '';
    const publicRead = await page.request.get(unsigned.href);
    assert.ok([401, 403, 404].includes(publicRead.status()), 'Unsigned asset read must be denied');
  }
  const fresh = await request('/' + otherBoardId + '/assets/' + first.assetId);
  assert.equal(fresh.status, 404);
  const stolen = await request('/' + otherBoardId, 'PUT', {
    revision: 0, elements: [first], title: 'Unauthorized image ref', background: 'dots',
  });
  assert.equal(stolen.status, 400);
  console.log('PASS proxied private Neon PNG and JPEG uploads, independent placement, and asset authorization');

  await button('Add emoji').click();
  await button('Sparkles').click();
  await page.mouse.click(635, 105);
  await expect(items('emoji')).toHaveCount(1);
  const emoji = (await saved()).elements.find(element => element.type === 'emoji');
  const emojiCenter = await worldMidpoint(item(emoji.id));
  await drag(emojiCenter.x, emojiCenter.y, emojiCenter.x + 60, emojiCenter.y + 30);
  const resize = await page.getByLabel('Resize selection').boundingBox();
  await drag(resize.x + resize.width / 2, resize.y + resize.height / 2, resize.x + 24, resize.y + 25);
  const rotate = await page.getByLabel('Rotate selection').boundingBox();
  await drag(rotate.x + rotate.width / 2, rotate.y + rotate.height / 2, rotate.x + 32, rotate.y + 20);
  const changedEmoji = (await saved()).elements.find(element => element.id === emoji.id);
  assert.ok(changedEmoji.x > emoji.x && changedEmoji.w > emoji.w);
  assert.notEqual(changedEmoji.rotation, 0);
  console.log('PASS emoji placement, move, resize, rotate, and save');

  const chart = page.getByRole('dialog');
  const charts = [
    ['Bar', 'Quarterly revenue', 72, [423, 345]],
    ['Line', 'Pipeline trend', -18, [1017, 345]],
    ['Pie', 'Project mix', 55, [423, 694]],
    ['Donut', 'Revenue share', 25, [1017, 694]],
  ];
  for (const [type, title, value, position] of charts) {
    await button('Insert chart').click();
    await expect(chart).toBeVisible();
    await chart.getByRole('radio', { name: type, exact: true }).check();
    await chart.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
    if (type === 'Pie') {
      await chart.getByRole('spinbutton', { name: 'Row 1 value' }).fill('-1');
      await chart.getByRole('button', { name: 'Save chart' }).click();
      await expect(chart.getByRole('alert').first()).toBeVisible();
    }
    await chart.getByRole('spinbutton', { name: 'Row 1 value' }).fill(String(value));
    await chart.getByRole('button', { name: 'Save chart' }).click();
    await expect(chart).toHaveCount(0);
    const element = items('chart').last();
    const chartCenter = await worldMidpoint(element);
    await drag(chartCenter.x, chartCenter.y, ...position);
  }
  await expect(items('chart')).toHaveCount(4);
  const planned = await saved();
  const firstChart = planned.elements.find(element => element.type === 'chart');
  assert.deepEqual(planned.elements.filter(element => element.type === 'chart').map(element => element.chart.type), ['bar', 'line', 'pie', 'donut']);
  const bar = item(firstChart.id);
  const barCenter = await worldMidpoint(bar);
  await page.mouse.dblclick(barCenter.x, barCenter.y);
  await expect(chart.getByRole('heading', { name: 'Edit chart' })).toBeVisible();
  await chart.getByRole('textbox', { name: 'Title', exact: true }).fill('Adjusted revenue');
  await chart.getByRole('spinbutton', { name: 'Row 1 value' }).fill('124');
  await chart.getByRole('button', { name: 'Add row' }).click();
  await chart.getByRole('textbox', { name: 'Row 5 label' }).fill('Q5');
  await chart.getByRole('spinbutton', { name: 'Row 5 value' }).fill('38');
  await chart.getByRole('button', { name: 'Save chart' }).click();
  const edited = await saved();
  const persistedBar = edited.elements.find(element => element.id === firstChart.id);
  assert.equal(persistedBar.chart.title, 'Adjusted revenue');
  assert.equal(persistedBar.chart.rows[0].value, 124);
  assert.equal(persistedBar.chart.rows[4].label, 'Q5');
  assert.equal(persistedBar.chart.rows[4].value, 38);
  console.log('PASS all four chart types, negative line value, and double-click data editing');

  await page.reload();
  await expect(items('chart')).toHaveCount(4);
  await expect(items('image')).toHaveCount(2);
  await expect(items('emoji')).toHaveCount(1);
  await expect(bar.getByText('Adjusted revenue', { exact: true })).toBeVisible();
  const screenshotDir = '.impeccable/review/phase-3';
  await mkdir(screenshotDir, { recursive: true });
  await button('Fit board').click();
  await button('Select').click();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: screenshotDir + '/desktop.png' });
  const savedCenter = await worldMidpoint(bar);
  await page.mouse.dblclick(savedCenter.x, savedCenter.y);
  await expect(chart.getByRole('heading', { name: 'Edit chart' })).toBeVisible();
  await expect(chart.getByRole('spinbutton', { name: 'Row 1 value' })).toHaveValue('124');
  await page.screenshot({ path: screenshotDir + '/chart-editor.png' });
  await page.keyboard.press('Escape');

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto(base + '/boards/' + boardId);
  await expect(phone.getByText('View only', { exact: true })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Export', exact: true })).toBeVisible();
  await expect(phone.locator('[data-element-type="chart"]')).toHaveCount(4);
  const phoneZoom = () => phone.locator('.zoom').getByRole('button', { name: /^\d+%$/ }).innerText();
  const openingZoom = parseInt(await phoneZoom());
  await phone.screenshot({ path: screenshotDir + '/mobile.png' });
  await phone.getByRole('button', { name: 'Fit board', exact: true }).click();
  assert.ok(parseInt(await phoneZoom()) < openingZoom);

  // Pan well past the original art, then add a rectangle outside the current board extent.
  await page.mouse.move(750, 400);
  await page.mouse.wheel(1400, 0);
  await button('Rectangle').click();
  await button('Fill color Pink').click();
  await drag(610, 300, 770, 425);
  const final = await saved();
  const far = final.elements.find(element => element.type === 'rect');
  assert.ok(far.x > Math.max(...edited.elements.map(element => element.x + element.w)) + 100);
  const output = await mkdtemp(join(tmpdir(), 'whiteboard-exports-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  async function download(format) {
    await button('Export').click();
    const downloading = page.waitForEvent('download');
    await button('Export ' + format).click();
    const file = await downloading;
    assert.equal(file.suggestedFilename(), 'Quarterly review.' + format.toLowerCase());
    const path = join(output, file.suggestedFilename());
    await file.saveAs(path);
    return path;
  }

  const svgPath = await download('SVG');
  const pngPath = await download('PNG');
  const pngBytes = await readFile(pngPath);
  assert.deepEqual([...pngBytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const separate = await browser.newContext({ offline: true });
  const external = await separate.newPage();
  await external.goto(pathToFileURL(svgPath).href);
  const svg = external.locator('svg').first();
  const [x, y, width, height] = (await svg.getAttribute('viewBox')).split(' ').map(Number);
  assert.ok(x + width > far.x + far.w && y + height > far.y + far.h);
  await expect(external.locator('svg image[href^="data:image/png;base64,"]')).toHaveCount(2);
  await expect(external.locator('[data-element-type="chart"]')).toHaveCount(4);
  await expect(external.locator('[data-element-type="emoji"]')).toHaveCount(1);
  assert.ok(pngBytes.readUInt32BE(16) > 1440);
  assert.ok(pngBytes.readUInt32BE(20) > 0);
  await external.goto(pathToFileURL(pngPath).href);
  const pixels = await external.evaluate(async () => {
    const image = document.images[0];
    await image.decode();
    const bitmap = document.createElement('canvas');
    bitmap.width = image.naturalWidth;
    bitmap.height = image.naturalHeight;
    const ctx = bitmap.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    let green = 0;
    let blue = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (r < 12 && Math.abs(g - 157) < 4 && Math.abs(b - 118) < 4) green += 1;
      if (Math.abs(r - 27) < 5 && Math.abs(g - 120) < 5 && Math.abs(b - 223) < 5) blue += 1;
    }
    return { green, blue };
  });
  assert.ok(pixels.green > 200 && pixels.blue > 200, JSON.stringify(pixels));
  await separate.close();
  console.log(`PASS standalone SVG and PNG open offline, include the off-screen rectangle and rasterize both images (${pngBytes.readUInt32BE(16)}×${pngBytes.readUInt32BE(20)})`);

  await page.getByLabel('Dashboard').click();
  const thumbnail = page.getByRole('link', { name: /Quarterly review/ }).getByLabel('Board preview');
  await expect(thumbnail.locator('[data-element-id]')).toHaveCount(final.elements.length);
  console.log('PASS dashboard previews and phone viewing');

  await page.getByRole('link', { name: /Quarterly review/ }).click();
  const webp = await makeImage('#b42a86', 'image/webp');
  await input.setInputFiles({ name: 'magenta.webp', mimeType: 'image/webp', buffer: webp });
  await expect(items('image')).toHaveCount(3, { timeout: 15_000 });
  await saved();
  await page.reload();
  await expect(items('image')).toHaveCount(3);
  console.log('PASS WebP conversion, private upload and reload');

  const latest = await saved();
  const copiedImage = latest.elements.filter(element => element.type === 'image').at(-1);
  await button('Fit board').click();
  await button('Select').click();
  const copiedCenter = await worldMidpoint(item(copiedImage.id));
  await page.mouse.click(copiedCenter.x, copiedCenter.y);
  await expect(button('Duplicate selection')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+C');
  const refreshed = page.waitForResponse(async response => response.url() === base + '/api/boards/' + boardId
    && response.request().method() === 'GET' && response.ok() && !Object.hasOwn((await response.json()).assets, copiedImage.assetId));
  await page.keyboard.press('Delete');
  await expect(items('image')).toHaveCount(2);
  await refreshed;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const recoveredAsset = page.waitForResponse(response => response.url() === base + '/api/boards/' + boardId + '/assets/' + copiedImage.assetId && response.ok());
  await page.keyboard.press('ControlOrMeta+V');
  await recoveredAsset;
  await expect(items('image')).toHaveCount(3);
  assert.ok((await saved()).elements.some(element => element.assetId === copiedImage.assetId && element.id !== copiedImage.id));
  console.log('PASS an image can be pasted after its placement was deleted and autosaved');

  const beforeFull = await saved();
  const full = Array.from({ length: maxElements }, (_, index) => ({
    id: crypto.randomUUID(), type: 'rect', x: index * 8, y: 0, w: 12, h: 12, rotation: 0,
    stroke: '#303c36', strokeWidth: 1, fill: 'none', sketch: false,
  }));
  const path = '/' + boardId;
  assert.equal((await request(path, 'PUT', { ...beforeFull, elements: full })).status, 200);
  const retryBytes = await makeImage('#8b332c', 'image/png');
  const init = { size: retryBytes.length, sha256: createHash('sha256').update(retryBytes).digest('hex'), contentType: 'image/png' };
  assert.equal((await request(path + '/assets/init', 'POST', init)).status, 409);
  const afterFull = await (await request(path)).json();
  assert.equal((await request(path, 'PUT', { ...afterFull, elements: beforeFull.elements })).status, 200);
  const initialized = await request(path + '/assets/init', 'POST', init);
  assert.equal(initialized.status, 201);
  const { id: retryId, uploadUrl, headers } = await initialized.json();
  const destination = new URL(uploadUrl, base);
  assert.equal(destination.origin, base);
  assert.equal((await fetch(destination)).status, 403);
  assert.equal((await fetch(destination, { method: 'PUT', headers, body: retryBytes.subarray(1) })).status, 400);
  assert.equal((await fetch(destination, { method:'PUT', headers, body: retryBytes })).status, 200);
  assert.equal((await request(path + '/assets/' + retryId + '/complete', 'POST')).status, 200);
  const retry = await request(path + '/assets/init', 'POST', init);
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).image.id, retryId);
  const check = new pg.Client({ connectionString: databaseUrl });
  await check.connect();
  try {
    await check.query("UPDATE board_assets SET expires_at=clock_timestamp()-interval '1 second' WHERE board_id=$1", [boardId]);
    const renewed = await request(path + '/assets/init', 'POST', init);
    assert.equal(renewed.status, 201);
    assert.notEqual((await renewed.json()).id, retryId);
    assert.equal((await request(path + '/assets/' + retryId)).status, 404);
    assert.equal((await request(path + '/assets/' + copiedImage.assetId)).status, 200);
  } finally { await check.end(); }
  console.log('PASS full-board rejection, upload retry, and expired unplaced slot recovery preserve placed images');
});
