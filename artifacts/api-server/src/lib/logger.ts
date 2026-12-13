import pino from "pino";

const isProduction = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
const VALID_LEVELS = new Set(["fatal", "error", "warn", "info", "debug", "trace", "silent"]);
const envLevel = process.env.LOG_LEVEL?.toLowerCase();
const level = envLevel && VALID_LEVELS.has(envLevel) ? envLevel : "info";

export const logger = pino({
  level,
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "res.headers['set-cookie']",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});
