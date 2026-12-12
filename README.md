# Canvas

A whiteboard for working things out. Sketch on it, edit together live, or ask the built-in assistant to draw it for you.

**[Try it live](https://canvas-whiteboard-mvoe.onrender.com)**. The home page is a board you can play with, no account needed.

![The home page, which is itself a board visitors can play with](docs/images/home.png)

- **Live collaboration:** cursors, presence, and edits over Socket.IO, with editor and viewer roles. Edits to different items merge, and undo never reverts a teammate.
- **AI assistant:** draws flows, groups notes, and charts numbers. A LangGraph workflow pauses so a person approves every change. See [how it works](docs/phase-6-assistant.md).
- **Open to outside agents:** the same board tools are offered through WebMCP, where the browser supports it.
- **A full editor:** sticky notes, handwriting, shapes, pen, images, emoji, four chart types, templates, and PNG or SVG export.

![The assistant previewing a launch plan before it is added to the board](docs/images/assistant.png)

**Built with** React, SVG, Express, Socket.IO, Postgres, LangGraph, and Gemini, with Neon for the database, sign-in, and private file storage.

## Run locally

```sh
npm ci
npm run dev
```

Open [Canvas on localhost](http://localhost:4173). The sample board works without cloud credentials. Private boards use the variables in `.env.example`. The server loads `.env.local`, then `.env` for local overrides. Both files are ignored by Git.

## Try the same board in two browsers

With Chrome and the Postgres command-line tools installed, run `npm run build && npm run demo:collaboration`. The command prints one board link per identity. Open Maya's link as owner and Alex's as editor. Edit either canvas, move a pointer, or change Alex's role from Maya's Share dialog. The demo uses a disposable local database, a signed local identity fixture, and in-memory image storage. Stop the command with Control+C when finished.

## Deploy

[render.yaml](render.yaml) describes one free Render web service that serves the React app, the API, and Socket.IO together.

1. In Render, choose **New > Blueprint** and connect this repository.
2. Enter the values it asks for, using the Neon **production** branch. `.env.example` lists them.
3. Once the site has an address, allow sign-in from it: `neon neon-auth domain add https://YOUR-SITE.onrender.com --branch production`

Database migrations run when the server starts. Deploys are manual: after pushing, use **Manual Deploy** in Render.

## Neon setup

The linked Neon branch is described in the local `.neon` configuration. From a linked checkout with the Neon CLI authenticated, run `neon deploy` to apply [neon.ts](neon.ts) and pull its environment variables. Add the app origin to Neon Auth's trusted domains. On the private `uploads` bucket, allow browser `PUT` requests with the `Content-Type` header from that same origin. The Express server applies the database migrations at startup.

### Development and production branches

Local work uses the Neon `development` branch, which has its own database, accounts, and files. Switch with `neon checkout development && neon env pull`. The live and media suites refuse to run against `production`.

### Limits

| Variable | Default | Protects |
| --- | --- | --- |
| `MAX_BOARDS_PER_USER` | 20 | Boards one account can own. Deleting a board frees a slot. |
| `MAX_BOARDS_PER_PROJECT` | 150 | Boards across the whole app |
| `MAX_REQUESTS_PER_MINUTE` | 600 | API requests per account |
| `MAX_CHANGES_PER_TEN_MINUTES` | 60 | Board creation, invites, and upload starts per account |
| `ASSISTANT_MESSAGES_PER_DAY` | 10 | Assistant messages per account. Accounts in `DEMO_EMAILS` are exempt. |
| `ASSISTANT_CALLS_PER_DAY` | 400 | Gemini calls across the whole app. The last quarter is kept for demo accounts. |

Request counts are held in memory, which suits the single free instance this app targets.

### Before sharing the site

- If the storage bucket limits which sites can upload, add the Render address to its CORS rules.
- On the production branch, run `neon neon-auth config email-password update --revoke-sessions-on-password-reset --branch production` so a reset signs out old sessions.
- Set `GEMINI_API_KEY` and `DEMO_EMAILS`. Check the key's real daily limit in Google AI Studio and keep `ASSISTANT_CALLS_PER_DAY` below it. The limit is shared by every app in the same Google project.
- Create the demo account on the production site straight after deploying, so nobody else can register its address.
- To let AI agents in Chrome use the board tools, register the site for the WebMCP origin trial and set `WEBMCP_ORIGIN_TRIAL_TOKEN`.
- A free Render service sleeps after 15 minutes without visitors and takes about a minute to wake. To keep it up, point a free uptime monitor at `https://YOUR-SITE.onrender.com/healthz` every 5 or 10 minutes. One always-on service fits in Render's 750 free hours a month, but a second one in the same workspace would not.
- `/healthz` never touches the database, and background cleanup only runs when a file is due, so Neon can still sleep while the server stays awake.
- Neon's shared email sender suits a demo. Configure custom SMTP before inviting real users.

## Source layout

| Path | Responsibility |
| --- | --- |
| `apps/web/src/features/` | React authentication, board editor, and dashboard |
| `apps/web/src/shared/` | Shared UI and styles |
| `apps/api/src/features/` | Board and image HTTP routes |
| `apps/api/src/services/` | Neon Object Storage client and signed URLs |
| `apps/api/db/migrations/` | Postgres schema |
| `tests/integration/` | Local Postgres and JWT authorization tests |
| `apps/api/src/features/assistant/` | LangGraph workflow, daily limits, and streaming route |
| `packages/board-tools/` | Board actions and diagram layout shared by the assistant and WebMCP |
| `packages/board-elements/` | Element validation and legacy note conversion shared by web and API |
| `.github/workflows/ci.yml` | Build, integration, and local browser suites on each push |
| `tests/e2e/` | Chrome editing journey and Neon smoke test |

`npm run build` writes the React build to `dist`. `npm start` serves it alongside the API.

## Verification

- `npm test` requires local Postgres tools on `PATH`. It starts an isolated database and verifies persistence, account isolation, and stale-write rejection.
- `npm run build && npm run test:editing` uses Chrome, Express, and a disposable Postgres database. It draws a database diagram, exercises the editing tools, reloads the saved board, and checks dashboard previews and phone viewing. Authentication uses local signed test sessions.
- `npm run build && npm run test:media` uses the same local database and signed test sessions, plus the private Neon `uploads` bucket. The fixture needs port 4173 free and the corresponding `http://localhost:4173` bucket CORS rule. It uploads PNG, JPEG, and WebP images, checks access controls, exercises emoji and all four chart types, opens both exports offline, then deletes its own storage objects.
- `npm run build && npm run test:collaboration` uses two isolated Chrome sessions with real Express, Socket.IO, and PostgreSQL. It verifies the public entry, invite roles, concurrent saves, live cursors, shared media and exports, rejoining, and access revocation.
- `npm run build && npm run test:invite` uses Chrome with simulated Neon Auth responses to verify that invited users return to the shared board after sign-up, sign-in, and email verification.
- `npm run build && npm run test:landing` plays with the home page board using a mouse and touch, with no database or account.
- `npm run build && npm run test:invite` also covers resetting a forgotten password.
- `npm run build && npm run test:assistant` covers previews, undo, teammate conflicts, retries, and WebMCP with a stand-in for Gemini, so it uses no quota.
- `npm run test:live` requires Chrome and the running Neon-backed app. It creates a synthetic account, board, sticky note, and PNG on the configured branch and verifies sign-up, sign-in, reload, dashboard preview, and private image access. Those records remain on the branch.

See the [product brief](PRODUCT.md), [phased build plan](docs/build-plan.md), [Phase 2 editing](docs/phase-2-editing.md), [Phase 3 media](docs/phase-3-media.md), and [Phase 4 collaboration](docs/phase-4-collaboration.md) for scope.
