import { useEffect, useState } from 'react';
import { STANDARD_SIZES, type ProductSummary } from '../shared.ts';
import { api } from '../api.ts';

export function collectAvailableSizes(products: readonly ProductSummary[]): string[] {
  const custom = new Set<string>();
  const stdSet = new Set<string>(STANDARD_SIZES);
  for (const p of products) {
    if (p.size && !stdSet.has(p.size)) {
      custom.add(p.size);
    }
  }
  return [...STANDARD_SIZES, ...Array.from(custom).sort((a, b) => a.localeCompare(b))];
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

  useEffect(() => {
    const std = !product.size || (STANDARD_SIZES as readonly string[]).includes(product.size);
    setMode(product.size ? (std ? product.size : '__CUSTOM__') : '');
    setCustomVal(!std && product.size ? product.size : '');
  }, [product.id, product.size]);

  async function saveSize(nextSize: string | null) {
    setSaving(true);
    try {
      const res = await api.updateProduct(product.id, { size: nextSize });
      onUpdated(res.product);
    } finally {
      setSaving(false);
    }
  }

  return (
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
