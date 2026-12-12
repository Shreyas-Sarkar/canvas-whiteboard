# Phase 6 assistant

One chat replaces the five separate AI buttons in the original plan. It lives in a round button on the board, for owners and editors on a desktop-sized screen.

## How a message is handled

```mermaid
flowchart LR
  A[Message] --> B[plan: Gemini picks tools]
  B --> C[act: run tools on a copy of the board]
  C -->|a call failed, or part is left| B
  C --> D[finish: work out what changed]
  B -->|just an answer| D
  D -->|board would change| E[review: pause for a person]
  E -->|keep or discard| F[Remembered for the next message]
```

The steps run in LangGraph. `review` uses its interrupt, so the run really does stop until someone decides. Most messages need one Gemini call, and no message can use more than four.

- **The model never sets coordinates.** It describes steps and arrows. `packages/board-tools/layout.js` places them, and a test checks that no arrow crosses a box.
- **Nothing is saved by the server.** A kept change goes through the editor's own edit path, so it autosaves, syncs to teammates, and comes off with one undo.
- **Teammates win.** If someone edits an item while its change is being previewed, their version stays.
- **Board text is not trusted.** Notes are passed as content, not instructions, and every change still needs a person to keep it.
- **Failed messages are free.** If Gemini is busy or down, the message is given back.

Conversations are held in memory for 30 minutes. A restart only means the next message starts fresh.

## Outside agents

The same tools are registered with WebMCP while someone with edit access has a board open. WebMCP is a Chrome trial, so the code checks for it and the built-in assistant does not depend on it. A change from an outside agent is applied straight away, with a notice and an Undo button.

## Limits

Counts live in Postgres and reset at midnight Pacific time, along with Gemini's quota. They are taken in a single statement, so parallel requests cannot overshoot. See the README for the settings.

The free Gemini tier may use what is sent to improve Google's products, so the chat asks people not to enter private information.
