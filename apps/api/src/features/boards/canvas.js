import { fromNotes, legacyCoordinateLimit } from '../../../../../packages/board-elements/legacy.js';
import { maxElements, uuid, validText } from '../../../../../packages/board-elements/validation.js';

function validNote(note) {
  return note
    && uuid(note.id)
    && Number.isFinite(note.x)
    && Number.isFinite(note.y)
    && Math.abs(note.x) <= legacyCoordinateLimit
    && Math.abs(note.y) <= legacyCoordinateLimit
    && validText(note.text);
}

export function validLegacyNotes(notes) {
  return Array.isArray(notes)
    && notes.length <= maxElements
    && notes.every(validNote)
    && new Set(notes.map(note => note.id.toLowerCase())).size === notes.length;
}

export function legacyNotesFor(elements) {
  return elements.filter(element => element.type === 'sticky').map(({ id, x, y, text = '' }) => ({ id, x, y, text }));
}

export function applyLegacyNotes(elements, notes) {
  const remaining = new Map(notes.map(note => [note.id.toLowerCase(), note]));
  const updated = [];
  for (const element of elements) {
    if (element.type !== 'sticky') {
      updated.push(element);
      continue;
    }
    const id = element.id.toLowerCase();
    const note = remaining.get(id);
    if (note) {
      const { x, y, text } = note;
      updated.push({ ...element, x, y, text });
      remaining.delete(id);
    }
  }
  return [...updated, ...fromNotes([...remaining.values()])];
}
