import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { Printer, ScanBarcode, X } from 'lucide-react';
import type { ProductSummary } from '../shared.ts';

interface BarcodeLabelModalProps {
  product: ProductSummary;
  onClose: () => void;
}

export function BarcodeLabelModal({ product, onClose }: BarcodeLabelModalProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const code = product.barcode;

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  useEffect(() => {
    if (!code || !svgRef.current) return;
    try {
      JsBarcode(svgRef.current, code, {
        format: 'CODE128',
        width: 2,
        height: 54,
        displayValue: true,
        font: 'JetBrains Mono, monospace',
        fontSize: 13,
        margin: 8,
        background: '#ffffff',
        lineColor: '#0F172A',
      });
    } catch {
      // Fallback handled by SVG aria-label
    }
  }, [code]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70">
              <ScanBarcode className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Printable Barcode Label</h2>
              <p className="text-[11px] text-slate-500">Hangtag &amp; adhesive garment label preview</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sticker Preview Stage */}
        <div className="bg-slate-50/70 px-6 py-6">
          <div className="print-label-area mx-auto flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-5 text-center shadow-xs">
            <div className="text-sm font-bold text-slate-900">{product.name}</div>
            {(product.size || product.color) && (
              <div className="font-mono-num mt-1 text-[11px] font-semibold text-slate-600">
                {[product.size ? `Size: ${product.size}` : null, product.color]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
            {code ? (
              <svg ref={svgRef} className="mt-2 max-w-full" aria-label={`Barcode ${code}`} />
            ) : (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                This product has no barcode assigned yet.
              </div>
            )}
            {product.sellingPrice !== null && (
              <div className="font-mono-num mt-2 inline-flex items-center rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800">
                Price: {product.sellingPrice.toFixed(2)}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-white px-6 py-4">
          <span className="font-mono-num rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            CODE-128
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!code}
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Label
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
