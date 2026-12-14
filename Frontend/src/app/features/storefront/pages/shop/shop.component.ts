import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from '@core/api/api.service';
import { UiService } from '@core/services/ui.service';
import { StoreService } from '../../data-access/store.service';
import { IconComponent } from '@shared/components/icon/icon.component';
import { ProductCardComponent } from '../../components/product-card/product-card.component';
import type { Page } from '@core/models/page.model';
import type { Product } from '@core/models/catalog.model';
import { cardVariant } from '../../utils/card-variant';
import { scentFamilies } from '../../data/scent-families';

@Component({
  imports: [FormsModule, IconComponent, ProductCardComponent],
  templateUrl: './shop.component.html',
})
export class ShopComponent {
  ui = inject(UiService);
  store = inject(StoreService);
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  audiences = ['', 'FOR_HER', 'FOR_HIM', 'UNISEX'];
  audience = signal('');
  productType = signal('');
  readonly scents = scentFamilies;
  scent = signal<(typeof scentFamilies)[number] | undefined>(undefined);
  search = '';
  sort = 'newest';
  page = signal(1);
  total = signal(0);
  readonly limit = 12;
  loading = signal(false);
  error = signal('');
  products = signal<Product[]>([]);
  private requestVersion = 0;
  private filterRevision = signal(0);
  visible = computed(() => {
    this.filterRevision();
    if (!this.store.preview()) return this.products();
    let products = this.store
      .products()
      .filter(
        (p) =>
          (!this.audience() || p.audience === this.audience()) &&
          p.product_type === (this.productType() || 'PERFUME') &&
          (!this.scent() || this.scent()!.products.includes(p.slug)) &&
          `${p.name_ar} ${p.name_en} ${p.inspired_by_en}`
            .toLowerCase()
            .includes(this.search.toLowerCase()),
      );
    if (this.sort.startsWith('price'))
      products.sort(
        (a, b) =>
          ((cardVariant(a)?.price || 0) - (cardVariant(b)?.price || 0)) *
          (this.sort === 'price_asc' ? 1 : -1),
      );
    return products;
  });
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.scent.set(scentFamilies.find((s) => s.slug === params.get('scent')));
      this.productType.set(params.get('product_type') === 'MUSK' ? 'MUSK' : '');
      this.audience.set(
        this.audiences.includes(params.get('audience') || '') ? params.get('audience') || '' : '',
      );
      this.page.set(1);
      void this.load();
    });
  }
  pages() {
    return Math.ceil(this.total() / this.limit);
  }
  filter(value: string) {
    void this.router.navigate([], {
      queryParams: { audience: value || null, product_type: null },
      queryParamsHandling: 'merge',
    });
  }
  musk() {
    void this.router.navigate([], {
      queryParams: { product_type: 'MUSK', audience: null },
      queryParamsHandling: 'merge',
    });
  }
  selectScent(value: string) {
    void this.router.navigate([], {
      queryParams: { scent: value || null },
      queryParamsHandling: 'merge',
    });
  }
  searchNow() {
    this.page.set(1);
    void this.load();
  }
  preview() {
    this.store.showPreview();
    this.error.set('');
    this.total.set(this.visible().length);
  }
  async load() {
    if (this.store.preview()) {
      this.filterRevision.update((n) => n + 1);
      this.total.set(this.visible().length);
      return;
    }
    const version = ++this.requestVersion;
    this.loading.set(true);
    this.error.set('');
    const params = new URLSearchParams({
      page: String(this.page()),
      limit: String(this.limit),
      sort: this.sort,
    });
    if (this.search) params.set('search', this.search);
    if (this.audience()) params.set('audience', this.audience());
    params.set('product_type', this.productType() || 'PERFUME');
    if (this.scent()) params.set('slugs', this.scent()!.products.join(','));
    try {
      const data = await this.api.call<Page<Product>>(`/products?${params}`);
      if (version === this.requestVersion) {
        this.products.set(data.items);
        this.total.set(data.total);
      }
    } catch (e) {
      if (version === this.requestVersion) this.error.set((e as Error).message);
    } finally {
      if (version === this.requestVersion) this.loading.set(false);
    }
  }
}
