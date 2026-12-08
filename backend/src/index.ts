import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import { HttpError, asyncHandler } from './http.js';
import { authRouter } from './routes/auth.js';
import { productsRouter } from './routes/products.js';
import { stockRouter } from './routes/stock.js';

const app = express();
const port = Number(process.env.PORT ?? 4000);
const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
});

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) {
        cb(null, true);
      } else {
        cb(new HttpError(403, 'Origin not allowed by CORS'));
      }
    },
  }),
);
app.use(express.json({ limit: '256kb' }));

app.get(
  '/api/health',
  asyncHandler(async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ ok: true, database: 'connected', timestamp: new Date().toISOString() });
    } catch (err) {
      res.status(503).json({
        ok: false,
        database: 'disconnected',
        error: err instanceof Error ? err.message : 'Unknown database error',
      });
    }
  }),
);

app.use('/api', authRouter);
app.use('/api', productsRouter);
app.use('/api', stockRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...err.extra });
    return;
  }
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(port, () => {
  console.log(`StockFlow API listening on http://localhost:${port}`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    pool
      .end()
      .catch(() => {})
      .finally(() => process.exit(0));
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
