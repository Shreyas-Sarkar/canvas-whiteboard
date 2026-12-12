# Canvas implementation map

The [original phase plan](https://github.com/Shreyas-Sarkar/canvas-whiteboard/blob/7ba090c0d2c7693ed21e170e007ad5b8392520f7/docs/build-plan.md) records the early proposals. This page maps the delivered features to code and repeatable checks. See the [README](../README.md) for prerequisites, deployment and test commands.

## From a first visit to a shared board

| Surface | Current behavior | Check |
| --- | --- | --- |
| [Landing page](../apps/web/src/features/landing/) | Playable drawing area, scripted activity, recorded assistant examples and a separate read-only onboarding sample | `npm run test:landing` |
| [Sign-in and invitations](../apps/web/src/App.jsx) | Neon Auth, email verification and password reset. Invitation links preserve the intended board through authentication. | `npm run test:invite` |
| [Boards](../apps/web/src/features/dashboard/) | A blank board, four templates, nine guide topics, a reusable sample and paginated owned and shared boards | `npm run test:editing` and `npm test` |
| [Editor](phase-2-editing.md) | SVG drawing, styled text, selection, transforms, history, autosave and phone viewing | `npm run test:editing` |
| [Media](phase-3-media.md) | Private image uploads, emoji, four chart types and full-board PNG and SVG export | `npm run test:media` on a development branch with storage |
| [Collaboration](phase-4-collaboration.md) | Owner, editor and viewer roles, presence, remote refresh, conflict handling and access changes | `npm run test:collaboration` |
| [Assistant](phase-6-assistant.md) | Gemini and LangGraph proposals, approval, undo and optional WebMCP tools | `npm run test:assistant` with a model stand-in |

## Board guide and reusable sample

Open **Board guide** on the Boards page to explore sticky notes, text and lists, shapes and arrows, pen and eraser, selection, navigation, charts and media, the assistant, and sharing and export. Each topic has a replayable illustration. The examples use the same SVG renderer as the editor and do not call Gemini or edit saved boards.

**Sample board** opens the Saturday book swap preview. Every account can inspect it without creating a record. **Make a copy** uses the same new-board path as the starter templates, with fresh element IDs. Changes affect only that private copy. The original onboarding example remains available at `/sample`.

## Implementation boundaries

- [Shared element rules](../packages/board-elements/) validate board content. World coordinates stay independent of each browser’s camera. List previews contain at most 60 elements per board, shortened text and sampled pen paths. Open the board for complete content.
- [Express](../apps/api/src/server.js) serves the Vite build and JSON API alongside Socket.IO. Postgres holds board documents, access records, media metadata and assistant usage. Private object storage holds image bytes.
- [Board saves](../apps/api/src/features/boards/routes.js) use a board revision. [Socket.IO](../apps/api/src/features/realtime/board-sockets.js) carries presence and invalidation events. Reconnecting clients fetch current state.
- [Board tools](../packages/board-tools/) create normal editable elements. Diagram layout calculates positions when generating a flow. Moving one node later does not automatically reroute independent arrows.
- [Render configuration](../render.yaml) defines a single service with manual deployment. Process-local presence, HTTP rate counters and assistant conversations reset on restart. The [verification record](live-browser-verification.md) distinguishes local tests, development services and production checks.
