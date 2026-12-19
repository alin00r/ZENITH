# ZENITH PERFUME · زينيث للعطور

Online perfume and musk store for Egypt. Arabic-first (RTL) with an English toggle, guest checkout, cash on delivery or transfer payments, order tracking, and an admin workspace for products, stock, orders and shipping.

**Live:** [www.zenithperfume.com](https://www.zenithperfume.com) · Admin: [/admin](https://www.zenithperfume.com/admin)

| Part | Stack | Folder | Vercel project |
| --- | --- | --- | --- |
| Storefront + admin | Angular 22 (standalone, signals) | [`Frontend/`](Frontend/README.md) | `zenith-web` |
| API | NestJS 11, TypeORM, PostgreSQL | [`Backend/`](Backend/README.md) | `zenith-api` |

Each folder has its own detailed README. This page is the overview.

## How it fits together

```text
Browser ──► www.zenithperfume.com (zenith-web, static Angular build)
              │  /api/*  rewrite (Frontend/vercel.json)
              ▼
            zenith-api-one.vercel.app (zenith-api, NestJS serverless function, fra1)
              │
              ├── PostgreSQL       products, stock, orders, payments
              └── ImageKit / disk  product images and payment receipts
```

- Money is stored as integer **piastres** (`9000` = EGP 90.00).
- Customers are guests; only admins have accounts.
- A daily Vercel cron (`/api/internal/cron`, 03:00 UTC) runs the cleanup job. It only works when `CRON_SECRET` (32+ chars) is set on `zenith-api`; otherwise the route returns 404.

## Run locally

Requirements: **Node 22.22+ or 24+** (Node 20 will not build the frontend) and **PostgreSQL 16+**.

```sh
# 1. API — http://localhost:3000
cd Backend
npm ci
cp .env.example .env          # fill in DB_* and GUEST_TOKEN_SECRET (see Backend/README.md)
npm run migration:run
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='…' npm run admin:create
npm run seed:dev              # optional sample products
npm run start:dev

# 2. Storefront — http://localhost:4200  (proxies /api to :3000)
cd ../Frontend
npm ci
npm start
```

On Windows PowerShell use `npm.cmd` and `Copy-Item`; see the folder READMEs.

## Common commands

| Where | Command | What it does |
| --- | --- | --- |
| Frontend | `npm start` | Dev server on :4200 |
| Frontend | `npm run build` | Regenerates `public/sitemap.xml`, then production build to `dist/zenith/browser` |
| Frontend | `npm test` | Unit tests for cart, checkout and catalog rules |
| Frontend | `npm run format:check` | Prettier check |
| Backend | `npm run start:dev` | API with watch mode |
| Backend | `npm test` / `npm run test:integration` | Unit tests / tests against a throwaway PostgreSQL |
| Backend | `npm run migration:run` | Apply database migrations (never automatic) |
| Backend | `npm run catalog:import` | Import the perfume collection |

## Deployment

Both apps deploy on **Vercel** from this GitHub repo:

- **Push to `main` → production.** Any other branch gets a preview URL.
- Each Vercel project's **Root Directory** must point at its folder (`Frontend` for `zenith-web`, `Backend` for `zenith-api`). With the repo root, builds fail with `ng: command not found`.
- Build settings live in each folder's `vercel.json`. Backend secrets are set as Vercel environment variables, never committed.
- `/api` routing is host-based in `Frontend/vercel.json`: Eman's Vercel storefront (`zenith-ten-teal.vercel.app` and its previews) calls `zenith-api-theta`; every other host, including zenithperfume.com, calls `zenith-api-one`.
- New orders are emailed via Gmail SMTP when `SMTP_USER` and `SMTP_PASS` (a Gmail app password) are set on `zenith-api`; recipients are edited in the dashboard's "Order emails" tab.
- Manual deploy from a folder: `vercel deploy --prod`.

## SEO

The storefront is set up to be found for "Zenith Perfume" and "زينيث للعطور":

- `src/app/core/services/seo.service.ts` sets title, description, canonical, Open Graph and Twitter tags per route. Product pages add `Product` structured data (price in EGP, stock, image).
- `src/index.html` holds the default tags and `Organization` / `WebSite` structured data.
- Bag, checkout, tracking, admin and not-found pages are `noindex`.
- `public/robots.txt` is static. `public/sitemap.xml` is rebuilt from the live product list on every build (`scripts/sitemap.mjs`); if the API is unreachable the committed copy is kept.
- New route? Add `data: { seo: { title, description } }` to it in `storefront.routes.ts`.

Search Console property: `zenithperfume.com`. Submit `https://www.zenithperfume.com/sitemap.xml`.

## Repository layout

```text
ZENITH/
├── Backend/            NestJS API, migrations, scripts, docs/API.md, Postman collection
│   └── api/index.js    Vercel serverless entry
└── Frontend/           Angular storefront + admin
    ├── public/         Images, robots.txt, sitemap.xml
    ├── scripts/        Build-time helpers (sitemap)
    └── src/app/        core · shared · features/storefront · features/admin
```

## Further reading

- [Backend setup, environment and business rules](Backend/README.md)
- [API routes](Backend/docs/API.md) · [Postman collection](Backend/docs/postman/README.md)
- [Image storage (ImageKit)](Backend/docs/IMAGEKIT.md) · [Customer reviews](Backend/docs/CUSTOMER-REVIEWS.md)
- [Frontend structure and flows](Frontend/README.md)
