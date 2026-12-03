import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export async function startBoardServer(t, {
  port = 4192, dbPort = 55484, hostname = '127.0.0.1', storageEnv = {},
  users = { [hostname]: { id: 'editing-fixture', name: 'Editor', email: 'editor@example.test' } },
  tokenLifetime = '10m',
} = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'canvas-editing-'));
  let databaseRunning = false;
  let app;
  t.after(async () => {
    if (app && app.exitCode === null && app.signalCode === null) {
      const stopped = once(app, 'exit');
      app.kill();
      await stopped;
    }
    if (databaseRunning) execFileSync('pg_ctl', ['-D', dir, '-m', 'fast', 'stop']);
    await rm(dir, { recursive: true, force: true });
  });
  execFileSync('initdb', ['-D', dir, '-A', 'trust', '-U', 'canvas_test', '--no-locale']);
  execFileSync('pg_ctl', ['-D', dir, '-l', join(dir, 'server.log'), '-o', `-p ${dbPort} -k ${dir} -c listen_addresses=''`, '-w', 'start']);
  databaseRunning = true;

  const { publicKey, privateKey } = await generateKeyPair('EdDSA');
  const jwk = { ...await exportJWK(publicKey), kid: 'test', alg: 'EdDSA' };
  const base = `http://${hostname}:${port}`;
  const tokens = {};
  const origins = Object.fromEntries(Object.entries(users).map(([host, user]) => [`http://${host}:${port}`, user]));
  const issuer = createServer((req, res) => {
    const user = origins[req.headers.origin];
    if (user) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'content-type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      return res.writeHead(204).end();
    }
    res.setHeader('Content-Type', 'application/json');
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    if (path === '/auth/.well-known/jwks.json') return res.end(JSON.stringify({ keys: [jwk] }));
    if (path === '/auth/get-session') return res.end(JSON.stringify(user
      ? { session: { token: tokens[user.id] }, user }
      : null));
    res.writeHead(404).end();
  });
  issuer.listen(0, '127.0.0.1');
  await once(issuer, 'listening');
  t.after(() => issuer.close());
  const origin = 'http://127.0.0.1:' + issuer.address().port;
  for (const user of Object.values(users)) {
    tokens[user.id] = await new SignJWT({
      name: user.name, email: user.email, emailVerified: user.verified !== false,
    }).setProtectedHeader({ alg: 'EdDSA', kid: 'test' })
      .setIssuer(origin).setAudience(origin).setExpirationTime(tokenLifetime).setSubject(user.id)
      .sign(privateKey);
  }

  const databaseUrl = `postgresql://canvas_test@/postgres?host=${encodeURIComponent(dir)}&port=${dbPort}`;
  app = spawn(process.execPath, ['apps/api/src/server.js'], {
    env: {
      ...storageEnv,
      PATH: process.env.PATH,
      PORT: String(port),
      DATABASE_URL: databaseUrl,
      NEON_AUTH_BASE_URL: origin + '/auth',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await Promise.race([
    once(app.stdout, 'data'),
    once(app, 'exit').then(() => { throw Error('Express could not start'); }),
  ]);

  const request = (path = '', method = 'GET', body, userId = users[hostname].id) => fetch(base + '/api/boards' + path, {
    method,
    headers: { Authorization: 'Bearer ' + tokens[userId], 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { base, request, databaseUrl };
}
