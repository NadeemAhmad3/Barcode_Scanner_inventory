import { formatUtcForMysql } from './shared.js';
import { pool, withTransaction } from './db.js';
import type mysql from 'mysql2/promise';

function daysAgoUtc(days: number, hourOffset = 10): string {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  d.setUTCHours(hourOffset, 15, 0, 0);
  return formatUtcForMysql(d);
}

async function seed(): Promise<void> {
  const [existing] = await pool.query<mysql.RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM products',
  );
  if (Number(existing[0]?.cnt ?? 0) > 0) {
    console.log('Products already exist; skipping seed.');
    await pool.end();
    return;
  }

  await withTransaction(async (conn) => {
    const products = [
      {
        barcode: '8901030895511',
        name: 'Classic Oxford Shirt',
        size: 'L',
        color: 'Navy',
        threshold: 10,
        sellingPrice: 3450,
        batches: [
          { qty: 20, rem: 6, cost: 2100, daysAgo: 6, note: 'Vendor A - Lot 1' },
          { qty: 25, rem: 25, cost: 2350, daysAgo: 2, note: 'Vendor B - Revised Cost' },
        ],
      },
      {
        barcode: '8961014200112',
        name: 'Slim Fit Selvedge Denim',
        size: '32"',
        color: 'Indigo',
        threshold: 8,
        sellingPrice: 4900,
        batches: [
          { qty: 15, rem: 3, cost: 3100, daysAgo: 5, note: 'Denim Mill Lot 1' },
          { qty: 12, rem: 12, cost: 3400, daysAgo: 1, note: 'Revised Wash Lot 2' },
        ],
      },
      {
        barcode: '8964001420089',
        name: 'Merino Crewneck Knit',
        size: 'M',
        color: 'Charcoal',
        threshold: 6,
        sellingPrice: 5200,
        batches: [
          { qty: 18, rem: 4, cost: 3600, daysAgo: 4, note: 'Winter Knit Delivery' },
        ],
      },
      {
        barcode: '8901491101837',
        name: 'Pima Cotton Polo',
        size: 'S',
        color: 'White',
        threshold: 15,
        sellingPrice: 2400,
        batches: [
          { qty: 40, rem: 32, cost: 1450, daysAgo: 3, note: 'Opening Lot' },
          { qty: 5, rem: 5, cost: 0, daysAgo: 1, note: 'Factory Sample Bonus' },
        ],
      },
      {
        barcode: 'INT-48291034',
        name: 'Tailored Chino Trousers',
        size: '34',
        color: 'Khaki',
        threshold: 10,
        sellingPrice: 3800,
        batches: [
          { qty: 10, rem: 0, cost: 2400, daysAgo: 5, note: 'Sold Out Batch' },
        ],
      },
      {
        barcode: '8961003025517',
        name: 'Heavyweight Fleece Hoodie',
        size: 'XL',
        color: 'Olive',
        threshold: 20,
        sellingPrice: 4200,
        batches: [
          { qty: 60, rem: 44, cost: 2550, daysAgo: 6, note: 'Monthly Restock' },
          { qty: 30, rem: 30, cost: 2750, daysAgo: 0, note: 'Fresh Batch Today' },
        ],
      },
    ];

    for (const item of products) {
      const created = daysAgoUtc(6, 9);
      const [prodRes] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO products (barcode, name, size, color, low_stock_threshold, selling_price, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, TRUE, ?, ?)`,
        [item.barcode, item.name, item.size, item.color, item.threshold, item.sellingPrice, created, created],
      );
      const productId = prodRes.insertId;

      for (const b of item.batches) {
        const ts = daysAgoUtc(b.daysAgo, 10);
        const [batchRes] = await conn.query<mysql.ResultSetHeader>(
          `INSERT INTO stock_batches (product_id, unit_cost_price, quantity_initial, quantity_remaining, supplier_note, received_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [productId, b.cost, b.qty, b.rem, b.note, ts],
        );

        const [inMov] = await conn.query<mysql.ResultSetHeader>(
          `INSERT INTO stock_movements (product_id, type, quantity, total_cost_value, actor, note, created_at)
           VALUES (?, 'STOCK_IN', ?, ?, 'admin@gmail.com', ?, ?)`,
          [productId, b.qty, Number((b.qty * b.cost).toFixed(2)), b.note, ts],
        );

        await conn.query(
          `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
           VALUES (?, ?, ?, ?)`,
          [inMov.insertId, batchRes.insertId, b.qty, b.cost],
        );

        const sold = b.qty - b.rem;
        if (sold > 0) {
          const outTs = daysAgoUtc(Math.max(0, b.daysAgo - 1), 15);
          const [outMov] = await conn.query<mysql.ResultSetHeader>(
            `INSERT INTO stock_movements (product_id, type, quantity, unit_selling_price, total_cost_value, actor, note, created_at)
             VALUES (?, 'STOCK_OUT', ?, ?, ?, 'admin@gmail.com', 'Counter sale', ?)`,
            [productId, sold, item.sellingPrice, Number((sold * b.cost).toFixed(2)), outTs],
          );
          await conn.query(
            `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
             VALUES (?, ?, ?, ?)`,
            [outMov.insertId, batchRes.insertId, sold, b.cost],
          );
        }
      }
    }

    // Add one extra Stock Out today so Today's Revenue & Profit populate immediately
    const [teaRows] = await conn.query<mysql.RowDataPacket[]>(
      "SELECT id, selling_price FROM products WHERE barcode = '8901030895511' LIMIT 1",
    );
    if (teaRows[0]) {
      const teaId = Number(teaRows[0].id);
      const [batchRows] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT id, unit_cost_price FROM stock_batches WHERE product_id = ? AND quantity_remaining >= 2 ORDER BY received_at ASC LIMIT 1',
        [teaId],
      );
      if (batchRows[0]) {
        const batchId = Number(batchRows[0].id);
        const cost = Number(batchRows[0].unit_cost_price);
        const now = formatUtcForMysql();
        await conn.query(
          'UPDATE stock_batches SET quantity_remaining = quantity_remaining - 2 WHERE id = ?',
          [batchId],
        );
        const [todayOut] = await conn.query<mysql.ResultSetHeader>(
          `INSERT INTO stock_movements (product_id, type, quantity, unit_selling_price, total_cost_value, actor, note, created_at)
           VALUES (?, 'STOCK_OUT', 2, ?, ?, 'admin@gmail.com', 'Today counter sale', ?)`,
          [teaId, Number(teaRows[0].selling_price), Number((2 * cost).toFixed(2)), now],
        );
        await conn.query(
          `INSERT INTO movement_batch_allocations (movement_id, batch_id, quantity_deducted, unit_cost_price)
           VALUES (?, ?, 2, ?)`,
          [todayOut.insertId, batchId, cost],
        );
      }
    }
  });

  console.log('Seeded 6 products with multi-price batches and 7-day movement history.');
  await pool.end();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
