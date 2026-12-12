import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { startBoardServer } from '../support/board-server.js';

const maya = { id: 'maya', name: 'Maya', email: 'maya@example.test' };
const alex = { id: 'alex', name: 'Alex', email: 'alex@example.test' };

test('sends security headers, limits each account, and hides server errors', async t => {
  const { base, request, databaseUrl } = await startBoardServer(t, {
    port: 4196, dbPort: 55489, users: { '127.0.0.1': maya, 'alex.test': alex },
    storageEnv: { MAX_REQUESTS_PER_MINUTE: '12', MAX_CHANGES_PER_TEN_MINUTES: '2' },
  });

  const page = await fetch(base + '/healthz', { headers: { 'X-Forwarded-For': '203.0.113.9' } });
  const policy = page.headers.get('content-security-policy');
  assert.match(policy, /script-src 'self'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /connect-src 'self'(?:;|$)/);
  const config = await fetch(base + '/api/config').then(response => response.json());
  assert.equal(config.authUrl, '/api/auth');
  assert.doesNotMatch(policy, /upgrade-insecure-requests/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(page.headers.get('x-powered-by'), null);

  const malformed = await fetch(base + '/api/boards/%E0%A4%A');
  assert.equal(malformed.headers.get('content-type'), 'application/json; charset=utf-8');

  const create = () => request('', 'POST', { id: crypto.randomUUID() });
  assert.deepEqual([(await create()).status, (await create()).status], [201, 201]);
  const blocked = await create();
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error, /too often/);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  assert.equal((await request()).status, 200, 'reading still works after the change limit');
  assert.equal((await request('', 'POST', { id: crypto.randomUUID() }, alex.id)).status, 201, 'another account is unaffected');

  const admin = new pg.Client({ connectionString: databaseUrl });
  await admin.connect();
  await admin.query('ALTER TABLE board_members RENAME TO board_members_hidden');
  const failed = await request('', 'GET', undefined, alex.id);
  await admin.query('ALTER TABLE board_members_hidden RENAME TO board_members');
  await admin.end();
  assert.equal(failed.status, 500);
  assert.deepEqual(await failed.json(), { error: 'Something went wrong. Try again.' });

  const statuses = [];
  for (let attempt = 0; attempt < 10; attempt += 1) statuses.push((await request()).status);
  assert.ok(statuses.includes(200));
  assert.equal(statuses.at(-1), 429);
});
