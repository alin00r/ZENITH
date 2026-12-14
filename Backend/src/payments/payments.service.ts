import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { EntityManager } from 'typeorm';
import { OrdersService } from '../orders/orders.service';
import { MoneyRecordDto, ReviewDto } from './payments.dto';

export interface ImageMetadata { id: string; storage_key: string; mime: string; bytes: number; width: number; height: number; imagekit_file_id?: string | null }
@Injectable()
export class PaymentsService {
  constructor(private readonly orders: OrdersService, private readonly config: ConfigService) {}
  async attachReceipt(orderId: string, image: ImageMetadata) {
    return this.orders.withLock(orderId, async (m, order) => {
      if (order.status !== 'PENDING_CONFIRMATION' || order.payment_method === 'CASH_ON_DELIVERY' || !['AWAITING_TRANSFER','REJECTED'].includes(order.payment_status)) throw new ConflictException('Order cannot accept a receipt');
      if (order.deadline.getTime() <= Date.now()) throw new ConflictException('Payment deadline elapsed');
      const [stats] = await m.query('SELECT count(*)::int count,max(created_at) latest FROM payment_submissions WHERE order_id=$1', [orderId]) as { count: number; latest: Date | null }[];
      if (stats.count >= this.config.getOrThrow<number>('RECEIPT_LIMIT')) throw new ConflictException('Receipt limit reached; contact the store');
      if (stats.latest && Date.now() - stats.latest.getTime() < 60000) throw new ConflictException('Wait one minute between submissions');
      await m.query(`INSERT INTO uploads(id,storage_key,kind,order_id,mime,bytes,width,height,imagekit_file_id) VALUES($1,$2,'RECEIPT',$3,$4,$5,$6,$7,$8)`, [image.id, image.storage_key, orderId, image.mime, image.bytes, image.width, image.height,image.imagekit_file_id || null]);
      const id = randomUUID();
      await m.query('INSERT INTO payment_submissions(id,order_id,upload_id) VALUES($1,$2,$3)', [id, orderId, image.id]);
      await m.query("UPDATE orders SET payment_status='AWAITING_REVIEW',updated_at=now() WHERE id=$1", [orderId]);
      return { id, upload_id: image.id, state: 'PENDING' };
    });
  }
  async review(orderId: string, submission: string, dto: ReviewDto, admin: string) {
    return this.orders.withLock(orderId, async (m, order) => {
      if (['CANCELLED','EXPIRED'].includes(order.status)) throw new ConflictException('Order is closed');
      const [receipt] = await m.query('SELECT * FROM payment_submissions WHERE id=$1 AND order_id=$2 FOR UPDATE', [submission, orderId]) as { state: string; transaction_reference: string | null }[];
      if (!receipt) throw new NotFoundException('Receipt not found');
      if (receipt.state !== 'PENDING') {
        if (receipt.state === dto.decision && (dto.transaction_reference ?? null) === receipt.transaction_reference) return this.orders.details(m, orderId, true);
        throw new ConflictException('Receipt already reviewed');
      }
      if (order.status !== 'PENDING_CONFIRMATION' || order.payment_status !== 'AWAITING_REVIEW') throw new ConflictException('Order cannot be reviewed');
      if (dto.decision === 'REJECTED' && !dto.reason?.trim()) throw new BadRequestException('Rejection reason required');
      await m.query('UPDATE payment_submissions SET state=$2,reviewed_by=$3,reviewed_at=now(),reason=$4,transaction_reference=$5 WHERE id=$1', [submission, dto.decision, admin, dto.reason ?? null, dto.transaction_reference ?? null]);
      await this.record(m, orderId, admin, order.payment_method, dto.decision === 'APPROVED' ? 'APPROVAL' : 'REJECTION', dto.decision === 'APPROVED' ? order.total : 0, dto.transaction_reference ?? null, dto.reason ?? null);
      const deadline = new Date(Date.now() + this.config.getOrThrow<number>('RESUBMISSION_HOURS') * 3600000);
      order.payment_status = dto.decision;
      await m.query('UPDATE orders SET payment_status=$2::varchar,deadline=CASE WHEN $2::varchar=\'REJECTED\' THEN $3::timestamptz ELSE deadline END,updated_at=now() WHERE id=$1', [orderId, dto.decision, deadline]);
      if (dto.decision === 'APPROVED') await this.orders.changeStatus(m, order, 'CONFIRMED', admin, 'Transfer manually verified');
      return this.orders.details(m, orderId, true);
    });
  }
  private async record(m: EntityManager, orderId: string, admin: string, method: string, kind: string, amount: number, reference: string | null, note: string | null, occurred?: string): Promise<void> {
    await m.query(`INSERT INTO payment_events(id,order_id,admin_id,method,kind,amount,reference,note,occurred_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::timestamptz,now()))`, [randomUUID(), orderId, admin, method, kind, amount, reference, note, occurred ?? null]);
  }
  async money(orderId: string, kind: 'REFUND' | 'COLLECTION' | 'REMITTANCE', dto: MoneyRecordDto, admin: string) {
    return this.orders.withLock(orderId, async (m, order) => {
      if (dto.amount !== order.total) throw new BadRequestException('Only exact full-order amounts are supported');
      if (new Date(dto.occurred_at).getTime() > Date.now() + 60000 || new Date(dto.occurred_at).getTime() < order.created_at.getTime()) throw new BadRequestException('Timestamp must be between checkout and the present');
      const [existing] = await m.query('SELECT amount,reference FROM payment_events WHERE order_id=$1 AND kind=$2', [orderId, kind]) as { amount: number; reference: string }[];
      if (existing) {
        if (existing.amount !== dto.amount || existing.reference !== dto.reference) throw new ConflictException('This action was already recorded differently');
        return this.orders.details(m, orderId, true);
      }
      if (kind === 'REFUND') {
        if (order.status !== 'CANCELLED' || order.payment_status !== 'REFUND_REQUIRED' || order.payment_method === 'CASH_ON_DELIVERY') throw new ConflictException('No full transfer refund is due');
      } else {
        if (order.payment_method !== 'CASH_ON_DELIVERY' || order.status !== 'DELIVERED') throw new ConflictException('COD money can be recorded only after delivery');
        if (kind === 'COLLECTION' && order.payment_status !== 'UNPAID') throw new ConflictException('Order is not awaiting collection');
        if (kind === 'REMITTANCE' && order.payment_status !== 'COLLECTED') throw new ConflictException('Record customer collection before courier remittance');
      }
      await this.record(m, orderId, admin, order.payment_method, kind, dto.amount, dto.reference, dto.note, dto.occurred_at);
      await m.query('UPDATE orders SET payment_status=$2,updated_at=now() WHERE id=$1', [orderId, { REFUND: 'REFUNDED', COLLECTION: 'COLLECTED', REMITTANCE: 'SETTLED' }[kind]]);
      return this.orders.details(m, orderId, true);
    });
  }
}
