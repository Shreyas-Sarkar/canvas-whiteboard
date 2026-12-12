import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { startBoardServer } from '../support/board-server.js';
import { startLocalStorage } from '../support/local-storage.js';

const owner = { id: 'owner', name: 'Owner', email: 'owner@example.test' };
const member = { id: 'member', name: 'Member', email: 'member@example.test' };
const stranger = { id: 'stranger', name: 'Stranger', email: 'stranger@example.test' };

test('only the owner can delete a board, and its stored files are removed', async t => {
  const storageEnv = await startLocalStorage(t);
  const { request, databaseUrl } = await startBoardServer(t, {
    port: 4195, dbPort: 55488, storageEnv, users: { '127.0.0.1': owner, 'member.test': member, 'stranger.test': stranger },
  });
  const status = async (...args) => (await request(...args)).status;
  const id = crypto.randomUUID();
  const other = crypto.randomUUID();
  assert.equal(await status('', 'POST', { id }), 201);
  assert.equal(await status('', 'POST', { id: other }), 201);
  assert.equal(await status(`/${id}/members`, 'POST', { email: member.email, role: 'editor' }), 200);

  const roles = async user => (await (await request('', 'GET', undefined, user)).json()).boards.map(board => board.role);
  assert.deepEqual(await roles(owner.id), ['owner', 'owner']);
  assert.deepEqual(await roles(member.id), ['editor']);

  assert.equal(await status('/' + id, 'DELETE', undefined, stranger.id), 404);
  assert.equal(await status('/' + id, 'DELETE', undefined, member.id), 403);
  assert.equal(await status('/' + id), 200);

  const file = key => `${storageEnv.AWS_ENDPOINT_URL_S3}/uploads/boards/${key}`;
  const files = [file(id + '/pending.png'), file(`${id}/assets/${crypto.randomUUID()}.png`)];
  const kept = file(other + '/image.png');
  for (const url of [...files, kept]) assert.equal((await fetch(url, { method: 'PUT', body: 'png' })).status, 200);

  assert.equal(await status('/' + id, 'DELETE'), 204);
  assert.equal(await status('/' + id, 'DELETE'), 404);
  assert.equal(await status('/' + id), 404);
  assert.deepEqual(await roles(member.id), []);
  // A late autosave or a retried create link must not bring the board back.
  assert.equal(await status('/' + id, 'PUT', { title: 'Late save', revision: 0, elements: [], background: 'dots' }), 409);
  assert.equal(await status('', 'POST', { id }), 409);

  Object.assign(process.env, storageEnv);
  const { cleanUpImages } = await import('../../apps/api/src/features/boards/image-versions.js');
  const pool = new pg.Pool({ connectionString: databaseUrl });
  try {
    const wait = await cleanUpImages(pool);
    assert.ok(wait > 4 * 60_000 && wait <= 5 * 60_000, 'asks to be woken when the files are due');
    assert.equal((await fetch(files[0])).status, 200, 'files stay until signed upload links have expired');
    await pool.query("UPDATE deleted_boards SET cleanup_after=now() - interval '1 second'");
    assert.equal(await cleanUpImages(pool), null, 'nothing left, so the database can sleep');
    for (const url of files) assert.equal((await fetch(url)).status, 404);
    assert.equal((await fetch(kept)).status, 200);
    assert.equal((await pool.query('SELECT 1 FROM deleted_boards')).rowCount, 0);
  } finally {
    await pool.end();
  }
});
