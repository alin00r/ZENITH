import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UiService } from '@core/services/ui.service';
import { ApiService } from '@core/api/api.service';
import { StoreService } from '../../data-access/store.service';
import { StatusBadgeComponent } from '@shared/components/status-badge/status-badge.component';
import { ReceiptDialogComponent } from '@shared/components/receipt-dialog/receipt-dialog.component';
import { credentialsFromTrackingLink, trackingCredentials } from '../../utils/order-access';
import { ApiFailure } from '@core/api/api-failure';
import type { Order } from '@core/models/order.model';
import type { OrderSummary } from '@core/models/order-summary.model';
import { productImage } from '@shared/utils/product-image';
import { IconComponent } from '@shared/components/icon/icon.component';
import { orderProgress } from '../../utils/order-progress';

@Component({
  imports: [FormsModule, StatusBadgeComponent, ReceiptDialogComponent, IconComponent],
  templateUrl: './order-tracking.component.html',
  styleUrl: './order-tracking.component.css',
})
export class OrderTrackingComponent implements OnDestroy {
  ui = inject(UiService);
  store = inject(StoreService);
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  order = signal<Order | null>(null);
  busy = signal(false);
  error = signal('');
  receiptUrl = signal('');
  reference = '';
  phone = '';
  token = '';
  trackingUrl = '';
  summaries = signal<OrderSummary[] | null>(null);
  hasMore = signal(false);
  page = 1;
  private searchedPhone = '';
  image = productImage;
  progress = orderProgress;
  orderImage(item: Order['items'][number]) {
    const product =
      item.product ||
      this.store.products().find((p) => p.variants.some((v) => v.id === item.variant_id));
    return productImage(product || { slug: '', images: [] });
  }
  statusMessage(order: Order) {
    if (
      order.status === 'PENDING_CONFIRMATION' &&
      ['AWAITING_TRANSFER', 'REJECTED'].includes(order.payment_status)
    )
      return this.ui.t(
        'كمّل التحويل وارفع الإيصال عشان نراجع طلبك',
        'Complete your transfer and upload the receipt so we can review your order',
      );
    const messages: Record<string, [string, string]> = {
      PENDING_CONFIRMATION: [
        'استلمنا طلبك وبنراجع بياناته',
        'Your order is in and we are reviewing the details',
      ],
      CONFIRMED: [
        'طلبك اتأكد والخطوة الجاية تجهيزه',
        'Your order is confirmed and will be prepared next',
      ],
      PREPARING: ['بنجهّز عطورك للشحن', 'We are getting your fragrances ready to ship'],
      SHIPPED: ['طلبك اتشحن وهو في الطريق ليك', 'Your order has shipped and is on its way'],
      DELIVERED: ['طلبك وصل نتمنى تستمتع بعطرك', 'Your order has arrived Enjoy your fragrance'],
      CANCELLED: ['تم إلغاء الطلب', 'This order has been cancelled'],
      EXPIRED: ['انتهت مهلة تأكيد الطلب', 'The confirmation window for this order has ended'],
    };
    const message = messages[order.status];
    return message
      ? this.ui.t(...message)
      : this.ui.t('تابع آخر تحديث لطلبك هنا', 'See the latest update for your order here');
  }
  private requestVersion = 0;
  receipt: File | null = null;
  async findByPhone(page = 1) {
    if (this.busy()) return;
    const version = ++this.requestVersion;
    const phone = page === 1 ? this.phone.trim() : this.searchedPhone;
    if (page === 1) this.summaries.set(null);
    this.error.set('');
    this.busy.set(true);
    try {
      const result = await this.api.call<{ items: OrderSummary[]; has_more: boolean }>(
        '/orders/by-phone',
        {
          method: 'POST',
          body: { phone, page, limit: 10 },
        },
      );
      if (version !== this.requestVersion) return;
      this.searchedPhone = phone;
      this.page = page;
      this.summaries.set(
        page === 1 ? result.items : [...(this.summaries() || []), ...result.items],
      );
      this.hasMore.set(result.has_more);
    } catch (e) {
      if (version === this.requestVersion)
        this.error.set(
          e instanceof ApiFailure && e.status === 400
            ? this.ui.t('اكتب رقم موبايل مصري صحيح.', 'Enter a valid Egyptian mobile number.')
            : (e as Error).message,
        );
    } finally {
      if (version === this.requestVersion) this.busy.set(false);
    }
  }
  async copyReference() {
    try {
      await navigator.clipboard.writeText(this.reference);
      this.ui.notify(this.ui.t('تم نسخ رقم الطلب', 'Order number copied'));
    } catch {
      this.ui.notify(
        this.ui.t('احتفظ برقم الطلب الظاهر فوق.', 'Save the order number shown above.'),
      );
    }
  }
  async showAllOrders() {
    const phone = this.order()?.phone || this.phone;
    this.forget();
    this.phone = phone;
    await this.findByPhone();
  }
  constructor() {
    this.route.fragment.pipe(takeUntilDestroyed()).subscribe((fragment) => {
      if (fragment) {
        this.trackingUrl = new URL(`/track#${fragment}`, window.location.origin).href;
        this.openLink();
      } else {
        const access = this.store.guest();
        if (access && !this.order()) {
          this.reference = access.reference;
          this.token = access.token;
          void this.load();
        }
      }
    });
  }
  openLink() {
    try {
      const access = credentialsFromTrackingLink(this.trackingUrl, window.location.origin);
      if (this.order() && access.reference === this.reference && access.token === this.token)
        return;
      this.reference = access.reference;
      this.token = access.token;
      this.order.set(null);
      this.closeReceipt();
      this.receipt = null;
      void this.load();
    } catch {
      this.requestVersion++;
      this.busy.set(false);
      this.order.set(null);
      this.closeReceipt();
      this.error.set(
        this.ui.t(
          'رابط المتابعة غير صحيح انسخه كاملًا من صفحة طلبك',
          'That tracking link is not valid Copy the full link from your order page',
        ),
      );
    }
  }
  async findOrder() {
    if (this.busy()) return;
    const version = ++this.requestVersion;
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.api.call<Order & { guest_access_token: string }>('/orders/track', {
        method: 'POST',
        body: { reference: this.reference.trim(), phone: this.phone.trim() },
      });
      if (version !== this.requestVersion) return;
      this.reference = result.reference;
      this.token = result.guest_access_token;
      this.store.guest.set(trackingCredentials({ reference: result.reference, token: this.token }));
      const { guest_access_token, ...order } = result;
      this.order.set(order);
      void this.router.navigate([], { fragment: '', replaceUrl: true });
    } catch (e) {
      if (version !== this.requestVersion) return;
      this.error.set(
        e instanceof ApiFailure && [400, 401, 404].includes(e.status)
          ? this.ui.t(
              'راجع رقم الطلب ورقم الموبايل وحاول تاني.',
              'Check your order number and mobile number, then try again.',
            )
          : (e as Error).message,
      );
    } finally {
      if (version === this.requestVersion) this.busy.set(false);
    }
  }
  async load() {
    const version = ++this.requestVersion;
    this.error.set('');
    this.busy.set(true);
    try {
      const access = trackingCredentials({
        reference: this.reference.trim(),
        token: this.token.trim(),
      });
      const order = await this.api.call<Order>(`/orders/${access.reference}`, {
        guest: access.token,
      });
      if (version !== this.requestVersion) return;
      this.reference = access.reference;
      this.token = access.token;
      this.order.set(order);
      this.store.guest.set(access);
      void this.router.navigate([], { fragment: '', replaceUrl: true });
    } catch (e) {
      if (version === this.requestVersion) {
        this.error.set(
          e instanceof ApiFailure && [401, 404].includes(e.status)
            ? this.ui.t(
                'تعذر فتح الطلب. جرب رقم الطلب ورقم الموبايل مرة تانية.',
                'Could not open this order. Try your order number and mobile number again.',
              )
            : (e as Error).message,
        );
      }
    } finally {
      if (version === this.requestVersion) this.busy.set(false);
    }
  }
  canUpload() {
    const o = this.order();
    return (
      o?.status === 'PENDING_CONFIRMATION' &&
      o.payment_method !== 'CASH_ON_DELIVERY' &&
      ['AWAITING_TRANSFER', 'REJECTED'].includes(o.payment_status) &&
      new Date(o.deadline).getTime() > Date.now()
    );
  }
  chooseReceipt(event: Event) {
    this.receipt = (event.target as HTMLInputElement).files?.[0] || null;
  }
  async submitReceipt() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.upload(`/orders/${this.reference}/receipts`, this.receipt, {
        guest: this.token,
      });
      this.receipt = null;
      this.ui.notify(this.ui.t('تم إرسال الإيصال للمراجعة', 'Receipt submitted for review'));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
    await this.load();
  }
  async copyRecipient() {
    try {
      await navigator.clipboard.writeText(this.order()?.recipient?.recipient || '');
      this.ui.notify(this.ui.t('تم النسخ', 'Copied'));
    } catch {
      this.ui.notify(
        this.ui.t('انسخ بيانات التحويل يدويًا', 'Copy the transfer destination manually'),
      );
    }
  }
  async viewReceipt(id: string) {
    this.busy.set(true);
    try {
      const blob = await this.api.call<Blob>(`/orders/${this.reference}/receipts/${id}`, {
        guest: this.token,
        binary: true,
      });
      this.closeReceipt();
      this.receiptUrl.set(URL.createObjectURL(blob));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
  closeReceipt() {
    if (this.receiptUrl()) URL.revokeObjectURL(this.receiptUrl());
    this.receiptUrl.set('');
  }
  forget() {
    this.requestVersion++;
    this.busy.set(false);
    this.closeReceipt();
    this.store.guest.set(null);
    this.order.set(null);
    this.token = '';
    this.reference = '';
    this.phone = '';
    this.summaries.set(null);
    this.hasMore.set(false);
    this.searchedPhone = '';
    this.trackingUrl = '';
    this.receipt = null;
    this.error.set('');
    void this.router.navigate([], { fragment: '', replaceUrl: true });
  }
  ngOnDestroy() {
    this.requestVersion++;
    this.closeReceipt();
  }
}
