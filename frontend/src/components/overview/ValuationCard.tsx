import { Layers } from 'lucide-react';

interface ValuationCardProps {
  totalCostValue: number;
  totalRetailValue: number;
  totalUnits: number;
  totalBatches: number;
}

export function ValuationCard({
  totalCostValue,
  totalRetailValue,
  totalUnits,
  totalBatches,
}: ValuationCardProps) {
  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] transition hover:border-slate-300">
      <div className="px-5 pt-4 pb-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">Stock Valuation</span>
          <span className="font-mono-num inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
            <Layers className="h-2.5 w-2.5" />
            {totalBatches} batches
          </span>
        </div>

        <div className="mt-2.5 flex items-end justify-between gap-3">
          <div className="font-mono-num text-2xl font-bold tracking-tight text-slate-900">
            {totalCostValue.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>

          {/* Crisp Mini Sparkline */}
          <svg viewBox="0 0 88 28" className="h-7 w-22 shrink-0 overflow-visible">
            <defs>
              <linearGradient id="valSpark" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M 2 22 C 16 20, 22 12, 34 15 C 46 18, 56 7, 70 9 C 78 10, 82 5, 86 4 L 86 27 L 2 27 Z"
              fill="url(#valSpark)"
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
        <span>{totalUnits.toLocaleString()} units in stock</span>
        <span className="font-semibold text-slate-700">
          Retail {totalRetailValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
        </span>
      </div>
    </div>
  );
}
