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
import {
  checkoutFieldErrors,
  checkoutStillUncertain,
  randomSecret,
  validateCheckout,
} from '../../utils/checkout';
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
  attempted = signal(false);
  touched = new Set<string>();
  fieldError(field: keyof CheckoutComponent['details']) {
    if (!this.attempted() && !this.touched.has(field)) return '';
    const messages = {
      customer_name: this.ui.t(
        'اكتب الاسم بالكامل من حرفين إلى 150 حرف.',
        'Enter your full name (2–150 characters).',
      ),
      phone: this.ui.t(
        'اكتب رقم موبايل مصري صحيح: 11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015.',
        'Enter a valid Egyptian mobile: 11 digits starting with 010, 011, 012 or 015.',
      ),
      governorate_code: this.ui.t(
        'اختار محافظة متاح لها الشحن.',
        'Select a governorate with available shipping.',
      ),
      city: this.ui.t(
        'اكتب المدينة أو المنطقة من حرفين إلى 100 حرف.',
        'Enter your city or area (2–100 characters).',
      ),
      address: this.ui.t(
        'اكتب العنوان بالتفصيل من 10 إلى 1000 حرف.',
        'Enter your full address (10–1000 characters).',
      ),
      notes: this.ui.t(
        'ملاحظات التوصيل بحد أقصى 1000 حرف.',
        'Delivery notes must be at most 1000 characters.',
      ),
      payment_method: this.ui.t('اختار طريقة دفع متاحة.', 'Select an available payment method.'),
    };
    const invalid =
      checkoutFieldErrors(this.details)[field] ||
      (field === 'governorate_code' &&
        !this.shipping().some((r) => r.code === this.details.governorate_code)) ||
      (field === 'payment_method' && !this.methods().includes(this.details.payment_method));
    return invalid ? messages[field] : '';
  }
  checkoutProblem() {
    for (const field of Object.keys(this.details) as (keyof CheckoutComponent['details'])[]) {
      const message = this.fieldError(field);
      if (message) return message;
    }
    if (!this.store.lines().length)
      return this.ui.t('ضيف منتج للسلة الأول.', 'Add a product to your bag first.');
    if (this.store.lines().some((l) => l.unavailable))
      return this.ui.t(
        'في منتج غير متاح أو الكمية المطلوبة أكبر من المخزون. راجع السلة.',
        'An item is unavailable or exceeds stock. Update your bag.',
      );
    if (this.store.count() > 100)
      return this.ui.t(
        'الحد الأقصى للطلب 100 قطعة. قلل الكمية في السلة.',
        'Orders can contain at most 100 items. Reduce the quantity in your bag.',
      );
    return '';
  }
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
    if (this.busy() || this.loading()) return;
    this.attempted.set(true);
    this.error.set('');
    if (this.store.preview()) {
      this.error.set(
        this.ui.t('الطلب غير متاح في وضع المعاينة.', 'Orders cannot be placed in preview mode.'),
      );
      return;
    }
    if (!this.attempt) {
      const problem = this.checkoutProblem();
      if (problem) {
        this.error.set(problem);
        return;
      }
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
