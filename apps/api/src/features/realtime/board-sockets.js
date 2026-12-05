import { Server } from 'socket.io';
import { uuid } from '../../../../../packages/board-elements/validation.js';
import { boardRole, normalizeBoardEmail, verifyBoardIdentity } from '../boards/access.js';

const cursorInterval = 45;
const cursorLimit = 1e7;
const maxTimerDelay = 2147483647;
const colors = ['#28694a', '#315da3', '#884a9c', '#a13e52', '#87541d', '#176b72'];
const libraryRoom = email => 'library:' + email;

function peerColor(id) {
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0;
  return colors[hash % colors.length];
}

function validCursor(point) {
  return point === null || (Number.isFinite(point?.x) && Number.isFinite(point?.y)
    && Math.abs(point.x) <= cursorLimit && Math.abs(point.y) <= cursorLimit);
}

export function boardSockets(server, { pool, keys, authOrigin }) {
  const io = new Server(server, { serveClient: false, maxHttpBufferSize: 16 * 1024 });
  const boards = new Map();

  function active(session) {
    return session.role && session.identity.expiresAt > Date.now();
  }

  function publishPresence(sessions) {
    const visible = [...sessions].filter(active);
    const peers = visible.map(({ peer }) => peer);
    for (const { socket } of visible) {
      socket.emit('presence:list', peers.filter(peer => peer.id !== socket.id));
    }
  }

  io.use(async (socket, next) => {
    const { boardId, token } = socket.handshake.auth;
    const dashboard = socket.handshake.auth.dashboard === true;
    if (!pool || !keys) return next(new Error('UNAVAILABLE'));
    if (!dashboard && !uuid(boardId)) return next(new Error('BOARD_ACCESS'));
    let identity;
    try {
      identity = await verifyBoardIdentity(token, keys, authOrigin);
    } catch {
      return next(new Error('SIGN_IN'));
    }
    socket.data.identity = identity;
    if (dashboard) {
      socket.data.dashboard = true;
      return next();
    }
    const id = boardId.toLowerCase();
    try {
      if (!await boardRole(pool, id, identity)) return next(new Error('BOARD_ACCESS'));
    } catch {
      return next(new Error('UNAVAILABLE'));
    }
    socket.data.boardId = id;
    next();
  });

  async function refreshAccess(session, sessions) {
    const { socket, identity } = session;
    const check = ++session.check;
    // Keep this socket out of broadcasts while its access is being verified.
    session.role = null;
    let role;
    try {
      role = await boardRole(pool, socket.data.boardId, identity);
    } catch {
      if (socket.connected && check === session.check) socket.disconnect();
      return;
    }
    if (!socket.connected || check !== session.check) return;
    if (!role) {
      socket.emit('board:access', { role: null });
      socket.disconnect();
      return;
    }
    if (identity.expiresAt <= Date.now()) {
      socket.disconnect();
      return;
    }
    session.role = role;
    socket.emit(session.ready ? 'board:access' : 'board:ready', { role });
    session.ready = true;
    publishPresence(sessions);
  }

  io.on('connection', socket => {
    const { boardId, identity, dashboard } = socket.data;
    let expiryTimer;
    function expireSession() {
      const remaining = identity.expiresAt - Date.now();
      if (remaining <= 0) socket.disconnect();
      else expiryTimer = setTimeout(expireSession, Math.min(maxTimerDelay, remaining));
    }
    socket.on('disconnect', () => clearTimeout(expiryTimer));
    expireSession();
    if (!socket.connected) return;
    if (dashboard) {
      if (identity.verified) socket.join(libraryRoom(identity.email));
      socket.emit('library:changed');
      return;
    }
    const sessions = boards.get(boardId) ?? new Set();
    const session = {
      socket, identity, role: null, ready: false, check: 0, lastCursor: -Infinity,
      peer: { id: socket.id, name: identity.name?.trim().slice(0, 80) || 'Collaborator', color: peerColor(identity.id), cursor: null },
    };
    sessions.add(session);
    boards.set(boardId, sessions);

    socket.on('disconnect', () => {
      sessions.delete(session);
      if (sessions.size) publishPresence(sessions);
      else boards.delete(boardId);
    });

    socket.on('presence:cursor', point => {
      if (!active(session) || !validCursor(point)) return;
      if (point === null) {
        if (session.peer.cursor === null) return;
      } else {
        const now = performance.now();
        if (now - session.lastCursor < cursorInterval) return;
        session.lastCursor = now;
      }
      session.peer.cursor = point === null ? null : { x: point.x, y: point.y };
      const event = { id: socket.id, cursor: session.peer.cursor };
      for (const recipient of sessions) {
        if (recipient === session || !active(recipient)) continue;
        const target = point === null ? recipient.socket : recipient.socket.volatile;
        target.emit('presence:cursor', event);
      }
    });

    // Recheck after registering so membership updates during the handshake also reach this socket.
    if (socket.connected) void refreshAccess(session, sessions);
  });

  function notifyBoard(boardId) {
    for (const session of boards.get(boardId.toLowerCase()) ?? []) {
      if (active(session)) session.socket.emit('board:changed');
    }
  }

  async function notifyAccess(boardId, email) {
    const target = normalizeBoardEmail(email);
    if (!target) return;
    io.to(libraryRoom(target)).emit('library:changed');
    const sessions = boards.get(boardId.toLowerCase());
    if (!sessions) return;
    const checks = [...sessions]
      .filter(({ identity }) => identity.email === target)
      .map(session => refreshAccess(session, sessions));
    await Promise.all(checks);
  }

  async function notifyDeleted(boardId, emails) {
    for (const email of emails) {
      if (email) io.to(libraryRoom(email)).emit('library:changed');
    }
    const sessions = boards.get(boardId.toLowerCase());
    if (sessions) await Promise.all([...sessions].map(session => refreshAccess(session, sessions)));
  }

  return { io, notifyBoard, notifyAccess, notifyDeleted };
}
