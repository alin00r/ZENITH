import { Component, inject, signal } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '@core/api/api.service';
import { UiService } from '@core/services/ui.service';
import { StatusBadgeComponent } from '@shared/components/status-badge/status-badge.component';
import { ReceiptDialogComponent } from '@shared/components/receipt-dialog/receipt-dialog.component';
import { allowedTransitions } from '../../utils/order-transitions';
import type { Order } from '@core/models/order.model';
import type { Page } from '@core/models/page.model';

@Component({
  selector: 'z-admin-orders',
  imports: [FormsModule, StatusBadgeComponent, ReceiptDialogComponent],
  templateUrl: './orders.component.html',
})
export class OrdersComponent implements OnDestroy {
  api = inject(ApiService);
  ui = inject(UiService);
  orders = signal<Order[]>([]);
  order = signal<Order | null>(null);
  page = signal(1);
  total = signal(0);
  busy = signal(false);
  error = signal('');
  receiptUrl = signal('');
  reference = '';
  filterStatus = '';
  filterPayment = '';
  next = '';
  reason = '';
  courier = '';
  tracking = '';
  decision = 'REJECTED';
  reviewReason = '';
  transactionRef = '';
  verified = false;
  moneyRef = '';
  occurred = '';
  moneyNote = '';
  moneyVerified = false;
  statuses = [
    'PENDING_CONFIRMATION',
    'CONFIRMED',
    'PREPARING',
    'SHIPPED',
    'DELIVERED',
    'CANCELLED',
    'EXPIRED',
  ];
  paymentStatuses = [
    'UNPAID',
    'AWAITING_TRANSFER',
    'AWAITING_REVIEW',
    'REJECTED',
    'APPROVED',
    'REFUND_REQUIRED',
    'REFUNDED',
    'COLLECTED',
    'SETTLED',
  ];
  transitions = allowedTransitions;
  constructor() {
    void this.load();
  }
  async load() {
    this.busy.set(true);
    this.error.set('');
    const p = new URLSearchParams({ page: String(this.page()), limit: '20' });
    if (this.reference) p.set('reference', this.reference.trim());
    if (this.filterStatus) p.set('status', this.filterStatus);
    if (this.filterPayment) p.set('payment_status', this.filterPayment);
    try {
      const data = await this.api.call<Page<Order>>(`/admin/orders?${p}`, { admin: true });
      this.orders.set(data.items);
      this.total.set(data.total);
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
  async open(id: string) {
    this.busy.set(true);
    this.error.set('');
    try {
      this.order.set(await this.api.call<Order>(`/admin/orders/${id}`, { admin: true }));
      this.next = '';
      this.reason = '';
      this.verified = false;
      this.moneyVerified = false;
      this.moneyRef = '';
      this.moneyNote = '';
      this.occurred = '';
      this.reviewReason = '';
      this.transactionRef = '';
      this.decision = 'REJECTED';
      setTimeout(() => document.querySelector('.order-detail')?.scrollIntoView({ block: 'start' }));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
  private async change(path: string, body: unknown, method = 'POST') {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const updated = await this.api.call<Order>(`/admin/orders/${this.order()!.id}${path}`, {
        admin: true,
        method,
        body,
      });
      this.order.set(updated);
      this.orders.update((all) => all.map((o) => (o.id === updated.id ? updated : o)));
      this.next = '';
      this.verified = false;
      this.moneyVerified = false;
      this.ui.notify(this.ui.t('تم الحفظ', 'Saved'));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
  transition() {
    const body: Record<string, string> = { status: this.next };
    if (this.reason.trim()) body['reason'] = this.reason.trim();
    if (this.next === 'SHIPPED') {
      if (this.courier) body['courier_name'] = this.courier;
      if (this.tracking) body['tracking_reference'] = this.tracking;
    }
    void this.change('/status', body, 'PATCH');
  }
  review(id: string) {
    if (this.decision === 'APPROVED' && !this.verified) return;
    const body: Record<string, string> = { decision: this.decision };
    if (this.reviewReason.trim()) body['reason'] = this.reviewReason.trim();
    if (this.transactionRef.trim()) body['transaction_reference'] = this.transactionRef.trim();
    void this.change(`/payments/${id}/review`, body);
  }
  financialAction(o: Order) {
    if (o.status === 'CANCELLED' && o.payment_status === 'REFUND_REQUIRED') return 'refund';
    if (o.status === 'DELIVERED' && o.payment_method === 'CASH_ON_DELIVERY') {
      if (o.payment_status === 'UNPAID') return 'collection';
      if (o.payment_status === 'COLLECTED') return 'remittance';
    }
    return '';
  }
  actionLabel(action: string) {
    return action === 'refund'
      ? this.ui.t('تسجيل استرداد خارجي', 'Record external refund')
      : action === 'collection'
        ? this.ui.t('تسجيل تحصيل العميل', 'Record customer collection')
        : this.ui.t('تسجيل توريد المندوب', 'Record courier remittance');
  }
  recordMoney(action: string) {
    if (!this.moneyVerified || action !== this.financialAction(this.order()!)) return;
    const date = new Date(this.occurred);
    if (Number.isNaN(date.getTime())) return;
    void this.change(`/${action}`, {
      amount: this.order()!.total,
      reference: this.moneyRef,
      occurred_at: date.toISOString(),
      note: this.moneyNote,
    });
  }
  async viewReceipt(id: string) {
    try {
      const blob = await this.api.call<Blob>(`/admin/orders/${this.order()!.id}/receipts/${id}`, {
        admin: true,
        binary: true,
      });
      this.closeReceipt();
      this.receiptUrl.set(URL.createObjectURL(blob));
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
  closeReceipt() {
    if (this.receiptUrl()) URL.revokeObjectURL(this.receiptUrl());
    this.receiptUrl.set('');
  }
  ngOnDestroy() {
    this.closeReceipt();
  }
}
