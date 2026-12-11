import { estimatedCharacterWidth, wrapLine } from '../board-elements/measure.js';

const ink = '#16181d';
const gapX = 130;
const gapY = 70;
const textSize = 21;
const sizes = { decision: [196, 124], other: [172, 76] };

function element(type, x, y, w, h, data = {}) {
  return { id: crypto.randomUUID(), type, x, y, w: Math.max(1, w), h: Math.max(1, h), rotation: 0, stroke: ink, fill: 'none', strokeWidth: 2, sketch: false, ...data };
}

export function textWidth(text, fontSize) {
  return Array.from(text).reduce((sum, character) => sum + estimatedCharacterWidth(character, true), 0) * fontSize;
}

export function handText(x, y, text, fontSize, width) {
  const lines = text.split('\n').flatMap(line => wrapLine(line, width, fontSize, true)).length;
  return element('text', x, y, width, lines * fontSize * 1.2 + 4, { text, font: 'hand', fontSize });
}

export function sticky(x, y, text, fill, size) {
  return element('sticky', x, y, size.w, size.h, { text, fill, font: 'hand', fontSize: 21, strokeWidth: 1 });
}

export function bulletList(x, y, text, width) {
  const lines = text.split('\n').flatMap(line => wrapLine(line, width - 20, 21, true)).length;
  return element('bullets', x, y, width, lines * 21 * 1.2 + 4, { text, font: 'hand', fontSize: 21 });
}

export function chartCard(x, y, chart) {
  return element('chart', x, y, 420, 296, { chart });
}

function polyline(points, stroke) {
  const xs = points.map(point => point[0]);
  const ys = points.map(point => point[1]);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const w = Math.max(1, Math.max(...xs) - x);
  const h = Math.max(1, Math.max(...ys) - y);
  const unit = (value, start, size) => Math.round(Math.min(1, (value - start) / size) * 10000) / 10000;
  return [x, y, w, h, { stroke, points: points.map(([px, py]) => ({ x: unit(px, x, w), y: unit(py, y, h) })) }];
}

function connector(points, stroke) {
  const tail = points.slice(0, -1);
  return [
    ...(tail.length > 1 ? [element('pen', ...polyline(tail, stroke))] : []),
    element('arrow', ...polyline(points.slice(-2), stroke)),
  ];
}

// Drops the edges that close a loop, so the rest can be arranged in columns.
function forwardEdges(nodes, edges) {
  const state = new Map();
  const forward = new Set();
  function visit(id) {
    state.set(id, 'open');
    for (const edge of edges) {
      if (edge.from !== id || state.get(edge.to) === 'open') continue;
      forward.add(edge);
      if (!state.has(edge.to)) visit(edge.to);
    }
    state.set(id, 'done');
  }
  const targets = new Set(edges.map(edge => edge.to));
  for (const node of [...nodes.filter(node => !targets.has(node.id)), ...nodes]) if (!state.has(node.id)) visit(node.id);
  return forward;
}

function arrange(nodes, edges) {
  const forward = forwardEdges(nodes, edges);
  const column = new Map(nodes.map(node => [node.id, 0]));
  for (let pass = 0; pass < nodes.length; pass += 1) {
    for (const { from, to } of forward) column.set(to, Math.max(column.get(to), column.get(from) + 1));
  }
  // The longest route is the main story and stays on the top row. Side branches hang below it.
  const before = new Map();
  for (const edge of forward) if (column.get(edge.to) === column.get(edge.from) + 1 && !before.has(edge.to)) before.set(edge.to, edge.from);
  const main = new Set();
  const weight = node => (node.kind === 'end' ? 1000 : node.kind === 'problem' ? -1000 : 0) + column.get(node.id);
  let current = nodes.reduce((best, node) => weight(node) > weight(best) ? node : best, nodes[0]).id;
  while (current && !main.has(current)) { main.add(current); current = before.get(current); }

  const taken = new Set();
  const row = new Map();
  const ordered = [...nodes].sort((a, b) => main.has(b.id) - main.has(a.id) || column.get(a.id) - column.get(b.id));
  for (const { id } of ordered) {
    let at = main.has(id) ? 0 : Math.max(1, row.get(before.get(id)) ?? 1);
    while (taken.has(`${column.get(id)}:${at}`)) at += 1;
    taken.add(`${column.get(id)}:${at}`);
    row.set(id, at);
  }
  return { column, row, taken };
}

export function flowChart(x, y, { title, nodes, edges }) {
  const { column, row, taken } = arrange(nodes, edges);
  const top = y + (title ? 78 : 0) + 34;
  const cellW = sizes.decision[0];
  const cellH = sizes.decision[1];
  const places = new Map(nodes.map(node => {
    const [w, h] = node.kind === 'decision' ? sizes.decision : sizes.other;
    const cx = x + column.get(node.id) * (cellW + gapX) + cellW / 2;
    const cy = top + row.get(node.id) * (cellH + gapY) + cellH / 2;
    return [node.id, { cx, cy, w, h, left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2, column: column.get(node.id), row: row.get(node.id) }];
  }));
  const shapes = [];
  const words = [];
  for (const node of nodes) {
    const place = places.get(node.id);
    const type = { decision: 'diamond', start: 'ellipse', end: 'ellipse' }[node.kind] ?? 'rect';
    shapes.push(element(type, place.left, place.top, place.w, place.h, { fill: node.fill, sketch: true }));
    const room = place.w - (type === 'rect' ? 20 : type === 'diamond' ? 72 : 44);
    const lines = wrapLine(node.label, room, textSize, true);
    const width = Math.min(room, Math.max(...lines.map(line => textWidth(line, textSize))));
    const height = lines.length * textSize * 1.2;
    words.push({ ...handText(place.cx - width / 2, place.cy - height / 2 - 2, lines.join('\n'), textSize, room + 8) });
  }

  const floor = Math.max(...[...places.values()].map(place => place.bottom));
  let upper = 0;
  let lower = 0;
  const clear = (from, to, at) => {
    for (let index = Math.min(from, to) + 1; index < Math.max(from, to); index += 1) if (taken.has(`${index}:${at}`)) return false;
    return true;
  };
  // True when no other box sits in this column between two rows.
  const open = (at, fromRow, toRow) => {
    for (let index = Math.min(fromRow, toRow) + 1; index <= Math.max(fromRow, toRow); index += 1) if (taken.has(`${at}:${index}`)) return false;
    return true;
  };
  const deepest = Math.max(...row.values());
  const lines = [];
  for (const { from, to, label } of edges) {
    const [a, b] = [places.get(from), places.get(to)];
    let points;
    let labelAt;
    if (from === to) continue;
    if (b.column > a.column && a.row === b.row && clear(a.column, b.column, a.row)) {
      points = [[a.right + 6, a.cy], [b.left - 6, b.cy]];
      labelAt = [(a.right + b.left) / 2, a.cy - 26];
    } else if (b.column > a.column && b.row > a.row && clear(a.column, b.column, b.row) && open(a.column, a.row, b.row)) {
      points = [[a.cx + 18, a.bottom + 4], [a.cx + 18, b.cy], [b.left - 6, b.cy]];
      labelAt = [(a.cx + 18 + b.left) / 2, b.cy - 26];
    } else if (b.column > a.column && b.row < a.row && clear(a.column, b.column, a.row) && open(b.column, b.row, a.row)) {
      points = [[a.right + 6, a.cy], [b.cx - 24, a.cy], [b.cx - 24, b.bottom + 6]];
      labelAt = [(a.right + b.cx - 24) / 2, a.cy - 26];
    } else if (a.row === 0 && b.row === 0) {
      const lane = top - 20 - upper * 22;
      upper += 1;
      points = [[a.cx, a.top - 4], [a.cx, lane], [b.cx, lane], [b.cx, b.top - 6]];
      labelAt = [(a.cx + b.cx) / 2, lane - 25];
    } else if (a.row > b.row && (a.column === b.column ? open(a.column, b.row, a.row - 1) : clear(a.column, b.column, a.row) && open(b.column, b.row, a.row))) {
      points = a.column === b.column
        ? [[a.cx - 24, a.top - 4], [b.cx - 24, b.bottom + 6]]
        : [[a.left - 4, a.cy], [b.cx - 24, a.cy], [b.cx - 24, b.bottom + 6]];
      labelAt = a.column === b.column ? [a.cx - 60, (a.top + b.bottom) / 2 - 12] : [(a.left + b.cx - 24) / 2, a.cy - 26];
    } else {
      // Last resort: travel below everything, using the gaps between columns to get past other boxes.
      const lane = floor + 30 + lower * 24;
      lower += 1;
      const out = open(a.column, a.row, deepest) ? [[a.cx - 18, a.bottom + 4], [a.cx - 18, lane]] : [[a.left - 4, a.cy + 16], [a.left - 34, a.cy + 16], [a.left - 34, lane]];
      const back = open(b.column, b.row, deepest) ? [[b.cx - 24, lane], [b.cx - 24, b.bottom + 6]] : [[b.left - 46, lane], [b.left - 46, b.cy + 22], [b.left + (b.w > 180 ? 30 : -6), b.cy + 22]];
      points = [...out, ...back];
      labelAt = [(a.cx + b.cx) / 2, lane + 2];
    }
    lines.push(...connector(points, ink));
    if (label) {
      const width = textWidth(label, 17);
      words.push({ ...handText(labelAt[0] - width / 2, labelAt[1], label, 17, width + 10), stroke: '#565b66' });
    }
  }
  const lift = Math.max(0, upper - 1) * 22;
  const all = [...lines, ...shapes, ...words].map(item => ({ ...item, y: item.y + lift }));
  return title ? [handText(x, y, title, 36, Math.max(300, textWidth(title, 36) + 20)), ...all] : all;
}
