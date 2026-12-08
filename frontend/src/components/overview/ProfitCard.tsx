interface ProfitCardProps {
  todayProfit: number;
  todayRevenue: number;
  todayIn: number;
  todayOut: number;
}

export function ProfitCard({
  todayProfit,
  todayRevenue,
  todayIn,
  todayOut,
}: ProfitCardProps) {
  const marginPct = todayRevenue > 0 ? Math.round((todayProfit / todayRevenue) * 100) : null;

  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] transition hover:border-slate-300">
      <div className="px-5 pt-4 pb-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">Today&apos;s Profit</span>
          {marginPct !== null ? (
            <span className="font-mono-num rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
              +{marginPct}% margin
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
              Today
            </span>
          )}
        </div>

        <div className="mt-2.5 flex items-end justify-between gap-3">
          <div className="font-mono-num text-2xl font-bold tracking-tight text-emerald-600">
            +{todayProfit.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>

          {/* Mini Volume Pulse Bars */}
          <div className="flex h-7 items-end gap-1 pb-0.5" aria-hidden="true">
            {[35, 60, 45, 80, 55, 95, 70].map((h, i) => (
              <span
                key={i}
                style={{ height: `${h}%` }}
                className={`w-1.5 rounded-t-xs ${
                  i >= 5 ? 'bg-emerald-500' : 'bg-emerald-200'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
        <span>Sales {todayRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
        <span>
          <span className="font-semibold text-emerald-600">+{todayIn} in</span>
          <span className="mx-1.5 text-slate-300">/</span>
          <span className="font-semibold text-blue-600">-{todayOut} out</span>
        </span>
      </div>
    </div>
  );
}
