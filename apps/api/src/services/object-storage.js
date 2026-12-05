import { createHash } from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const bucket = 'uploads';
export const maxImageBytes = 2 * 1024 * 1024;
export const storageConfigured = Boolean(
  process.env.AWS_ENDPOINT_URL_S3 &&
  process.env.AWS_ACCESS_KEY_ID &&
  process.env.AWS_SECRET_ACCESS_KEY &&
  process.env.AWS_REGION
);

const client = storageConfigured && new S3Client({
  forcePathStyle: true,
  endpoint: process.env.AWS_ENDPOINT_URL_S3,
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    sessionToken: process.env.AWS_SESSION_TOKEN,
  },
  requestChecksumCalculation: 'WHEN_REQUIRED',
});

const pngType = 'image/png';
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const object = (boardId, name) => ({ Bucket: bucket, Key: `boards/${boardId}/${name}.png` });
const legacyImage = (boardId, slot) => object(boardId, slot === 0 ? 'image' : 'image-1');
const savedImage = (boardId, version) => object(boardId, `images/${version}`);
const stagedAsset = (boardId, slot) => object(boardId, `assets/pending/${slot}`);
const committedAsset = (boardId, id) => object(boardId, `assets/${id}`);

export function uploadUrl(boardId, size) {
  return signUpload(object(boardId, 'pending'), size);
}

export function assetUploadUrl(boardId, slot, size) {
  return signUpload(stagedAsset(boardId, slot), size);
}

function signUpload(target, size) {
  return getSignedUrl(client, new PutObjectCommand({
    ...target,
    ContentLength: size,
    ContentType: pngType,
  }), {
    expiresIn: 120,
    signableHeaders: new Set(['content-length', 'content-type']),
  });
}

function isPng(bytes) {
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(pngSignature)) return false;
  if (bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') return false;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height || width * height > 16_000_000) return false;

  let hasData = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    offset += length + 12;
    if (offset > bytes.length) return false;
    if (type === 'IDAT' && length > 0) hasData = true;
    if (type === 'IEND') return hasData && length === 0 && offset === bytes.length;
  }
  return false;
}

async function readPending(target, sha256, expectedSize) {
  let result;
  try {
    result = await client.send(new GetObjectCommand(target), {
      abortSignal: AbortSignal.timeout(12_000),
    });
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
  if (result.ContentLength > maxImageBytes || result.ContentType !== pngType
      || (expectedSize !== undefined && result.ContentLength !== expectedSize)) {
    result.Body.destroy();
    return null;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of result.Body) {
    length += chunk.length;
    if (length > maxImageBytes) return null;
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, length);
  if (expectedSize !== undefined && bytes.length !== expectedSize) return null;
  return createHash('sha256').update(bytes).digest('hex') === sha256 ? bytes : null;
}

export async function pendingImage(boardId, sha256) {
  const bytes = await readPending(object(boardId, 'pending'), sha256);
  return bytes && isPng(bytes) ? bytes : null;
}

export function pendingAsset(boardId, slot, sha256, size) {
  return readPending(stagedAsset(boardId, slot), sha256, size);
}

function saveImage(target, bytes) {
  return client.send(new PutObjectCommand({
    ...target,
    Body: bytes,
    ContentType: pngType,
    CacheControl: 'no-store',
  }), { abortSignal: AbortSignal.timeout(12_000) });
}

export function commitImage(boardId, version, bytes) {
  return saveImage(savedImage(boardId, version), bytes);
}

export function deleteSavedImage(boardId, version) {
  return deleteAssetObject(savedImage(boardId, version));
}

export function commitAsset(boardId, id, bytes) {
  return saveImage(committedAsset(boardId, id), bytes);
}

export function deletePendingAsset(boardId, slot) {
  return deleteAssetObject(stagedAsset(boardId, slot));
}

export function deleteUncommittedAsset(boardId, id) {
  return deleteAssetObject(committedAsset(boardId, id));
}

export async function deleteBoardObjects(boardId) {
  let token;
  do {
    const page = await client.send(new ListObjectsV2Command({
      Bucket: bucket, Prefix: `boards/${boardId}/`, ContinuationToken: token,
    }), { abortSignal: AbortSignal.timeout(12_000) });
    for (const { Key } of page.Contents ?? []) await deleteAssetObject({ Bucket: bucket, Key });
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
}

function deleteAssetObject(target) {
  return client.send(new DeleteObjectCommand(target), {
    abortSignal: AbortSignal.timeout(3_000),
  });
}

export function imageUrl({ id, image_slot, image_version, image_sha256 }, download = false) {
  const disposition = download ? 'attachment; filename="board-image.png"' : `inline; filename="board-image-${image_sha256}.png"`;
  const target = image_version ? savedImage(id, image_version) : legacyImage(id, image_slot);
  return signRead(target, disposition, 600);
}

export function assetUrl(boardId, id) {
  return signRead(committedAsset(boardId, id), 'inline; filename="board-image.png"', 600);
}

function signRead(target, disposition, expiresIn) {
  return getSignedUrl(client, new GetObjectCommand({
    ...target,
    ResponseContentType: pngType,
    ResponseContentDisposition: disposition,
    ResponseCacheControl: 'no-store',
  }), { expiresIn });
}
