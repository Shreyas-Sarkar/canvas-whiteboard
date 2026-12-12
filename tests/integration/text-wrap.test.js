import assert from 'node:assert/strict';
import test from 'node:test';
import { wrapLine } from '../../packages/board-elements/measure.js';

test('a separator after the final fitting word does not push that word to a new row', () => {
  assert.deepEqual(wrapLine('one two three', 39, 10, false), ['one two', 'three']);
  assert.deepEqual(wrapLine('', 39, 10, false), ['']);
  assert.deepEqual(wrapLine('one  two', 60, 10, false), ['one  two']);
});

test('emergency wrapping preserves graphemes and resumes word wrapping', () => {
  assert.deepEqual(wrapLine('abc👩🏽‍💻def go', 20, 10, false), ['abc', '👩🏽‍💻', 'def', 'go']);
});
