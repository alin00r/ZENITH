import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { guestToken, hash, token } from '../common/crypto';
import { CheckoutDto, OrderListDto, PhoneOrdersDto, TrackOrderDto, TransitionDto, methods } from './orders.dto';
import { ItemRow, OrderRow, orderColumns } from './order.types';
import { NotificationsService } from '../notifications/notifications.service';
import { CheckoutResponseDto, GuestOrderResponseDto, OrderItemResponseDto, ReceiptResponseDto } from './order-response.dto';

interface VariantRow { id: string; product_id: string; sku: string; volume_ml: number; format: string; price: number; physical_stock: number; reserved_stock: number; active: boolean; name_en: string; name_ar: string }

@Injectable()
export class OrdersService {
  constructor(readonly db: DataSource, private readonly config: ConfigService, private readonly notifications: NotificationsService) {}
  paymentMethods() {
    return methods.filter(method => this.config.getOrThrow<string>('ENABLED_PAYMENT_METHODS').split(',').includes(method))
      .filter(method => method === 'CASH_ON_DELIVERY' || this.recipient(method) !== null);
  }
  private recipient(method: string): OrderRow['recipient'] {
    if (method === 'CASH_ON_DELIVERY') return null;
    const prefix = method === 'VODAFONE_CASH' ? 'VODAFONE' : 'INSTAPAY';
    const recipient = this.config.get<string>(`${prefix}_RECIPIENT`);
    const display_name = this.config.get<string>(`${prefix}_NAME`);
    return recipient && display_name ? { recipient, display_name } : null;
  }
  normalize(dto: CheckoutDto) {
    const merged = new Map<string, number>();
    for (const item of dto.items) merged.set(item.variant_id.toLowerCase(), (merged.get(item.variant_id.toLowerCase()) ?? 0) + item.quantity);
    const items = [...merged].sort(([a], [b]) => a.localeCompare(b)).map(([variant_id, quantity]) => ({ variant_id, quantity }));
    if (items.some(i => i.quantity > 100) || items.reduce((sum, i) => sum + i.quantity, 0) > 100) throw new BadRequestException('Maximum 100 bottles per order');
    return { items, customer_name: dto.customer_name.trim(), phone: dto.phone, governorate_code: dto.governorate_code, address: dto.address.trim(), notes: dto.notes?.trim() || null, payment_method: dto.payment_method, ...(dto.city !== undefined ? { city: dto.city.trim() } : {}), ...(dto.whatsapp_opt_in ? { whatsapp_opt_in: true } : {}) };
  }
  async checkout(dto: CheckoutDto, key: string | undefined, replay: string | undefined): Promise<CheckoutResponseDto> {
    if (!key || !/^[a-f0-9]{64}$/.test(key) || !replay || !/^[a-f0-9]{64}$/.test(replay)) throw new BadRequestException('Idempotency-Key and X-Checkout-Secret must each be 32 random bytes encoded as lowercase hex');
    const payload = this.normalize(dto);
    const payloadHash = hash(JSON.stringify(payload));
    let created = false;
    const result = await this.db.transaction(async m => {
      await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [hash(key)]);
      const existing = await m.query('SELECT * FROM checkout_keys WHERE key_hash=$1', [hash(key)]) as { payload_hash: string; replay_hash: string; nonce: string; order_id: string }[];
      if (existing[0]) {
        const e = existing[0];
        if (e.replay_hash !== hash(replay) || e.payload_hash !== payloadHash) throw new ConflictException('Idempotency key conflicts with this request');
        const access = guestToken(this.config.getOrThrow<string>('GUEST_TOKEN_SECRET'), e.nonce, replay);
        const stored = await m.query('SELECT id FROM orders WHERE id=$1 AND guest_token_hash=$2', [e.order_id, hash(access)]);
        if (!stored[0]) throw new ConflictException('Checkout replay secret is no longer available; use the original guest token');
        return { ...await this.details(m, e.order_id), guest_access_token: access };
      }
      if (!this.paymentMethods().includes(payload.payment_method)) throw new BadRequestException('Payment method is unavailable');
      const ids = payload.items.map(i => i.variant_id);
      // Product share locks make archiving atomic with checkout; variants are always locked by UUID.
      const products = await m.query('SELECT p.id,p.active FROM products p WHERE p.id IN (SELECT product_id FROM variants WHERE id=ANY($1::uuid[])) ORDER BY p.id FOR SHARE', [ids]) as { id: string; active: boolean }[];
      if (products.some(p => !p.active)) throw new BadRequestException('Product is inactive');
      const variants = await m.query(`SELECT v.*,p.name_en,p.name_ar FROM variants v JOIN products p ON p.id=v.product_id
        WHERE v.id=ANY($1::uuid[]) ORDER BY v.id FOR UPDATE OF v`, [ids]) as VariantRow[];
      if (variants.length !== ids.length) throw new BadRequestException('Variant not found');
      const shipping = await m.query('SELECT * FROM shipping_rates WHERE code=$1 AND enabled FOR SHARE', [payload.governorate_code]) as { code: string; name_en: string; name_ar: string; fee: number }[];
      if (!shipping[0]) throw new BadRequestException('Unsupported shipping destination');
      const rate = shipping[0];
      let subtotal = 0;
      const lines = variants.map(v => {
        const quantity = payload.items.find(i => i.variant_id === v.id)!.quantity;
        if (!v.active || v.physical_stock - v.reserved_stock < quantity) throw new ConflictException('Variant unavailable or insufficient stock');
        const line_total = v.price * quantity;
        subtotal += line_total;
        return { v, quantity, line_total };
      });
      if (!Number.isSafeInteger(subtotal) || subtotal + rate.fee > 2000000000) throw new BadRequestException('Order exceeds supported total');
      const id = randomUUID();
      const [number] = await m.query("SELECT nextval('order_reference_number')::text AS value") as { value: string }[];
      const reference = `ZEN-${number.value}`;
      const nonce = token();
      const access = guestToken(this.config.getOrThrow<string>('GUEST_TOKEN_SECRET'), nonce, replay);
      const deadline = new Date(Date.now() + this.config.getOrThrow<number>(payload.payment_method === 'CASH_ON_DELIVERY' ? 'COD_DEADLINE_HOURS' : 'TRANSFER_DEADLINE_HOURS') * 3600000);
      await m.query(`INSERT INTO orders(id,reference,guest_token_hash,payment_method,payment_status,customer_name,phone,address,notes,
        governorate_code,governorate_name_en,governorate_name_ar,subtotal,shipping_fee,total,recipient,deadline,city)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [id, reference, hash(access), payload.payment_method, payload.payment_method === 'CASH_ON_DELIVERY' ? 'UNPAID' : 'AWAITING_TRANSFER', payload.customer_name, payload.phone, payload.address, payload.notes, rate.code, rate.name_en, rate.name_ar, subtotal, rate.fee, subtotal + rate.fee, this.recipient(payload.payment_method), deadline, payload.city || null]);
      for (const { v, quantity, line_total } of lines) {
        await m.query(`INSERT INTO order_items(id,order_id,variant_id,name_en,name_ar,sku,format,volume_ml,unit_price,quantity,line_total)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [randomUUID(), id, v.id, v.name_en, v.name_ar, v.sku, v.format, v.volume_ml, v.price, quantity, line_total]);
        await m.query('UPDATE variants SET reserved_stock=reserved_stock+$2 WHERE id=$1', [v.id, quantity]);
        await this.stockEvent(m, v.id, id, null, 0, quantity, 'Checkout reservation');
      }
      await m.query('INSERT INTO checkout_keys(key_hash,replay_hash,payload_hash,nonce,order_id) VALUES($1,$2,$3,$4,$5)', [hash(key), hash(replay), payloadHash, nonce, id]);
      await this.event(m, id, null, null, 'PENDING_CONFIRMATION', 'Guest checkout');
      created = true;
      return { ...await this.details(m, id), guest_access_token: access };
    });
    // Only after commit, and never for idempotent replays; notifyNewOrder swallows its own errors.
    if (created) await this.notifications.notifyNewOrder(result);
    return result;
  }
  async authorizeGuest(reference: string, access: string | undefined): Promise<string> {
    if (!access || !/^[a-f0-9]{64}$/.test(access)) throw new NotFoundException('Order not found');
    const rows = await this.db.query('SELECT id FROM orders WHERE reference=$1 AND guest_token_hash=$2', [reference, hash(access)]) as { id: string }[];
    if (rows[0]) return rows[0].id;
    const [order] = await this.db.query('SELECT id,phone FROM orders WHERE reference=$1', [reference]) as { id: string; phone: string }[];
    if (!order || !timingSafeEqual(Buffer.from(access, 'hex'), Buffer.from(this.lookupToken(order), 'hex'))) throw new NotFoundException('Order not found');
    return order.id;
  }
  private lookupToken(order: { id: string; phone: string }): string {
    return guestToken(this.config.getOrThrow<string>('GUEST_TOKEN_SECRET'), `order-lookup:${order.id}`, order.phone);
  }
  async track(dto: TrackOrderDto): Promise<CheckoutResponseDto> {
    const [order] = await this.db.query('SELECT id,phone FROM orders WHERE reference=$1 AND phone=$2', [dto.reference, dto.phone]) as { id: string; phone: string }[];
    if (!order) throw new NotFoundException('Order not found');
    return { ...await this.details(this.db.manager, order.id), guest_access_token: this.lookupToken(order) };
  }
  async byPhone(dto: PhoneOrdersDto) {
    const rows = await this.db.query(`SELECT id,reference,status,created_at FROM orders WHERE phone=$1
      ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`, [dto.phone, dto.limit + 1, (dto.page - 1) * dto.limit]) as Pick<OrderRow, 'id' | 'reference' | 'status' | 'created_at'>[];
    const visible = rows.slice(0, dto.limit);
    const items = visible.length ? await this.db.query(`SELECT i.order_id,i.name_ar,i.name_en,i.volume_ml,i.quantity,p.slug,
      (SELECT pi.upload_id FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.display_order,pi.id LIMIT 1) AS upload_id
      FROM order_items i JOIN variants v ON v.id=i.variant_id JOIN products p ON p.id=v.product_id
      WHERE i.order_id=ANY($1::uuid[]) ORDER BY i.order_id,i.variant_id`, [visible.map(order => order.id)]) as {
        order_id: string; name_ar: string; name_en: string; volume_ml: number; quantity: number; slug: string; upload_id: string | null;
      }[] : [];
    // A phone number is not authentication. Never return full references, tokens, addresses or payment data here.
    return { items: visible.map(order => ({ reference_hint: order.reference.slice(-4), status: order.status, created_at: order.created_at,
      items: items.filter(item => item.order_id === order.id).map(item => ({ name_ar: item.name_ar, name_en: item.name_en,
        volume_ml: item.volume_ml, quantity: item.quantity, product: { slug: item.slug,
          images: item.upload_id ? [{ upload_id: item.upload_id }] : [] } })),
    })), has_more: rows.length > dto.limit, page: dto.page };
  }
  async guest(reference: string, access: string | undefined): Promise<GuestOrderResponseDto> { return this.details(this.db.manager, await this.authorizeGuest(reference, access)); }
  async details(m: EntityManager, id: string, admin = false): Promise<GuestOrderResponseDto & { history?: unknown[]; payments?: unknown[] }> {
    const [order] = await m.query(`SELECT ${orderColumns} FROM orders WHERE id=$1`, [id]) as OrderRow[];
    if (!order) throw new NotFoundException('Order not found');
    const items = await m.query(`SELECT i.*, CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object('slug',p.slug,
      'images',COALESCE((SELECT jsonb_agg(photo) FROM (SELECT pi.upload_id FROM product_images pi
        WHERE pi.product_id=p.id ORDER BY pi.display_order,pi.id LIMIT 1) photo),'[]'::jsonb)) END AS product
      FROM order_items i LEFT JOIN variants v ON v.id=i.variant_id LEFT JOIN products p ON p.id=v.product_id
      WHERE i.order_id=$1 ORDER BY i.variant_id`, [id]) as OrderItemResponseDto[];
    const receipts = await m.query('SELECT id,upload_id,state,reason,created_at,reviewed_at FROM payment_submissions WHERE order_id=$1 ORDER BY created_at', [id]) as ReceiptResponseDto[];
    const history = admin ? await m.query('SELECT * FROM order_events WHERE order_id=$1 ORDER BY created_at', [id]) : undefined;
    const payments = admin ? await m.query('SELECT * FROM payment_events WHERE order_id=$1 ORDER BY created_at', [id]) : undefined;
    return { ...order, items, receipts, ...(admin ? { history, payments } : {}) };
  }
  async list(dto: OrderListDto) {
    const args: unknown[] = [];
    const conditions: string[] = [];
    for (const k of ['reference','status','payment_method','payment_status'] as const) if (dto[k]) { args.push(dto[k]); conditions.push(`${k}=$${args.length}`); }
    if (dto.from) { args.push(dto.from); conditions.push(`created_at >= $${args.length}::timestamptz`); }
    if (dto.to) { args.push(dto.to); conditions.push(`created_at <= $${args.length}::timestamptz`); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const [count] = await this.db.query(`SELECT count(*)::int total FROM orders ${where}`, args) as { total: number }[];
    const rows = await this.db.query(`SELECT ${orderColumns} FROM orders ${where} ORDER BY created_at DESC,id LIMIT $${args.length + 1} OFFSET $${args.length + 2}`, [...args, dto.limit, (dto.page-1)*dto.limit]);
    return { items: rows, total: count.total, page: dto.page, limit: dto.limit };
  }
  async withLock<T>(id: string, work: (m: EntityManager, order: OrderRow) => Promise<T>): Promise<T> {
    return this.db.transaction(async m => {
      const [order] = await m.query(`SELECT ${orderColumns} FROM orders WHERE id=$1 FOR UPDATE`, [id]) as OrderRow[];
      if (!order) throw new NotFoundException('Order not found');
      return work(m, order);
    });
  }
  async stockEvent(m: EntityManager, variant: string, order: string, admin: string | null, physical: number, reserved: number, reason: string): Promise<void> {
    await m.query('INSERT INTO stock_events(id,variant_id,order_id,admin_id,physical_delta,reserved_delta,reason) VALUES($1,$2,$3,$4,$5,$6,$7)', [randomUUID(), variant, order, admin, physical, reserved, reason]);
  }
  async event(m: EntityManager, id: string, admin: string | null, from: string | null, to: string, reason: string | null): Promise<void> {
    await m.query('INSERT INTO order_events(id,order_id,admin_id,from_status,to_status,reason) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), id, admin, from, to, reason]);
  }
  async transition(id: string, dto: TransitionDto, admin: string) {
    return this.withLock(id, async (m, order) => {
      await this.changeStatus(m, order, dto.status, admin, dto.reason ?? null, dto);
      return this.details(m, id, true);
    });
  }
  async changeStatus(m: EntityManager, order: OrderRow, next: string, admin: string | null, reason: string | null, shipping?: TransitionDto): Promise<void> {
    if (order.status === next) return;
    const transitions: Record<string, string[]> = {
      PENDING_CONFIRMATION: ['CONFIRMED','CANCELLED','EXPIRED'], CONFIRMED: ['PREPARING','CANCELLED'],
      PREPARING: ['SHIPPED','CANCELLED'], SHIPPED: ['DELIVERED'], DELIVERED: [], CANCELLED: [], EXPIRED: [],
    };
    if (!transitions[order.status]?.includes(next)) throw new ConflictException('Invalid order transition');
    if (next === 'CONFIRMED' && order.payment_method !== 'CASH_ON_DELIVERY' && order.payment_status !== 'APPROVED') throw new ConflictException('Transfer payment must be approved first');
    if (next === 'CANCELLED' && !reason) throw new BadRequestException('Cancellation reason is required');
    if (next === 'EXPIRED' && (order.payment_status === 'AWAITING_REVIEW' || order.payment_status === 'APPROVED' || order.deadline.getTime() > Date.now())) throw new ConflictException('Order is not eligible for expiration');
    if (['SHIPPED','CANCELLED','EXPIRED'].includes(next)) {
      const items = await m.query('SELECT * FROM order_items WHERE order_id=$1 ORDER BY variant_id', [order.id]) as ItemRow[];
      await m.query('SELECT id FROM variants WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [items.map(i => i.variant_id)]);
      for (const item of items) {
        const physical = next === 'SHIPPED' ? -item.quantity : 0;
        await m.query('UPDATE variants SET physical_stock=physical_stock+$2,reserved_stock=reserved_stock-$3 WHERE id=$1', [item.variant_id, physical, item.quantity]);
        await this.stockEvent(m, item.variant_id, order.id, admin, physical, -item.quantity, next);
      }
    }
    const payment = next === 'CANCELLED' && order.payment_status === 'APPROVED' ? 'REFUND_REQUIRED' : order.payment_status;
    await m.query(`UPDATE orders SET status=$2::varchar,payment_status=$3,cancellation_reason=CASE WHEN $2::varchar='CANCELLED' THEN $4 ELSE cancellation_reason END,
      courier_name=COALESCE($5,courier_name),tracking_reference=COALESCE($6,tracking_reference),updated_at=now() WHERE id=$1`, [order.id, next, payment, reason, shipping?.courier_name ?? null, shipping?.tracking_reference ?? null]);
    await this.event(m, order.id, admin, order.status, next, reason);
    order.status = next; order.payment_status = payment;
  }
  async expireDue(): Promise<number> {
    const candidates = await this.db.query(`SELECT id FROM orders WHERE status='PENDING_CONFIRMATION' AND deadline<=now()
      AND payment_status IN ('UNPAID','AWAITING_TRANSFER','REJECTED') ORDER BY deadline LIMIT 100`) as { id: string }[];
    let expired = 0;
    for (const c of candidates) await this.withLock(c.id, async (m, order) => {
      if (order.status === 'PENDING_CONFIRMATION' && ['UNPAID','AWAITING_TRANSFER','REJECTED'].includes(order.payment_status) && order.deadline.getTime() <= Date.now()) {
        await this.changeStatus(m, order, 'EXPIRED', null, 'Confirmation/payment deadline elapsed'); expired++;
      }
    });
    return expired;
  }
}
