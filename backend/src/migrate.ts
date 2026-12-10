import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { formatUtcForMysql } from './shared.js';
import { hashPassword } from './auth.js';
import { dbConfig } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, '../migrations');

async function migrate(): Promise<void> {
  const adminConn = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    allowPublicKeyRetrieval: dbConfig.allowPublicKeyRetrieval,
    ssl: dbConfig.ssl,
    multipleStatements: true,
  });

  try {
    await adminConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await adminConn.query(`USE \`${dbConfig.database}\``);
    await adminConn.query("SET time_zone = '+00:00'");

    const files = (await fs.readdir(migrationsDir))
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const [existingTable] = await adminConn.query<mysql.RowDataPacket[]>(
        "SHOW TABLES LIKE 'schema_migrations'",
      );

      let alreadyApplied = false;
      if (existingTable.length > 0) {
        const [rows] = await adminConn.query<mysql.RowDataPacket[]>(
          'SELECT id FROM schema_migrations WHERE filename = ?',
          [file],
        );
        alreadyApplied = rows.length > 0;
      }

      if (alreadyApplied) {
        console.log(`Skipping already applied migration: ${file}`);
        continue;
      }

      const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
      const statements = sql
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('--'))
        .join('\n')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const stmt of statements) {
        await adminConn.query(stmt);
      }
      await adminConn.query(
        'INSERT INTO schema_migrations (filename, applied_at) VALUES (?, ?)',
        [file, formatUtcForMysql()],
      );
      console.log(`Applied migration: ${file}`);
    }

    // Seed default admin if none exists
    const [adminTable] = await adminConn.query<mysql.RowDataPacket[]>("SHOW TABLES LIKE 'admins'");
    if (adminTable.length > 0) {
      const [adminRows] = await adminConn.query<mysql.RowDataPacket[]>(
        'SELECT COUNT(*) AS cnt FROM admins',
      );
      if (Number(adminRows[0]?.cnt ?? 0) === 0) {
        const seedEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@gmail.com';
        const seedPassword = process.env.SEED_ADMIN_PASSWORD ?? 'admin123';
        const now = formatUtcForMysql();
        const passwordHash = await hashPassword(seedPassword);
        await adminConn.query(
          'INSERT INTO admins (name, email, password_hash, is_active, created_at) VALUES (?, ?, ?, TRUE, ?)',
          ['Admin', seedEmail, passwordHash, now],
        );
        console.log(`Seeded default admin: ${seedEmail}`);
      }
    }
  } finally {
    await adminConn.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
