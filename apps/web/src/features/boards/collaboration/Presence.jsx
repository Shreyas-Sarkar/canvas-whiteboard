import React from 'react';
import './presence.css';

function initials(name) {
  const words = name.split(/\s+/);
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words.at(-1))[0] : '';
  return (first + last).toUpperCase();
}

export function Presence({ peers, connected, stale }) {
  const visible = peers.slice(0, 3);
  const extra = peers.slice(3);
  const status = stale ? 'Board updates delayed. Retrying.' : connected
    ? peers.length ? `${peers.length} ${peers.length === 1 ? 'collaborator' : 'collaborators'} online` : 'Connected to live collaboration'
    : 'Live collaboration is disconnected';

  return (
    <div className="boardPresence" role="group" aria-label={status}>
      {(!visible.length || stale) && <span className="boardPresenceDot" data-connected={connected} data-stale={stale} title={status} />}
      {visible.map(peer => (
        <span key={peer.id} className="boardPresenceAvatar" title={peer.name} aria-label={peer.name}
          role="img" style={{ backgroundColor: peer.color }}>
          {initials(peer.name)}
        </span>
      ))}
      {extra.length > 0 && (
        <span className="boardPresenceAvatar boardPresenceExtra" title={extra.map(peer => peer.name).join(', ')}>
          +{extra.length}
        </span>
      )}
    </div>
  );
}

export function PeerCursors({ peers, zoom }) {
  return (
    <g aria-hidden="true" pointerEvents="none">
      {peers.filter(peer => peer.cursor).map(({ id, name, color, cursor: { x, y } }) => (
        <g key={id} transform={`translate(${x} ${y}) scale(${1 / zoom})`}>
          <path d="M1 1 6 19 10 11 19 8Z" fill={color} stroke="white" strokeWidth="1.25" strokeLinejoin="round" />
          <foreignObject x="14" y="15" width="150" height="24">
            <span className="boardPeerLabel" dir="auto" style={{ backgroundColor: color }}>{name}</span>
          </foreignObject>
        </g>
      ))}
    </g>
  );
}
