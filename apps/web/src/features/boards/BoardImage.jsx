import React, { useRef, useState } from 'react';
import { Download, ImagePlus } from 'lucide-react';
import './board-image.css';

export const boardImageBounds = [32, 32, 320, 240];

export function BoardImageArtwork({ imageUrl }) {
  if (!imageUrl) return null;
  const [x, y, width, height] = boardImageBounds;
  return <image
    href={imageUrl}
    x={x}
    y={y}
    width={width}
    height={height}
    aria-label="Uploaded board image"
    referrerPolicy="no-referrer"
  />;
}

const maxBytes = 2 * 1024 * 1024;
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

async function readPng(file) {
  if (file.size < 45 || file.size > maxBytes) throw Error('Choose a PNG up to 2 MB.');
  const bytes = await file.arrayBuffer();
  const header = new DataView(bytes);
  if (!pngSignature.every((value, index) => header.getUint8(index) === value)) {
    throw Error('Choose a valid PNG image.');
  }
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  if (!width || !height || width * height > 16_000_000) {
    throw Error('Choose a PNG up to 16 megapixels.');
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('Choose a valid PNG image.');
  });
  bitmap.close();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return sha256;
}

export function BoardImageToolbar({ storageAvailable, imageUrl, request, onUploaded, readOnly }) {
  const input = useRef(null);
  const operation = useRef(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  if (!storageAvailable) return null;

  async function perform(action) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
      setStatus('');
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function upload(event) {
    const file = event.currentTarget.files[0];
    event.currentTarget.value = '';
    if (!file) return;
    perform(async () => {
      setStatus('Uploading PNG…');
      const sha256 = await readPng(file);
      const { url } = await request('POST', '', { size: file.size });
      const response = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png' },
        body: file,
        credentials: 'omit',
      }).catch(() => {
        throw Error('Image storage could not be reached. Try again.');
      });
      if (!response.ok) throw Error('The upload did not complete. Try again.');
      const image = await request('POST', '/complete', { sha256 });
      onUploaded(image);
      setStatus('PNG uploaded.');
    });
  }

  function download() {
    perform(async () => {
      const { url } = await request('GET', '?download=1');
      const link = document.createElement('a');
      link.href = url;
      link.referrerPolicy = 'no-referrer';
      link.download = 'board-image.png';
      link.click();
    });
  }

  const uploadLabel = imageUrl ? 'Replace board PNG' : 'Upload a PNG';
  return <>
    {!readOnly && <>
      <input ref={input} type="file" hidden accept="image/png,.png" aria-label={uploadLabel} onChange={upload} />
      <button type="button" disabled={busy} title={uploadLabel} aria-label={uploadLabel} onClick={() => input.current.click()}><ImagePlus /></button>
    </>}
    {imageUrl && <button type="button" disabled={busy} title="Download board PNG" aria-label="Download board PNG" onClick={download}><Download /></button>}
    {error && <span className="board-image-message" role="alert">{error}</span>}
    {!error && <span className="board-image-message" role="status" hidden={!status}>{status}</span>}
  </>;
}
