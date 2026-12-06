import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeBoard, rebaseSnapshot, sameDrawing } from '../../apps/web/src/features/boards/collaboration/mergeBoard.js';

const baseline = { title: 'Review', background: 'dots', elements: [{ id: 'note', x: 1 }, { id: 'arrow', x: 2 }] };

test('merges distinct board edits and retains the current paint order', () => {
  const local = { ...baseline, elements: [{ id: 'note', x: 42 }, { id: 'arrow', x: 2 }, { id: 'sticky', x: 3 }] };
  const remote = { ...baseline, title: 'Product review', elements: [{ id: 'arrow', x: 8 }, { id: 'note', x: 1 }] };
  assert.deepEqual(mergeBoard(baseline, local, remote), {
    merged: { title: 'Product review', background: 'dots', elements: [{ id: 'arrow', x: 8 }, { id: 'note', x: 42 }, { id: 'sticky', x: 3 }] },
    conflicts: [],
  });
});

test('keeps remote changes to the same element unless an explicit local override is requested', () => {
  const local = { ...baseline, elements: [{ id: 'arrow', x: 2 }] };
  const remote = { ...baseline, elements: [{ x: 3, id: 'note' }, { id: 'arrow', x: 2 }] };
  assert.deepEqual(mergeBoard(baseline, local, remote), { merged: remote, conflicts: ['note'] });
  assert.deepEqual(mergeBoard(baseline, local, remote, { preserveLocal: true }), { merged: local, conflicts: ['note'] });
});

test('undo history survives a teammate edit without reverting it', () => {
  const before = { background: 'dots', elements: [{ id: 'note', x: 1 }] };
  const current = { title: 'Review', background: 'dots', elements: [{ id: 'note', x: 5 }, { id: 'mine', x: 2 }] };
  const added = { ...current, title: 'Renamed', elements: [...current.elements, { id: 'theirs', x: 9 }] };
  assert.deepEqual(rebaseSnapshot(before, current, added), {
    background: 'dots', elements: [{ id: 'note', x: 1 }, { id: 'theirs', x: 9 }],
  });

  // They moved the same note and edited the item an undo would have removed.
  const overlapping = { ...current, elements: [{ id: 'note', x: 70 }, { id: 'mine', x: 80 }] };
  const rebased = rebaseSnapshot(before, current, overlapping);
  assert.deepEqual(rebased.elements, overlapping.elements);
  assert.ok(sameDrawing(rebased, overlapping));
});
