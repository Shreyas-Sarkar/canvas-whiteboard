import React from 'react';

export default function Selection({bounds, marquee, zoom}) {
  const scale = 1 / zoom;
  if (marquee) {
    const { x, y, w, h } = marquee;
    return <rect x={x} y={y} width={w} height={h} className="marquee" pointerEvents="none" />;
  }
  if (!bounds) return null;
  const [x, y, w, h] = bounds;
  return (
    <g className="selection">
      <rect x={x} y={y} width={w} height={h} pointerEvents="none" />
      <path d={`M${x + w / 2} ${y}v${-24 * scale}`} pointerEvents="none" />
      <circle
        role="img" aria-label="Rotate selection" data-handle="rotate"
        cx={x + w / 2} cy={y - 24 * scale} r={6 * scale}
      />
      <rect
        role="img" aria-label="Resize selection" data-handle="resize"
        x={x + w - 5 * scale} y={y + h - 5 * scale}
        width={10 * scale} height={10 * scale} rx={2 * scale}
      />
    </g>
  );
}
