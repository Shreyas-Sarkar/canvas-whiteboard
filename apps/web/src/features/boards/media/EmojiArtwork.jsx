import React from 'react';

export function EmojiArtwork({ element }) {
  const { w, h, emoji } = element;
  return (
    <svg width={w} height={h} viewBox="0 0 100 100" role="img" aria-label={emoji}>
      <text x="50" y="54" textAnchor="middle" dominantBaseline="central" fontSize="73" fontFamily="sans-serif">{emoji}</text>
    </svg>
  );
}
