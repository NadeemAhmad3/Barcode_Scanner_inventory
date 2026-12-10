import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { STANDARD_SIZES, type ProductSummary } from '../shared.ts';
import { api } from '../api.ts';

export function collectAvailableLocations(products: readonly ProductSummary[]): string[] {
  const seen = new Map<string, string>();
  for (const p of products) {
    const trimmed = p.location?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, trimmed);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

export function LocationBadge({ location }: { location: string | null }) {
  if (!location) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-blue-50/90 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 ring-1 ring-blue-200/70">
      <MapPin className="h-2.5 w-2.5 shrink-0" />
      <span>{location}</span>
    </span>
  );
}

export function collectAvailableSizes(products: readonly ProductSummary[]): string[] {
  const seenLower = new Map<string, string>();
  for (const s of STANDARD_SIZES) {
    seenLower.set(s.toLowerCase(), s);
  }
  const custom: string[] = [];
  for (const p of products) {
    const trimmed = p.size?.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seenLower.has(lower)) {
      seenLower.set(lower, trimmed);
      custom.push(trimmed);
    }
  }
  return [
    ...STANDARD_SIZES,
    ...custom.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
  ];
}

export function matchesSizeFilter(
  productSize: string | null | undefined,
  sizeFilter: string,
): boolean {
  if (sizeFilter === 'ALL') return true;
  return (productSize?.trim() ?? '').toLowerCase() === sizeFilter.trim().toLowerCase();
}

export function SizeColorBadges({
  size,
  color,
}: {
  size: string | null;
  color: string | null;
}) {
  if (!size && !color) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {size && (
        <span className="font-mono-num inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200/80">
          {size}
        </span>
      )}
      {color && (
        <span className="inline-flex items-center rounded-md bg-emerald-50/80 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200/70">
          {color}
        </span>
      )}
    </span>
  );
}

interface InlineSizeEditorProps {
  product: ProductSummary;
  onUpdated: (updated: ProductSummary) => void;
}

export function InlineSizeEditor({ product, onUpdated }: InlineSizeEditorProps) {
  const isStandard = !product.size || (STANDARD_SIZES as readonly string[]).includes(product.size);
  const [mode, setMode] = useState<string>(
    product.size ? (isStandard ? product.size : '__CUSTOM__') : '',
  );
  const [customVal, setCustomVal] = useState(!isStandard && product.size ? product.size : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const std = !product.size || (STANDARD_SIZES as readonly string[]).includes(product.size);
    setMode(product.size ? (std ? product.size : '__CUSTOM__') : '');
    setCustomVal(!std && product.size ? product.size : '');
    setError(null);
  }, [product.id, product.size]);

  async function saveSize(nextSize: string | null) {
    setSaving(true);
    setError(null);
    try {
      const res = await api.updateProduct(product.id, { size: nextSize });
      onUpdated(res.product);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save size');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[11px] font-semibold text-slate-500">Size:</label>
        <select
          value={mode}
          disabled={saving}
          onChange={(e) => {
            const val = e.target.value;
            setMode(val);
            if (val !== '__CUSTOM__') {
              void saveSize(val || null);
            }
          }}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-emerald-600"
        >
          <option value="">Unassigned</option>
          {STANDARD_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          <option value="__CUSTOM__">+ Add another...</option>
        </select>

        {mode === '__CUSTOM__' && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={customVal}
              onChange={(e) => setCustomVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !saving && customVal.trim()) {
                  e.preventDefault();
                  void saveSize(customVal.trim());
                }
              }}
              placeholder="Custom size"
              maxLength={32}
              className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 outline-none focus:border-emerald-600"
            />
            <button
              type="button"
              disabled={saving || !customVal.trim()}
              onClick={() => void saveSize(customVal.trim())}
              className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? '...' : 'Save'}
            </button>
          </div>
        )}
      </div>
      {error && <p className="text-[11px] font-medium text-red-600">{error}</p>}
    </div>
  );
}

interface SiblingSizeStripProps {
  product: ProductSummary;
  products: readonly ProductSummary[];
  onSelect: (p: ProductSummary) => void;
}

export function SiblingSizeStrip({ product, products, onSelect }: SiblingSizeStripProps) {
  const siblings = products.filter(
    (p) => p.name.trim().toLowerCase() === product.name.trim().toLowerCase() && p.size,
  );
  if (siblings.length <= 1) return null;

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-semibold text-slate-400">Sizes in stock:</span>
      {siblings.map((s) => {
        const isCurrent = s.id === product.id;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelect(s)}
            className={`font-mono-num inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold transition ${
              isCurrent
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>{s.size}</span>
            <span className={isCurrent ? 'text-emerald-300' : 'text-slate-400'}>
              ({s.totalQuantity})
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface LocationComboboxProps {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  options: readonly string[];
  placeholder?: string;
  onCommit?: (selectedValue: string) => void;
  className?: string;
}

export function LocationCombobox({
  id,
  value,
  onChange,
  options,
  placeholder = 'Type or select location (any language)...',
  onCommit,
  className = '',
}: LocationComboboxProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, value]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <div className="relative">
        <MapPin className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          type="text"
          dir="auto"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            } else if (e.key === 'Enter' && onCommit) {
              e.preventDefault();
              setOpen(false);
              onCommit(value);
            }
          }}
          placeholder={placeholder}
          maxLength={128}
          className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 text-sm text-slate-900 transition outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
        />
      </div>

      {open && (filtered.length > 0 || value.trim()) && (
        <div className="absolute z-40 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          <ul className="max-h-48 overflow-y-auto py-1 [scrollbar-width:thin]">
            {filtered.slice(0, 8).map((opt) => (
              <li key={opt}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(opt);
                    setOpen(false);
                    onCommit?.(opt);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-800"
                >
                  <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                  <span dir="auto" className="truncate">
                    {opt}
                  </span>
                </button>
              </li>
            ))}
            {value.trim() &&
              !options.some((o) => o.toLowerCase() === value.trim().toLowerCase()) && (
                <li className="border-t border-slate-100">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      const next = value.trim();
                      onChange(next);
                      setOpen(false);
                      onCommit?.(next);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
                  >
                    <MapPin className="h-3 w-3 shrink-0 text-emerald-600" />
                    <span dir="auto" className="truncate">
                      Use &ldquo;{value.trim()}&rdquo;
                    </span>
                  </button>
                </li>
              )}
          </ul>
          {filtered.length > 8 && (
            <div className="border-t border-slate-100 bg-slate-50/80 px-3 py-1.5 text-[10px] font-medium text-slate-400">
              Showing 8 of {filtered.length} locations — type to filter
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface InlineLocationEditorProps {
  product: ProductSummary;
  products: readonly ProductSummary[];
  onUpdated: (updated: ProductSummary) => void;
}

export function InlineLocationEditor({
  product,
  products,
  onUpdated,
}: InlineLocationEditorProps) {
  const [draft, setDraft] = useState(product.location ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = useMemo(() => collectAvailableLocations(products), [products]);

  useEffect(() => {
    setDraft(product.location ?? '');
    setError(null);
  }, [product.id, product.location]);

  async function saveLocation(val: string) {
    const trimmed = val.trim();
    const nextVal = trimmed ? trimmed : null;
    if ((product.location ?? null) === nextVal) return;

    setSaving(true);
    setError(null);
    try {
      const res = await api.updateProduct(product.id, { location: nextVal });
      onUpdated(res.product);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save location');
    } finally {
      setSaving(false);
    }
  }

  const isDirty = (draft.trim() || null) !== (product.location ?? null);

  return (
    <div className="mt-2 flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[11px] font-semibold text-slate-500">Location:</label>
        <LocationCombobox
          value={draft}
          onChange={setDraft}
          options={options}
          placeholder="Rack / Shelf / Bin (any language)..."
          onCommit={(val) => void saveLocation(val)}
          className="min-w-0 w-full sm:min-w-[210px] sm:flex-1 sm:max-w-xs"
        />
        {isDirty && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveLocation(draft)}
            className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        )}
      </div>
      {error && <p className="text-[11px] font-medium text-red-600">{error}</p>}
    </div>
  );
}
