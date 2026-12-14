import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '@core/api/api.service';
import { UiService } from '@core/services/ui.service';
import { toPiastres } from '@shared/utils/money';
import type { Shipping } from '@core/models/shipping.model';
import { shippingOptions } from '@shared/utils/shipping-options';

@Component({
  selector: 'z-admin-shipping',
  imports: [FormsModule],
  templateUrl: './shipping.component.html',
  styleUrl: './shipping.component.css',
})
export class ShippingComponent {
  ui = inject(UiService);
  api = inject(ApiService);
  rates = signal<Shipping[]>([]);
  search = signal('');
  loading = signal(true);
  adding = signal(false);
  filteredRates = computed(() => {
    const search = this.search().trim().toLocaleLowerCase();
    return shippingOptions(this.rates(), this.ui.lang()).filter(
      (rate) =>
        !search ||
        [rate.name_ar, rate.name_en, rate.code].some((value) =>
          value.toLocaleLowerCase().includes(search),
        ),
    );
  });
  error = signal('');
  busy = signal(false);
  editing = signal(false);
  draft = { code: '', name_ar: '', name_en: '', fee: '80.00', enabled: true };
  constructor() {
    void this.load();
  }
  async load() {
    this.loading.set(true);
    try {
      this.rates.set(await this.api.call<Shipping[]>('/admin/shipping', { admin: true }));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.loading.set(false);
    }
  }
  reset() {
    this.editing.set(false);
    this.adding.set(true);
    this.error.set('');
    this.draft = { code: '', name_ar: '', name_en: '', fee: '80.00', enabled: true };
    this.focusEditor('code');
  }
  edit(rate: Shipping) {
    this.editing.set(true);
    this.adding.set(false);
    this.error.set('');
    this.draft = { ...rate, fee: (rate.fee / 100).toFixed(2) };
    this.focusEditor('fee');
  }
  private focusEditor(field: string) {
    requestAnimationFrame(() => {
      document.querySelector('#shipping-editor')?.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        block: 'start',
      });
      document
        .querySelector<HTMLInputElement>(`#shipping-editor input[name="${field}"]`)
        ?.focus({ preventScroll: true });
    });
  }
  cancel() {
    this.editing.set(false);
    this.adding.set(false);
  }
  async save() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const saved = await this.api.call<Shipping>('/admin/shipping', {
        admin: true,
        method: 'PUT',
        body: { ...this.draft, fee: toPiastres(this.draft.fee) },
      });
      this.rates.update((rates) => [...rates.filter((rate) => rate.code !== saved.code), saved]);
      this.draft = { ...saved, fee: (saved.fee / 100).toFixed(2) };
      this.editing.set(true);
      this.adding.set(false);
      this.ui.notify(this.ui.t('تم حفظ رسوم الشحن', 'Shipping rate saved'));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
