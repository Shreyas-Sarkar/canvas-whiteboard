import { deleteBoardObjects } from '../../services/object-storage.js';
import { boardRole } from './access.js';

export async function deleteBoard(pool, id, identity) {
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    const { rowCount } = await connection.query('SELECT 1 FROM boards WHERE id=$1 AND owner_id=$2 FOR UPDATE', [id, identity.id]);
    if (!rowCount) {
      const role = await boardRole(connection, id, identity);
      await connection.query('ROLLBACK');
      return { status: role ? 403 : 404 };
    }
    const { rows: members } = await connection.query('SELECT email FROM board_members WHERE board_id=$1', [id]);
    await connection.query('INSERT INTO deleted_boards (id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
    await connection.query('DELETE FROM boards WHERE id=$1', [id]);
    await connection.query('COMMIT');
    return { status: 204, emails: members.map(member => member.email) };
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export async function removeDeletedBoardFiles(pool) {
  const { rows } = await pool.query('SELECT id FROM deleted_boards WHERE cleanup_after <= clock_timestamp() ORDER BY cleanup_after LIMIT 12');
  for (const { id } of rows) {
    try {
      await deleteBoardObjects(id);
      await pool.query('DELETE FROM deleted_boards WHERE id=$1', [id]);
    } catch (error) {
      console.warn('Could not remove files for a deleted board', error.code ?? error.name);
      await pool.query("UPDATE deleted_boards SET cleanup_after=clock_timestamp()+interval '5 minutes' WHERE id=$1", [id]);
    }
  }
}
