import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { startBoardServer } from '../support/board-server.js';

test('draws, edits, styles and reopens a database diagram', { timeout: 90_000 }, async t => {
  const { base, request } = await startBoardServer(t);
  const boardId = crypto.randomUUID();
  const note = { id: crypto.randomUUID(), x: 245, y: 275, text: 'Legacy schema note' };
  assert.equal((await request('', 'POST', { id: boardId })).status, 201);
  assert.equal((await request('/' + boardId, 'PUT', {
    notes: [note], revision: 0, title: 'Database schema',
  })).status, 200);

  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => console.error('Browser:', error.message));
  page.on('response', response => { if (!response.ok() && response.status() >= 400) console.error('HTTP', response.status(), new URL(response.url()).pathname); });
  const button = name => page.getByRole('button', { name, exact: true });
  const canvas = page.getByLabel('Whiteboard canvas', { exact: true });
  const items = canvas.locator('[data-element-id]');
  const item = id => canvas.locator(`[data-element-id="${id}"]`);
  const drag = async (x, y, endX, endY) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(endX, endY, { steps: 9 });
    await page.mouse.up();
  };
  const shape = async (name, type, points) => {
    await button(name).click();
    const count = await items.count();
    await drag(...points);
    await expect(items).toHaveCount(count + 1);
    await expect(canvas.locator(`[data-element-type="${type}"]`)).toHaveCount(1);
  };
  const text = async (tool, label, value, x, y, submit = 'Save text', width, height, size) => {
    await button(tool).click();
    if (size) await button('Font size ' + size).click();
    if (width && height) await drag(x, y, x + width, y + height);
    else await page.mouse.click(x, y);
    await page.getByRole('textbox', { name: label, exact: true }).fill(value);
    await button(submit).click();
  };
  const pattern = async value => {
    await button('Canvas background').click();
    await button(value).click();
    await expect(canvas).toHaveClass(new RegExp('pattern-' + value.toLowerCase()));
  };
  const saved = async () => {
    await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible();
    const response = await request('/' + boardId);
    assert.equal(response.status, 200);
    return response.json();
  };

  await page.goto(base + '/boards/' + boardId);
  await expect(canvas, 'The authenticated board route should open').toBeVisible();
  await expect(page.locator(`[data-element-id="${note.id}"]`)).toContainText('Legacy schema');
  await page.goto(base + '/boards');
  await expect(page.locator(`[data-element-id="${note.id}"]`)).toContainText('Legacy schema');
  await page.getByRole('link', { name: /Database schema/ }).click();
  await expect(canvas).toBeVisible();
  // The legacy note establishes a fitted camera. Pan it away from the central drawing area.
  await button('Pan canvas').click();
  await drag(700, 450, 950, 600);

  await button('Rectangle').click();
  await button('Fill color Blue').click();
  await button('Stroke color Blue').click();
  await button('Stroke width 4').click();
  await button('Sketch style').click();
  await drag(220, 220, 430, 410);
  const firstRect = await canvas.locator('[data-element-type="rect"]').first().getAttribute('data-element-id');
  await button('Fill color Pink').click();
  await drag(550, 220, 770, 410);
  await shape('Ellipse', 'ellipse', [560, 520, 640, 575]);
  await shape('Diamond', 'diamond', [420, 490, 485, 550]);
  await shape('Arrow', 'arrow', [430, 310, 548, 310]);
  await shape('Line', 'line', [490, 472, 650, 472]);
  await shape('Pen', 'pen', [530, 600, 660, 615]);
  await text('Text', 'Text', 'users', 245, 235, 'Save text', 170, 38);
  await text('Bullets', 'Bullet list', 'id (PK)\nemail\ncreated_at', 245, 277, 'Save text', 170, 115, 14);
  await text('Handwriting', 'Text', 'whiteboards', 575, 235, 'Save text', 170, 43);
  await text('Bullets', 'Bullet list', 'id (PK)\nowner_id (FK)\ntitle', 575, 277, 'Save text', 170, 115, 14);
  await text('Place or edit sticky note', 'Sticky note', 'Foreign key', 980, 330, 'Save note');

  await pattern('Grid');
  await pattern('Plain');
  await pattern('Dots');
  await pattern('Grid');
  const drawn = await saved();
  assert.equal(drawn.elements.length, 13);
  assert.equal(drawn.background, 'grid');
  const original = drawn.elements.find(e => e.id === firstRect);
  assert.equal(original.sketch, true);
  assert.equal(original.strokeWidth, 4);
  assert.equal(original.fill, '#e2ecff');
  assert.equal(drawn.elements.find(e => e.text === 'whiteboards').font, 'hand');
  assert.ok(drawn.elements.find(e => e.type === 'pen').points.length > 2);
  await expect(canvas.getByText('created_at', { exact: true })).toBeVisible();
  await expect(canvas.getByText('owner_id (FK)', { exact: true })).toBeVisible();
  console.log('PASS legacy sticky, twelve new elements, colors, Caveat, sketch and canvas patterns');

  await button('Select').click();
  await page.mouse.click(223, 306);
  await expect(button('Sketch style')).toHaveAttribute('aria-pressed', 'true');
  await mkdir('.impeccable/review/phase-2', { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: '.impeccable/review/phase-2/desktop.png' });
  await drag(197, 189, 785, 425);
  await expect(button('Duplicate selection')).toBeVisible();
  await expect(page.getByLabel('Resize selection')).toBeVisible();
  // Move the selected group 65 screen pixels right, then zoom and resize.
  await drag(390, 374, 455, 397);
  const moved = await saved();
  assert.ok(moved.elements.find(e => e.id === firstRect).x > original.x);
  assert.ok(moved.elements.filter((element, index) => element.x !== drawn.elements[index].x).length >= 2);
  await button('Zoom in').click();
  const resize = await page.getByLabel('Resize selection').boundingBox();
  await drag(resize.x + resize.width / 2, resize.y + resize.height / 2, resize.x + 60, resize.y + 50);
  const resized = await saved();
  assert.ok(resized.elements.find(e => e.id === firstRect).w > original.w);
  const rotate = await page.getByLabel('Rotate selection').boundingBox();
  await drag(rotate.x + rotate.width / 2, rotate.y + rotate.height / 2, rotate.x + 65, rotate.y + 15);
  const rotated = await saved();
  assert.notEqual(rotated.elements.find(e => e.id === firstRect).rotation, 0);
  console.log('PASS marquee, group move, resize and rotation with two zoom levels');

  await button('Duplicate selection').click();
  const copiedCount = await items.count();
  assert.ok(copiedCount > drawn.elements.length);
  await button('Undo').click();
  await expect(items).toHaveCount(drawn.elements.length);
  await button('Redo').click();
  await expect(items).toHaveCount(copiedCount);

  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('ControlOrMeta+C');
  await page.keyboard.press('ControlOrMeta+V');
  await expect(items).toHaveCount(copiedCount * 2);
  await page.keyboard.press('Delete');
  await expect(items).toHaveCount(copiedCount);
  await button('Undo').click();
  await expect(items).toHaveCount(copiedCount * 2);
  await button('Undo').click();
  await button('Undo').click();
  await expect(items).toHaveCount(drawn.elements.length);

  await button('Fit board').click();
  await button('Eraser').click();
  const ellipse = canvas.locator('[data-element-type="ellipse"]');
  const target = await ellipse.boundingBox();
  await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
  await expect(ellipse).toHaveCount(0);
  await button('Undo').click();
  await expect(ellipse).toHaveCount(1);
  await button('Select').click();
  const legacy = await item(note.id).boundingBox();
  await page.mouse.dblclick(legacy.x + legacy.width / 2, legacy.y + legacy.height / 2);
  await page.getByRole('textbox', { name: 'Sticky note', exact: true }).fill('Updated schema note');
  await button('Save note').click();
  await expect(item(note.id)).toContainText('Updated schema');
  await button('Undo').click();
  await expect(item(note.id)).toContainText('Legacy schema');
  await button('Redo').click();
  await expect(item(note.id)).toContainText('Updated schema');
  console.log('PASS duplicate, clipboard copy/paste, delete, erase, text edits, undo and redo');

  const final = await saved();
  await page.reload();
  await expect(item(firstRect)).toBeVisible();
  await expect(items).toHaveCount(final.elements.length);
  await expect(canvas).toHaveClass(/pattern-grid/);
  assert.deepEqual((await saved()).elements, final.elements);
  await button('Fit board').click();
  await button('Select').click();
  const savedRect = final.elements.find(element => element.id === firstRect);
  const edge = await item(firstRect).evaluate((node, height) => {
    const point = new DOMPoint(2, height / 2).matrixTransform(node.getScreenCTM());
    return { x: point.x, y: point.y };
  }, savedRect.h);
  await page.mouse.click(edge.x, edge.y);
  await expect(button('Sketch style')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: '.impeccable/review/phase-2/transformed.png' });
  await page.getByLabel('Dashboard', { exact: true }).click();
  const thumbnail = page.getByLabel('Board preview');
  await expect(thumbnail.locator('[data-element-id]')).toHaveCount(final.elements.length);
  await expect(thumbnail).toHaveClass(/thumbnail-pattern-grid/);

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto(base + '/boards/' + boardId);
  await expect(phone.getByText('View only', { exact: true })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Pen', exact: true })).toHaveCount(0);
  await expect(phone.locator('[data-element-id]')).toHaveCount(final.elements.length);
  await phone.evaluate(() => document.fonts.ready);
  await phone.screenshot({ path: '.impeccable/review/phase-2/mobile.png' });
  console.log('PASS reload preserves geometry and styling, dashboard preview and phone viewing');

  const denseId = crypto.randomUUID();
  const points = Array.from({ length: 2048 }, (_, index) => ({
    x: (index * Math.sqrt(3)) % 1, y: (index * Math.sqrt(2)) % 1,
  }));
  const denseStrokes = Array.from({ length: 16 }, (_, index) => ({
    id: crypto.randomUUID(), type: 'pen', x: index * 5, y: 0, w: 100, h: 90,
    rotation: 0, stroke: '#303c36', fill: 'none', strokeWidth: 2, sketch: false, points,
  }));
  assert.equal((await request('', 'POST', { id: denseId })).status, 201);
  assert.equal((await request('/' + denseId, 'PUT', {
    revision: 0, title: 'Detailed freehand', background: 'dots', elements: denseStrokes,
  })).status, 200);
  await page.goto(base + '/boards/' + denseId);
  await expect(items).toHaveCount(16);
  await page.keyboard.press('ControlOrMeta+A');
  await button('Duplicate selection').click();
  await expect(items).toHaveCount(32);
  await button('Duplicate selection').click();
  await expect(page.getByRole('alert')).toContainText('Board size limit reached');
  await expect(items).toHaveCount(32);
  await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible();
  await page.reload();
  await expect(items).toHaveCount(32);
  console.log('PASS a heavy freehand board saves and the editor blocks oversized changes before autosave');

  const keyboardId = crypto.randomUUID();
  assert.equal((await request('', 'POST', { id: keyboardId })).status, 201);
  await page.goto(base + '/boards/' + keyboardId);
  await expect(canvas).toHaveAttribute('tabindex', '0');
  await canvas.press('Enter');
  await page.getByRole('textbox', { name: 'Sticky note', exact: true }).fill('Keyboard note');
  await page.getByRole('button', { name: 'Save note', exact: true }).press('Enter');
  await expect(canvas.getByText('Keyboard note')).toBeVisible();
  const position = await canvas.locator('g').first().getAttribute('transform');
  await canvas.press('ArrowRight');
  await expect(canvas.locator('g').first()).not.toHaveAttribute('transform', position);
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();

  await button('Rectangle').click();
  await drag(320, 210, 449, 303);
  await expect(items).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(button('Rectangle')).toHaveCount(0);
  await expect.poll(async () => (await (await request('/' + keyboardId)).json()).elements.length).toBe(2);
  console.log('PASS keyboard-only sticky placement and panning, and pending edits save at phone width');

  const wideId = crypto.randomUUID();
  const firstNote = { ...note, x: 0, y: 0, text: 'Start here' };
  assert.equal((await request('', 'POST', { id: wideId })).status, 201);
  assert.equal((await request('/' + wideId, 'PUT', {
    revision: 0, title: 'Wide notes', notes: [firstNote, { ...firstNote, id: crypto.randomUUID(), x: 1600 }],
  })).status, 200);
  await page.goto(base + '/boards/' + wideId);
  const opening = await item(firstNote.id).boundingBox();
  assert.ok(opening.width > 120, 'A wide, chartless board should open with a readable note');
  await page.setViewportSize({ width: 800, height: 900 });
  await button('Fit board').click();
  const [noteBounds, rail] = await Promise.all([item(firstNote.id).boundingBox(), page.getByLabel('Canvas tools').boundingBox()]);
  assert.ok(noteBounds.x >= rail.x + rail.width, 'Fit board must leave the tool rail clear of artwork');
});

test('Sketch visibly changes every outline and arrowhead and survives reload', async t => {
  const { base, request } = await startBoardServer(t);
  const id = crypto.randomUUID();
  assert.equal((await request('', 'POST', { id })).status, 201);
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const click = name => page.getByRole('button', { name, exact: true }).click();
  await page.goto(base + '/boards/' + id);
  const artwork = page.locator('[data-element-id]');
  for (const [index, tool] of ['Line', 'Arrow', 'Diamond', 'Ellipse', 'Rectangle'].entries()) {
    await click(tool);
    for (const sketch of [false, true]) {
      await click(sketch ? 'Sketch style' : 'Solid style');
      const x = 180 + index * 235;
      const y = sketch ? 520 : 260;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 180, y + (index < 2 ? 0 : 120), { steps: 4 });
      await page.mouse.up();
    }
  }
  await expect(artwork).toHaveCount(10);
  // Compare actual stroke positions to the closest point on the matching solid stroke.
  const deviations = await artwork.evaluateAll(groups => groups.flatMap((group, index) => {
    if (index % 2 === 0) return [];
    const clean = groups[index - 1].querySelectorAll('path,ellipse');
    const sketch = [...group.querySelectorAll('path,ellipse')].filter(node => !node.hasAttribute('opacity'));
    return [...clean].map((stroke, i) => {
      const sample = (node, count) => {
        const length = node.getTotalLength();
        return Array.from({ length: count + 1 }, (_, j) => node.getPointAtLength(j * length / count));
      };
      const reference = sample(stroke, 1200);
      return Math.max(...sample(sketch[i], 100).map(p =>
        Math.min(...reference.map(q => Math.hypot(p.x - q.x, p.y - q.y)))));
    });
  }));
  assert.equal(deviations.length, 6);
  for (const [i, part] of ['line', 'shaft', 'head', 'diamond', 'ellipse', 'rectangle'].entries()) {
    assert.ok(deviations[i] > (part === 'head' ? 0.7 : 1.5), part + ' deviation ' + deviations[i]);
  }
  const drawing = () => artwork.evaluateAll(groups => groups.map(group => group.innerHTML));
  const before = await drawing();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(artwork).toHaveCount(10);
  assert.deepEqual(await drawing(), before);
});

test('short drags keep complete words, formatting and hanging bullet indents', async t => {
  const { base, request } = await startBoardServer(t);
  const id = crypto.randomUUID();
  assert.equal((await request('', 'POST', { id })).status, 201);
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base + '/boards/' + id);
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const value = 'Planning weekly meetings\nReview project milestones together';
  const colors = ['Yellow', 'Mint', 'Blue', 'Pink', 'Lavender', 'Peach', 'Gray', 'White', 'No fill'];
  const tools = [...colors.map(() => 'Place or edit sticky note'), 'Text', 'Bullets', 'Handwriting'];
  for (const [i, tool] of tools.entries()) {
    await click(tool);
    if (colors[i]) await click(colors[i] === 'No fill' ? colors[i] : 'Fill color ' + colors[i]);
    await click('Text color Blue');
    await click('Font size 24');
    const x = 170 + (i % 4) * 300;
    const y = 205 + Math.floor(i / 4) * 205;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 18, y + 28);
    await page.mouse.up();
    await page.locator('.noteForm textarea').fill(value);
    await click(colors[i] ? 'Save note' : 'Save text');
  }
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page.reload();
  const items = page.locator('[data-element-id] text');
  await expect(items).toHaveCount(tools.length);
  await page.evaluate(() => document.fonts.ready);
  for (const [i, item] of (await items.all()).entries()) {
    await expect(item).toHaveAttribute('font-size', '24');
    await expect(item).toHaveAttribute('fill', '#245ad8');
    await expect(item).toHaveAttribute('font-family', colors[i] || tools[i] === 'Handwriting' ? /Caveat/ : /DM Sans/);
    const rows = await item.evaluate(text => [...text.children].map(span => {
      const { x, y, width, height } = span.getBBox();
      const svg = text.ownerSVGElement;
      return { text: span.textContent, x, y, fits: x + width <= svg.width.baseVal.value + 1 && y + height <= svg.height.baseVal.value + 1 };
    }));
    const lines = rows.filter(row => row.text !== '•');
    assert.equal(lines.map(row => row.text).join(' '), value.replace('\n', ' '), tools[i]);
    assert.ok(lines.some(row => row.text.includes(' ')), 'uses space for multiple words');
    assert.ok(rows.every(row => row.fits), JSON.stringify(rows));
    assert.ok(lines.every(row => Math.abs(row.x - lines[0].x) < 0.1));
    if (tools[i] === 'Bullets') {
      const markers = rows.filter(row => row.text === '•');
      assert.deepEqual(markers.map(row => row.y), lines.filter(row => /^(Planning|Review)/.test(row.text)).map(row => row.y));
      assert.equal(markers.length, 2);
      assert.ok(markers.every(row => row.x < lines[0].x));
      assert.ok(lines.length > 2);
    }
  }
});

test('the guide plays each lesson and the sample stays available across accounts', async t => {
  const users = {
    '127.0.0.1': { id: 'first', name: 'First', email: 'first@example.test' },
    localhost: { id: 'second', name: 'Second', email: 'second@example.test' },
  };
  const { base, request } = await startBoardServer(t, { users });
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 }, reducedMotion: 'no-preference' });
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto(base + '/boards');
  await expect(page.getByText('0 boards')).toBeVisible();
  await button('Board guide').click();
  const topics = page.getByRole('navigation', { name: 'Guide topics' }).getByRole('button');
  await expect(topics).toHaveCount(9);
  const guide = page.getByRole('region', { name: 'Board guide' });
  for (const topic of await topics.all()) {
    await topic.click();
    await expect(topic).toHaveAttribute('aria-pressed', 'true');
    await expect(guide.getByRole('heading', { level: 3 })).toBeVisible();
    await button('Replay').click();
    assert.ok(await guide.evaluate(node => node.getAnimations({ subtree: true }).length > 0));
  }
  await button('Try the sample board').click();
  await expect(page.getByText('0 boards')).toBeVisible();
  await button('Make a copy').click();
  const title = page.getByLabel('Board title');
  await expect(title).toHaveValue('Saturday book swap');
  await expect(page.getByLabel('Whiteboard canvas', { exact: true }).getByText('Drop off')).toBeVisible();
  await title.fill('Private changes');
  await title.press('Enter');
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(title).toHaveValue('Private changes');
  await page.goto(base + '/boards#sample');
  await expect(page.getByRole('heading', { name: 'Saturday book swap' })).toBeVisible();
  await expect(page.getByText('1 board', { exact: true })).toBeVisible();
  assert.equal((await (await request()).json()).total, 1);

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await phone.goto(base.replace('127.0.0.1', 'localhost') + '/boards#guide');
  await expect(phone.getByText('0 boards')).toBeVisible();
  await phone.getByLabel('Guide topic', { exact: true }).selectOption('Shapes & arrows');
  await expect(phone.getByRole('heading', { name: 'Map a decision' })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Replay' })).toBeHidden();
  await phone.getByRole('button', { name: 'Sample board', exact: true }).click();
  await expect(phone.getByRole('heading', { name: 'Saturday book swap' })).toBeVisible();
  await phone.getByRole('button', { name: 'Zoom in' }).click();
  await expect(phone.getByRole('button', { name: 'Fit board' })).toBeVisible();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  await phone.keyboard.press('Escape');
  await expect(phone.getByRole('button', { name: 'Sample board', exact: true })).toBeFocused();
});
