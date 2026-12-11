const { z } = require('zod');

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(5001),
  MONGO_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/.+$/, 'must be a MongoDB connection string'),
  JWT_SECRET: z.string().min(process.env.NODE_ENV === 'production' ? 32 : 1),
  CLIENT_URL: z.string().default('http://localhost:5173').refine((value) => value.split(',').every((item) => {
    try {
      const url = new URL(item.trim());
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }), 'must contain valid http(s) URLs'),
  DEADLINE_REMINDER_INTERVAL_MS: z.coerce.number().int().positive().default(3600000),
  DEADLINE_REMINDER_WINDOW_HOURS: z.coerce.number().positive().default(24),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  LOG_LEVEL: z.string().default('info'),
});

const environment = {
  ...process.env,
  MONGO_URI: process.env.MONGO_URI || process.env.MONGODB_URI,
};
const parsed = envSchema.safeParse(environment);
if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid environment configuration:\n- ${issues.join('\n- ')}`);
}

module.exports = parsed.data;
