const rateLimit = require('express-rate-limit');

// Limits login/register attempts per IP to slow down password guessing.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler(req, res) {
    res.status(429).json({ message: 'Too many attempts. Please wait 15 minutes and try again.', code: 'RATE_LIMITED' });
  },
});

module.exports = { authLimiter };
