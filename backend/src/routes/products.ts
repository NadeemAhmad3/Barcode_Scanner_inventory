import crypto from 'node:crypto';
import { Router, type Router as ExpressRouter } from 'express';
import type mysql from 'mysql2/promise';
import { z } from 'zod';
import {
  CreateProductSchema,
  UpdateProductSchema,
  formatUtcForMysql,
  normalizeBarcode,
} from '../shared.js';
import {
  buildReferenceCsvTemplate,
  parseAndValidateProductCsv,
  type CsvRowError,
} from '../csv.js';
import { pool, withTransaction } from '../db.js';
import { requireAuth } from '../auth.js';
import { HttpError, asyncHandler } from '../http.js';
import {
  PRODUCT_SUMMARY_SQL,
  fetchProductSummary,
  mapBatchDto,
  mapProductSummary,
  type BatchRow,
  type ProductAggregateRow,
} from '../product-queries.js';

export const productsRouter: ExpressRouter = Router();
productsRouter.use(requireAuth);

productsRouter.get(
  '/products',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const size = typeof req.query.size === 'string' ? req.query.size.trim() : '';
    const location = typeof req.query.location === 'string' ? req.query.location.trim() : '';
    const includeInactive = req.query.includeInactive === 'true';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!includeInactive) {
      conditions.push('p.is_active = TRUE');
    }
    if (size && size !== 'ALL') {
      conditions.push('p.size = ?');
      params.push(size);
    }
    if (location && location !== 'ALL') {
      conditions.push('p.location = ?');
      params.push(location);
    }
    if (search) {
      conditions.push(
        '(p.name LIKE ? OR p.barcode LIKE ? OR p.size LIKE ? OR p.color LIKE ? OR p.location LIKE ?)',
      );
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `${PRODUCT_SUMMARY_SQL} ${whereClause} GROUP BY p.id ORDER BY p.name ASC`;

    const [rows] = await pool.query<ProductAggregateRow[]>(sql, params);
    res.json({ products: rows.map(mapProductSummary) });
  }),
);

productsRouter.get(
  '/products/by-barcode/:barcode',
  asyncHandler(async (req, res) => {
    const rawBarcode = Array.isArray(req.params.barcode)
      ? req.params.barcode[0]
      : req.params.barcode;
    const normalized = normalizeBarcode(rawBarcode ?? '');
    if (!normalized) {
      res.status(400).json({ error: 'Barcode is required' });
      return;
    }

    const [rows] = await pool.query<ProductAggregateRow[]>(
      `${PRODUCT_SUMMARY_SQL} WHERE p.barcode = ? AND p.is_active = TRUE GROUP BY p.id LIMIT 1`,
      [normalized],
    );
    const productRow = rows[0];
    if (!productRow) {
      res.status(404).json({ error: 'Product not found for this barcode', barcode: normalized });
      return;
    }

    const [batches] = await pool.query<BatchRow[]>(
      `SELECT id, product_id, unit_cost_price, quantity_initial, quantity_remaining, supplier_note, expires_at, received_at
       FROM stock_batches
       WHERE product_id = ? AND quantity_remaining > 0
       ORDER BY received_at ASC, id ASC`,
      [productRow.id],
    );

    res.json({
      product: mapProductSummary(productRow),
      batches: batches.map(mapBatchDto),
    });
  }),
);

productsRouter.get(
  '/products/:id/batches',
  asyncHandler(async (req, res) => {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID' });
      return;
    }

    const includeEmpty = req.query.includeEmpty === 'true';
    const filter = includeEmpty ? '' : 'AND quantity_remaining > 0';

    const [rows] = await pool.query<BatchRow[]>(
      `SELECT id, product_id, unit_cost_price, quantity_initial, quantity_remaining, supplier_note, expires_at, received_at
       FROM stock_batches
       WHERE product_id = ? ${filter}
       ORDER BY received_at ASC, id ASC`,
      [productId],
    );

    res.json({ batches: rows.map(mapBatchDto) });
  }),
);

productsRouter.post(
  '/products',
  asyncHandler(async (req, res) => {
    const parsed = CreateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product input' });
      return;
    }

    const data = parsed.data;
    const isAutoBarcode = !data.barcode && data.generateInternalBarcode;
    const maxAttempts = isAutoBarcode ? 5 : 1;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const barcode = data.barcode
        ? data.barcode
        : data.generateInternalBarcode
          ? `INT-${crypto.randomInt(10000000, 99999999)}`
          : null;
      const now = formatUtcForMysql();

      try {
        const result = await withTransaction(async (conn) => {
          if (data.idempotencyKey) {
            const [existing] = await conn.query<mysql.RowDataPacket[]>(
              'SELECT product_id FROM stock_movements WHERE idempotency_key = ? LIMIT 1',
              [data.idempotencyKey],
            );
            if (existing[0]) {
              return { deduplicated: true, productId: Number(existing[0].product_id) };
            }
          }

          const sizeVal = data.size?.trim() ? data.size.trim() : null;
          const colorVal = data.color?.trim() ? data.color.trim() : null;
          const locationVal = data.location?.trim() ? data.location.trim() : null;

          const [prodResult] = await conn.query<mysql.ResultSetHeader>(
            `INSERT INTO products (barcode, name, size, color, location, low_stock_threshold, selling_price, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?)`,
            [
              barcode,
              data.name,
              sizeVal,
              colorVal,
              locationVal,
              data.lowStockThreshold,
              data.sellingPrice ?? null,
              now,
              now,
            ],
          );
          const newProductId = prodResult.insertId;

          if (data.openingQuantity > 0) {
            const [batchResult] = await conn.query<mysql.ResultSetHeader>(
              `INSERT INTO stock_batches (product_id, unit_cost_price, quantity_initial, quantity_remaining, supplier_note, received_at)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [
                newProductId,
                data.openingUnitCostPrice,
                data.openingQuantity,
                data.openingQuantity,
                data.supplierNote ?? 'Opening stock',
                now,
              ],
            );

            const totalCost = Number((data.openingQuantity * data.openingUnitCostPrice).toFixed(2));
            const [movResult] = await conn.query<mysql.ResultSetHeader>(
              `INSERT INTO stock_movements (product_id, type, quantity, total_cost_value, actor, idempotency_key, note, created_at)
               VALUES (?, 'STOCK_IN', ?, ?, ?, ?, ?, ?)`,
              [
                newProductId,
                data.openingQuantity,
                totalCost,
                req.admin!.email,
                data.idempotencyKey ?? null,
                data.supplierNote ?? 'Opening stock',
                now,
              ],
            );

            await conn.query(
              `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
               VALUES (?, ?, ?, ?)`,
              [
                movResult.insertId,
                batchResult.insertId,
                data.openingQuantity,
                data.openingUnitCostPrice,
              ],
            );
          }

          return { deduplicated: false, productId: newProductId };
        });

        const product = await fetchProductSummary(result.productId);
        res.status(result.deduplicated ? 200 : 201).json({ product });
        return;
      } catch (err: unknown) {
        const mysqlErr = err as { code?: string };
        if (mysqlErr.code === 'ER_DUP_ENTRY') {
          if (isAutoBarcode && attempt < maxAttempts - 1) {
            continue;
          }
          throw new HttpError(409, 'A product with this barcode already exists');
        }
        throw err;
      }
    }
  }),
);

productsRouter.patch(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product ID' });
      return;
    }

    const parsed = UpdateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update input' });
      return;
    }

    await withTransaction(async (conn) => {
      const [prodRows] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT id FROM products WHERE id = ? FOR UPDATE',
        [productId],
      );
      if (!prodRows[0]) {
        throw new HttpError(404, 'Product not found');
      }

      if (parsed.data.isActive === false) {
        const [qtyRows] = await conn.query<mysql.RowDataPacket[]>(
          'SELECT COALESCE(SUM(quantity_remaining), 0) AS qty FROM stock_batches WHERE product_id = ?',
          [productId],
        );
        const remaining = Number(qtyRows[0]?.qty ?? 0);
        if (remaining > 0) {
          throw new HttpError(
            409,
            `Cannot archive product with ${remaining} units in stock. Adjust stock to 0 first.`,
          );
        }
      }

      const updates: string[] = [];
      const params: unknown[] = [];

      if (parsed.data.name !== undefined) {
        updates.push('name = ?');
        params.push(parsed.data.name);
      }
      if (parsed.data.size !== undefined) {
        updates.push('size = ?');
        params.push(parsed.data.size?.trim() ? parsed.data.size.trim() : null);
      }
      if (parsed.data.color !== undefined) {
        updates.push('color = ?');
        params.push(parsed.data.color?.trim() ? parsed.data.color.trim() : null);
      }
      if (parsed.data.location !== undefined) {
        updates.push('location = ?');
        params.push(parsed.data.location?.trim() ? parsed.data.location.trim() : null);
      }
      if (parsed.data.lowStockThreshold !== undefined) {
        updates.push('low_stock_threshold = ?');
        params.push(parsed.data.lowStockThreshold);
      }
      if (parsed.data.sellingPrice !== undefined) {
        updates.push('selling_price = ?');
        params.push(parsed.data.sellingPrice);
      }
      if (parsed.data.isActive !== undefined) {
        updates.push('is_active = ?');
        params.push(parsed.data.isActive);
      }

      if (updates.length === 0) {
        throw new HttpError(400, 'No fields to update');
      }

      updates.push('updated_at = ?');
      params.push(formatUtcForMysql(), productId);

      await conn.query(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`, params);
    });

    const product = await fetchProductSummary(productId);
    res.json({ product });
  }),
);

const ImportCsvRequestSchema = z.object({
  csv: z.string().min(1, 'CSV content is required'),
  dryRun: z.boolean().optional().default(false),
  idempotencyKey: z.string().uuid().optional(),
});

interface ExistingBarcodeRow extends mysql.RowDataPacket {
  id: number;
  barcode: string;
  name: string;
  is_active: number;
}

async function insertCsvStockBatch(
  conn: mysql.PoolConnection,
  opts: {
    productId: number;
    quantity: number;
    unitCostPrice: number;
    supplierNote: string;
    actor: string;
    idempotencyKey: string | null;
    now: string;
  },
): Promise<void> {
  const [batchResult] = await conn.query<mysql.ResultSetHeader>(
    `INSERT INTO stock_batches (product_id, unit_cost_price, quantity_initial, quantity_remaining, supplier_note, received_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      opts.productId,
      opts.unitCostPrice,
      opts.quantity,
      opts.quantity,
      opts.supplierNote,
      opts.now,
    ],
  );

  const totalCost = Number((opts.quantity * opts.unitCostPrice).toFixed(2));
  const [movResult] = await conn.query<mysql.ResultSetHeader>(
    `INSERT INTO stock_movements (product_id, type, quantity, total_cost_value, actor, idempotency_key, note, created_at)
     VALUES (?, 'STOCK_IN', ?, ?, ?, ?, ?, ?)`,
    [
      opts.productId,
      opts.quantity,
      totalCost,
      opts.actor,
      opts.idempotencyKey,
      opts.supplierNote,
      opts.now,
    ],
  );

  await conn.query(
    `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
     VALUES (?, ?, ?, ?)`,
    [movResult.insertId, batchResult.insertId, opts.quantity, opts.unitCostPrice],
  );
}

productsRouter.get('/products/import-template', (_req, res) => {
  const csv = buildReferenceCsvTemplate();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="jd-fashion-import-template.csv"',
  );
  res.send(csv);
});

productsRouter.post(
  '/products/import-csv',
  asyncHandler(async (req, res) => {
    const bodyParsed = ImportCsvRequestSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      res.status(400).json({ error: bodyParsed.error.issues[0]?.message ?? 'Invalid import payload' });
      return;
    }

    const { csv, dryRun, idempotencyKey } = bodyParsed.data;
    const csvResult = parseAndValidateProductCsv(csv);
    if (!csvResult.valid) {
      res.status(400).json({
        error: csvResult.errors[0]?.message ?? 'CSV validation failed',
        errors: csvResult.errors,
      });
      return;
    }

    const rows = csvResult.rows;

    if (dryRun) {
      const barcodes = Array.from(
        new Set(rows.map((r) => r.barcode).filter((b): b is string => Boolean(b))),
      );
      const knownByBarcode = new Map<string, { name: string; isActive: boolean }>();

      if (barcodes.length > 0) {
        const placeholders = barcodes.map(() => '?').join(', ');
        const [existingRows] = await pool.query<ExistingBarcodeRow[]>(
          `SELECT id, barcode, name, is_active FROM products WHERE barcode IN (${placeholders})`,
          barcodes,
        );
        for (const row of existingRows) {
          knownByBarcode.set(row.barcode, {
            name: row.name,
            isActive: Boolean(row.is_active),
          });
        }
      }

      const semanticErrors: CsvRowError[] = [];
      let newProducts = 0;
      let existingRestocks = 0;
      let updatedMetadata = 0;
      let totalUnitsAdded = 0;
      let totalCostValue = 0;

      const preview: Array<{
        rowNumber: number;
        barcode: string | null;
        name: string;
        size: string | null;
        color: string | null;
        location: string | null;
        quantity: number;
        unitCostPrice: number;
        action: 'NEW_PRODUCT' | 'RESTOCK_BATCH' | 'UPDATE_METADATA';
      }> = [];

      for (const row of rows) {
        const existing = row.barcode ? knownByBarcode.get(row.barcode) : undefined;
        if (existing) {
          const action = row.quantity > 0 ? 'RESTOCK_BATCH' : 'UPDATE_METADATA';
          if (row.quantity > 0) {
            existingRestocks += 1;
            totalUnitsAdded += row.quantity;
            totalCostValue += row.quantity * row.unitCostPrice;
          } else {
            updatedMetadata += 1;
          }
          preview.push({
            rowNumber: row.rowNumber,
            barcode: row.barcode,
            name: existing.name,
            size: row.size ?? null,
            color: row.color ?? null,
            location: row.location ?? null,
            quantity: row.quantity,
            unitCostPrice: row.unitCostPrice,
            action,
          });
        } else {
          if (!row.name) {
            semanticErrors.push({
              row: row.rowNumber,
              field: 'name',
              message: `Product name is required for new barcode "${row.barcode ?? ''}"`,
            });
            continue;
          }
          newProducts += 1;
          totalUnitsAdded += row.quantity;
          totalCostValue += row.quantity * row.unitCostPrice;
          if (row.barcode) {
            knownByBarcode.set(row.barcode, { name: row.name, isActive: true });
          }
          preview.push({
            rowNumber: row.rowNumber,
            barcode: row.barcode,
            name: row.name,
            size: row.size ?? null,
            color: row.color ?? null,
            location: row.location ?? null,
            quantity: row.quantity,
            unitCostPrice: row.unitCostPrice,
            action: 'NEW_PRODUCT',
          });
        }
      }

      if (semanticErrors.length > 0) {
        res.status(400).json({
          error: semanticErrors[0]?.message ?? 'CSV validation failed',
          errors: semanticErrors,
        });
        return;
      }

      res.json({
        dryRun: true,
        valid: true,
        summary: {
          totalRows: rows.length,
          newProducts,
          existingRestocks,
          updatedMetadata,
          totalUnitsAdded,
          totalCostValue: Number(totalCostValue.toFixed(2)),
        },
        preview: preview.slice(0, 100),
      });
      return;
    }

    const result = await withTransaction(async (conn) => {
      if (idempotencyKey) {
        const [dup] = await conn.query<mysql.RowDataPacket[]>(
          'SELECT id FROM stock_movements WHERE idempotency_key = ? LIMIT 1',
          [idempotencyKey],
        );
        if (dup[0]) {
          return {
            deduplicated: true,
            summary: {
              totalRows: rows.length,
              newProducts: 0,
              existingRestocks: 0,
              updatedMetadata: 0,
              totalUnitsAdded: 0,
              totalCostValue: 0,
            },
          };
        }
      }

      let idempotencyAssigned = false;
      let newProducts = 0;
      let existingRestocks = 0;
      let updatedMetadata = 0;
      let totalUnitsAdded = 0;
      let totalCostValue = 0;
      const now = formatUtcForMysql();
      const actor = req.admin!.email;

      const claimIdempotencyKey = (): string | null => {
        if (!idempotencyKey || idempotencyAssigned) return null;
        idempotencyAssigned = true;
        return idempotencyKey;
      };

      for (const row of rows) {
        if (row.barcode) {
          const [existingRows] = await conn.query<ExistingBarcodeRow[]>(
            'SELECT id, barcode, name, is_active FROM products WHERE barcode = ? FOR UPDATE',
            [row.barcode],
          );
          const existing = existingRows[0];

          if (existing) {
            const updates: string[] = [];
            const params: unknown[] = [];
            if (!existing.is_active) {
              updates.push('is_active = TRUE');
            }
            if (row.size !== undefined) {
              updates.push('size = ?');
              params.push(row.size);
            }
            if (row.color !== undefined) {
              updates.push('color = ?');
              params.push(row.color);
            }
            if (row.location !== undefined) {
              updates.push('location = ?');
              params.push(row.location);
            }
            if (row.sellingPrice !== undefined) {
              updates.push('selling_price = ?');
              params.push(row.sellingPrice);
            }
            if (row.lowStockThreshold !== undefined) {
              updates.push('low_stock_threshold = ?');
              params.push(row.lowStockThreshold);
            }
            if (updates.length > 0) {
              updates.push('updated_at = ?');
              params.push(now, existing.id);
              await conn.query(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`, params);
            }

            if (row.quantity > 0) {
              await insertCsvStockBatch(conn, {
                productId: existing.id,
                quantity: row.quantity,
                unitCostPrice: row.unitCostPrice,
                supplierNote: row.supplierNote ?? 'CSV import restock',
                actor,
                idempotencyKey: claimIdempotencyKey(),
                now,
              });
              existingRestocks += 1;
              totalUnitsAdded += row.quantity;
              totalCostValue += row.quantity * row.unitCostPrice;
            } else {
              updatedMetadata += 1;
            }
            continue;
          }
        }

        if (!row.name) {
          throw new HttpError(
            400,
            `Row ${row.rowNumber}: Product name is required for new SKU`,
            { errors: [{ row: row.rowNumber, field: 'name', message: 'Product name is required for new SKU' }] },
          );
        }

        let assignedBarcode = row.barcode;
        if (!assignedBarcode) {
          for (let attempt = 0; attempt < 8; attempt++) {
            const candidate = `INT-${crypto.randomInt(10000000, 99999999)}`;
            const [collision] = await conn.query<mysql.RowDataPacket[]>(
              'SELECT id FROM products WHERE barcode = ? LIMIT 1',
              [candidate],
            );
            if (!collision[0]) {
              assignedBarcode = candidate;
              break;
            }
          }
          if (!assignedBarcode) {
            throw new HttpError(500, 'Failed to generate unique internal barcode');
          }
        }

        const [prodResult] = await conn.query<mysql.ResultSetHeader>(
          `INSERT INTO products (barcode, name, size, color, location, low_stock_threshold, selling_price, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?)`,
          [
            assignedBarcode,
            row.name,
            row.size ?? null,
            row.color ?? null,
            row.location ?? null,
            row.lowStockThreshold ?? 5,
            row.sellingPrice ?? null,
            now,
            now,
          ],
        );

        if (row.quantity > 0) {
          await insertCsvStockBatch(conn, {
            productId: prodResult.insertId,
            quantity: row.quantity,
            unitCostPrice: row.unitCostPrice,
            supplierNote: row.supplierNote ?? 'CSV opening stock',
            actor,
            idempotencyKey: claimIdempotencyKey(),
            now,
          });
          totalUnitsAdded += row.quantity;
          totalCostValue += row.quantity * row.unitCostPrice;
        }
        newProducts += 1;
      }

      return {
        deduplicated: false,
        summary: {
          totalRows: rows.length,
          newProducts,
          existingRestocks,
          updatedMetadata,
          totalUnitsAdded,
          totalCostValue: Number(totalCostValue.toFixed(2)),
        },
      };
    });

    res.status(result.deduplicated ? 200 : 201).json(result);
  }),
);
