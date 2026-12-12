export function estimatedCharacterWidth(character, hand) {
  if (/\s/u.test(character)) return hand ? 0.23 : 0.27;
  if (/[ilI.,!|:'’]/u.test(character)) return hand ? 0.2 : 0.24;
  if (/[mwMW@%&]/u.test(character)) return hand ? 0.66 : 0.87;
  if (/[^\u0000-\u024F]/u.test(character)) return 1;
  if (/[A-Z0-9]/u.test(character)) return hand ? 0.49 : 0.61;
  return hand ? 0.43 : 0.54;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// Browser artwork supplies font metrics. Server-side board planning uses estimates.
export function wrapLine(paragraph, width, fontSize, hand, measure = text =>
  Array.from(text).reduce((sum, char) => sum + estimatedCharacterWidth(char, hand), 0) * fontSize) {
  const lines = [];
  let line = '';
  let spaces = '';
  for (const token of paragraph.match(/\s+|\S+/gu) ?? []) {
    if (/^\s/u.test(token)) {
      spaces = token;
      continue;
    }
    const candidate = line + spaces + token;
    spaces = '';
    if (measure(candidate) <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = token;
    if (measure(token) <= width) continue;

    // Only unbroken tokens wider than an entire row need emergency breaks.
    line = '';
    for (const { segment } of graphemes.segment(token)) {
      if (line && measure(line + segment) > width) {
        lines.push(line);
        line = '';
      }
      line += segment;
    }
  }
  lines.push(line);
  return lines;
}
