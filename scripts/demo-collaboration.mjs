import assert from 'node:assert/strict';
import { startBoardServer } from '../tests/support/board-server.js';
import { demoUsers, seededArtwork } from '../tests/support/collaboration-board.js';
import { startLocalStorage } from '../tests/support/local-storage.js';

const cleanup = [];
const scope = { after: operation => cleanup.push(operation) };
const stop = async () => {
  for (const operation of cleanup.reverse()) await operation();
  process.exit();
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

const storageEnv = await startLocalStorage(scope);
const server = await startBoardServer(scope, {
  port: 4193, dbPort: 55486, hostname: 'localhost', users: demoUsers, tokenLifetime: '8h', storageEnv,
});
const id = 'f62d15ce-2090-42bf-bba3-313878419c43';
assert.equal((await server.request('', 'POST', { id })).status, 201);
assert.equal((await server.request('/' + id, 'PUT', {
  title: 'Quarterly review', revision: 0, background: 'dots', elements: seededArtwork(),
})).status, 200);
assert.equal((await server.request('/' + id + '/members', 'POST', {
  email: demoUsers['127.0.0.1'].email, role: 'editor',
})).status, 200);
console.log('Maya (owner):    http://localhost:4193/boards/' + id);
console.log('Alex (editor):   http://127.0.0.1:4193/boards/' + id);
console.log('Local demo with disposable Postgres and image storage. Press Ctrl+C to close.');
