import { deleteSavedImage, storageConfigured } from '../../services/object-storage.js';
import { removeDeletedBoardFiles } from './delete-board.js';

export async function removeRetiredImage(pool, boardId, version) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const key = [boardId, version];
    const pending = await client.query(`SELECT 1 FROM board_image_versions
      WHERE board_id=$1 AND version=$2 AND cleanup_after <= clock_timestamp() FOR UPDATE SKIP LOCKED`, key);
    if (pending.rowCount) {
      const current = await client.query('SELECT 1 FROM boards WHERE id=$1 AND image_version=$2', key);
      if (!current.rowCount) {
        await deleteSavedImage(boardId, version);
        await client.query('DELETE FROM board_image_versions WHERE board_id=$1 AND version=$2', key);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export function startImageCleanup(pool) {
  if (!storageConfigured) return;
  let running = false;
  async function sweep() {
    if (running) return;
    running = true;
    try {
      const { rows } = await pool.query(`SELECT v.board_id, v.version FROM board_image_versions v
        WHERE v.cleanup_after <= clock_timestamp()
          AND NOT EXISTS (SELECT 1 FROM boards b WHERE b.id=v.board_id AND b.image_version=v.version)
        ORDER BY v.cleanup_after LIMIT 12`);
      for (const { board_id, version } of rows) {
        try {
          await removeRetiredImage(pool, board_id, version);
        } catch (error) {
          console.warn('Could not clean up a board image', error.code ?? error.name);
          await pool.query(`UPDATE board_image_versions SET cleanup_after=clock_timestamp()+interval '5 minutes'
            WHERE board_id=$1 AND version=$2`, [board_id, version]);
        }
      }
      await removeDeletedBoardFiles(pool);
    } catch (error) {
      console.warn('Board image cleanup could not run', error.code ?? error.name);
    } finally {
      running = false;
    }
  }
  void sweep();
  setInterval(sweep, 60_000).unref();
}
