import { crc32, createInflate } from 'node:zlib';

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const colorFormats = {
  0: [1, [1, 2, 4, 8, 16]],
  2: [3, [8, 16]],
  3: [1, [1, 2, 4, 8]],
  4: [2, [8, 16]],
  6: [4, [8, 16]],
};
const adam7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

function* scanlineOffsets(passes) {
  let offset = 0;
  for (const { rows, stride } of passes) {
    for (let row = 0; row < rows; row++, offset += stride) yield offset;
  }
}

export async function pngDimensions(bytes) {
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(signature)) return null;
  if (bytes.readUInt32BE(8) !== 13 || bytes.toString('latin1', 12, 16) !== 'IHDR') return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const [depth, color, compression, filter, interlace] = bytes.subarray(24, 29);
  const format = colorFormats[color];
  if (!width || !height || width > 8192 || height > 8192 || width * height > 16_000_000
      || !format?.[1].includes(depth) || compression || filter || interlace > 1) return null;

  const dataChunks = [];
  let palette = false;
  let dataEnded = false;
  let ended = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    const end = offset + size + 8;
    if (!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type) || end + 4 > bytes.length
        || crc32(bytes.subarray(offset + 4, end)) !== bytes.readUInt32BE(end)) return null;
    if (type === 'IHDR' && offset !== 8) return null;
    if (type !== 'IDAT' && dataChunks.length) dataEnded = true;
    if (type === 'PLTE') {
      if (palette || dataEnded || !size || size % 3 || size > 768 || color === 0 || color === 4
          || (color === 3 && size / 3 > 2 ** depth)) return null;
      palette = true;
    }
    if (type === 'IDAT') {
      if (dataEnded) return null;
      dataChunks.push(bytes.subarray(offset + 8, end));
    }
    if (type === 'IEND') {
      ended = size === 0 && end + 4 === bytes.length;
      break;
    }
    if (/^[A-Z]/.test(type) && !['IHDR', 'PLTE', 'IDAT'].includes(type)) return null;
    offset = end + 4;
  }
  if (!ended || !dataChunks.length || (color === 3 && !palette)) return null;

  // PNG data contains a filter byte followed by packed samples on each row of each pass.
  const bitsPerPixel = depth * format[0];
  const passes = (interlace ? adam7 : [[0, 0, 1, 1]]).map(([x, y, dx, dy]) => {
    const columns = Math.ceil((width - x) / dx);
    const rows = Math.ceil((height - y) / dy);
    return { rows: columns > 0 && rows > 0 ? rows : 0, stride: 1 + Math.ceil(columns * bitsPerPixel / 8) };
  });
  const length = passes.reduce((total, { rows, stride }) => total + rows * stride, 0);
  const compressed = Buffer.concat(dataChunks);
  const inflate = createInflate();
  inflate.end(compressed);
  const offsets = scanlineOffsets(passes);
  let nextRow = offsets.next();
  let read = 0;
  try {
    for await (const chunk of inflate) {
      const end = read + chunk.length;
      if (end > length) return null;
      while (!nextRow.done && nextRow.value < end) {
        if (chunk[nextRow.value - read] > 4) return null;
        nextRow = offsets.next();
      }
      read = end;
    }
  } catch {
    return null;
  }
  return read === length && inflate.bytesWritten === compressed.length ? { width, height } : null;
}
