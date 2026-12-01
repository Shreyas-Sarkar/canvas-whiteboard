import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const cursorInterval = 65;
const emptyPeers = [];

export function useBoardPresence({ boardId, dashboard, getToken, onChange, onAccessLost }) {
  const [presence, setPresence] = useState(null);
  const [stale, setStale] = useState(false);
  const current = presence?.boardId === boardId ? presence : null;
  const publish = useRef(null);
  const readToken = useEffectEvent(() => getToken());
  const refreshBoard = useEffectEvent(() => onChange());
  const accessLost = useEffectEvent(() => onAccessLost());

  useEffect(() => {
    if (!boardId && !dashboard) return;
    let ready = false;
    let stopped = false;
    let retryTimer;
    let retryDelay = 1000;
    let refreshTimer;
    let refreshDelay = 1000;
    let refreshing = false;
    let needsRefresh = false;
    let cursorTimer;
    let queuedCursor;
    let lastCursor = -Infinity;
    const socket = io({
      autoConnect: false,
      auth: async callback => {
        let token;
        try {
          token = await readToken();
        } catch {
          // An unavailable session is handled by the authentication error path.
        }
        if (!stopped) callback({ boardId, dashboard, token });
      },
    });

    function disconnectPresence() {
      ready = false;
      clearTimeout(cursorTimer);
      cursorTimer = undefined;
      setPresence(null);
    }

    async function refresh() {
      if (stopped || refreshing) return;
      refreshing = true;
      needsRefresh = false;
      try {
        await refreshBoard();
        if (stopped) return;
        refreshDelay = 1000;
        setStale(false);
      } catch {
        if (stopped) return;
        setStale(true);
        refreshTimer = setTimeout(() => {
          refreshTimer = undefined;
          void refresh();
        }, refreshDelay);
        refreshDelay = Math.min(30000, refreshDelay * 2);
      } finally {
        refreshing = false;
        if (needsRefresh && !refreshTimer && !stopped) void refresh();
      }
    }

    function requestRefresh() {
      needsRefresh = true;
      clearTimeout(refreshTimer);
      refreshTimer = undefined;
      void refresh();
    }

    function loseAccess() {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(refreshTimer);
      disconnectPresence();
      socket.disconnect();
      accessLost();
    }

    function retryConnection() {
      if (stopped || socket.active || retryTimer) return;
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        socket.connect();
      }, retryDelay);
      retryDelay = Math.min(30000, retryDelay * 2);
    }

    socket.on('board:ready', () => {
      ready = true;
      retryDelay = 1000;
      setPresence({ boardId, peers: emptyPeers });
      requestRefresh();
    });
    socket.on('board:changed', requestRefresh);
    socket.on('library:changed', requestRefresh);
    socket.on('board:access', ({ role }) => role ? requestRefresh() : loseAccess());
    socket.on('presence:list', peers => setPresence({ boardId, peers }));
    socket.on('presence:cursor', ({ id, cursor }) => {
      setPresence(previous => previous && {
        boardId,
        peers: previous.peers.map(peer => peer.id === id ? { ...peer, cursor } : peer),
      });
    });
    socket.on('disconnect', () => {
      disconnectPresence();
      retryConnection();
    });
    socket.on('connect_error', error => {
      if (error.message === 'BOARD_ACCESS') return loseAccess();
      if (dashboard || error.message === 'SIGN_IN') requestRefresh();
      retryConnection();
    });

    function emitCursor() {
      cursorTimer = undefined;
      if (!ready || !socket.connected) return;
      lastCursor = performance.now();
      socket.volatile.emit('presence:cursor', queuedCursor);
    }

    publish.current = point => {
      if (!ready || !socket.connected) return;
      if (point === null) {
        clearTimeout(cursorTimer);
        cursorTimer = undefined;
        socket.emit('presence:cursor', null);
        return;
      }
      queuedCursor = point;
      if (cursorTimer !== undefined) return;
      const wait = cursorInterval - (performance.now() - lastCursor);
      if (wait > 0) cursorTimer = setTimeout(emitCursor, wait);
      else emitCursor();
    };

    socket.connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(refreshTimer);
      clearTimeout(cursorTimer);
      publish.current = null;
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [boardId, dashboard]);

  const sendCursor = useCallback(point => publish.current?.(point), []);
  return { peers: current?.peers ?? emptyPeers, connected: Boolean(current), stale, sendCursor };
}
