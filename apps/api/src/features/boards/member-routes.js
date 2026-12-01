import { Router } from 'express';
import { boardRole, normalizeBoardEmail } from './access.js';

export function memberRoutes(pool, notifyAccess) {
  const router = Router({ mergeParams: true });

  router.use(async (req, res, next) => {
    const role = await boardRole(pool, req.params.id, req.identity);
    if (!role) return res.sendStatus(404);
    if (role !== 'owner') return res.sendStatus(403);
    next();
  });

  router.get('/', async (req, res) => {
    const { rows: members } = await pool.query(
      'SELECT email, role FROM board_members WHERE board_id=$1 ORDER BY email',
      [req.params.id],
    );
    if (req.identity.email) members.unshift({ email: req.identity.email, role: 'owner' });
    return res.json({ members });
  });

  async function changeMember(req, res, email, change) {
    const connection = await pool.connect();
    let board;
    let member;
    try {
      await connection.query('BEGIN');
      ({ rows: [board] } = await connection.query(
        'SELECT id FROM boards WHERE id=$1 AND owner_id=$2 FOR UPDATE',
        [req.params.id, req.identity.id],
      ));
      if (board) member = await change(connection, board.id);
      await connection.query('COMMIT');
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
    if (!board) return res.sendStatus(404);
    if (member) await notifyAccess(board.id, email);
    return req.method === 'DELETE' ? res.sendStatus(204) : res.json(member);
  }

  router.post('/', async (req, res) => {
    const email = normalizeBoardEmail(req.body?.email);
    const role = req.body?.role;
    if (!email || (role !== 'editor' && role !== 'viewer')) {
      return res.status(400).json({ error: 'Enter an email address and choose editor or viewer access.' });
    }
    if (email === req.identity.email) {
      return res.status(400).json({ error: 'This address already owns the board.' });
    }
    return changeMember(req, res, email, async (connection, boardId) => {
      const { rows: [member] } = await connection.query(
        `INSERT INTO board_members(board_id, email, role) VALUES($1, $2, $3)
          ON CONFLICT(board_id, email) DO UPDATE SET role=excluded.role RETURNING email, role`,
        [boardId, email, role],
      );
      return member;
    });
  });

  router.delete('/:email', async (req, res) => {
    const email = normalizeBoardEmail(req.params.email);
    if (!email) return res.status(400).json({ error: 'Invalid email address.' });
    return changeMember(req, res, email, async (connection, boardId) => {
      const { rowCount } = await connection.query('DELETE FROM board_members WHERE board_id=$1 AND email=$2', [boardId, email]);
      return rowCount;
    });
  });

  return router;
}
