import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { NextFunction, Request, Response } from 'express';
import type mysql from 'mysql2/promise';
import { pool } from './db.js';

const scryptAsync = promisify(crypto.scrypt);

const rawSecret = process.env.AUTH_SECRET;
if (process.env.NODE_ENV === 'production' && (!rawSecret || rawSecret.length < 16)) {
  throw new Error('AUTH_SECRET must be set to at least 16 characters in production');
}
const AUTH_SECRET = rawSecret && rawSecret.length >= 16
  ? rawSecret
  : 'stockflow-dev-secret-change-in-prod';

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface AuthAdminPayload {
  id: number;
  email: string;
  name: string;
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AuthAdminPayload;
    }
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = (await scryptAsync(password, salt, 64)) as Buffer;
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signToken(admin: { id: number; email: string; name: string }): string {
  const payload: AuthAdminPayload = {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): AuthAdminPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthAdminPayload;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }

  try {
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT id, email, name, is_active FROM admins WHERE id = ? LIMIT 1',
      [payload.id],
    );
    const admin = rows[0];
    if (!admin || !admin.is_active) {
      res.status(401).json({ error: 'Admin account is inactive or missing' });
      return;
    }
    req.admin = {
      id: Number(admin.id),
      email: String(admin.email),
      name: String(admin.name),
      exp: payload.exp,
    };
    next();
  } catch (err) {
    next(err);
  }
}
