-- 003_hardening.sql: Index on stock_movements.created_at and wider actor column

ALTER TABLE stock_movements
  MODIFY COLUMN actor VARCHAR(255) NOT NULL DEFAULT 'Owner',
  ADD INDEX idx_movements_created_at (created_at);
