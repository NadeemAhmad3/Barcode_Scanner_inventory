import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import {
  api,
  ApiError,
  type CsvImportError,
  type CsvImportResponse,
} from '../api.ts';

interface ImportCsvModalProps {
  onClose: () => void;
  onImported: () => void;
}

const REFERENCE_COLUMNS = [
  'barcode',
  'name',
  'size',
  'color',
  'location',
  'quantity',
  'unit_cost_price',
  'selling_price',
  'low_stock_threshold',
  'supplier_note',
];

export function ImportCsvModal({ onClose, onImported }: ImportCsvModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState<string>('');
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [previewData, setPreviewData] = useState<CsvImportResponse | null>(null);
  const [errors, setErrors] = useState<CsvImportError[]>([]);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<CsvImportResponse | null>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !importing) onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, importing]);

  async function handleDownloadTemplate() {
    setDownloadingTemplate(true);
    setGeneralError(null);
    try {
      const text = await api.downloadImportTemplate();
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'jd-fashion-import-template.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Failed to download template');
    } finally {
      setDownloadingTemplate(false);
    }
  }

  async function processFile(file: File) {
    setGeneralError(null);
    setErrors([]);
    setPreviewData(null);
    setImportResult(null);

    if (file.size > 2 * 1024 * 1024) {
      setGeneralError('CSV file exceeds 2 MB limit. Please split into smaller batches.');
      return;
    }

    const text = await file.text();
    setFileName(file.name);
    setCsvText(text);
    setValidating(true);

    try {
      const res = await api.importProductsCsv(text, { dryRun: true });
      setPreviewData(res);
    } catch (err) {
      if (err instanceof ApiError && Array.isArray(err.data.errors)) {
        setErrors(err.data.errors as CsvImportError[]);
        setGeneralError(err.message);
      } else {
        setGeneralError(err instanceof Error ? err.message : 'Failed to validate CSV');
      }
    } finally {
      setValidating(false);
    }
  }

  async function handleConfirmImport() {
    if (!csvText || !previewData?.valid || importing) return;
    setImporting(true);
    setGeneralError(null);
    setErrors([]);

    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await api.importProductsCsv(csvText, {
        dryRun: false,
        idempotencyKey,
      });
      setImportResult(res);
      onImported();
    } catch (err) {
      if (err instanceof ApiError && Array.isArray(err.data.errors)) {
        setErrors(err.data.errors as CsvImportError[]);
      }
      setGeneralError(err instanceof Error ? err.message : 'CSV import failed');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !importing) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_60px_-15px_rgba(15,23,42,0.25)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Import Products &amp; Stock CSV</h2>
              <p className="text-[11px] text-slate-500">
                Bulk-create SKUs or append next FIFO price batches to existing barcodes
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {/* Step 1: Reference Template Card */}
          <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-3.5 sm:p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-xs font-bold text-slate-900">1. Download Reference CSV</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                  Includes required column headers and sample rows. Existing barcodes automatically add a new FIFO batch.
                </p>
              </div>
              <button
                type="button"
                disabled={downloadingTemplate}
                onClick={handleDownloadTemplate}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                {downloadingTemplate ? 'Downloading...' : 'Reference CSV'}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {REFERENCE_COLUMNS.map((col) => (
                <span
                  key={col}
                  className="font-mono-num rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600"
                >
                  {col}
                </span>
              ))}
            </div>
          </div>

          {/* Step 2: Upload Dropzone */}
          {!importResult && (
            <div>
              <div className="mb-1.5 text-xs font-bold text-slate-900">2. Upload Filled CSV</div>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void processFile(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
                  dragActive
                    ? 'border-emerald-500 bg-emerald-50/60'
                    : 'border-slate-200 bg-white hover:border-emerald-400 hover:bg-slate-50/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void processFile(file);
                    e.target.value = '';
                  }}
                />
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                  <Upload className="h-4 w-4" />
                </div>
                <div className="mt-2 text-xs font-semibold text-slate-800">
                  {fileName ? fileName : 'Tap to choose a .csv file or drag & drop'}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Up to 2,000 rows · UTF-8 CSV (Excel compatible)
                </div>
              </div>
            </div>
          )}

          {validating && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600">
              Validating CSV rows against live inventory...
            </div>
          )}

          {/* Error Banner + Row Errors */}
          {(generalError || errors.length > 0) && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-rose-800">
              <div className="flex items-start gap-2 font-semibold">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{generalError ?? 'Please fix the CSV errors below and re-upload.'}</span>
              </div>
              {errors.length > 0 && (
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto border-t border-rose-200/70 pt-2 text-[11px]">
                  {errors.slice(0, 50).map((err, idx) => (
                    <li key={`${err.row}-${idx}`} className="font-mono-num">
                      <span className="font-bold">Row {err.row}</span>
                      {err.field ? ` (${err.field})` : ''}: {err.message}
                    </li>
                  ))}
                  {errors.length > 50 && (
                    <li className="font-semibold text-rose-700">
                      ...and {errors.length - 50} more errors
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}

          {/* Dry-Run Preview Summary */}
          {previewData?.valid && !importResult && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    New SKUs
                  </div>
                  <div className="font-mono-num mt-0.5 text-base font-bold text-emerald-700">
                    {previewData.summary.newProducts}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Next Batches
                  </div>
                  <div className="font-mono-num mt-0.5 text-base font-bold text-blue-700">
                    {previewData.summary.existingRestocks}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Total Units
                  </div>
                  <div className="font-mono-num mt-0.5 text-base font-bold text-slate-900">
                    +{previewData.summary.totalUnitsAdded.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Total Cost
                  </div>
                  <div className="font-mono-num mt-0.5 text-base font-bold text-slate-900">
                    {previewData.summary.totalCostValue.toLocaleString()}
                  </div>
                </div>
              </div>

              {previewData.preview && previewData.preview.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                    {previewData.preview.map((item) => (
                      <div
                        key={item.rowNumber}
                        className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-[10px] text-slate-400">
                              #{item.rowNumber}
                            </span>
                            <span className="truncate font-semibold text-slate-900">
                              {item.name}
                            </span>
                          </div>
                          <div className="font-mono-num mt-0.5 truncate text-[10px] text-slate-500">
                            {item.barcode ?? 'Auto INT-code'}
                            {item.size ? ` · ${item.size}` : ''}
                            {item.color ? ` · ${item.color}` : ''}
                            {item.location ? ` · ${item.location}` : ''}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono-num text-[11px] font-semibold text-slate-700">
                            +{item.quantity} @ {item.unitCostPrice.toFixed(2)}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              item.action === 'NEW_PRODUCT'
                                ? 'bg-emerald-50 text-emerald-700'
                                : item.action === 'RESTOCK_BATCH'
                                  ? 'bg-blue-50 text-blue-700'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.action === 'NEW_PRODUCT'
                              ? 'New SKU'
                              : item.action === 'RESTOCK_BATCH'
                                ? 'Next Batch'
                                : 'Update'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Success State */}
          {importResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs text-emerald-900">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                CSV Import Completed
              </div>
              <p className="mt-1.5 text-xs text-emerald-800">
                Processed <strong>{importResult.summary.totalRows}</strong> rows:{' '}
                <strong>{importResult.summary.newProducts}</strong> new SKUs created,{' '}
                <strong>{importResult.summary.existingRestocks}</strong> next FIFO batches added,{' '}
                and <strong>+{importResult.summary.totalUnitsAdded.toLocaleString()}</strong> units received.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-white px-4 py-3.5 sm:px-6">
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {importResult ? 'Done' : 'Cancel'}
          </button>
          {!importResult && (
            <button
              type="button"
              disabled={!previewData?.valid || validating || importing}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {importing
                ? 'Importing...'
                : previewData?.valid
                  ? `Import ${previewData.summary.totalRows} Rows`
                  : 'Confirm Import'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
