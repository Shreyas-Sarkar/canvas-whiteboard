import React from 'react';

const width = 420;
const height = 264;
const fontFamily = "'DM Sans', sans-serif";
const numberFormat = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });
const compactFormat = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 4 });

function numberLabel(value) {
  if (!value) return '0';
  if (Math.abs(value) >= 1e6) return compactFormat.format(value);
  return Math.abs(value) < 0.001 ? value.toExponential(2) : numberFormat.format(value);
}

function fitLabel(label, available, fontSize) {
  const characters = Array.from(label);
  const limit = Math.max(1, Math.floor(available / (fontSize * 0.72)));
  return characters.length > limit ? `${characters.slice(0, limit - 1).join('')}…` : label;
}

function chartScale(min, max) {
  const target = (max - min) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const interval = magnitude ? [1, 2, 2.5, 5, 10].find(factor => factor * magnitude >= target) * magnitude : Number.MIN_VALUE;
  const first = min < 0 ? Math.min(-1, Math.floor(min / interval)) : 0;
  const last = max > 0 ? Math.max(1, Math.ceil(max / interval)) : 0;
  return Array.from({ length: last - first + 1 }, (_, index) => (index + first) * interval);
}

function NumericChart({ chart, top }) {
  const { rows, type } = chart;
  const values = rows.map(row => row.value);
  const minValue = Math.min(0, ...values);
  const maxValue = Math.max(0, ...values);
  const ticks = chartScale(minValue, maxValue || (minValue === 0 ? 1 : 0));
  const min = ticks[0];
  const max = ticks.at(-1);
  const left = 76;
  const right = width - 18;
  const crowded = rows.length > 6;
  const bottom = height - (crowded ? 65 : 34);
  const cell = (right - left) / rows.length;
  const x = index => left + cell * (index + 0.5);
  const y = value => top + ((max - value) / (max - min)) * (bottom - top);
  const zero = y(0);
  const barWidth = Math.min(46, cell * 0.64);

  return (
    <>
      {ticks.map(value => (
        <g key={value}>
          <line x1={left} y1={y(value)} x2={right} y2={y(value)} stroke={value === 0 ? '#9aa1b0' : '#e6e8ed'} />
          <text x={left - 7} y={y(value) + 4} textAnchor="end" fontSize="11" fill="#565b66">
            {numberLabel(value)}
          </text>
        </g>
      ))}
      <path d={`M${left} ${top}V${bottom}H${right}`} stroke="#9aa1b0" fill="none" />
      {type === 'line' && rows.length > 1 && (
        <polyline
          points={rows.map(({ value }, index) => `${x(index)},${y(value)}`).join(' ')}
          fill="none" stroke="#30343d" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
        />
      )}
      {rows.map(({ label, value, color }, index) => (
        <g key={index}>
          <title>{`${label}: ${value}`}</title>
          {type === 'bar' ? (
            <rect x={x(index) - barWidth / 2} y={Math.min(zero, y(value))} width={barWidth}
              height={Math.abs(zero - y(value))} fill={color} />
          ) : (
            <circle cx={x(index)} cy={y(value)} r="4.2" fill={color} stroke="#fff" strokeWidth="1.3" />
          )}
          <text x={x(index)} y={bottom + 17} textAnchor={crowded ? 'end' : 'middle'} fontSize="11" fill="#565b66"
            transform={crowded ? `rotate(-48 ${x(index)} ${bottom + 17})` : undefined}>
            {fitLabel(label, crowded ? 57 : cell - 7, 11)}
          </text>
        </g>
      ))}
    </>
  );
}

function RadialChart({ chart, top }) {
  const { rows, type } = chart;
  const total = rows.reduce((sum, { value }) => sum + value, 0);
  const cx = 111;
  const cy = (height + top) / 2 - 7;
  const radius = Math.min(91, cy - top - 5);
  const sliceRadius = type === 'donut' ? radius * 0.8 : radius;
  const point = (angle, distance) => `${cx + Math.cos(angle) * distance} ${cy + Math.sin(angle) * distance}`;
  let angle = -Math.PI / 2;
  const lineHeight = Math.min(24, (height - top - 16) / rows.length);
  const legendTop = cy - ((rows.length - 1) * lineHeight) / 2;

  return (
    <>
      {rows.map(({ label, value, color }, index) => {
        const start = angle;
        const sweep = 2 * Math.PI * (value / total);
        angle += sweep;
        const arc = `${sweep > Math.PI ? 1 : 0} 1 ${point(angle, sliceRadius)}`;
        const path = `M${point(start, sliceRadius)}A${sliceRadius} ${sliceRadius} 0 ${arc}`;
        const donut = type === 'donut';
        const strokeWidth = radius * 0.4;
        return (
          <g key={index}>
            <title>{`${label}: ${value}`}</title>
            {value === total ? (
              <circle cx={cx} cy={cy} r={sliceRadius} fill={donut ? 'none' : color}
                stroke={donut ? color : undefined} strokeWidth={donut ? strokeWidth : undefined} />
            ) : (angle > start && (
              <path d={donut ? path : `${path}L${cx} ${cy}Z`} fill={donut ? 'none' : color}
                stroke={donut ? color : undefined} strokeWidth={donut ? strokeWidth : undefined} />
            ))}
            <rect x="225" y={legendTop + index * lineHeight - 4.5} width="9" height="9" rx="2" fill={color} />
            <text x="242" y={legendTop + index * lineHeight + 4} fontSize="12" fill="#16181d">
              {fitLabel(label, 98, 12)}
            </text>
            <text x={width - 18} y={legendTop + index * lineHeight + 4} textAnchor="end" fontSize="11" fill="#565b66">
              {numberLabel(value)}
            </text>
          </g>
        );
      })}
    </>
  );
}

export function ChartArtwork({ element }) {
  const { w, h, chart } = element;
  const { title, type, rows } = chart;
  const top = title.trim() ? 52 : 23;
  const chartLabel = `${type[0].toUpperCase()}${type.slice(1)} chart`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={title ? `${chartLabel}: ${title}` : chartLabel} fontFamily={fontFamily}>
      <desc>{rows.map(({ label, value }) => `${label}: ${value}`).join(', ')}</desc>
      <rect x=".5" y=".5" width={width - 1} height={height - 1} rx="10" fill="#fff" stroke="#e3e5ea" />
      {title.trim() && <text x="18" y="29" fill="#16181d" fontSize="17" fontWeight="700">{fitLabel(title, width - 36, 17)}</text>}
      {type === 'bar' || type === 'line' ? <NumericChart chart={chart} top={top} /> : <RadialChart chart={chart} top={top} />}
    </svg>
  );
}
