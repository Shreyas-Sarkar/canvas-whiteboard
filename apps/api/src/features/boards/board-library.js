import { boardAccessFilter, boardAccessJoin, boardAccessParams, boardRoleColumn } from './access.js';

const pageSize = 12;

export async function listBoardPreviews(pool, identity, offset) {
  const { rows } = await pool.query(`
    WITH page AS (
      SELECT b.id, b.title, b.updated_at, b.background, b.notes, b.elements,
        b.image_sha256, b.image_slot, b.image_version, ${boardRoleColumn},
        count(*) OVER()::integer AS library_total
      FROM boards b ${boardAccessJoin}
      WHERE ${boardAccessFilter}
      ORDER BY b.updated_at DESC, b.id DESC OFFSET $3 LIMIT $4
    )
    SELECT p.id, p.title, p.role, p.updated_at, p.background, p.library_total,
      p.image_sha256, p.image_slot, p.image_version,
      jsonb_array_length(COALESCE(p.elements, p.notes)) + (p.image_sha256 IS NOT NULL)::integer AS item_count,
      CASE WHEN p.elements IS NULL THEN preview.items ELSE '[]'::jsonb END AS notes,
      CASE WHEN p.elements IS NOT NULL THEN preview.items END AS elements
    FROM page p
    CROSS JOIN LATERAL (
      SELECT COALESCE(jsonb_agg(
        CASE WHEN item->>'type' = 'pen' THEN jsonb_set(item, '{points}', (
          SELECT jsonb_agg(point ORDER BY position)
          FROM jsonb_array_elements(item->'points') WITH ORDINALITY AS points(point, position)
          WHERE mod(position - 1, greatest(1, ceil(jsonb_array_length(item->'points') / 31.0)::integer)) = 0
            OR position = jsonb_array_length(item->'points')
        ))
        WHEN item ? 'text' THEN jsonb_set(item, '{text}', to_jsonb(left(item->>'text', 160)))
        ELSE item END ORDER BY ordinal
      ), '[]'::jsonb) AS items
      FROM (
        SELECT item, ordinal
        FROM jsonb_array_elements(COALESCE(p.elements, p.notes)) WITH ORDINALITY AS entry(item, ordinal)
        ORDER BY ordinal LIMIT 60
      ) visible
    ) preview
    ORDER BY p.updated_at DESC, p.id DESC`, [...boardAccessParams(identity), offset, pageSize]);
  const total = rows[0]?.library_total ?? 0;
  return {
    boards: rows.map(({ library_total, ...board }) => board), total, offset,
    nextOffset: offset + rows.length < total ? offset + rows.length : null,
    previousOffset: offset > 0 ? Math.max(0, offset - pageSize) : null,
  };
}
