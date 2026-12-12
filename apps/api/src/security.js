import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

export function securityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        connectSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        frameAncestors: ["'none'"],
        // Render redirects to HTTPS. This directive would break plain-HTTP local runs.
        upgradeInsecureRequests: null,
      },
    },
  });
}

// Counts are per signed-in account and held in memory, which suits a single free instance.
function accountLimit(limit, windowMs, error) {
  return rateLimit({
    limit,
    windowMs,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: req => req.identity.id,
    message: { error },
  });
}

export function apiLimits({ requestsPerMinute, changesPerTenMinutes }) {
  return {
    // Autosave and live refreshes are frequent, so this only stops runaway clients.
    requests: accountLimit(requestsPerMinute, 60_000, 'Too many requests. Wait a minute and try again.'),
    // Shared by creating boards, inviting people, and starting uploads.
    changes: accountLimit(changesPerTenMinutes, 600_000, 'You’re doing that too often. Try again in a few minutes.'),
  };
}
