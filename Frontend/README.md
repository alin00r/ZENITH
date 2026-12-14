# ZENITH Angular frontend

Local Angular 22 application for the existing NestJS backend. Standalone components, signals, lazy routes, strict templates, and Angular HttpClient. The supplied HTML designs guide the midnight navy, gold, silver and pearl styling. Arabic/RTL is the default; English/LTR is available from the header.

## Project structure

```text
Frontend/
├── public/assets/                       Supplied logo and product images
├── src/
│   ├── main.ts                          Bootstrap only
│   ├── app/
│   │   ├── app.component.ts / .html      Root outlet and notifications
│   │   ├── app.config.ts                HTTP and router providers
│   │   ├── app.routes.ts                Lazy feature entry points
│   │   ├── core/
│   │   │   ├── api/                     HTTP client and API errors
│   │   │   ├── models/                  Catalog, order, page and shipping contracts
│   │   │   └── services/                App-wide language and notification service
│   │   ├── shared/
│   │   │   ├── components/              Brand, icon, status badge and receipt dialog
│   │   │   └── utils/                   Money, validation patterns and product images
│   │   └── features/
│   │       ├── storefront/
│   │       │   ├── storefront.routes.ts
│   │       │   ├── layout/              Store header, navigation and footer
│   │       │   ├── pages/               Home, shop, product details, bag, checkout,
│   │       │   │                        order tracking and not-found
│   │       │   ├── components/          Product card used only by the store
│   │       │   ├── data-access/         StoreService: catalog, cart and guest access
│   │       │   ├── data/                Explicit preview products
│   │       │   ├── models/              Cart and checkout contracts
│   │       │   ├── guards/              Unresolved-checkout navigation protection
│   │       │   └── utils/               Cart, checkout and order-access rules
│   │       └── admin/
│   │           ├── admin.routes.ts
│   │           ├── layout/              Admin shell and navigation
│   │           ├── pages/               Login, dashboard, orders, products, shipping
│   │           └── utils/               Permitted order transitions
│   ├── styles.css                       Ordered stylesheet entry point
│   └── styles/                          Reset, base, shared controls, storefront,
│                                        catalog, forms/orders, admin, responsive
├── tests/unit/                          Existing business-rule tests
├── .editorconfig / .prettierrc.json      Consistent UTF-8 and formatting
└── proxy.conf.json                      Local /api forwarding
```

Each component has its own folder, a `*.component.ts` class and a `*.component.html` template. Services use `*.service.ts`; contracts use `*.model.ts`. No Angular NgModules or empty placeholder layers are needed for these standalone components.

- `core` and `shared` do not import features. A feature owns its pages, state and rules; components shared across features live in `shared/components`.
- Use `@core/...` and `@shared/...` for app-wide imports and relative imports inside a feature. Pure utilities keep relative `.ts` imports so the Node tests can run without Angular or a bundler.
- Keep new feature routes in that feature's route file. Public paths and the single `/admin` tabbed workspace are preserved.
- Keep templates separate from TypeScript. Feature-only widgets belong to that feature, rather than the global shared folder.
- Global CSS is split by responsibility while retaining its cascade layer and rule order. Responsive overrides remain last; the refactor does not change style encapsulation or the design.

```powershell
npm.cmd run format
npm.cmd run format:check
```

## Run

Requires Node `^22.22.3`, `^24.15.0`, or `^26.0.0`.

Start the backend from `Backend` using its existing setup and environment. In a second terminal:

```powershell
cd 'D:\New folder\ZENITH\Frontend'
npm.cmd ci
npm.cmd start
```

- Storefront: `http://localhost:4200/`
- Admin: `http://localhost:4200/admin`
- The dev proxy forwards `/api/**` to `http://127.0.0.1:3000`; change `proxy.conf.json` if your backend uses another port.
- Use the same admin credentials as Postman. The frontend does not create accounts or reset passwords. Existing local credentials are in the private Postman environment prepared earlier; do not copy that file into frontend assets.

```powershell
npm.cmd test
npm.cmd run build
```

Production output is `dist/zenith/browser`. Serve it with SPA fallback to `index.html` and reverse-proxy `/api` to NestJS over a trusted private connection. The development server is for local testing. No deployment was performed.

## Available flows

- Home, audience collections, search, sorting and paginated catalog.
- Product gallery, independent bottle/tester selection, quantity and current availability.
- Persistent cart containing only variant UUIDs, slugs and quantities; current prices and stock come from the API.
- Checkout with server-supplied shipping codes and enabled payment methods. Inputs follow the backend's UUID, Egyptian phone, quantity and address rules.
- Independent 32-byte idempotency key and replay secret per checkout. Uncertain outcomes retain the original payload/keys in memory; a subsequent rate limit does not generate a second order. Closing the page loses these retry credentials, so unresolved checkout warns before leaving.
- Private guest lookup, access-file export/import, transfer recipient details from the order snapshot, receipt upload, receipt status/rejection reasons and authorized binary image display.
- Admin login/logout, overview using actual API counts, recent orders and bounded low-stock warnings.
- Paginated order filters, details, permitted status transitions, cancellation, manual receipt review, and records for full refunds, COD collection and courier remittance. Financial recording requires explicit confirmation that the external action actually happened. It does not execute transfers.
- Product creation/editing/archiving through visibility, variant creation/editing/deactivation, stock adjustments and history, image upload/attachment/removal, scent-note creation/removal.
- Shipping destination creation/editing and enable/disable.

## Images and local examples

The supplied files were copied/optimized into `public/assets`: hero photograph, Golden Bloom and Midnight Blue product images. The two photographic collection images and transparent gold logo were extracted unchanged from the supplied `index (1).html` design. Only the gold logo is used, including the favicon and missing-product-image fallback; the combined gold/silver logo file was removed from frontend assets. Original files in Downloads were preserved. Product images use `object-fit: contain` to preserve the complete bottle/reference image.

The visual refresh follows the supplied navy/gold/silver design: a photographic hero, dark arched collection cards, metallic unisex strip, pearl product grid, dark product-details page, and lighter admin workspace with accented KPI cards. Reem Kufi is used for Arabic display headings; Noto Sans Arabic remains the body face. Mobile layouts use separate sizing and navigation rules. All dashboard figures still come from the existing API; no mock revenue/chart values were added.

The existing backend development seed was run. It preserves existing rows and supplies example Golden Bloom/Midnight Blue products, bottle/tester stock and CAI/GIZ SAMPLE rates. The supplied product images were attached only where those two seeded products had no image. Prices/rates are development examples, not approved business values. One labelled frontend smoke-test order was created and cancelled; its reservation was released and stock restored.

If the API is unavailable, the home/catalog error offers an explicitly labelled design preview. Preview products are not silently substituted for live catalog responses and cannot be purchased. A live empty catalog stays empty.

## Access and scope

Admin sessions stay in application memory. Guest order access is stored in sessionStorage for the current tab and removed with Close order details. Track order lists paginated product images, names, quantities and status using only a checkout mobile number. This public summary omits full references, addresses, payment data and access tokens. Full details still require the full saved order number and mobile number. After checkout, a reminder and copy button help customers save their order number. Automated messaging is removed. Private link fragments are cleared after loading; secrets are never written to localStorage.

Backend features not yet implemented (returns/failed delivery, roles, customer accounts, payment settings and notifications) have no pretend controls in the UI. Dashboard low-stock counts describe the first 100 products explicitly; they are not a global inventory report. No fabricated revenue or chart values are shown. Payment transfers are offered only when the backend enables/configures them. Fonts load from Google Fonts at runtime with system fallbacks; builds do not require downloading fonts.

## Verification

- Angular production build checks TypeScript and all templates.
- After restructuring, the production build, all eight unit tests and `format:check` passed. CSS extraction preserved the original rule order. The restructuring did not change backend code or database records.
- Eight focused Node tests cover exact money conversion, untrusted cart contents, catalog-price totals, UUID/phone/shipping validation, independent random secrets, legal order transitions, access-file validation and safe checkout retries.
- Local HTTP checks verified Angular pages/assets and API proxy readiness, catalog, shipping and payment methods.
- During the initial frontend implementation, a live local COD smoke flow through the frontend proxy verified admin login, current admin, checkout total, identical replay, guest isolation, stock reservation, confirmation, cancellation and stock restoration. The smoke session was logged out; this API flow was not rerun for the structural refactor.
- Automated browser rendering/mobile interaction checks could not run because the browser access host was unavailable. Visual QA and real transfer receipt review still need a browser pass before launch.

Reference documentation: [Angular version compatibility](https://angular.dev/reference/versions), [route configuration](https://angular.dev/guide/routing/define-routes).
