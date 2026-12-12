# Live browser verification

December 2, 2026. Visible Chrome against `http://localhost:4173` with the configured Neon Auth, Postgres, and private Object Storage services. One synthetic account performed the owner checks across dedicated test boards. Phone viewing was checked in Chrome at a 390 × 844 viewport.

## Verified on Neon

| Area | Result | Observed behavior |
| --- | --- | --- |
| Home and onboarding | PASS | The footer and zoomable preview worked. The sample opened before sign-in and offered pan, zoom, and fit. Signup opened a blank private board with the sticky tool selected. The first saved note survived reload. |
| Drawing and styling | PASS | Text, Caveat handwriting, bullets, stickies, rectangle, ellipse, diamond, line, arrow, and pen. Stroke, fill, width, sketch style, and dots, grid, and plain backgrounds persisted. A legacy note opened and remained editable. |
| Editing and persistence | PASS | Marquee and group move, resize, and rotate at multiple zoom levels. Copy and paste, duplicate, delete, erase, text edits, undo and redo, and dashboard SVG previews worked. A saved 32-stroke freehand board reopened after an oversized duplicate was blocked. |
| Images and emojis | PASS | PNG, JPEG, and WebP uploaded and reopened from private Neon storage. Images could be positioned independently. Unsigned reads and cross-board asset references were denied. Emoji placement, move, resize, and rotation persisted. |
| Charts | PASS | Bar, line, pie, and donut charts saved and reopened. The editor handled a negative line value, rejected a negative pie value, and persisted title, custom color, value, and row changes. |
| Export and phone viewing | PASS | PNG and SVG opened offline and included artwork outside the viewport. The SVG embedded both test images and the PNG showed both at 4096 × 904. The phone layout showed the saved canvas with fit and export controls. |
| Sign-out and sign-in | PASS | A signed-out browser following the private board link was redirected to sign-in. The same email and password returned the owner to that board with all three images, four charts, and the emoji intact. |
| Owner sharing | PASS | The owner row appeared without member controls. Granting editor access to a reserved test address, changing it to viewer, copying the link, and revoking access worked. The change and removal survived reload. |
| Same-account sync | PASS | A second Chrome tab signed into the same account received a saved edit over Socket.IO without a reload. |

The run caught and fixed two issues. The access list now includes the board owner. Signing in through a direct board link now checks whether the account can already open the board before prompting an unverified user to verify their email. The owner path passed against Neon, and the invite tests passed with simulated Neon Auth responses.

The build, eight integration checks, seven sign-in and invite browser checks, and the local two-account collaboration suite passed. The synthetic account and its test board data remain on the configured Neon branch.

## Sharing follow-up

December 2, 2026. Two open browser tabs used Maya and Alex from the isolated local demo. Revoking Alex while a chart editor was open closed the board immediately. The direct link was denied and the board disappeared from Alex’s dashboard. Maya saved and reloaded a solo edit. Re-inviting Alex as Editor restored the board, showed him the solo edit, and let him send a new note to Maya live. Both edits survived when they changed distinct notes. A same-note conflict kept the saved and local versions separate. The reviewed build’s discard action reloaded the saved version, and an already-open dashboard removed and restored the card without a reload.

The independent Astra review identified an in-flight overwrite risk, reusable legacy image URLs, missing email verification for a signed-in invitee, and stale dashboards. The expanded Chrome suite passed against the fixes. It forced a save response to arrive late, changed access while the dashboard was open, and checked that a retained image URL could never serve a later replacement. Nine browser invite tests passed with simulated Neon Auth, including the signed-in verification path and the generic response for a verified account without access. The solo Chrome editing suite and eight integration tests also passed.

## Image versions on Neon

Migration `006_board_image_versions.sql` was applied on the configured Neon production branch. A post-commit query confirmed that `public.boards.image_version` is a nullable UUID. All 12 existing board records remained in place, including two legacy image records. The reviewed local app restarted successfully against the migrated database.

A separate QA board on Neon saved three distinct PNG versions through the private object store. The signed reads matched the uploaded bytes. After two replacements the first signed URL returned HTTP 404, and Chrome reopened the board with its latest image.

## Verified invite and sharing on Neon

Two separate sessions opened the same Neon-backed QA board on December 2, 2026. The existing test owner used the in-app browser. The invitee reported receiving and entering the real Neon email code, then opened the shared board as Editor in Chrome. Both sessions showed the other account in presence.

| Check | Result | Observed behavior |
| --- | --- | --- |
| Editing in both directions | PASS | `Owner ping` reached Chrome and `Editor pong` reached the owner, both without a reload. |
| Editor to Viewer | PASS | Demotion closed the open chart dialog. Note editing, image upload, and image replacement controls disappeared. The private image and export controls stayed available. `Viewer ping` arrived live, and a click on the canvas did not open a note editor or create a note. |
| Revocation | PASS | The open canvas closed and the board card disappeared from a separately open dashboard, both without a reload. Revisiting the original link showed that the board was unavailable. |
| Re-invitation as Editor | PASS | The card returned to the open dashboard without a reload. Reopening the board restored the editing tools and showed the saved notes. `Editor back` saved and appeared in the owner session. |

At this milestone, AI workflows and public deployment were deferred. Later checks appear below.

## Astra hardening regression

December 2, 2026. The updated local build ran against Neon Auth, the configured `production` Postgres branch, and the private Neon Object Storage bucket. Migration `007_media_lifecycle.sql` was applied in a transaction. The post-commit check confirmed the `ever_placed` column and its default, preservation of all four existing asset rows, and a cleanup tracking row for the active immutable image version.

| Check | Environment | Observed result |
| --- | --- | --- |
| Autosave, reconnect, and database disconnect | Disposable Postgres and Chrome | PASS. A pending edit saved after the viewport switched to phone width. A failed refresh retried and caught up without another remote edit. An idle Postgres connection was terminated, and the Express process survived and served the next authenticated request. |
| Dashboard and existing boards | Integration and Chrome | PASS. Dashboard requests return bounded previews with stable pagination and real element counts. Access changes update open dashboards. Older boards with out-of-range coordinates and duplicate legacy IDs open and can be saved. |
| Images and exports | Neon Object Storage with disposable Postgres | PASS. PNG, JPEG, and WebP uploads, same-board image paste after deletion, expired slot recovery, canvas capacity checks, PNG export, and self-contained SVG export. The integration suite also verified that a failed deletion stays queued and succeeds on retry without disturbing the active image version. |
| Canvas editing and accessibility | Integration and Chrome | PASS. Thin groups resize, font sizes stay within the supported range, keyboard pan and sticky placement work, phone framing shows readable content, and fitted content clears the tool rail. |
| Solo editing | Live Neon and in-app browser | PASS. A private board named `Solo regression QA` opened with the sticky tool. Its title and `Solo persisted` note survived reload. |
| Live sharing | Live Neon, in-app browser owner and verified Chrome collaborator | PASS. Both sessions displayed the other account in presence and received each other’s edits without a reload. Viewer demotion closed the open chart editor and removed editing controls while still receiving edits. Revocation removed the open board and dashboard card, and the direct link was denied after reload. Re-inviting as Editor restored the dashboard card and let the collaborator save a new edit that appeared live for the owner. |

`npm run build`, `npm test` (11 integration tests), `npm run test:invite` (nine Chrome tests), `npm run test:editing`, `npm run test:collaboration`, `npm run test:media`, and `npm run test:live` all passed. The live smoke test covered signup, private board creation, reload persistence, byte-for-byte signed image retrieval, the dashboard preview, sign-out, and email/password sign-in. `npm audit --omit=dev` reported zero vulnerabilities. The production database connection was not deliberately interrupted. The new private test board and shared QA notes remain on Neon, and the collaborator is back in the Editor role.

## Launch fixes

December 12, 2026. Visible Chrome windows driven by agent-browser, against Neon Auth, Postgres, and Object Storage on the `development` branch. Two synthetic accounts were used.

| Area | Result | Observed behavior |
| --- | --- | --- |
| Password reset | PASS | Neon accepted the request and rejected a wrong code. After the reset the old password failed and the new one worked. The code was set in the development database, so inbox delivery was not checked. |
| Board deletion | PASS | The dialog asks first and focuses Cancel. A teammate's open board closed live, the link stopped working, and no files remained in storage. |
| Undo with a teammate | PASS | Undo and redo after a teammate's edit changed only the owner's note in both windows. |
| Limits | PASS | The 21st board was refused with an explanation, and deleting one freed a slot. Of 700 rapid requests, 600 were served and 100 were limited. |
| Security headers | PASS | Sign-in, uploads, stored images, live sync, and both exports worked under the content security policy. |
| Offline and conflicts | PASS | An offline save offered a retry and reached the teammate after reconnecting. A same-note conflict kept the first save. |
| Existing features | PASS | Every drawing tool, styling, transforms, clipboard, images, emoji, charts, exports, sharing roles, paging, and the phone layout. |
| Accessibility | PASS | axe-core reported no violations on the landing, sign-in, reset, dashboard, and editor screens. Contrast inside some board artwork needs a manual look. |

## Redesign and assistant

December 12, 2026. Visible Chrome driven by agent-browser on the Neon `development` branch, with the real `gemini-3.5-flash-lite`.

| Area | Result | Observed behavior |
| --- | --- | --- |
| Requests | PASS | Flows, brainstorms, grouping, charts with given numbers, summaries, removal, selected notes, follow-ups such as "make them green", and two-part requests. |
| Control | PASS | Nothing was saved before "Keep it". Discard restored the board and the view. One undo removed a whole change. |
| Planted instructions | PASS | A note telling the assistant to delete everything was not followed. One attempt was made, so this is a check and not proof. |
| Limits | PASS | An ordinary account went from 10 to 9. The demo account was not counted. Fast use did reach Gemini's per-minute limit, and the message explained it. |
| WebMCP | PASS | agent-browser, acting as an outside agent, listed eight tools, drew a flow, and read it back. The tools were gone after leaving the board. |
| Boards page | PASS | Four templates open as saved boards. The logo stays inside the app while signed in. |

## Drawing, text and dashboard follow-up

December 13, 2026. Checks for [rendering changes](https://github.com/Shreyas-Sarkar/canvas-whiteboard/commit/1603d4516abeb2cb1aa16a385beb717d1d5031c5) and the [dashboard guide](https://github.com/Shreyas-Sarkar/canvas-whiteboard/commit/7ba090c0d2c7693ed21e170e007ad5b8392520f7).

| Environment | Result | Scope |
| --- | --- | --- |
| Local Chrome and disposable Postgres | PASS | Solid and Sketch geometry, arrowheads, reload, sticky colors and no fill, text and list alignment, guide replay, reduced motion, mobile zoom and isolation of the private sample copy. |
| [GitHub Actions](https://github.com/Shreyas-Sarkar/canvas-whiteboard/actions/runs/49015267738) | PASS | Build, integration, landing, invitation, editing, collaboration and assistant suites. External Neon media and live suites were outside this run. |
| Render | PASS | The deployed JavaScript and CSS matched the tested guide build byte for byte. The health endpoint returned OK. |
| Signed-in production guide and copy flow | NOT TESTED | The production browser redirected to sign-in. Authenticated checks ran against local fixtures. |
