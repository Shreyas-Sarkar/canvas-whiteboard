import { validChart, validEmoji } from './media.js';
import { validText } from './text.js';

export { validText } from './text.js';

export const maxElements = 200;
export const boardSaveBytes = 4 * 1024 * 1024;
const canvasContentBytes = boardSaveBytes - 4096;
const encoder = new TextEncoder();

export function fitsCanvasBudget(elements) {
  return encoder.encode(JSON.stringify(elements)).byteLength <= canvasContentBytes;
}

const elementTypes = new Set(['sticky', 'text', 'bullets', 'rect', 'ellipse', 'diamond', 'line', 'arrow', 'pen', 'image', 'emoji', 'chart']);
const strokeTypes = new Set(['line', 'arrow', 'pen']);
const textTypes = new Set(['sticky', 'text', 'bullets']);
const backgrounds = new Set(['dots', 'grid', 'plain']);
const fonts = new Set(['sans', 'hand']);
const elementFields = new Set(['id', 'type', 'x', 'y', 'w', 'h', 'rotation', 'stroke', 'fill', 'strokeWidth', 'sketch', 'text', 'font', 'fontSize', 'points', 'assetId', 'emoji', 'chart']);

const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const isColor = value => typeof value === 'string' && /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(value);



export function uuid(value) {
  return typeof value === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

function validPoints(element) {
  const { type, points } = element;
  if (!strokeTypes.has(type)) return points === undefined;
  return Array.isArray(points)
    && inRange(points.length, 2, type === 'pen' ? 2048 : 2)
    && points.every(point => point && Object.keys(point).length === 2 && inRange(point.x, 0, 1) && inRange(point.y, 0, 1));
}

export function validElement(element) {
  return !!element
    && uuid(element.id)
    && elementTypes.has(element.type)
    && Object.keys(element).every(key => elementFields.has(key))
    && inRange(element.x, -1e7, 1e7)
    && inRange(element.y, -1e7, 1e7)
    && inRange(element.w, 1, 100000)
    && inRange(element.h, 1, 100000)
    && inRange(element.rotation, -360, 360)
    && isColor(element.stroke)
    && (element.fill === 'none' || isColor(element.fill))
    && inRange(element.strokeWidth, 0, 100)
    && typeof element.sketch === 'boolean'
    && (element.text === undefined || (textTypes.has(element.type) && validText(element.text)))
    && (element.font === undefined || (textTypes.has(element.type) && fonts.has(element.font)))
    && (element.fontSize === undefined || (textTypes.has(element.type) && inRange(element.fontSize, 1, 512)))
    && (element.type === 'image' ? uuid(element.assetId) : element.assetId === undefined)
    && (element.type === 'emoji' ? validEmoji(element.emoji) : element.emoji === undefined)
    && (element.type === 'chart' ? validChart(element.chart) : element.chart === undefined)
    && validPoints(element);
}

export function validCanvas(elements, background) {
  return backgrounds.has(background)
    && Array.isArray(elements)
    && elements.length <= maxElements
    && elements.every(validElement)
    && new Set(elements.map(element => element.id.toLowerCase())).size === elements.length;
}
