import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '@core/api/api.service';
import { ApiFailure } from '@core/api/api-failure';
import { UiService } from '@core/services/ui.service';
import { StoreService } from '../../data-access/store.service';
import type { Checkout } from '../../models/checkout.model';
import type { Order } from '@core/models/order.model';
import type { Shipping } from '@core/models/shipping.model';
import { checkoutStillUncertain, randomSecret, validateCheckout } from '../../utils/checkout';
import { IconComponent } from '@shared/components/icon/icon.component';
import { trackingPath } from '../../utils/order-access';
import { shippingOptions } from '@shared/utils/shipping-options';

@Component({
  imports: [FormsModule, RouterLink, IconComponent],
  templateUrl: './checkout.component.html',
})
export class CheckoutComponent {
  ui = inject(UiService);
  store = inject(StoreService);
  private api = inject(ApiService);
  private router = inject(Router);
  shipping = signal<Shipping[]>([]);
  sortedShipping = computed(() => shippingOptions(this.shipping(), this.ui.lang()));
  methods = signal<string[]>([]);
  readonly paymentOptions = ['CASH_ON_DELIVERY', 'INSTAPAY', 'VODAFONE_CASH'];
  loading = signal(true);
  busy = signal(false);
  error = signal('');
  uncertain = signal(false);
  submitted = signal(false);
  details = {
    customer_name: '',
    phone: '',
    governorate_code: '',
    city: '',
    address: '',
    notes: '',
    payment_method: '',
  };
  private attempt: {
    key: string;
    secret: string;
    body: Checkout;
  } | null = null;
  constructor() {
    void this.prepare();
  }
  async prepare() {
    try {
      await this.store.refreshCart();
      const [shipping, methods] = await Promise.all([
        this.api.call<Shipping[]>('/shipping'),
        this.api.call<{
          methods: string[];
        }>('/payments/methods'),
      ]);
      this.shipping.set(shipping);
      this.methods.set(methods.methods);
      this.details.payment_method = methods.methods[0] || '';
      if (!shipping.length || !methods.methods.length)
        throw new Error(
          this.ui.t(
            'الشحن أو الدفع غير متاح حاليًا.',
            'Shipping or payment is currently unavailable.',
          ),
        );
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.loading.set(false);
    }
  }
  shippingFee() {
    return this.shipping().find((r) => r.code === this.details.governorate_code)?.fee || 0;
  }
  eligible() {
    return (
      this.store.lines().length > 0 &&
      !this.store.lines().some((l) => l.unavailable) &&
      this.store.count() <= 100 &&
      this.shipping().some((r) => r.code === this.details.governorate_code) &&
      this.methods().includes(this.details.payment_method)
    );
  }
  async place() {
    if (this.busy() || this.store.preview()) return;
    this.error.set('');
    if (!this.attempt) {
      if (!this.eligible()) {
        this.error.set(
          this.ui.t(
            'راجع المخزون والمحافظة وطريقة الدفع.',
            'Check stock, shipping destination and payment method.',
          ),
        );
        return;
      }
      const body = {
        ...this.details,
        items: this.store.items().map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })),
      };
      const invalid = validateCheckout(body);
      if (invalid) {
        this.error.set(
          invalid === 'phone'
            ? this.ui.t('اكتب رقم موبايل مصري صحيح', 'Enter a valid Egyptian mobile number')
            : this.ui.t(
                'راجع بيانات الطلب والعنوان والكمية.',
                'Check your order details, address and quantity.',
              ),
        );
        return;
      }
      this.attempt = { key: randomSecret(), secret: randomSecret(), body };
    }
    this.busy.set(true);
    try {
      const order = await this.api.call<Order>('/orders', {
        method: 'POST',
        body: this.attempt.body,
        headers: { 'Idempotency-Key': this.attempt.key, 'X-Checkout-Secret': this.attempt.secret },
      });
      if (!order.guest_access_token)
        throw new ApiFailure(0, 'Missing order access token. Retry this checkout.');
      const access = { reference: order.reference, token: order.guest_access_token };
      this.store.guest.set(access);
      this.submitted.set(true);
      this.uncertain.set(false);
      this.store.clear();
      this.attempt = null;
      this.busy.set(false);
      await this.router.navigateByUrl(trackingPath(access));
    } catch (e) {
      const error = e as ApiFailure;
      this.error.set(error.message);
      if (checkoutStillUncertain(this.uncertain(), error.status, error.message))
        this.uncertain.set(true);
      else {
        this.attempt = null;
        this.uncertain.set(false);
        if (error.status === 409) await this.store.refreshCart();
      }
    } finally {
      this.busy.set(false);
    }
  }
  canLeave() {
    return (
      this.submitted() ||
      (!this.busy() && !this.uncertain()) ||
      confirm(
        this.ui.t(
          'الطلب لسه مش محسوم. مغادرة الصفحة هتفقد بيانات إعادة المحاولة. متأكد؟',
          'Checkout is not resolved. Leaving will lose retry credentials. Continue?',
        ),
      )
    );
  }
  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.busy() || this.uncertain()) event.preventDefault();
  }
}
