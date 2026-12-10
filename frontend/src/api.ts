import type {
  AdjustmentInput,
  AdminUser,
  AnalyticsDto,
  ChangePasswordInput,
  CreateAdminInput,
  CreateProductInput,
  MovementDto,
  ProductSummary,
  ReturnStockInput,
  StockBatchDto,
  StockInInput,
  StockOutInput,
  UpdateProductInput,
} from './shared.ts';

export type { AnalyticsDto, MovementDto };

const TOKEN_KEY = 'stockflow_token';
const API_BASE = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL ?? '').replace(
  /\/+$/,
  '',
);
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  if (!res.ok) {
    if (res.status === 401 && path !== '/api/auth/login') {
      setStoredToken(null);
      unauthorizedHandler?.();
    }
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`, data);
  }
  return data as T;
}

export interface CsvImportError {
  row: number;
  field?: string;
  message: string;
}

export interface CsvImportSummary {
  totalRows: number;
  newProducts: number;
  existingRestocks: number;
  updatedMetadata: number;
  totalUnitsAdded: number;
  totalCostValue: number;
}

export interface CsvImportPreviewRow {
  rowNumber: number;
  barcode: string | null;
  name: string;
  size: string | null;
  color: string | null;
  location: string | null;
  quantity: number;
  unitCostPrice: number;
  action: 'NEW_PRODUCT' | 'RESTOCK_BATCH' | 'UPDATE_METADATA';
}

export interface CsvImportResponse {
  dryRun?: boolean;
  valid?: boolean;
  deduplicated?: boolean;
  summary: CsvImportSummary;
  preview?: CsvImportPreviewRow[];
}

export const api = {
  health: () => request<{ ok: boolean; database: string }>('/api/health'),
  login: (email: string, password: string) =>
    request<{ token: string; admin: AdminUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<{ admin: AdminUser }>('/api/auth/me'),
  changePassword: (input: ChangePasswordInput) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  listAdmins: () => request<{ admins: AdminUser[] }>('/api/admins'),
  createAdmin: (input: CreateAdminInput) =>
    request<{ admin: AdminUser }>('/api/admins', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  setAdminActive: (id: number, isActive: boolean) =>
    request<{ ok: boolean; id: number; isActive: boolean }>(`/api/admins/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),
  listProducts: (search = '') => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return request<{ products: ProductSummary[] }>(`/api/products${qs}`);
  },
  getProductBatches: (productId: number) =>
    request<{ batches: StockBatchDto[] }>(`/api/products/${productId}/batches`),
  createProduct: (input: CreateProductInput) =>
    request<{ product: ProductSummary }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  downloadImportTemplate: async () => {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/api/products/import-template`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) {
      if (res.status === 401) {
        setStoredToken(null);
        unauthorizedHandler?.();
      }
      throw new ApiError(res.status, `Failed to download template (${res.status})`);
    }
    return res.text();
  },
  importProductsCsv: (
    csv: string,
    opts?: { dryRun?: boolean; idempotencyKey?: string },
  ) =>
    request<CsvImportResponse>('/api/products/import-csv', {
      method: 'POST',
      body: JSON.stringify({
        csv,
        dryRun: opts?.dryRun ?? false,
        idempotencyKey: opts?.idempotencyKey,
      }),
    }),
  updateProduct: (productId: number, input: UpdateProductInput) =>
    request<{ product: ProductSummary }>(`/api/products/${productId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  archiveProduct: (productId: number) =>
    request<{ product: ProductSummary }>(`/api/products/${productId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: false }),
    }),
  getByBarcode: (barcode: string) =>
    request<{ product: ProductSummary; batches: StockBatchDto[] }>(
      `/api/products/by-barcode/${encodeURIComponent(barcode)}`,
    ),
  stockIn: (input: StockInInput) =>
    request<{
      deduplicated: boolean;
      product: ProductSummary;
      batch: StockBatchDto | null;
    }>('/api/stock/in', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  stockOut: (input: StockOutInput) =>
    request<{
      deduplicated: boolean;
      movement: {
        id: number;
        productId: number;
        type: string;
        quantity: number;
        unitSellingPrice: number | null;
        totalCostValue: number;
      };
      product: ProductSummary;
    }>('/api/stock/out', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  returnStock: (input: ReturnStockInput) =>
    request<{
      deduplicated: boolean;
      product: ProductSummary;
    }>('/api/stock/return', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  adjustStock: (input: AdjustmentInput) =>
    request<{
      deduplicated: boolean;
      product: ProductSummary;
    }>('/api/stock/adjust', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  listMovements: (params?: { type?: string; search?: string; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.type && params.type !== 'ALL') qs.set('type', params.type);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.offset) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ movements: MovementDto[] }>(`/api/movements${suffix}`);
  },
  getAnalytics: () => request<AnalyticsDto>('/api/analytics'),
};
