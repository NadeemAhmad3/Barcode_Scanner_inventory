import { Fragment, useMemo, useState } from 'react';
import {
  Archive,
  Boxes,
  ChevronDown,
  ChevronRight,
  Download,
  Layers,
  Package,
  Pencil,
  Printer,
  Search,
  Upload,
  Wallet,
} from 'lucide-react';
import { escapeCsvCell, type ProductSummary, type StockBatchDto } from '../shared.ts';
import { api, ApiError } from '../api.ts';
import { BarcodeLabelModal } from './BarcodeLabelModal.tsx';
import { EditProductModal } from './EditProductModal.tsx';
import { ImportCsvModal } from './ImportCsvModal.tsx';
import {
  LocationBadge,
  SizeColorBadges,
  collectAvailableLocations,
  collectAvailableSizes,
  matchesSizeFilter,
} from './SizeSelector.tsx';

interface InventoryTabProps {
  products: ProductSummary[];
  loading: boolean;
  onRefresh: () => void;
}

type SortKey = 'name' | 'qty-asc' | 'qty-desc' | 'value-desc';
type StatusFilter = 'ALL' | 'OK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

const NOTE_PREVIEW_LIMIT = 72;

function BatchNoteBox({
  note,
  expanded,
  onToggle,
}: {
  note: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const isLong = note.length > NOTE_PREVIEW_LIMIT;
  return (
    <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-700 ring-1 ring-slate-200/70">
      <div className="font-semibold text-slate-500">Note:</div>
      <div className="mt-0.5 break-words">
        {isLong && !expanded ? `${note.slice(0, NOTE_PREVIEW_LIMIT).trimEnd()}…` : note}
        {isLong && (
          <button
            type="button"
            onClick={onToggle}
            className="ml-1 inline text-[11px] font-semibold text-emerald-700 hover:underline"
          >
            {expanded ? 'Show less' : 'Read more'}
          </button>
        )}
      </div>
    </div>
  );
}

export function InventoryTab({ products, loading, onRefresh }: InventoryTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sizeFilter, setSizeFilter] = useState<string>('ALL');
  const [colorFilter, setColorFilter] = useState<string>('ALL');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [batchesByProduct, setBatchesByProduct] = useState<Record<number, StockBatchDto[]>>({});
  const [labelProduct, setLabelProduct] = useState<ProductSummary | null>(null);
  const [editProduct, setEditProduct] = useState<ProductSummary | null>(null);
  const [showImportCsv, setShowImportCsv] = useState(false);
  const [openNoteBatchId, setOpenNoteBatchId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const availableSizes = useMemo(() => collectAvailableSizes(products), [products]);

  const availableColors = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.color?.trim()) set.add(p.color.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const availableLocations = useMemo(() => collectAvailableLocations(products), [products]);

  const sizeBalances = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const key = p.size?.trim() || 'Unassigned';
      map.set(key, (map.get(key) ?? 0) + p.totalQuantity);
    }
    return Array.from(map.entries());
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (!matchesSizeFilter(p.size, sizeFilter)) return false;
      if (colorFilter !== 'ALL' && (p.color?.trim() ?? '') !== colorFilter) return false;
      if (
        locationFilter !== 'ALL' &&
        (p.location?.trim() ?? '').toLowerCase() !== locationFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.size && p.size.toLowerCase().includes(q)) ||
        (p.color && p.color.toLowerCase().includes(q)) ||
        (p.location && p.location.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'qty-asc') return a.totalQuantity - b.totalQuantity;
      if (sortBy === 'qty-desc') return b.totalQuantity - a.totalQuantity;
      if (sortBy === 'value-desc') return b.totalCostValue - a.totalCostValue;
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [products, search, sortBy, statusFilter, sizeFilter, colorFilter, locationFilter]);

  const totals = useMemo(() => {
    let units = 0;
    let costValue = 0;
    let retailValue = 0;
    let multiPriceCount = 0;
    let okCount = 0;
    let lowCount = 0;
    let outCount = 0;

    for (const p of products) {
      units += p.totalQuantity;
      costValue += p.totalCostValue;
      if (p.sellingPrice !== null) retailValue += p.totalQuantity * p.sellingPrice;
      if (p.activeBatchCount > 1) multiPriceCount += 1;
      if (p.status === 'OK') okCount += 1;
      else if (p.status === 'LOW_STOCK') lowCount += 1;
      else outCount += 1;
    }

    return {
      units,
      costValue,
      retailValue,
      multiPriceCount,
      okCount,
      lowCount,
      outCount,
      attentionCount: lowCount + outCount,
    };
  }, [products]);

  function handleExportCsv() {
    const headers = [
      'Product Name',
      'Size',
      'Color',
      'Location',
      'Barcode',
      'Total Quantity',
      'Avg Unit Cost',
      'Total Cost Value',
      'Selling Price',
      'Low Stock Threshold',
      'Status',
    ];
    const rows = filtered.map((p) => [
      escapeCsvCell(p.name),
      escapeCsvCell(p.size ?? ''),
      escapeCsvCell(p.color ?? ''),
      escapeCsvCell(p.location ?? ''),
      escapeCsvCell(p.barcode ?? ''),
      escapeCsvCell(p.totalQuantity, true),
      escapeCsvCell(p.avgUnitCost.toFixed(2), true),
      escapeCsvCell(p.totalCostValue.toFixed(2), true),
      escapeCsvCell(p.sellingPrice !== null ? p.sellingPrice.toFixed(2) : '', true),
      escapeCsvCell(p.lowStockThreshold, true),
      escapeCsvCell(p.status),
    ]);
    const csv = `\uFEFF${[headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jdfashion-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function toggleExpand(productId: number) {
    if (expandedId === productId) {
      setExpandedId(null);
      return;
    }
    setActionError(null);
    setExpandedId(productId);
    try {
      const res = await api.getProductBatches(productId);
      setBatchesByProduct((prev) => ({ ...prev, [productId]: res.batches }));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to load product batches');
    }
  }

  async function handleArchive(product: ProductSummary) {
    setActionError(null);
    if (!window.confirm(`Archive "${product.name}"?`)) return;
    try {
      await api.archiveProduct(product.id);
      onRefresh();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to archive product');
    }
  }

  const safeTotal = Math.max(1, products.length);

  return (
    <div className="space-y-5">
      {actionError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {actionError}
        </div>
      )}

      {/* Top 3 Summary Cards (Matched to Overview's SVG Visual Card System) */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] transition hover:border-slate-300">
          <div className="px-5 pt-4 pb-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Active Catalog</span>
              <span className="font-mono-num inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <Boxes className="h-2.5 w-2.5" />
                {totals.multiPriceCount} multi-price
              </span>
            </div>
            <div className="mt-2.5 flex items-end justify-between gap-3">
              <div className="font-mono-num flex items-baseline gap-2">
                <span className="text-2xl font-bold tracking-tight text-slate-900">
                  {products.length}
                </span>
                <span className="text-xs font-medium text-slate-400">SKUs</span>
              </div>
              <div className="flex h-7 items-end gap-1 pb-0.5" aria-hidden="true">
                {[45, 70, 55, 90, 65, 85, 100].map((h, i) => (
                  <span
                    key={i}
                    style={{ height: `${h}%` }}
                    className={`w-1.5 rounded-t-xs ${
                      i >= 5 ? 'bg-emerald-500' : 'bg-emerald-200'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
            <span>{totals.units.toLocaleString()} total units</span>
            <span className="font-semibold text-emerald-700">Live catalog</span>
          </div>
        </div>

        <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] transition hover:border-slate-300">
          <div className="px-5 pt-4 pb-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Inventory Cost Value</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                <Wallet className="h-2.5 w-2.5" />
                FIFO basis
              </span>
            </div>
            <div className="mt-2.5 flex items-end justify-between gap-3">
              <div className="font-mono-num text-2xl font-bold tracking-tight text-slate-900">
                {totals.costValue.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </div>
              <svg viewBox="0 0 88 28" className="h-7 w-22 shrink-0 overflow-visible">
                <defs>
                  <linearGradient id="invValSpark" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M 2 22 C 16 20, 22 12, 34 15 C 46 18, 56 7, 70 9 C 78 10, 82 5, 86 4 L 86 27 L 2 27 Z"
                  fill="url(#invValSpark)"
                />
                <path
                  d="M 2 22 C 16 20, 22 12, 34 15 C 46 18, 56 7, 70 9 C 78 10, 82 5, 86 4"
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
          <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
            <span>Est. Retail</span>
            <span className="font-semibold text-slate-700">
              {totals.retailValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </span>
          </div>
        </div>

        <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] transition hover:border-slate-300">
          <div className="px-5 pt-4 pb-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Health Breakdown</span>
              <span className="font-mono-num text-[11px] font-semibold text-amber-600">
                {totals.attentionCount} alerts
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="relative h-14 w-14 shrink-0">
                  <svg viewBox="0 0 56 56" className="h-full w-full -rotate-90">
                    <circle cx="28" cy="28" r="22" fill="none" stroke="#F1F5F9" strokeWidth="6" />
                    {products.length > 0 && (
                      <>
                        <circle
                          cx="28"
                          cy="28"
                          r="22"
                          fill="none"
                          stroke="#10B981"
                          strokeWidth="6"
                          strokeDasharray={`${(totals.okCount / safeTotal) * (2 * Math.PI * 22)} ${2 * Math.PI * 22}`}
                          strokeDashoffset={0}
                        />
                        <circle
                          cx="28"
                          cy="28"
                          r="22"
                          fill="none"
                          stroke="#F59E0B"
                          strokeWidth="6"
                          strokeDasharray={`${(totals.lowCount / safeTotal) * (2 * Math.PI * 22)} ${2 * Math.PI * 22}`}
                          strokeDashoffset={-((totals.okCount / safeTotal) * (2 * Math.PI * 22))}
                        />
                        <circle
                          cx="28"
                          cy="28"
                          r="22"
                          fill="none"
                          stroke="#E11D48"
                          strokeWidth="6"
                          strokeDasharray={`${(totals.outCount / safeTotal) * (2 * Math.PI * 22)} ${2 * Math.PI * 22}`}
                          strokeDashoffset={-(((totals.okCount + totals.lowCount) / safeTotal) * (2 * Math.PI * 22))}
                        />
                      </>
                    )}
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="font-mono-num text-xs font-bold text-slate-900">
                      {products.length}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-xl font-bold tracking-tight text-slate-900">
                    {Math.round((totals.okCount / safeTotal) * 100)}%
                  </div>
                  <div className="text-[11px] text-slate-400">Healthy SKUs</div>
                </div>
              </div>
              <div className="font-mono-num space-y-0.5 text-right text-[11px]">
                <div className="font-semibold text-emerald-600">{totals.okCount} OK</div>
                <div className="font-semibold text-amber-600">{totals.lowCount} Low</div>
                <div className="font-semibold text-rose-600">{totals.outCount} Out</div>
              </div>
            </div>
          </div>
          <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
            <span>{products.length} active products</span>
            <span className="font-semibold text-amber-600">
              {totals.attentionCount} need attention
            </span>
          </div>
        </div>
      </div>

      {/* Main Inventory Table Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)]">
        {/* Search + Filter + Sort + Export Toolbar */}
        <div className="space-y-3 border-b border-slate-100 px-5 py-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search apparel by style, size, color, location, or barcode..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-4 pl-10 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowImportCsv(true)}
                className="inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100/80 sm:flex-none"
              >
                <Upload className="h-3.5 w-3.5 text-emerald-600" />
                Import CSV
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 sm:flex-none"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sizeFilter}
              onChange={(e) => setSizeFilter(e.target.value)}
              aria-label="Filter by size"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
            >
              <option value="ALL">All Sizes</option>
              {availableSizes.map((s) => (
                <option key={s} value={s}>
                  Size: {s}
                </option>
              ))}
            </select>

            {availableColors.length > 0 && (
              <select
                value={colorFilter}
                onChange={(e) => setColorFilter(e.target.value)}
                aria-label="Filter by color"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
              >
                <option value="ALL">All Colors</option>
                {availableColors.map((c) => (
                  <option key={c} value={c}>
                    Color: {c}
                  </option>
                ))}
              </select>
            )}

            {availableLocations.length > 0 && (
              <select
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                aria-label="Filter by location"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
              >
                <option value="ALL">All Locations</option>
                {availableLocations.map((loc) => (
                  <option key={loc} value={loc}>
                    Loc: {loc}
                  </option>
                ))}
              </select>
            )}

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Filter by status"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
            >
              <option value="ALL">All Status</option>
              <option value="OK">Healthy Only</option>
              <option value="LOW_STOCK">Low Stock</option>
              <option value="OUT_OF_STOCK">Out of Stock</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Sort inventory"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
            >
              <option value="name">Sort: Name (A–Z)</option>
              <option value="qty-asc">Sort: Stock (Low → High)</option>
              <option value="qty-desc">Sort: Stock (High → Low)</option>
              <option value="value-desc">Sort: Value (High → Low)</option>
            </select>
          </div>
        </div>

        {/* Size-Wise Balance Strip */}
        {sizeBalances.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Size Balance:
            </span>
            {sizeBalances.map(([sizeLabel, qty]) => {
              const filterVal = sizeLabel === 'Unassigned' ? '' : sizeLabel;
              const canonicalVal = filterVal
                ? (availableSizes.find((s) => s.toLowerCase() === filterVal.toLowerCase()) ?? filterVal)
                : '';
              const isSelected = canonicalVal !== '' && matchesSizeFilter(canonicalVal, sizeFilter);
              return (
                <button
                  key={sizeLabel}
                  type="button"
                  disabled={!canonicalVal}
                  onClick={() => setSizeFilter(isSelected ? 'ALL' : canonicalVal)}
                  className={`font-mono-num inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    isSelected
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200/80 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <span>{sizeLabel}</span>
                  <span className={isSelected ? 'text-emerald-300' : 'text-emerald-600'}>
                    {qty}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Mobile Expandable Card List */}
        <div className="divide-y divide-slate-100 md:hidden">
          {loading ? (
            <div className="px-4 py-10 text-center text-xs text-slate-400">
              Loading inventory...
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-400">
              No products match your filter.
            </div>
          ) : (
            filtered.map((p) => {
              const isExpanded = expandedId === p.id;
              const batches = batchesByProduct[p.id] ?? [];
              return (
                <div key={p.id} className="p-4">
                  <div
                    onClick={() => toggleExpand(p.id)}
                    className="flex cursor-pointer items-start justify-between gap-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ${
                          p.status === 'OK'
                            ? 'bg-emerald-50 text-emerald-600 ring-emerald-200/70'
                            : p.status === 'LOW_STOCK'
                              ? 'bg-amber-50 text-amber-600 ring-amber-200/70'
                              : 'bg-rose-50 text-rose-600 ring-rose-200/70'
                        }`}
                      >
                        <Package className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-slate-900">{p.name}</span>
                          <SizeColorBadges size={p.size} color={p.color} />
                          <LocationBadge location={p.location} />
                        </div>
                        <div className="font-mono-num mt-0.5 text-[11px] text-slate-400">
                          {p.barcode ?? 'No barcode'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        p.status === 'OK'
                          ? 'bg-emerald-50 text-emerald-700'
                          : p.status === 'LOW_STOCK'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {p.status === 'OK' ? 'OK' : p.status === 'LOW_STOCK' ? 'Low' : 'Out'}
                    </span>
                  </div>

                  <div className="font-mono-num mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50/80 px-3 py-2 text-[11px]">
                    <div>
                      <span className="block text-[10px] text-slate-400">Stock</span>
                      <span className="font-bold text-slate-900">{p.totalQuantity}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">Avg Cost</span>
                      <span className="font-semibold text-slate-700">
                        {p.avgUnitCost.toFixed(0)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] text-slate-400">Value</span>
                      <span className="font-bold text-slate-900">
                        {p.totalCostValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleExpand(p.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      {p.activeBatchCount} {p.activeBatchCount === 1 ? 'batch' : 'batches'}
                    </button>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditProduct(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setLabelProduct(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Label
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArchive(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Archive
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                      {batches.length === 0 ? (
                        <div className="text-[11px] text-slate-400">No active stock batches.</div>
                      ) : (
                        batches.map((b, idx) => (
                          <div
                            key={b.id}
                            className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-[11px]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <span className="font-mono-num font-bold text-slate-900">
                                  Cost {b.unitCostPrice.toFixed(2)}
                                </span>
                                <span className="ml-2 text-slate-400">
                                  {idx === 0 ? 'Next FIFO' : `Queue #${idx + 1}`}
                                </span>
                              </div>
                              <span className="font-mono-num font-semibold text-emerald-700">
                                {b.quantityRemaining}/{b.quantityInitial} left
                              </span>
                            </div>
                            {b.supplierNote && (
                              <BatchNoteBox
                                note={b.supplierNote}
                                expanded={openNoteBatchId === b.id}
                                onToggle={() =>
                                  setOpenNoteBatchId((prev) => (prev === b.id ? null : b.id))
                                }
                              />
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3">Product</th>
                <th className="px-4 py-3">Price Layers</th>
                <th className="px-4 py-3 text-right">Stock</th>
                <th className="px-4 py-3 text-right">Avg Cost</th>
                <th className="px-4 py-3 text-right">Total Value</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-400">
                    Loading inventory...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-400">
                    No products match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const isExpanded = expandedId === p.id;
                  const batches = batchesByProduct[p.id] ?? [];
                  return (
                    <Fragment key={p.id}>
                      <tr
                        onClick={() => toggleExpand(p.id)}
                        className="group cursor-pointer transition hover:bg-slate-50/80"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <span className="text-slate-400">
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </span>
                            <div
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 transition ${
                                p.status === 'OK'
                                  ? 'bg-emerald-50 text-emerald-600 ring-emerald-200/70 group-hover:bg-emerald-600 group-hover:text-white group-hover:ring-emerald-600'
                                  : p.status === 'LOW_STOCK'
                                    ? 'bg-amber-50 text-amber-600 ring-amber-200/70 group-hover:bg-amber-500 group-hover:text-white group-hover:ring-amber-500'
                                    : 'bg-rose-50 text-rose-600 ring-rose-200/70 group-hover:bg-rose-600 group-hover:text-white group-hover:ring-rose-600'
                              }`}
                            >
                              <Package className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-slate-900 transition group-hover:text-slate-950">
                                  {p.name}
                                </span>
                                <SizeColorBadges size={p.size} color={p.color} />
                                <LocationBadge location={p.location} />
                              </div>
                              <div className="font-mono-num text-[11px] text-slate-400">
                                {p.barcode ?? 'No barcode'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-mono-num inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                            <Layers className="h-3 w-3 text-emerald-600" />
                            {p.activeBatchCount} {p.activeBatchCount === 1 ? 'batch' : 'batches'}
                          </span>
                        </td>
                        <td className="font-mono-num px-4 py-3 text-right text-xs font-bold text-slate-900">
                          {p.totalQuantity}
                        </td>
                        <td className="font-mono-num px-4 py-3 text-right text-slate-600">
                          {p.avgUnitCost.toFixed(2)}
                        </td>
                        <td className="font-mono-num px-4 py-3 text-right font-semibold text-slate-900">
                          {p.totalCostValue.toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              p.status === 'OK'
                                ? 'bg-emerald-50 text-emerald-700'
                                : p.status === 'LOW_STOCK'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {p.status === 'OK'
                              ? 'OK'
                              : p.status === 'LOW_STOCK'
                                ? 'Low'
                                : 'Out'}
                          </span>
                        </td>
                        <td
                          className="px-5 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setEditProduct(p)}
                              title="Edit product"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              title="Print barcode label"
                              onClick={() => setLabelProduct(p)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:border-emerald-600 hover:bg-emerald-600 hover:text-white active:scale-[0.97]"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              Label
                            </button>
                            <button
                              type="button"
                              title="Archive product"
                              onClick={() => handleArchive(p)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 transition hover:border-rose-600 hover:bg-rose-600 hover:text-white active:scale-[0.97]"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              Archive
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={7} className="px-8 py-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                Active Price Batches (FIFO Queue)
                              </span>
                              <span className="font-mono-num text-[11px] text-slate-500">
                                Alert min: <strong className="text-slate-700">{p.lowStockThreshold}</strong>
                                {p.sellingPrice !== null && (
                                  <>
                                    {' · '}Sell price:{' '}
                                    <strong className="text-slate-700">
                                      {p.sellingPrice.toFixed(2)}
                                    </strong>
                                  </>
                                )}
                              </span>
                            </div>

                            {batches.length === 0 ? (
                              <div className="mt-2 text-xs text-slate-400">
                                No remaining batches in stock.
                              </div>
                            ) : (
                              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {batches.map((b, idx) => {
                                  const remPct =
                                    b.quantityInitial > 0
                                      ? Math.round((b.quantityRemaining / b.quantityInitial) * 100)
                                      : 0;
                                  const batchValue = b.quantityRemaining * b.unitCostPrice;
                                  return (
                                    <div
                                      key={b.id}
                                      className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-3.5 text-xs shadow-2xs"
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-2">
                                          <div>
                                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                              Unit Cost
                                            </div>
                                            <div className="font-mono-num mt-0.5 text-sm font-bold text-slate-900">
                                              {b.unitCostPrice.toFixed(2)}
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            {b.unitCostPrice === 0 && (
                                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                                                Bonus
                                              </span>
                                            )}
                                            <span
                                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                                idx === 0
                                                  ? 'bg-emerald-50 text-emerald-700'
                                                  : 'bg-slate-100 text-slate-600'
                                              }`}
                                            >
                                              {idx === 0 ? 'Next FIFO' : `Queue #${idx + 1}`}
                                            </span>
                                          </div>
                                        </div>

                                        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                          <div
                                            style={{ width: `${remPct}%` }}
                                            className="h-full rounded-full bg-emerald-500"
                                          />
                                        </div>
                                        {b.supplierNote && (
                                          <BatchNoteBox
                                            note={b.supplierNote}
                                            expanded={openNoteBatchId === b.id}
                                            onToggle={() =>
                                              setOpenNoteBatchId((prev) =>
                                                prev === b.id ? null : b.id,
                                              )
                                            }
                                          />
                                        )}
                                      </div>

                                      <div className="font-mono-num mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                                        <span>
                                          {b.quantityRemaining}/{b.quantityInitial} left
                                        </span>
                                        <span className="font-semibold text-slate-700">
                                          Val {batchValue.toFixed(0)}
                                        </span>
                                        <span>{new Date(b.receivedAt).toLocaleDateString()}</span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] text-slate-500">
          <span>
            Showing {filtered.length} of {products.length} products
          </span>
          <span>Click any row to inspect FIFO price batches</span>
        </div>
      </section>

      {labelProduct && (
        <BarcodeLabelModal product={labelProduct} onClose={() => setLabelProduct(null)} />
      )}

      {editProduct && (
        <EditProductModal
          product={editProduct}
          products={products}
          onClose={() => setEditProduct(null)}
          onSaved={() => {
            setEditProduct(null);
            onRefresh();
          }}
        />
      )}

      {showImportCsv && (
        <ImportCsvModal
          onClose={() => setShowImportCsv(false)}
          onImported={() => {
            onRefresh();
          }}
        />
      )}
    </div>
  );
}
