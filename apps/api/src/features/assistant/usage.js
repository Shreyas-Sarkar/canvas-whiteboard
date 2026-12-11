import { positiveLimit } from '../../limits.js';

// Gemini's daily quota resets at midnight Pacific time, so ours does too.
const today = "(now() AT TIME ZONE 'America/Los_Angeles')::date";
const everyone = '*';

export class UsageError extends Error {}

export function assistantUsage(pool) {
  const perAccount = positiveLimit('ASSISTANT_MESSAGES_PER_DAY', 10);
  const callsPerDay = positiveLimit('ASSISTANT_CALLS_PER_DAY', 400);
  const demoEmails = new Set((process.env.DEMO_EMAILS ?? '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean));
  // The last quarter of the day's calls is kept for the demo account, so a busy day cannot spoil a demo.
  const sharedCalls = Math.ceil(callsPerDay * 0.75);
  const isDemo = identity => demoEmails.has(identity.email);

  // Adds one only while the count is under the limit, in a single statement, so parallel requests cannot overshoot.
  async function take(account, limit) {
    const { rows } = await pool.query(
      `INSERT INTO assistant_usage (day, account, used) VALUES (${today}, $1, 1)
        ON CONFLICT (day, account) DO UPDATE SET used=assistant_usage.used+1 WHERE assistant_usage.used < $2
        RETURNING used`,
      [account, limit],
    );
    return rows[0]?.used ?? null;
  }

  return {
    async status(identity) {
      if (isDemo(identity)) return { demo: true };
      const { rows } = await pool.query(`SELECT used FROM assistant_usage WHERE day=${today} AND account=$1`, [identity.id]);
      return { limit: perAccount, remaining: Math.max(0, perAccount - (rows[0]?.used ?? 0)) };
    },
    async takeMessage(identity) {
      if (isDemo(identity)) return;
      if (await take(identity.id, perAccount) === null) {
        throw new UsageError(`You’ve used all ${perAccount} assistant messages for today. They reset at midnight Pacific time.`);
      }
    },
    async returnMessage(identity) {
      if (isDemo(identity)) return;
      await pool.query(`UPDATE assistant_usage SET used=used-1 WHERE day=${today} AND account=$1 AND used > 0`, [identity.id]);
    },
    async takeCall(identity) {
      if (await take(everyone, isDemo(identity) ? callsPerDay : sharedCalls) === null) {
        throw new UsageError('The assistant has reached its free limit for today. Everything else on the board still works.');
      }
    },
  };
}
