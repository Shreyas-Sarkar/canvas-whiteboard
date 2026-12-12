import { json, Router } from 'express';
import { boardSaveBytes, fitsCanvasBudget, maxElements, uuid, validCanvas, validText } from '../../../../../packages/board-elements/validation.js';
import { positiveLimit } from '../../limits.js';
import { apiLimits } from '../../security.js';
import { imageUrl, storageConfigured } from '../../services/object-storage.js';
import { assistantRoutes } from '../assistant/routes.js';
import { assetRoutes, referencedAssetIds, signBoardAssets } from './asset-routes.js';
import {
  boardAccessFilter, boardAccessJoin, boardAccessParams, boardRoleColumn, canEditBoard, lockBoardRole, verifyBoardIdentity,
} from './access.js';
import { applyLegacyNotes, legacyNotesFor, validLegacyNotes } from './canvas.js';
import { boardCreationLimits, createBoard } from './create-board.js';
import { deleteBoard } from './delete-board.js';
import { listBoardPreviews } from './board-library.js';
import { imageRoutes } from './image-routes.js';
import { requestImageCleanup } from './image-versions.js';
import { memberRoutes } from './member-routes.js';

const boardFields = `b.id, b.title, b.notes, b.elements, b.background, b.revision, b.updated_at,
  b.image_sha256, b.image_slot, b.image_version, b.image_updated_at, ${boardRoleColumn}`;
const readBoardSave = json({ limit: boardSaveBytes });
const readRequest = json({ limit: '1mb' });
const sizeMessage = 'Board size limit reached. Remove some artwork before adding more.';

async function withBoardMedia({ image_sha256, image_slot, image_version, ...board }, assets = {}) {
  const preview = storageConfigured && image_sha256 ? await imageUrl({ id: board.id, image_sha256, image_slot, image_version }) : null;
  return { ...board, image_url: preview, assets };
}

export function boardRoutes({ pool, keys, authOrigin, notifyBoard = () => {}, notifyAccess = () => {}, notifyDeleted = () => {} }) {
  const router = Router();
  const limits = boardCreationLimits();
  const { requests, changes } = apiLimits({
    requestsPerMinute: positiveLimit('MAX_REQUESTS_PER_MINUTE', 600),
    changesPerTenMinutes: positiveLimit('MAX_CHANGES_PER_TEN_MINUTES', 60),
  });

  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!keys || !pool) {
      return res.status(503).json({ error: 'Connect Neon Auth and Postgres to open private boards.' });
    }
    try {
      const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
      req.identity = await verifyBoardIdentity(token, keys, authOrigin);
    } catch {
      return res.status(401).json({ error: 'Sign in to access your boards.' });
    }
    next();
  });
  router.use(requests);
  router.use((req, res, next) => {
    const boardSave = req.method === 'PUT' && uuid(req.path.slice(1).replace(/\/$/, ''));
    (boardSave ? readBoardSave : readRequest)(req, res, next);
  });

  router.get('/', async (req, res) => {
    const offset = req.query.offset ?? '0';
    if (typeof offset !== 'string' || !/^\d+$/.test(offset) || !Number.isSafeInteger(Number(offset))) {
      return res.status(400).json({ error: 'Invalid dashboard page.' });
    }
    const page = await listBoardPreviews(pool, req.identity, Number(offset));
    const assets = await signBoardAssets(pool, page.boards);
    const boards = await Promise.all(page.boards.map(board => withBoardMedia(board, assets.get(board.id))));
    res.json({ ...page, boards });
  });

  router.post(['/', '/:id/members', '/:id/image', '/:id/assets/init'], changes);

  router.post('/', async (req, res) => {
    const id = req.body?.id;
    if (!uuid(id)) return res.status(400).json({ error: 'Invalid board ID.' });
    const { status, body } = await createBoard(pool, id, req.identity.id, limits);
    return body ? res.status(status).json(body) : res.sendStatus(status);
  });

  router.use('/:id', (req, res, next) => uuid(req.params.id) ? next() : res.sendStatus(404));
  router.use('/:id/image', imageRoutes(pool, notifyBoard));
  router.use('/:id/assets', assetRoutes(pool));
  router.use('/:id/members', memberRoutes(pool, notifyAccess));
  router.use('/:id/assistant', assistantRoutes(pool));

  router.get('/:id', async (req, res) => {
    const { rows: [board] } = await pool.query(
      `SELECT ${boardFields} FROM boards b ${boardAccessJoin} WHERE ${boardAccessFilter} AND b.id=$3`,
      [...boardAccessParams(req.identity), req.params.id],
    );
    if (!board) return res.sendStatus(404);
    const assets = await signBoardAssets(pool, [board]);
    return res.json(await withBoardMedia(board, assets.get(board.id)));
  });

  router.delete('/:id', async (req, res) => {
    const { status, emails } = await deleteBoard(pool, req.params.id, req.identity);
    if (status === 204) requestImageCleanup();
    if (status === 204) await notifyDeleted(req.params.id, [req.identity.email, ...emails]);
    return res.sendStatus(status);
  });

  router.put('/:id', async (req, res) => {
    let { notes, elements, background } = req.body ?? {};
    const { title, revision } = req.body ?? {};
    const saveCanvas = elements !== undefined;
    const invalidBoard = () => res.status(400).json({ error: `Invalid board. Limit ${maxElements} items per board.` });
    const changedBoard = () => res.status(409).json({ error: 'Board changed. Reload to see the saved version.' });
    if (
      !validText(title, 120)
      || !Number.isInteger(revision) || revision < 0 || revision >= 2147483647
      || (saveCanvas ? !validCanvas(elements, background) : (background !== undefined || !validLegacyNotes(notes)))
    ) {
      return invalidBoard();
    }
    if (saveCanvas && !fitsCanvasBudget(elements)) return res.status(413).json({ error: sizeMessage });

    const connection = await pool.connect();
    let saved;
    try {
      await connection.query('BEGIN');
      const role = await lockBoardRole(connection, req.params.id, req.identity);
      if (!canEditBoard(role)) {
        await connection.query('ROLLBACK');
        return role ? res.sendStatus(403) : changedBoard();
      }

      const { rows: [current] } = await connection.query(
        'SELECT elements, background FROM boards WHERE id=$1 AND revision=$2',
        [req.params.id, revision],
      );
      if (!current) {
        await connection.query('ROLLBACK');
        return changedBoard();
      }
      if (saveCanvas) {
        notes = legacyNotesFor(elements);
      } else {
        ({ elements, background } = current);
        if (elements !== null) {
          elements = applyLegacyNotes(elements, notes);
          if (!validCanvas(elements, background) || !fitsCanvasBudget(elements)) {
            await connection.query('ROLLBACK');
            return invalidBoard();
          }
        }
      }

      const assetIds = [...new Set(referencedAssetIds(elements).map(id => id.toLowerCase()))];
      ({ rows: [saved] } = await connection.query(
        `UPDATE boards SET title=$2, notes=$3, elements=$4, background=$5, revision=revision+1, updated_at=now()
          WHERE id=$1
            AND cardinality($6::uuid[]) = (SELECT count(*) FROM board_assets WHERE board_id=$1 AND id=ANY($6) AND width IS NOT NULL)
          RETURNING id, revision`,
        [req.params.id, title, JSON.stringify(notes), elements === null ? null : JSON.stringify(elements), background, assetIds],
      ));
      if (saved && assetIds.length) {
        await connection.query('UPDATE board_assets SET ever_placed=true WHERE board_id=$1 AND id=ANY($2::uuid[]) AND NOT ever_placed', [saved.id, assetIds]);
      }
      await connection.query('COMMIT');
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
    if (!saved) return res.status(400).json({ error: 'An image is unavailable on this board.' });
    await notifyBoard(saved.id);
    return res.json({ revision: saved.revision });
  });
  router.use((error, req, res, next) => {
    if (error.type === 'entity.too.large') return res.status(413).json({ error: sizeMessage });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON request.' });
    next(error);
  });

  return router;
}
