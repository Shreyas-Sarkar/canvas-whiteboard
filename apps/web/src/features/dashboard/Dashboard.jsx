import React from 'react';
import { Plus } from 'lucide-react';
import { boardImageBounds, BoardImageArtwork } from '../boards/BoardImage';
import Elements from '../boards/elements/Elements';
import { boardBounds, fromNotes } from '../boards/elements/geometry';
import Brand from '../../shared/Brand';
import './dashboard.css';

export default function Dashboard({ library, stale, busy, error, onPageChange, onCreate, onSignOut }) {
  const boards = library?.boards;
  return (
    <main className="dash">
      <header>
        <Brand /><span className="spacer" /><a href="/sample">Sample board</a>
        {boards && <button disabled={busy} onClick={onSignOut}>Sign out</button>}
      </header>
      <section className="library">
        <div className="row">
          <div><h1>Your whiteboards</h1>{boards && <small>{library.total} boards</small>}</div>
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
            <a className="card" key={board.id} href={'/boards/' + board.id}>
              <svg
                aria-label="Board preview"
                className={`thumbnail-pattern-${board.background ?? 'dots'}`}
                viewBox={boardBounds(elements, board.image_url ? boardImageBounds : undefined).join(' ')}
              >
                <BoardImageArtwork imageUrl={board.image_url} />
                <Elements elements={elements} assets={board.assets} />
              </svg>
              <strong>{board.title || 'Untitled board'}</strong>
              <small>{board.item_count} items · {new Date(board.updated_at).toLocaleDateString()}</small>
            </a>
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
    </main>
  );
}
