import { describe, expect, it } from 'vitest';
import {
  CreateProductSchema,
  STANDARD_SIZES,
  deriveStockStatus,
  escapeCsvCell,
  normalizeBarcode,
} from './shared.js';

describe('CreateProductSchema size & color', () => {
  it('accepts standard and custom apparel sizes and colors', () => {
    expect(STANDARD_SIZES).toEqual(['S', 'M', 'L', 'XL', 'XXL']);
    const parsed = CreateProductSchema.parse({
      name: 'Classic Oxford Shirt',
      size: ' 3XL ',
      color: ' Navy ',
      generateInternalBarcode: true,
    });
    expect(parsed.size).toBe('3XL');
    expect(parsed.color).toBe('Navy');
  });
});

describe('normalizeBarcode', () => {
  it('strips CR/LF and trims whitespace', () => {
    expect(normalizeBarcode('  8901234567890\r\n')).toBe('8901234567890');
  });
});

describe('deriveStockStatus', () => {
  it('checks zero before threshold so threshold 0 reports OUT_OF_STOCK', () => {
    expect(deriveStockStatus(0, 0)).toBe('OUT_OF_STOCK');
    expect(deriveStockStatus(0, 5)).toBe('OUT_OF_STOCK');
    expect(deriveStockStatus(5, 5)).toBe('LOW_STOCK');
    expect(deriveStockStatus(6, 5)).toBe('OK');
  });
});

describe('escapeCsvCell', () => {
  it('neutralizes formula prefixes on text cells and quotes commas', () => {
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+100', false)).toBe("'+100");
    expect(escapeCsvCell(-42, true)).toBe('-42');
    expect(escapeCsvCell('Widget, Large')).toBe('"Widget, Large"');
  });
});
