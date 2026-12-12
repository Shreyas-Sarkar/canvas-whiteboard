import { useEffect, useEffectEvent } from 'react';
import { boardTools, describeBoard } from '../../../../../../packages/board-tools/index.js';

const result = text => ({ content: [{ type: 'text', text }] });
// Returned rather than thrown, because browsers hide the reason for a thrown error from the agent.
const refusal = text => ({ ...result(text), isError: true });

// Offers the assistant's board actions to AI agents in the visitor's own browser.
// WebMCP is a browser trial, so everything here is skipped where it does not exist.
export function useBoardAgentTools({ enabled, readBoard, runTool }) {
  const read = useEffectEvent(() => readBoard());
  const run = useEffectEvent((name, args) => runTool(name, args));

  useEffect(() => {
    const context = document.modelContext ?? navigator.modelContext;
    if (!enabled || typeof context?.registerTool !== 'function') return;
    const controller = new AbortController();
    const register = tool => Promise.resolve(context.registerTool(tool, { signal: controller.signal })).catch(error => {
      if (!controller.signal.aborted) console.warn('Could not offer a board tool', tool.name, error.name);
    });
    void register({
      name: 'read_board',
      description: 'List what is on the open whiteboard. Each item has a ref that the other tools accept.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      async execute() {
        const { title, elements } = read();
        return result(JSON.stringify({ title, items: describeBoard(elements) }));
      },
    });
    for (const { name, description, inputSchema, removes } of boardTools) {
      void register({
        name, description, inputSchema,
        annotations: { readOnlyHint: false, consequentialHint: Boolean(removes) },
        async execute(args) {
          try { return result(run(name, args)); } catch (error) { return refusal(error.message); }
        },
      });
    }
    return () => controller.abort();
  }, [enabled]);
}
