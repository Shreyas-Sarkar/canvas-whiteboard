import { wrapLine } from '../../../../../../packages/board-elements/measure.js';
import { legacyNoteStyle } from '../../../../../../packages/board-elements/legacy.js';

export const textTypes = ['sticky', 'text', 'bullets'];

const context = globalThis.document?.createElement('canvas').getContext('2d');
const layouts = new WeakMap();

export function textLayout(element) {
  const cached = layouts.get(element);
  if (cached) return cached;

  const { type, fill, text = '' } = element;
  const sticky = type === 'sticky';
  const list = type === 'bullets';
  const hand = (element.font ?? (sticky ? legacyNoteStyle.font : 'sans')) === 'hand';
  const fontSize = element.fontSize ?? (sticky ? legacyNoteStyle.fontSize : 20);
  const family = hand ? 'Caveat,cursive' : "'DM Sans',sans-serif";
  const weight = hand ? 500 : 400;
  const inset = Math.min(sticky ? 8 : fill !== 'none' ? 6 : 0, fontSize * 0.35);
  const top = Math.max(inset, fontSize * 0.1);
  const indent = list ? fontSize * 0.85 : 0;
  const lineHeight = fontSize * 1.25;
  const padding = 2 * inset + indent;
  const font = `${weight} ${fontSize}px ${family}`;
  if (context) context.font = font;
  const measure = context ? value => context.measureText(value).width : undefined;

  // Recover accidental tiny drags and older narrow boxes without widening short labels.
  let w = element.w;
  if (measure && text && measure(text) > w - padding) {
    if (w - padding < fontSize * 5) w = Math.max(w, fontSize * 10 + padding);
    for (const word of text.match(/\S+/gu) ?? []) {
      w = Math.max(w, Math.ceil(Math.min(measure(word), fontSize * 14) + padding));
    }
  }
  const lines = text.split(/\r\n|[\r\n]/u).flatMap(raw => {
    const paragraph = list ? raw.replace(/^\s*(?:[-*•]\s+|•)/u, '') : raw;
    return wrapLine(paragraph, Math.max(1, w - padding), fontSize, hand, measure)
      .map((line, i) => ({ line, bullet: list && i === 0 && Boolean(line) }));
  });
  const h = Math.max(element.h, Math.ceil(2 * top + lines.length * lineHeight));
  const layout = { lines, inset, indent, top, lineHeight, fontSize, family, weight, w, h };
  if (!context || document.fonts.check(font)) layouts.set(element, layout);
  return layout;
}

// Rendering, selection, hit testing and exports must agree even for older saved boards.
export function fitText(element) {
  if (!textTypes.includes(element.type)) return element;
  const layout = textLayout(element);
  const { w, h } = layout;
  if (w === element.w && h === element.h) return element;
  const fitted = { ...element, w, h };
  if (layouts.has(element)) layouts.set(fitted, layout);
  return fitted;
}
