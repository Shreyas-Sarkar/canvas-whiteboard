import assert from 'node:assert/strict';
import test from 'node:test';
import { sample } from '../../apps/web/src/features/dashboard/sample.js';
import { templateBoard, templates } from '../../apps/web/src/features/dashboard/templates.js';
import { validCanvas, validText } from '../../packages/board-elements/validation.js';

test('starter templates and the guide sample create valid boards with fresh IDs', () => {
  for (const { id } of [...templates, sample]) {
    const board = templateBoard(id);
    assert.ok(validCanvas(board.elements, board.background), id);
    assert.ok(validText(board.title, 120));
    assert.notEqual(board.elements[0].id, templateBoard(id).elements[0].id);
  }
  assert.equal(templateBoard('missing'), undefined);
});
