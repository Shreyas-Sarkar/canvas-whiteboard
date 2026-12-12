import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import {
  commitImage,
  imageUrl,
  maxImageBytes,
  pendingImage,
  storageConfigured,
  uploadUrl,
} from '../../services/object-storage.js';
import {
  boardAccessFilter, boardAccessJoin, boardAccessParams, boardRoleColumn, canEditBoard, lockBoardRole,
} from './access.js';
import { removeRetiredImage, requestImageCleanup } from './image-versions.js';

export function imageRoutes(pool, notifyBoard) {
  const router = Router({ mergeParams: true });

  router.use(async (req, res, next) => {
    const { rows: [board] } = await pool.query(
      `SELECT b.id, b.image_sha256, b.image_slot, b.image_version, ${boardRoleColumn}
        FROM boards b ${boardAccessJoin} WHERE ${boardAccessFilter} AND b.id=$3`,
      [...boardAccessParams(req.identity), req.params.id],
    );
    if (!board) return res.sendStatus(404);
    if (req.method === 'POST' && !canEditBoard(board.role)) return res.sendStatus(403);
    if (!storageConfigured) return res.status(503).json({ error: 'Image storage is unavailable.' });
    req.imageBoard = board;
    next();
  });

  router.post('/', async (req, res) => {
    const size = req.body?.size;
    if (!Number.isSafeInteger(size) || size < 1 || size > maxImageBytes) {
      return res.status(400).json({ error: 'Choose a PNG up to 2 MB.' });
    }
    res.json({ url: await uploadUrl(req.imageBoard.id, size) });
  });

  router.get('/', async (req, res) => {
    if (!req.imageBoard.image_sha256) return res.status(404).json({ error: 'This board has no saved image.' });
    res.json({ url: await imageUrl(req.imageBoard, req.query.download === '1') });
  });

  router.post('/complete', async (req, res) => {
    const { id } = req.imageBoard;
    const sha256 = req.body?.sha256;
    if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
      return res.status(400).json({ error: 'Invalid image upload.' });
    }

    const connection = await pool.connect();
    let result;
    let changed;
    let previousVersion;
    let attemptedWrite = false;
    const candidate = randomUUID();
    try {
      // Commit cleanup intent before any object can be written.
      await connection.query('INSERT INTO board_image_versions (board_id, version) VALUES ($1, $2)', [id, candidate]);
      await connection.query('BEGIN');
      const journal = await connection.query('SELECT 1 FROM board_image_versions WHERE board_id=$1 AND version=$2 FOR UPDATE', [id, candidate]);
      if (!journal.rowCount) throw Error('Image reservation expired.');
      const role = await lockBoardRole(connection, id, req.identity);
      if (!canEditBoard(role)) {
        await connection.query('ROLLBACK');
        return res.sendStatus(role ? 403 : 404);
      }
      const { rows: [board] } = await connection.query(
        'SELECT id, image_sha256, image_updated_at, image_slot, image_version FROM boards WHERE id=$1',
        [id],
      );

      let imageUpdatedAt = board.image_updated_at;
      let version = board.image_version;
      changed = board.image_sha256 !== sha256;
      if (changed) {
        const bytes = await pendingImage(id, sha256);
        if (!bytes) {
          await connection.query('ROLLBACK');
          return res.status(400).json({ error: 'The upload could not be verified. Choose a valid PNG up to 2 MB and 16 megapixels.' });
        }
        // Previously signed URLs must never address a later replacement.
        previousVersion = version;
        version = candidate;
        attemptedWrite = true;
        await commitImage(id, version, bytes);
        const { rows: [saved] } = await connection.query(
          'UPDATE boards SET image_sha256=$2, image_version=$3, image_updated_at=clock_timestamp(), updated_at=clock_timestamp() WHERE id=$1 RETURNING image_updated_at',
          [id, sha256, version],
        );
        imageUpdatedAt = saved.image_updated_at;
        if (previousVersion) {
          await connection.query('UPDATE board_image_versions SET cleanup_after=clock_timestamp() WHERE board_id=$1 AND version=$2', [id, previousVersion]);
        }
      }

      const url = await imageUrl({ ...board, image_version: version, image_sha256: sha256 });
      await connection.query('COMMIT');
      result = { image_url: url, image_updated_at: imageUpdatedAt };
    } catch {
      await connection.query('ROLLBACK').catch(() => {});
      return res.status(502).json({ error: 'The image could not be saved. Try uploading it again.' });
    } finally {
      if (!attemptedWrite) {
        await connection.query('DELETE FROM board_image_versions WHERE board_id=$1 AND version=$2', [id, candidate]).catch(() => {});
      }
      connection.release();
      // A failed write leaves a file behind to remove later.
      if (attemptedWrite && !result) requestImageCleanup(60_000);
    }
    if (changed) await notifyBoard(id);
    if (previousVersion) await removeRetiredImage(pool, id, previousVersion).catch(error => {
      console.warn('Could not remove a superseded board image', error.name);
      requestImageCleanup(60_000);
    });
    return res.json(result);
  });

  return router;
}
