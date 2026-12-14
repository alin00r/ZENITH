import {
  Component,
  computed,
  ElementRef,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { AfterViewInit, OnDestroy } from '@angular/core';
import { UiService } from '@core/services/ui.service';
import type { CustomerReview } from '@core/models/customer-review.model';
import { IconComponent } from '../icon/icon.component';
import { FormsModule } from '@angular/forms';
import { ApiService } from '@core/api/api.service';

@Component({
  selector: 'z-customer-reviews',
  imports: [IconComponent, FormsModule],
  templateUrl: './customer-reviews.component.html',
  styleUrl: './customer-reviews.component.css',
})
export class CustomerReviewsComponent implements AfterViewInit, OnDestroy {
  ui = inject(UiService);
  reviews = input.required<CustomerReview[]>();
  allowSubmit = input(false);
  api = inject(ApiService);
  sending = signal(false);
  sent = signal(false);
  submitError = signal('');
  publishedReview = signal<CustomerReview | null>(null);
  draft = { customer_name: '', text: '', rating: 0 };
  stars = [1, 2, 3, 4, 5];
  visibleReviews = computed(() => {
    const published = this.publishedReview();
    return published
      ? [published, ...this.reviews().filter((review) => review.id !== published.id)]
      : this.reviews();
  });
  summary = computed(() => {
    const rated = this.visibleReviews().filter(
      (r) => r.rating !== null && r.rating >= 1 && r.rating <= 5,
    );
    return rated.length
      ? {
          count: rated.length,
          average: (rated.reduce((sum, r) => sum + r.rating!, 0) / rated.length).toFixed(1),
        }
      : null;
  });
  selected = signal<CustomerReview | null>(null);
  canPrevious = signal(false);
  canNext = signal(false);
  currentIndex = signal(0);
  visible = signal(false);
  track = viewChild.required<ElementRef<HTMLElement>>('track');
  dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private resize?: ResizeObserver;
  private entrance?: IntersectionObserver;
  private opener?: HTMLElement;
  constructor() {
    afterNextRender(() => this.sync());
  }
  ngAfterViewInit() {
    this.resize = new ResizeObserver(() => this.sync());
    this.resize.observe(this.track().nativeElement);
    this.entrance = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.visible.set(true);
          this.entrance?.disconnect();
        }
      },
      { threshold: 0.08 },
    );
    this.entrance.observe(this.track().nativeElement);
  }
  sync() {
    const track = this.track().nativeElement;
    const scroll = Math.abs(track.scrollLeft);
    const card = track.querySelector<HTMLElement>('.customer-review-card');
    const step = card
      ? card.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap)
      : 0;
    this.canPrevious.set(scroll > 4);
    this.canNext.set(track.scrollWidth - track.clientWidth - scroll > 4);
    this.currentIndex.set(
      step ? Math.min(this.visibleReviews().length - 1, Math.round(scroll / step)) : 0,
    );
  }
  move(direction: number) {
    const track = this.track().nativeElement;
    const card = track.querySelector<HTMLElement>('.customer-review-card');
    if (!card) return;
    const step = card.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap);
    track.scrollBy({
      left: direction * step * (this.ui.lang() === 'ar' ? -1 : 1),
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  open(review: CustomerReview) {
    if (review.media_type === 'text') return;
    this.opener = document.activeElement as HTMLElement;
    this.selected.set(review);
    requestAnimationFrame(() => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog) return;
      dialog.showModal();
      void dialog
        .querySelector('video')
        ?.play()
        .catch(() => {});
    });
  }
  close() {
    this.dialog()?.nativeElement.querySelector('video')?.pause();
    this.selected.set(null);
    this.opener?.focus();
  }
  async submit() {
    if (
      this.sending() ||
      this.sent() ||
      this.draft.customer_name.trim().length < 2 ||
      this.draft.text.trim().length < 10 ||
      !this.stars.includes(this.draft.rating)
    )
      return;
    this.sending.set(true);
    this.submitError.set('');
    try {
      const review = await this.api.call<CustomerReview>('/reviews', {
        method: 'POST',
        body: {
          customer_name: this.draft.customer_name.trim(),
          text: this.draft.text.trim(),
          rating: this.draft.rating,
        },
      });
      this.publishedReview.set(review);
      this.sent.set(true);
    } catch (e) {
      this.submitError.set(
        this.ui.t('تعذّر إرسال رأيك دلوقتي حاول تاني بعد شوية', (e as Error).message),
      );
    } finally {
      this.sending.set(false);
    }
  }
  ngOnDestroy() {
    this.resize?.disconnect();
    this.entrance?.disconnect();
    this.dialog()?.nativeElement.querySelector('video')?.pause();
  }
}
