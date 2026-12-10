-- 005_product_location.sql: Add UTF-8 storage location per product SKU/barcode

ALTER TABLE products
  ADD COLUMN location VARCHAR(128) NULL AFTER color;

CREATE INDEX idx_products_active_location ON products (is_active, location);
