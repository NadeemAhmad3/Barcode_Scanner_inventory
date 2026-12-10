import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { escapeCsvCell, type AdjustmentReason, type ProductSummary } from '../shared.ts';
import { api, ApiError, type MovementDto } from '../api.ts';

interface ActivityTabProps {
  products: ProductSummary[];
  onStockUpdated: () => void;
}

const TYPE_OPTIONS = [
  { value: 'ALL', label: 'All Movements' },
  { value: 'STOCK_IN', label: 'Stock In' },
  { value: 'STOCK_OUT', label: 'Stock Out' },
  { value: 'RETURN', label: 'Returns' },
  { value: 'ADJUSTMENT_IN', label: 'Adjustment (+)' },
  { value: 'ADJUSTMENT_OUT', label: 'Adjustment (-)' },
];

const CARD_SURFACE =
  'overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)]';

export function ActivityTab({ products, onStockUpdated }: ActivityTabProps) {
  const [movements, setMovements] = useState<MovementDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [showAdjust, setShowAdjust] = useState(false);
  const [returningId, setReturningId] = useState<number | null>(null);
  const [returnTarget, setReturnTarget] = useState<MovementDto | null>(null);
  const [returnQty, setReturnQty] = useState('1');
  const [returnNote, setReturnNote] = useState('');
  const [flash, setFlash] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Adjustment form state
  const [adjProductId, setAdjProductId] = useState('');
  const [adjDirection, setAdjDirection] = useState<'IN' | 'OUT'>('OUT');
  const [adjQty, setAdjQty] = useState('1');
  const [adjReason, setAdjReason] = useState<AdjustmentReason>('DAMAGED');
  const [adjCost, setAdjCost] = useState('0');
  const [adjNote, setAdjNote] = useState('');
  const [adjError, setAdjError] = useState<string | null>(null);
  const [adjSaving, setAdjSaving] = useState(false);

  const loadMovements = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listMovements({ type: typeFilter, search, limit: 100 });
      setMovements(res.movements);
    } catch (err) {
      setFlash({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to load activity ledger',
      });
    } finally {
      setLoading(false);
    }
  }, [typeFilter, search]);

  useEffect(() => {
    loadMovements();
  }, [loadMovements]);

  const returnedByMovementId = useMemo(() => {
    const map = new Map<number, number>();
    for (const m of movements) {
      if (m.type === 'RETURN' && m.originalMovementId !== null) {
        map.set(m.originalMovementId, (map.get(m.originalMovementId) ?? 0) + m.quantity);
      }
    }
    return map;
  }, [movements]);

  const metrics = useMemo(() => {
    let inCount = 0;
    let outCount = 0;
    let inUnits = 0;
    let outUnits = 0;
    let totalCostMoved = 0;
    let totalProfit = 0;
    let totalRevenue = 0;

    for (const m of movements) {
      const isIn = m.type === 'STOCK_IN' || m.type === 'RETURN' || m.type === 'ADJUSTMENT_IN';
      if (isIn) {
        inCount += 1;
        inUnits += m.quantity;
      } else {
        outCount += 1;
        outUnits += m.quantity;
      }
      totalCostMoved += m.totalCostValue;
      if (m.type === 'STOCK_OUT' && m.unitSellingPrice !== null) {
        const rev = m.quantity * m.unitSellingPrice;
        totalRevenue += rev;
        totalProfit += rev - m.totalCostValue;
      } else if (m.type === 'RETURN' && m.unitSellingPrice !== null) {
        const rev = m.quantity * m.unitSellingPrice;
        totalRevenue -= rev;
        totalProfit -= rev - m.totalCostValue;
      }
    }

    const marginPct = totalRevenue > 0 ? Math.round((totalProfit / totalRevenue) * 100) : 0;
    const totalCount = Math.max(movements.length, 1);
    const inPct = Math.round((inCount / totalCount) * 100);

    return {
      inCount,
      outCount,
      inUnits,
      outUnits,
      totalCostMoved,
      totalProfit,
      totalRevenue,
      marginPct,
      inPct,
    };
  }, [movements]);

  async function executeReturn(m: MovementDto, qty: number, customNote?: string) {
    setFlash(null);
    setReturningId(m.id);
    try {
      await api.returnStock({
        originalMovementId: m.id,
        quantity: qty,
        note: customNote?.trim() || `Return from movement #${m.id}`,
        idempotencyKey: crypto.randomUUID(),
      });
      setReturnTarget(null);
      setReturnNote('');
      setFlash({
        type: 'success',
        text: `Returned ${qty} ${qty === 1 ? 'unit' : 'units'} of ${m.productName} back into stock.`,
      });
      await loadMovements();
      onStockUpdated();
    } catch (err) {
      setFlash({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to return item',
      });
    } finally {
      setReturningId(null);
    }
  }

  function handleReturnClick(m: MovementDto) {
    if (m.quantity <= 1) {
      void executeReturn(m, 1);
      return;
    }
    setReturnTarget(m);
    setReturnQty('1');
    setReturnNote('');
  }

  async function handleAdjustSubmit(e: FormEvent) {
    e.preventDefault();
    setAdjError(null);
    setFlash(null);
    setAdjSaving(true);
    try {
      await api.adjustStock({
        productId: Number(adjProductId),
        direction: adjDirection,
        quantity: Number(adjQty),
        reason: adjReason,
        unitCostPrice: adjDirection === 'IN' ? Number(adjCost) || 0 : undefined,
        note: adjNote.trim() || undefined,
        idempotencyKey: crypto.randomUUID(),
      });
      setShowAdjust(false);
      setAdjNote('');
      setFlash({
        type: 'success',
        text: `Stock adjustment (${adjDirection === 'IN' ? '+' : '-'}${adjQty}) recorded.`,
      });
      await loadMovements();
      onStockUpdated();
    } catch (err) {
      setAdjError(err instanceof ApiError ? err.message : 'Adjustment failed');
    } finally {
      setAdjSaving(false);
    }
  }

  function handleExportCsv() {
    const header = ['ID', 'Timestamp', 'Product', 'Barcode', 'Type', 'Reason', 'Quantity', 'Cost Value', 'Profit', 'Actor', 'Note'];
    const rows = movements.map((m) => {
      const isIn = m.type === 'STOCK_IN' || m.type === 'RETURN' || m.type === 'ADJUSTMENT_IN';
      const profit =
        m.type === 'STOCK_OUT' && m.unitSellingPrice !== null
          ? (m.quantity * m.unitSellingPrice - m.totalCostValue).toFixed(2)
          : '';
      return [
        m.id,
        new Date(m.createdAt).toISOString(),
        m.productName,
        m.productBarcode ?? '',
        m.type,
        m.reason ?? '',
        `${isIn ? '+' : '-'}${m.quantity}`,
        m.totalCostValue.toFixed(2),
        profit,
        m.actor,
        m.note ?? '',
      ]
        .map((cell) => escapeCsvCell(cell))
        .join(',');
    });
    const csv = [header.join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jdfashion-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Top 3 KPI Summary Cards (Overview-matched side-by-side SVG visuals) */}
      <div className="grid gap-4 md:grid-cols-3">
        {/* Card 1: Total Movements */}
        <div className={CARD_SURFACE}>
          <div className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Ledger Movements
                </div>
                <div className="font-mono-num mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
                  {movements.length}{' '}
                  <span className="text-xs font-medium text-slate-400">events</span>
                </div>
              </div>
              <div className="flex h-12 items-end gap-1 pt-2" aria-hidden="true">
                {[38, 62, 48, 84, 58, 96].map((h, i) => (
                  <span
                    key={i}
                    style={{ height: `${h}%` }}
                    className={`w-2 rounded-sm ${i % 2 === 0 ? 'bg-emerald-500/80' : 'bg-blue-500/75'}`}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
            <span className="font-semibold text-emerald-600">+{metrics.inUnits} in ({metrics.inCount})</span>
            <span className="font-semibold text-blue-600">-{metrics.outUnits} out ({metrics.outCount})</span>
          </div>
        </div>

        {/* Card 2: Cost Value Moved */}
        <div className={CARD_SURFACE}>
          <div className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Cost Value Moved
                </div>
                <div className="font-mono-num mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
                  {metrics.totalCostMoved.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
              </div>
              <svg viewBox="0 0 96 40" className="mt-1 h-10 w-24 shrink-0" aria-hidden="true">
                <defs>
                  <linearGradient id="actSparkGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M2 31 C 18 28, 28 19, 42 22 C 56 25, 68 11, 94 7 L 94 38 L 2 38 Z"
                  fill="url(#actSparkGrad)"
                />
                <path
                  d="M2 31 C 18 28, 28 19, 42 22 C 56 25, 68 11, 94 7"
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="94" cy="7" r="2.75" fill="#2563EB" />
              </svg>
            </div>
          </div>
          <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
            <span>FIFO ledger valuation</span>
            <span className="font-semibold text-slate-700">{typeFilter.replace('_', ' ')}</span>
          </div>
        </div>

        {/* Card 3: Realized Profit */}
        <div className={CARD_SURFACE}>
          <div className="p-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="relative h-14 w-14 shrink-0">
                  <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90" aria-hidden="true">
                    <circle cx="28" cy="28" r="22" fill="none" stroke="#F1F5F9" strokeWidth="6" />
                    <circle
                      cx="28"
                      cy="28"
                      r="22"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={`${(Math.min(Math.max(metrics.marginPct, 0), 100) / 100) * (2 * Math.PI * 22)} ${2 * Math.PI * 22}`}
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="font-mono-num text-[11px] font-bold text-slate-900">
                      {metrics.marginPct}%
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Realized Profit
                  </div>
                  <div className="font-mono-num mt-1 text-xl font-bold tracking-tight text-emerald-600">
                    +{metrics.totalProfit.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
              </div>
              <div className="font-mono-num text-right text-[11px]">
                <div className="text-slate-400">Inflow Share</div>
                <div className="font-semibold text-slate-700">{metrics.inPct}%</div>
              </div>
            </div>
          </div>
          <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
            <span>Sales revenue</span>
            <span className="font-semibold text-slate-800">
              {metrics.totalRevenue.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </div>
        </div>
      </div>

      {flash && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            flash.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {flash.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
            <span>{flash.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFlash(null)}
            className="rounded-lg p-1 text-current/70 transition hover:bg-black/5 hover:text-current"
            aria-label="Dismiss message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Ledger Card */}
      <section className={CARD_SURFACE}>
        {/* Search + Filter + Export + Stock Adjustment Toolbar */}
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search movements by garment, barcode, staff, or note..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-4 pl-10 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter movement type"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
            >
              {TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              Export CSV
            </button>

            <button
              type="button"
              onClick={() => {
                if (!adjProductId && products[0]) setAdjProductId(String(products[0].id));
                setShowAdjust(!showAdjust);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                showAdjust
                  ? 'border border-slate-200 bg-slate-100 text-slate-800'
                  : 'bg-slate-900 text-white shadow-sm hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Stock Adjustment
            </button>
          </div>
        </div>

        {/* Collapsible Stock Adjustment Form */}
        {showAdjust && (
          <form
            onSubmit={handleAdjustSubmit}
            className="border-b border-slate-100 bg-slate-50/70 px-5 py-4"
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Manual Stock Adjustment
                </h3>
                <p className="text-[11px] text-slate-500">
                  Record damaged, expired, or physical count corrections in the audit ledger.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdjust(false)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                aria-label="Close adjustment form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {adjError && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
                {adjError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-6">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Product
                </label>
                <select
                  required
                  value={adjProductId}
                  onChange={(e) => setAdjProductId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-emerald-600"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.totalQuantity})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Direction
                </label>
                <select
                  value={adjDirection}
                  onChange={(e) => setAdjDirection(e.target.value as 'IN' | 'OUT')}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-emerald-600"
                >
                  <option value="OUT">Remove (-)</option>
                  <option value="IN">Add (+)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Reason
                </label>
                <select
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value as AdjustmentReason)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-emerald-600"
                >
                  <option value="DAMAGED">Damaged</option>
                  <option value="EXPIRED">Expired</option>
                  <option value="COUNT_CORRECTION">Count Correction</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                  className="font-mono-num mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              {adjDirection === 'IN' ? (
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Unit Cost
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={adjCost}
                    onChange={(e) => setAdjCost(e.target.value)}
                    className="font-mono-num mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Note
                  </label>
                  <input
                    type="text"
                    value={adjNote}
                    onChange={(e) => setAdjNote(e.target.value)}
                    placeholder="Optional note"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
              )}
            </div>

            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdjust(false)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adjSaving}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {adjSaving ? 'Saving...' : 'Record Adjustment'}
              </button>
            </div>
          </form>
        )}

        {/* Mobile Ledger Cards */}
        <div className="divide-y divide-slate-100 md:hidden">
          {loading ? (
            <div className="px-4 py-10 text-center text-xs text-slate-400">
              Loading activity ledger...
            </div>
          ) : movements.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-400">
              No stock movements match your filter.
            </div>
          ) : (
            movements.map((m) => {
              const isIn =
                m.type === 'STOCK_IN' || m.type === 'RETURN' || m.type === 'ADJUSTMENT_IN';
              const profit =
                m.type === 'STOCK_OUT' && m.unitSellingPrice !== null
                  ? m.quantity * m.unitSellingPrice - m.totalCostValue
                  : null;
              const dt = new Date(m.createdAt);
              return (
                <div key={m.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {m.productName}
                      </div>
                      <div className="font-mono-num mt-0.5 text-[11px] text-slate-400">
                        {dt.toLocaleDateString()}{' '}
                        {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ·{' '}
                        {m.actor}
                      </div>
                    </div>
                    <div
                      className={`font-mono-num shrink-0 text-sm font-bold ${
                        isIn ? 'text-emerald-600' : 'text-slate-900'
                      }`}
                    >
                      {isIn ? '+' : '-'}
                      {m.quantity}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          isIn ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {m.type.replace('_', ' ')}
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-500">
                        Cost {m.totalCostValue.toFixed(0)}
                      </span>
                      {profit !== null && (
                        <span className="font-mono-num text-[11px] font-semibold text-emerald-600">
                          +{profit.toFixed(0)}
                        </span>
                      )}
                    </div>

                    {m.type === 'STOCK_OUT' && (() => {
                      const remainingReturnable = Math.max(
                        0,
                        m.quantity - (returnedByMovementId.get(m.id) ?? 0),
                      );
                      if (remainingReturnable === 0) {
                        return (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                            Returned
                          </span>
                        );
                      }
                      return (
                        <button
                          type="button"
                          disabled={returningId === m.id}
                          onClick={() => handleReturnClick(m)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                        >
                          <RotateCcw className="h-3 w-3 text-amber-600" />
                          {returningId === m.id
                            ? 'Returning...'
                            : remainingReturnable === 1
                              ? 'Return 1'
                              : 'Return'}
                        </button>
                      );
                    })()}
                  </div>

                  {m.note && <div className="text-[11px] text-slate-400">{m.note}</div>}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Movements Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Movement</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Cost Value</th>
                <th className="px-4 py-3 text-right">Profit</th>
                <th className="px-4 py-3">Actor / Note</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-400">
                    Loading activity ledger...
                  </td>
                </tr>
              ) : movements.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-400">
                    No stock movements match your filter.
                  </td>
                </tr>
              ) : (
                movements.map((m) => {
                  const isIn =
                    m.type === 'STOCK_IN' || m.type === 'RETURN' || m.type === 'ADJUSTMENT_IN';
                  const isAdjustment =
                    m.type === 'ADJUSTMENT_IN' || m.type === 'ADJUSTMENT_OUT';
                  const profit =
                    m.type === 'STOCK_OUT' && m.unitSellingPrice !== null
                      ? m.quantity * m.unitSellingPrice - m.totalCostValue
                      : null;

                  const dt = new Date(m.createdAt);

                  const badgeStyle =
                    m.type === 'STOCK_IN'
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70'
                      : m.type === 'STOCK_OUT'
                        ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200/70'
                        : m.type === 'RETURN'
                          ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200/70'
                          : isIn
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70'
                            : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/70';

                  const iconStyle = isAdjustment
                    ? 'bg-amber-50 text-amber-600 ring-amber-200/70 group-hover:bg-amber-500 group-hover:text-white group-hover:ring-amber-500'
                    : isIn
                      ? 'bg-emerald-50 text-emerald-600 ring-emerald-200/70 group-hover:bg-emerald-600 group-hover:text-white group-hover:ring-emerald-600'
                      : 'bg-blue-50 text-blue-600 ring-blue-200/70 group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600';

                  return (
                    <tr key={m.id} className="group transition hover:bg-slate-50/80">
                      <td className="font-mono-num whitespace-nowrap px-5 py-3">
                        <div className="text-xs font-medium text-slate-700">
                          {dt.toLocaleDateString()}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 transition ${iconStyle}`}
                          >
                            {isAdjustment ? (
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                            ) : isIn ? (
                              <ArrowDownLeft className="h-4 w-4" />
                            ) : (
                              <ArrowUpRight className="h-4 w-4" />
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-900 transition group-hover:text-slate-950">
                              {m.productName}
                            </div>
                            <div className="font-mono-num text-[11px] text-slate-400">
                              {m.productBarcode ?? 'No barcode'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badgeStyle}`}
                          >
                            {m.type.replace('_', ' ')}
                          </span>
                          {m.reason && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              {m.reason.replace('_', ' ')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td
                        className={`font-mono-num px-4 py-3 text-right text-xs font-bold ${
                          isIn ? 'text-emerald-600' : 'text-slate-900'
                        }`}
                      >
                        {isIn ? '+' : '-'}
                        {m.quantity}
                      </td>

                      <td className="font-mono-num px-4 py-3 text-right text-xs font-medium text-slate-700">
                        {m.totalCostValue.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>

                      <td className="font-mono-num px-4 py-3 text-right text-xs font-semibold">
                        {profit !== null ? (
                          <span className={profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                            {profit >= 0 ? '+' : ''}
                            {profit.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-slate-700">{m.actor}</div>
                        {m.note && (
                          <div className="max-w-[200px] truncate text-[11px] text-slate-400">
                            {m.note}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-3 text-right">
                        {m.type === 'STOCK_OUT' && (() => {
                          const remainingReturnable = Math.max(
                            0,
                            m.quantity - (returnedByMovementId.get(m.id) ?? 0),
                          );
                          if (remainingReturnable === 0) {
                            return (
                              <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">
                                Returned
                              </span>
                            );
                          }
                          return (
                            <button
                              type="button"
                              disabled={returningId === m.id}
                              onClick={() => handleReturnClick(m)}
                              title={
                                remainingReturnable === 1
                                  ? 'Return 1 unit to stock'
                                  : 'Return units to stock'
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3 w-3 text-amber-600" />
                              {returningId === m.id
                                ? 'Returning...'
                                : remainingReturnable === 1
                                  ? 'Return 1'
                                  : 'Return'}
                            </button>
                          );
                        })()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] text-slate-500">
          <span>
            Showing {movements.length} {movements.length === 1 ? 'movement' : 'movements'}
          </span>
          <span>Filter: {TYPE_OPTIONS.find((o) => o.value === typeFilter)?.label ?? typeFilter}</span>
        </div>
      </section>

      {returnTarget && (() => {
        const maxReturnable = Math.max(
          1,
          returnTarget.quantity - (returnedByMovementId.get(returnTarget.id) ?? 0),
        );
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setReturnTarget(null);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const qty = Math.max(1, Math.min(maxReturnable, Number(returnQty) || 1));
                void executeReturn(returnTarget, qty, returnNote);
              }}
              className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-5 py-3.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Customer Return</h3>
                  <p className="text-[11px] text-slate-500">{returnTarget.productName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setReturnTarget(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3.5 p-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Return Quantity (max {maxReturnable})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={maxReturnable}
                    required
                    autoFocus
                    value={returnQty}
                    onChange={(e) => setReturnQty(e.target.value)}
                    className="font-mono-num mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-bold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Note <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={returnNote}
                    onChange={(e) => setReturnNote(e.target.value)}
                    placeholder="e.g. Size exchange / Customer return"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setReturnTarget(null)}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={returningId === returnTarget.id}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {returningId === returnTarget.id ? 'Returning...' : 'Confirm Return'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
}
