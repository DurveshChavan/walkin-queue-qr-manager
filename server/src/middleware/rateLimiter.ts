import rateLimit from 'express-rate-limit';

export const tokenCreationLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler(_req, res) {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many token requests from this IP. Please wait a minute and try again.',
      },
    });
  },
});
