# Phase 4 collaboration

| Slice | End-to-end acceptance |
| --- | --- |
| Grant access by sign-in email | The owner invites a verified address as editor or viewer. An unrelated account cannot open the link. The board appears in the invited account's dashboard. |
| Work in the same board | Two isolated browsers show presence and world-space cursors. Each session can see edits from the other without refreshing. |
| Recover interrupted work | Concurrent changes to distinct elements survive. A conflicting edit to the same element preserves the committed version and asks the user to reload or retry. A rejoining client fetches committed state. |
| Enforce role changes | Demotion blocks writes and uploads while retaining viewing access. Revocation removes the board and closes its realtime session. |

The share dialog grants access to a verified sign-in email and provides the board link. The link can be delivered through an existing team channel. Email delivery is outside the demo. The live showcase uses synthetic identities and an isolated local database.

## Undo with several editors

Undo and redo only affect your own edits. When a teammate's change arrives, each history step is carried over it. If you both changed the same item, their version stays and that step is skipped.

## Deleting a board

Only the owner can delete a board, from the dashboard. It closes immediately for anyone who has it open. Stored images are removed about five minutes later, once any signed upload links have expired.
