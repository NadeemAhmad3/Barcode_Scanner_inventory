import { describe, expect, it } from 'vitest';
import { deriveStockStatus, escapeCsvCell, normalizeBarcode } from './shared.js';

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
