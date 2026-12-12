# AI whiteboard

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

PostgreSQL, Express, React and Node.js. The editor uses SVG, collaboration uses Socket.IO, the assistant uses Gemini through LangGraph, and uploaded images live in Neon Object Storage. Neon managed Auth handles email and password sign-up and login. The backend verifies access tokens using Neon Auth's public signing keys (JWKS).

## Users and purpose

Small product teams map an idea together. A teammate can create a board, lay out notes and a flow, invite a colleague to edit, and share the result with a viewer. Desktop editing supports a mouse and trackpad. At widths up to and including 650 CSS pixels, owners, editors and viewers can navigate the canvas in view-only mode.

Anyone can open the read-only onboarding sample at `/sample` and explore it before signing in. Sign-up from the sample opens a blank private board with the sticky-note tool selected. Live Gemini actions are reserved for eligible signed-in users within the free quota.

## Signed-in Boards page

The library combines private and shared boards. A blank whiteboard and four starter templates create saved boards. Board guide presents nine replayable lessons with static examples for reduced motion. Sample board previews Saturday book swap for every account. A private copy is created only on request. The original remains available independently of that copy.

The built-in assistant previews changes for approval on editable boards when configured. Outside agents can use the browser’s WebMCP integration where available. Those actions apply directly through the editor and support undo. The landing page uses recorded examples.

## Operating constraints

The public demo must cost zero and enforce hard usage limits. The app and project documentation live in this repository. Check each screen against its real API and the visual rules in DESIGN.md.

## Visual design

[DESIGN.md](DESIGN.md) records the colors, type, logo, and layout rules the screens follow.

## Scope and acceptance

The [implementation map](docs/build-plan.md) covers drawing, editing, charts and media, private sharing, live collaboration, the AI assistant, dashboard previews and PNG/SVG export. Phase acceptance includes a repeatable user journey on real saved data.
