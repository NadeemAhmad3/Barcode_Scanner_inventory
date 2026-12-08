import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, Plus } from 'lucide-react';
import type { ProductSummary } from '../../shared.ts';

interface MultiPriceWatchlistCardProps {
  multiPrice: ProductSummary[];
  attention: ProductSummary[];
  onRestock: (product: ProductSummary) => void;
}

export function MultiPriceWatchlistCard({
  multiPrice,
  attention,
  onRestock,
}: MultiPriceWatchlistCardProps) {
  const [tab, setTab] = useState<'prices' | 'restock'>(
    multiPrice.length > 0 ? 'prices' : 'restock',
  );

  const maxQty = Math.max(1, ...multiPrice.map((p) => p.totalQuantity));

  return (
    <section className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] transition hover:border-slate-300">
      <div className="px-5 pt-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab('prices')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 transition ${
                tab === 'prices'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-emerald-600" />
              Multi-Price
              <span className="font-mono-num text-[10px] text-slate-400">{multiPrice.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('restock')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 transition ${
                tab === 'restock'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              Restock
              {attention.length > 0 && (
                <span className="font-mono-num rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">
                  {attention.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {tab === 'prices' ? (
          multiPrice.length === 0 ? (
            <div className="mt-4 flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 text-center">
              <Layers className="h-5 w-5 text-slate-300" />
              <p className="mt-1.5 text-xs font-medium text-slate-500">
                No multi-price batches yet
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {multiPrice.map((p) => {
                const barPct = Math.max(12, Math.round((p.totalQuantity / maxQty) * 100));
                return (
                  <div key={p.id} className="group">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-slate-900">{p.name}</span>
                      <div className="font-mono-num flex shrink-0 items-center gap-2">
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          {p.activeBatchCount} prices
                        </span>
                        <span className="font-bold text-slate-900">{p.totalQuantity}</span>
                      </div>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          style={{ width: `${barPct}%` }}
                          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                        />
                      </div>
                      <span className="font-mono-num text-[10px] text-slate-400">
                        avg {p.avgUnitCost.toFixed(0)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : attention.length === 0 ? (
          <div className="mt-4 flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 text-center">
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            <p className="mt-1.5 text-xs font-semibold text-slate-800">All SKUs healthy</p>
          </div>
        ) : (
          <div className="mt-3.5 divide-y divide-slate-100">
            {attention.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-2.5">
                <div className="min-w-0 pr-2">
                  <div className="truncate text-xs font-semibold text-slate-900">{p.name}</div>
                  <div className="font-mono-num mt-0.5 text-[11px]">
                    <span
                      className={
                        p.status === 'OUT_OF_STOCK'
                          ? 'font-bold text-rose-600'
                          : 'font-bold text-amber-600'
                      }
                    >
                      {p.totalQuantity} left
                    </span>
                    <span className="text-slate-400"> · min {p.lowStockThreshold}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestock(p)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700 active:scale-[0.97]"
                >
                  <Plus className="h-3 w-3" />
                  Restock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
        <span>{tab === 'prices' ? 'FIFO oldest-batch first' : 'Below alert threshold'}</span>
        <span className="font-semibold text-slate-700">
          {tab === 'prices' ? `${multiPrice.length} tracked` : `${attention.length} alerts`}
        </span>
      </div>
    </section>
  );
}
