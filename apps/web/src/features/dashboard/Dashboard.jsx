import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, PanelsTopLeft, Plus, Trash2, Users } from 'lucide-react';
import { boardImageBounds, BoardImageArtwork } from '../boards/BoardImage';
import Elements from '../boards/elements/Elements';
import { boardBounds, fromNotes } from '../boards/elements/geometry';
import Brand, { Mark } from '../../shared/Brand';
import { templates } from './templates';
import './dashboard.css';
import BoardGuide from './BoardGuide';

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

function timeAgo(date) {
  const seconds = Math.min(0, (new Date(date) - Date.now()) / 1000);
  for (const [unit, size] of [['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (-seconds >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

function currentPanel() {
  if (location.hash === '#guide') return 'tools';
  if (location.hash === '#sample') return 'sample';
  return null;
}

export default function Dashboard({ library, account, stale, busy, error, onPageChange, onCreate, onDelete, onSignOut }) {
  const boards = library?.boards;
  const dialog = useRef(null);
  const [deleting, setDeleting] = useState(null);

  const [panel, setPanel] = useState(currentPanel);
  const opener = useRef(null);

  useEffect(() => {
    const syncPanel = () => setPanel(currentPanel());
    window.addEventListener('hashchange', syncPanel);
    return () => window.removeEventListener('hashchange', syncPanel);
  }, []);

  function showPanel(name) {
    const hash = name === 'tools' ? '#guide' : name === 'sample' ? '#sample' : '';
    history.replaceState(history.state, '', location.pathname + location.search + hash);
    setPanel(name);
  }

  function togglePanel(name, event) {
    opener.current = event.currentTarget;
    showPanel(panel === name ? null : name);
  }

  function closePanel() {
    showPanel(null);
    opener.current?.focus();
  }

  function askToDelete(board) {
    setDeleting(board);
    dialog.current.showModal();
  }

  return (
    <main className="dash" onKeyDown={event => {
      if (panel && event.key === 'Escape' && !dialog.current.open) closePanel();
    }}>
      <header>
        <Brand /><span className="spacer" />
        <button className="guide-toggle" aria-expanded={panel === 'tools'} aria-controls="board-guide"
          onClick={event => togglePanel('tools', event)}>
          <BookOpen size={17} aria-hidden="true" /> Board guide
        </button>
        <button className="guide-toggle" aria-expanded={panel === 'sample'} aria-controls="board-guide"
          onClick={event => togglePanel('sample', event)}>
          <PanelsTopLeft size={17} aria-hidden="true" /> Sample board
        </button>
        {account && <span className="account" role="img" title={account.email} aria-label={`Signed in as ${account.email}`}>{(account.name || account.email).slice(0, 1).toUpperCase()}</span>}
        {boards && <button disabled={busy} onClick={onSignOut}>Sign out</button>}
      </header>
      <div id="board-guide">
        {panel && <BoardGuide panel={panel} onClose={closePanel} onPanel={showPanel}
          onCreate={onCreate} disabled={busy || !boards} />}
      </div>
      <section className="starters" aria-labelledby="starters-title">
        <div className="dash-width">
          <h2 id="starters-title">Start something</h2>
          <div className="starter-row">
            <button type="button" className="starter" disabled={busy || !boards} onClick={() => onCreate()}>
              <span className="starter-art starter-blank"><Plus size={30} aria-hidden="true" /></span>New whiteboard
            </button>
            {templates.map(template => (
              <button key={template.id} type="button" className="starter" disabled={busy || !boards} onClick={() => onCreate(template.id)}>
                <span className="starter-art">
                  <svg viewBox={boardBounds(template.elements).join(' ')} aria-hidden="true"><Elements elements={template.elements} /></svg>
                </span>
                {template.name}
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="library dash-width">
        <div className="row">
          <h1>Your whiteboards</h1>{boards && <small>{library.total} {library.total === 1 ? 'board' : 'boards'}</small>}
        </div>
        {error && <p role="alert">{error}</p>}
        {stale && <p role="status">Board updates delayed. Retrying…</p>}
        {!boards && !error && !stale && <p role="status">Opening boards…</p>}
        {boards?.length === 0 && (
          <div className="empty"><Mark /><p>Nothing here yet. Pick a starting point above and it will show up here.</p></div>
        )}
        <div className="cards">
          {boards?.map((board, index) => {
            const elements = board.elements ?? fromNotes(board.notes);
            const title = board.title || 'Untitled board';
            const latest = index === 0 && library.offset === 0;
            return (
              <div className={latest ? 'card-item card-latest' : 'card-item'} key={board.id}>
                <a className="card" href={'/boards/' + board.id}>
                  <svg
                    aria-label="Board preview"
                    className={`thumbnail-pattern-${board.background ?? 'dots'}`}
                    viewBox={boardBounds(elements, board.image_url ? boardImageBounds : undefined).join(' ')}
                  >
                    <BoardImageArtwork imageUrl={board.image_url} />
                    <Elements elements={elements} assets={board.assets} />
                  </svg>
                  {board.item_count === 0 && <span className="card-blank">A blank page</span>}
                  <strong>{title}</strong>
                  <small>
                    <time dateTime={board.updated_at} title={new Date(board.updated_at).toLocaleString()}>Edited {timeAgo(board.updated_at)}</time>
                    {board.role !== 'owner' && <span className="card-shared"><Users size={13} aria-hidden="true" /> Shared with you</span>}
                  </small>
                </a>
                {board.role === 'owner' && (
                  <button type="button" className="card-delete" disabled={busy} aria-label={`Delete ${title}`} title="Delete board" onClick={() => askToDelete(board)}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {library && (library.previousOffset !== null || library.nextOffset !== null) && (
          <nav className="board-pages" aria-label="Board pages">
            <button disabled={busy || library.previousOffset === null} onClick={() => onPageChange(library.previousOffset)}>Previous</button>
            <span aria-live="polite">{library.offset + 1}–{library.offset + boards.length} of {library.total}</span>
            <button disabled={busy || library.nextOffset === null} onClick={() => onPageChange(library.nextOffset)}>Next</button>
          </nav>
        )}
      </section>
      <dialog ref={dialog} className="delete-dialog" aria-labelledby="delete-board-title" onClose={() => setDeleting(null)}>
        <h2 id="delete-board-title">Delete “{deleting?.title || 'Untitled board'}”?</h2>
        <p>The board and its images are removed for everyone with access. This can’t be undone.</p>
        <div className="delete-actions">
          <button type="button" autoFocus onClick={() => dialog.current.close()}>Cancel</button>
          <button type="button" className="danger" onClick={() => { onDelete(deleting.id); dialog.current.close(); }}>Delete board</button>
        </div>
      </dialog>
    </main>
  );
}
