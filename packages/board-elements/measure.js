// Text widths are estimated so the editor, exports, and server-side layout all wrap the same way.
export function estimatedCharacterWidth(character, hand) {
  if (/\s/u.test(character)) return hand ? 0.23 : 0.27;
  if (/[ilI.,!|:'’]/u.test(character)) return hand ? 0.2 : 0.24;
  if (/[mwMW@%&]/u.test(character)) return hand ? 0.66 : 0.87;
  if (/[^\u0000-\u024F]/u.test(character)) return 1;
  if (/[A-Z0-9]/u.test(character)) return hand ? 0.49 : 0.61;
  return hand ? 0.43 : 0.54;
}

export function wrapLine(paragraph, width, fontSize, hand) {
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
