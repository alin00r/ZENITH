import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StoreService } from '../../data-access/store.service';
import { UiService } from '@core/services/ui.service';
import { IconComponent } from '@shared/components/icon/icon.component';
import { ProductCardComponent } from '../../components/product-card/product-card.component';
import { scentFamilies } from '../../data/scent-families';
import { ApiService } from '@core/api/api.service';
import type { CustomerReview } from '@core/models/customer-review.model';
import { CustomerReviewsComponent } from '@shared/components/customer-reviews/customer-reviews.component';

@Component({
  imports: [RouterLink, IconComponent, ProductCardComponent, CustomerReviewsComponent],
  templateUrl: './home.component.html',
})
export class HomeComponent {
  ui = inject(UiService);
  store = inject(StoreService);
  readonly scents = scentFamilies;
  private api = inject(ApiService);
  reviews = signal<CustomerReview[]>([]);
  constructor() {
    void this.api
      .call<CustomerReview[]>('/reviews')
      .then((reviews) => this.reviews.set(reviews))
      .catch(() => {});
  }
  featured() {
    const all = this.store.products();
    const selection = ['coco-mademoiselle', 'paradise-garden', 'vanilla-powder', 'bianco-latte']
      .map((slug) => all.find((p) => p.slug === slug))
      .filter((p) => p !== undefined);
    if (selection.length) return selection;
    const featured = all.filter((p) => p.featured);
    return (featured.length ? featured : all).slice(0, 4);
  }
}
