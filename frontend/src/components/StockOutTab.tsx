import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpFromLine,
  Camera,
  CheckCircle2,
  ChevronDown,
  Layers,
  Minus,
  Package,
  Plus,
  RotateCcw,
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

interface StockOutTabProps {
  products: ProductSummary[];
  externalLoadedProduct?: ProductSummary | null;
  onClearExternalProduct?: () => void;
  onUnknownBarcode: (barcode: string) => void;
  onStockUpdated: () => void;
}

type OutShelfFilter = 'IN_STOCK' | 'LOW_STOCK' | 'ALL';

export function StockOutTab({
  products,
  externalLoadedProduct,
  onClearExternalProduct,
  onUnknownBarcode,
  onStockUpdated,
}: StockOutTabProps) {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [shelfFilter, setShelfFilter] = useState<OutShelfFilter>('IN_STOCK');
  const [sizeFilter, setSizeFilter] = useState<string>('ALL');
  const [selectedProduct, setSelectedProduct] = useState<ProductSummary | null>(null);
  const [batches, setBatches] = useState<StockBatchDto[]>([]);
  const [quantity, setQuantity] = useState('1');
  const [unitSellingPrice, setUnitSellingPrice] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [shortageQty, setShortageQty] = useState<number | null>(null);
  const [lastOutMovement, setLastOutMovement] = useState<{
    id: number;
    productName: string;
    quantity: number;
  } | null>(null);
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
      setUnitSellingPrice(product.sellingPrice !== null ? String(product.sellingPrice) : '');
      setSelectedBatchId('');
      setShowAdvanced(false);
      setNote('');
      setShortageQty(null);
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

      if (selectedProduct && selectedProduct.barcode === code) {
        playSuccessBeep();
        setQuantity((prev) => String((Number(prev) || 0) + 1));
        return;
      }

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
    [focusScanner, loadProduct, onUnknownBarcode, selectedProduct],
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
    if (filteredShelf.length === 1 && filteredShelf[0] && filteredShelf[0].totalQuantity > 0) {
      playSuccessBeep();
      setBarcodeInput('');
      void loadProduct(filteredShelf[0]);
      return;
    }
    handleScanCode(raw);
  }

  async function executeDeduct(qtyToDeduct: number) {
    if (!selectedProduct) return;
    setSubmitting(true);
    setFlash(null);
    setShortageQty(null);

    try {
      const res = await api.stockOut({
        productId: selectedProduct.id,
        quantity: qtyToDeduct,
        unitSellingPrice: unitSellingPrice.trim() ? Number(unitSellingPrice) : null,
        batchId: selectedBatchId ? Number(selectedBatchId) : undefined,
        note: note.trim() || undefined,
        idempotencyKey,
      });
      playSuccessBeep();
      setLastOutMovement({
        id: res.movement.id,
        productName: res.product.name,
        quantity: qtyToDeduct,
      });
      setFlash({
        type: 'success',
        text: `Deducted -${qtyToDeduct} of ${res.product.name} (Remaining: ${res.product.totalQuantity})`,
      });
      setSelectedProduct(null);
      setBatches([]);
      setIdempotencyKey(crypto.randomUUID());
      onStockUpdated();
      focusScanner();
    } catch (err) {
      playErrorBeep();
      if (err instanceof ApiError) {
        const avail = err.data?.availableQuantity;
        if (err.status === 409 && typeof avail === 'number' && avail > 0) {
          setShortageQty(avail);
        }
        setFlash({ type: 'error', text: err.message });
      } else {
        setFlash({ type: 'error', text: 'Stock Out failed' });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const qtyNum = Number(quantity);
    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      playErrorBeep();
      setFlash({ type: 'error', text: 'Quantity must be a positive whole number' });
      return;
    }
    await executeDeduct(qtyNum);
  }

  async function handleUndoLast() {
    if (!lastOutMovement) return;
    try {
      await api.returnStock({
        originalMovementId: lastOutMovement.id,
        quantity: lastOutMovement.quantity,
        note: 'Undo last Stock Out',
        idempotencyKey: crypto.randomUUID(),
      });
      playSuccessBeep();
      setFlash({
        type: 'success',
        text: `Reversed -${lastOutMovement.quantity} of ${lastOutMovement.productName}`,
      });
      setLastOutMovement(null);
      onStockUpdated();
      focusScanner();
    } catch (err) {
      playErrorBeep();
      setFlash({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Undo failed',
      });
    }
  }

  const availableSizes = useMemo(() => collectAvailableSizes(products), [products]);

  const filteredShelf = useMemo(() => {
    const q = barcodeInput.trim().toLowerCase();
    return products.filter((p) => {
      if (shelfFilter === 'IN_STOCK' && p.totalQuantity === 0) return false;
      if (shelfFilter === 'LOW_STOCK' && p.status !== 'LOW_STOCK') return false;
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

  // Live FIFO deduction preview across active batches
  const fifoPreview = useMemo(() => {
    const reqQty = Math.max(0, Number(quantity) || 0);
    const activeBatches = selectedBatchId
      ? batches.filter((b) => b.id === Number(selectedBatchId))
      : batches;

    let rem = reqQty;
    let totalCost = 0;
    const plan: { batch: StockBatchDto; take: number }[] = [];

    for (const b of activeBatches) {
      if (rem <= 0) break;
      const take = Math.min(b.quantityRemaining, rem);
      if (take > 0) {
        plan.push({ batch: b, take });
        totalCost += take * b.unitCostPrice;
        rem -= take;
      }
    }

    const sellUnit = unitSellingPrice.trim() ? Number(unitSellingPrice) : null;
    const revenue = sellUnit !== null ? sellUnit * (reqQty - rem) : null;
    const profit = revenue !== null ? revenue - totalCost : null;

    return { plan, totalCost, shortfall: rem, revenue, profit };
  }, [batches, quantity, selectedBatchId, unitSellingPrice]);

  return (
    <div className="space-y-5">
      {/* Scanner Command Bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)]">
        <form onSubmit={handleBarcodeFormSubmit} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute top-3 left-3.5 h-5 w-5 text-blue-600" />
            <input
              ref={scanInputRef}
              data-barcode-input="true"
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder="Scan hangtag barcode or search garment to deduct (re-scan to +1)..."
              className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2.5 pr-4 pl-11 text-sm text-slate-900 transition outline-none focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/15"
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
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 sm:flex-none"
            >
              <Search className="h-4 w-4" />
              Load SKU
            </button>
          </div>
        </form>
      </div>

      {flash && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            flash.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {flash.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
            <span>{flash.text}</span>
          </div>

          <div className="flex items-center gap-2">
            {shortageQty !== null && selectedProduct && (
              <button
                type="button"
                onClick={() => executeDeduct(shortageQty)}
                className="rounded-lg bg-rose-700 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Sell Available ({shortageQty})
              </button>
            )}
            {flash.type === 'success' && lastOutMovement && (
              <button
                type="button"
                onClick={handleUndoLast}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Undo
              </button>
            )}
          </div>
        </div>
      )}

      {selectedProduct ? (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left 7 cols: Deduct Form */}
          <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-blue-600">
                  FIFO Stock Deduction
                </div>
                <h2 className="mt-0.5 text-lg font-bold text-slate-900">{selectedProduct.name}</h2>
                <div className="font-mono-num mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{selectedProduct.barcode ?? 'No barcode'}</span>
                  <span>·</span>
                  <span>
                    Available:{' '}
                    <strong className="text-slate-900">{selectedProduct.totalQuantity}</strong>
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

            <form onSubmit={handleSubmit}>
              <div className="space-y-4 p-4 sm:p-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label htmlFor="so-qty" className="block text-xs font-semibold text-slate-700">
                      Quantity to Deduct *
                    </label>
                    <div className="mt-1.5 flex h-10 items-center overflow-hidden rounded-xl border border-slate-200 bg-white transition focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => String(Math.max(1, (Number(q) || 1) - 1)))}
                        className="flex h-full w-10 shrink-0 items-center justify-center border-r border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        ref={qtyInputRef}
                        id="so-qty"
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
                    <label htmlFor="so-sell" className="block text-xs font-semibold text-slate-700">
                      Unit Selling Price <span className="font-normal text-slate-400">(Optional)</span>
                    </label>
                    <input
                      id="so-sell"
                      type="number"
                      min={0}
                      step="0.01"
                      value={unitSellingPrice}
                      onChange={(e) => setUnitSellingPrice(e.target.value)}
                      placeholder="e.g. 1650"
                      className="font-mono-num mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3.5 text-base font-bold text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="so-note" className="block text-xs font-semibold text-slate-700">
                    Sale / Dispatch Note <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="so-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Counter sale"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>

                {batches.length > 1 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowAdvanced(!showAdvanced)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
                    >
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition ${showAdvanced ? 'rotate-180' : ''}`}
                      />
                      Advanced: Override FIFO batch
                    </button>
                    {showAdvanced && (
                      <select
                        value={selectedBatchId}
                        onChange={(e) => setSelectedBatchId(e.target.value)}
                        className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600"
                      >
                        <option value="">Automatic FIFO (Oldest batch first)</option>
                        {batches.map((b) => (
                          <option key={b.id} value={b.id}>
                            Batch #{b.id} — Cost {b.unitCostPrice.toFixed(2)} ({b.quantityRemaining} left)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
                <div className="font-mono-num flex items-center gap-4 text-xs text-slate-500">
                  <span>
                    FIFO Cost:{' '}
                    <strong className="text-slate-900">{fifoPreview.totalCost.toFixed(2)}</strong>
                  </span>
                  {fifoPreview.profit !== null && (
                    <span>
                      Est. Profit:{' '}
                      <strong
                        className={
                          fifoPreview.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }
                      >
                        {fifoPreview.profit >= 0 ? '+' : ''}
                        {fifoPreview.profit.toFixed(2)}
                      </strong>
                    </span>
                  )}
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
                    disabled={submitting || selectedProduct.totalQuantity === 0}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(37,99,235,0.28)] transition hover:bg-blue-700 active:scale-[0.98] disabled:opacity-50"
                  >
                    <ArrowUpFromLine className="h-3.5 w-3.5" />
                    {submitting ? 'Deducting...' : 'Deduct Stock'}
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Right 5 cols: Live FIFO Batch Breakdown */}
          <section className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] lg:col-span-5">
            <div className="p-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Layers className="h-4 w-4 text-blue-600" />
                  FIFO Deduction Plan
                </span>
                <span className="font-mono-num rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                  {batches.length} batches
                </span>
              </div>

              {batches.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-rose-500">
                  Out of stock — no remaining batches.
                </div>
              ) : (
                <div className="mt-3.5 divide-y divide-slate-100">
                  {batches.map((b) => {
                    const hit = fifoPreview.plan.find((p) => p.batch.id === b.id);
                    return (
                      <div
                        key={b.id}
                        className={`flex items-center justify-between py-2.5 text-xs ${
                          hit ? 'bg-blue-50/40 -mx-2 px-2 rounded-lg' : ''
                        }`}
                      >
                        <div>
                          <div className="font-mono-num font-bold text-slate-900">
                            Cost {b.unitCostPrice.toFixed(2)}
                          </div>
                          <div className="font-mono-num text-[11px] text-slate-400">
                            {b.quantityRemaining} available
                          </div>
                        </div>
                        {hit ? (
                          <span className="font-mono-num rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            -{hit.take}
                          </span>
                        ) : (
                          <span className="font-mono-num text-[11px] text-slate-400">untouched</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="font-mono-num border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] text-slate-500">
              {fifoPreview.shortfall > 0
                ? `Short by ${fifoPreview.shortfall} units`
                : 'Exact batch cost snapshotted on deduct'}
            </div>
          </section>
        </div>
      ) : (
        /* Structured Quick-Select Product Table */
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
            <div className="text-xs font-semibold text-slate-700">
              Available Apparel{' '}
              <span className="font-mono-num ml-1 text-[11px] font-medium text-slate-400">
                ({filteredShelf.length})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                aria-label="Filter by size"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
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
                onChange={(e) => setShelfFilter(e.target.value as OutShelfFilter)}
                aria-label="Filter products"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value="IN_STOCK">In Stock Only</option>
                <option value="LOW_STOCK">Low Stock Only</option>
                <option value="ALL">All Products ({products.length})</option>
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
                    disabled={p.totalQuantity === 0}
                    onClick={() => {
                      if (p.totalQuantity > 0) loadProduct(p);
                    }}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition ${
                      p.totalQuantity > 0 ? 'active:bg-slate-50' : 'opacity-50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-200/70">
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
                        {p.sellingPrice !== null ? `Sell ${p.sellingPrice.toFixed(0)}` : 'No price'}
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
                    <th className="px-4 py-3 text-right">Sell Price</th>
                    <th className="px-4 py-3 text-right">Available</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredShelf.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => {
                        if (p.totalQuantity > 0) loadProduct(p);
                      }}
                      className={`group transition ${
                        p.totalQuantity > 0
                          ? 'cursor-pointer hover:bg-slate-50/80'
                          : 'opacity-50'
                      }`}
                    >
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-200/70 transition group-hover:bg-blue-600 group-hover:text-white">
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
                          <Layers className="h-3 w-3 text-blue-600" />
                          {p.activeBatchCount} {p.activeBatchCount === 1 ? 'batch' : 'batches'}
                        </span>
                      </td>
                      <td className="font-mono-num px-4 py-3 text-right text-xs font-semibold text-slate-700">
                        {p.sellingPrice !== null ? p.sellingPrice.toFixed(2) : '—'}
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
                        <span className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition group-hover:border-blue-600 group-hover:bg-blue-600 group-hover:text-white">
                          Deduct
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
