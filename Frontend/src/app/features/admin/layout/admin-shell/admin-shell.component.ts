import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiService } from '@core/services/ui.service';
import { ApiService } from '@core/api/api.service';
import { BrandComponent } from '@shared/components/brand/brand.component';
import { IconComponent } from '@shared/components/icon/icon.component';
import { OrdersComponent } from '../../pages/orders/orders.component';
import { ProductsComponent } from '../../pages/products/products.component';
import { ShippingComponent } from '../../pages/shipping/shipping.component';
import { LoginComponent } from '../../pages/login/login.component';
import { DashboardComponent } from '../../pages/dashboard/dashboard.component';
import { ReviewsComponent } from '../../pages/reviews/reviews.component';
import { PromotionsComponent } from '../../pages/promotions/promotions.component';
import { NotificationsComponent } from '../../pages/notifications/notifications.component';

@Component({
  imports: [
    RouterLink,
    BrandComponent,
    IconComponent,
    OrdersComponent,
    ProductsComponent,
    ShippingComponent,
    LoginComponent,
    DashboardComponent,
    ReviewsComponent,
    PromotionsComponent,
    NotificationsComponent,
  ],
  templateUrl: './admin-shell.component.html',
})
export class AdminShellComponent {
  ui = inject(UiService);
  api = inject(ApiService);
  tab = signal('dashboard');
  busy = signal(false);
  tabs = [
    { key: 'dashboard', ar: 'نظرة عامة', en: 'Overview', icon: 'spark' },
    { key: 'promotions', ar: 'العروض والشريط', en: 'Offers banner', icon: 'spark' },
    { key: 'orders', ar: 'الطلبات', en: 'Orders', icon: 'bag' },
    { key: 'products', ar: 'المنتجات والمخزون', en: 'Products & stock', icon: 'box' },
    { key: 'shipping', ar: 'الشحن وأسعاره', en: 'Shipping rates', icon: 'truck' },
    { key: 'reviews', ar: 'آراء العملاء', en: 'Customer reviews', icon: 'message' },
    { key: 'notifications', ar: 'إيميلات الطلبات', en: 'Order emails', icon: 'mail' },
  ];
  heading() {
    const tab = this.tabs.find((t) => t.key === this.tab())!;
    return this.ui.t(tab.ar, tab.en);
  }
  today() {
    return new Intl.DateTimeFormat(this.ui.lang() === 'ar' ? 'ar-EG' : 'en-GB', {
      dateStyle: 'long',
    }).format(new Date());
  }
  async logout() {
    this.busy.set(true);
    try {
      await this.api.logout();
    } catch {
      this.ui.notify(
        this.ui.t(
          'تم إغلاق الدخول محليًا. تعذر التأكد من إلغاء الجلسة على الخادم.',
          'Signed out locally. Server session revocation could not be confirmed.',
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }
  select(tab: string) {
    this.tab.set(tab);
  }
}
