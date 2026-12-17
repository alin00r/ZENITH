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
        data: { seo: { path: '/' } },
        loadComponent: () => import('./pages/home/home.component').then((m) => m.HomeComponent),
      },
      {
        path: 'shop',
        data: {
          seo: {
            title: 'تسوّق العطور والمسك – Shop Perfumes',
            description:
              'تسوّق كل عطور ومسك زينيث للعطور Zenith Perfume: روائح فاخرة بثبات عالي مستوحاة من أشهر العطور العالمية، بأسعار مناسبة وتوصيل لكل مصر.',
          },
        },
        loadComponent: () => import('./pages/shop/shop.component').then((m) => m.ShopComponent),
      },
      {
        path: 'product/:slug',
        data: { seo: 'manual' },
        loadComponent: () =>
          import('./pages/product-details/product-details.component').then(
            (m) => m.ProductDetailsComponent,
          ),
      },
      {
        path: 'bag',
        data: { seo: { title: 'عربة التسوق – Bag', noindex: true } },
        loadComponent: () => import('./pages/bag/bag.component').then((m) => m.BagComponent),
      },
      {
        path: 'checkout',
        data: { seo: { title: 'إتمام الطلب – Checkout', noindex: true } },
        loadComponent: () =>
          import('./pages/checkout/checkout.component').then((m) => m.CheckoutComponent),
        canDeactivate: [checkoutLeaveGuard],
      },
      {
        path: 'track',
        data: { seo: { title: 'متابعة الطلب – Track order', noindex: true } },
        loadComponent: () =>
          import('./pages/order-tracking/order-tracking.component').then(
            (m) => m.OrderTrackingComponent,
          ),
      },
      {
        path: '**',
        data: { seo: { title: 'الصفحة مش موجودة – Not found', noindex: true } },
        loadComponent: () =>
          import('./pages/not-found/not-found.component').then((m) => m.NotFoundComponent),
      },
    ],
  },
];
