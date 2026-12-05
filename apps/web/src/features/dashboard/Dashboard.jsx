import React, { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { boardImageBounds, BoardImageArtwork } from '../boards/BoardImage';
import Elements from '../boards/elements/Elements';
import { boardBounds, fromNotes } from '../boards/elements/geometry';
import Brand from '../../shared/Brand';
import './dashboard.css';

export default function Dashboard({ library, stale, busy, error, onPageChange, onCreate, onDelete, onSignOut }) {
  const boards = library?.boards;
  const dialog = useRef(null);
  const [deleting, setDeleting] = useState(null);

  function askToDelete(board) {
    setDeleting(board);
    dialog.current.showModal();
  }

  return (
    <main className="dash">
      <header>
        <Brand /><span className="spacer" /><a href="/sample">Sample board</a>
        {boards && <button disabled={busy} onClick={onSignOut}>Sign out</button>}
      </header>
      <section className="library">
        <div className="row">
          <div><h1>Your whiteboards</h1>{boards && <small>{library.total} {library.total === 1 ? 'board' : 'boards'}</small>}</div>
          <button
            className="primary"
            disabled={busy || !boards}
            onClick={onCreate}
          >
            <Plus size={16} /> New whiteboard
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {stale && <p role="status">Board updates delayed. Retrying…</p>}
        {!boards && !error && !stale && <p role="status">Opening boards…</p>}
        {boards?.length === 0 && <p>Create your first whiteboard to start mapping ideas.</p>}
        <div className="cards">
          {boards?.map(board => {
            const elements = board.elements ?? fromNotes(board.notes);
            return (
            <div className="card-item" key={board.id}>
            <a className="card" href={'/boards/' + board.id}>
              <svg
                aria-label="Board preview"
                className={`thumbnail-pattern-${board.background ?? 'dots'}`}
                viewBox={boardBounds(elements, board.image_url ? boardImageBounds : undefined).join(' ')}
              >
                <BoardImageArtwork imageUrl={board.image_url} />
                <Elements elements={elements} assets={board.assets} />
              </svg>
              <strong>{board.title || 'Untitled board'}</strong>
              <small>{board.item_count} {board.item_count === 1 ? 'item' : 'items'} · {new Date(board.updated_at).toLocaleDateString()}{board.role !== 'owner' && ' · Shared with you'}</small>
            </a>
            {board.role === 'owner' && (
              <button type="button" className="card-delete" disabled={busy} aria-label={`Delete ${board.title || 'Untitled board'}`} title="Delete board" onClick={() => askToDelete(board)}>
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
