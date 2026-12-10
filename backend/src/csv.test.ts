import { describe, expect, it } from 'vitest';
import {
  MAX_CSV_ROWS,
  buildReferenceCsvTemplate,
  parseAndValidateProductCsv,
  parseCsvRecords,
} from './csv.js';

describe('CSV reference template and parser', () => {
  it('generates a reference CSV template that passes validation with zero errors', () => {
    const template = buildReferenceCsvTemplate();
    expect(template.startsWith('\uFEFF')).toBe(true);

    const result = parseAndValidateProductCsv(template);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.rows).toHaveLength(2);
      expect(result.rows[0]).toMatchObject({
        barcode: '8901001000012',
        name: 'Classic Oxford Shirt',
        size: 'L',
        color: 'Ivory',
        location: 'Rack A-1',
        quantity: 24,
        unitCostPrice: 850,
        sellingPrice: 1490,
        lowStockThreshold: 5,
        lowStockThresholdProvided: true,
      });
      expect(result.rows[1]).toMatchObject({
        barcode: '8901001000012',
        quantity: 12,
        unitCostPrice: 920,
        lowStockThreshold: 5,
        lowStockThresholdProvided: false,
        supplierNote: undefined,
      });
    }
  });

  it('defaults lowStockThreshold to 5 and treats supplier_note and other optional columns as optional', () => {
    const minimalCsv = [
      'barcode,name,quantity,unit_cost_price',
      '8901001000099,Linen Kurta,15,1100',
    ].join('\n');

    const res = parseAndValidateProductCsv(minimalCsv);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.rows[0]).toMatchObject({
        barcode: '8901001000099',
        name: 'Linen Kurta',
        quantity: 15,
        unitCostPrice: 1100,
        lowStockThreshold: 5,
        lowStockThresholdProvided: false,
        supplierNote: undefined,
        size: undefined,
        color: undefined,
        location: undefined,
        sellingPrice: undefined,
      });
    }
  });

  it('handles quoted commas, escaped quotes, embedded newlines, and CRLF', () => {
    const csv =
      '\uFEFF"Barcode","Product Name","Qty","Unit Cost","Notes"\r\n' +
      '"5061124360048","Joggers, ""Heavy"" Fleece","10","1,250.50","Line 1\nLine 2"\r\n';
    const result = parseAndValidateProductCsv(csv);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.rows[0]).toMatchObject({
        rowNumber: 2,
        barcode: '5061124360048',
        name: 'Joggers, "Heavy" Fleece',
        quantity: 10,
        unitCostPrice: 1250.5,
        supplierNote: 'Line 1\nLine 2',
      });
    }
  });

  it('allows restock rows with barcode and blank name, but rejects blank barcode + blank name', () => {
    const validRestock = 'barcode,name,quantity,unit_cost_price\n5061124360048,,15,900\n';
    expect(parseAndValidateProductCsv(validRestock).valid).toBe(true);

    const invalidBlank = 'barcode,name,quantity,unit_cost_price\n,,15,900\n';
    const res = parseAndValidateProductCsv(invalidBlank);
    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.errors[0]?.row).toBe(2);
      expect(res.errors[0]?.field).toBe('name');
    }
  });

  it('rejects negative quantities, fractional quantities, negative prices, and invalid barcodes', () => {
    const csv = [
      'barcode,name,quantity,unit_cost_price,selling_price',
      '123,Shirt,-5,100,200',
      '124,Pants,2.5,100,200',
      '125,Jacket,5,-10,200',
      'bad\u00e9code,Cap,5,10,20',
    ].join('\n');

    const res = parseAndValidateProductCsv(csv);
    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.errors.map((e) => e.row)).toEqual([2, 3, 4, 5]);
    }
  });

  it('rejects duplicate mapped columns, unclosed quotes, empty files, and oversized imports', () => {
    expect(parseAndValidateProductCsv('').valid).toBe(false);
    expect(parseAndValidateProductCsv('barcode,sku,name\n1,1,Test').valid).toBe(false);
    expect(parseCsvRecords('a,b\n"unclosed,1').error).toMatch(/Unclosed quoted/);

    const manyRows = ['barcode,name,quantity,unit_cost_price'];
    for (let i = 0; i <= MAX_CSV_ROWS; i++) {
      manyRows.push(`CODE-${i},Item ${i},1,10`);
    }
    const overLimit = parseAndValidateProductCsv(manyRows.join('\n'));
    expect(overLimit.valid).toBe(false);
  });
});
