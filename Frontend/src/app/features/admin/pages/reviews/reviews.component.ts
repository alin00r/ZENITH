import { Component, inject, signal } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '@core/api/api.service';
import { UiService } from '@core/services/ui.service';
import type { CustomerReview } from '@core/models/customer-review.model';
import { CustomerReviewsComponent } from '@shared/components/customer-reviews/customer-reviews.component';
import { validateReviewFile, videoPoster } from './review-media';

@Component({
  selector: 'z-admin-reviews',
  imports: [FormsModule, CustomerReviewsComponent],
  templateUrl: './reviews.component.html',
  styleUrl: './reviews.component.css',
})
export class ReviewsComponent implements OnDestroy {
  ui = inject(UiService);
  api = inject(ApiService);
  reviews = signal<CustomerReview[]>([]);
  loading = signal(true);
  busy = signal(false);
  processing = signal(false);
  error = signal('');
  mediaError = signal('');
  editing = signal('');
  file: File | null = null;
  private poster: Blob | null = null;
  private temporary: string[] = [];
  private selectionVersion = 0;
  media = signal<{ url: string; type: 'image' | 'video'; poster: string | null } | null>(null);
  draft = this.blank();
  private blank() {
    return {
      customer_name: '',
      text: '',
      upload_id: null as string | null,
      rating: null as number | null,
      poster_upload_id: null as string | null,
      active: true,
      display_order: 0,
    };
  }
  constructor() {
    void this.load();
  }
  async load() {
    this.loading.set(true);
    try {
      this.reviews.set(await this.api.call<CustomerReview[]>('/admin/reviews', { admin: true }));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.loading.set(false);
    }
  }
  private release() {
    this.temporary.forEach((url) => URL.revokeObjectURL(url));
    this.temporary = [];
  }
  reset() {
    this.selectionVersion++;
    this.release();
    this.processing.set(false);
    this.file = null;
    this.poster = null;
    this.editing.set('');
    this.media.set(null);
    this.mediaError.set('');
    this.error.set('');
    this.draft = this.blank();
    this.draft.display_order = Math.min(
      1000,
      this.reviews().reduce((max, r) => Math.max(max, r.display_order + 1), 0),
    );
    const input = document.querySelector<HTMLInputElement>('#review-file');
    if (input) input.value = '';
  }
  edit(review: CustomerReview) {
    this.reset();
    this.editing.set(review.id);
    this.draft = {
      customer_name: review.customer_name,
      text: review.text,
      rating: review.rating,
      upload_id: review.upload_id,
      poster_upload_id: review.poster_upload_id,
      active: review.active,
      display_order: review.display_order,
    };
    if (review.media_url && review.media_type !== 'text')
      this.media.set({ url: review.media_url, type: review.media_type, poster: review.poster_url });
    document.querySelector('#review-editor')?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    });
  }
  async choose(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const version = ++this.selectionVersion;
    this.file = null;
    this.poster = null;
    this.mediaError.set('');
    this.processing.set(true);
    try {
      const type = validateReviewFile(file);
      const poster = type === 'video' ? await videoPoster(file) : null;
      if (version !== this.selectionVersion) return;
      this.release();
      this.file = file;
      this.poster = poster;
      const url = URL.createObjectURL(file),
        cover = poster ? URL.createObjectURL(poster) : null;
      this.temporary = [url, ...(cover ? [cover] : [])];
      this.media.set({ url, type, poster: cover });
    } catch (e) {
      if (version === this.selectionVersion)
        this.mediaError.set(
          this.ui.t(
            'اختاري صورة لحد 5 ميجا أو فيديو MP4 H264 لحد 30 ميجا ومدته دقيقتين بحد أقصى',
            (e as Error).message,
          ),
        );
    } finally {
      if (version === this.selectionVersion) this.processing.set(false);
    }
  }
  preview(): CustomerReview[] {
    const media = this.media();
    return media || this.draft.text.trim().length >= 10
      ? [
          {
            ...this.draft,
            id: this.editing() || 'preview',
            source: this.reviews().find((r) => r.id === this.editing())?.source || 'ADMIN',
            media_type: media?.type || 'text',
            media_url: media?.url || null,
            poster_url: media?.poster || null,
            created_at: '',
          },
        ]
      : [];
  }
  private async upload(file: File) {
    const body = new FormData();
    body.append('file', file);
    return this.api.call<{ id: string }>('/admin/reviews/media', {
      method: 'POST',
      admin: true,
      body,
    });
  }
  async save() {
    if (
      this.busy() ||
      this.processing() ||
      this.mediaError() ||
      (!this.media() && this.draft.text.trim().length < 10)
    )
      return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.file) {
        const upload = await this.upload(this.file);
        this.draft.upload_id = upload.id;
        this.draft.poster_upload_id = null;
        this.file = null;
      }
      if (this.poster) {
        const upload = await this.upload(
          new File([this.poster], 'review-cover.jpg', { type: 'image/jpeg' }),
        );
        this.draft.poster_upload_id = upload.id;
        this.poster = null;
      }
      await this.api.call('/admin/reviews' + (this.editing() ? '/' + this.editing() : ''), {
        method: this.editing() ? 'PUT' : 'POST',
        admin: true,
        body: {
          ...this.draft,
          customer_name: this.draft.customer_name.trim(),
          text: this.draft.text.trim(),
        },
      });
      await this.load();
      this.reset();
      this.ui.notify(this.ui.t('تم حفظ رأي العميل', 'Customer review saved'));
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
  async toggle(review: CustomerReview) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { customer_name, text, upload_id, poster_upload_id, display_order, rating } = review;
      await this.api.call('/admin/reviews/' + review.id, {
        method: 'PUT',
        admin: true,
        body: {
          customer_name,
          text,
          upload_id,
          poster_upload_id,
          display_order,
          rating,
          active: !review.active,
        },
      });
      await this.load();
      if (this.editing() === review.id) this.draft.active = !review.active;
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
  async remove(review: CustomerReview) {
    if (this.busy() || !confirm(this.ui.t('حذف رأي العميل ده؟', 'Delete this customer review?')))
      return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.call('/admin/reviews/' + review.id, { method: 'DELETE', admin: true });
      if (this.editing() === review.id) this.reset();
      await this.load();
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
  ngOnDestroy() {
    this.selectionVersion++;
    this.release();
  }
}
