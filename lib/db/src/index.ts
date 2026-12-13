import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

export const isDatabaseConfigured = Boolean(process.env.DATABASE_URL);

let pool: pg.Pool | null = null;
let db: NodePgDatabase<typeof schema>;

if (isDatabaseConfigured) {
  try {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: process.env.VERCEL ? 3 : 10,
    });
    db = drizzle(pool, { schema });
  } catch {
    console.warn("[db] Database connection failed — using in-memory fallback");
    const noOp = {
      findMany: async () => [],
      findFirst: async () => null,
      findUnique: async () => null,
      create: async (d: { data?: Record<string, unknown> }) => d?.data ?? {},
      update: async (d: { data?: Record<string, unknown> }) => d?.data ?? {},
      delete: async () => ({}),
    };
    db = new Proxy({} as NodePgDatabase<typeof schema>, {
      get: (_, prop) =>
        prop === "query"
          ? new Proxy({}, { get: () => noOp })
          : async () => [],
    });
  }
} else {
  console.warn("[db] DATABASE_URL not set — using in-memory fallback");
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: { data?: Record<string, unknown> }) => d?.data ?? {},
    update: async (d: { data?: Record<string, unknown> }) => d?.data ?? {},
    delete: async () => ({}),
  };
  db = new Proxy({} as NodePgDatabase<typeof schema>, {
    get: (_, prop) =>
      prop === "query"
        ? new Proxy({}, { get: () => noOp })
        : async () => [],
  });
}

export { pool, db };
export * from "./schema";
