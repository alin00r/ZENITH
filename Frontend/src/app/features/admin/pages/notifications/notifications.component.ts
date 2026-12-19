import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '@core/api/api.service';
import { UiService } from '@core/services/ui.service';
import type { OrderNotificationSettings } from '@core/models/order-notification-settings.model';

export const MAX_RECIPIENTS = 10;

@Component({
  selector: 'z-admin-notifications',
  imports: [FormsModule],
  templateUrl: './notifications.component.html',
  styleUrl: './notifications.component.css',
})
export class NotificationsComponent {
  ui = inject(UiService);
  api = inject(ApiService);
  readonly max = MAX_RECIPIENTS;
  recipients: { email: string }[] = [];
  enabled = true;
  status = signal<Pick<OrderNotificationSettings, 'sender' | 'configured'>>({
    sender: null,
    configured: false,
  });
  loaded = signal(false);
  loading = signal(true);
  busy = signal(false);
  testing = signal(false);
  error = signal('');

  constructor() {
    void this.load();
  }

  private apply(saved: OrderNotificationSettings) {
    this.recipients = saved.recipients.map((email) => ({ email }));
    if (!this.recipients.length) this.recipients.push({ email: '' });
    this.enabled = saved.enabled;
    this.status.set({ sender: saved.sender, configured: saved.configured });
  }

  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      this.apply(
        await this.api.call<OrderNotificationSettings>('/admin/notifications', { admin: true }),
      );
      this.loaded.set(true);
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.loading.set(false);
    }
  }

  add() {
    if (this.recipients.length < this.max) this.recipients.push({ email: '' });
  }

  remove(index: number) {
    this.recipients.splice(index, 1);
    if (!this.recipients.length) this.recipients.push({ email: '' });
  }

  /** Blank rows are ignored so a half-added row never blocks saving. */
  emails() {
    return this.recipients.map((r) => r.email.trim()).filter(Boolean);
  }

  async save() {
    if (this.busy() || !this.loaded()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.apply(
        await this.api.call<OrderNotificationSettings>('/admin/notifications', {
          admin: true,
          method: 'PUT',
          body: { recipients: this.emails(), enabled: this.enabled },
        }),
      );
      this.ui.notify(this.ui.t('تم حفظ إيميلات الطلبات', 'Order email settings saved'));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  async sendTest() {
    if (this.testing()) return;
    this.testing.set(true);
    this.error.set('');
    try {
      const result = await this.api.call<{ sent_to: string[] }>('/admin/notifications/test', {
        admin: true,
        method: 'POST',
      });
      this.ui.notify(
        this.ui.t(
          `تم إرسال إيميل تجريبي إلى ${result.sent_to.join('، ')}`,
          `Test email sent to ${result.sent_to.join(', ')}`,
        ),
      );
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.testing.set(false);
    }
  }
}
