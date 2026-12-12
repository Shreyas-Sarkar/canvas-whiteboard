import React from 'react';
import { elementBounds, selectionBounds } from '../elements/geometry';

function Frame({ bounds: [x, y, w, h], zoom, className, pad = 8 }) {
  const space = pad / zoom;
  return <rect className={className} x={x - space} y={y - space} width={w + 2 * space} height={h + 2 * space} rx={8 / zoom} />;
}

// Outlines what the assistant wants to change, drawn over the previewed board.
export function ProposalPreview({ change, elements, zoom }) {
  const removed = new Set(change.removed);
  const changed = [...change.added, ...change.updated];
  const touched = new Set([...changed.map(item => item.id), ...change.removed]);
  // One outline reads better than many, as long as it does not wrap around something that is not changing.
  const whole = changed.length > 0 && selectionBounds(changed);
  const together = whole && !elements.some(item => {
    if (touched.has(item.id)) return false;
    const [x, y, w, h] = elementBounds(item);
    return x < whole[0] + whole[2] && whole[0] < x + w && y < whole[1] + whole[3] && whole[1] < y + h;
  });
  return (
    <g className="proposal" pointerEvents="none" aria-hidden="true">
      {together && <Frame bounds={whole} zoom={zoom} className="proposal-added" pad={16} />}
      {!together && change.added.length > 0 && <Frame bounds={selectionBounds(change.added)} zoom={zoom} className="proposal-added" pad={16} />}
      {!together && change.updated.map(item => <Frame key={item.id} bounds={elementBounds(item)} zoom={zoom} className="proposal-added" />)}
      {elements.filter(item => removed.has(item.id)).map(item => <Frame key={item.id} bounds={elementBounds(item)} zoom={zoom} className="proposal-removed" pad={3} />)}
    </g>
  );
}
