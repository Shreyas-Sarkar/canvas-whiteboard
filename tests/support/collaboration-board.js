export const demoUsers = {
  localhost: { id: 'canvas-owner', name: 'Maya Rao', email: 'maya@example.test' },
  '127.0.0.1': { id: 'canvas-editor', name: 'Alex Chen', email: 'alex@example.test' },
};

export function seededArtwork() {
  const colors = ['#276d4c', '#245ad8', '#d8193f', '#d57911'];
  function item(type, x, y, w, h, data) {
    return { id: crypto.randomUUID(), type, x, y, w, h, rotation: 0, stroke: '#303c36', strokeWidth: 2, fill: 'none', sketch: false, ...data };
  }
  function chart(type, title, x, y, values) {
    return item('chart', x, y, 420, 295, {
      chart: { type, title, rows: values.map((value, index) => ({ label: 'Q' + (index + 1), value, color: colors[index] })) },
    });
  }
  return [
    item('text', 0, 0, 650, 55, { text: 'Quarterly product review', font: 'hand', fontSize: 38 }),
    item('emoji', 790, 0, 60, 60, { emoji: '✨' }),
    chart('bar', 'Revenue', 0, 74, [30, 55, 40, 68]),
    chart('line', 'Pipeline', 455, 74, [18, 34, 28, 52]),
    chart('pie', 'Project mix', 0, 397, [44, 20, 30, 10]),
    chart('donut', 'Revenue share', 455, 397, [35, 18, 21, 26]),
    item('sticky', 903, 85, 180, 130, { text: 'Review the trends together. Add your next action here.', font: 'hand', fontSize: 20, fill: '#fff0b8' }),
  ];
}
