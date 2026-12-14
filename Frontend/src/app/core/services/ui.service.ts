import { Injectable, signal, effect } from '@angular/core';

const states: Record<string, [string, string]> = {
  PENDING_CONFIRMATION: ['بانتظار التأكيد', 'Pending confirmation'],
  CONFIRMED: ['تم التأكيد', 'Confirmed'],
  PREPARING: ['جاري التجهيز', 'Preparing'],
  SHIPPED: ['تم الشحن', 'Shipped'],
  DELIVERED: ['تم التسليم', 'Delivered'],
  CANCELLED: ['ملغي', 'Cancelled'],
  EXPIRED: ['انتهت المهلة', 'Expired'],
  UNPAID: ['غير مدفوع', 'Unpaid'],
  AWAITING_TRANSFER: ['بانتظار التحويل', 'Awaiting transfer'],
  AWAITING_REVIEW: ['بانتظار المراجعة', 'Awaiting review'],
  REJECTED: ['مرفوض', 'Rejected'],
  APPROVED: ['تمت الموافقة', 'Approved'],
  REFUND_REQUIRED: ['مطلوب استرداد', 'Refund required'],
  REFUNDED: ['تم تسجيل الاسترداد', 'Refund recorded'],
  COLLECTED: ['تم التحصيل', 'Collected'],
  SETTLED: ['تم التوريد', 'Settled'],
  PENDING: ['بانتظار المراجعة', 'Pending review'],
};
@Injectable({ providedIn: 'root' })
export class UiService {
  lang = signal<'ar' | 'en'>(this.initialLanguage());
  message = signal('');
  private timer?: ReturnType<typeof setTimeout>;
  constructor() {
    effect(() => {
      document.documentElement.lang = this.lang();
      document.documentElement.dir = this.lang() === 'ar' ? 'rtl' : 'ltr';
      try {
        localStorage.setItem('zenith.lang', this.lang());
      } catch {}
    });
  }
  private initialLanguage(): 'ar' | 'en' {
    try {
      return localStorage.getItem('zenith.lang') === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  }
  t(ar: string, en: string) {
    return this.lang() === 'ar' ? ar : en;
  }
  toggle() {
    this.lang.update((l) => (l === 'ar' ? 'en' : 'ar'));
  }
  name(object: object | undefined | null, field = 'name'): string {
    const o = object as Record<string, unknown> | null;
    return String(o?.[`${field}_${this.lang()}`] || o?.[`${field}_en`] || '');
  }
  money(piastres: number) {
    return new Intl.NumberFormat(this.lang() === 'ar' ? 'ar-EG' : 'en-EG', {
      style: 'currency',
      currency: 'EGP',
      maximumFractionDigits: 2,
    }).format(piastres / 100);
  }
  date(value: string) {
    return new Intl.DateTimeFormat(this.lang() === 'ar' ? 'ar-EG' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }
  status(value: string) {
    const pair = states[value];
    return pair ? this.t(...pair) : value;
  }
  method(value: string) {
    return (
      (
        {
          CASH_ON_DELIVERY: this.t('الدفع عند الاستلام', 'Cash on delivery'),
          VODAFONE_CASH: this.t('فودافون كاش', 'Vodafone Cash'),
          INSTAPAY: this.t('إنستاباي', 'InstaPay'),
        } as Record<string, string>
      )[value] || value
    );
  }
  audience(value: string) {
    return (
      (
        {
          FOR_HER: this.t('لها', 'For her'),
          FOR_HIM: this.t('له', 'For him'),
          UNISEX: this.t('للجميع', 'Unisex'),
        } as Record<string, string>
      )[value] || value
    );
  }
  notify(message: string) {
    this.message.set(message);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.message.set(''), 5000);
  }
}
