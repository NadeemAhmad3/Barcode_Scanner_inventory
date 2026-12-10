import { ArrowDownLeft, ArrowUpRight, RotateCcw } from 'lucide-react';
import type { MovementDto } from '../../api.ts';

interface RecentActivityPanelProps {
  movements: MovementDto[];
  onViewAll: () => void;
}

export function RecentActivityPanel({ movements, onViewAll }: RecentActivityPanelProps) {
  const shown = movements.slice(0, 5);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] transition hover:border-slate-300">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <span className="text-xs font-semibold text-slate-500">Recent Activity</span>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800"
        >
          Full ledger
          <ArrowUpRight className="h-3 w-3" />
        </button>
      </div>

      {shown.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-slate-400">
          No stock movements recorded yet.
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="divide-y divide-slate-100 md:hidden">
            {shown.map((m) => {
              const isReturn = m.type === 'RETURN';
              const isIn =
                m.type === 'STOCK_IN' || m.type === 'RETURN' || m.type === 'ADJUSTMENT_IN';

              return (
                <div key={m.id} className="space-y-1.5 px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                          isReturn
                            ? 'bg-amber-50 text-amber-600'
                            : isIn
                              ? 'bg-emerald-50 text-emerald-600'
                              : 'bg-blue-50 text-blue-600'
                        }`}
                      >
                        {isReturn ? (
                          <RotateCcw className="h-3 w-3" />
                        ) : isIn ? (
                          <ArrowDownLeft className="h-3 w-3" />
                        ) : (
                          <ArrowUpRight className="h-3 w-3" />
                        )}
                      </span>
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {m.productName}
                      </span>
                    </div>
                    <span
                      className={`font-mono-num shrink-0 text-xs font-bold ${
                        isIn ? 'text-emerald-600' : 'text-blue-600'
                      }`}
                    >
                      {isIn ? '+' : '-'}
                      {m.quantity}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isReturn
                            ? 'bg-amber-50 text-amber-700'
                            : isIn
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {m.type.replace('_', ' ')}
                      </span>
                      <span className="truncate">{m.actor}</span>
                    </div>
                    <div className="font-mono-num flex shrink-0 items-center gap-2">
                      <span className="font-medium text-slate-700">
                        {m.totalCostValue.toFixed(2)}
                      </span>
                      <span className="text-slate-400">
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-2.5">Product</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Admin</th>
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-5 py-2.5 text-right">Cost Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((m) => {
                  const isReturn = m.type === 'RETURN';
                  const isIn =
                    m.type === 'STOCK_IN' || m.type === 'RETURN' || m.type === 'ADJUSTMENT_IN';

                  return (
                    <tr key={m.id} className="transition hover:bg-slate-50/60">
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                              isReturn
                                ? 'bg-amber-50 text-amber-600'
                                : isIn
                                  ? 'bg-emerald-50 text-emerald-600'
                                  : 'bg-blue-50 text-blue-600'
                            }`}
                          >
                            {isReturn ? (
                              <RotateCcw className="h-3 w-3" />
                            ) : isIn ? (
                              <ArrowDownLeft className="h-3 w-3" />
                            ) : (
                              <ArrowUpRight className="h-3 w-3" />
                            )}
                          </span>
                          <span className="font-semibold text-slate-900">{m.productName}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isReturn
                              ? 'bg-amber-50 text-amber-700'
                              : isIn
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {m.type.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">{m.actor}</td>
                      <td className="font-mono-num px-4 py-2.5 text-slate-400">
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="font-mono-num px-4 py-2.5 text-right font-bold">
                        <span className={isIn ? 'text-emerald-600' : 'text-blue-600'}>
                          {isIn ? '+' : '-'}
                          {m.quantity}
                        </span>
                      </td>
                      <td className="font-mono-num px-5 py-2.5 text-right font-medium text-slate-700">
                        {m.totalCostValue.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="font-mono-num flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-500 sm:px-5">
        <span>Latest {shown.length} movements</span>
        <span>Append-only audit ledger</span>
      </div>
    </section>
  );
}
