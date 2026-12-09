import mysql, { type Pool, type PoolConnection } from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export const dbConfig = {
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME ?? 'stockflow_inventory',
  allowPublicKeyRetrieval: true,
  ssl:
    process.env.DB_SSL === 'true'
      ? { minVersion: 'TLSv1.2' as const, rejectUnauthorized: true }
      : undefined,
};

export const pool: Pool = mysql.createPool({
  ...dbConfig,
  waitForConnections: true,
  connectionLimit: 10,
  timezone: 'Z',
  decimalNumbers: true,
});

/**
 * Acquires a single connection from the pool, forces UTC session time_zone,
 * and runs the callback inside an ACID transaction with automatic deadlock retry.
 */
export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>,
  maxDeadlockRetries = 2,
): Promise<T> {
  let attempt = 0;
  while (true) {
    const conn = await pool.getConnection();
    try {
      await conn.query("SET time_zone = '+00:00'");
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err: unknown) {
      await conn.rollback().catch(() => {});
      const mysqlErr = err as { code?: string; errno?: number };
      if ((mysqlErr.errno === 1213 || mysqlErr.code === 'ER_LOCK_DEADLOCK') && attempt < maxDeadlockRetries) {
        attempt += 1;
        const jitterMs = 20 + Math.floor(Math.random() * 40);
        await new Promise((r) => setTimeout(r, jitterMs));
        continue;
      }
      throw err;
    } finally {
      conn.release();
    }
  }
}
