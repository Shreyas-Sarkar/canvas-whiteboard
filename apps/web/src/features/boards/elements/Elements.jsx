import React from 'react';
import { ChartArtwork } from '../media/ChartArtwork';
import { EmojiArtwork } from '../media/EmojiArtwork';
import { arrowHead, defaultStyle, outlinePoints, strokePoints, textTypes } from './geometry.js';

function pathThrough(points, close = false) {
  if (!points.length) return '';
  return `M${points.map(({ x, y }) => `${x} ${y}`).join('L')}${close ? 'Z' : ''}`;
}

function sketchPath(points, id, close) {
  const seed = Array.from(id).reduce((hash, char) => Math.imul(hash, 31) ^ char.charCodeAt(0), 0);
  const lastPoint = close ? points.length : points.length - 1;
  const path = [`M${points[0].x} ${points[0].y}`];

  for (let i = 0; i < lastPoint; i += 1) {
    const start = points[i];
    const end = points[(i + 1) % points.length];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1;
    const direction = (seed >> i) & 1 ? -1 : 1;
    const nudge = direction * Math.min(2.2, length / 12) / length;
    const firstX = start.x + dx * 0.35 - dy * nudge;
    const firstY = start.y + dy * 0.35 + dx * nudge;
    const secondX = start.x + dx * 0.7 + dy * nudge * 0.55;
    const secondY = start.y + dy * 0.7 - dx * nudge * 0.55;
    path.push(`C${firstX} ${firstY} ${secondX} ${secondY} ${end.x} ${end.y}`);
  }

  return close ? `${path.join('')}Z` : path.join('');
}

function Outline({ element, points, closed = false }) {
  const { id, fill, stroke, strokeWidth, sketch } = element;
  const cleanPath = pathThrough(points, closed);
  const drawSketch = sketch && element.type !== 'pen';
  const strokeProps = { stroke, strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round' };

  return (
    <>
      <path d={drawSketch ? sketchPath(points, id, closed) : cleanPath} fill={closed ? fill : 'none'} {...strokeProps} />
      {sketch && strokeWidth > 0 && (
        <path d={cleanPath} transform="translate(0.7 0.8)" fill="none" {...strokeProps} strokeWidth={strokeWidth * 0.65} opacity="0.36" />
      )}
    </>
  );
}

function Shape({ element }) {
  const { type, w, h, stroke, fill, strokeWidth, sketch } = element;
  if (type === 'ellipse') {
    const ellipse = { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 };

    return (
      <>
        <ellipse {...ellipse} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        {sketch && strokeWidth > 0 && (
          <ellipse {...ellipse} rx={Math.max(0.5, w / 2 - 0.95)} ry={h / 2 + 0.55}
            transform="translate(0.85 -0.75)" fill="none" stroke={stroke} strokeWidth={strokeWidth * 0.75} opacity="0.4" />
        )}
      </>
    );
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

function estimatedCharacterWidth(character, hand) {
  if (/\s/u.test(character)) return hand ? 0.23 : 0.27;
  if (/[ilI.,!|:'’]/u.test(character)) return hand ? 0.2 : 0.24;
  if (/[mwMW@%&]/u.test(character)) return hand ? 0.66 : 0.87;
  if (/[^\u0000-\u024F]/u.test(character)) return 1;
  if (/[A-Z0-9]/u.test(character)) return hand ? 0.49 : 0.61;
  return hand ? 0.43 : 0.54;
}

function wrapLine(paragraph, width, fontSize, hand) {
  if (paragraph === '') return [''];
  const lines = [];
  let line = '';
  let length = 0;

  for (const word of paragraph.match(/\S+\s*|\s+/gu) ?? []) {
    const wordWidth = Array.from(word).reduce((sum, character) => sum + estimatedCharacterWidth(character, hand), 0);
    if (line.trim() && (length + wordWidth) * fontSize > width) {
      lines.push(line.trimEnd());
      line = '';
      length = 0;
    }

    for (const char of word) {
      const charWidth = estimatedCharacterWidth(char, hand);
      if (line && (length + charWidth) * fontSize > width) {
        lines.push(line.trimEnd());
        line = '';
        length = 0;
      }
      if (!line && lines.length && /\s/u.test(char)) continue;
      line += char;
      length += charWidth;
    }
  }

  if (line || !lines.length) lines.push(line.trimEnd());
  return lines;
}

function WrittenElement({ element }) {
  const { type, w, h, fill, stroke, text = '' } = element;
  const defaults = defaultStyle(type);
  const font = element.font ?? defaults.font;
  const fontSize = element.fontSize ?? defaults.fontSize;
  const isSticky = type === 'sticky';
  const isList = type === 'bullets';
  const hasFill = fill !== 'none';
  const inset = isSticky ? Math.min(11, w * 0.08) : hasFill ? Math.min(6, w * 0.08) : 0;
  const top = isSticky ? Math.min(7, h * 0.08) : inset;
  const indent = isList ? fontSize * 0.95 : 0;
  const lineHeight = fontSize * 1.2;
  const hand = font === 'hand';
  const textWidth = Math.max(1, w - 2 * inset - indent);
  const maxLines = Math.max(1, Math.ceil((h - top) / lineHeight));
  const lines = text.split(/\r\n|[\r\n]/u).flatMap(raw => {
    const paragraph = isList ? raw.replace(/^\s*(?:[-*•]\s+|•)/u, '') : raw;
    return wrapLine(paragraph, textWidth, fontSize, hand)
      .map((line, index) => ({ line, bullet: isList && index === 0 && Boolean(paragraph.trim()) }));
  }).slice(0, maxLines);

  return (
    <>
      {isSticky && hasFill && <rect x="2" y="3" width={w} height={h} fill="#16181d" opacity=".09" />}
      {hasFill && <rect width={w} height={h} fill={fill} />}
      <svg width={w} height={h} overflow="hidden">
        <text fill={stroke} fontSize={fontSize} fontFamily={hand ? 'Caveat,cursive' : "'DM Sans',sans-serif"}
          fontWeight={hand ? 500 : 400} xmlSpace="preserve">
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
  return elements.map(element => {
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
