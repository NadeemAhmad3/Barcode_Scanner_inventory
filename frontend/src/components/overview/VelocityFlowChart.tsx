import { useMemo, useState } from 'react';
import type { AnalyticsDto } from '../../api.ts';

interface VelocityFlowChartProps {
  series: AnalyticsDto['dailySeries'];
}

interface Point {
  x: number;
  y: number;
}

function buildSmoothPath(points: Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  let d = `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    const midX = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function VelocityFlowChart({ series }: VelocityFlowChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const totals = useMemo(() => {
    let inSum = 0;
    let outSum = 0;
    for (const d of series) {
      inSum += d.inUnits;
      outSum += d.outUnits;
    }
    return { inSum, outSum, net: inSum - outSum };
  }, [series]);

  const maxVal = Math.max(4, ...series.map((d) => Math.max(d.inUnits, d.outUnits)));
  const svgW = 680;
  const svgH = 200;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 24;
  const usableW = svgW - padL - padR;
  const usableH = svgH - padT - padB;

  const pointsIn: Point[] = series.map((d, idx) => ({
    x: series.length <= 1 ? padL + usableW / 2 : padL + (idx / (series.length - 1)) * usableW,
    y: padT + usableH - (d.inUnits / maxVal) * usableH,
  }));

  const pointsOut: Point[] = series.map((d, idx) => ({
    x: series.length <= 1 ? padL + usableW / 2 : padL + (idx / (series.length - 1)) * usableW,
    y: padT + usableH - (d.outUnits / maxVal) * usableH,
  }));

  const inPath = buildSmoothPath(pointsIn);
  const outPath = buildSmoothPath(pointsOut);
  const inArea =
    pointsIn.length > 0
      ? `${inPath} L ${pointsIn[pointsIn.length - 1]!.x.toFixed(1)} ${padT + usableH} L ${pointsIn[0]!.x.toFixed(1)} ${padT + usableH} Z`
      : '';
  const outArea =
    pointsOut.length > 0
      ? `${outPath} L ${pointsOut[pointsOut.length - 1]!.x.toFixed(1)} ${padT + usableH} L ${pointsOut[0]!.x.toFixed(1)} ${padT + usableH} Z`
      : '';

  const activeIdx = hoveredIdx !== null ? hoveredIdx : series.length - 1;
  const activeDay = activeIdx >= 0 ? series[activeIdx] : undefined;
  const activePointIn = activeIdx >= 0 ? pointsIn[activeIdx] : undefined;
  const activePointOut = activeIdx >= 0 ? pointsOut[activeIdx] : undefined;

  return (
    <section className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] transition hover:border-slate-300">
      <div className="px-5 pt-4 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xs font-semibold text-slate-500">7-Day Stock Flow</h2>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              In
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className="h-2 w-2 rounded-full bg-blue-600" />
              Out
            </span>
            {activeDay && (
              <div className="font-mono-num flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                <span className="text-slate-400">{activeDay.day.slice(5)}</span>
                <span className="text-emerald-600">+{activeDay.inUnits}</span>
                <span className="text-blue-600">-{activeDay.outUnits}</span>
              </div>
            )}
          </div>
        </div>

        {series.length === 0 ? (
          <div className="mt-4 flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
            No movements recorded in the last 7 days.
          </div>
        ) : (
          <div className="mt-3">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="h-48 w-full overflow-visible">
              <defs>
                <linearGradient id="velocityInGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="velocityOutGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563EB" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
                </linearGradient>
              </defs>

              {[0, 0.5, 1].map((r) => {
                const y = padT + usableH * r;
                const label = Math.round(maxVal * (1 - r));
                return (
                  <g key={r}>
                    <line
                      x1={padL}
                      x2={svgW - padR}
                      y1={y}
                      y2={y}
                      stroke={r === 1 ? '#CBD5E1' : '#F1F5F9'}
                      strokeDasharray={r === 1 ? undefined : '3 3'}
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      textAnchor="end"
                      className="font-mono-num fill-slate-400 text-[10px]"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              {activePointIn && (
                <line
                  x1={activePointIn.x}
                  x2={activePointIn.x}
                  y1={padT}
                  y2={padT + usableH}
                  stroke="#94A3B8"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              )}

              {inArea && <path d={inArea} fill="url(#velocityInGrad)" />}
              {outArea && <path d={outArea} fill="url(#velocityOutGrad)" />}
              {inPath && (
                <path
                  d={inPath}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              )}
              {outPath && (
                <path
                  d={outPath}
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
              )}

              {activePointIn && (
                <g>
                  <circle cx={activePointIn.x} cy={activePointIn.y} r="7.5" fill="#10B981" fillOpacity="0.16" />
                  <circle
                    cx={activePointIn.x}
                    cy={activePointIn.y}
                    r="4"
                    fill="#10B981"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                </g>
              )}
              {activePointOut && (
                <g>
                  <circle cx={activePointOut.x} cy={activePointOut.y} r="7.5" fill="#2563EB" fillOpacity="0.14" />
                  <circle
                    cx={activePointOut.x}
                    cy={activePointOut.y}
                    r="4"
                    fill="#2563EB"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                </g>
              )}

              {pointsIn.map((pt, idx) => (
                <g
                  key={series[idx]!.day}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="cursor-crosshair"
                >
                  <rect
                    x={pt.x - usableW / Math.max(2, series.length * 2)}
                    y={0}
                    width={usableW / Math.max(1, series.length)}
                    height={svgH}
                    fill="transparent"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={activeIdx === idx ? 4 : 2.5}
                    fill="#10B981"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                  {pointsOut[idx] && (
                    <circle
                      cx={pointsOut[idx].x}
                      cy={pointsOut[idx].y}
                      r={activeIdx === idx ? 4 : 2.5}
                      fill="#2563EB"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  )}
                  <text
                    x={pt.x}
                    y={svgH - 4}
                    textAnchor="middle"
                    className={`font-mono-num text-[10px] ${
                      activeIdx === idx ? 'fill-slate-900 font-bold' : 'fill-slate-400'
                    }`}
                  >
                    {series[idx]!.day.slice(5)}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        )}
      </div>

      <div className="font-mono-num flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2 text-[11px] text-slate-500">
        <span>
          7d Inbound <strong className="text-emerald-600">+{totals.inSum}</strong>
          <span className="mx-2 text-slate-300">·</span>
          Outbound <strong className="text-blue-600">-{totals.outSum}</strong>
        </span>
        <span className="font-semibold text-slate-700">
          Net {totals.net >= 0 ? `+${totals.net}` : totals.net} units
        </span>
      </div>
    </section>
  );
}
