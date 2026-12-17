import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'admin',
    data: { seo: { title: 'Admin', noindex: true } },
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.adminRoutes),
  },
  {
    path: '',
    loadChildren: () =>
      import('./features/storefront/storefront.routes').then((m) => m.storefrontRoutes),
  },
];
