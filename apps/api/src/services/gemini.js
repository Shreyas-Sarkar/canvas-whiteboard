const base = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
export const geminiConfigured = Boolean(process.env.GEMINI_API_KEY);

// "refund" marks failures that were not caused by the message, so it should not count against the sender.
export class ModelError extends Error {
  constructor(message, { refund = true } = {}) {
    super(message);
    this.refund = refund;
  }
}

const busy = 'The assistant is busy right now. Try again in a minute.';

export async function generate({ system, contents, tools, signal }) {
  for (let attempt = 0; ; attempt += 1) {
    let response;
    try {
      response = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)].filter(Boolean)),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          ...(tools ? { tools: [{ functionDeclarations: tools }] } : {}),
          generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
        }),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ModelError('The assistant did not answer in time. Try again.');
    }
    if (response.ok) {
      const { candidates } = await response.json();
      const content = candidates?.[0]?.content;
      if (!content?.parts?.length) throw new ModelError('The assistant could not answer that. Try wording it differently.', { refund: false });
      // Returned whole: Gemini needs its thought signatures back on the next turn.
      return { role: 'model', parts: content.parts };
    }
    // One retry for a brief outage. A quota error would only fail again and use up more of it.
    if (response.status === 503 && attempt === 0) {
      await new Promise(resolve => { setTimeout(resolve, 1200); });
      continue;
    }
    const { error } = await response.json().catch(() => ({}));
    console.warn('Gemini request failed', response.status, error?.status ?? '');
    throw new ModelError(response.status === 429 || response.status === 503 ? busy : 'The assistant is unavailable right now.');
  }
}
