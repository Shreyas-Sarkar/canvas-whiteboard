function canonical(value) {
  return JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
    : item);
}

export function equal(a, b) {
  return a === b || canonical(a) === canonical(b);
}

export function boardContent(board) {
  return { title: board.title, background: board.background, elements: board.elements };
}

export function sameDrawing(a, b) {
  return a.background === b.background && equal(a.elements, b.elements);
}

// Carries an undo snapshot over incoming edits. Where both touched an item, the incoming version wins,
// so undo can never revert a teammate's work.
export function rebaseSnapshot(snapshot, base, next) {
  const { merged } = mergeBoard(base, { ...snapshot, title: base.title }, next);
  return { elements: merged.elements, background: merged.background };
}

export function mergeBoard(base, local, remote, { preserveLocal = false } = {}) {
  const merged = { ...remote };
  const conflicts = [];
  function reconcile(before, changed, current, label) {
    if (equal(before, changed)) return current;
    if (equal(before, current) || equal(changed, current)) return changed;
    conflicts.push(label);
    return preserveLocal ? changed : current;
  }

  merged.title = reconcile(base.title, local.title, remote.title, 'board title');
  merged.background = reconcile(base.background, local.background, remote.background, 'canvas background');
  // Start with the committed order. New local objects are painted above committed ones.
  const original = new Map(base.elements.map(element => [element.id, element]));
  const ours = new Map(local.elements.map(element => [element.id, element]));
  const theirs = new Map(remote.elements.map(element => [element.id, element]));
  const ids = new Set([...theirs.keys(), ...ours.keys(), ...original.keys()]);
  merged.elements = [...ids].flatMap(id => {
    const current = reconcile(original.get(id), ours.get(id), theirs.get(id), id);
    return current ? [current] : [];
  });
  return { merged, conflicts };
}
