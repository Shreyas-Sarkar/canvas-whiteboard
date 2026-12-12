import { arrow, box, bullets, chart, item, label, note, paper } from '../boards/elements/compose.js';

export const signups = chart('signups', 590, 212, 300, 210, 'bar', 'Volunteer signups', [
  ['Mon', 3, '#a3badf'], ['Tue', 6, '#7599d0'], ['Wed', 8, '#466ead'], ['Thu', 12, '#ff4a26'],
]);

const stations = [
  ['Drop off', paper.sky, 'Check each book\nStamp a token', 'Maya · 9 am'],
  ['Browse', paper.yellow, 'Sort by genre\nLabel the tables', 'Leo · 10 am'],
  ['Take home', paper.mint, 'Collect tokens\nPack extra books', 'Jo · 2 pm'],
];

export const sample = {
  id: 'book-swap',
  title: 'Saturday book swap',
  elements: [
    label('title', 0, 0, 'Saturday book swap', 46, 450),
    { ...label('where', 545, 22, 'Community hall   /   10 am – 3 pm', 18, 340), font: 'sans' },
    ...stations.flatMap(([name, color, tasks, owner], i) => {
      const x = i * 315;
      return [
        box('station' + i, x, 92, color, 255, 78),
        label('name' + i, x + 24, 108, name, 32, 212),
        ...(i < 2 ? [arrow('link' + i, x + 266, 131, x + 304, 131)] : []),
        label('owner' + i, x + 8, 194, owner, 25, 245),
        bullets('jobs' + i, x + 8, 242, tasks, 245, 68),
      ];
    }),
    note('reminder', 6, 348, 'Bring a box for\nleftover books', paper.rose, -3, [212, 104]),
    note('question', 249, 348, 'Set aside a table\nfor kids’ books', paper.lilac, 2, [212, 104]),
    item('pin', 'emoji', 415, 323, 40, 40, { emoji: '📌' }),
    { ...signups, x: 554, y: 326, w: 330, h: 232 },
  ],
};
