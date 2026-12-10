import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDownToLine,
  Camera,
  CheckCircle2,
  Layers,
  Minus,
  Package,
  Plus,
  ScanBarcode,
  Search,
} from 'lucide-react';
import { normalizeBarcode, type ProductSummary, type StockBatchDto } from '../shared.ts';
import { api, ApiError } from '../api.ts';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner.ts';
import { playErrorBeep, playSuccessBeep } from '../utils/feedback.ts';
import { CameraScannerModal } from './CameraScannerModal.tsx';
import {
  InlineLocationEditor,
  InlineSizeEditor,
  LocationBadge,
  SiblingSizeStrip,
  SizeColorBadges,
  collectAvailableSizes,
  matchesSizeFilter,
} from './SizeSelector.tsx';

interface StockInTabProps {
  products: ProductSummary[];
  externalLoadedProduct?: ProductSummary | null;
  onClearExternalProduct?: () => void;
  onUnknownBarcode: (barcode: string) => void;
  onStockUpdated: () => void;
}

type ShelfFilter = 'ALL' | 'LOW_OR_OUT' | 'MULTI_PRICE';

export function StockInTab({
  products,
  externalLoadedProduct,
  onClearExternalProduct,
  onUnknownBarcode,
  onStockUpdated,
}: StockInTabProps) {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [shelfFilter, setShelfFilter] = useState<ShelfFilter>('ALL');
  const [sizeFilter, setSizeFilter] = useState<string>('ALL');
  const [selectedProduct, setSelectedProduct] = useState<ProductSummary | null>(null);
  const [batches, setBatches] = useState<StockBatchDto[]>([]);
  const [quantity, setQuantity] = useState('1');
  const [unitCostPrice, setUnitCostPrice] = useState('0');
  const [supplierNote, setSupplierNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [flash, setFlash] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [showCamera, setShowCamera] = useState(false);

  const scanInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const loadSeqRef = useRef(0);

  const focusScanner = useCallback(() => {
    setTimeout(() => {
      scanInputRef.current?.focus();
    }, 10);
  }, []);

  const loadProduct = useCallback(
    async (product: ProductSummary, preloadedBatches?: StockBatchDto[]) => {
      const seq = ++loadSeqRef.current;
      setSelectedProduct(product);
      setBatches(preloadedBatches ?? []);
      setQuantity('1');
      setUnitCostPrice(
        product.lastUnitCostPrice !== null ? String(product.lastUnitCostPrice) : '0',
      );
      setSupplierNote('');
      setIdempotencyKey(crypto.randomUUID());
      setFlash(null);

      if (!preloadedBatches) {
        try {
          const res = await api.getProductBatches(product.id);
          if (loadSeqRef.current !== seq) return;
          setBatches(res.batches);
        } catch (err) {
          if (loadSeqRef.current !== seq) return;
          setFlash({
            type: 'error',
            text: err instanceof ApiError ? err.message : 'Unable to load product batches',
          });
        }
      }

      setTimeout(() => {
        qtyInputRef.current?.focus();
        qtyInputRef.current?.select();
      }, 20);
    },
    [],
  );

  useEffect(() => {
    if (externalLoadedProduct) {
      loadProduct(externalLoadedProduct);
      onClearExternalProduct?.();
    }
  }, [externalLoadedProduct, loadProduct, onClearExternalProduct]);

  useEffect(() => {
    focusScanner();
  }, [focusScanner]);

  const handleScanCode = useCallback(
    async (rawCode: string) => {
      const code = normalizeBarcode(rawCode);
      if (!code) return;
      setBarcodeInput('');

      try {
        const res = await api.getByBarcode(code);
        playSuccessBeep();
        await loadProduct(res.product, res.batches);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          playErrorBeep();
          onUnknownBarcode(code);
          return;
        }
        playErrorBeep();
        setFlash({
          type: 'error',
          text: err instanceof ApiError ? err.message : 'Failed to look up barcode',
        });
        focusScanner();
      }
    },
    [focusScanner, loadProduct, onUnknownBarcode],
  );

  useBarcodeScanner({
    enabled: true,
    onScan: handleScanCode,
  });

  function handleBarcodeFormSubmit(e: FormEvent) {
    e.preventDefault();
    const raw = barcodeInput.trim();
    if (!raw) return;
    const q = raw.toLowerCase();
    const exactBarcode = products.find((p) => p.barcode?.toLowerCase() === q);
    if (exactBarcode) {
      handleScanCode(raw);
      return;
    }
    if (filteredShelf.length === 1 && filteredShelf[0]) {
      playSuccessBeep();
      setBarcodeInput('');
      void loadProduct(filteredShelf[0]);
      return;
    }
    handleScanCode(raw);
  }

  async function handleAddStock(e: FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;

    const qtyNum = Number(quantity);
    const costNum = Number(unitCostPrice);
    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      playErrorBeep();
      setFlash({ type: 'error', text: 'Quantity must be a positive whole number' });
      return;
    }
    if (!Number.isFinite(costNum) || costNum < 0) {
      playErrorBeep();
      setFlash({ type: 'error', text: 'Unit cost price cannot be negative' });
      return;
    }

    setSubmitting(true);
    setFlash(null);
    try {
      const res = await api.stockIn({
        productId: selectedProduct.id,
        quantity: qtyNum,
        unitCostPrice: costNum,
        supplierNote: supplierNote.trim() || undefined,
        idempotencyKey,
      });
      playSuccessBeep();
      setFlash({
        type: 'success',
        text: `Added +${qtyNum} of ${res.product.name} @ ${costNum.toFixed(2)} (Total: ${res.product.totalQuantity})`,
      });
      setSelectedProduct(null);
      setBatches([]);
      setIdempotencyKey(crypto.randomUUID());
      onStockUpdated();
      focusScanner();
    } catch (err) {
      playErrorBeep();
      setFlash({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Stock In failed',
      });
    } finally {
      setSubmitting(false);
    }
  }

  const availableSizes = useMemo(() => collectAvailableSizes(products), [products]);

  const filteredShelf = useMemo(() => {
    const q = barcodeInput.trim().toLowerCase();
    return products.filter((p) => {
      if (shelfFilter === 'LOW_OR_OUT' && p.status === 'OK') return false;
      if (shelfFilter === 'MULTI_PRICE' && p.activeBatchCount <= 1) return false;
      if (!matchesSizeFilter(p.size, sizeFilter)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.size && p.size.toLowerCase().includes(q)) ||
        (p.color && p.color.toLowerCase().includes(q)) ||
        (p.location && p.location.toLowerCase().includes(q))
      );
    });
  }, [products, shelfFilter, sizeFilter, barcodeInput]);

  const qtyNum = Math.max(0, Number(quantity) || 0);
  const costNum = Math.max(0, Number(unitCostPrice) || 0);
  const batchTotal = qtyNum * costNum;
  const priceChanged =
    selectedProduct?.lastUnitCostPrice !== null &&
    selectedProduct?.lastUnitCostPrice !== undefined &&
    costNum !== selectedProduct.lastUnitCostPrice;

  return (
    <div className="space-y-5">
      {/* Scanner Command Bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)]">
        <form onSubmit={handleBarcodeFormSubmit} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute top-3 left-3.5 h-5 w-5 text-emerald-600" />
            <input
              ref={scanInputRef}
              data-barcode-input="true"
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder="Scan hangtag barcode or search by style, size, SKU..."
              className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2.5 pr-4 pl-11 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowCamera(true)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:flex-none"
            >
              <Camera className="h-4 w-4 text-slate-500" />
              Camera
            </button>
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(5,150,105,0.28)] transition hover:bg-emerald-700 sm:flex-none"
            >
              <Search className="h-4 w-4" />
              Load SKU
            </button>
          </div>
        </form>
      </div>

      {flash && (
        <div
          className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            flash.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {flash.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
          <span>{flash.text}</span>
        </div>
      )}

      {selectedProduct ? (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left 7 cols: Receive Batch Form */}
          <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-600">
                  Receiving Stock Batch
                </div>
                <h2 className="mt-0.5 text-lg font-bold text-slate-900">{selectedProduct.name}</h2>
                <div className="font-mono-num mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{selectedProduct.barcode ?? 'No barcode'}</span>
                  <span>·</span>
                  <span>
                    On hand: <strong className="text-slate-900">{selectedProduct.totalQuantity}</strong>
                  </span>
                  <SizeColorBadges size={selectedProduct.size} color={selectedProduct.color} />
                  <LocationBadge location={selectedProduct.location} />
                </div>
                <div className="mt-2.5">
                  <InlineSizeEditor
                    product={selectedProduct}
                    onUpdated={(updated) => {
                      setSelectedProduct(updated);
                      onStockUpdated();
                    }}
                  />
                  <InlineLocationEditor
                    product={selectedProduct}
                    products={products}
                    onUpdated={(updated) => {
                      setSelectedProduct(updated);
                      onStockUpdated();
                    }}
                  />
                  <SiblingSizeStrip
                    product={selectedProduct}
                    products={products}
                    onSelect={(p) => void loadProduct(p)}
                  />
                </div>
              </div>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  selectedProduct.status === 'OK'
                    ? 'bg-emerald-50 text-emerald-700'
                    : selectedProduct.status === 'LOW_STOCK'
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-rose-50 text-rose-700'
                }`}
              >
                {selectedProduct.status === 'OK'
                  ? 'OK'
                  : selectedProduct.status === 'LOW_STOCK'
                    ? 'Low Stock'
                    : 'Out of Stock'}
              </span>
            </div>

            <form onSubmit={handleAddStock}>
              <div className="space-y-4 p-4 sm:p-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label htmlFor="si-qty" className="block text-xs font-semibold text-slate-700">
                      Quantity *
                    </label>
                    <div className="mt-1.5 flex h-10 items-center overflow-hidden rounded-xl border border-slate-200 bg-white transition focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/15">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => String(Math.max(1, (Number(q) || 1) - 1)))}
                        className="flex h-full w-10 shrink-0 items-center justify-center border-r border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        ref={qtyInputRef}
                        id="si-qty"
                        type="number"
                        min={1}
                        required
                        value={quantity}
                        onChange={(e) => setQuantity(e.target.value)}
                        className="font-mono-num h-full min-w-0 flex-1 bg-transparent px-2 text-center text-sm font-bold text-slate-900 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => String((Number(q) || 0) + 1))}
                        className="flex h-full w-10 shrink-0 items-center justify-center border-l border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="si-cost" className="text-xs font-semibold text-slate-700">
                        Unit Cost Price *
                      </label>
                      {priceChanged && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                          New price layer
                        </span>
                      )}
                    </div>
                    <input
                      id="si-cost"
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={unitCostPrice}
                      onChange={(e) => setUnitCostPrice(e.target.value)}
                      className="font-mono-num mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3.5 text-base font-bold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="si-note" className="block text-xs font-semibold text-slate-700">
                    Supplier / Invoice Note <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="si-note"
                    type="text"
                    value={supplierNote}
                    onChange={(e) => setSupplierNote(e.target.value)}
                    placeholder="e.g. Wholesale lot #42"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
                <div className="font-mono-num text-xs text-slate-500">
                  Batch Cost:{' '}
                  <strong className="text-sm text-slate-900">
                    {batchTotal.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProduct(null);
                      focusScanner();
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(5,150,105,0.28)] transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" />
                    {submitting ? 'Adding...' : 'Add Stock'}
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Right 5 cols: Active Price Batches Inspector */}
          <section className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] lg:col-span-5">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Layers className="h-4 w-4 text-emerald-600" />
                  Existing Price Batches
                </span>
                <span className="font-mono-num rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                  {batches.length}
                </span>
              </div>

              {batches.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                  No active batches. This will create batch #1.
                </div>
              ) : (
                <div className="mt-3.5 divide-y divide-slate-100">
                  {batches.map((b) => (
                    <div key={b.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <div className="font-mono-num font-bold text-slate-900">
                          {b.unitCostPrice.toFixed(2)}
                          {b.unitCostPrice === 0 && (
                            <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                              Zero-cost
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {new Date(b.receivedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <span className="font-mono-num rounded-lg bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 ring-1 ring-slate-200/80">
                        {b.quantityRemaining} / {b.quantityInitial}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="font-mono-num border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] text-slate-500">
              New deliveries always create a separate batch.
            </div>
          </section>
        </div>
      ) : (
        /* Structured Quick-Select Product Table */
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
            <div className="text-xs font-semibold text-slate-700">
              Apparel Catalog{' '}
              <span className="font-mono-num ml-1 text-[11px] font-medium text-slate-400">
                ({filteredShelf.length})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                aria-label="Filter by size"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              >
                <option value="ALL">All Sizes</option>
                {availableSizes.map((s) => (
                  <option key={s} value={s}>
                    Size: {s}
                  </option>
                ))}
              </select>

              <select
                value={shelfFilter}
                onChange={(e) => setShelfFilter(e.target.value as ShelfFilter)}
                aria-label="Filter products"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              >
                <option value="ALL">All Products ({products.length})</option>
                <option value="LOW_OR_OUT">Needs Restock</option>
                <option value="MULTI_PRICE">Multi-Price Batches</option>
              </select>
            </div>
          </div>

          {filteredShelf.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No products match this filter.
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="divide-y divide-slate-100 md:hidden">
                {filteredShelf.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => loadProduct(p)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition active:bg-slate-50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70">
                        <Package className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-slate-900">{p.name}</span>
                          <SizeColorBadges size={p.size} color={p.color} />
                          <LocationBadge location={p.location} />
                        </div>
                        <div className="font-mono-num mt-0.5 text-[11px] text-slate-400">
                          {p.barcode ?? 'No barcode'} · {p.activeBatchCount}{' '}
                          {p.activeBatchCount === 1 ? 'batch' : 'batches'}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <span
                        className={`font-mono-num inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          p.status === 'OK'
                            ? 'bg-emerald-50 text-emerald-700'
                            : p.status === 'LOW_STOCK'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {p.totalQuantity}
                      </span>
                      <div className="font-mono-num mt-1 text-[11px] text-slate-500">
                        {p.lastUnitCostPrice !== null ? `Cost ${p.lastUnitCostPrice.toFixed(0)}` : 'No cost'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Product</th>
                    <th className="px-4 py-3">Price Layers</th>
                    <th className="px-4 py-3 text-right">Last Cost</th>
                    <th className="px-4 py-3 text-right">On Hand</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredShelf.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => loadProduct(p)}
                      className="group cursor-pointer transition hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70 transition group-hover:bg-emerald-600 group-hover:text-white">
                            <Package className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-slate-900">{p.name}</span>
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
                        <span className="font-mono-num inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                          <Layers className="h-3 w-3 text-emerald-600" />
                          {p.activeBatchCount} {p.activeBatchCount === 1 ? 'batch' : 'batches'}
                        </span>
                      </td>
                      <td className="font-mono-num px-4 py-3 text-right text-xs font-semibold text-slate-700">
                        {p.lastUnitCostPrice !== null ? p.lastUnitCostPrice.toFixed(2) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`font-mono-num inline-flex rounded-full px-3 py-1 text-xs font-bold ${
                            p.status === 'OK'
                              ? 'bg-emerald-50 text-emerald-700'
                              : p.status === 'LOW_STOCK'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {p.totalQuantity}
                        </span>
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <span className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition group-hover:border-emerald-600 group-hover:bg-emerald-600 group-hover:text-white">
                          Receive
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </>
          )}
          <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
            <span>Showing {filteredShelf.length} products</span>
            <span>Click any row or scan barcode</span>
          </div>
        </section>
      )}

      {showCamera && (
        <CameraScannerModal
          onDetected={(code) => {
            setShowCamera(false);
            handleScanCode(code);
          }}
          onClose={() => {
            setShowCamera(false);
            focusScanner();
          }}
        />
      )}
    </div>
  );
}
