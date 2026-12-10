import { Router, type Router as ExpressRouter } from 'express';
import type mysql from 'mysql2/promise';
import {
  AdjustmentSchema,
  ReturnStockSchema,
  StockInSchema,
  StockOutSchema,
  formatUtcForMysql,
  type StockBatchDto,
} from '../shared.js';
import { allocateFifoBatches } from '../fifo.js';
import { pool, withTransaction } from '../db.js';
import { requireAuth } from '../auth.js';
import { HttpError, asyncHandler, toUtcIso } from '../http.js';
import { fetchProductSummary } from '../product-queries.js';

export const stockRouter: ExpressRouter = Router();
stockRouter.use(requireAuth);

const BUSINESS_TZ_OFFSET = process.env.BUSINESS_TZ_OFFSET ?? '+05:00';

interface ProductLockRow extends mysql.RowDataPacket {
  id: number;
  is_active: number;
  selling_price: number | null;
}

interface BatchFifoRow extends mysql.RowDataPacket {
  id: number;
  unit_cost_price: number;
  quantity_remaining: number;
}

interface AllocationRow extends mysql.RowDataPacket {
  batch_id: number;
  quantity_deducted: number;
  unit_cost_price: number;
}

interface MovementRow extends mysql.RowDataPacket {
  id: number;
  product_id: number;
  type: string;
  quantity: number;
  unit_selling_price: number | null;
  total_cost_value: number;
  actor: string;
  note: string | null;
  created_at: Date | string;
}

interface MovementListRow extends mysql.RowDataPacket {
  id: number;
  product_id: number;
  product_name: string;
  product_barcode: string | null;
  type: string;
  quantity: number;
  unit_selling_price: number | null;
  total_cost_value: number;
  reason: string | null;
  actor: string;
  original_movement_id: number | null;
  note: string | null;
  created_at: Date | string;
}

function parseBoundedInt(raw: unknown, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new HttpError(400, 'Invalid numeric query parameter');
  }
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

async function findByIdempotencyKey(
  conn: mysql.PoolConnection,
  idempotencyKey?: string,
): Promise<MovementRow | null> {
  if (!idempotencyKey) return null;
  const [rows] = await conn.query<MovementRow[]>(
    `SELECT id, product_id, type, quantity, unit_selling_price, total_cost_value, actor, note, created_at
     FROM stock_movements WHERE idempotency_key = ? LIMIT 1`,
    [idempotencyKey],
  );
  return rows[0] ?? null;
}

function serializeMovement(m: MovementRow) {
  return {
    id: m.id,
    productId: m.product_id,
    type: m.type,
    quantity: m.quantity,
    unitSellingPrice: m.unit_selling_price === null ? null : Number(m.unit_selling_price),
    totalCostValue: Number(m.total_cost_value),
    actor: m.actor,
    note: m.note,
    createdAt: toUtcIso(m.created_at),
  };
}

/**
 * Runs a transactional stock mutation, treating concurrent ER_DUP_ENTRY on
 * idempotency_key as a safe replay of the original movement.
 */
async function runIdempotentMutation<T extends { deduplicated: boolean; movement: MovementRow }>(
  idempotencyKey: string | undefined,
  fn: (conn: mysql.PoolConnection) => Promise<T>,
): Promise<T> {
  try {
    return await withTransaction(fn);
  } catch (err: unknown) {
    const mysqlErr = err as { code?: string };
    if (mysqlErr.code === 'ER_DUP_ENTRY' && idempotencyKey) {
      const [rows] = await pool.query<MovementRow[]>(
        `SELECT id, product_id, type, quantity, unit_selling_price, total_cost_value, actor, note, created_at
         FROM stock_movements WHERE idempotency_key = ? LIMIT 1`,
        [idempotencyKey],
      );
      if (rows[0]) {
        return { deduplicated: true, movement: rows[0] } as T;
      }
    }
    throw err;
  }
}

stockRouter.post(
  '/stock/in',
  asyncHandler(async (req, res) => {
    const parsed = StockInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid Stock In input' });
      return;
    }

    const data = parsed.data;
    const now = formatUtcForMysql();
    const expiresAtMysql = data.expiresAt ? formatUtcForMysql(new Date(data.expiresAt)) : null;

    const result = await runIdempotentMutation(data.idempotencyKey, async (conn) => {
      const dup = await findByIdempotencyKey(conn, data.idempotencyKey);
      if (dup) {
        return { deduplicated: true, movement: dup, batch: null as StockBatchDto | null };
      }

      const [prodRows] = await conn.query<ProductLockRow[]>(
        'SELECT id, is_active FROM products WHERE id = ? FOR UPDATE',
        [data.productId],
      );
      const prod = prodRows[0];
      if (!prod || !prod.is_active) {
        throw new HttpError(404, 'Product not found or archived');
      }

      const [batchRes] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO stock_batches (product_id, unit_cost_price, quantity_initial, quantity_remaining, supplier_note, expires_at, received_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          data.productId,
          data.unitCostPrice,
          data.quantity,
          data.quantity,
          data.supplierNote ?? null,
          expiresAtMysql,
          now,
        ],
      );

      const totalCost = Number((data.quantity * data.unitCostPrice).toFixed(2));
      const [movRes] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO stock_movements (product_id, type, quantity, total_cost_value, actor, idempotency_key, note, created_at)
         VALUES (?, 'STOCK_IN', ?, ?, ?, ?, ?, ?)`,
        [
          data.productId,
          data.quantity,
          totalCost,
          req.admin!.email,
          data.idempotencyKey ?? null,
          data.supplierNote ?? null,
          now,
        ],
      );

      await conn.query(
        `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
         VALUES (?, ?, ?, ?)`,
        [movRes.insertId, batchRes.insertId, data.quantity, data.unitCostPrice],
      );

      const batch: StockBatchDto = {
        id: batchRes.insertId,
        productId: data.productId,
        unitCostPrice: data.unitCostPrice,
        quantityInitial: data.quantity,
        quantityRemaining: data.quantity,
        supplierNote: data.supplierNote ?? null,
        expiresAt: data.expiresAt ?? null,
        receivedAt: new Date(`${now.replace(' ', 'T')}Z`).toISOString(),
      };

      return {
        deduplicated: false,
        movement: {
          id: movRes.insertId,
          product_id: data.productId,
          type: 'STOCK_IN',
          quantity: data.quantity,
          unit_selling_price: null,
          total_cost_value: totalCost,
          actor: req.admin!.email,
          note: data.supplierNote ?? null,
          created_at: now,
        } as MovementRow,
        batch,
      };
    });

    const product = await fetchProductSummary(data.productId);
    res.status(result.deduplicated ? 200 : 201).json({
      deduplicated: result.deduplicated,
      movement: serializeMovement(result.movement),
      batch: result.batch ?? null,
      product,
    });
  }),
);

stockRouter.post(
  '/stock/out',
  asyncHandler(async (req, res) => {
    const parsed = StockOutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid Stock Out input' });
      return;
    }

    const data = parsed.data;
    const now = formatUtcForMysql();

    const result = await runIdempotentMutation(data.idempotencyKey, async (conn) => {
      const dup = await findByIdempotencyKey(conn, data.idempotencyKey);
      if (dup) return { deduplicated: true, movement: dup };

      const [prodRows] = await conn.query<ProductLockRow[]>(
        'SELECT id, is_active, selling_price FROM products WHERE id = ? FOR UPDATE',
        [data.productId],
      );
      const prod = prodRows[0];
      if (!prod || !prod.is_active) {
        throw new HttpError(404, 'Product not found or archived');
      }

      const batchQuery = data.batchId
        ? 'SELECT id, unit_cost_price, quantity_remaining FROM stock_batches WHERE product_id = ? AND id = ? AND quantity_remaining > 0 FOR UPDATE'
        : 'SELECT id, unit_cost_price, quantity_remaining FROM stock_batches WHERE product_id = ? AND quantity_remaining > 0 ORDER BY received_at ASC, id ASC FOR UPDATE';
      const batchParams = data.batchId ? [data.productId, data.batchId] : [data.productId];

      const [batchRows] = await conn.query<BatchFifoRow[]>(batchQuery, batchParams);
      const plan = allocateFifoBatches(
        batchRows.map((b) => ({
          id: b.id,
          unitCostPrice: Number(b.unit_cost_price),
          quantityRemaining: b.quantity_remaining,
        })),
        data.quantity,
      );

      if (!plan.ok) {
        throw new HttpError(
          409,
          plan.availableQuantity === 0
            ? 'Out of stock'
            : `Only ${plan.availableQuantity} left in stock`,
          { availableQuantity: plan.availableQuantity },
        );
      }

      for (const alloc of plan.allocations) {
        const [upd] = await conn.query<mysql.ResultSetHeader>(
          'UPDATE stock_batches SET quantity_remaining = quantity_remaining - ? WHERE id = ? AND quantity_remaining >= ?',
          [alloc.quantityDeducted, alloc.batchId, alloc.quantityDeducted],
        );
        if (upd.affectedRows !== 1) {
          throw new HttpError(409, 'Concurrent stock update detected; please retry');
        }
      }

      const effectiveSellingPrice =
        data.unitSellingPrice !== undefined
          ? data.unitSellingPrice
          : prod.selling_price === null
            ? null
            : Number(prod.selling_price);

      const [movRes] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO stock_movements (product_id, type, quantity, unit_selling_price, total_cost_value, actor, idempotency_key, note, created_at)
         VALUES (?, 'STOCK_OUT', ?, ?, ?, ?, ?, ?, ?)`,
        [
          data.productId,
          data.quantity,
          effectiveSellingPrice,
          plan.totalCostValue,
          req.admin!.email,
          data.idempotencyKey ?? null,
          data.note ?? null,
          now,
        ],
      );

      for (const alloc of plan.allocations) {
        await conn.query(
          `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
           VALUES (?, ?, ?, ?)`,
          [movRes.insertId, alloc.batchId, alloc.quantityDeducted, alloc.unitCostPrice],
        );
      }

      return {
        deduplicated: false,
        movement: {
          id: movRes.insertId,
          product_id: data.productId,
          type: 'STOCK_OUT',
          quantity: data.quantity,
          unit_selling_price: effectiveSellingPrice,
          total_cost_value: plan.totalCostValue,
          actor: req.admin!.email,
          note: data.note ?? null,
          created_at: now,
        } as MovementRow,
      };
    });

    const product = await fetchProductSummary(data.productId);
    res.status(result.deduplicated ? 200 : 201).json({
      deduplicated: result.deduplicated,
      movement: serializeMovement(result.movement),
      product,
    });
  }),
);

stockRouter.post(
  '/stock/return',
  asyncHandler(async (req, res) => {
    const parsed = ReturnStockSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid Return input' });
      return;
    }

    const data = parsed.data;
    const now = formatUtcForMysql();

    const result = await runIdempotentMutation(data.idempotencyKey, async (conn) => {
      const dup = await findByIdempotencyKey(conn, data.idempotencyKey);
      if (dup) return { deduplicated: true, movement: dup };

      const [origRows] = await conn.query<MovementRow[]>(
        `SELECT id, product_id, type, quantity, unit_selling_price, total_cost_value
         FROM stock_movements WHERE id = ? AND type = 'STOCK_OUT' LIMIT 1`,
        [data.originalMovementId],
      );
      const orig = origRows[0];
      if (!orig) {
        throw new HttpError(404, 'Original Stock Out movement not found');
      }

      await conn.query('SELECT id FROM products WHERE id = ? FOR UPDATE', [orig.product_id]);

      const [retSumRows] = await conn.query<mysql.RowDataPacket[]>(
        `SELECT COALESCE(SUM(quantity), 0) AS returned_qty
         FROM stock_movements WHERE original_movement_id = ? AND type = 'RETURN'`,
        [orig.id],
      );
      const alreadyReturned = Number(retSumRows[0]?.returned_qty ?? 0);
      const maxReturnable = orig.quantity - alreadyReturned;
      if (data.quantity > maxReturnable) {
        throw new HttpError(409, `Only ${maxReturnable} units can be returned from this movement`, {
          maxReturnable,
        });
      }

      const [allocRows] = await conn.query<AllocationRow[]>(
        `SELECT batch_id, quantity_deducted, unit_cost_price
         FROM movement_batch_allocations
         WHERE movement_id = ?
         ORDER BY id DESC`,
        [orig.id],
      );

      const [priorReturnAllocs] = await conn.query<mysql.RowDataPacket[]>(
        `SELECT mba.batch_id, COALESCE(SUM(mba.quantity_deducted), 0) AS returned_qty
         FROM movement_batch_allocations mba
         INNER JOIN stock_movements sm ON sm.id = mba.movement_id
         WHERE sm.original_movement_id = ? AND sm.type = 'RETURN'
         GROUP BY mba.batch_id`,
        [orig.id],
      );
      const returnedByBatch = new Map<number, number>();
      for (const row of priorReturnAllocs) {
        returnedByBatch.set(Number(row.batch_id), Number(row.returned_qty ?? 0));
      }

      let remainingToRestore = data.quantity;
      let totalRestoredCost = 0;
      const restoredAllocs: AllocationRow[] = [];

      for (const alloc of allocRows) {
        if (remainingToRestore <= 0) break;
        const alreadyRestoredForBatch = returnedByBatch.get(alloc.batch_id) ?? 0;
        const batchReturnable = Math.max(0, alloc.quantity_deducted - alreadyRestoredForBatch);
        if (batchReturnable <= 0) continue;

        const restoreQty = Math.min(batchReturnable, remainingToRestore);
        await conn.query(
          'UPDATE stock_batches SET quantity_remaining = quantity_remaining + ? WHERE id = ?',
          [restoreQty, alloc.batch_id],
        );
        restoredAllocs.push({
          batch_id: alloc.batch_id,
          quantity_deducted: restoreQty,
          unit_cost_price: Number(alloc.unit_cost_price),
        } as AllocationRow);
        totalRestoredCost += restoreQty * Number(alloc.unit_cost_price);
        remainingToRestore -= restoreQty;
      }

      const [movRes] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO stock_movements (product_id, type, quantity, unit_selling_price, total_cost_value, actor, original_movement_id, idempotency_key, note, created_at)
         VALUES (?, 'RETURN', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orig.product_id,
          data.quantity,
          orig.unit_selling_price,
          Number(totalRestoredCost.toFixed(2)),
          req.admin!.email,
          orig.id,
          data.idempotencyKey ?? null,
          data.note ?? 'Customer return / undo',
          now,
        ],
      );

      for (const ra of restoredAllocs) {
        await conn.query(
          `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
           VALUES (?, ?, ?, ?)`,
          [movRes.insertId, ra.batch_id, ra.quantity_deducted, ra.unit_cost_price],
        );
      }

      return {
        deduplicated: false,
        movement: {
          id: movRes.insertId,
          product_id: orig.product_id,
          type: 'RETURN',
          quantity: data.quantity,
          unit_selling_price: orig.unit_selling_price,
          total_cost_value: Number(totalRestoredCost.toFixed(2)),
          actor: req.admin!.email,
          note: data.note ?? 'Customer return / undo',
          created_at: now,
        } as MovementRow,
      };
    });

    const product = await fetchProductSummary(result.movement.product_id);
    res.status(result.deduplicated ? 200 : 201).json({
      deduplicated: result.deduplicated,
      movement: serializeMovement(result.movement),
      product,
    });
  }),
);

stockRouter.post(
  '/stock/adjust',
  asyncHandler(async (req, res) => {
    const parsed = AdjustmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid Adjustment input' });
      return;
    }

    const data = parsed.data;
    const now = formatUtcForMysql();

    const result = await runIdempotentMutation(data.idempotencyKey, async (conn) => {
      const dup = await findByIdempotencyKey(conn, data.idempotencyKey);
      if (dup) return { deduplicated: true, movement: dup };

      const [prodRows] = await conn.query<ProductLockRow[]>(
        'SELECT id, is_active, selling_price FROM products WHERE id = ? FOR UPDATE',
        [data.productId],
      );
      if (!prodRows[0] || !prodRows[0].is_active) {
        throw new HttpError(404, 'Product not found or archived');
      }

      if (data.direction === 'OUT') {
        const batchQuery = data.batchId
          ? 'SELECT id, unit_cost_price, quantity_remaining FROM stock_batches WHERE product_id = ? AND id = ? AND quantity_remaining > 0 FOR UPDATE'
          : 'SELECT id, unit_cost_price, quantity_remaining FROM stock_batches WHERE product_id = ? AND quantity_remaining > 0 ORDER BY received_at ASC, id ASC FOR UPDATE';
        const batchParams = data.batchId ? [data.productId, data.batchId] : [data.productId];
        const [batchRows] = await conn.query<BatchFifoRow[]>(batchQuery, batchParams);

        const plan = allocateFifoBatches(
          batchRows.map((b) => ({
            id: b.id,
            unitCostPrice: Number(b.unit_cost_price),
            quantityRemaining: b.quantity_remaining,
          })),
          data.quantity,
        );
        if (!plan.ok) {
          throw new HttpError(409, `Only ${plan.availableQuantity} available to adjust out`, {
            availableQuantity: plan.availableQuantity,
          });
        }

        for (const alloc of plan.allocations) {
          const [upd] = await conn.query<mysql.ResultSetHeader>(
            'UPDATE stock_batches SET quantity_remaining = quantity_remaining - ? WHERE id = ? AND quantity_remaining >= ?',
            [alloc.quantityDeducted, alloc.batchId, alloc.quantityDeducted],
          );
          if (upd.affectedRows !== 1) {
            throw new HttpError(409, 'Concurrent stock update detected; please retry');
          }
        }

        const [movRes] = await conn.query<mysql.ResultSetHeader>(
          `INSERT INTO stock_movements (product_id, type, quantity, total_cost_value, reason, actor, idempotency_key, note, created_at)
           VALUES (?, 'ADJUSTMENT_OUT', ?, ?, ?, ?, ?, ?, ?)`,
          [
            data.productId,
            data.quantity,
            plan.totalCostValue,
            data.reason,
            req.admin!.email,
            data.idempotencyKey ?? null,
            data.note ?? null,
            now,
          ],
        );

        for (const alloc of plan.allocations) {
          await conn.query(
            `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
             VALUES (?, ?, ?, ?)`,
            [movRes.insertId, alloc.batchId, alloc.quantityDeducted, alloc.unitCostPrice],
          );
        }

        return {
          deduplicated: false,
          movement: {
            id: movRes.insertId,
            product_id: data.productId,
            type: 'ADJUSTMENT_OUT',
            quantity: data.quantity,
            unit_selling_price: null,
            total_cost_value: plan.totalCostValue,
            actor: req.admin!.email,
            note: data.note ?? null,
            created_at: now,
          } as MovementRow,
        };
      }

      const unitCost = data.unitCostPrice!;
      const [batchRes] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO stock_batches (product_id, unit_cost_price, quantity_initial, quantity_remaining, supplier_note, received_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [data.productId, unitCost, data.quantity, data.quantity, `Adjustment: ${data.reason}`, now],
      );

      const totalCost = Number((data.quantity * unitCost).toFixed(2));
      const [movRes] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO stock_movements (product_id, type, quantity, total_cost_value, reason, actor, idempotency_key, note, created_at)
         VALUES (?, 'ADJUSTMENT_IN', ?, ?, ?, ?, ?, ?, ?)`,
        [
          data.productId,
          data.quantity,
          totalCost,
          data.reason,
          req.admin!.email,
          data.idempotencyKey ?? null,
          data.note ?? null,
          now,
        ],
      );

      await conn.query(
        `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
         VALUES (?, ?, ?, ?)`,
        [movRes.insertId, batchRes.insertId, data.quantity, unitCost],
      );

      return {
        deduplicated: false,
        movement: {
          id: movRes.insertId,
          product_id: data.productId,
          type: 'ADJUSTMENT_IN',
          quantity: data.quantity,
          unit_selling_price: null,
          total_cost_value: totalCost,
          actor: req.admin!.email,
          note: data.note ?? null,
          created_at: now,
        } as MovementRow,
      };
    });

    const product = await fetchProductSummary(data.productId);
    res.status(result.deduplicated ? 200 : 201).json({
      deduplicated: result.deduplicated,
      movement: serializeMovement(result.movement),
      product,
    });
  }),
);

stockRouter.get(
  '/movements',
  asyncHandler(async (req, res) => {
    const typeFilter = typeof req.query.type === 'string' ? req.query.type.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const limit = parseBoundedInt(req.query.limit, 50, 1, 200);
    const offset = parseBoundedInt(req.query.offset, 0, 0, 100_000);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (typeFilter && typeFilter !== 'ALL') {
      conditions.push('m.type = ?');
      params.push(typeFilter);
    }
    if (search) {
      conditions.push('(p.name LIKE ? OR p.barcode LIKE ? OR m.actor LIKE ? OR m.note LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query<MovementListRow[]>(
      `SELECT
         m.id, m.product_id, p.name AS product_name, p.barcode AS product_barcode,
         m.type, m.quantity, m.unit_selling_price, m.total_cost_value,
         m.reason, m.actor, m.original_movement_id, m.note, m.created_at
       FROM stock_movements m
       INNER JOIN products p ON p.id = m.product_id
       ${whereClause}
       ORDER BY m.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    res.json({
      movements: rows.map((r) => ({
        id: r.id,
        productId: r.product_id,
        productName: r.product_name,
        productBarcode: r.product_barcode,
        type: r.type,
        quantity: r.quantity,
        unitSellingPrice: r.unit_selling_price === null ? null : Number(r.unit_selling_price),
        totalCostValue: Number(r.total_cost_value),
        reason: r.reason,
        actor: r.actor,
        originalMovementId: r.original_movement_id,
        note: r.note,
        createdAt: toUtcIso(r.created_at),
      })),
    });
  }),
);

stockRouter.get(
  '/analytics',
  asyncHandler(async (_req, res) => {
    const [todayRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT
         COALESCE(SUM(CASE WHEN type IN ('STOCK_IN', 'RETURN', 'ADJUSTMENT_IN') THEN quantity ELSE 0 END), 0) AS in_units,
         COALESCE(SUM(CASE WHEN type IN ('STOCK_OUT', 'ADJUSTMENT_OUT') THEN quantity ELSE 0 END), 0) AS out_units,
         COALESCE(SUM(
           CASE
             WHEN type = 'STOCK_OUT' AND unit_selling_price IS NOT NULL THEN quantity * unit_selling_price
             WHEN type = 'RETURN' AND unit_selling_price IS NOT NULL THEN -(quantity * unit_selling_price)
             ELSE 0
           END
         ), 0) AS net_revenue,
         COALESCE(SUM(
           CASE
             WHEN type = 'STOCK_OUT' AND unit_selling_price IS NOT NULL THEN total_cost_value
             WHEN type = 'RETURN' AND unit_selling_price IS NOT NULL THEN -total_cost_value
             ELSE 0
           END
         ), 0) AS net_cogs
       FROM stock_movements
       WHERE DATE(CONVERT_TZ(created_at, '+00:00', ?)) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', ?))`,
      [BUSINESS_TZ_OFFSET, BUSINESS_TZ_OFFSET],
    );

    const [dailyRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT
         DATE(CONVERT_TZ(created_at, '+00:00', ?)) AS day,
         COALESCE(SUM(CASE WHEN type IN ('STOCK_IN', 'RETURN', 'ADJUSTMENT_IN') THEN quantity ELSE 0 END), 0) AS in_units,
         COALESCE(SUM(CASE WHEN type IN ('STOCK_OUT', 'ADJUSTMENT_OUT') THEN quantity ELSE 0 END), 0) AS out_units
       FROM stock_movements
       WHERE DATE(CONVERT_TZ(created_at, '+00:00', ?)) >= DATE_SUB(DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', ?)), INTERVAL 6 DAY)
       GROUP BY day
       ORDER BY day ASC`,
      [BUSINESS_TZ_OFFSET, BUSINESS_TZ_OFFSET, BUSINESS_TZ_OFFSET],
    );

    const today = (todayRows[0] ?? {}) as Record<string, unknown>;
    const revenue = Number(today.net_revenue ?? 0);
    const cogs = Number(today.net_cogs ?? 0);

    res.json({
      today: {
        inUnits: Number(today.in_units ?? 0),
        outUnits: Number(today.out_units ?? 0),
        revenue: Number(revenue.toFixed(2)),
        grossProfit: Number((revenue - cogs).toFixed(2)),
      },
      dailySeries: dailyRows.map((r) => ({
        day: r.day instanceof Date ? r.day.toISOString().slice(0, 10) : String(r.day),
        inUnits: Number(r.in_units ?? 0),
        outUnits: Number(r.out_units ?? 0),
      })),
    });
  }),
);
