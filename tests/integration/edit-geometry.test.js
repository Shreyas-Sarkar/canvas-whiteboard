import assert from 'node:assert/strict';
import test from 'node:test';
import { transformSelection } from '../../apps/web/src/features/boards/editing/edit-geometry.js';

test('a thin line does not prevent group shrinking and text scales within its supported sizes', () => {
  const shape = { id: 'shape', type: 'rect', x: 0, y: 0, w: 100, h: 100 };
  const line = { id: 'line', type: 'line', x: 0, y: 50, w: 100, h: 1 };
  const text = { id: 'text', type: 'text', x: 0, y: 0, w: 100, h: 100, fontSize: 400 };
  const gesture = { kind: 'resize', ids: ['shape', 'line', 'text'], bounds: [0, 0, 100, 100], start: { x: 100, y: 100 } };
  const [shrunkenShape, shrunkenLine, shrunkenText] = transformSelection([shape, line, text], gesture, { x: 50, y: 50 });
  assert.deepEqual([shrunkenShape.w, shrunkenLine.w, shrunkenLine.h, shrunkenText.fontSize], [50, 50, 1, 200]);
  const [small] = transformSelection([{ ...text, fontSize: 2 }], gesture, { x: 50, y: 50 });
  assert.equal(small.fontSize, 1);
});
