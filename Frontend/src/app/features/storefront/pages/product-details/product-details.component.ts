import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UiService } from '@core/services/ui.service';
import { SeoService } from '@core/services/seo.service';
import { StoreService } from '../../data-access/store.service';
import { IconComponent } from '@shared/components/icon/icon.component';
import { productImage } from '@shared/utils/product-image';
import type { Product } from '@core/models/catalog.model';
import { referenceScentNotes } from '../../data/reference-scent-notes';
import { splitScentNotes } from '../../utils/scent-notes';

@Component({
  imports: [FormsModule, RouterLink, IconComponent],
  templateUrl: './product-details.component.html',
})
export class ProductDetailsComponent {
  ui = inject(UiService);
  store = inject(StoreService);
  private route = inject(ActivatedRoute);
  private seo = inject(SeoService);
  product = signal<Product | null>(null);
  selected = signal('');
  quantity = signal(1);
  photo = signal('');
  loading = signal(false);
  error = signal('');
  Math = Math;
  image = productImage;
  splitNotes = splitScentNotes;
  variant = computed(() => this.product()?.variants.find((v) => v.id === this.selected()));
  noteReference = computed(() => referenceScentNotes.find((p) => p.slug === this.product()?.slug));
  private version = 0;
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      void this.load(params.get('slug') || '');
    });
  }
  async load(slug: string) {
    const version = ++this.version;
    this.loading.set(true);
    this.error.set('');
    this.product.set(null);
    this.photo.set('');
    this.quantity.set(1);
    try {
      const p = await this.store.product(slug);
      if (version === this.version) {
        this.product.set(p);
        this.seo.product(p);
        this.selected.set(
          (p.variants.find((v) => v.format === 'FULL_BOTTLE') || p.variants[0])?.id || '',
        );
      }
    } catch (e) {
      this.error.set((e as Error).message);
      if (version === this.version) this.seo.set({ title: 'Not found', noindex: true });
    } finally {
      if (version === this.version) this.loading.set(false);
    }
  }
  add() {
    try {
      this.store.add(this.product()!, this.selected(), this.quantity());
    } catch (e) {
      this.ui.notify((e as Error).message);
    }
  }
}
