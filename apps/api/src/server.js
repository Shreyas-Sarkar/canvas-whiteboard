import express from 'express';
import pg from 'pg';
import { createRemoteJWKSet } from 'jose';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { mediaRoutes } from './features/media-routes.js';
import { authProxy } from './features/auth-proxy.js';
import { boardRoutes } from './features/boards/routes.js';
import { startImageCleanup } from './features/boards/image-versions.js';
import { securityHeaders } from './security.js';
import { boardSockets } from './features/realtime/board-sockets.js';
import { storageConfigured } from './services/object-storage.js';

const app = express();
const server = createServer(app);
const authUrl = (process.env.NEON_AUTH_BASE_URL || process.env.NEON_AUTH_URL)?.replace(/\/$/, '');
const authOrigin = authUrl && new URL(authUrl).origin;
const keys = authUrl && createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL || authUrl + '/.well-known/jwks.json'));
const pool = process.env.DATABASE_URL && new pg.Pool({ connectionString: process.env.DATABASE_URL });
const staticDir = new URL('../../../dist/', import.meta.url);

if (pool) {
  pool.on('error', error => console.warn('Idle database connection dropped', error.code ?? error.name));
  const migrations = new URL('../db/migrations/', import.meta.url);
  for (const filename of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
    await pool.query(await readFile(new URL(filename, migrations), 'utf8'));
  }
  startImageCleanup(pool);
}

const { notifyBoard, notifyAccess, notifyDeleted } = boardSockets(server, { pool, keys, authOrigin });
app.disable('x-powered-by');
app.use(securityHeaders());
// Lets AI agents in trial browsers use the board tools. The token is free and tied to the site's address.
if (process.env.WEBMCP_ORIGIN_TRIAL_TOKEN) {
  app.use((_, res, next) => { res.append('Origin-Trial', process.env.WEBMCP_ORIGIN_TRIAL_TOKEN); next(); });
}
app.get('/healthz', (_, res) => res.json({ status: 'ok' }));
app.get('/api/config', (_, res) => res.json({ authUrl: authUrl ? '/api/auth' : null, imageStorage: storageConfigured }));
if (authUrl) app.use('/api/auth', authProxy(authUrl));
if (storageConfigured) app.use('/api/media', mediaRoutes());
app.use('/api/boards', boardRoutes({ pool, keys, authOrigin, notifyBoard, notifyAccess, notifyDeleted }));
app.use('/api', (_, res) => res.sendStatus(404));
app.use(express.static(fileURLToPath(staticDir)));
app.get('/{*path}', (_, res) => res.sendFile(fileURLToPath(new URL('index.html', staticDir))));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error(`${req.method} request failed`, error);
  res.status(status).json({ error: status === 500 ? 'Something went wrong. Try again.' : 'Invalid request.' });
});

const port = Number(process.env.PORT || 4173);
// Render sets RENDER and can only reach a server that listens on every address. Locally it stays private.
const host = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
server.listen(port, host, () => console.log('Canvas running on port', port));
