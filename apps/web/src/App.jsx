import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createAuthClient } from '@neon/auth';
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters';
import AuthForm from './features/auth/AuthForm';
import ResetPassword from './features/auth/ResetPassword';
import Editor from './features/boards/Editor';
import Dashboard from './features/dashboard/Dashboard';
import { templateBoard } from './features/dashboard/templates';
import Brand, { rememberSignIn } from './shared/Brand';
import { LandingPage } from './features/landing/LandingPage';
import { fromNotes } from './features/boards/elements/geometry';
import { boardContent, mergeBoard } from './features/boards/collaboration/mergeBoard';
import { useBoardPresence } from './features/boards/collaboration/useBoardPresence';

const route = location.pathname.replace(/\/$/, '') || '/';
const query = new URLSearchParams(location.search);
const boardIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const signupKey = 'canvas.pending-signup-board';
const authNext = authDestination();
const invitePath = authNext?.startsWith('/boards/') ? authNext : null;
let auth;

function getPendingSignup() {
  try {
    const pending = JSON.parse(sessionStorage.getItem(signupKey));
    return boardIdPattern.test(pending?.id) ? pending : null;
  } catch {
    return null;
  }
}

function createBoardPath(id) {
  return '/new?board=' + id;
}

function authPath(path, next) {
  return next ? path + '?' + new URLSearchParams({ next }) : path;
}

function authDestination() {
  const next = query.get('next') || '';
  const match = next.match(/^(?:\/new\?board=|\/boards\/)([^/?#]+)$/);
  return boardIdPattern.test(match?.[1]) ? next : null;
}

async function getAuthSession() {
  const { data, error } = await auth.getSession();
  if (error) throw Error(error.message || 'Could not load your Neon sign-in session.');
  return data;
}

async function getBoardToken() {
  return (await getAuthSession())?.session?.token;
}

async function api(path, method = 'GET', body) {
  const token = await getBoardToken();
  if (!token) throw Error('Sign in to open private boards.');

  const response = await fetch('/api/boards' + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const info = await response.json().catch(() => null);
    const error = Error(info?.error || 'This board is unavailable.');
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

// Reads the assistant's progress as it happens. The last line holds the answer.
async function askAssistant(path, body, { signal, onStep }) {
  const token = await getBoardToken();
  if (!token) throw Error('Sign in to use the assistant.');
  const response = await fetch('/api/boards' + path, {
    method: 'POST', signal, body: JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffered += value ?? '';
    const lines = buffered.split('\n');
    buffered = done ? '' : lines.pop();
    for (const line of lines.filter(Boolean)) {
      let event;
      try { event = JSON.parse(line); } catch { throw Error('The assistant is unavailable right now.'); }
      if (event.error) throw Error(event.error);
      if (event.step) onStep(event.step);
      if (event.done) return event;
    }
    if (done) throw Error('The connection dropped. Try again.');
  }
}

async function openNewBoard(id) {
  await api('', 'POST', { id });
  const starter = templateBoard(query.get('template'));
  if (starter) {
    await api('/' + id, 'PUT', starter).catch(error => {
      // The board was already filled in by an earlier attempt.
      if (error.status !== 409) throw error;
    });
  }
  if (getPendingSignup()?.id === id) sessionStorage.removeItem(signupKey);
  location.replace('/boards/' + id);
}

export default function App() {
  const [library, setLibrary] = useState(null);
  const [libraryReady, setLibraryReady] = useState(false);
  const [account, setAccount] = useState(null);
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [verificationEmail, setVerificationEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [imageStorage, setImageStorage] = useState(false);
  const [signInLink, setSignInLink] = useState(authPath('/login', invitePath));
  const actionInProgress = useRef(false);
  const creationId = useRef(null);
  const accessRemoved = useRef(false);
  const refreshGeneration = useRef(0);
  const libraryOffset = useRef(0);
  const landing = route === '/';
  const sample = route === '/sample';
  const signup = route === '/signup';
  const signin = route === '/login';
  const reset = route === '/reset-password';
  const creating = route === '/new';
  const dashboard = route === '/boards';
  const id = board?.id;
  const loseAccess = useCallback(() => {
    accessRemoved.current = true;
    setBoard(null);
    setError('You no longer have access to this board.');
  }, []);
  const refreshBoard = useCallback(async () => {
    if (!id || accessRemoved.current) return;
    const generation = ++refreshGeneration.current;
    try {
      const latest = await api('/' + id);
      if (!accessRemoved.current && generation === refreshGeneration.current) {
        setBoard(current => current && latest.revision >= current.revision ? latest : current);
      }
    } catch (failure) {
      if (accessRemoved.current || generation !== refreshGeneration.current) return;
      if (failure.status === 404 || failure.status === 403) loseAccess();
      else throw failure;
    }
  }, [id, loseAccess]);
  const refreshLibrary = useCallback(async () => {
    const generation = ++refreshGeneration.current;
    const offset = libraryOffset.current;
    try {
      let page = await api('?offset=' + offset);
      if (!page.boards.length && offset) page = await api('?offset=0');
      if (generation === refreshGeneration.current) {
        libraryOffset.current = page.offset;
        setLibrary(page);
      }
    } catch (failure) {
      if (generation === refreshGeneration.current) throw failure;
    }
  }, []);
  const presence = useBoardPresence({
    boardId: id, dashboard: dashboard && libraryReady, getToken: getBoardToken,
    onChange: dashboard ? refreshLibrary : refreshBoard, onAccessLost: loseAccess,
  });

  useEffect(() => {
    if (sample || landing) return;

    async function initialize() {
      const response = await fetch('/api/config');
      if (!response.ok) throw Error('Could not load the whiteboard configuration.');
      const config = await response.json();
      if (!config.authUrl) {
        throw Error('Private boards require a configured Neon connection.');
      }
      auth = createAuthClient(new URL(config.authUrl, location.origin).href, {
        adapter: BetterAuthReactAdapter({ fetchOptions: { credentials: 'include' } }),
      });
      setImageStorage(Boolean(config.imageStorage));
      setReady(true);
      if (signup || signin || reset) return;

      let next = route;
      if (creating) {
        const requestedId = query.get('board');
        if (requestedId && !boardIdPattern.test(requestedId)) throw Error('Invalid board link.');
        creationId.current = requestedId || crypto.randomUUID();
        next = createBoardPath(creationId.current);
        const template = query.get('template');
        history.replaceState(null, '', template ? next + '&' + new URLSearchParams({ template }) : next);
      }
      if (route !== '/boards' && !creating && !/^\/boards\/[^/]+$/.test(route)) {
        throw Error('This page is unavailable.');
      }
      const session = await getAuthSession();
      rememberSignIn(Boolean(session?.session?.token));
      if (!session?.session?.token) {
        location.replace(authPath('/login', route === '/boards' ? null : next));
        return;
      }
      if (creating) await openNewBoard(creationId.current);
      else if (route === '/boards') {
        setAccount(session.user);
        setLibraryReady(true);
      }
      else {
        const boardId = route.split('/').pop();
        try {
          setBoard(await api('/' + boardId));
        } catch (failure) {
          if (failure.status !== 404 || !boardIdPattern.test(boardId) || session.user?.emailVerified !== false || !session.user.email) throw failure;
          setVerificationEmail(session.user.email);
          setNotice('Verify your email to open shared boards.');
        }
      }
    }

    initialize().catch(error => setError(error.message));
  }, [sample, landing, signup, signin, reset, creating]);

  async function act(action) {
    if (actionInProgress.current) return;
    actionInProgress.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (error) {
      setError(error.message);
    } finally {
      actionInProgress.current = false;
      setBusy(false);
    }
  }

  function submitAuth(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);

    act(async () => {
      setNotice('');
      if (verificationEmail) {
        const result = await auth.emailOtp.verifyEmail({ email: verificationEmail, otp: data.get('otp').trim() });
        if (result.error) throw Error(result.error.message);
        if (!signup && !signin) {
          location.replace(authPath('/login', route));
        } else if (signup) {
          location.replace(signInLink);
        } else {
          setVerificationEmail('');
          setNotice('Email verified. Sign in to open the shared board.');
        }
        return;
      }

      const email = data.get('email');
      const password = data.get('password');
      const pending = getPendingSignup();
      const normalizedEmail = email.trim().toLowerCase();
      if (signup) {
        let next = invitePath;
        if (!next) {
          const id = pending?.email === normalizedEmail ? pending.id : crypto.randomUUID();
          sessionStorage.setItem(signupKey, JSON.stringify({ id, email: normalizedEmail }));
          next = createBoardPath(id);
        }
        const signInPath = authPath('/login', next);
        setSignInLink(signInPath);
        const result = await auth.signUp.email({
          email,
          password,
          name: email.split('@')[0],
          callbackURL: new URL(signInPath, location.origin).href,
        });
        if (result.error) throw Error(result.error.message);
        if (invitePath && (!result.data?.token || result.data.user?.emailVerified === false)) {
          setVerificationEmail(normalizedEmail);
          setNotice('Verify your email address to open the shared board.');
          return;
        }
        if (!result.data?.token) {
          setNotice('Check your email to verify your account, then sign in to open your board.');
          return;
        }
        location.replace(next);
        return;
      }

      const result = await auth.signIn.email({ email, password }).catch(error => ({ error }));
      const unverified = result.data?.user?.emailVerified === false ||
        result.error?.code === 'email_not_confirmed' || result.error?.error?.code === 'EMAIL_NOT_VERIFIED';
      if (invitePath && unverified) {
        if (!result.error) {
          // A private board link can also be opened by its owner.
          try {
            await api(invitePath.slice('/boards'.length));
            location.replace(invitePath);
            return;
          } catch (failure) {
            if (failure.status !== 404) throw failure;
          }
        }
        setVerificationEmail(normalizedEmail);
        setNotice('Verify your email address to open the shared board.');
        return;
      }
      if (result.error) throw Error(result.error.message);
      if (!await getBoardToken()) throw Error('Could not open a sign-in session. Try signing in again.');
      const pendingPath = pending ? createBoardPath(pending.id) : null;
      const matchingSignup = pending && pending.email === normalizedEmail;
      location.replace((authNext === pendingPath && !matchingSignup ? null : authNext) ||
        (matchingSignup ? pendingPath : '/boards'));
    });
  }

  function sendVerificationCode() {
    act(async () => {
      const result = await auth.emailOtp.sendVerificationOtp({ email: verificationEmail, type: 'email-verification' });
      if (result.error) throw Error(result.error.message);
      setNotice('Check your email for the verification code.');
    });
  }

  const saveBoard = useCallback(async (draft, revision, base) => {
    const path = '/' + id;
    let snapshot = draft;
    let expectedRevision = revision;
    let rebased = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const result = await api(path, 'PUT', { ...snapshot, revision: expectedRevision });
        return { ...result, content: snapshot, rebased };
      } catch (error) {
        if (error.status !== 409) throw error;
      }
      const current = await api(path);
      const remote = boardContent({ ...current, elements: current.elements ?? fromNotes(current.notes ?? []) });
      const { merged, conflicts } = mergeBoard(base, draft, remote);
      if (conflicts.length) {
        const error = Error('Someone else changed the same item. Reload to see the saved board.');
        error.status = 409;
        throw error;
      }
      if (JSON.stringify(merged) === JSON.stringify(remote)) {
        return { revision: current.revision, content: remote, rebased: true };
      }
      snapshot = merged;
      expectedRevision = current.revision;
      rebased = true;
    }
    const error = Error('The board is busy. Retry saving your changes.');
    error.status = 409;
    throw error;
  }, [id]);

  if (landing) return <LandingPage />;
  if (sample) return <Editor onCreate={() => location.assign('/signup')} />;
  if (board) {
    return (
      <Editor
        board={board}
        onSave={saveBoard}
        presence={presence}
        requestMembers={(method, suffix, body) => api('/' + id + '/members' + suffix, method, body)}
        imageStorage={imageStorage}
        requestImage={(method, suffix, body) => api('/' + id + '/image' + suffix, method, body)}
        requestAssistant={(method, suffix, body) => api('/' + id + '/assistant' + suffix, method, body)}
        askAssistant={(body, options) => askAssistant('/' + id + '/assistant', body, options)}
        requestAssets={(method, suffix, body) => api('/' + id + '/assets' + suffix, method, body)}
        onImageUploaded={image => setBoard(current => current && ({ ...current, ...image }))}
        onAssetUploaded={asset => setBoard(current => current && ({ ...current, assets: { ...current.assets, [asset.id]: asset.url } }))}
      />
    );
  }
  if (reset) return <ResetPassword auth={auth} ready={ready} loadError={error} signInLink={authPath('/login', authNext)} />;
  if (signup || signin || verificationEmail) {
    return (
      <AuthForm
        signup={signup}
        ready={ready}
        submit={submitAuth}
        busy={busy}
        error={error}
        notice={notice}
        signInLink={!signup && !signin ? authPath('/login', route) : signInLink}
        signUpLink={authPath('/signup', invitePath)}
        resetLink={signin ? authPath('/reset-password', authNext) : null}
        invited={Boolean(invitePath)}
        verificationEmail={verificationEmail}
        sendVerificationCode={sendVerificationCode}
      />
    );
  }
  if (route === '/boards') {
    return (
      <Dashboard
        library={library}
        account={account}
        stale={presence.stale}
        busy={busy}
        error={error}
        onPageChange={offset => act(async () => {
          libraryOffset.current = offset;
          try { await refreshLibrary(); }
          catch (failure) {
            libraryOffset.current = library.offset;
            throw failure;
          }
        })}
        onCreate={template => location.assign(createBoardPath(crypto.randomUUID()) + (template ? '&' + new URLSearchParams({ template }) : ''))}
        onDelete={boardId => act(async () => {
          try {
            await api('/' + boardId, 'DELETE');
          } catch (failure) {
            // Another tab may have deleted it already.
            if (failure.status !== 404) throw failure;
          }
          await refreshLibrary();
        })}
        onSignOut={() => act(async () => {
          const result = await auth.signOut();
          if (result.error) throw Error(result.error.message);
          rememberSignIn(false);
          location.replace('/');
        })}
      />
    );
  }
  return (
    <main>
      <header><Brand /><span className="spacer" /><a href="/boards">Your whiteboards</a></header>
      <section className="library">
        {error ? <p role="alert">{error}</p> : <p role="status">{creating ? 'Creating your board…' : 'Opening board…'}</p>}
        {creating && error && ready && creationId.current && (
          <button className="primary" disabled={busy} onClick={() => act(() => openNewBoard(creationId.current))}>
            Retry creating board
          </button>
        )}
      </section>
    </main>
  );
}
