import { Router, type Router as ExpressRouter } from 'express';
import type mysql from 'mysql2/promise';
import {
  ChangePasswordSchema,
  CreateAdminSchema,
  LoginSchema,
  UpdateAdminStatusSchema,
  formatUtcForMysql,
} from '../shared.js';
import { pool } from '../db.js';
import { hashPassword, requireAuth, signToken, verifyPassword } from '../auth.js';
import { asyncHandler, toUtcIso } from '../http.js';

export const authRouter: ExpressRouter = Router();

interface AdminRow extends mysql.RowDataPacket {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  is_active: number;
  created_at: Date | string;
}

// Simple in-memory login rate limiter (15 attempts / 15 min per IP)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 15;

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  if (loginAttempts.size > 500) {
    for (const [key, val] of loginAttempts.entries()) {
      if (val.resetAt <= now) loginAttempts.delete(key);
    }
  }
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) return false;
  entry.count += 1;
  return true;
}

authRouter.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const ip = req.ip ?? 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes.' });
      return;
    }

    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login input' });
      return;
    }

    const { email, password } = parsed.data;
    const [rows] = await pool.query<AdminRow[]>(
      'SELECT id, name, email, password_hash, is_active, created_at FROM admins WHERE email = ? LIMIT 1',
      [email],
    );

    const admin = rows[0];
    if (!admin || !admin.is_active || !(await verifyPassword(password, admin.password_hash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    loginAttempts.delete(ip);
    const token = signToken({ id: admin.id, email: admin.email, name: admin.name });
    res.json({
      token,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        isActive: Boolean(admin.is_active),
        createdAt: toUtcIso(admin.created_at),
      },
    });
  }),
);

authRouter.get(
  '/auth/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const [rows] = await pool.query<AdminRow[]>(
      'SELECT id, name, email, is_active, created_at FROM admins WHERE id = ? AND is_active = TRUE LIMIT 1',
      [req.admin!.id],
    );
    const admin = rows[0];
    if (!admin) {
      res.status(401).json({ error: 'Admin account not found or inactive' });
      return;
    }
    res.json({
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        isActive: Boolean(admin.is_active),
        createdAt: toUtcIso(admin.created_at),
      },
    });
  }),
);

authRouter.post(
  '/auth/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = ChangePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password input' });
      return;
    }

    const [rows] = await pool.query<AdminRow[]>(
      'SELECT id, password_hash FROM admins WHERE id = ? LIMIT 1',
      [req.admin!.id],
    );
    const admin = rows[0];
    if (!admin || !(await verifyPassword(parsed.data.currentPassword, admin.password_hash))) {
      res.status(401).json({ error: 'Current password is incorrect' });
      return;
    }

    const newHash = await hashPassword(parsed.data.newPassword);
    await pool.query('UPDATE admins SET password_hash = ? WHERE id = ?', [newHash, admin.id]);
    res.json({ ok: true });
  }),
);

authRouter.get(
  '/admins',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const [rows] = await pool.query<AdminRow[]>(
      'SELECT id, name, email, is_active, created_at FROM admins ORDER BY id ASC',
    );
    res.json({
      admins: rows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        isActive: Boolean(r.is_active),
        createdAt: toUtcIso(r.created_at),
      })),
    });
  }),
);

authRouter.post(
  '/admins',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = CreateAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid admin data' });
      return;
    }

    const { name, email, password } = parsed.data;
    const now = formatUtcForMysql();
    const passwordHash = await hashPassword(password);

    try {
      const [result] = await pool.query<mysql.ResultSetHeader>(
        'INSERT INTO admins (name, email, password_hash, is_active, created_at) VALUES (?, ?, ?, TRUE, ?)',
        [name, email, passwordHash, now],
      );
      res.status(201).json({
        admin: {
          id: result.insertId,
          name,
          email,
          isActive: true,
          createdAt: new Date(`${now.replace(' ', 'T')}Z`).toISOString(),
        },
      });
    } catch (err: unknown) {
      const mysqlErr = err as { code?: string };
      if (mysqlErr.code === 'ER_DUP_ENTRY') {
        res.status(409).json({ error: 'An admin with this email already exists' });
        return;
      }
      throw err;
    }
  }),
);

authRouter.patch(
  '/admins/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Invalid admin ID' });
      return;
    }

    const parsed = UpdateAdminStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status update' });
      return;
    }

    if (targetId === req.admin!.id && !parsed.data.isActive) {
      res.status(400).json({ error: 'You cannot deactivate your own account' });
      return;
    }

    const [result] = await pool.query<mysql.ResultSetHeader>(
      'UPDATE admins SET is_active = ? WHERE id = ?',
      [parsed.data.isActive, targetId],
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ error: 'Admin not found' });
      return;
    }

    res.json({ ok: true, id: targetId, isActive: parsed.data.isActive });
  }),
);
