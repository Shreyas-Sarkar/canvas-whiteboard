import React, { useEffect, useReducer } from 'react';
import { sketchOval, sketchPath } from './sketch.js';
import { fitText, textLayout } from './text-layout.js';
import { ChartArtwork } from '../media/ChartArtwork';
import { EmojiArtwork } from '../media/EmojiArtwork';
import { arrowHead, outlinePoints, strokePoints, textTypes } from './geometry.js';

function pathThrough(points, close = false) {
  if (!points.length) return '';
  return `M${points.map(({ x, y }) => `${x} ${y}`).join('L')}${close ? 'Z' : ''}`;
}

function Outline({ element, points = [], closed = false }) {
  const { id, fill, stroke, strokeWidth, sketch } = element;
  const cleanPath = pathThrough(points, closed);
  const draw = key => element.type === 'ellipse'
    ? sketchOval(element.w, element.h, key)
    : sketchPath(points, key, closed);
  const drawSketch = sketch && element.type !== 'pen';
  const strokeProps = { stroke, strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round' };

  return (
    <>
      <path d={drawSketch ? draw(id) : cleanPath} fill={closed ? fill : 'none'} {...strokeProps} />
      {sketch && strokeWidth > 0 && (
        <path
          d={drawSketch ? draw(id + '-echo') : cleanPath}
          transform={drawSketch ? undefined : 'translate(0.7 0.8)'}
          fill="none" {...strokeProps} strokeWidth={strokeWidth * 0.65} opacity="0.36"
        />
      )}
    </>
  );
}

function Shape({ element }) {
  const { type, w, h, stroke, fill, strokeWidth, sketch } = element;
  if (type === 'ellipse') {
    if (sketch) return <Outline element={element} closed />;
    return <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }

  if (!element.points) return <Outline element={element} points={outlinePoints(element)} closed />;

  const points = strokePoints(element);
  const start = points[0];
  if (points.every(point => point.x === start.x && point.y === start.y)) {
    return <circle cx={start.x} cy={start.y} r={strokeWidth / 2} fill={stroke} />;
  }

  const head = type === 'arrow' ? arrowHead(points, strokeWidth) : [];

  return (
    <>
      <Outline element={element} points={points} />
      {head.length > 0 && <Outline element={element} points={head} />}
    </>
  );
}

function WrittenElement({ element }) {
  const { type, w, h, fill, stroke } = element;
  const { lines, inset, indent, top, lineHeight, fontSize, family, weight } = textLayout(element);
  const isSticky = type === 'sticky';
  const hasFill = fill !== 'none';

  return (
    <>
      {isSticky && hasFill && <rect x="2" y="3" width={w} height={h} fill="#16181d" opacity=".09" />}
      {hasFill && <rect width={w} height={h} fill={fill} />}
      <svg width={w} height={h} overflow="visible">
        <text fill={stroke} fontSize={fontSize} fontFamily={family} fontWeight={weight} xmlSpace="preserve">
          {lines.map(({ line, bullet }, index) => {
            const y = top + fontSize + index * lineHeight;
            return (
              <React.Fragment key={index}>
                {bullet && <tspan x={inset} y={y}>•</tspan>}
                <tspan x={inset + indent} y={y}>{line}</tspan>
              </React.Fragment>
            );
          })}
        </text>
      </svg>
    </>
  );
}

function ElementArtwork({ element, assets }) {
  if (textTypes.includes(element.type)) return <WrittenElement element={element} />;
  if (element.type === 'chart') return <ChartArtwork element={element} />;
  if (element.type === 'emoji') return <EmojiArtwork element={element} />;
  if (element.type === 'image') {
    const url = assets?.[element.assetId];
    if (url) return <image href={url} width={element.w} height={element.h}
      aria-label="Uploaded image" referrerPolicy="no-referrer" />;
    return <rect width={element.w} height={element.h} fill="#f0f1f4" aria-label="Image unavailable" />;
  }
  return <Shape element={element} />;
}

export function Elements({ elements, assets }) {
  // Reflow if the first paint measured a fallback font.
  const [, reflow] = useReducer(value => value + 1, 0);
  useEffect(() => {
    document.fonts.addEventListener('loadingdone', reflow);
    return () => document.fonts.removeEventListener('loadingdone', reflow);
  }, []);
  return elements.map(item => {
    const element = fitText(item);
    const { id, type, x, y, w, h, rotation } = element;
    return (
      <g key={id} data-element-id={id} data-element-type={type}
        transform={`translate(${x} ${y}) rotate(${rotation} ${w / 2} ${h / 2})`} style={{ userSelect: 'none' }}>
        <ElementArtwork element={element} assets={assets} />
      </g>
    );
  });
}

export default Elements;
