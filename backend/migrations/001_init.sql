-- 001_init.sql: Core StockFlow Inventory schema (MySQL 8.0, InnoDB)

CREATE TABLE IF NOT EXISTS schema_migrations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  filename VARCHAR(255) NOT NULL UNIQUE,
  applied_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS products (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  barcode VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  low_stock_threshold INT UNSIGNED NOT NULL DEFAULT 5,
  selling_price DECIMAL(12, 2) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  INDEX idx_products_active_name (is_active, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_batches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  unit_cost_price DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  quantity_initial INT UNSIGNED NOT NULL,
  quantity_remaining INT UNSIGNED NOT NULL,
  supplier_note VARCHAR(255) NULL,
  expires_at DATETIME(3) NULL,
  received_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_batches_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  CONSTRAINT chk_batches_qty_non_negative CHECK (quantity_remaining >= 0),
  CONSTRAINT chk_batches_qty_lte_initial CHECK (quantity_remaining <= quantity_initial),
  INDEX idx_batches_fifo (product_id, received_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_movements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  type ENUM('STOCK_IN', 'STOCK_OUT', 'RETURN', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT') NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_selling_price DECIMAL(12, 2) NULL,
  total_cost_value DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  reason VARCHAR(64) NULL,
  actor VARCHAR(64) NOT NULL DEFAULT 'Owner',
  original_movement_id BIGINT UNSIGNED NULL,
  idempotency_key VARCHAR(36) NULL UNIQUE,
  note VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_movements_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  CONSTRAINT fk_movements_original FOREIGN KEY (original_movement_id) REFERENCES stock_movements(id) ON DELETE RESTRICT,
  CONSTRAINT chk_movements_qty_positive CHECK (quantity > 0),
  INDEX idx_movements_product (product_id, id DESC),
  INDEX idx_movements_type (type, id DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS movement_batch_allocations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  movement_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NOT NULL,
  quantity_deducted INT UNSIGNED NOT NULL,
  unit_cost_price DECIMAL(12, 2) NOT NULL,
  CONSTRAINT fk_allocations_movement FOREIGN KEY (movement_id) REFERENCES stock_movements(id) ON DELETE RESTRICT,
  CONSTRAINT fk_allocations_batch FOREIGN KEY (batch_id) REFERENCES stock_batches(id) ON DELETE RESTRICT,
  CONSTRAINT chk_allocations_qty_positive CHECK (quantity_deducted > 0),
  INDEX idx_allocations_batch (batch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
