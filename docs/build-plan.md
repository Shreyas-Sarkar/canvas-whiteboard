# Whiteboard build plan

Draft for product and engineering review. The product audience, platform, reference, stack, repository, authoring workflow and zero-spend limit are confirmed. The phase order and technical choices below are proposed.

## First end-to-end milestone

A product designer signs in, creates a board titled “First-run onboarding”, adds a sticky note, reloads the page, and sees the same note in its original position. The dashboard card shows that note in its SVG preview. This small journey exercises identity, ownership, storage, coordinates, rendering and the two most important screens.

The journey starts at a public read-only sample board. Email and password sign-up through Neon Auth opens a blank private board with the sticky-note tool selected. Verify in a signed-out browser that pan, zoom and phone viewing work, the sample cannot be modified, private boards stay private, and exploring the sample consumes zero Gemini calls.

The Neon setup also exercises one private PNG per board. The browser uploads directly to Neon Object Storage. The editor and dashboard display the saved image, and the owner can download it. Broader media editing remains part of Phase 3.

## Delivery phases

| Phase | Work | Demonstration required |
| --- | --- | --- |
| 0. Product and screen specification | Resolve open decisions, map the supplied screens, define the board element format and permissions, and turn the first milestone into testable tickets. | Review the reference and acceptance criteria together. Mark inferred or unseen states explicitly. |
| 1. First saved board | Managed sign-up and login, JWKS verification, owner-scoped Express routes, database migrations, dashboard, editor shell, SVG pan and zoom, sticky note creation and autosave. | Complete the first milestone with a real account. A second uninvited account cannot read the board. The phone viewer can pan and zoom. |
| 2. Drawing and editing | Text, handwriting, stickies, bullets, shapes, lines, arrows, freehand pen, eraser, sketch styling, Caveat, and plain/grid/dot backgrounds. Select, move, resize, rotate, marquee-select, undo/redo, copy/paste and duplicate. | Build the database diagram shown in the reference. At multiple zoom levels, drag, rotate, duplicate and undo a group. Reload and inspect geometry and styling. |
| 3. Media, charts and export | Direct image upload to private Neon Object Storage, emoji, bar/line/pie/donut charts and their data editor. Extend dashboard previews and implement whole-board SVG/PNG export. | Change a chart value and place an image beyond the viewport. Open both exported files independently and compare their bounds, content and fonts with the board. |
| 4. Sharing and collaboration | Owner-issued email invitations, editor/viewer permissions, membership changes, Socket.IO presence, cursors and element sync. Define concurrent edit and undo behavior before implementing it. | Use independent signed-in sessions. Two editors change the board, disconnect and rejoin. A viewer can follow edits. Revoking access takes effect in an already-open session. |
| 5. Non-AI public preview | Complete the landing page and run the collaboration demo. Verify phone viewing, keyboard access, usage caps, and free-host reconnect behavior. | Explore the sample, sign up, create and share a board, collaborate, and export from desktop. Open the same board on a phone. |
| 6. Five Gemini workflows | Add brainstorm stickies, laid-out flow diagrams, editable charts, selection rewrites, and board summaries after the non-AI release is verified. | Generate and manually edit each artifact. Undo a rewrite as one action. On quota or validation failure, preserve the last saved board. |

## Engineering decisions to carry across phases

- Store versioned elements with stable identifiers and world coordinates. Keep viewport state independent of board content. Reuse the element renderer in the editor, thumbnails and exports so a chart fix benefits all three.
- Use the same board authorization rules for HTTP, Socket.IO and image access. Keep presence ephemeral. Persist acknowledged edits, deduplicate retried operations and recover missing changes on reconnect. Test the world/screen transform and edit/undo behavior before adding more tools.
- Make generated notes, nodes, connectors and charts ordinary editable board elements. Apply accepted AI operations through the same edit path as manual changes. Route connectors in the app so moving a node can update its arrows.
- Compare the same board at fixed viewport sizes. On desktop, check the toolbar, canvas extent, properties strip and panel placement. On a phone, check readable content, fit-to-board, pan/zoom and unobstructed navigation. Include keyboard focus, accessible control names and visible saving/connection states.
- Use the installed Matt Pocock skills for discovery, specification, ticket slicing, test-driven implementation and review. Use Impeccable to shape, implement and inspect each UI surface. Each ticket needs an observable acceptance check.

## Hosting proposal

Neon Free provides managed auth, Postgres and 5 GB of object storage per project. In a supported region, Express can authorize a board member and issue a short-lived signed URL for a direct private upload. [Plan limits](https://neon.com/pricing) · [Object Storage](https://neon.com/docs/storage/overview) · [JWT verification](https://neon.com/docs/auth/guides/plugins/jwt)

A single Render Free service could serve the React build, Express and Socket.IO on one origin. It sleeps after 15 minutes without inbound traffic and can take about a minute to wake. Test a cold first visit and recovery from a dropped connection. [Free hosting](https://render.com/docs/free) · [WebSockets](https://render.com/docs/websocket)

Use Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) from Express on an unbilled project. Confirm the key's actual model access and project quotas before enabling live calls. The sample remains accessible globally. Gate the live AI deployment by eligibility under the free service terms, including age, professional use and supported location. Show what board content would be sent before using unpaid Gemini with user material. [Model](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) · [Pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) · [Terms](https://ai.google.dev/gemini-api/terms)

Set application caps for board count, stored bytes, upload size and AI requests. Reserve quota atomically across concurrent requests and account for abandoned uploads. Verify provider hard-stop behavior and email delivery constraints before public signup.

## AI workflow proposal for Phase 6

Use Google's TypeScript Agent Development Kit inside the existing Node service. Each UI action selects its workflow directly. Aim for one generation per action. A flow request, for example, loads the authorized board context, asks Gemini for typed nodes and relationships, then runs graph validation, placement and connector routing locally. Show the editable result in a preview. On apply, recheck permissions and affected element revisions and commit the change as one undoable operation. Brainstorm and chart generation follow the same pattern. Restrict rewrite operations to the selected IDs. Summaries are read-only and point back to the elements supporting them. [Google ADK for TypeScript](https://github.com/google/adk-js)

Reserve per-user and project-wide request and token budgets before dispatch. Use request IDs to deduplicate double-clicks. Cap input and output, serialize provider calls initially, and pause on a 429 using the provider's retry timing where supplied. Keep manual editing available. Key caches by authorization scope, board revision, action, selection, prompt and model version. Keep the key server-side.

Use synthetic board fixtures to evaluate chart values, valid graph edges, selection boundaries and summary grounding. Trace workflow steps, model calls, latency, tokens and validation outcomes without retaining private board text in logs. Label recorded demo runs and measure live runs separately. The first saved-board milestone only needs stable element IDs and revisions. The SDK and provider key enter in Phase 6.

## Open decisions

- Obtain full-screen editor and dashboard references first. Request the complete landing page, authentication screens, and AI, sharing and chart panels when available.
- Before the corresponding phases, specify invitation delivery and the eligibility enforcement for the live AI deployment.
- Agree how simultaneous edits to the same element resolve and what undo means after another teammate changes it. Define upload, board and request limits and a representative large board for performance tests.
