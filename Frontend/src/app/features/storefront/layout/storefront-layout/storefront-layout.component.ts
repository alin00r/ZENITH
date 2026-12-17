import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { UiService } from '@core/services/ui.service';
import { ApiService } from '@core/api/api.service';
import type { StorefrontAnnouncement } from '@core/models/storefront-announcement.model';
import { StoreService } from '../../data-access/store.service';
import { BrandComponent } from '@shared/components/brand/brand.component';
import { IconComponent } from '@shared/components/icon/icon.component';

@Component({
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    BrandComponent,
    IconComponent,
  ],
  templateUrl: './storefront-layout.component.html',
})
export class StorefrontLayoutComponent {
  ui = inject(UiService);
  api = inject(ApiService);
  store = inject(StoreService);
  router = inject(Router);
  menu = signal(false);
  announcement = signal<StorefrontAnnouncement | null>(null);
  announcementLoading = signal(true);
  announcementError = signal('');
  year = new Date().getFullYear();
  toggle = (value: boolean) => !value;

  async openScentSection(event: MouseEvent) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    this.menu.set(false);
    await this.router.navigate(['/'], { fragment: 'scent-section' });
    requestAnimationFrame(() => {
      document.getElementById('scent-section')?.scrollIntoView({
        behavior: 'instant',
        block: 'start',
      });
    });
  }

  openContactSection(event: MouseEvent) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    this.menu.set(false);
    requestAnimationFrame(() => {
      document.getElementById('contact')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }

  constructor() {
    if (!this.store.products().length) void this.store.load();
    void this.loadAnnouncement();
  }

  async loadAnnouncement() {
    this.announcementLoading.set(true);
    this.announcementError.set('');
    try {
      this.announcement.set(await this.api.call<StorefrontAnnouncement>('/announcement'));
    } catch (e) {
      this.announcementError.set((e as Error).message);
    } finally {
      this.announcementLoading.set(false);
    }
  }
}
