import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Download, FileImage, FileType } from 'lucide-react';
import './export.css';

export function ExportMenu(props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const group = useRef(null);
  const firstFormat = useRef(null);
  const trigger = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    firstFormat.current?.focus();
    function closeOutside(event) {
      if (!group.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  async function selectFormat(format) {
    setOpen(false);
    trigger.current?.focus();
    setBusy(true);
    setError('');
    try {
      const { exportBoard } = await import('./board-export');
      await exportBoard(format, props);
    } catch (failure) {
      setError(failure.message === 'A board image could not be loaded. Try exporting again.'
        ? failure.message
        : 'The board could not be exported. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="board-export"
      ref={group}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        className="board-export-trigger"
        ref={trigger}
        aria-label={busy ? 'Exporting board' : 'Export'}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-disabled={busy}
        onClick={() => {
          if (busy) return;
          setError('');
          setOpen(current => !current);
        }}
      >
        <Download aria-hidden="true" />
        <span>{busy ? 'Exporting…' : 'Export'}</span>
        <ChevronDown aria-hidden="true" className="board-export-caret" />
      </button>
      {open && (
        <div className="board-export-panel" id={panelId} role="group" aria-label="Export format">
          <button ref={firstFormat} type="button" onClick={() => void selectFormat('png')}>
            <FileImage aria-hidden="true" /> Export PNG
          </button>
          <button type="button" onClick={() => void selectFormat('svg')}>
            <FileType aria-hidden="true" /> Export SVG
          </button>
        </div>
      )}
      {busy && <span className="board-export-status" role="status">Exporting board…</span>}
      {error && <div className="board-export-panel board-export-error" role="alert">{error}</div>}
    </div>
  );
}

export default ExportMenu;
