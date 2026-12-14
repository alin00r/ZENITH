import { Component, inject, input } from '@angular/core';
import { UiService } from '@core/services/ui.service';

@Component({ selector: 'z-status', templateUrl: './status-badge.component.html' })
export class StatusBadgeComponent {
  value = input.required<string>();
  ui = inject(UiService);
  bad() {
    return ['REJECTED', 'CANCELLED', 'EXPIRED', 'REFUND_REQUIRED'].includes(this.value());
  }
  good() {
    return ['CONFIRMED', 'DELIVERED', 'APPROVED', 'SETTLED'].includes(this.value());
  }
}
