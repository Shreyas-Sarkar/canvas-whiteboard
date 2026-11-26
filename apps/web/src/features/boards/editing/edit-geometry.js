export function dragBox(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export function withinMarquee([x, y, w, h], box) {
  return x >= box.x && y >= box.y && x + w <= box.x + box.w && y + h <= box.y + box.h;
}

export function transformSelection(elements, gesture, pointer) {
  const { kind, start, ids, bounds } = gesture;
  const dx = pointer.x - start.x;
  const dy = pointer.y - start.y;
  const [left, top, width, height] = bounds;
  const cx = left + width / 2;
  const cy = top + height / 2;
  const angle = Math.atan2(pointer.y - cy, pointer.x - cx) - Math.atan2(start.y - cy, start.x - cx);
  const axisLength = Math.max(1, width * width + height * height);
  const smallestSide = Math.min(...elements.filter(element => ids.includes(element.id)).map(element =>
    ['line', 'arrow', 'pen'].includes(element.type) && Math.min(element.w, element.h) === 1
      ? Math.max(element.w, element.h) : Math.min(element.w, element.h)));
  const scale = Math.max(Math.min(1, 1 / smallestSide), 1 + (width * dx + height * dy) / axisLength);
  return elements.map(element => {
    if (!ids.includes(element.id)) return element;
    if (kind === 'move') return { ...element, x: element.x + dx, y: element.y + dy };
    if (kind === 'resize') return {
      ...element,
      x: left + (element.x - left) * scale,
      y: top + (element.y - top) * scale,
      w: Math.max(1, element.w * scale),
      h: Math.max(1, element.h * scale),
      ...(element.fontSize ? { fontSize: Math.max(1, Math.min(512, Math.round(element.fontSize * scale))) } : {}),
    };
    const x = element.x + element.w / 2 - cx;
    const y = element.y + element.h / 2 - cy;
    return {
      ...element,
      x: cx + x * Math.cos(angle) - y * Math.sin(angle) - element.w / 2,
      y: cy + x * Math.sin(angle) + y * Math.cos(angle) - element.h / 2,
      rotation: (element.rotation + angle * 180 / Math.PI + 720) % 360,
    };
  });
}
