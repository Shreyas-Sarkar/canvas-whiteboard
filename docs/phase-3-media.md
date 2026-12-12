# Phase 3 media, charts, and export

| Slice | Depends on | End-to-end acceptance |
| --- | --- | --- |
| Place private images | Phase 2 saved elements | Upload two images through Canvas to private Neon Object Storage, move one, reload, and reopen both from saved board data. Reject unsigned object reads and cross-board asset references. |
| Drop emojis | Phase 2 saved elements | Pick an emoji, place it on the canvas, and verify it in the dashboard preview after reload. |
| Build and edit charts | Phase 2 saved elements | Create bar, line, pie, and donut charts. Edit a title and numeric values, verify changed SVG marks, and reload the saved data. |
| Export the whole board | Images, emojis, and charts | Download PNG and SVG with content beyond the viewport. Open both files independently and verify the diagram, chart, and embedded media. |

Use the tool rail to insert charts and emoji. Image upload appears when private storage is configured. The header offers PNG and SVG export on saved boards.

Emojis use the normal transform handles, a chart opens its data editor on double-click, and both exports encompass the entire canvas artwork.

## Upload lifecycle

The browser requests a slot, uploads PNG bytes through a signed Canvas URL and calls the completion route. Express signs each link for a specific object and method. Upload links bind the byte count and expire after two minutes. Read links expire after ten minutes. The editor, previews and exports retrieve the bytes through the same Canvas origin. The API checks the size, digest and PNG structure before committing a board-scoped asset. Saving the board verifies every referenced asset and marks placed assets for undo. Unfinished or never-placed uploads can expire and their slots can be reused. A separate versioned image path supports older boards.

## Current limits

- Up to eight image assets per board. The picker accepts PNG, JPEG and WebP up to 2 MB. JPEG and WebP are converted to PNG in the browser. The resulting PNG must also fit the 2 MB limit. Inputs are limited to 8,192 pixels per side and 16 megapixels. Removing an image from the canvas retains its asset for undo.
- Charts support up to 12 rows. Bar and line charts accept negative values. Pie and donut charts require non-negative values with a positive total.
- SVG embeds image bytes and board fonts. PNG uses up to 2× resolution, limited to 4,096 pixels per side and 12 megapixels.
