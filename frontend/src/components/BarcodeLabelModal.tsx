import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Printer, ScanBarcode, X } from 'lucide-react';
import type { ProductSummary } from '../shared.ts';

interface BarcodeLabelModalProps {
  product: ProductSummary;
  onClose: () => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function BarcodeLabelModal({ product, onClose }: BarcodeLabelModalProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const code = product.barcode;

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  useEffect(() => {
    setBarcodeError(null);
    if (!code || !svgRef.current) return;
    try {
      JsBarcode(svgRef.current, code, {
        format: 'CODE128',
        width: 2,
        height: 52,
        displayValue: true,
        font: 'JetBrains Mono, monospace',
        fontSize: 13,
        margin: 6,
        background: '#ffffff',
        lineColor: '#0F172A',
      });
    } catch {
      setBarcodeError('Unable to render barcode for this code');
    }
  }, [code]);

  const metaLine = [product.size ? `Size: ${product.size}` : null, product.color]
    .filter(Boolean)
    .join(' · ');

  function handlePrintLabel() {
    if (!code || !svgRef.current) return;

    const svgMarkup = svgRef.current.outerHTML;
    const priceMarkup =
      product.sellingPrice !== null
        ? `<div class="price">Price: ${product.sellingPrice.toFixed(2)}</div>`
        : '';
    const metaMarkup = metaLine ? `<div class="meta">${escapeHtml(metaLine)}</div>` : '';

    const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(product.name)}</title>
    <style>
      @page {
        size: 76mm 51mm;
        margin: 2mm;
      }
      * {
        box-sizing: border-box;
      }
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background: #ffffff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #0F172A;
      }
      .label {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: 2mm;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .barcode svg {
        max-width: 100%;
        height: auto;
        display: block;
      }
      .title {
        margin-top: 2mm;
        font-size: 11pt;
        font-weight: 700;
        line-height: 1.2;
        max-width: 100%;
        word-break: break-word;
      }
      .meta {
        margin-top: 1mm;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 9pt;
        font-weight: 600;
        color: #334155;
      }
      .price {
        margin-top: 1mm;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 9pt;
        font-weight: 700;
      }
    </style>
  </head>
  <body>
    <div class="label">
      <div class="barcode">${svgMarkup}</div>
      <div class="title">${escapeHtml(product.name)}</div>
      ${metaMarkup}
      ${priceMarkup}
    </div>
  </body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '0';
    iframe.style.width = '76mm';
    iframe.style.height = '51mm';
    iframe.style.opacity = '0';
    iframe.style.border = '0';
    iframe.style.pointerEvents = 'none';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const win = iframe.contentWindow;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      iframe.remove();
    };
    win.onafterprint = cleanup;
    // Call print() synchronously inside the click handler so iOS Safari / Android Chrome preserve user gesture activation.
    win.focus();
    win.print();
    setTimeout(cleanup, 60_000);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-xs sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-6 sm:py-4">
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

        {/* Sticker Preview Stage: Barcode on Top, Title & Size on Bottom */}
        <div className="bg-slate-50/70 px-4 py-5 sm:px-6 sm:py-6">
          <div className="mx-auto flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-4 py-4 text-center shadow-xs sm:px-6 sm:py-5">
            {code && !barcodeError ? (
              <svg ref={svgRef} className="max-w-full" aria-label={`Barcode ${code}`} />
            ) : barcodeError ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {barcodeError}
              </div>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                This product has no barcode assigned yet.
              </div>
            )}

            <div className="mt-2.5 text-sm font-bold text-slate-900">{product.name}</div>
            {metaLine && (
              <div className="font-mono-num mt-1 text-[11px] font-semibold text-slate-600">
                {metaLine}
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white px-4 py-3.5 sm:px-6 sm:py-4">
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
              disabled={!code || Boolean(barcodeError)}
              onClick={handlePrintLabel}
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
