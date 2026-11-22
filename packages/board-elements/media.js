import { validText } from './text.js';

export const chartTypes = ['bar', 'line', 'pie', 'donut'];
export const maxChartRows = 12;
export const maxChartValue = 1e9;
const emojiParts = /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D\u20E3#*0-9\u{E0020}-\u{E007F}]+$/u;
const emojiBase = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u;
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function validEmoji(value) {
  if (typeof value !== 'string' || value.length > 32 || !emojiParts.test(value) || !emojiBase.test(value)) return false;
  return [...segmenter.segment(value)].length === 1;
}

export function validChart(chart) {
  if (!chart || !chartTypes.includes(chart.type) || !validText(chart.title, 80)) return false;
  const radial = chart.type === 'pie' || chart.type === 'donut';
  const { rows } = chart;
  return Object.keys(chart).length === 3
    && Array.isArray(rows) && rows.length >= 1 && rows.length <= maxChartRows
    && rows.every(row => row && Object.keys(row).length === 3 && validText(row.label, 40) && row.label.trim()
      && Number.isFinite(row.value) && Math.abs(row.value) <= maxChartValue && (!radial || row.value >= 0)
      && typeof row.color === 'string' && /^#[0-9a-f]{6}$/i.test(row.color))
    && (!radial || rows.some(row => row.value > 0));
}
