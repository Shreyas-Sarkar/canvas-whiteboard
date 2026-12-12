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

const stale = 'NOT EXISTS (SELECT 1 FROM boards b WHERE b.id=v.board_id AND b.image_version=v.version)';

// Removes files that are due, then says how long until the next one is, or null when nothing is waiting.
export async function cleanUpImages(pool) {
  const { rows } = await pool.query(`SELECT v.board_id, v.version FROM board_image_versions v
    WHERE v.cleanup_after <= clock_timestamp() AND ${stale} ORDER BY v.cleanup_after LIMIT 12`);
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
  const { rows: [next] } = await pool.query(`SELECT (extract(epoch FROM min(due) - clock_timestamp()) * 1000)::float8 AS wait FROM (
    SELECT v.cleanup_after AS due FROM board_image_versions v WHERE ${stale}
    UNION ALL SELECT cleanup_after FROM deleted_boards) waiting`);
  return next.wait === null ? null : Math.max(0, next.wait);
}

let request = () => {};
// Call after anything that leaves a file to remove later. Give a delay when storage has just failed.
export const requestImageCleanup = (delay = 0) => request(delay);

// Only wakes when a file is due. Checking on a fixed timer would stop the database from ever going to sleep,
// and an always-on server would use up its free monthly hours.
export function startImageCleanup(pool) {
  if (!storageConfigured) return;
  let timer;
  let running = false;
  let again = false;
  async function sweep() {
    if (running) { again = true; return; }
    running = true;
    clearTimeout(timer);
    let wait = 5 * 60_000;
    try {
      wait = await cleanUpImages(pool);
    } catch (error) {
      console.warn('Board image cleanup could not run', error.code ?? error.name);
    }
    running = false;
    if (again) { again = false; void sweep(); return; }
    if (wait !== null) timer = setTimeout(sweep, Math.min(wait + 1000, 60 * 60_000)).unref();
  }
  request = delay => { setTimeout(sweep, delay).unref(); };
  void sweep();
}
