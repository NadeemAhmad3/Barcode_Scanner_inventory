import { BarcodeSchema, escapeCsvCell, normalizeBarcode } from './shared.js';

export const MAX_CSV_ROWS = 2000;
const MAX_QTY = 1_000_000;
const MAX_PRICE = 10_000_000;

export const CSV_TEMPLATE_HEADERS = [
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
] as const;

export type CsvCanonicalField = (typeof CSV_TEMPLATE_HEADERS)[number];

const HEADER_ALIASES: Record<string, CsvCanonicalField> = {
  barcode: 'barcode',
  sku: 'barcode',
  code: 'barcode',
  product_code: 'barcode',
  name: 'name',
  product_name: 'name',
  title: 'name',
  item_name: 'name',
  style: 'name',
  size: 'size',
  color: 'color',
  colour: 'color',
  location: 'location',
  rack: 'location',
  shelf: 'location',
  bin: 'location',
  quantity: 'quantity',
  qty: 'quantity',
  opening_quantity: 'quantity',
  stock: 'quantity',
  units: 'quantity',
  unit_cost_price: 'unit_cost_price',
  cost_price: 'unit_cost_price',
  unit_cost: 'unit_cost_price',
  cost: 'unit_cost_price',
  selling_price: 'selling_price',
  sell_price: 'selling_price',
  retail_price: 'selling_price',
  price: 'selling_price',
  low_stock_threshold: 'low_stock_threshold',
  low_stock: 'low_stock_threshold',
  min_stock: 'low_stock_threshold',
  threshold: 'low_stock_threshold',
  supplier_note: 'supplier_note',
  supplier: 'supplier_note',
  note: 'supplier_note',
  notes: 'supplier_note',
};

export interface CsvRowError {
  row: number;
  field?: string;
  message: string;
}

export interface ParsedCsvProductRow {
  rowNumber: number;
  barcode: string | null;
  name: string | null;
  size?: string;
  color?: string;
  location?: string;
  quantity: number;
  unitCostPrice: number;
  sellingPrice?: number;
  lowStockThreshold: number;
  lowStockThresholdProvided: boolean;
  supplierNote?: string;
}

export type CsvValidationResult =
  | { valid: true; rows: ParsedCsvProductRow[] }
  | { valid: false; errors: CsvRowError[] };

interface RawCsvRecord {
  rowNumber: number;
  cells: string[];
}

/**
 * Generates a UTF-8 BOM reference CSV template with two example rows:
 * one new garment SKU and one second FIFO batch restock for the same barcode.
 */
export function buildReferenceCsvTemplate(): string {
  const headerLine = CSV_TEMPLATE_HEADERS.join(',');
  const exampleRows = [
    [
      '8901001000012',
      'Classic Oxford Shirt',
      'L',
      'Ivory',
      'Rack A-1',
      24,
      850,
      1490,
      5,
      'Opening stock - Supplier A',
    ],
    [
      '8901001000012',
      'Classic Oxford Shirt',
      'L',
      'Ivory',
      'Rack A-1',
      12,
      920,
      1490,
      '',
      '',
    ],
  ];

  const lines = [
    headerLine,
    ...exampleRows.map((row) =>
      row
        .map((cell, idx) =>
          escapeCsvCell(cell, idx >= 5 && idx <= 8 && cell !== ''),
        )
        .join(','),
    ),
  ];

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Parses RFC 4180 CSV text into records with 1-based starting line numbers.
 * Strips UTF-8 BOM, supports CRLF/CR/LF, quoted commas, escaped quotes (""),
 * and embedded newlines inside quoted fields.
 */
export function parseCsvRecords(rawCsv: string): {
  records: RawCsvRecord[];
  error?: string;
} {
  const text = rawCsv.charCodeAt(0) === 0xfeff ? rawCsv.slice(1) : rawCsv;
  const records: RawCsvRecord[] = [];

  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let lineNumber = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;

    if (inQuotes) {
      if (ch === '"') {
        const next = text[i + 1];
        if (next === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\r') {
          if (text[i + 1] === '\n') {
            currentField += '\n';
            i += 1;
          } else {
            currentField += '\n';
          }
          lineNumber += 1;
        } else if (ch === '\n') {
          currentField += '\n';
          lineNumber += 1;
        } else {
          currentField += ch;
        }
      }
      continue;
    }

    if (ch === '"') {
      if (currentField.length === 0) {
        inQuotes = true;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        records.push({ rowNumber: rowStartLine, cells: currentRow });
      }
      currentRow = [];
      currentField = '';
      lineNumber += 1;
      rowStartLine = lineNumber;
      continue;
    }

    currentField += ch;
  }

  if (inQuotes) {
    return { records: [], error: `Unclosed quoted value starting near row ${rowStartLine}` };
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim() !== '')) {
      records.push({ rowNumber: rowStartLine, cells: currentRow });
    }
  }

  return { records };
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function parseNumericCell(
  raw: string,
  fieldLabel: string,
  opts: { integer?: boolean; max: number },
): { ok: true; value: number } | { ok: false; message: string } {
  const cleaned = raw.trim().replace(/,/g, '');
  const num = Number(cleaned);
  if (!cleaned || !Number.isFinite(num)) {
    return { ok: false, message: `${fieldLabel} must be a valid number` };
  }
  if (num < 0) {
    return { ok: false, message: `${fieldLabel} cannot be negative` };
  }
  if (opts.integer && !Number.isInteger(num)) {
    return { ok: false, message: `${fieldLabel} must be a whole integer` };
  }
  if (num > opts.max) {
    return { ok: false, message: `${fieldLabel} cannot exceed ${opts.max.toLocaleString()}` };
  }
  return { ok: true, value: opts.integer ? num : Number(num.toFixed(2)) };
}

/**
 * Parses and validates an uploaded CSV string into typed product/batch import rows.
 */
export function parseAndValidateProductCsv(rawCsv: string): CsvValidationResult {
  if (!rawCsv || !rawCsv.trim()) {
    return { valid: false, errors: [{ row: 1, message: 'CSV file is empty' }] };
  }

  const parsed = parseCsvRecords(rawCsv);
  if (parsed.error) {
    return { valid: false, errors: [{ row: 1, message: parsed.error }] };
  }

  if (parsed.records.length === 0) {
    return { valid: false, errors: [{ row: 1, message: 'CSV file contains no header or data rows' }] };
  }

  const headerRecord = parsed.records[0]!;
  const columnMap = new Map<CsvCanonicalField, number>();
  const errors: CsvRowError[] = [];

  headerRecord.cells.forEach((rawHeader, idx) => {
    const key = normalizeHeaderKey(rawHeader);
    if (!key) return;
    const mapped = HEADER_ALIASES[key];
    if (!mapped) return;
    if (columnMap.has(mapped)) {
      errors.push({
        row: headerRecord.rowNumber,
        field: mapped,
        message: `Duplicate column mapped to "${mapped}"`,
      });
    } else {
      columnMap.set(mapped, idx);
    }
  });

  if (!columnMap.has('name') && !columnMap.has('barcode')) {
    errors.push({
      row: headerRecord.rowNumber,
      message: 'CSV header must include at least "name" or "barcode" column',
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const dataRecords = parsed.records.slice(1);
  if (dataRecords.length === 0) {
    return {
      valid: false,
      errors: [{ row: headerRecord.rowNumber + 1, message: 'CSV contains no product rows' }],
    };
  }

  if (dataRecords.length > MAX_CSV_ROWS) {
    return {
      valid: false,
      errors: [
        {
          row: headerRecord.rowNumber + 1,
          message: `CSV has ${dataRecords.length} rows; maximum allowed per import is ${MAX_CSV_ROWS}`,
        },
      ],
    };
  }

  const getCell = (record: RawCsvRecord, field: CsvCanonicalField): string => {
    const idx = columnMap.get(field);
    if (idx === undefined) return '';
    return (record.cells[idx] ?? '').trim();
  };

  const rows: ParsedCsvProductRow[] = [];

  for (const record of dataRecords) {
    const rawBarcode = getCell(record, 'barcode');
    const rawName = getCell(record, 'name');
    const rawSize = getCell(record, 'size');
    const rawColor = getCell(record, 'color');
    const rawLocation = getCell(record, 'location');
    const rawQty = getCell(record, 'quantity');
    const rawCost = getCell(record, 'unit_cost_price');
    const rawSelling = getCell(record, 'selling_price');
    const rawThreshold = getCell(record, 'low_stock_threshold');
    const rawNote = getCell(record, 'supplier_note');

    let barcode: string | null = null;
    if (rawBarcode) {
      const normalized = normalizeBarcode(rawBarcode);
      const res = BarcodeSchema.safeParse(normalized);
      if (!res.success) {
        errors.push({
          row: record.rowNumber,
          field: 'barcode',
          message: res.error.issues[0]?.message ?? 'Invalid barcode',
        });
      } else {
        barcode = res.data;
      }
    }

    if (!barcode && !rawName) {
      errors.push({
        row: record.rowNumber,
        field: 'name',
        message: 'Product name is required when barcode is blank',
      });
    }

    if (rawName.length > 255) {
      errors.push({
        row: record.rowNumber,
        field: 'name',
        message: 'Product name cannot exceed 255 characters',
      });
    }
    if (rawSize.length > 32) {
      errors.push({
        row: record.rowNumber,
        field: 'size',
        message: 'Size cannot exceed 32 characters',
      });
    }
    if (rawColor.length > 64) {
      errors.push({
        row: record.rowNumber,
        field: 'color',
        message: 'Color cannot exceed 64 characters',
      });
    }
    if (rawLocation.length > 128) {
      errors.push({
        row: record.rowNumber,
        field: 'location',
        message: 'Location cannot exceed 128 characters',
      });
    }
    if (rawNote.length > 255) {
      errors.push({
        row: record.rowNumber,
        field: 'supplier_note',
        message: 'Supplier note cannot exceed 255 characters',
      });
    }

    let quantity = 0;
    if (rawQty) {
      const qRes = parseNumericCell(rawQty, 'Quantity', { integer: true, max: MAX_QTY });
      if (!qRes.ok) {
        errors.push({ row: record.rowNumber, field: 'quantity', message: qRes.message });
      } else {
        quantity = qRes.value;
      }
    }

    let unitCostPrice = 0;
    if (rawCost) {
      const cRes = parseNumericCell(rawCost, 'Unit cost price', { max: MAX_PRICE });
      if (!cRes.ok) {
        errors.push({ row: record.rowNumber, field: 'unit_cost_price', message: cRes.message });
      } else {
        unitCostPrice = cRes.value;
      }
    }

    let sellingPrice: number | undefined;
    if (rawSelling) {
      const sRes = parseNumericCell(rawSelling, 'Selling price', { max: MAX_PRICE });
      if (!sRes.ok) {
        errors.push({ row: record.rowNumber, field: 'selling_price', message: sRes.message });
      } else {
        sellingPrice = sRes.value;
      }
    }

    let lowStockThreshold = 5;
    let lowStockThresholdProvided = false;
    if (rawThreshold) {
      const tRes = parseNumericCell(rawThreshold, 'Low stock threshold', {
        integer: true,
        max: MAX_QTY,
      });
      if (!tRes.ok) {
        errors.push({
          row: record.rowNumber,
          field: 'low_stock_threshold',
          message: tRes.message,
        });
      } else {
        lowStockThreshold = tRes.value;
        lowStockThresholdProvided = true;
      }
    }

    rows.push({
      rowNumber: record.rowNumber,
      barcode,
      name: rawName || null,
      size: rawSize || undefined,
      color: rawColor || undefined,
      location: rawLocation || undefined,
      quantity,
      unitCostPrice,
      sellingPrice,
      lowStockThreshold,
      lowStockThresholdProvided,
      supplierNote: rawNote || undefined,
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, rows };
}
