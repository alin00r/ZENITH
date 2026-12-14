import { Component, inject, signal, output } from '@angular/core';
import { UiService } from '@core/services/ui.service';
import { ApiService } from '@core/api/api.service';
import { StatusBadgeComponent } from '@shared/components/status-badge/status-badge.component';
import { IconComponent } from '@shared/components/icon/icon.component';
import type { Page } from '@core/models/page.model';
import type { Order } from '@core/models/order.model';
import type { Product } from '@core/models/catalog.model';

@Component({
  selector: 'z-admin-dashboard',
  imports: [StatusBadgeComponent, IconComponent],
  templateUrl: './dashboard.component.html',
})
export class DashboardComponent {
  ui = inject(UiService);
  api = inject(ApiService);
  navigate = output<string>();
  busy = signal(false);
  error = signal('');
  orderCount = signal(0);
  reviewCount = signal(0);
  productCount = signal(0);
  recent = signal<Order[]>([]);
  lowStock = signal<
    {
      id: string;
      name: string;
      stock: number;
    }[]
  >([]);
  constructor() {
    void this.dashboard();
  }
  async dashboard() {
    this.busy.set(true);
    this.error.set('');
    try {
      const [orders, reviews, products] = await Promise.all([
        this.api.call<Page<Order>>('/admin/orders?limit=8', { admin: true }),
        this.api.call<Page<Order>>('/admin/orders?payment_status=AWAITING_REVIEW&limit=1', {
          admin: true,
        }),
        this.api.call<Page<Product>>('/admin/products?limit=100', { admin: true }),
      ]);
      this.recent.set(orders.items);
      this.orderCount.set(orders.total);
      this.reviewCount.set(reviews.total);
      this.productCount.set(products.total);
      this.lowStock.set(
        products.items
          .filter((p) => p.active)
          .flatMap((p) =>
            p.variants
              .filter((v) => v.active && v.available_stock <= 5)
              .map((v) => ({
                id: v.id,
                name: this.ui.name(p),
                stock: v.available_stock,
              })),
          ),
      );
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
