import type { CanDeactivateFn } from '@angular/router';
import type { CheckoutComponent } from '../pages/checkout/checkout.component';

export const checkoutLeaveGuard: CanDeactivateFn<CheckoutComponent> = (component) =>
  component.canLeave();
