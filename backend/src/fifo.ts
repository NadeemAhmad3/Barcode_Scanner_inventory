export interface FifoBatchInput {
  id: number;
  unitCostPrice: number;
  quantityRemaining: number;
}

export interface FifoAllocation {
  batchId: number;
  quantityDeducted: number;
  unitCostPrice: number;
}

export type FifoPlanResult =
  | {
      ok: true;
      allocations: FifoAllocation[];
      totalCostValue: number;
    }
  | {
      ok: false;
      availableQuantity: number;
    };

/**
 * Computes FIFO deductions across ordered stock batches.
 * Assumes `batches` are already ordered by (received_at ASC, id ASC).
 */
export function allocateFifoBatches(
  batches: readonly FifoBatchInput[],
  requestedQuantity: number,
): FifoPlanResult {
  const totalAvailable = batches.reduce((sum, b) => sum + b.quantityRemaining, 0);
  if (totalAvailable < requestedQuantity) {
    return { ok: false, availableQuantity: totalAvailable };
  }

  let remaining = requestedQuantity;
  let totalCost = 0;
  const allocations: FifoAllocation[] = [];

  for (const batch of batches) {
    if (remaining <= 0) break;
    if (batch.quantityRemaining <= 0) continue;

    const take = Math.min(batch.quantityRemaining, remaining);
    allocations.push({
      batchId: batch.id,
      quantityDeducted: take,
      unitCostPrice: batch.unitCostPrice,
    });
    totalCost += take * batch.unitCostPrice;
    remaining -= take;
  }

  return {
    ok: true,
    allocations,
    totalCostValue: Number(totalCost.toFixed(2)),
  };
}
