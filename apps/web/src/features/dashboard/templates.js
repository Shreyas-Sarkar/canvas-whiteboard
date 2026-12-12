import { sample } from './sample.js';
import { accent } from '../../shared/accent.js';
import { arrow, box, bullets, chart, label, note, paper } from '../boards/elements/compose.js';

const { yellow, mint, sky, rose, lilac } = paper;
const step = (id, x, y, text, fill, inset = 22) => [box(id, x, y, fill, 150, 64), label(id + '-t', x + inset, y + 15, text, 24, 150 - inset)];
const table = (id, x, y, name, fill, fields) => [
  box(id, x, y, '#ffffff', 190, 190), box(id + '-h', x, y, fill, 190, 44), label(id + '-t', x + 14, y + 6, name, 24, 160), bullets(id + '-f', x + 14, y + 56, fields, 164, 124),
];

export const templates = [
  {
    id: 'flow', name: 'User flow', title: 'User flow',
    elements: [
      label('title', 0, 0, 'User flow', 40, 260),
      ...step('a', 0, 90, 'Land', sky, 50), arrow('a1', 160, 122, 220, 122), ...step('b', 230, 90, 'Sign up', mint, 40), arrow('b1', 390, 122, 450, 122),
      box('c', 460, 62, yellow, 170, 120, 'diamond'), label('c-t', 506, 105, 'Verified?', 23, 100),
      arrow('c1', 640, 122, 700, 122), ...step('d', 710, 90, 'First board', rose, 25),
      arrow('c2', 545, 192, 545, 250, accent), ...step('e', 470, 260, 'Resend code', lilac, 18), note('n', 0, 220, 'Where do people give up?', yellow, -3, [170, 110]),
    ],
  },
  {
    id: 'retro', name: 'Retro', title: 'Team retro',
    elements: [
      label('title', 0, 0, 'Team retro', 40, 260),
      ...[['Went well', mint, 'We shipped on time'], ['Was hard', rose, 'Too many meetings'], ['Try next', sky, 'One day with no calls']].flatMap(([name, fill, text], column) => [
        box(`c${column}`, column * 250, 80, '#ffffff', 230, 330), label(`h${column}`, column * 250 + 18, 92, name, 28, 190),
        note(`n${column}`, column * 250 + 22, 146, text, fill, column % 2 ? 2 : -2), note(`m${column}`, column * 250 + 58, 276, 'Add yours', fill, column % 2 ? -2 : 2),
      ]),
    ],
  },
  {
    id: 'launch', name: 'Launch plan', title: 'Launch plan',
    elements: [
      label('title', 0, 0, 'Launch plan', 40, 280), ...step('a', 0, 86, 'Build', sky, 50), arrow('a1', 160, 118, 210, 118), ...step('b', 220, 86, 'Test', mint, 52), arrow('b1', 380, 118, 430, 118, accent), ...step('c', 440, 86, 'Ship', rose, 52),
      note('n1', 0, 200, 'What could go wrong?', yellow, -3), note('n2', 176, 208, 'Who tells customers?', lilac, 2), bullets('todo', 356, 204, 'Write the post\nRecord a demo\nInvite first users', 230, 110),
      chart('chart', 640, 40, 340, 270, 'bar', 'Signups', [['Mon', 12, '#c9cdd6'], ['Tue', 19, '#9aa1b0'], ['Wed', 31, '#565b66'], ['Thu', 54, accent]]),
    ],
  },
  {
    id: 'database', name: 'Database', title: 'Database schema',
    elements: [
      label('title', 0, 0, 'Database schema', 40, 340),
      ...table('users', 0, 90, 'users', sky, 'id\nemail\nname\ncreated_at'), arrow('r1', 200, 160, 270, 160),
      ...table('boards', 280, 90, 'boards', mint, 'id\nowner_id\ntitle\nupdated_at'), arrow('r2', 480, 160, 550, 160, accent),
      ...table('members', 560, 90, 'members', rose, 'board_id\nuser_id\nrole'),
    ],
  },
];

export function templateBoard(id) {
  const template = id === sample.id ? sample : templates.find(entry => entry.id === id);
  return template && {
    title: template.title, background: 'dots', revision: 0,
    elements: template.elements.map(element => ({ ...element, id: crypto.randomUUID() })),
  };
}
