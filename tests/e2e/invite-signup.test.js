import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';
import { build } from 'vite';

const origin = 'http://127.0.0.1:4199';
const sharedId = '33333333-3333-4333-8333-333333333333';
const sharedPath = '/boards/' + sharedId;
const email = 'invitee@example.test';
const password = 'fixture-password';
const session = { session: { token: 'fixture-session' }, user: { email } };

const { output } = await build({
  root: 'apps/web',
  configFile: false,
  envDir: false,
  logLevel: 'silent',
  build: { write: false },
});
const files = new Map(output.map(file => ['/' + file.fileName, file.code ?? file.source]));
const contentTypes = { js: 'text/javascript', html: 'text/html', css: 'text/css' };

async function openFixture(t, {
  verify = true, rejectFirstSignup = false, unverifiedSession = false, allowUnverifiedSignIn = false,
  alreadySignedIn = false, sharedAccess = true,
} = {}) {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const signups = [];
  const boardRequests = [];
  const requestedCodes = [];
  const resets = [];
  let signedIn = alreadySignedIn;
  let verified = !verify && !unverifiedSession;
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    const path = url.pathname;
    if (path === '/api/config') return route.fulfill({ json: { authUrl: '/api/auth' } });
    if (path === '/api/auth/get-session') {
      return route.fulfill({ json: signedIn ? { ...session, user: { ...session.user, emailVerified: verified } } : null });
    }
    if (path === '/api/auth/sign-up/email') {
      signups.push(request.postDataJSON());
      if (rejectFirstSignup && signups.length === 1) {
        return route.fulfill({ status: 400, json: { message: 'Try again.' } });
      }
      signedIn = !verify;
      const user = { ...session.user, emailVerified: verified };
      return route.fulfill({ json: { user, token: signedIn ? session.session.token : null } });
    }
    if (path === '/api/auth/sign-in/email') {
      if (!verified && !allowUnverifiedSignIn) {
        return route.fulfill({ status: 403, json: { code: 'EMAIL_NOT_VERIFIED', message: 'Verify your email first.' } });
      }
      signedIn = true;
      return route.fulfill({ json: { ...session, user: { ...session.user, emailVerified: verified }, token: session.session.token } });
    }
    if (path === '/api/auth/email-otp/send-verification-otp') {
      requestedCodes.push(request.postDataJSON());
      return route.fulfill({ json: { success: true } });
    }
    if (path === '/api/auth/email-otp/request-password-reset') {
      requestedCodes.push({ ...request.postDataJSON(), type: 'forget-password' });
      return route.fulfill({ json: { success: true } });
    }
    if (path === '/api/auth/email-otp/reset-password') {
      const body = request.postDataJSON();
      if (body.otp !== '012345') return route.fulfill({ status: 400, json: { code: 'INVALID_OTP', message: 'Invalid OTP' } });
      resets.push(body);
      return route.fulfill({ json: { success: true } });
    }
    if (path === '/api/auth/email-otp/verify-email') {
      const { email: address, otp } = request.postDataJSON();
      if (!requestedCodes.length || address !== email || otp !== '012345') {
        return route.fulfill({ status: 400, json: { message: 'Invalid code.' } });
      }
      verified = true;
      return route.fulfill({ json: { status: true, user: { ...session.user, emailVerified: true } } });
    }
    if (path.endsWith('/assistant')) return route.fulfill({ json: { enabled: false } });
    if (path.startsWith('/api/boards')) {
      boardRequests.push({ path, method: request.method(), body: request.postDataJSON(), authorization: request.headers().authorization });
      if (path === '/api/boards') return route.fulfill({ json: { boards: [], total: 0, offset: 0, previousOffset: null, nextOffset: null } });
      const id = path.split('/').pop();
      const shared = id === sharedId;
      if (shared && (!verified || !sharedAccess)) return route.fulfill({ status: 404 });
      return route.fulfill({
        json: { id, title: shared ? 'Shared board' : 'New board', role: shared ? 'editor' : 'owner', revision: 0, background: 'dots', elements: [] },
      });
    }
    const file = files.has(path) ? path : request.isNavigationRequest() ? '/index.html' : null;
    if (!file) return route.abort();
    const extension = file.split('.').pop();
    const body = files.get(file);
    return route.fulfill({ contentType: contentTypes[extension], body: typeof body === 'string' ? body : Buffer.from(body) });
  });
  function completeVerification() {
    verified = true;
    return page.goto(signups.at(-1).callbackURL);
  }
  return { page, signups, boardRequests, completeVerification, requestedCodes, resets };
}

async function submitAuth(page, action) {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: action, exact: true }).click();
}

test('an unverified owner can sign in directly to their own board', async t => {
  const { page, requestedCodes } = await openFixture(t, { allowUnverifiedSignIn: true });
  const ownedPath = '/boards/44444444-4444-4444-8444-444444444444';
  await page.goto(origin + ownedPath);
  await expect(page).toHaveURL(origin + '/login?' + new URLSearchParams({ next: ownedPath }));
  await submitAuth(page, 'Sign in');
  await expect(page).toHaveURL(origin + ownedPath);
  await expect(page.getByLabel('Whiteboard canvas')).toBeVisible();
  assert.deepEqual(requestedCodes, []);
});

test('a signed-in invitee can verify their email from the shared board link', async t => {
  const { page, requestedCodes } = await openFixture(t, { alreadySignedIn: true });
  await page.goto(origin + sharedPath);
  await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible();
  await page.getByRole('button', { name: 'Send verification code' }).click();
  await expect(page.getByRole('status')).toContainText('Check your email');
  await page.getByLabel('Verification code', { exact: true }).fill('012345');
  await page.getByRole('button', { name: 'Verify email', exact: true }).click();
  await expect(page).toHaveURL(origin + '/login?' + new URLSearchParams({ next: sharedPath }));
  await submitAuth(page, 'Sign in');
  await expect(page).toHaveURL(origin + sharedPath);
  await expect(page.getByLabel('Whiteboard canvas')).toBeVisible();
  assert.deepEqual(requestedCodes, [{ email, type: 'email-verification' }]);
});

test('a verified account without access sees the generic unavailable screen', async t => {
  const { page, requestedCodes } = await openFixture(t, { alreadySignedIn: true, verify: false, sharedAccess: false });
  await page.goto(origin + sharedPath);
  await expect(page.getByRole('alert')).toContainText('This board is unavailable.');
  await expect(page.getByRole('button', { name: 'Send verification code' })).toHaveCount(0);
  assert.deepEqual(requestedCodes, []);
});

for (const verify of [true, false]) {
  test(verify ? 'invite signup returns to the shared board after email verification' : 'invite signup with a session goes straight to the shared board', async t => {
    const { page, signups, boardRequests, completeVerification } = await openFixture(t, { verify });
    const next = new URLSearchParams({ next: sharedPath });
    const signInUrl = origin + '/login?' + next;
    await page.goto(origin + sharedPath);
    await expect(page).toHaveURL(signInUrl);
    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL(origin + '/signup?' + next);
    const signInLink = page.getByRole('link', { name: 'Already have an account? Sign in' });
    await expect(signInLink).toHaveAttribute('href', '/login?' + next);
    await submitAuth(page, 'Create account');
    if (verify) {
      await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Return to sign in' })).toHaveAttribute('href', '/login?' + next);
      await completeVerification();
      await expect(page).toHaveURL(signInUrl);
      await submitAuth(page, 'Sign in');
    }
    await expect(page).toHaveURL(origin + sharedPath);
    await expect(page.getByLabel('Whiteboard canvas')).toBeVisible();
    assert.equal(signups[0].callbackURL, signInUrl);
    assert.deepEqual(boardRequests, [{
      method: 'GET', path: '/api/boards/' + sharedId, body: null,
      authorization: 'Bearer ' + session.session.token,
    }]);
  });
}

for (const start of ['/signup', '/login']) {
  test('unverified invitee can request a code explicitly from ' + start, async t => {
    const { page, boardRequests, requestedCodes } = await openFixture(t, { verify: false, unverifiedSession: true });
    const next = new URLSearchParams({ next: sharedPath });
    await page.goto(origin + start + '?' + next);
    await submitAuth(page, start === '/signup' ? 'Create account' : 'Sign in');
    await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible();
    assert.deepEqual(requestedCodes, []);
    assert.deepEqual(boardRequests, []);
    await page.getByRole('button', { name: 'Send verification code' }).click();
    await expect(page.getByRole('status')).toContainText('Check your email');
    await page.getByLabel('Verification code', { exact: true }).fill('012345');
    await page.getByRole('button', { name: 'Verify email', exact: true }).click();
    await expect(page).toHaveURL(origin + '/login?' + next);
    await submitAuth(page, 'Sign in');
    await expect(page.getByLabel('Whiteboard canvas')).toBeVisible();
    await expect(page).toHaveURL(origin + sharedPath);
    assert.deepEqual(requestedCodes, [{ email, type: 'email-verification' }]);
    assert.deepEqual(boardRequests.map(request => request.method), ['GET']);
  });
}

test('ordinary signup keeps the same personal board across signup retries and verification', async t => {
  const { page, signups, boardRequests, completeVerification } = await openFixture(t, { rejectFirstSignup: true });
  await page.goto(origin + '/signup');
  await submitAuth(page, 'Create account');
  await expect(page.getByRole('alert')).toContainText('Try again.');
  await submitAuth(page, 'Create account');
  await expect(page.getByRole('status')).toContainText('Check your email');
  const callback = new URL(signups[1].callbackURL);
  assert.equal(signups[0].callbackURL, callback.href);
  const destination = new URL(callback.searchParams.get('next'), origin);
  assert.equal(destination.pathname, '/new');
  const id = destination.searchParams.get('board');
  assert.match(id, /^[\da-f-]{36}$/);
  await completeVerification();
  await expect(page).toHaveURL(callback.href);
  await submitAuth(page, 'Sign in');
  await expect(page.getByLabel('Whiteboard canvas')).toBeVisible();
  await expect(page).toHaveURL(origin + '/boards/' + id);
  assert.deepEqual(boardRequests.filter(request => request.method === 'POST').map(request => request.body), [{ id }]);
});

test('unsafe sign-in destinations are dropped when switching to signup', async t => {
  const { page, signups } = await openFixture(t);
  const next = new URLSearchParams({ next: '//untrusted.example/boards/' + sharedId });
  await page.goto(origin + '/login?' + next);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page).toHaveURL(origin + '/signup');
  await page.goto(origin + '/signup?' + next);
  await submitAuth(page, 'Create account');
  await expect(page.getByRole('status')).toContainText('Check your email');
  const callback = new URL(signups[0].callbackURL);
  assert.equal(callback.origin, origin);
  assert.match(callback.searchParams.get('next'), /^\/new\?board=/);
});

test('a forgotten password can be reset by code without losing the shared board link', async t => {
  const { page, requestedCodes, resets } = await openFixture(t, { verify: false });
  const next = new URLSearchParams({ next: sharedPath });
  await page.goto(origin + '/login?' + next);
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page).toHaveURL(origin + '/reset-password?' + next);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Send reset code' }).click();
  await expect(page.getByRole('status')).toContainText('If this address has an account');
  await page.getByLabel('Reset code', { exact: true }).fill('999999');
  await page.getByLabel('New password', { exact: true }).fill('replacement-password');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid OTP');
  assert.deepEqual(resets, []);
  await page.getByLabel('Reset code', { exact: true }).fill(' 012345 ');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible();
  assert.deepEqual(requestedCodes, [{ email, type: 'forget-password' }]);
  assert.deepEqual(resets, [{ email, otp: '012345', password: 'replacement-password' }]);
  await page.getByRole('link', { name: 'Go to sign in' }).click();
  await expect(page).toHaveURL(origin + '/login?' + next);
  await submitAuth(page, 'Sign in');
  await expect(page.getByLabel('Whiteboard canvas')).toBeVisible();
});
