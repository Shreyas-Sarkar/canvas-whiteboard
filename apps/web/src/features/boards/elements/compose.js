// Small builders for ready-made artwork: the home page board and the starter templates.
const ink = '#16181d';
export const paper = { yellow: '#ffe58a', mint: '#c9f0d8', sky: '#cfe0ff', rose: '#ffd3dc', lilac: '#e4dcff' };

export function item(id, type, x, y, w, h, data = {}) {
  return { id, type, x, y, w, h, rotation: 0, stroke: ink, fill: 'none', strokeWidth: 2, sketch: false, ...data };
}

export const note = (id, x, y, text, fill, rotation = 0, [w, h] = [150, 104]) =>
  item(id, 'sticky', x, y, w, h, { text, fill, font: 'hand', fontSize: 22, strokeWidth: 1, rotation });

export const label = (id, x, y, text, fontSize = 22, w = 220) =>
  item(id, 'text', x, y, w, fontSize * 1.5, { text, font: 'hand', fontSize });

export const bullets = (id, x, y, text, w = 170, h = 110) =>
  item(id, 'bullets', x, y, w, h, { text, font: 'hand', fontSize: 21 });

export const box = (id, x, y, fill, w = 124, h = 56, type = 'rect') => item(id, type, x, y, w, h, { fill, sketch: true });

export const arrow = (id, x1, y1, x2, y2, stroke = ink) => item(id, 'arrow', Math.min(x1, x2), Math.min(y1, y2), Math.max(1, Math.abs(x2 - x1)), Math.max(1, Math.abs(y2 - y1)), {
  stroke, sketch: true,
  points: [{ x: x1 <= x2 ? 0 : 1, y: y1 <= y2 ? 0 : 1 }, { x: x1 <= x2 ? 1 : 0, y: y1 <= y2 ? 1 : 0 }],
});

export const chart = (id, x, y, w, h, type, title, rows) => item(id, 'chart', x, y, w, h, {
  chart: { type, title, rows: rows.map(([name, value, color]) => ({ label: name, value, color })) },
});
