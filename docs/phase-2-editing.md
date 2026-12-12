# Phase 2 drawing and editing

The desktop editor pairs a left tool rail with contextual controls and a background picker. The Database template provides a diagram for testing selection, text and styling.

| Slice | Depends on | Acceptance |
| --- | --- | --- |
| Draw and save a diagram | Phase 1 saved boards | Add labeled tables with text, ink, stickies, bullets, geometry, lines and arrows. Reload a saved board and open a board created before this phase. |
| Edit geometry | Draw and save | Pick an element by clicking it or drag a marquee around a group. Move, resize and rotate at more than one zoom level. Erase an element with a gesture. |
| Reuse and reverse edits | Edit geometry | Copy/paste, duplicate, delete, undo and redo. One pointer gesture or text session creates one history entry. |
| Style and reopen | Draw and save, edit geometry | Apply stroke, fill, weight, handwriting, and sketch styling. Switch dot, grid, and plain backgrounds. Check the same saved diagram in the dashboard preview and in the phone viewer. |

## Editing a board

- Drag to size a shape or text box. Click with a text tool to use the default size. Double-click existing text with Select to revise it.
- Drag empty space with Select to draw a marquee. Shift-click adds or removes an element. Drag the square handle to resize proportionally or the round handle to rotate.
- Use the standard platform shortcuts to copy, paste, undo, and redo. Use Control/Command+D to duplicate, Delete to remove a selection, and Escape to clear it.
- Edits autosave in the background. The dashboard shares the artwork renderer and receives a bounded preview. History belongs to the current editor session.

## Rendering and persistence

- Solid uses geometric outlines. Sketch varies edges, arrowheads and oval arcs using a seed derived from the element ID. The same element keeps its stroke pattern after reload. A duplicate gets a fresh ID.
- Sticky notes, text and bullets use measured font widths in the browser. Newlines start paragraphs. Whole words wrap before unusually long tokens split at grapheme boundaries. Continuations align under the first word of a list item.
- Narrow boxes can widen and short boxes grow to fit. Rendering, selection and hit testing use the fitted dimensions. The board does not reposition adjacent items automatically.
- Autosave normally waits 650 ms after the latest edit. Closing a form can trigger an earlier save. A pending edit can still save after the viewport switches to view-only mode.
- At 650 CSS pixels or below the board supports navigation without editing. Wider screens still respect the account’s role.

The [editing suite](../tests/e2e/editing.test.js) compares actual stroke positions, checks reload behavior and measures text bounds across the sticky palette, regular text, handwriting and lists.
