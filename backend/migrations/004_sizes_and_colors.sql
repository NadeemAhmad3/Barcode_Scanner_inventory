-- 004_sizes_and_colors.sql: Add apparel size & color attributes per SKU/barcode

ALTER TABLE products ADD COLUMN size VARCHAR(32) NULL AFTER name;
ALTER TABLE products ADD COLUMN color VARCHAR(64) NULL AFTER size;
CREATE INDEX idx_products_active_size ON products (is_active, size);
