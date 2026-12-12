// Starting artwork and teammate scripts for the playable home page board.
// Coordinates are measured from the horizontal centre of the board.
import * as compose from '../boards/elements/compose.js';

export const noteId = number => `00000000-0000-4000-8000-0000000000${number}`;
const withId = build => (number, ...rest) => build(noteId(number), ...rest);
const [note, label, box, arrow] = [compose.note, compose.label, compose.box, compose.arrow].map(withId);
const { yellow, mint, sky, rose } = compose.paper;
const chart = (number, x, y, w, h, type, accent) => compose.chart(noteId(number), x, y, w, h, type, 'Signups this week',
  [['Mon', 12, '#c9cdd6'], ['Tue', 19, '#c9cdd6'], ['Wed', 31, '#c9cdd6'], ['Thu', 54, accent]]);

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
    assistant: [{ at: [90, 640] }, { to: [352, 412], ms: 1300 }, { show: '30', ms: 1100 }, { to: [300, 600], ms: 900 }],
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
  return compose.item(noteId(id), type, x, y, w, h, { text: '', fill, font: 'hand', fontSize: type === 'text' ? 28 : 22, strokeWidth: 1 });
}
