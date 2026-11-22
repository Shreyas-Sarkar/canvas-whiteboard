export const legacyNoteSize = [164, 112];
export const legacyCoordinateLimit = 1e7;
export const legacyNoteStyle = {
  stroke: '#303c36', fill: '#fff0b8', strokeWidth: 2, sketch: false, font: 'hand', fontSize: 22,
};

export function fromNotes(notes) {
  const [w, h] = legacyNoteSize;
  const reserved = new Set(notes.map(note => note.id.toLowerCase()));
  const seen = new Set();
  let sequence = 0;
  const bounded = coordinate => Math.max(-legacyCoordinateLimit, Math.min(legacyCoordinateLimit, coordinate));
  return notes.map(({ id, x, y, text }) => {
    if (seen.has(id.toLowerCase())) {
      do {
        id = '00000000-0000-4000-8000-' + (++sequence).toString(16).padStart(12, '0');
      } while (reserved.has(id));
    }
    seen.add(id.toLowerCase());
    return { id, type: 'sticky', x: bounded(x), y: bounded(y), w, h, rotation: 0, text, ...legacyNoteStyle };
  });
}
