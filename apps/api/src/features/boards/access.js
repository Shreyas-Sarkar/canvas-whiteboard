import { jwtVerify } from 'jose';

export function normalizeBoardEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@\p{C}]+@[^\s@\p{C}]+$/u.test(email) ? email : null;
}

export async function verifyBoardIdentity(token, keys, authOrigin) {
  const { payload } = await jwtVerify(token, keys, {
    issuer: authOrigin,
    audience: authOrigin,
    algorithms: ['EdDSA'],
    requiredClaims: ['sub', 'exp'],
  });
  if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('Invalid subject.');
  const email = normalizeBoardEmail(payload.email);
  return {
    id: payload.sub,
    email,
    name: typeof payload.name === 'string' ? payload.name : null,
    verified: Boolean(email) && (payload.email_verified ?? payload.emailVerified) === true,
    expiresAt: payload.exp * 1000,
  };
}

export const boardAccessJoin = 'LEFT JOIN board_members m ON m.board_id=b.id AND m.email=$2';
export const boardAccessFilter = '(b.owner_id=$1 OR m.role IS NOT NULL)';
export const boardRoleColumn = "CASE WHEN b.owner_id=$1 THEN 'owner' ELSE m.role END AS role";

export function boardAccessParams(identity) {
  return [identity.id, identity.verified ? identity.email : null];
}

export async function boardRole(connection, boardId, identity) {
  const { rows: [board] } = await connection.query(
    `SELECT ${boardRoleColumn} FROM boards b ${boardAccessJoin} WHERE b.id=$3`,
    [...boardAccessParams(identity), boardId],
  );
  return board?.role ?? null;
}

export function canEditBoard(role) {
  return role === 'owner' || role === 'editor';
}

export async function lockBoardRole(connection, boardId, identity) {
  const { rows: [board] } = await connection.query(
    `SELECT ${boardRoleColumn} FROM boards b ${boardAccessJoin}
      WHERE b.id=$3 AND ${boardAccessFilter} FOR UPDATE OF b`,
    [...boardAccessParams(identity), boardId],
  );
  if (!board) return null;
  if (board.role === 'owner') return 'owner';
  // A membership change may have committed while this transaction waited for the board lock.
  return boardRole(connection, boardId, identity);
}
