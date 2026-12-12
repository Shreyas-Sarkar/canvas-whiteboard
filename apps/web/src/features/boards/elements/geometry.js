import { fitText, textTypes } from './text-layout.js';
import { legacyNoteSize, legacyNoteStyle } from '../../../../../../packages/board-elements/legacy.js';

export { fromNotes } from '../../../../../../packages/board-elements/legacy.js';

const textSize = [240, 108];
const maxPenPoints = 2048;
const maxDimension = 100000;

export { textTypes };

export function defaultStyle(type) {
  if (type === 'sticky') return { ...legacyNoteStyle, text: '' };

  const style = {
    stroke: '#303c36',
    fill: 'none',
    strokeWidth: 2,
    sketch: false,
  };
  if (!textTypes.includes(type)) return style;

  return {
    ...style,
    text: '',
    font: 'sans',
    fontSize: 20,
  };
}

export function createElement(type, start, end = start, style = {}, rawPoints = []) {
  const defaults = defaultStyle(type);
  const paint = Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, style[key] ?? value]),
  );
  const element = { id: style.id ?? crypto.randomUUID(), type, rotation: 0, ...paint };
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);

  if (textTypes.includes(type) && (dx < 4 || dy < 4)) {
    const [w, h] = type === 'sticky' ? [200, legacyNoteSize[1]] : textSize;
    return { ...element, x: start.x, y: start.y, w, h };
  }

  if (type === 'line' || type === 'arrow' || type === 'pen') {
    if (type !== 'pen' && Math.hypot(dx, dy) < 1) return null;
    const points = type === 'pen' && rawPoints.length > 1 ? rawPoints : [start, end];
    const [x, y, width, height] = pointBounds(points);
    const w = Math.min(maxDimension, Math.max(1, width));
    const h = Math.min(maxDimension, Math.max(1, height));
    const count = Math.min(points.length, maxPenPoints);
    const normalizedPoints = Array.from({ length: count }, (_, index) => {
      const point = points[Math.round(index * (points.length - 1) / (count - 1))];
      return {
        x: Math.round(Math.min(1, (point.x - x) / w) * 10000) / 10000,
        y: Math.round(Math.min(1, (point.y - y) / h) * 10000) / 10000,
      };
    });
    return { ...element, x, y, w, h, points: normalizedPoints };
  }

  if (dx < 1 || dy < 1) return null;
  return {
    ...element,
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    w: Math.min(maxDimension, dx),
    h: Math.min(maxDimension, dy),
  };
}

export function outlinePoints({ type, w, h }) {
  if (type === 'diamond') {
    return [{ x: w / 2, y: 0 }, { x: w, y: h / 2 }, { x: w / 2, y: h }, { x: 0, y: h / 2 }];
  }
  return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
}

export function strokePoints({ points, w, h }) {
  return points.map(({ x, y }) => ({ x: x * w, y: y * h }));
}

export function arrowHead([start, tip], strokeWidth) {
  const dx = tip.x - start.x;
  const dy = tip.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return [];

  const depth = Math.min(length * 0.5, Math.max(12, strokeWidth * 4));
  const ux = dx / length;
  const uy = dy / length;
  const baseX = tip.x - depth * ux;
  const baseY = tip.y - depth * uy;
  const halfWidth = depth * 0.5;

  return [
    { x: baseX - halfWidth * uy, y: baseY + halfWidth * ux },
    tip,
    { x: baseX + halfWidth * uy, y: baseY - halfWidth * ux },
  ];
}

function pointBounds(points) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;

  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }

  return [left, top, right - left, bottom - top];
}

function rotatePoint(point, cx, cy, radians) {
  const x = point.x - cx;
  const y = point.y - cy;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return { x: cx + x * cosine - y * sine, y: cy + x * sine + y * cosine };
}

function padding(element) {
  if (element.type === 'sticky') return 3;
  if (textTypes.includes(element.type)) return 0;
  return element.strokeWidth / 2 + (element.sketch ? 3 : 0);
}

function withMargin([x, y, w, h], margin) {
  return [x - margin, y - margin, w + 2 * margin, h + 2 * margin];
}

export function elementBounds(item) {
  const element = fitText(item);
  const { type, x, y, w, h, rotation, strokeWidth } = element;
  const radians = rotation * Math.PI / 180;
  const cx = w / 2;
  const cy = h / 2;
  let bounds;

  if (type === 'ellipse') {
    const rx = Math.hypot(cx * Math.cos(radians), cy * Math.sin(radians));
    const ry = Math.hypot(cx * Math.sin(radians), cy * Math.cos(radians));
    bounds = [x + cx - rx, y + cy - ry, 2 * rx, 2 * ry];
  } else {
    const points = element.points ? strokePoints(element) : outlinePoints(element);
    if (type === 'arrow') points.push(...arrowHead(points, strokeWidth));
    if (type === 'sticky' && element.fill !== 'none') {
      points.push(...outlinePoints(element).map(point => ({ x: point.x + 2, y: point.y + 3 })));
    }

    bounds = pointBounds(points.map(point => {
      const rotated = rotatePoint(point, cx, cy, radians);
      return { x: x + rotated.x, y: y + rotated.y };
    }));
  }

  return withMargin(bounds, type === 'sticky' ? 0 : padding(element));
}

function segmentDistance(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(point.x - start.x, point.y - start.y);

  const dot = (point.x - start.x) * dx + (point.y - start.y) * dy;
  const fraction = Math.max(0, Math.min(1, dot / lengthSquared));
  return Math.hypot(point.x - start.x - dx * fraction, point.y - start.y - dy * fraction);
}

function nearStroke(point, points, tolerance) {
  return points.some((end, index) => index > 0 && segmentDistance(point, points[index - 1], end) <= tolerance);
}

export function containsPoint(item, point, tolerance = 0) {
  const element = fitText(item);
  const { type, x, y, w, h, rotation, strokeWidth } = element;
  const local = rotatePoint({ x: point.x - x, y: point.y - y }, w / 2, h / 2, -rotation * Math.PI / 180);
  const margin = tolerance + padding(element);

  if (element.points) {
    const points = strokePoints(element);
    return nearStroke(local, points, margin)
      || (type === 'arrow' && nearStroke(local, arrowHead(points, strokeWidth), margin));
  }

  if (type === 'ellipse' || type === 'diamond') {
    const horizontal = Math.abs(local.x - w / 2) / (w / 2 + margin);
    const vertical = Math.abs(local.y - h / 2) / (h / 2 + margin);
    return (type === 'ellipse' ? Math.hypot(horizontal, vertical) : horizontal + vertical) <= 1;
  }

  return local.x >= -margin && local.x <= w + margin && local.y >= -margin && local.y <= h + margin;
}

export function selectionBounds(elements) {
  if (!elements.length) return null;

  return pointBounds(elements.flatMap(element => {
    const [x, y, w, h] = elementBounds(element);
    return [{ x, y }, { x: x + w, y: y + h }];
  }));
}

export function boardBounds(elements, imageBounds) {
  const artwork = selectionBounds(elements);
  if (!artwork && !imageBounds) return [0, 0, 800, 500];
  const points = [artwork, imageBounds].filter(Boolean).flatMap(([x, y, w, h]) => [
    { x, y },
    { x: x + w, y: y + h },
  ]);
  return withMargin(pointBounds(points), 40);
}
