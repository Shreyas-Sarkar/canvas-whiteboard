import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import caveat from '@fontsource/caveat/files/caveat-latin-500-normal.woff2?inline';
import dmSans from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2?inline';
import dmSansSemibold from '@fontsource/dm-sans/files/dm-sans-latin-600-normal.woff2?inline';
import { BoardImageArtwork, boardImageBounds } from '../BoardImage';
import Elements from '../elements/Elements';
import { boardBounds } from '../elements/geometry';

const pngMaxSide = 4096;
const pngMaxPixels = 12_000_000;
const boardFonts = `
  @font-face {
    font-family: Caveat;
    src: url(${caveat}) format('woff2');
    font-weight: 500;
  }
  @font-face {
    font-family: 'DM Sans';
    src: url(${dmSans}) format('woff2');
    font-weight: 400;
  }
  @font-face {
    font-family: 'DM Sans';
    src: url(${dmSansSemibold}) format('woff2');
    font-weight: 600;
  }
`;

function filename(title, format) {
  const normalized = title.normalize('NFKC')
    .replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]+/gu, '-')
    .trim();
  let stem = Array.from(normalized).slice(0, 60).join('').replace(/^[.\s]+|[.\s]+$/gu, '');
  if (/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/iu.test(stem)) stem = `board-${stem}`;
  return `${stem || 'whiteboard'}.${format}`;
}

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function fetchPng(url) {
  const response = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw Error('Image fetch failed.');
  const blob = await response.blob();
  if (!blob.size || blob.type !== 'image/png') throw Error('Image data is unavailable.');
  return dataUrl(blob);
}

async function embedImage(url, refresh) {
  if (url) {
    try {
      return await fetchPng(url);
    } catch {
      // An open board may still have an expired signed URL.
    }
  }
  try {
    const fresh = await refresh?.();
    if (fresh?.url) return await fetchPng(fresh.url);
  } catch {
    // Hide signed URLs and storage details from the export error.
  }
  throw Error('A board image could not be loaded. Try exporting again.');
}

function artworkBounds(elements, hasLegacyImage) {
  const [x, y, w, h] = boardBounds(elements, hasLegacyImage ? boardImageBounds : undefined);
  const left = Math.floor(x);
  const top = Math.floor(y);
  return [left, top, Math.ceil(x + w) - left, Math.ceil(y + h) - top];
}

function ExportBackground({ background, bounds }) {
  const [x, y, width, height] = bounds;
  const patterned = background !== 'plain';
  const area = { x, y, width, height };

  return (
    <>
      <rect {...area} fill="#ffffff" />
      {patterned && (
        <>
          <defs>
            <pattern id="board-pattern" width="20" height="20" patternUnits="userSpaceOnUse">
              {background === 'grid'
                ? <path d="M0 0h20v1H1v19H0Z" fill="#e6e8ed" />
                : <circle cx="10" cy="10" r=".8" fill="#cfd3dc" />}
            </pattern>
          </defs>
          <rect {...area} fill="url(#board-pattern)" />
        </>
      )}
    </>
  );
}

function svgBlob({ title, background, bounds, elements, assets, imageUrl }, width, height) {
  const svg = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={bounds.join(' ')} width={width} height={height}>
      <title>{title}</title>
      <defs><style>{boardFonts}</style></defs>
      <ExportBackground background={background} bounds={bounds} />
      <BoardImageArtwork imageUrl={imageUrl} />
      <Elements elements={elements} assets={assets} />
    </svg>,
  );
  // Saved text is allowed to contain characters that XML cannot represent.
  const xml = svg.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu, '');
  return new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
}

function pngDimensions(width, height) {
  const scale = Math.min(2, pngMaxSide / width, pngMaxSide / height, Math.sqrt(pngMaxPixels / (width * height)));
  return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))];
}

async function toPng(svg, width, height) {
  const source = URL.createObjectURL(svg);
  const canvas = document.createElement('canvas');
  try {
    const image = new Image(width, height);
    image.src = source;
    await image.decode();
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw Error('The browser could not render the PNG.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('The browser could not create the PNG.')), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(source);
    canvas.width = 0;
    canvas.height = 0;
  }
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function exportBoard(format, { elements, background, title, imageUrl, assets, requestAsset, requestLegacyImage }) {
  const hasLegacyImage = Boolean(imageUrl || requestLegacyImage);
  const ids = new Set(elements.filter(element => element.type === 'image').map(element => element.assetId));
  const [embeddedLegacy, embeddedAssets] = await Promise.all([
    hasLegacyImage ? embedImage(imageUrl, requestLegacyImage) : null,
    Promise.all(Array.from(ids, async id => [id, await embedImage(assets?.[id], () => requestAsset?.(id))])),
  ]);
  await document.fonts.ready;
  const bounds = artworkBounds(elements, hasLegacyImage);
  const input = {
    title,
    background,
    bounds,
    elements,
    imageUrl: embeddedLegacy,
    assets: Object.fromEntries(embeddedAssets),
  };
  const [, , width, height] = bounds;

  if (format === 'png') {
    const [pixelWidth, pixelHeight] = pngDimensions(width, height);
    const blob = await toPng(svgBlob(input, pixelWidth, pixelHeight), pixelWidth, pixelHeight);
    download(blob, filename(title, format));
  } else {
    download(svgBlob(input, width, height), filename(title, format));
  }
}
