import { useEffect, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { STANDARD_SIZES, type ProductSummary } from '../shared.ts';
import { api } from '../api.ts';

export const PRESET_COLORS: { name: string; hex: string }[] = [
  { name: 'Black', hex: '#0F172A' },
  { name: 'White', hex: '#FFFFFF' },
  { name: 'Navy', hex: '#1E3A8A' },
  { name: 'Charcoal', hex: '#374151' },
  { name: 'Grey', hex: '#94A3B8' },
  { name: 'Olive', hex: '#4D5D3B' },
  { name: 'Khaki', hex: '#C3B091' },
  { name: 'Beige', hex: '#E6D5B8' },
  { name: 'Maroon', hex: '#7F1D1D' },
  { name: 'Indigo', hex: '#3730A3' },
];

export function parseColorTokens(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
}

export function getColorHex(name: string): string | null {
  const match = PRESET_COLORS.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  return match ? match.hex : null;
}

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
  const colors = parseColorTokens(color);
  if (!size && colors.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {size && (
        <span className="font-mono-num inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200/80">
          {size}
        </span>
      )}
      {colors.map((c) => {
        const hex = getColorHex(c);
        return (
          <span
            key={c}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-50/80 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200/70"
          >
            {hex && (
              <span
                className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/15"
                style={{ backgroundColor: hex }}
              />
            )}
            {c}
          </span>
        );
      })}
    </span>
  );
}

interface ColorSelectorProps {
  value: string;
  onChange: (nextValue: string) => void;
}

export function ColorSelector({ value, onChange }: ColorSelectorProps) {
  const selected = parseColorTokens(value);
  const [multiMode, setMultiMode] = useState(selected.length > 1);
  const [customColor, setCustomColor] = useState('');

  useEffect(() => {
    if (parseColorTokens(value).length > 1) {
      setMultiMode(true);
    }
  }, [value]);

  function toggleColor(name: string) {
    const exists = selected.some((c) => c.toLowerCase() === name.toLowerCase());
    if (!multiMode) {
      onChange(exists ? '' : name);
      return;
    }
    const next = exists
      ? selected.filter((c) => c.toLowerCase() !== name.toLowerCase())
      : [...selected, name];
    const joined = next.join(', ');
    if (joined.length <= 64) {
      onChange(joined);
    }
  }

  function addCustom() {
    const trimmed = customColor.trim();
    if (!trimmed) return;
    if (!multiMode) {
      onChange(trimmed.slice(0, 64));
      setCustomColor('');
      return;
    }
    const exists = selected.some((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (!exists) {
      const joined = [...selected, trimmed].join(', ');
      if (joined.length <= 64) {
        onChange(joined);
      }
    }
    setCustomColor('');
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">
          Color <span className="font-normal text-slate-400">(Optional)</span>
        </span>
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => {
              setMultiMode(false);
              if (selected.length > 1 && selected[0]) {
                onChange(selected[0]);
              }
            }}
            className={`rounded-md px-2 py-0.5 transition ${
              !multiMode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Single
          </button>
          <button
            type="button"
            onClick={() => setMultiMode(true)}
            className={`rounded-md px-2 py-0.5 transition ${
              multiMode
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Multi-Color
          </button>
        </div>
      </div>

      {/* Swatch Pills */}
      <div className="flex flex-wrap gap-1.5">
        {PRESET_COLORS.map((preset) => {
          const isActive = selected.some((c) => c.toLowerCase() === preset.name.toLowerCase());
          return (
            <button
              key={preset.name}
              type="button"
              onClick={() => toggleColor(preset.name)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                isActive
                  ? 'bg-slate-900 text-white ring-1 ring-slate-900'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/15"
                style={{ backgroundColor: preset.hex }}
              />
              <span>{preset.name}</span>
              {isActive && <Check className="h-3 w-3 text-emerald-400" />}
            </button>
          );
        })}
      </div>

      {/* Custom Color Input */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={customColor}
          onChange={(e) => setCustomColor(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder={multiMode ? 'Add custom color (e.g. Burgundy)...' : 'Or type custom color...'}
          maxLength={32}
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
        />
        <button
          type="button"
          disabled={!customColor.trim()}
          onClick={addCustom}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
          <span>Selected:</span>
          <SizeColorBadges size={null} color={selected.join(', ')} />
          <button
            type="button"
            onClick={() => onChange('')}
            className="ml-auto text-[11px] font-medium text-slate-400 hover:text-rose-600"
          >
            Clear
          </button>
        </div>
      )}
    </div>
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

interface InlineColorEditorProps {
  product: ProductSummary;
  onUpdated: (updated: ProductSummary) => void;
}

export function InlineColorEditor({ product, onUpdated }: InlineColorEditorProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(product.color ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(product.color ?? '');
    setOpen(false);
  }, [product.id, product.color]);

  async function saveColor() {
    setSaving(true);
    try {
      const res = await api.updateProduct(product.id, { color: draft.trim() || null });
      onUpdated(res.product);
      setOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-slate-500">Color:</span>
        {product.color ? (
          <SizeColorBadges size={null} color={product.color} />
        ) : (
          <span className="text-[11px] text-slate-400">Unassigned</span>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          {open ? 'Close' : product.color ? 'Change' : '+ Set Color'}
        </button>
      </div>

      {open && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <ColorSelector value={draft} onChange={setDraft} />
          <div className="mt-2.5 flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveColor()}
              className="rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Color'}
            </button>
          </div>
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
    (p) =>
      p.name.trim().toLowerCase() === product.name.trim().toLowerCase() && (p.size || p.color),
  );
  if (siblings.length <= 1) return null;

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-semibold text-slate-400">Variants in stock:</span>
      {siblings.map((s) => {
        const isCurrent = s.id === product.id;
        const label = [s.size, s.color].filter(Boolean).join(' · ');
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
            <span>{label}</span>
            <span className={isCurrent ? 'text-emerald-300' : 'text-slate-400'}>
              ({s.totalQuantity})
            </span>
          </button>
        );
      })}
    </div>
  );
}
