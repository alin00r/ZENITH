import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { ApiService } from '@core/api/api.service';
import { UiService } from '@core/services/ui.service';
import type { CartItem } from '../models/cart.model';
import type { Product } from '@core/models/catalog.model';
import type { Page } from '@core/models/page.model';
import { cartLines, cleanCart } from '../utils/cart';
import { previewProducts } from '../data/preview-products';
import { trackingCredentials } from '../utils/order-access';

@Injectable({ providedIn: 'root' })
export class StoreService {
  private api = inject(ApiService);
  private ui = inject(UiService);
  products = signal<Product[]>([]);
  preview = signal(false);
  loading = signal(false);
  error = signal('');
  items = signal<CartItem[]>(this.readCart());
  lines = computed(() => cartLines(this.items(), this.products()));
  subtotal = computed(() => this.lines().reduce((sum, l) => sum + l.total, 0));
  count = computed(() => this.items().reduce((sum, i) => sum + i.quantity, 0));
  guest = signal<{
    reference: string;
    token: string;
  } | null>(this.readGuest());
  constructor() {
    effect(() => {
      const access = this.guest();
      try {
        if (access) sessionStorage.setItem('zenith.order', JSON.stringify(access));
        else sessionStorage.removeItem('zenith.order');
      } catch {}
    });
  }
  private readGuest() {
    try {
      return trackingCredentials(JSON.parse(sessionStorage.getItem('zenith.order') || 'null'));
    } catch {
      return null;
    }
  }
  private readCart() {
    try {
      return cleanCart(JSON.parse(localStorage.getItem('zenith.cart') || '[]'));
    } catch {
      return [];
    }
  }
  private persist(items: CartItem[]) {
    this.items.set(items);
    if (!this.preview()) {
      try {
        localStorage.setItem('zenith.cart', JSON.stringify(items));
      } catch {}
    }
  }
  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const data = await this.api.call<Page<Product>>('/products?limit=100');
      this.products.set(data.items);
      this.preview.set(false);
    } catch (error) {
      this.error.set((error as Error).message);
    } finally {
      this.loading.set(false);
    }
  }
  showPreview() {
    this.preview.set(true);
    this.products.set(previewProducts);
    this.items.set([]);
    this.error.set('');
  }
  async connect() {
    this.items.set(this.readCart());
    await this.load();
  }
  async product(slug: string) {
    if (this.preview()) {
      const product = previewProducts.find((p) => p.slug === slug);
      if (!product) throw new Error('Product not found');
      return product;
    }
    const product = await this.api.call<Product>(`/products/${encodeURIComponent(slug)}`);
    this.products.update((all) => [...all.filter((p) => p.slug !== slug), product]);
    return product;
  }
  async refreshCart() {
    const results = await Promise.allSettled(
      [...new Set(this.items().map((i) => i.slug))].map((slug) => this.product(slug)),
    );
    results.forEach((r, index) => {
      if (r.status === 'rejected') {
        const slug = [...new Set(this.items().map((i) => i.slug))][index];
        this.products.update((all) => all.filter((p) => p.slug !== slug));
      }
    });
    if (results.some((r) => r.status === 'rejected'))
      this.error.set(
        this.ui.t(
          'تعذر تحديث بعض المنتجات. راجع السلة قبل إتمام الطلب.',
          'Some products could not be refreshed. Check your bag before checkout.',
        ),
      );
  }
  add(product: Product, variantId: string, quantity = 1) {
    const variant = product.variants.find((v) => v.id === variantId);
    const previous = this.items().find((i) => i.variant_id === variantId)?.quantity || 0;
    if (
      !variant?.active ||
      quantity < 1 ||
      previous + quantity > Math.min(100, variant.available_stock) ||
      this.count() + quantity > 100 ||
      (!previous && this.items().length >= 50)
    )
      throw new Error(this.ui.t('الكمية المطلوبة غير متاحة', 'Requested quantity is unavailable'));
    this.persist([
      ...this.items().filter((i) => i.variant_id !== variantId),
      { variant_id: variantId, slug: product.slug, quantity: previous + quantity },
    ]);
    this.ui.notify(this.ui.t('اتضاف لعربة التسوق', 'Added to your bag'));
  }
  quantity(id: string, quantity: number) {
    if (quantity <= 0) {
      this.persist(this.items().filter((i) => i.variant_id !== id));
      return;
    }
    const line = this.lines().find((i) => i.variant_id === id);
    if (
      !line?.variant ||
      quantity > Math.min(100, line.variant.available_stock) ||
      this.count() - line.quantity + quantity > 100
    )
      return;
    this.persist(this.items().map((i) => (i.variant_id === id ? { ...i, quantity } : i)));
  }
  clear() {
    this.persist([]);
  }
}
