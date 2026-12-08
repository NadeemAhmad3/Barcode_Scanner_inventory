import { ArrowUpRight } from 'lucide-react';

interface StockHealthRingCardProps {
  totalSkus: number;
  okCount: number;
  lowCount: number;
  outCount: number;
  onInspectInventory: () => void;
}

export function StockHealthRingCard({
  totalSkus,
  okCount,
  lowCount,
  outCount,
  onInspectInventory,
}: StockHealthRingCardProps) {
  const safeTotal = Math.max(1, totalSkus);
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const okLen = (okCount / safeTotal) * circumference;
  const lowLen = (lowCount / safeTotal) * circumference;
  const outLen = (outCount / safeTotal) * circumference;

  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] transition hover:border-slate-300">
      <div className="px-5 pt-4 pb-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">Stock Health</span>
          <button
            type="button"
            onClick={onInspectInventory}
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
          >
            Inspect
            <ArrowUpRight className="h-3 w-3" />
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="relative h-14 w-14 shrink-0">
              <svg viewBox="0 0 56 56" className="h-full w-full -rotate-90">
                <circle cx="28" cy="28" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="6" />
                {totalSkus > 0 && (
                  <>
                    <circle
                      cx="28"
                      cy="28"
                      r={radius}
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="6"
                      strokeDasharray={`${okLen} ${circumference}`}
                      strokeDashoffset={0}
                    />
                    <circle
                      cx="28"
                      cy="28"
                      r={radius}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="6"
                      strokeDasharray={`${lowLen} ${circumference}`}
                      strokeDashoffset={-okLen}
                    />
                    <circle
                      cx="28"
                      cy="28"
                      r={radius}
                      fill="none"
                      stroke="#E11D48"
                      strokeWidth="6"
                      strokeDasharray={`${outLen} ${circumference}`}
                      strokeDashoffset={-(okLen + lowLen)}
                    />
                  </>
                )}
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="font-mono-num text-xs font-bold text-slate-900">{totalSkus}</span>
              </div>
            </div>

            <div>
              <div className="font-mono-num text-xl font-bold tracking-tight text-slate-900">
                {Math.round((okCount / safeTotal) * 100)}%
              </div>
              <div className="text-[11px] text-slate-400">Healthy SKUs</div>
            </div>
          </div>

          <div className="font-mono-num space-y-0.5 text-right text-[11px]">
            <div className="text-emerald-600 font-semibold">{okCount} OK</div>
            <div className="text-amber-600 font-semibold">{lowCount} Low</div>
            <div className="text-rose-600 font-semibold">{outCount} Out</div>
          </div>
        </div>
      </div>

      <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
        <span>{totalSkus} active products</span>
        <span className="font-semibold text-amber-600">
          {lowCount + outCount} need attention
        </span>
      </div>
    </div>
  );
}
