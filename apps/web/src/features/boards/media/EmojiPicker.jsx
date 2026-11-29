import React, { useEffect, useId, useRef, useState } from 'react';
import { Smile } from 'lucide-react';
import './media-controls.css';

const presets = [
  ['😀', 'Grinning face'], ['🙌', 'Raised hands'], ['👍', 'Thumbs up'], ['👏', 'Clapping hands'],
  ['👀', 'Eyes'], ['🤔', 'Thinking face'], ['💡', 'Light bulb'], ['✨', 'Sparkles'],
  ['⭐', 'Star'], ['🔥', 'Fire'], ['❤️', 'Red heart'], ['🎉', 'Party popper'],
  ['🚀', 'Rocket'], ['🎯', 'Bullseye'], ['🏁', 'Checkered flag'], ['📌', 'Pushpin'],
  ['✅', 'Check mark'], ['❌', 'Cross mark'], ['⚠️', 'Warning'], ['❓', 'Question mark'],
  ['🛠️', 'Hammer and wrench'], ['🧩', 'Puzzle piece'], ['📈', 'Chart increasing'], ['📣', 'Megaphone'],
];

export function EmojiPicker({ onPick }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null);
  const trigger = useRef(null);
  const grid = useRef(null);
  const labelId = useId();
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    grid.current.querySelector('button')?.focus();

    function closeOutside(event) {
      if (!wrapper.current?.contains(event.target)) setOpen(false);
    }

    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div className="board-emoji-picker" ref={wrapper} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (!open) return;
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    }}>
      <button type="button" ref={trigger} aria-label="Add emoji" title="Add emoji"
        aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(current => !current)}>
        <Smile aria-hidden="true" />
      </button>
      {open && (
        <div className="board-emoji-panel" id={panelId} role="group" aria-labelledby={labelId}>
          <p id={labelId}>Choose an emoji</p>
          <div className="board-emoji-grid" ref={grid}>
            {presets.map(([emoji, name]) => (
              <button key={emoji} type="button" aria-label={name} title={name} onClick={() => {
                close();
                onPick(emoji);
              }}>
                <span aria-hidden="true">{emoji}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
