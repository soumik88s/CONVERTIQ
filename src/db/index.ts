
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function isPostgresConfigured(): boolean {
  return Boolean(
    process.env.SQL_HOST &&
    process.env.SQL_USER &&
    process.env.SQL_PASSWORD &&
    process.env.SQL_DB_NAME
  );
}

export function checkDatabaseEnv() {
  return {
    SQL_HOST: Boolean(process.env.SQL_HOST),
    SQL_USER: Boolean(process.env.SQL_USER),
    SQL_PASSWORD: Boolean(process.env.SQL_PASSWORD),
    SQL_DB_NAME: Boolean(process.env.SQL_DB_NAME),
  };
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const host = process.env.SQL_HOST;

    global._postgresPool = new Pool({
      host,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      ssl: host?.includes('neon.tech')
        ? { rejectUnauthorized: true }
        : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('[CONVERTIQ PostgreSQL Pool Error]', err.message);
    });
  }

  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });

export function getPoolMetrics() {
  return {
    configured: isPostgresConfigured(),
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  };
}
