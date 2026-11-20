# AI whiteboard

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

PostgreSQL, Express, React and Node.js. The editor uses SVG, collaboration uses Socket.IO, the five AI actions use Gemini, and uploaded images live in Neon Object Storage. Neon managed Auth handles email and password sign-up and login. The backend verifies access tokens using Neon Auth's public signing keys (JWKS).

## Users and purpose

Small product teams map an idea together. A teammate can create a board, lay out notes and a flow, invite a colleague to edit, and share the result with a viewer. Desktop editing supports a mouse and trackpad. Phone users can open and navigate a board.

Anyone can open the read-only sample board and explore it before signing in. Sign-up from the sample opens a blank private board with the sticky-note tool selected. Live Gemini actions are reserved for eligible signed-in users within the free quota.

## Operating constraints

The public demo must cost zero and enforce hard usage limits. The app and project documentation live in this repository. Codex and Impeccable implement each screen against its real API and compare it side by side with the supplied design.

## Visual reference

The [original collage](docs/reference/ui-reference.png) establishes the dashboard, editor, contextual controls, and the visible portion of the landing page. The diagram, chameleon study and whale study show the range of material a board can hold. The full landing page, authentication screens, narrow layouts and several panel states still need references or an agreed interpretation.

## Scope and acceptance

The [phased build plan](docs/build-plan.md) covers drawing, editing, charts and media, private sharing, live collaboration, all five AI actions, dashboard previews and PNG/SVG export. Phase acceptance includes a repeatable user journey on real saved data.
