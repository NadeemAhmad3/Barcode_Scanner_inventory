import { useMemo } from 'react';
import type { ProductSummary } from '../shared.ts';
import type { AnalyticsDto, MovementDto } from '../api.ts';
import { ValuationCard } from './overview/ValuationCard.tsx';
import { ProfitCard } from './overview/ProfitCard.tsx';
import { StockHealthRingCard } from './overview/StockHealthRingCard.tsx';
import { VelocityFlowChart } from './overview/VelocityFlowChart.tsx';
import { MultiPriceWatchlistCard } from './overview/MultiPriceWatchlistCard.tsx';
import { RecentActivityPanel } from './overview/RecentActivityPanel.tsx';

interface OverviewTabProps {
  products: ProductSummary[];
  analytics: AnalyticsDto | null;
  recentMovements: MovementDto[];
  onGoStockIn: (product?: ProductSummary) => void;
  onGoStockOut: (product?: ProductSummary) => void;
  onGoInventory: () => void;
  onGoActivity: () => void;
}

export function OverviewTab({
  products,
  analytics,
  recentMovements,
  onGoStockIn,
  onGoInventory,
  onGoActivity,
}: OverviewTabProps) {
  const stats = useMemo(() => {
    let totalUnits = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;
    let totalBatches = 0;
    let okCount = 0;
    let lowCount = 0;
    let outCount = 0;
    const multiPrice: ProductSummary[] = [];
    const attention: ProductSummary[] = [];

    for (const p of products) {
      totalUnits += p.totalQuantity;
      totalCostValue += p.totalCostValue;
      if (p.sellingPrice !== null) totalRetailValue += p.totalQuantity * p.sellingPrice;
      totalBatches += p.activeBatchCount;
      if (p.activeBatchCount > 1) multiPrice.push(p);
      if (p.status === 'OK') okCount += 1;
      else if (p.status === 'LOW_STOCK') {
        lowCount += 1;
        attention.push(p);
      } else {
        outCount += 1;
        attention.push(p);
      }
    }

    attention.sort((a, b) => a.totalQuantity - b.totalQuantity);
    multiPrice.sort((a, b) => b.totalCostValue - a.totalCostValue);

    return {
      totalUnits,
      totalCostValue,
      totalRetailValue,
      totalBatches,
      okCount,
      lowCount,
      outCount,
      multiPrice: multiPrice.slice(0, 4),
      attention: attention.slice(0, 4),
    };
  }, [products]);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-3">
        <ValuationCard
          totalCostValue={stats.totalCostValue}
          totalRetailValue={stats.totalRetailValue}
          totalUnits={stats.totalUnits}
          totalBatches={stats.totalBatches}
        />
        <ProfitCard
          todayProfit={analytics?.today.grossProfit ?? 0}
          todayRevenue={analytics?.today.revenue ?? 0}
          todayIn={analytics?.today.inUnits ?? 0}
          todayOut={analytics?.today.outUnits ?? 0}
        />
        <StockHealthRingCard
          totalSkus={products.length}
          okCount={stats.okCount}
          lowCount={stats.lowCount}
          outCount={stats.outCount}
          onInspectInventory={onGoInventory}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <VelocityFlowChart series={analytics?.dailySeries ?? []} />
        </div>
        <div className="lg:col-span-4">
          <MultiPriceWatchlistCard
            multiPrice={stats.multiPrice}
            attention={stats.attention}
            onRestock={(product) => onGoStockIn(product)}
          />
        </div>
      </div>

      <RecentActivityPanel movements={recentMovements} onViewAll={onGoActivity} />
    </div>
  );
}
