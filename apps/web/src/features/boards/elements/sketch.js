// Seed each pass independently so collaborators and exports see the same pencil marks.
function randomSource(key) {
  let seed = 0;
  for (const character of key) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

export function sketchPath(points, key, closed) {
  const random = randomSource(key);
  const path = [`M${points[0].x} ${points[0].y}`];
  const edges = closed ? points.length : points.length - 1;
  for (let i = 0; i < edges; i++) {
    const start = points[i];
    const end = points[(i + 1) % points.length];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;

    // Displace across the edge, keeping corners and the arrow tip joined.
    const amplitude = Math.min(2.8, length * 0.1) * (random() < 0.5 ? -1 : 1);
    const point = (t, offset) => {
      const normal = amplitude * offset / length;
      return `${start.x + dx * t - dy * normal} ${start.y + dy * t + dx * normal}`;
    };
    if (length < 36) {
      path.push(`Q${point(0.3 + random() * 0.4, 1.25 + random() * 0.5)} ${point(1, 0)}`);
      continue;
    }
    const steps = Math.min(24, Math.max(3, Math.ceil(length / 65)));
    let previous = 0;
    let startT = 0;
    for (let j = 1; j <= steps; j++) {
      const endT = j === steps ? 1 : (j + random() * 0.5 - 0.25) / steps;
      const drift = j === 1 ? 0.7 + random() * 0.3 : random() * 1.6 - 0.9;
      const offset = j === steps ? 0 : drift;
      const a = point(startT + (endT - startT) * 0.3, previous);
      const b = point(endT - (endT - startT) * 0.35, offset);
      path.push(`C${a} ${b} ${point(endT, offset)}`);
      startT = endT;
      previous = offset;
    }
  }
  return path.join('') + (closed ? 'Z' : '');
}

export function sketchOval(w, h, key) {
  const random = randomSource(key);
  const step = Math.PI / 4;
  const handle = 4 / 3 * Math.tan(step / 4);
  const phase = random() * step;
  const amplitude = Math.min(2.8, Math.min(w, h) * 0.05);
  // Shared tangents keep the oval smooth through all eight uneven arcs.
  const anchors = Array.from({ length: 8 }, (_, i) => {
    const angle = phase + i * step;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const shift = amplitude * (i % 2 ? random() * 1.6 - 1 : 0.7 + random() * 0.3);
    const x = w / 2 + (w / 2 + shift) * cos;
    const y = h / 2 + (h / 2 + shift) * sin;
    return direction => `${x - direction * handle * w / 2 * sin} ${y + direction * handle * h / 2 * cos}`;
  });
  const arcs = anchors.map((anchor, i) => {
    const next = anchors[(i + 1) % anchors.length];
    return `C${anchor(1)} ${next(-1)} ${next(0)}`;
  });
  return `M${anchors[0](0)}${arcs.join('')}Z`;
}
