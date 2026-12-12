import { chartTypes, maxChartRows, validChart } from '../board-elements/media.js';
import { fitsCanvasBudget, maxElements, validElement } from '../board-elements/validation.js';
import { bulletList, chartCard, flowChart, handText, sticky, textWidth } from './layout.js';

// One set of board actions. The built-in assistant runs them on the server to prepare a preview,
// and the page offers the same ones to outside AI agents through WebMCP.

export const colors = { yellow: '#ffe58a', green: '#c9f0d8', blue: '#cfe0ff', pink: '#ffd3dc', purple: '#e4dcff', white: '#ffffff' };
const colorNames = Object.keys(colors);
// Slices need telling apart. Bars and points are one series, so they share the first color.
const chartColors = ['#ff4a26', '#16181d', '#245ad8', '#0898a4', '#d57911', '#7840d8', '#dd498f', '#276d4c'];
const gap = 90;

// Messages are written for the model, which gets one chance to correct itself.
export class BoardToolError extends Error {}

const clean = (value, limit) => typeof value === 'string'
  ? value.replace(/\\n/g, ' ').replace(/[\u0000\uD800-\uDFFF]/gu, '').replace(/\s+/g, ' ').trim().slice(0, limit) : '';
const list = (value, name, max) => {
  if (!Array.isArray(value) || !value.length) throw new BoardToolError(`"${name}" needs at least one entry.`);
  if (value.length > max) throw new BoardToolError(`"${name}" can have up to ${max} entries.`);
  return value;
};
const fillOf = (name, fallback) => colors[name] ?? fallback;

export const refOf = id => id.slice(0, 8).toLowerCase();

function find(elements, ref) {
  const matches = elements.filter(element => typeof ref === 'string' && ref.length >= 6 && element.id.toLowerCase().startsWith(ref.toLowerCase()));
  if (matches.length !== 1) throw new BoardToolError(`There is no item "${clean(String(ref), 40)}" on this board. Use a ref from the board list.`);
  return matches[0];
}

export function extent(elements) {
  if (!elements.length) return null;
  const left = Math.min(...elements.map(item => item.x));
  const top = Math.min(...elements.map(item => item.y));
  return { left, top, right: Math.max(...elements.map(item => item.x + item.w)), bottom: Math.max(...elements.map(item => item.y + item.h)) };
}

// Headings whose notes are all moving away would be left labelling empty space.
function emptiedHeadings(elements, moving) {
  return elements.filter(heading => {
    if (heading.type !== 'text' || (heading.fontSize ?? 0) < 26 || moving.has(heading.id)) return false;
    const bottom = heading.y + heading.h;
    const below = elements.filter(item => item !== heading && item.y >= bottom - 20 && item.y < bottom + 60 && item.x < heading.x + Math.max(heading.w, 400) && item.x + item.w > heading.x - 20);
    return below.length > 0 && below.every(item => moving.has(item.id));
  }).map(heading => heading.id);
}

// New work goes beside what is already there, on whichever side keeps the board closer to screen shape.
function openSpot(elements) {
  const bounds = extent(elements);
  if (!bounds) return [0, 0];
  return bounds.right - bounds.left > (bounds.bottom - bounds.top) * 1.5 ? [bounds.left, bounds.bottom + gap] : [bounds.right + gap, bounds.top];
}

export function describeBoard(elements) {
  return elements.filter(element => !['pen', 'line', 'arrow'].includes(element.type)).map(element => ({
    ref: refOf(element.id), type: element.type, x: Math.round(element.x), y: Math.round(element.y),
    ...(element.text ? { text: element.text.slice(0, 160) } : {}),
    ...(element.emoji ? { emoji: element.emoji } : {}),
    ...(element.type === 'sticky' ? { color: colorNames.find(name => colors[name] === element.fill) ?? 'other' } : {}),
    ...(element.chart ? { chart: { type: element.chart.type, title: element.chart.title, rows: element.chart.rows.map(({ label, value }) => [label, value]) } } : {}),
  }));
}

const text = description => ({ type: 'string', description });
const color = { type: 'string', enum: colorNames };
const refs = { type: 'array', maxItems: 60, items: text('Item ref from the board list') };

export const boardTools = [
  {
    name: 'add_sticky_notes',
    description: 'Add sticky notes in a tidy group. Use for brainstorms, ideas, questions, and pros and cons. One short idea per note.',
    inputSchema: {
      type: 'object',
      properties: {
        title: text('Optional heading above the notes, up to 5 words'),
        notes: { type: 'array', maxItems: 20, items: { type: 'object', properties: { text: text('Up to 12 words'), color }, required: ['text'] } },
      },
      required: ['notes'],
    },
    run(elements, { title, notes }) {
      const entries = list(notes, 'notes', 20).map(note => ({ text: clean(note?.text, 160), fill: fillOf(note?.color, colors.yellow) }));
      if (entries.some(entry => !entry.text)) throw new BoardToolError('Every note needs text.');
      const [x, y] = openSpot(elements);
      const heading = clean(title, 60);
      const size = { w: 178, h: Math.max(...entries.map(entry => entry.text.length)) > 60 ? 150 : 118 };
      const columns = Math.min(entries.length, entries.length <= 4 ? entries.length : Math.ceil(Math.sqrt(entries.length * 1.4)));
      const top = y + (heading ? 66 : 0);
      return {
        added: [
          ...(heading ? [handText(x, y, heading, 36, Math.max(300, textWidth(heading, 36) + 20))] : []),
          ...entries.map((entry, index) => sticky(x + index % columns * (size.w + 20), top + Math.floor(index / columns) * (size.h + 20), entry.text, entry.fill, size)),
        ],
        summary: `Added ${entries.length} sticky ${entries.length === 1 ? 'note' : 'notes'}`,
      };
    },
  },
  {
    name: 'add_flow_diagram',
    description: 'Draw a flow diagram, user journey, or process with boxes and arrows. Positions are worked out for you. Connect every step. Arrows may point back to an earlier step.',
    inputSchema: {
      type: 'object',
      properties: {
        title: text('Up to 5 words'),
        steps: {
          type: 'array', maxItems: 16,
          items: {
            type: 'object',
            properties: { id: text('Short unique name'), label: text('Up to 4 words'), kind: { type: 'string', enum: ['start', 'step', 'decision', 'problem', 'end'] } },
            required: ['id', 'label', 'kind'],
          },
        },
        arrows: {
          type: 'array', maxItems: 28,
          items: { type: 'object', properties: { from: text('Step id'), to: text('Step id'), label: text('Only for choices, 1 or 2 words such as yes, no, or retry') }, required: ['from', 'to'] },
        },
      },
      required: ['title', 'steps', 'arrows'],
    },
    run(elements, { title, steps, arrows }) {
      const fills = { start: colors.blue, step: colors.white, decision: colors.yellow, problem: colors.pink, end: colors.green };
      const nodes = list(steps, 'steps', 16).map(step => ({ id: clean(step?.id, 60), label: clean(step?.label, 60), kind: step?.kind, fill: fills[step?.kind] ?? colors.white }));
      const ids = new Set(nodes.map(node => node.id));
      if (ids.size !== nodes.length || nodes.some(node => !node.id || !node.label)) throw new BoardToolError('Every step needs a label and its own id.');
      const edges = (Array.isArray(arrows) ? arrows : []).slice(0, 28).map(edge => ({ from: clean(edge?.from, 60), to: clean(edge?.to, 60), label: clean(edge?.label, 22) }));
      const lost = edges.find(edge => !ids.has(edge.from) || !ids.has(edge.to));
      if (lost) throw new BoardToolError(`The arrow from "${lost.from}" to "${lost.to}" uses a step id that does not exist.`);
      if (nodes.length > 1 && !edges.length) throw new BoardToolError('Connect the steps with arrows.');
      const [x, y] = openSpot(elements);
      return { added: flowChart(x, y, { title: clean(title, 60), nodes, edges }), summary: `Drew a flow with ${nodes.length} steps` };
    },
  },
  {
    name: 'add_chart',
    description: 'Add a chart. Only use numbers the user gave or that are on the board. Never invent data unless the user asks for sample data.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: chartTypes }, title: text('Up to 6 words'),
        rows: { type: 'array', maxItems: maxChartRows, items: { type: 'object', properties: { label: text('Short label'), value: { type: 'number' } }, required: ['label', 'value'] } },
      },
      required: ['type', 'title', 'rows'],
    },
    run(elements, { type, title, rows }) {
      const chart = {
        type, title: clean(title, 80),
        rows: list(rows, 'rows', maxChartRows).map((row, index) => ({ label: clean(row?.label, 40), value: Number(row?.value), color: type === 'pie' || type === 'donut' ? chartColors[index % chartColors.length] : chartColors[0] })),
      };
      if (!validChart(chart)) throw new BoardToolError('The chart needs a supported type, a label and number for every row, and no negative values in a pie or donut.');
      return { added: [chartCard(...openSpot(elements), chart)], summary: `Added a ${type} chart` };
    },
  },
  {
    name: 'add_text',
    description: 'Write a heading, a short paragraph, or a bullet list on the board.',
    inputSchema: {
      type: 'object',
      properties: { heading: text('Optional heading'), body: text('Optional short paragraph'), bullets: { type: 'array', maxItems: 12, items: text('One short point') } },
    },
    run(elements, { heading, body, bullets }) {
      let [x, y] = openSpot(elements);
      const added = [];
      const place = item => { added.push(item); y += item.h + 14; };
      const title = clean(heading, 80);
      const words = clean(body, 600);
      const points = (Array.isArray(bullets) ? bullets : []).slice(0, 12).map(point => clean(point, 120)).filter(Boolean);
      if (title) place(handText(x, y, title, 34, 460));
      if (words) place(handText(x, y, words, 21, 440));
      if (points.length) place(bulletList(x, y, points.join('\n'), 440));
      if (!added.length) throw new BoardToolError('Give a heading, a body, or bullets.');
      return { added, summary: 'Added text' };
    },
  },
  {
    name: 'edit_items',
    description: 'Reword text or recolor sticky notes and shapes that are already on the board.',
    inputSchema: {
      type: 'object',
      properties: { changes: { type: 'array', maxItems: 60, items: { type: 'object', properties: { ref: text('Item ref'), text: text('Replacement text'), color }, required: ['ref'] } } },
      required: ['changes'],
    },
    run(elements, { changes }) {
      const updated = new Map();
      for (const change of list(changes, 'changes', 60)) {
        const item = find(elements, change?.ref);
        const next = { ...(updated.get(item.id) ?? item) };
        if (change.text !== undefined) {
          if (!['sticky', 'text', 'bullets'].includes(item.type)) throw new BoardToolError(`Item ${refOf(item.id)} has no text to change.`);
          const words = String(change.text).split('\n').map(line => clean(line, 600)).filter(Boolean).join('\n').slice(0, 1000);
          if (!words) throw new BoardToolError('Replacement text cannot be empty.');
          next.text = words;
        }
        if (change.color !== undefined) {
          if (!['sticky', 'rect', 'ellipse', 'diamond'].includes(item.type)) throw new BoardToolError(`Item ${refOf(item.id)} cannot be recolored.`);
          next.fill = fillOf(change.color, item.fill);
        }
        updated.set(item.id, next);
      }
      const changed = [...updated.values()].filter(item => JSON.stringify(item) !== JSON.stringify(elements.find(old => old.id === item.id)));
      return { updated: changed, summary: `Changed ${changed.length} ${changed.length === 1 ? 'item' : 'items'}` };
    },
  },
  {
    name: 'arrange_items',
    description: 'Line up existing items. Groups become columns with a heading, which is how to cluster or sort sticky notes.',
    inputSchema: {
      type: 'object',
      properties: { groups: { type: 'array', maxItems: 8, items: { type: 'object', properties: { heading: text('Optional, up to 4 words'), refs }, required: ['refs'] } } },
      required: ['groups'],
    },
    run(elements, { groups }) {
      const columns = list(groups, 'groups', 8).map(group => ({ heading: clean(group?.heading, 40), items: list(group?.refs, 'refs', 60).map(ref => find(elements, ref)) }));
      const all = columns.flatMap(column => column.items);
      if (new Set(all.map(item => item.id)).size !== all.length) throw new BoardToolError('Put each item in one group only.');
      const ids = new Set(all.map(item => item.id));
      const removed = emptiedHeadings(elements, ids);
      const staying = elements.filter(item => !ids.has(item.id) && !removed.includes(item.id));
      const [x, y] = openSpot(staying);
      const start = !staying.length ? [extent(all).left, extent(all).top] : [x, y];
      const added = [];
      const updated = [];
      let left = start[0];
      for (const { heading, items } of columns) {
        let top = start[1];
        const width = Math.max(...items.map(item => item.w), heading ? textWidth(heading, 28) + 10 : 0);
        if (heading) added.push(handText(left, top, heading, 28, width));
        if (columns.some(column => column.heading)) top += 52;
        for (const item of items) { updated.push({ ...item, x: left, y: top, rotation: 0 }); top += item.h + 20; }
        left += width + 44;
      }
      return { added, updated, removed, summary: `Arranged ${all.length} items` };
    },
  },
  {
    name: 'remove_items',
    description: 'Remove items from the board. Only use when the user clearly asks to delete or replace something.',
    removes: true,
    inputSchema: { type: 'object', properties: { refs }, required: ['refs'] },
    run(elements, args) {
      const removed = [...new Set(list(args.refs, 'refs', 60).map(ref => find(elements, ref).id))];
      return { removed, summary: `Removed ${removed.length} ${removed.length === 1 ? 'item' : 'items'}` };
    },
  },
];

export function applyChange(elements, { added = [], updated = [], removed = [] }) {
  const changed = new Map(updated.map(item => [item.id, item]));
  const gone = new Set(removed);
  return [...elements.filter(item => !gone.has(item.id)).map(item => changed.get(item.id) ?? item), ...added];
}

export function runBoardTool(name, elements, args) {
  const tool = boardTools.find(entry => entry.name === name);
  if (!tool) throw new BoardToolError(`There is no tool called "${clean(String(name), 60)}".`);
  const { summary, ...change } = tool.run(elements, args && typeof args === 'object' ? args : {});
  const next = applyChange(elements, change);
  if (next.length > maxElements || !fitsCanvasBudget(next)) throw new BoardToolError(`A board holds up to ${maxElements} items, so this does not fit. Add fewer items.`);
  if (![...(change.added ?? []), ...(change.updated ?? [])].every(validElement)) throw new BoardToolError('Some of those values are not allowed on the board.');
  return { elements: next, change, summary };
}

// What differs between two versions of a board, as one change that can be previewed and undone.
export function changeBetween(before, after) {
  const original = new Map(before.map(item => [item.id, item]));
  const kept = new Set(after.map(item => item.id));
  return {
    added: after.filter(item => !original.has(item.id)),
    updated: after.filter(item => original.has(item.id) && JSON.stringify(original.get(item.id)) !== JSON.stringify(item)),
    removed: before.filter(item => !kept.has(item.id)).map(item => item.id),
  };
}
