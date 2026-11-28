import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { maxElements, uuid } from '../../../../../packages/board-elements/validation.js';
import {
  assetUploadUrl, assetUrl, commitAsset, deletePendingAsset, deleteUncommittedAsset,
  maxImageBytes, pendingAsset, storageConfigured,
} from '../../services/object-storage.js';
import { boardAccessFilter, boardAccessJoin, boardAccessParams, canEditBoard, lockBoardRole } from './access.js';
import { pngDimensions } from './png.js';

const contentType = 'image/png';
const slots = Array.from({ length: 8 }, (_, slot) => slot);
const unavailable = 'Image storage is unavailable.';

export function referencedAssetIds(elements) {
  return [...new Set((elements ?? []).filter(element => element.type === 'image').map(element => element.assetId))];
}

export async function signBoardAssets(pool, boards) {
  const assetIdsByBoard = new Map(boards.map(board => [board.id, referencedAssetIds(board.elements)]));
  const activeBoards = [...assetIdsByBoard].filter(([, ids]) => ids.length > 0);
  const urlsByBoard = new Map();
  if (!storageConfigured || !activeBoards.length) return urlsByBoard;
  const { rows } = await pool.query(
    'SELECT board_id, id FROM board_assets WHERE board_id=ANY($1::uuid[]) AND id=ANY($2::uuid[]) AND width IS NOT NULL',
    [activeBoards.map(([boardId]) => boardId), activeBoards.flatMap(([, ids]) => ids)],
  );
  const committed = new Set(rows.map(asset => `${asset.board_id}/${asset.id}`));
  await Promise.all(activeBoards.map(async ([boardId, ids]) => {
    const entries = await Promise.all(ids
      .filter(id => committed.has(`${boardId}/${id.toLowerCase()}`))
      .map(async id => [id, await assetUrl(boardId, id.toLowerCase())]));
    urlsByBoard.set(boardId, Object.fromEntries(entries));
  }));
  return urlsByBoard;
}

async function withLockedBoard(pool, { params, identity }, action) {
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    const boardId = params.id.toLowerCase();
    const role = await lockBoardRole(connection, boardId, identity);
    const result = canEditBoard(role) ? await action(connection, boardId) : { status: role ? 403 : 404 };
    await connection.query('COMMIT');
    return result;
  } catch {
    await connection.query('ROLLBACK');
    return { status: 502, body: { error: 'The image could not be saved. Try again.' } };
  } finally {
    connection.release();
  }
}

function respond(res, { status, body }) {
  if (body) return res.status(status).json(body);
  return res.sendStatus(status);
}

function assetResponse(boardId, id, { width, height }) {
  return assetUrl(boardId, id).then(url => ({ id, url, width, height }));
}

export function assetRoutes(pool) {
  const router = Router({ mergeParams: true });

  router.post('/init', async (req, res) => {
    const { size, sha256, contentType: suppliedType } = req.body ?? {};
    if (suppliedType !== contentType || !Number.isSafeInteger(size) || size < 45 || size > maxImageBytes
        || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
      return res.status(400).json({ error: 'Choose a valid PNG up to 2 MB.' });
    }
    const result = await withLockedBoard(pool, req, async (connection, boardId) => {
      if (!storageConfigured) return { status: 503, body: { error: unavailable } };
      const { rows: [board] } = await connection.query(
        'SELECT jsonb_array_length(COALESCE(elements, notes)) AS item_count FROM boards WHERE id=$1', [boardId],
      );
      if (board.item_count >= maxElements) return { status: 409, body: { error: 'This board is full. Remove an item before uploading an image.' } };
      const { rows } = await connection.query(
        `SELECT id, slot, width, height, size_bytes, sha256, ever_placed, expires_at <= clock_timestamp() AS expired
          FROM board_assets WHERE board_id=$1`,
        [boardId],
      );
      const retry = rows.find(asset => !asset.expired && !asset.ever_placed && asset.sha256 === sha256 && asset.size_bytes === size);
      if (retry) {
        await connection.query("UPDATE board_assets SET expires_at=clock_timestamp()+interval '15 minutes' WHERE board_id=$1 AND id=$2", [boardId, retry.id]);
        if (retry.width !== null) return { status: 200, body: { image: await assetResponse(boardId, retry.id, retry) } };
        return { status: 200, body: { id: retry.id, uploadUrl: await assetUploadUrl(boardId, retry.slot, size), headers: { 'Content-Type': contentType } } };
      }
      const expired = rows.find(asset => asset.expired && (asset.width === null || !asset.ever_placed));
      const slot = expired?.slot ?? slots.find(slot => !rows.some(asset => asset.slot === slot));
      if (slot === undefined) {
        const pending = rows.some(asset => asset.width === null || !asset.ever_placed);
        const error = pending ? 'This board has unfinished image uploads. Try again in a few minutes.' : 'This board can store up to 8 images.';
        return { status: 409, body: { error } };
      }
      if (expired) {
        // A storage write can succeed before the database confirms a completed asset.
        await deleteUncommittedAsset(boardId, expired.id);
        await connection.query('DELETE FROM board_assets WHERE board_id=$1 AND id=$2', [boardId, expired.id]);
      }
      const id = randomUUID();
      await connection.query(
        "INSERT INTO board_assets(board_id, id, slot, size_bytes, sha256, expires_at) VALUES($1,$2,$3,$4,$5,clock_timestamp()+interval '5 minutes')",
        [boardId, id, slot, size, sha256],
      );
      return {
        status: 201,
        body: { id, uploadUrl: await assetUploadUrl(boardId, slot, size), headers: { 'Content-Type': contentType } },
      };
    });
    return respond(res, result);
  });

  router.post('/:assetId/complete', async (req, res) => {
    const { assetId } = req.params;
    if (!uuid(assetId)) return res.sendStatus(404);
    const result = await withLockedBoard(pool, req, async (connection, boardId) => {
      if (!storageConfigured) return { status: 503, body: { error: unavailable } };
      const { rows: [asset] } = await connection.query(
        'SELECT id, slot, sha256, size_bytes, width, height, expires_at <= clock_timestamp() AS expired FROM board_assets WHERE board_id=$1 AND id=$2',
        [boardId, assetId],
      );
      if (!asset) return { status: 404 };
      if (asset.width !== null) return { status: 200, body: await assetResponse(boardId, asset.id, asset) };
      if (asset.expired) return { status: 409, body: { error: 'The upload expired. Choose the image again.' } };

      const bytes = await pendingAsset(boardId, asset.slot, asset.sha256, asset.size_bytes);
      const dimensions = bytes && await pngDimensions(bytes);
      if (!dimensions) {
        return { status: 400, body: { error: 'The upload could not be verified. Choose a valid PNG up to 2 MB and 16 megapixels.' } };
      }
      await commitAsset(boardId, asset.id, bytes);
      await connection.query(
        `UPDATE board_assets SET width=$3, height=$4, expires_at=clock_timestamp()+interval '15 minutes'
          WHERE board_id=$1 AND id=$2`,
        [boardId, asset.id, dimensions.width, dimensions.height],
      );
      return { status: 200, body: await assetResponse(boardId, asset.id, dimensions), cleanup: [boardId, asset.slot] };
    });
    if (result.cleanup) await deletePendingAsset(...result.cleanup).catch(() => {});
    return respond(res, result);
  });

  router.get('/:assetId', async (req, res) => {
    const { id, assetId } = req.params;
    if (!uuid(assetId)) return res.sendStatus(404);
    const { rows: [asset] } = await pool.query(
      `SELECT a.id, a.board_id, a.width, a.height FROM board_assets a
        JOIN boards b ON b.id=a.board_id ${boardAccessJoin}
        WHERE ${boardAccessFilter} AND a.board_id=$3 AND a.id=$4 AND a.width IS NOT NULL`,
      [...boardAccessParams(req.identity), id, assetId],
    );
    if (!asset) return res.sendStatus(404);
    if (!storageConfigured) return res.status(503).json({ error: unavailable });
    return res.json(await assetResponse(asset.board_id, asset.id, asset));
  });

  return router;
}
