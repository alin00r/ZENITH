import type { Routes } from '@angular/router';
import { checkoutLeaveGuard } from './guards/checkout-leave.guard';

export const storefrontRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./layout/storefront-layout/storefront-layout.component').then(
        (m) => m.StorefrontLayoutComponent,
      ),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./pages/home/home.component').then((m) => m.HomeComponent),
      },
      {
        path: 'shop',
        loadComponent: () => import('./pages/shop/shop.component').then((m) => m.ShopComponent),
      },
      {
        path: 'product/:slug',
        loadComponent: () =>
          import('./pages/product-details/product-details.component').then(
            (m) => m.ProductDetailsComponent,
          ),
      },
      {
        path: 'bag',
        loadComponent: () => import('./pages/bag/bag.component').then((m) => m.BagComponent),
      },
      {
        path: 'checkout',
        loadComponent: () =>
          import('./pages/checkout/checkout.component').then((m) => m.CheckoutComponent),
        canDeactivate: [checkoutLeaveGuard],
      },
      {
        path: 'track',
        loadComponent: () =>
          import('./pages/order-tracking/order-tracking.component').then(
            (m) => m.OrderTrackingComponent,
          ),
      },
      {
        path: '**',
        loadComponent: () =>
          import('./pages/not-found/not-found.component').then((m) => m.NotFoundComponent),
      },
    ],
  },
];
