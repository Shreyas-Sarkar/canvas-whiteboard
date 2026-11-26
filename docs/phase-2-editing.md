# Phase 2 drawing and editing

The reference's left tool rail, contextual color and type strip, and background picker guide the editor. The database schema example is the acceptance board. Build and verify each slice through the desktop editor and board HTTP interface.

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
- Edits autosave in the background. The dashboard renders the same saved elements as the editor. History belongs to the current editor session.
