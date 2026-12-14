import { MigrationInterface, QueryRunner } from 'typeorm';

export class PerfumeStore1796083200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE admins (
        id uuid PRIMARY KEY, email varchar(254) NOT NULL UNIQUE CHECK(email = lower(trim(email))),
        password_hash text NOT NULL, active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE admin_sessions (
        token_hash char(64) PRIMARY KEY, admin_id uuid NOT NULL REFERENCES admins(id),
        expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX sessions_expiry ON admin_sessions(expires_at);
      CREATE TABLE rate_limits (
        key char(64) PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL
      );
      CREATE TABLE products (
        id uuid PRIMARY KEY, slug varchar(160) NOT NULL UNIQUE,
        name_en varchar(200) NOT NULL, name_ar varchar(200) NOT NULL,
        description_en text NOT NULL, description_ar text NOT NULL,
        inspired_by_en varchar(250), inspired_by_ar varchar(250),
        audience varchar(16) NOT NULL CHECK(audience IN ('FOR_HER','FOR_HIM','UNISEX')),
        product_type varchar(16) NOT NULL CHECK(product_type IN ('PERFUME','MUSK')),
        active boolean NOT NULL DEFAULT true, featured boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX products_catalog ON products(active, created_at DESC);
      CREATE TABLE variants (
        id uuid PRIMARY KEY, product_id uuid NOT NULL REFERENCES products(id), sku varchar(100) NOT NULL UNIQUE,
        volume_ml integer NOT NULL CHECK(volume_ml > 0),
        format varchar(16) NOT NULL CHECK(format IN ('FULL_BOTTLE','TESTER')),
        price integer NOT NULL CHECK(price > 0), physical_stock integer NOT NULL DEFAULT 0,
        reserved_stock integer NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true,
        CHECK(physical_stock >= 0 AND reserved_stock >= 0 AND reserved_stock <= physical_stock),
        UNIQUE(product_id, format, volume_ml)
      );
      CREATE INDEX variants_catalog ON variants(product_id, active, price, volume_ml);
      CREATE TABLE shipping_rates (
        code varchar(20) PRIMARY KEY, name_en varchar(100) NOT NULL, name_ar varchar(100) NOT NULL,
        fee integer NOT NULL CHECK(fee >= 0), enabled boolean NOT NULL DEFAULT true
      );
      CREATE TABLE orders (
        id uuid PRIMARY KEY, reference varchar(40) NOT NULL UNIQUE, guest_token_hash char(64) NOT NULL,
        status varchar(30) NOT NULL DEFAULT 'PENDING_CONFIRMATION'
          CHECK(status IN ('PENDING_CONFIRMATION','CONFIRMED','PREPARING','SHIPPED','DELIVERED','CANCELLED','EXPIRED')),
        payment_method varchar(24) NOT NULL CHECK(payment_method IN ('CASH_ON_DELIVERY','VODAFONE_CASH','INSTAPAY')),
        payment_status varchar(24) NOT NULL CHECK(payment_status IN ('UNPAID','AWAITING_TRANSFER','AWAITING_REVIEW','REJECTED','APPROVED','REFUND_REQUIRED','REFUNDED','COLLECTED','SETTLED')),
        customer_name varchar(150) NOT NULL, phone varchar(20) NOT NULL, address varchar(1000) NOT NULL,
        notes varchar(1000), governorate_code varchar(20) NOT NULL, governorate_name_en varchar(100) NOT NULL,
        governorate_name_ar varchar(100) NOT NULL, subtotal integer NOT NULL CHECK(subtotal > 0),
        shipping_fee integer NOT NULL CHECK(shipping_fee >= 0), total integer NOT NULL CHECK(total = subtotal + shipping_fee),
        recipient jsonb, deadline timestamptz NOT NULL, courier_name varchar(100), tracking_reference varchar(150),
        cancellation_reason varchar(1000), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX orders_admin ON orders(created_at DESC);
      CREATE INDEX orders_expiry ON orders(deadline) WHERE status = 'PENDING_CONFIRMATION';
      CREATE TABLE order_items (
        id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id), variant_id uuid NOT NULL REFERENCES variants(id),
        name_en varchar(200) NOT NULL, name_ar varchar(200) NOT NULL, sku varchar(100) NOT NULL,
        format varchar(16) NOT NULL, volume_ml integer NOT NULL CHECK(volume_ml > 0),
        unit_price integer NOT NULL CHECK(unit_price > 0), quantity integer NOT NULL CHECK(quantity > 0),
        line_total integer NOT NULL CHECK(line_total = unit_price * quantity), UNIQUE(order_id, variant_id)
      );
      CREATE TABLE checkout_keys (
        key_hash char(64) PRIMARY KEY, replay_hash char(64) NOT NULL, payload_hash char(64) NOT NULL,
        nonce char(64) NOT NULL, order_id uuid NOT NULL UNIQUE REFERENCES orders(id), created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE uploads (
        id uuid PRIMARY KEY, storage_key varchar(80) NOT NULL UNIQUE,
        kind varchar(16) NOT NULL CHECK(kind IN ('PUBLIC','RECEIPT')),
        order_id uuid REFERENCES orders(id), mime varchar(30) NOT NULL, bytes integer NOT NULL CHECK(bytes > 0),
        width integer NOT NULL CHECK(width > 0), height integer NOT NULL CHECK(height > 0),
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK((kind = 'RECEIPT' AND order_id IS NOT NULL) OR (kind = 'PUBLIC' AND order_id IS NULL))
      );
      CREATE INDEX uploads_order ON uploads(order_id, created_at);
      CREATE TABLE product_images (
        id uuid PRIMARY KEY, product_id uuid NOT NULL REFERENCES products(id),
        upload_id uuid NOT NULL REFERENCES uploads(id), display_order integer NOT NULL CHECK(display_order >= 0),
        UNIQUE(product_id, upload_id)
      );
      CREATE INDEX images_order ON product_images(product_id, display_order);
      CREATE TABLE scent_notes (
        id uuid PRIMARY KEY, product_id uuid NOT NULL REFERENCES products(id), name_en varchar(100) NOT NULL,
        name_ar varchar(100) NOT NULL, upload_id uuid REFERENCES uploads(id),
        display_order integer NOT NULL CHECK(display_order >= 0)
      );
      CREATE INDEX notes_order ON scent_notes(product_id, display_order);
      CREATE TABLE stock_events (
        id uuid PRIMARY KEY, variant_id uuid NOT NULL REFERENCES variants(id), order_id uuid REFERENCES orders(id),
        admin_id uuid REFERENCES admins(id), physical_delta integer NOT NULL, reserved_delta integer NOT NULL,
        reason varchar(1000) NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX stock_history ON stock_events(variant_id, created_at);
      CREATE TABLE order_events (
        id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id), admin_id uuid REFERENCES admins(id),
        from_status varchar(30), to_status varchar(30) NOT NULL, reason varchar(1000),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE payment_submissions (
        id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id), upload_id uuid NOT NULL UNIQUE REFERENCES uploads(id),
        state varchar(16) NOT NULL DEFAULT 'PENDING' CHECK(state IN ('PENDING','APPROVED','REJECTED')),
        reviewed_by uuid REFERENCES admins(id), reviewed_at timestamptz, reason varchar(1000),
        transaction_reference varchar(150), created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX one_pending_receipt ON payment_submissions(order_id) WHERE state = 'PENDING';
      CREATE TABLE payment_events (
        id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id), admin_id uuid REFERENCES admins(id),
        method varchar(24) NOT NULL, kind varchar(30) NOT NULL
          CHECK(kind IN ('APPROVAL','REJECTION','REFUND','COLLECTION','REMITTANCE')),
        amount integer NOT NULL CHECK(amount >= 0), reference varchar(150), note varchar(1000),
        occurred_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX unique_transfer_reference ON payment_events(method, reference)
        WHERE kind = 'APPROVAL' AND reference IS NOT NULL;
      CREATE UNIQUE INDEX once_per_payment_action ON payment_events(order_id, kind)
        WHERE kind IN ('APPROVAL','REFUND','COLLECTION','REMITTANCE');
      CREATE INDEX payment_history ON payment_events(order_id, created_at);
    `);
  }

  async down(): Promise<void> {
    throw new Error('This migration preserves order history. Write and review an explicit rollback before removing tables.');
  }
}
