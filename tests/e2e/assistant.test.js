import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';
import { startBoardServer } from '../support/board-server.js';
import { startFakeGemini } from '../support/fake-gemini.js';

const maya = { id: 'maya', name: 'Maya Rao', email: 'maya@example.test' };
const alex = { id: 'alex', name: 'Alex Chen', email: 'alex@example.test' };

test('the assistant previews, keeps, discards, and shares the board fairly with teammates', { timeout: 90_000 }, async t => {
  const gemini = await startFakeGemini(t);
  const { base, request } = await startBoardServer(t, {
    port: 4200, dbPort: 55492, hostname: 'localhost', users: { localhost: maya, '127.0.0.1': alex },
    storageEnv: { ...gemini.env, ASSISTANT_MESSAGES_PER_DAY: '6' },
  });
  const id = crypto.randomUUID();
  await request('', 'POST', { id });
  await request(`/${id}/members`, 'POST', { email: alex.email, role: 'editor' });
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const open = async origin => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.on('pageerror', error => console.error('Browser:', error.message));
    // A stand-in for the browser's WebMCP support.
    await page.addInitScript(() => {
      window.offered = new Map();
      document.modelContext = { registerTool(tool, { signal }) { window.offered.set(tool.name, tool); signal.addEventListener('abort', () => window.offered.delete(tool.name)); } };
    });
    await page.goto(`${origin}/boards/${id}`);
    await expect(page.getByLabel('Whiteboard canvas')).toBeVisible();
    return page;
  };
  const page = await open(base);
  const teammate = await open('http://127.0.0.1:4200');
  const button = (name, where = page) => where.getByRole('button', { name, exact: true });
  const notes = (where = page) => where.getByLabel('Whiteboard canvas').locator('[data-element-type="sticky"]');
  const ask = async (text, ...replies) => {
    gemini.next(...replies);
    await page.getByLabel('Message the assistant').fill(text);
    await page.keyboard.press('Enter');
  };
  const add = (say, ...texts) => ({ call: ['add_sticky_notes', { say, notes: texts.map(text => ({ text })) }] });

  await button('Open assistant').click();
  await expect(page.getByText('6 of 6 left today')).toBeVisible();
  await ask('ideas', add('Here are two ideas.', 'First idea', 'Second idea'));
  await expect(page.getByText('Here are two ideas.')).toBeVisible();
  await expect(notes()).toHaveCount(2);
  await expect(page.locator('.proposal-added')).toHaveCount(1);
  await expect(button('Rectangle')).toHaveCount(0);
  await expect(notes(teammate)).toHaveCount(0);
  await button('Keep it').click();
  await expect(notes(teammate)).toHaveCount(2);
  await expect(page.getByText('5 of 6 left today')).toBeVisible();
  await button('Undo').click();
  await expect(notes(teammate)).toHaveCount(0);
  await button('Redo').click();
  await expect(notes(teammate)).toHaveCount(2);
  console.log('PASS a preview stays private until kept, and one undo takes it all back');

  await ask('more', add('One more.', 'Unwanted'));
  await expect(notes()).toHaveCount(3);
  await button('Discard').click();
  await expect(notes()).toHaveCount(2);
  const { elements } = await (await request('/' + id)).json();
  const [first, second] = elements.map(element => element.id.slice(0, 8));
  await ask('improve them', { call: ['edit_items', { say: 'Clearer now.', changes: [{ ref: first, text: 'Better first' }, { ref: second, text: 'Better second' }] }] });
  await expect(button('Keep it')).toBeVisible();
  await button('Select', teammate).click();
  await notes(teammate).first().dblclick();
  await teammate.getByRole('textbox', { name: 'Sticky note', exact: true }).fill('Alex was here');
  await button('Save note', teammate).click();
  await expect(notes().first()).toContainText(/Alex\s*was\s*here/);
  await button('Keep it').click();
  await expect(page.getByText('1 item was left alone because a teammate changed them.')).toBeVisible();
  await expect(notes(teammate).nth(1)).toContainText(/Better\s*second/);
  await expect(notes(teammate).first()).toContainText(/Alex\s*was\s*here/);
  console.log('PASS discard changes nothing, and a teammate’s edit during the preview is respected');

  await ask('fail', { status: 429 });
  await expect(page.getByRole('alert')).toContainText('busy right now');
  gemini.next({ text: 'You have two notes.' });
  await button('Try again').click();
  await expect(page.getByText('You have two notes.')).toBeVisible();
  await expect(page.getByText('2 of 6 left today')).toBeVisible();
  console.log('PASS a failed message can be retried and is not charged');

  const agent = (name, args) => page.evaluate(([tool, input]) => window.offered.get(tool).execute(input).then(answer => answer), [name, args]);
  assert.equal(await page.evaluate(() => window.offered.size), 8);
  assert.match((await agent('read_board', {})).content[0].text, /Better second/);
  await agent('add_chart', { type: 'bar', title: 'Signups', rows: [{ label: 'Mon', value: 4 }] });
  await expect(teammate.getByText('Signups', { exact: true })).toBeVisible();
  await expect(page.getByText('An AI agent changed this board: Added a bar chart.')).toBeVisible();
  const refused = await agent('remove_items', { refs: ['ffffffff'] });
  assert.ok(refused.isError);
  assert.match(refused.content[0].text, /no item/);
  await page.locator('.agent-notice').getByRole('button', { name: 'Undo' }).click();
  await expect(teammate.getByText('Signups', { exact: true })).toHaveCount(0);

  await request(`/${id}/members`, 'POST', { email: alex.email, role: 'viewer' });
  await expect(button('Open assistant', teammate)).toHaveCount(0);
  await expect.poll(() => teammate.evaluate(() => window.offered.size)).toBe(0);
  console.log('PASS outside agents use the same tools, and lose them along with edit access');
});
