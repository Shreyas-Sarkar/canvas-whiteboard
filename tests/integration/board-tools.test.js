import assert from 'node:assert/strict';
import test from 'node:test';
import { BoardToolError, boardTools, changeBetween, describeBoard, refOf, runBoardTool } from '../../packages/board-tools/index.js';
import { validCanvas } from '../../packages/board-elements/validation.js';

const flow = (title, steps, arrows) => ({
  title,
  steps: steps.map(([id, kind = 'step']) => ({ id, label: id, kind })),
  arrows: arrows.map(([from, to, label]) => ({ from, to, label })),
});

const flows = {
  login: flow('Login', [['start', 'start'], ['enter'], ['check', 'decision'], ['error', 'problem'], ['2fa', 'decision'], ['code'], ['verify', 'decision'], ['wrong', 'problem'], ['home', 'end']], [
    ['start', 'enter'], ['enter', 'check'], ['check', 'error', 'no'], ['error', 'enter', 'retry'], ['check', '2fa', 'yes'], ['2fa', 'code', 'yes'], ['2fa', 'home', 'no'],
    ['code', 'verify'], ['verify', 'wrong', 'no'], ['wrong', 'code', 'retry'], ['verify', 'home', 'yes'],
  ]),
  branches: flow('Support', [['ask', 'start'], ['type', 'decision'], ['bug'], ['billing'], ['idea'], ['reply'], ['close', 'end']], [
    ['ask', 'type'], ['type', 'bug'], ['type', 'billing'], ['type', 'idea'], ['bug', 'reply'], ['billing', 'reply'], ['idea', 'reply'], ['reply', 'close'], ['reply', 'ask', 'again'],
  ]),
  loop: flow('Loop', [['a'], ['b'], ['c']], [['a', 'b'], ['b', 'c'], ['c', 'a']]),
};

function crossings(elements) {
  const boxes = elements.filter(item => ['rect', 'ellipse', 'diamond'].includes(item.type));
  const found = [];
  for (const line of elements.filter(item => item.points)) {
    const points = line.points.map(point => [line.x + point.x * line.w, line.y + point.y * line.h]);
    for (let index = 1; index < points.length; index += 1) {
      for (let step = 1; step < 40; step += 1) {
        const x = points[index - 1][0] + (points[index][0] - points[index - 1][0]) * step / 40;
        const y = points[index - 1][1] + (points[index][1] - points[index - 1][1]) * step / 40;
        // A diamond's corners are empty, so measure from its real edge.
        const hit = boxes.find(box => {
          const [dx, dy] = [Math.abs(x - box.x - box.w / 2) / (box.w / 2), Math.abs(y - box.y - box.h / 2) / (box.h / 2)];
          return box.type === 'rect' ? dx < 1 && dy < 1 : box.type === 'ellipse' ? Math.hypot(dx, dy) < 1 : dx + dy < 1;
        });
        if (hit) { found.push([x, y]); break; }
      }
    }
  }
  return found;
}

test('flow diagrams are valid boards whose arrows never run through a box', () => {
  for (const [name, args] of Object.entries(flows)) {
    const { elements } = runBoardTool('add_flow_diagram', [], args);
    assert.ok(validCanvas(elements, 'dots'), name);
    assert.equal(elements.filter(item => item.type === 'arrow').length, args.arrows.length, name);
    assert.deepEqual(crossings(elements), [], name);
  }
});

test('new work is placed clear of what is already on the board', () => {
  let { elements } = runBoardTool('add_sticky_notes', [], { title: 'Ideas', notes: [{ text: 'One' }, { text: 'Two', color: 'blue' }] });
  for (const [name, args] of [['add_flow_diagram', flows.loop], ['add_chart', { type: 'bar', title: 'Signups', rows: [{ label: 'Mon', value: 3 }] }], ['add_text', { heading: 'Notes', bullets: ['First', 'Second'] }]]) {
    const { elements: next, change } = runBoardTool(name, elements, args);
    for (const item of change.added) {
      assert.ok(!elements.some(old => item.x < old.x + old.w && old.x < item.x + item.w && item.y < old.y + old.h && old.y < item.y + item.h), name);
    }
    elements = next;
  }
  assert.ok(validCanvas(elements, 'dots'));
});

test('existing items can be reworded, grouped, and removed by reference', () => {
  const start = runBoardTool('add_sticky_notes', [], { notes: [{ text: 'Slow login' }, { text: 'Love it' }, { text: 'Crashes' }] }).elements;
  const [slow, love, crash] = start.map(item => refOf(item.id));
  let board = runBoardTool('edit_items', start, { changes: [{ ref: slow, text: 'Login is slow', color: 'pink' }] }).elements;
  board = runBoardTool('arrange_items', board, { groups: [{ heading: 'Problems', refs: [slow, crash] }, { heading: 'Praise', refs: [love] }] }).elements;
  board = runBoardTool('remove_items', board, { refs: [love] }).elements;
  const change = changeBetween(start, board);
  assert.equal(change.added.length, 2);
  assert.equal(change.updated.length, 2);
  assert.equal(change.removed.length, 1);
  assert.ok(describeBoard(board).some(item => item.text === 'Login is slow' && item.color === 'pink'));
});

test('grouping notes clears headings it empties, and keeps headings that still label something', () => {
  const ideas = runBoardTool('add_sticky_notes', [], { title: 'Old heading', notes: [{ text: 'One' }, { text: 'Two' }] }).elements;
  const board = runBoardTool('add_sticky_notes', ideas, { title: 'Still used', notes: [{ text: 'Stays' }] }).elements;
  const refs = board.filter(item => ['One', 'Two'].includes(item.text)).map(item => refOf(item.id));
  const texts = runBoardTool('arrange_items', board, { groups: [{ heading: 'New', refs }] }).elements.map(item => item.text);
  assert.deepEqual(texts.sort(), ['New', 'One', 'Stays', 'Still used', 'Two']);
});

test('bad model output is refused with a reason it can act on', () => {
  const refused = [
    ['unknown', {}, /no tool/], ['add_sticky_notes', { notes: [] }, /at least one/], ['add_sticky_notes', null, /at least one/],
    ['edit_items', { changes: [{ ref: 'ffffffff', text: 'x' }] }, /no item/], ['remove_items', { refs: ['a'] }, /no item/],
    ['add_flow_diagram', { title: 'x', steps: [{ id: 'a', label: 'A' }], arrows: [{ from: 'a', to: 'zz' }] }, /does not exist/],
    ['add_chart', { type: 'pie', title: 'x', rows: [{ label: 'a', value: -1 }] }, /negative/], ['add_chart', { type: 'bar', title: 'x', rows: [{ label: 'a', value: 'lots' }] }, /number/],
  ];
  for (const [name, args, reason] of refused) {
    assert.throws(() => runBoardTool(name, [], args), error => error instanceof BoardToolError && reason.test(error.message), name);
  }
  const full = Array.from({ length: 10 }).reduce(board => runBoardTool('add_sticky_notes', board, { notes: Array.from({ length: 19 }, () => ({ text: 'x' })) }).elements, []);
  assert.throws(() => runBoardTool('add_sticky_notes', full, { notes: Array.from({ length: 19 }, () => ({ text: 'x' })) }), /holds up to 200/);
  assert.ok(boardTools.every(tool => tool.description && tool.inputSchema.type === 'object'));
});
