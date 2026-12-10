import { z } from 'zod';

/**
 * Normalizes a scanned or manually entered barcode by stripping CR/LF terminators
 * and trimming surrounding whitespace.
 */
export function normalizeBarcode(raw: string): string {
  return raw.replace(/[\r\n]+/g, '').trim();
}

export type StockStatus = 'OUT_OF_STOCK' | 'LOW_STOCK' | 'OK';

/**
 * Derives stock status badge. Checks zero first so a threshold of 0
 * still reports OUT_OF_STOCK rather than LOW_STOCK.
 */
export function deriveStockStatus(quantity: number, lowStockThreshold: number): StockStatus {
  if (quantity <= 0) return 'OUT_OF_STOCK';
  if (quantity <= lowStockThreshold) return 'LOW_STOCK';
  return 'OK';
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Formats a cell value according to RFC 4180 and neutralizes CSV formula injection
 * on text cells (prefixing leading =, +, -, @, tab, or CR with an apostrophe).
 */
export function escapeCsvCell(value: unknown, isNumeric = false): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (!isNumeric && FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Formats a Date as a MySQL DATETIME(3) string in UTC ('YYYY-MM-DD HH:mm:ss.SSS').
 */
export function formatUtcForMysql(date: Date = new Date()): string {
  return date.toISOString().slice(0, 23).replace('T', ' ');
}

export const BarcodeSchema = z
  .string()
  .transform(normalizeBarcode)
  .refine((val) => val.length >= 1 && val.length <= 64, {
    message: 'Barcode must be between 1 and 64 characters',
  })
  .refine((val) => /^[\x20-\x7E]+$/.test(val), {
    message: 'Barcode must contain only printable ASCII characters',
  });

export const MovementTypeSchema = z.enum([
  'STOCK_IN',
  'STOCK_OUT',
  'RETURN',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
]);
export type MovementType = z.infer<typeof MovementTypeSchema>;

export const AdjustmentReasonSchema = z.enum([
  'DAMAGED',
  'EXPIRED',
  'COUNT_CORRECTION',
  'OTHER',
]);
export type AdjustmentReason = z.infer<typeof AdjustmentReasonSchema>;

const MAX_QTY = 1_000_000;
const MAX_PRICE = 10_000_000;

export const STANDARD_SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;

export const CreateProductSchema = z.object({
  barcode: BarcodeSchema.optional(),
  generateInternalBarcode: z.boolean().optional().default(false),
  name: z.string().trim().min(1, 'Product name is required').max(255),
  size: z.string().trim().max(32).nullable().optional(),
  color: z.string().trim().max(64).nullable().optional(),
  location: z.string().trim().max(128).nullable().optional(),
  lowStockThreshold: z.number().int().min(0).max(MAX_QTY).default(5),
  sellingPrice: z.number().nonnegative().max(MAX_PRICE).nullable().optional(),
  openingQuantity: z.number().int().min(0).max(MAX_QTY).optional().default(0),
  openingUnitCostPrice: z.number().nonnegative().max(MAX_PRICE).optional().default(0),
  supplierNote: z.string().trim().max(255).optional(),
  idempotencyKey: z.string().uuid().optional(),
});
export type CreateProductInput = z.infer<typeof CreateProductSchema>;

export const StockInSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().positive('Quantity must be greater than 0').max(MAX_QTY),
  unitCostPrice: z.number().nonnegative('Unit cost price cannot be negative').max(MAX_PRICE),
  supplierNote: z.string().trim().max(255).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  idempotencyKey: z.string().uuid().optional(),
});
export type StockInInput = z.infer<typeof StockInSchema>;

export const StockOutSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().positive('Quantity must be greater than 0').max(MAX_QTY),
  unitSellingPrice: z.number().nonnegative().max(MAX_PRICE).nullable().optional(),
  batchId: z.number().int().positive().optional(),
  note: z.string().trim().max(255).optional(),
  idempotencyKey: z.string().uuid().optional(),
});
export type StockOutInput = z.infer<typeof StockOutSchema>;

export const ReturnStockSchema = z.object({
  originalMovementId: z.number().int().positive(),
  quantity: z.number().int().positive('Return quantity must be greater than 0').max(MAX_QTY),
  note: z.string().trim().max(255).optional(),
  idempotencyKey: z.string().uuid().optional(),
});
export type ReturnStockInput = z.infer<typeof ReturnStockSchema>;

export const AdjustmentSchema = z
  .object({
    productId: z.number().int().positive(),
    direction: z.enum(['IN', 'OUT']),
    quantity: z.number().int().positive('Adjustment quantity must be greater than 0').max(MAX_QTY),
    reason: AdjustmentReasonSchema,
    batchId: z.number().int().positive().optional(),
    unitCostPrice: z.number().nonnegative().max(MAX_PRICE).optional(),
    note: z.string().trim().max(255).optional(),
    idempotencyKey: z.string().uuid().optional(),
  })
  .refine((d) => d.direction !== 'IN' || d.unitCostPrice !== undefined, {
    message: 'Unit cost price is required for upward adjustments',
    path: ['unitCostPrice'],
  });
export type AdjustmentInput = z.infer<typeof AdjustmentSchema>;

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(100),
});
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;

export const UpdateAdminStatusSchema = z.object({
  isActive: z.boolean(),
});
export type UpdateAdminStatusInput = z.infer<typeof UpdateAdminStatusSchema>;

export const LoginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const CreateAdminSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
});
export type CreateAdminInput = z.infer<typeof CreateAdminSchema>;

export const UpdateProductSchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  size: z.string().trim().max(32).nullable().optional(),
  color: z.string().trim().max(64).nullable().optional(),
  location: z.string().trim().max(128).nullable().optional(),
  lowStockThreshold: z.number().int().min(0).max(MAX_QTY).optional(),
  sellingPrice: z.number().nonnegative().max(MAX_PRICE).nullable().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateProductInput = z.infer<typeof UpdateProductSchema>;

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: string;
}

export interface StockBatchDto {
  id: number;
  productId: number;
  unitCostPrice: number;
  quantityInitial: number;
  quantityRemaining: number;
  supplierNote: string | null;
  expiresAt: string | null;
  receivedAt: string;
}

export interface ProductSummary {
  id: number;
  barcode: string | null;
  name: string;
  size: string | null;
  color: string | null;
  location: string | null;
  lowStockThreshold: number;
  sellingPrice: number | null;
  isActive: boolean;
  totalQuantity: number;
  totalCostValue: number;
  avgUnitCost: number;
  activeBatchCount: number;
  lastUnitCostPrice: number | null;
  status: StockStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MovementDto {
  id: number;
  productId: number;
  productName: string;
  productBarcode: string | null;
  type: MovementType;
  quantity: number;
  unitSellingPrice: number | null;
  totalCostValue: number;
  reason: string | null;
  actor: string;
  originalMovementId: number | null;
  note: string | null;
  createdAt: string;
}

export interface AnalyticsDto {
  today: {
    inUnits: number;
    outUnits: number;
    revenue: number;
    grossProfit: number;
  };
  dailySeries: {
    day: string;
    inUnits: number;
    outUnits: number;
  }[];
}
