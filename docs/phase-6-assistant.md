# Board assistant

The assistant appears at the bottom right of an editable board when the API has Gemini configured. Owners and editors can use it above 650 CSS pixels. The public sample, phone viewer and viewer role omit chat. The landing showcase and the Board guide use examples that require no model call.

## From message to saved edit

```mermaid
flowchart TD
  Q[Message] --> P[Plan with Gemini]
  P -->|Tool requests| A[Run tools on a working copy]
  A -->|Correction or unfinished task| P
  A --> F[Compare original and working copy]
  P -->|Text response| F
  F -->|No change| T[Show the reply]
  F -->|Change| R[Pause for review]
  R -->|Discard| D[Restore the previous view]
  R -->|Keep it| K[Reconcile with current elements]
  K --> E[Apply through editor history and autosave]
```

1. The editor requests a save and waits briefly for pending edits. The API reads the saved board. A message can include selected IDs. The model receives the title, a compact board description, selection references and recent conversation. Avoid private information in both prompts and board content.
2. The [LangGraph workflow](../apps/api/src/features/assistant/graph.js) calls Gemini and runs validated [board operations](../packages/board-tools/index.js) on a working copy. The application lays out diagrams. Progress and the final result travel as newline-delimited JSON.
3. A drawing change pauses the graph for review. The [editor](../apps/web/src/features/boards/Editor.jsx) previews the difference. On acceptance, [proposal reconciliation](../apps/web/src/features/boards/assistant/proposal.js) skips updates and removals for items that changed since the local preview base. A kept change can be undone in one step.
4. The decision endpoint records the conversational outcome. The ordinary board save checks access, capacity and revision separately. Check the save status before leaving. A discarded proposal never enters the saved drawing.

## Outside agents

When the browser exposes WebMCP, the [registration hook](../apps/web/src/features/boards/assistant/agent-tools.js) offers `read_board` and seven actions on editable boards. These add notes, flows, charts and text, or edit, arrange and remove items. Outside-agent edits apply directly through the editor with a notice and undo. They do not use the built-in Gemini review dialog. Busy editing and pending review can block changes.

## Limits and failure behavior

- The [message route](../apps/api/src/features/assistant/routes.js) accepts up to 600 characters and permits one active generation per account per process. Conversation checkpoints live in memory. Cleanup checks every five minutes for threads idle over 30 minutes and excess threads above 200.
- A turn has at most four model planning steps. The final step has no tools. The [provider adapter](../apps/api/src/services/gemini.js) can retry one HTTP 503 per step. The count of HTTP attempts can therefore exceed the planning count.
- [Daily usage](../apps/api/src/features/assistant/usage.js) is stored in Postgres by Pacific calendar day. Defaults allow ten messages per ordinary account and 400 planning steps across the app. Ordinary traffic stops at 300 shared steps. Demo accounts bypass the personal message cap and can continue up to the global cap.
- Eligible failures return the message allowance on a best-effort basis. Client cancellation and a model response without usable parts are exceptions. Reserved model steps are separate. Manual board editing remains available when the assistant is unavailable.

Run `npm run build && npm run test:assistant` for the browser workflow with simulated provider responses. See [verification history](live-browser-verification.md) for past checks with a live provider.
