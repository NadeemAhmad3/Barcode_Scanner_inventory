import { describe, expect, it } from 'vitest';
import { allocateFifoBatches } from './fifo.js';

describe('allocateFifoBatches', () => {
  it('deducts across multiple price batches in FIFO order and snapshots costs', () => {
    const result = allocateFifoBatches(
      [
        { id: 1, unitCostPrice: 100, quantityRemaining: 10 },
        { id: 2, unitCostPrice: 120, quantityRemaining: 20 },
      ],
      15,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.allocations).toEqual([
        { batchId: 1, quantityDeducted: 10, unitCostPrice: 100 },
        { batchId: 2, quantityDeducted: 5, unitCostPrice: 120 },
      ]);
      expect(result.totalCostValue).toBe(1600);
      const allocatedSum = result.allocations.reduce((s, a) => s + a.quantityDeducted, 0);
      expect(allocatedSum).toBe(15);
    }
  });

  it('rejects when total remaining is less than requested without going negative', () => {
    const result = allocateFifoBatches(
      [{ id: 1, unitCostPrice: 50, quantityRemaining: 7 }],
      10,
    );
    expect(result).toEqual({ ok: false, availableQuantity: 7 });
  });

  it('handles zero-cost bonus batches cleanly', () => {
    const result = allocateFifoBatches(
      [
        { id: 1, unitCostPrice: 0, quantityRemaining: 3 },
        { id: 2, unitCostPrice: 200, quantityRemaining: 5 },
      ],
      5,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.totalCostValue).toBe(400);
    }
  });
});
