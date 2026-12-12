# Phase 4 collaboration

| Slice | End-to-end acceptance |
| --- | --- |
| Grant access by sign-in email | The owner grants an email address editor or viewer access. The invited account must verify that address. An unrelated account cannot open the link. The board appears in the invited account's dashboard. |
| Work in the same board | Two isolated browsers show presence and world-space cursors. Each session can see edits from the other without refreshing. |
| Recover interrupted work | Concurrent changes to distinct elements survive. A conflicting edit to the same element preserves the committed version and asks the user to reload or retry. A rejoining client fetches committed state. |
| Enforce role changes | Demotion blocks writes and uploads while retaining viewing access. Revocation removes the board and closes its realtime session. |

The share dialog grants access to a verified sign-in email and provides the board link. The link can be delivered through an existing team channel. Email delivery is outside the demo. The local collaboration demo uses synthetic identities and an isolated database.

## What syncs

The editor sends a board snapshot and expected revision over HTTP. The API locks the board row, verifies edit access and checks the revision before committing. Socket.IO carries presence, cursors and change notifications. On notification or reconnect the client requests current state.

A stale save prompts a three-way comparison of the base, local draft and latest saved content. Title and background are independent. Each element is compared as a whole by ID. Different edits to the same element can conflict even if they touch different fields. The client attempts up to three writes and stops on a conflict. A reload can discard pending local edits.

## Undo with several editors

Each session maintains drawing history. Incoming edits are incorporated into history snapshots. Where changes overlap, the incoming item wins in the rebased snapshot. Undo skips steps that would leave the drawing unchanged.

## Deleting a board

Only the owner can delete a board, from the dashboard. Connected sessions receive an access change. File cleanup becomes eligible after five minutes, allowing signed upload URLs to expire. Failed deletions are rescheduled. Database deletion and object cleanup are separate operations.
