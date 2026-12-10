// Starting artwork and teammate scripts for the playable home page board.
// Coordinates are measured from the horizontal centre of the board.
const ink = '#16181d';

function item(id, type, x, y, w, h, data = {}) {
  return { id: `00000000-0000-4000-8000-0000000000${id}`, type, x, y, w, h, rotation: 0, stroke: ink, fill: 'none', strokeWidth: 2, sketch: false, ...data };
}
const note = (id, x, y, text, fill, rotation = 0, size = [150, 104]) =>
  item(id, 'sticky', x, y, ...size, { text, fill, font: 'hand', fontSize: 22, strokeWidth: 1, rotation });
const label = (id, x, y, text, fontSize = 22, w = 220) => item(id, 'text', x, y, w, fontSize * 1.5, { text, font: 'hand', fontSize });
const box = (id, x, y, fill, w = 124, h = 56) => item(id, 'rect', x, y, w, h, { fill, sketch: true });
const arrow = (id, x1, y1, x2, y2, stroke = ink) => item(id, 'arrow', Math.min(x1, x2), Math.min(y1, y2), Math.max(1, Math.abs(x2 - x1)), Math.max(1, Math.abs(y2 - y1)), {
  stroke, sketch: true,
  points: [{ x: x1 <= x2 ? 0 : 1, y: y1 <= y2 ? 0 : 1 }, { x: x1 <= x2 ? 1 : 0, y: y1 <= y2 ? 1 : 0 }],
});
const chart = (id, x, y, w, h, type, accent) => item(id, 'chart', x, y, w, h, {
  chart: { type, title: 'Signups this week', rows: [['Mon', 12], ['Tue', 19], ['Wed', 31], ['Thu', 54]].map(([name, value], index) => ({ label: name, value, color: index === 3 ? accent : '#c9cdd6' })) },
});

const yellow = '#ffe58a';
const mint = '#c9f0d8';
const sky = '#cfe0ff';
const rose = '#ffd3dc';
export const noteId = number => `00000000-0000-4000-8000-0000000000${number}`;

export const scenes = {
  wide: {
    width: 1400,
    elements: accent => [
      note('20', -650, 60, 'What breaks if 100 people join?', yellow, -5, [166, 118]),
      note('21', -590, 236, 'Record a 30 second demo', sky, 4, [160, 112]),
      box('11', -640, 452, mint), label('12', -614, 463, 'Sign up', 24, 90),
      arrow('13', -508, 480, -452, 480),
      box('14', -444, 452, rose), label('15', -428, 463, 'First board', 24, 110),
      chart('30', 340, 396, 300, 226, 'bar', accent),
      note('22', 470, 56, 'Ship on Friday?', rose, 4, [160, 112]),
      label('31', 478, 250, 'who owns this?', 26, 190),
      arrow('32', 548, 244, 544, 188, accent),
    ],
    maya: [
      { at: [-300, 640] }, { to: [-510, 300], ms: 1200 }, { drag: '21', to: [-490, 334], ms: 1000 }, { to: [-400, 400], ms: 600 },
    ],
    alex: [
      { at: [680, 320] }, { to: [620, 318], ms: 1000 }, { write: { id: '23', x: 486, y: 290, text: 'me! - Alex', fill: 'none', w: 150, h: 40, type: 'text' }, ms: 900 }, { to: [600, 352], ms: 500 },
    ],
  },
  compact: {
    width: 390,
    elements: accent => [
      note('20', -170, 22, 'What breaks if 100 people join?', yellow, -3),
      note('22', 14, 30, 'Ship on Friday?', rose, 3),
      box('11', -170, 164, sky, 112, 50), label('12', -148, 172, 'Sign up', 23, 80),
      arrow('13', -52, 189, 10, 189, accent),
      box('14', 18, 164, mint, 124, 50), label('15', 32, 172, 'First board', 23, 112),
      note('21', -80, 244, 'Record a 30 second demo', sky, -1),
    ],
    maya: [{ at: [150, 330] }, { to: [0, 300], ms: 1000 }, { drag: '21', to: [60, 306], ms: 900 }, { to: [120, 340], ms: 500 }],
    alex: [{ at: [-190, 350] }, { to: [-120, 230], ms: 1400 }],
  },
};

export function writtenItem({ id, x, y, w, h, fill, type = 'sticky' }) {
  return item(id, type, x, y, w, h, { text: '', fill, font: 'hand', fontSize: type === 'text' ? 28 : 22, strokeWidth: 1 });
}
