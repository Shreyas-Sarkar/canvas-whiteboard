import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ImagePlus, LoaderCircle } from 'lucide-react';
import './image-upload.css';

const maxBytes = 2 * 1024 * 1024;
const pngType = 'image/png';
const supportedTypes = new Set([pngType, 'image/jpeg', 'image/webp']);
const pickerAccept = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';
const fileError = 'Choose a PNG, JPEG, or WebP up to 2 MB.';

async function preparePng(file) {
  if (!file.size || file.size > maxBytes || !supportedTypes.has(file.type)) throw Error(fileError);
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('This image could not be opened.');
  });
  try {
    const { width, height } = bitmap;
    if (width > 8192 || height > 8192 || width * height > 16_000_000) {
      throw Error('Choose an image up to 8192 pixels on each side and 16 megapixels.');
    }
    if (file.type === pngType) return { png: file, width, height };
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    const png = await new Promise(resolve => canvas.toBlob(resolve, pngType));
    if (!png || png.size > maxBytes) throw Error('This image exceeds 2 MB after PNG conversion. Choose a smaller image.');
    return { png, width, height };
  } finally {
    bitmap.close();
  }
}

export function ImageUpload({ request, onUploaded, canPlace }) {
  const input = useRef(null);
  const operation = useRef(null);
  const callbacks = useRef({ canPlace, onUploaded });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    callbacks.current = { canPlace, onUploaded };
  }, [canPlace, onUploaded]);

  useEffect(() => () => operation.current?.abort(), []);

  useEffect(() => {
    if (message !== 'Image added.') return;
    const timer = setTimeout(() => setMessage(''), 2500);
    return () => clearTimeout(timer);
  }, [message]);

  async function upload(event) {
    const file = event.currentTarget.files[0];
    event.currentTarget.value = '';
    if (!file || operation.current) return;

    const controller = new AbortController();
    operation.current = controller;
    const { signal } = controller;
    setError('');
    setMessage('Uploading image…');
    setBusy(true);
    try {
      const { png, width, height } = await preparePng(file);
      if (!callbacks.current.canPlace({ width, height })) throw Error('There is no room for this image. Remove an item or move closer to the board.');
      const digest = await crypto.subtle.digest('SHA-256', await png.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      signal.throwIfAborted();
      const initialized = await request('POST', '/init', { contentType: pngType, size: png.size, sha256 });
      let image = initialized.image;
      if (!image) {
        const response = await fetch(initialized.uploadUrl, {
          method: 'PUT',
          headers: initialized.headers,
          body: png,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal,
        }).catch(() => {
          throw Error('Image storage could not be reached. Try again.');
        });
        if (!response.ok) throw Error('The upload did not complete. Try again.');
        image = await request('POST', '/' + initialized.id + '/complete');
      }
      signal.throwIfAborted();
      const placed = callbacks.current.onUploaded(image);
      setMessage(placed === false ? '' : 'Image added.');
    } catch (failure) {
      if (!signal.aborted) {
        setError(failure.message);
        setMessage('');
      }
    } finally {
      operation.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <div className="board-image-upload">
      <input ref={input} type="file" accept={pickerAccept} aria-label="Choose an image" hidden onChange={upload} />
      <button type="button" disabled={busy} title="Upload image" aria-label="Upload image" onClick={() => input.current.click()}>
        {busy ? <LoaderCircle className="board-image-upload-spinner" /> : <ImagePlus />}
      </button>
      <span className="board-image-upload-message" role="status" hidden={!message}>{message}</span>
      {error && <span className="board-image-upload-message" role="alert">{error}</span>}
    </div>
  );
}

export default ImageUpload;
