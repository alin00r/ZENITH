import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiService } from '@core/services/ui.service';
import { StoreService } from '../../data-access/store.service';
import { IconComponent } from '@shared/components/icon/icon.component';
import { productImage } from '@shared/utils/product-image';

@Component({ imports: [RouterLink, IconComponent], templateUrl: './bag.component.html' })
export class BagComponent {
  ui = inject(UiService);
  store = inject(StoreService);
  loading = signal(true);
  image = productImage;
  constructor() {
    void this.store.refreshCart().finally(() => this.loading.set(false));
  }
  unavailable() {
    return this.store.lines().some((l) => l.unavailable);
  }
  block(event: Event) {
    if (this.loading() || this.unavailable() || this.store.preview()) event.preventDefault();
  }
}
