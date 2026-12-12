import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { fromNotes } from '../../../../../packages/board-elements/legacy.js';
import { uuid, validText } from '../../../../../packages/board-elements/validation.js';
import { generate, geminiConfigured, ModelError } from '../../services/gemini.js';
import { boardRole, canEditBoard } from '../boards/access.js';
import { assistantGraph, Command, MemorySaver, recentHistory, selectedRefs } from './graph.js';
import { assistantUsage, UsageError } from './usage.js';

const messageLimit = 600;
const threadLifetime = 30 * 60_000;
const maxThreads = 200;

export function assistantRoutes(pool) {
  const router = Router({ mergeParams: true });
  const usage = assistantUsage(pool);
  const checkpointer = new MemorySaver();
  const graph = assistantGraph({ generate, checkpointer });
  // Conversations live in memory for half an hour. Losing one only means the next message starts fresh.
  const threads = new Map();
  const working = new Set();

  async function forget(id) {
    threads.delete(id);
    await checkpointer.deleteThread(id);
  }
  async function tidy() {
    const expired = [...threads].filter(([, thread]) => thread.usedAt < Date.now() - threadLifetime).map(([id]) => id);
    const extra = [...threads.keys()].filter(id => !expired.includes(id)).slice(0, Math.max(0, threads.size - expired.length - maxThreads));
    for (const id of [...expired, ...extra]) await forget(id);
  }
  setInterval(() => { void tidy(); }, 5 * 60_000).unref();

  function ownThread(req, id) {
    const thread = threads.get(id);
    return thread && thread.account === req.identity.id && thread.boardId === req.params.id.toLowerCase() ? thread : null;
  }

  router.use(async (req, res, next) => {
    const role = await boardRole(pool, req.params.id, req.identity);
    if (!role) return res.sendStatus(404);
    if (!canEditBoard(role)) return res.sendStatus(403);
    if (!geminiConfigured) return res.json({ enabled: false });
    next();
  });

  router.get('/', async (req, res) => res.json({ enabled: true, ...await usage.status(req.identity) }));

  router.post('/', async (req, res) => {
    const { message, selected, threadId } = req.body ?? {};
    const text = validText(message, messageLimit) ? message.trim() : '';
    if (!text) return res.status(400).json({ error: `Write a message of up to ${messageLimit} characters.` });
    const account = req.identity.id;
    if (working.has(account)) return res.status(409).json({ error: 'The assistant is still working on your last message.' });
    working.add(account);

    const stop = new AbortController();
    res.on('close', () => stop.abort());
    const send = event => { if (!res.writableEnded) res.write(JSON.stringify(event) + '\n'); };
    let taken = false;
    try {
      await usage.takeMessage(req.identity);
      taken = true;
      const { rows: [board] } = await pool.query('SELECT title, elements, notes FROM boards WHERE id=$1', [req.params.id]);
      const elements = board.elements ?? fromNotes(board.notes);
      const id = uuid(threadId) && ownThread(req, threadId) ? threadId : randomUUID();
      threads.delete(id);
      threads.set(id, { account, boardId: req.params.id.toLowerCase(), usedAt: Date.now() });
      const config = { configurable: { thread_id: id, takeCall: () => usage.takeCall(req.identity) }, recursionLimit: 20, signal: stop.signal };
      const earlier = (await graph.getState(config)).values.contents ?? [];

      res.set({ 'Content-Type': 'application/x-ndjson', 'X-Accel-Buffering': 'no' });
      const input = {
        contents: { replace: [...recentHistory(earlier), { role: 'user', parts: [{ text }] }] },
        board: { title: board.title, elements, selected: selectedRefs(elements, selected) },
        working: elements, summaries: [], again: false, calls: 0, reply: '', change: null,
      };
      for await (const event of await graph.stream(input, { ...config, streamMode: 'custom' })) send(event);

      const { values, tasks } = await graph.getState(config);
      const proposal = tasks.flatMap(task => task.interrupts ?? [])[0]?.value;
      threads.get(id).waiting = Boolean(proposal);
      send({ done: true, threadId: id, reply: values.reply, change: proposal?.change ?? null, summary: proposal?.summary ?? '', usage: await usage.status(req.identity) });
      res.end();
    } catch (error) {
      const refund = !stop.signal.aborted && error.refund !== false;
      if (taken && refund) await usage.returnMessage(req.identity).catch(() => {});
      if (stop.signal.aborted) return;
      const expected = error instanceof UsageError || error instanceof ModelError;
      if (!expected) console.error('Assistant run failed', error);
      const body = { error: expected ? error.message : 'Something went wrong. Try again.' };
      if (res.headersSent) { send(body); res.end(); } else res.status(error instanceof UsageError ? 429 : 502).json(body);
    } finally {
      working.delete(account);
    }
  });

  router.post('/:threadId/decision', async (req, res) => {
    const { threadId } = req.params;
    const thread = ownThread(req, threadId);
    if (typeof req.body?.accepted !== 'boolean') return res.status(400).json({ error: 'Accept or discard the changes.' });
    // The conversation may have expired. The board itself is saved separately, so nothing is lost.
    if (!thread?.waiting) return res.sendStatus(204);
    thread.waiting = false;
    thread.usedAt = Date.now();
    await graph.invoke(new Command({ resume: req.body.accepted }), { configurable: { thread_id: threadId } });
    return res.sendStatus(204);
  });

  return router;
}
