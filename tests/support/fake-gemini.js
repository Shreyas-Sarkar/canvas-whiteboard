import { once } from 'node:events';
import { createServer } from 'node:http';

// Stands in for the Gemini API. Each request takes the next scripted reply.
export async function startFakeGemini(t) {
  const requests = [];
  const replies = [];
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    requests.push({ key: req.headers['x-goog-api-key'], path: req.url, body: JSON.parse(Buffer.concat(parts)) });
    const reply = replies.shift() ?? { text: 'Done.' };
    if (reply.wait) await reply.wait;
    res.setHeader('Content-Type', 'application/json');
    if (reply.status) return res.writeHead(reply.status).end(JSON.stringify({ error: { status: 'TEST' } }));
    const content = reply.empty ? undefined : {
      role: 'model',
      parts: [
        ...(reply.text ? [{ text: reply.text }] : []),
        ...(reply.call ? [{ functionCall: { id: 'call-' + requests.length, name: reply.call[0], args: reply.call[1] }, thoughtSignature: 'signature' }] : []),
      ],
    };
    res.end(JSON.stringify({ candidates: [{ content }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return {
    requests,
    next: (...items) => replies.push(...items),
    env: { GEMINI_API_KEY: 'fake-key', GEMINI_BASE_URL: 'http://127.0.0.1:' + server.address().port },
  };
}
