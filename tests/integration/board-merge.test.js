import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeBoard } from '../../apps/web/src/features/boards/collaboration/mergeBoard.js';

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
