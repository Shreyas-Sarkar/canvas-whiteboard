import express from 'express';
import { extractNeonAuthCookies, NEON_AUTH_COOKIE_PREFIX, parseSetCookies, serializeSetCookie } from '@neon/auth/server';

const routes = new Set([
  'GET /get-session',
  'POST /sign-up/email',
  'POST /sign-in/email',
  'POST /sign-out',
  'POST /email-otp/send-verification-otp',
  'POST /email-otp/verify-email',
  'POST /email-otp/request-password-reset',
  'POST /email-otp/reset-password',
]);

function sessionCookies(headers) {
  return headers.getSetCookie().flatMap(value => parseSetCookies(value))
    .filter(cookie => cookie.name.startsWith(NEON_AUTH_COOKIE_PREFIX))
    .map(cookie => serializeSetCookie({
      ...cookie, domain: undefined, path: '/api/auth', secure: true,
      httpOnly: true, sameSite: 'lax', partitioned: false,
    }));
}

export function authProxy(authUrl) {
  const router = express.Router();
  router.use(express.raw({ type: 'application/json', limit: '16kb' }));
  router.use(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!routes.has(req.method + ' ' + req.path)) return res.sendStatus(404);

    // Render terminates TLS. Local development uses HTTP on loopback.
    const host = req.get('host');
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
    const origin = (local ? 'http://' : 'https://') + host;
    const source = req.get('origin');
    if ((source || req.method === 'POST') && source !== origin) {
      return res.status(403).json({ message: 'Open Canvas directly and try again.' });
    }
    if (req.method === 'POST' && req.is('application/json') === false) return res.sendStatus(415);

    const headers = new Headers({ origin, accept: 'application/json' });
    if (req.body) headers.set('content-type', 'application/json');
    const authCookies = extractNeonAuthCookies(req.get('cookie') || '');
    if (authCookies) headers.set('cookie', authCookies);

    try {
      const url = new URL(authUrl + req.path);
      if (req.query.disableCookieCache === 'true') url.searchParams.set('disableCookieCache', 'true');
      const response = await fetch(url, {
        method: req.method, headers, body: req.body, redirect: 'error', signal: AbortSignal.timeout(20000),
      });
      const body = await response.text();
      if (response.status >= 500) throw Error('Auth service unavailable');
      const cookies = sessionCookies(response.headers);
      if (cookies.length) res.set('Set-Cookie', cookies);
      // The browser adapter replaces the opaque session token with this board API JWT.
      const jwt = response.headers.get('set-auth-jwt');
      if (jwt) res.set('set-auth-jwt', jwt);
      if (response.headers.has('retry-after')) res.set('Retry-After', response.headers.get('retry-after'));
      return res.status(response.status).type('json').send(body);
    } catch {
      return res.status(502).json({ message: 'Could not reach the sign-in service. Please try again shortly.' });
    }
  });
  return router;
}
