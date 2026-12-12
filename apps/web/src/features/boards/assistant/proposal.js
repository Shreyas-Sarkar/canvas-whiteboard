import { applyChange } from '../../../../../../packages/board-tools/index.js';
import { equal } from '../collaboration/mergeBoard.js';

// Fits a proposal onto the board as it is now. Anything a teammate touched since it was made is left as they have it.
export function settleProposal(change, base, current) {
  const before = new Map(base.map(item => [item.id, item]));
  const now = new Map(current.map(item => [item.id, item]));
  const untouched = id => now.has(id) && equal(now.get(id), before.get(id));
  const settled = {
    added: change.added.filter(item => !now.has(item.id)),
    updated: change.updated.filter(item => untouched(item.id)),
    removed: change.removed.filter(untouched),
  };
  const skipped = change.updated.length + change.removed.length - settled.updated.length - settled.removed.length;
  return { elements: applyChange(current, settled), settled, skipped };
}
