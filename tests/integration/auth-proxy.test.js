import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import express from 'express';
import { authProxy } from '../../apps/api/src/features/auth-proxy.js';

async function listen(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

async function fixture(t, handler) {
  const upstream = await listen(t, handler);
  const app = express();
  app.use('/api/auth', authProxy(upstream + '/db/auth'));
  const origin = await listen(t, app);
  return (path, options = {}) => fetch(origin + '/api/auth/' + path, {
    ...options, headers: { origin, ...options.headers },
  });
}

test('auth forwards only session cookies, preserves board JWT and scopes cookies to Canvas auth', async t => {
  let received;
  const request = await fixture(t, (req, res) => {
    received = req.headers;
    res.setHeader('set-auth-jwt', 'board-token');
    res.setHeader('Set-Cookie', [
      '__Secure-neon-auth.session_token=abc; Domain=example.test; Path=/; SameSite=None; Secure; Partitioned',
      '__Secure-neon-auth.other=; Max-Age=0; Secure',
      'unrelated=value',
    ]);
    res.end(JSON.stringify({ session: { token: 'opaque' } }));
  });
  const response = await request('get-session', {
    headers: { cookie: 'other=test; __Secure-neon-auth.session_token=abc', authorization: 'Bearer unrelated' },
  });
  assert.equal(received.cookie, '__Secure-neon-auth.session_token=abc');
  assert.equal(received.authorization, undefined);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-auth-jwt'), 'board-token');
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  for (const cookie of cookies) {
    assert.match(cookie, /Path=\/api\/auth/);
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.doesNotMatch(cookie, /Domain|Partitioned/);
  }
  assert.match(cookies[1], /Max-Age=0/);
});

test('only Canvas auth actions reach the configured upstream and provider errors survive', async t => {
  const calls = [];
  const request = await fixture(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push([req.method, req.url, body]);
    res.writeHead(400).end(JSON.stringify({ message: 'Invalid code.' }));
  });
  const post = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"otp":"123456"}' };
  assert.equal((await request('admin', post)).status, 404);
  assert.equal((await request('sign-up/email')).status, 404);
  assert.equal((await request('sign-in/email', { method: 'POST', headers: { origin: 'https://other.test' } })).status, 403);
  assert.equal((await request('sign-up/email', { method: 'POST', body: 'plain' })).status, 415);
  assert.deepEqual(calls, []);
  for (const path of ['sign-up/email', 'sign-in/email', 'sign-out', 'email-otp/verify-email',
    'email-otp/send-verification-otp', 'email-otp/request-password-reset', 'email-otp/reset-password']) {
    const response = await request(path, post);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { message: 'Invalid code.' });
    assert.deepEqual(calls.at(-1), ['POST', '/db/auth/' + path, post.body]);
  }
});

test('upstream connection failure returns a retryable message without exposing details', async t => {
  const request = await fixture(t, req => req.socket.destroy());
  const response = await request('get-session');
  assert.equal(response.status, 502);
  assert.match((await response.json()).message, /try again/i);
});
