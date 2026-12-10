import type mysql from 'mysql2/promise';
import {
  deriveStockStatus,
  type ProductSummary,
  type StockBatchDto,
} from './shared.js';
import { pool } from './db.js';
import { toUtcIso } from './http.js';

export interface ProductAggregateRow extends mysql.RowDataPacket {
  id: number;
  barcode: string | null;
  name: string;
  size: string | null;
  color: string | null;
  location: string | null;
  low_stock_threshold: number;
  selling_price: number | null;
  is_active: number;
  created_at: Date | string;
  updated_at: Date | string;
  total_quantity: number | string | null;
  total_cost_value: number | string | null;
  active_batch_count: number | string | null;
  last_unit_cost_price: number | string | null;
}

export interface BatchRow extends mysql.RowDataPacket {
  id: number;
  product_id: number;
  unit_cost_price: number;
  quantity_initial: number;
  quantity_remaining: number;
  supplier_note: string | null;
  expires_at: Date | string | null;
  received_at: Date | string;
}

export const PRODUCT_SUMMARY_SQL = `
  SELECT
    p.id,
    p.barcode,
    p.name,
    p.size,
    p.color,
    p.location,
    p.low_stock_threshold,
    p.selling_price,
    p.is_active,
    p.created_at,
    p.updated_at,
    COALESCE(SUM(b.quantity_remaining), 0) AS total_quantity,
    COALESCE(SUM(b.quantity_remaining * b.unit_cost_price), 0) AS total_cost_value,
    COUNT(CASE WHEN b.quantity_remaining > 0 THEN 1 END) AS active_batch_count,
    (
      SELECT sb.unit_cost_price
      FROM stock_batches sb
      WHERE sb.product_id = p.id
      ORDER BY sb.received_at DESC, sb.id DESC
      LIMIT 1
    ) AS last_unit_cost_price
  FROM products p
  LEFT JOIN stock_batches b ON b.product_id = p.id
`;

export function mapProductSummary(row: ProductAggregateRow): ProductSummary {
  const totalQuantity = Number(row.total_quantity ?? 0);
  const totalCostValue = Number(row.total_cost_value ?? 0);
  const avgUnitCost = totalQuantity > 0 ? Number((totalCostValue / totalQuantity).toFixed(2)) : 0;

  return {
    id: row.id,
    barcode: row.barcode,
    name: row.name,
    size: row.size ?? null,
    color: row.color ?? null,
    location: row.location ?? null,
    lowStockThreshold: row.low_stock_threshold,
    sellingPrice: row.selling_price === null ? null : Number(row.selling_price),
    isActive: Boolean(row.is_active),
    totalQuantity,
    totalCostValue: Number(totalCostValue.toFixed(2)),
    avgUnitCost,
    activeBatchCount: Number(row.active_batch_count ?? 0),
    lastUnitCostPrice:
      row.last_unit_cost_price === null ? null : Number(row.last_unit_cost_price),
    status: deriveStockStatus(totalQuantity, row.low_stock_threshold),
    createdAt: toUtcIso(row.created_at),
    updatedAt: toUtcIso(row.updated_at),
  };
}

export function mapBatchDto(row: BatchRow): StockBatchDto {
  return {
    id: row.id,
    productId: row.product_id,
    unitCostPrice: Number(row.unit_cost_price),
    quantityInitial: row.quantity_initial,
    quantityRemaining: row.quantity_remaining,
    supplierNote: row.supplier_note,
    expiresAt: row.expires_at ? toUtcIso(row.expires_at) : null,
    receivedAt: toUtcIso(row.received_at),
  };
}

export async function fetchProductSummary(productId: number): Promise<ProductSummary> {
  const [rows] = await pool.query<ProductAggregateRow[]>(
    `${PRODUCT_SUMMARY_SQL} WHERE p.id = ? GROUP BY p.id LIMIT 1`,
    [productId],
  );
  return mapProductSummary(rows[0]!);
}
