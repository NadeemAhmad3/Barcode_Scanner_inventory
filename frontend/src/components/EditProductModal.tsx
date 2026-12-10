import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, X } from 'lucide-react';
import { STANDARD_SIZES, type ProductSummary } from '../shared.ts';
import { api, ApiError } from '../api.ts';
import { LocationCombobox, collectAvailableLocations } from './SizeSelector.tsx';

interface EditProductModalProps {
  product: ProductSummary;
  products?: readonly ProductSummary[];
  onClose: () => void;
  onSaved: (updated: ProductSummary) => void;
}

export function EditProductModal({
  product,
  products = [],
  onClose,
  onSaved,
}: EditProductModalProps) {
  const isStd = !product.size || (STANDARD_SIZES as readonly string[]).includes(product.size);
  const [name, setName] = useState(product.name);
  const [sizeOption, setSizeOption] = useState<string>(
    product.size ? (isStd ? product.size : '__CUSTOM__') : '',
  );
  const [customSize, setCustomSize] = useState(!isStd && product.size ? product.size : '');
  const [color, setColor] = useState(product.color ?? '');
  const [location, setLocation] = useState(product.location ?? '');
  const locationOptions = useMemo(() => collectAvailableLocations(products), [products]);
  const [lowStockThreshold, setLowStockThreshold] = useState(String(product.lowStockThreshold));
  const [sellingPrice, setSellingPrice] = useState(
    product.sellingPrice !== null ? String(product.sellingPrice) : '',
  );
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

    const resolvedSize =
      sizeOption === '__CUSTOM__'
        ? customSize.trim() || null
        : sizeOption
          ? sizeOption
          : null;

    try {
      const res = await api.updateProduct(product.id, {
        name: name.trim(),
        size: resolvedSize,
        color: color.trim() || null,
        location: location.trim() || null,
        lowStockThreshold: Number(lowStockThreshold) || 0,
        sellingPrice: sellingPrice.trim() ? Number(sellingPrice) : null,
      });
      onSaved(res.product);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update product');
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
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
              <Pencil className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Edit Garment SKU</h2>
              <p className="font-mono-num text-[11px] text-slate-500">
                {product.barcode ?? 'No barcode'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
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

          <div>
            <label htmlFor="ep-name" className="block text-xs font-semibold text-slate-700">
              Product Name *
            </label>
            <input
              id="ep-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="ep-size" className="block text-xs font-semibold text-slate-700">
                Size
              </label>
              <select
                id="ep-size"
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
              <label htmlFor="ep-color" className="block text-xs font-semibold text-slate-700">
                Color
              </label>
              <input
                id="ep-color"
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Navy, Charcoal, White"
                maxLength={64}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ep-location" className="block text-xs font-semibold text-slate-700">
              Location <span className="font-normal text-slate-400">(Optional)</span>
            </label>
            <LocationCombobox
              id="ep-location"
              value={location}
              onChange={setLocation}
              options={locationOptions}
              className="mt-1.5"
            />
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="ep-threshold" className="block text-xs font-semibold text-slate-700">
                Low-Stock Alert
              </label>
              <input
                id="ep-threshold"
                type="number"
                min={0}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="font-mono-num mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>

            <div>
              <label htmlFor="ep-selling" className="block text-xs font-semibold text-slate-700">
                Selling Price
              </label>
              <input
                id="ep-selling"
                type="number"
                min={0}
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="Optional"
                className="font-mono-num mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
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
              className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
