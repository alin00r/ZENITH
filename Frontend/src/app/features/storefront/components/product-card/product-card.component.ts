import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '@shared/components/icon/icon.component';
import type { Product } from '@core/models/catalog.model';
import { productImage, secondaryProductImage } from '@shared/utils/product-image';
import { UiService } from '@core/services/ui.service';
import { cardVariant } from '../../utils/card-variant';

@Component({
  selector: 'z-product-card',
  imports: [RouterLink, IconComponent],
  templateUrl: './product-card.component.html',
  styleUrl: './product-card.component.css',
})
export class ProductCardComponent {
  product = input.required<Product>();
  ui = inject(UiService);
  image = productImage;
  hovered = signal(false);
  selectedSecond = signal(false);
  failedPreview = signal<string | null>(null);
  isTrial = computed(() => false);
  previewImage = computed(() => {
    // Keep this visual trial on one product until the design is approved.
    if (!this.isTrial()) return null;
    const image = secondaryProductImage(this.product());
    return image === this.failedPreview() ? null : image;
  });
  showSecond = computed(() => !!this.previewImage() && (this.hovered() || this.selectedSecond()));
  hover() {
    if (!this.previewImage()) return;
    this.hovered.set(matchMedia('(hover: hover) and (pointer: fine)').matches);
  }
  displayedVariant = computed(() => cardVariant(this.product()));
}
