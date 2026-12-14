import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '@core/api/api.service';
import { UiService } from '@core/services/ui.service';
import type { StorefrontAnnouncement } from '@core/models/storefront-announcement.model';

type AnnouncementDraft = Pick<
  StorefrontAnnouncement,
  'announcement_ar' | 'announcement_en' | 'enabled'
>;

@Component({
  selector: 'z-admin-promotions',
  imports: [FormsModule],
  templateUrl: './promotions.component.html',
  styleUrl: './promotions.component.css',
})
export class PromotionsComponent {
  ui = inject(UiService);
  api = inject(ApiService);
  draft: AnnouncementDraft = {
    announcement_ar: '',
    announcement_en: '',
    enabled: true,
  };
  loaded = signal(false);
  loading = signal(true);
  busy = signal(false);
  error = signal('');

  constructor() {
    void this.load();
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const saved = await this.api.call<StorefrontAnnouncement>('/admin/announcement', {
        admin: true,
      });
      this.draft = {
        announcement_ar: saved.announcement_ar,
        announcement_en: saved.announcement_en,
        enabled: saved.enabled,
      };
      this.loaded.set(true);
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.loading.set(false);
    }
  }

  async save() {
    if (this.busy() || !this.loaded()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.draft = await this.api.call<AnnouncementDraft>('/admin/announcement', {
        admin: true,
        method: 'PUT',
        body: this.draft,
      });
      this.ui.notify(this.ui.t('تم حفظ شريط العروض', 'Offers banner saved'));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
