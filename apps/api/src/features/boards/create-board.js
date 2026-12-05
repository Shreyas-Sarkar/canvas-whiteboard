function boardLimit(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  const limit = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(limit) || limit < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return limit;
}

export function boardCreationLimits() {
  return {
    perUser: boardLimit('MAX_BOARDS_PER_USER', 20),
    perProject: boardLimit('MAX_BOARDS_PER_PROJECT', 150),
  };
}

export async function createBoard(pool, id, ownerId, { perUser, perProject }) {
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    // Serialize create requests across server processes before counting visible boards.
    await connection.query("SELECT pg_advisory_xact_lock(hashtextextended('canvas-whiteboard.create-board', 0))");
    const { rows: [existing] } = await connection.query('SELECT owner_id FROM boards WHERE id=$1', [id]);
    const { rowCount: deleted } = await connection.query('SELECT 1 FROM deleted_boards WHERE id=$1', [id]);
    let result;
    if (deleted) {
      result = { status: 409, body: { error: 'This board was deleted.' } };
    } else if (existing) {
      result = existing.owner_id === ownerId ? { status: 201, body: { id } } : { status: 409 };
    } else {
      const { rows: [limits] } = await connection.query(
        `SELECT count(*) FILTER (WHERE owner_id=$1) >= $2::bigint AS user_limit_reached,
                count(*) >= $3::bigint AS project_limit_reached
          FROM boards`,
        [ownerId, perUser, perProject],
      );
      if (limits.user_limit_reached) {
        result = { status: 429, body: { error: `This account can own up to ${perUser} boards.` } };
      } else if (limits.project_limit_reached) {
        result = { status: 429, body: { error: `Canvas has reached its limit of ${perProject} boards. You can still open existing boards.` } };
      } else {
        await connection.query("INSERT INTO boards(id, owner_id, title) VALUES($1, $2, 'Untitled board')", [id, ownerId]);
        result = { status: 201, body: { id } };
      }
    }
    await connection.query('COMMIT');
    return result;
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
}
