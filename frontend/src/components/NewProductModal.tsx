import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PackagePlus, ScanBarcode, Sparkles, X } from 'lucide-react';
import { STANDARD_SIZES, type ProductSummary } from '../shared.ts';
import { api, ApiError } from '../api.ts';
import { LocationCombobox, collectAvailableLocations } from './SizeSelector.tsx';

interface NewProductModalProps {
  initialBarcode?: string;
  products?: readonly ProductSummary[];
  onClose: () => void;
  onCreated: (product: ProductSummary) => void;
}

export function NewProductModal({
  initialBarcode = '',
  products = [],
  onClose,
  onCreated,
}: NewProductModalProps) {
  const [barcode, setBarcode] = useState(initialBarcode);
  const [barcodeMode, setBarcodeMode] = useState<'manual' | 'auto'>('manual');
  const [name, setName] = useState('');
  const [sizeOption, setSizeOption] = useState<string>('M');
  const [customSize, setCustomSize] = useState('');
  const [color, setColor] = useState('');
  const [location, setLocation] = useState('');
  const locationOptions = useMemo(() => collectAvailableLocations(products), [products]);
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [sellingPrice, setSellingPrice] = useState('');
  const [openingQuantity, setOpeningQuantity] = useState('0');
  const [openingUnitCostPrice, setOpeningUnitCostPrice] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    const useAuto = barcodeMode === 'auto' || !barcode.trim();
    const resolvedSize =
      sizeOption === '__CUSTOM__'
        ? customSize.trim() || null
        : sizeOption
          ? sizeOption
          : null;

    try {
      const res = await api.createProduct({
        barcode: useAuto ? undefined : barcode.trim(),
        generateInternalBarcode: useAuto,
        name: name.trim(),
        size: resolvedSize,
        color: color.trim() || null,
        location: location.trim() || null,
        lowStockThreshold: Number(lowStockThreshold) || 0,
        sellingPrice: sellingPrice.trim() ? Number(sellingPrice) : null,
        openingQuantity: Number(openingQuantity) || 0,
        openingUnitCostPrice: Number(openingUnitCostPrice) || 0,
        idempotencyKey: crypto.randomUUID(),
      });
      onCreated(res.product);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create product');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <PackagePlus className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">New Product</h2>
              <p className="text-[11px] text-slate-500">
                Register a garment SKU and optional opening stock
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Product Name */}
          <div>
            <label htmlFor="np-name" className="block text-xs font-semibold text-slate-700">
              Product Name *
            </label>
            <input
              id="np-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Classic Oxford Shirt"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          {/* Size & Color */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="np-size" className="block text-xs font-semibold text-slate-700">
                Size
              </label>
              <select
                id="np-size"
                value={sizeOption}
                onChange={(e) => setSizeOption(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              >
                <option value="">No size</option>
                {STANDARD_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Add another size...</option>
              </select>
              {sizeOption === '__CUSTOM__' && (
                <input
                  type="text"
                  value={customSize}
                  onChange={(e) => setCustomSize(e.target.value)}
                  placeholder="e.g. 3XL, 32, Free Size"
                  maxLength={32}
                  required
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              )}
            </div>

            <div>
              <label htmlFor="np-color" className="block text-xs font-semibold text-slate-700">
                Color <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <input
                id="np-color"
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Navy, Charcoal, White"
                maxLength={64}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
          </div>

          {/* Storage Location */}
          <div>
            <label htmlFor="np-location" className="block text-xs font-semibold text-slate-700">
              Location <span className="font-normal text-slate-400">(Optional)</span>
            </label>
            <LocationCombobox
              id="np-location"
              value={location}
              onChange={setLocation}
              options={locationOptions}
              className="mt-1.5"
            />
          </div>

          {/* Barcode with Clear Segmented Switch */}
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="np-barcode" className="text-xs font-semibold text-slate-700">
                Barcode
              </label>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setBarcodeMode('manual')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                    barcodeMode === 'manual'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <ScanBarcode className="h-3 w-3" />
                  Scan / Type
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBarcodeMode('auto');
                    setBarcode('');
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                    barcodeMode === 'auto'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Auto-Generate
                </button>
              </div>
            </div>

            {barcodeMode === 'auto' ? (
              <div className="font-mono-num mt-1.5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                <span>Internal code will be generated automatically (INT-XXXXXXXX)</span>
              </div>
            ) : (
              <input
                id="np-barcode"
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Scan with barcode gun or type code..."
                className="font-mono-num mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            )}
          </div>

          {/* Threshold & Selling Price */}
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="np-threshold" className="block text-xs font-semibold text-slate-700">
                Low-Stock Alert
              </label>
              <input
                id="np-threshold"
                type="number"
                min={0}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="font-mono-num mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>

            <div>
              <label htmlFor="np-selling" className="block text-xs font-semibold text-slate-700">
                Selling Price <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <input
                id="np-selling"
                type="number"
                min={0}
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="e.g. 3450"
                className="font-mono-num mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
          </div>

          {/* Opening Stock Box */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Opening Stock Batch (Optional)
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="np-qty" className="block text-xs font-semibold text-slate-700">
                  Opening Qty
                </label>
                <input
                  id="np-qty"
                  type="number"
                  min={0}
                  value={openingQuantity}
                  onChange={(e) => setOpeningQuantity(e.target.value)}
                  className="font-mono-num mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>

              <div>
                <label htmlFor="np-cost" className="block text-xs font-semibold text-slate-700">
                  Unit Purchase Cost
                </label>
                <input
                  id="np-cost"
                  type="number"
                  min={0}
                  step="0.01"
                  value={openingUnitCostPrice}
                  onChange={(e) => setOpeningUnitCostPrice(e.target.value)}
                  className="font-mono-num mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(5,150,105,0.28)] transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50"
            >
              {saving ? 'Creating...' : 'Create Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
