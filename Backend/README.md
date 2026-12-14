# ZENITH PERFUME backend

Bilingual English/Arabic perfume API for an Angular storefront and dashboard. One NestJS application with strict TypeScript, PostgreSQL and TypeORM. Currency is EGP; money is integer piastres (65000 = EGP 650.00). PostgreSQL timestamps use `timestamptz` and API timestamps use UTC. Customers are guests; only admins have accounts. No clothing features, public registration, external payment execution, or courier integration.

## Setup

Use Node.js 22+ and PostgreSQL 16+; commands run from `Backend`. Windows PowerShell may require `npm.cmd` instead of `npm`.

```powershell
cd Backend
npm.cmd ci
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Put the generated value into `.env` as `GUEST_TOKEN_SECRET`. Configure your own database credentials, exact frontend origins, payment recipients and persistent storage path. Provision an empty `zenith` database with a dedicated login. Keep PostgreSQL on localhost or a private network, never a public port. Never use the example password in production. No migration or seed runs automatically at startup.

```powershell
npm.cmd run migration:run
$env:ADMIN_EMAIL='owner@example.com'
$env:ADMIN_PASSWORD=[System.Net.NetworkCredential]::new('', (Read-Host 'Initial admin password (12+ characters)' -AsSecureString)).Password
npm.cmd run admin:create
Remove-Item Env:ADMIN_PASSWORD
npm.cmd run seed:dev # optional development-only examples
npm.cmd run start:dev
```

Admin creation is idempotent by normalized email; existing passwords are unchanged. Credentials are read from environment variables, never command arguments. On Unix use `export` and `unset` instead of PowerShell environment syntax. Do not save real passwords in shell history.

```sh
npm run build
npm run start:prod
curl http://localhost:3000/api/health
curl http://localhost:3000/api/health/ready
```

Set `NODE_ENV=production` for production startup. Swagger UI `/api/docs` and JSON `/api/docs-json` are available only outside production. Build before production start and keep persistent storage outside the build/release tree.

## Environment

`POST /api/orders/by-phone` returns paginated public order summaries (phone, page, limit), rate limited to 15 requests per five minutes per IP. Summaries include products/images/status and masked reference suffixes, never addresses, full references, payment data or tokens. Phone numbers are not authentication: anyone knowing the number can see these limited summaries. `POST /api/orders/track` still requires the full saved reference plus checkout phone to open private details, rate limited to five requests per five minutes. Automatic WhatsApp messaging has been removed. The earlier WhatsApp migration is retained for existing migration history; its table is unused and no messages are queued or sent.

All settings are listed in [.env.example](.env.example). Startup validates them; migration commands validate database settings independently.

| Setting | Meaning |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, `DB_SSL` | PostgreSQL connection. TLS uses certificate verification; configure a trusted CA through Node if required. |
| `FRONTEND_ORIGIN` | Required exact HTTP(S) origin, no path/trailing slash. |
| `FRONTEND_ORIGINS` | Additional storefront/dashboard origins, comma separated. No wildcards. |
| `GUEST_TOKEN_SECRET` | Required random lowercase hex, at least 32 bytes. Back up encrypted. Rotation disables reconstruction of old checkout tokens; already-issued tokens remain valid. |
| `SESSION_HOURS` | Admin session expiry; default 12h. |
| `TRUST_PROXY_HOPS` | Default 0. Set only for a fixed trusted proxy chain and block direct access bypassing it. |
| `ENABLED_PAYMENT_METHODS` | Default `CASH_ON_DELIVERY`. Transfer methods require both recipient and display name. |
| `VODAFONE_RECIPIENT`, `VODAFONE_NAME`, `INSTAPAY_RECIPIENT`, `INSTAPAY_NAME` | Real recipient configuration; no fallback recipients. |
| `TRANSFER_DEADLINE_HOURS`, `COD_DEADLINE_HOURS`, `RESUBMISSION_HOURS` | Transfer payment, COD confirmation and rejected-receipt deadlines; default 24h each. |
| `STORAGE_PATH` | Persistent directory outside `dist`; use an absolute volume path in production. |
| `UPLOAD_MAX_BYTES`, `UPLOAD_MAX_DIMENSION`, `UPLOAD_MAX_PIXELS` | Encoded-byte, maximum-side and decoded-pixel limits; default 5MB/6000/20M. |
| `RECEIPT_LIMIT` | Maximum total submissions/order, default 5; at least 60 seconds between submissions. |
| `ORPHAN_RETENTION_HOURS` | Minimum 24h, default 48h. Referenced receipts/history are retained. |

Secrets, uploaded files and test data are ignored by Git. Operational logs contain request ID, route template, method, status and duration. Internal failures log only error class/database code. Request bodies, headers, URLs, tokens, customer details and SQL parameters are not logged. Restrict access to logs.

## Migrations and seeds

```sh
npm run migration:show
npm run migration:run
npm run typeorm -- migration:create src/database/migrations/DescribeChange
npm run seed:dev
```

The initial additive migration creates tables, foreign keys, indexes and stock/money/uniqueness checks. It intentionally refuses automatic rollback to prevent loss of financial history; write and review an explicit rollback if required. Review migrations and back up before applying to an existing database. No existing database was modified during implementation.

TypeORM manages connections and transactions. Business services use parameterized SQL through the transaction manager for explicit locks and safe response projections. `Admin` has an entity mapping; other tables are migration-managed. Write explicit reviewed migrations for those tables. The inherited `migration:generate` script applies only to mapped entities and is not authoritative for the complete schema. `synchronize` and automatic migration execution remain disabled.

The explicit development seed is transactional/idempotent. It inserts Golden Bloom (J’adore, FOR_HER) and Midnight Blue (Bleu de Chanel, FOR_HIM), with independent 55ml FULL_BOTTLE and paid 5ml TESTER variants. Prices, stock, translations, notes and SAMPLE shipping rates are editable examples, not verified business facts. No image URLs are invented. Existing product slugs/shipping codes and their children remain unchanged. Production seeds are rejected.

## Authorization and business rules

See [API routes and complete request sequences](docs/API.md).

For interactive API testing, import the [Postman collection and local environment](docs/postman/README.md). The guide walks through admin login, disposable catalog setup, an automated COD flow, and manual receipt/refund workflows.

Admins use random opaque bearer sessions. PostgreSQL stores only session hashes and expiry; passwords use salted scrypt (N=65536, r=8, p=1). Keep the bearer in Angular memory and log in after reload. No auth cookies are used, so cookie CSRF is inapplicable; adding cookies requires CSRF protection. Logout revokes the session and inactive admins cannot authenticate. All routes require admin authorization unless explicitly public.

Guest reads and receipts require `X-Guest-Token`. An order reference never authorizes access. Checkout requires two independently generated 32-byte lowercase hex values: `Idempotency-Key` and `X-Checkout-Secret`. Retain both across retries, plus the returned guest token. The database stores key/replay hashes, normalized payload hash and a random nonce. The guest token is a pseudorandom HMAC-SHA256 value derived from nonce and client replay secret using `GUEST_TOKEN_SECRET`; no plaintext or encrypted token is persisted. A transaction advisory lock plus a unique key prevents duplicate concurrent checkouts. Same key/payload/replay secret returns the same order/token; different payload or replay secret conflicts. Losing all guest/replay credentials requires contacting the store; no phone-only recovery exists. Never place tokens or checkout secrets in URLs, logs or analytics.

Order creation reserves stock; confirmation preserves reservations; shipping consumes physical/reserved stock; cancellation/expiry releases reservations. Order mutations lock the order first and variant UUIDs in sorted order. Checkout locks the idempotency key, product UUIDs for sharing, variant UUIDs for update, then the shipping row. Stock adjustments cannot invalidate reservations. A non-overlapping minute scheduler rechecks deadlines/status under order locks, so multiple instances may run safely.

Awaiting review suspends expiry. Rejection starts a new resubmission deadline; confirmed orders never expire. Approval confirms a pending transfer order atomically. Cancellation before shipment releases stock and marks approved transfers `REFUND_REQUIRED`; full refunds are recorded only after an operator completes them externally. COD collection and courier remittance are distinct full-total records after delivery. Shipping does not mark payment collected. No partial payments/refunds, returns or automatic post-delivery restocking.

## Verification

```sh
npm test
npm run test:integration
```

The isolated tests check configuration, startup rejection, validation, CORS and health. Integration tests create a **new real PostgreSQL 18 cluster** under `.test-data/<random UUID>`, localhost only on a free port, disposable credentials, a dedicated test database, and apply migrations. They never use existing database credentials or production fixtures. The development-only `embedded-postgres` runner downloads packaged binaries during npm installation. On Linux run tests as an unprivileged user; no OS accounts are created. If install scripts are blocked, the runner’s auto-rehydration handles the platform symlinks. Windows may require permission to launch the database outside a restricted sandbox. Test data is retained and ignored; the test database process is stopped.

Integration coverage includes sessions, catalog filters/sorts, separate tester inventory, snapshots, calculated totals, inactive variants, concurrent idempotency and final-unit contention, exact-once stock changes, transitions, receipt isolation/rejection/resubmission, approval/cancellation/expiry races, duplicate references, full refunds, COD money tracking, invalid/oversized images, cleanup and throttling. No lint configuration existed; strict TypeScript build is the static check.

## Operations, storage and backups

Use HTTPS behind a trusted reverse proxy. Limit request body size and duration there; sanitize forwarded headers and prevent bypass when trusting proxy IPs. Use least-privilege application credentials and separately controlled migration credentials where possible. Never publish the PostgreSQL port.

`STORAGE_PATH` must be a persistent directory outside releases/builds. Multiple app instances require the **same shared persistent filesystem**; separate instance-local volumes are unsupported. Files have generated keys and restrictive creation permissions; on Windows explicitly restrict NTFS ACLs to the service account and backup operators. Only bounded single-frame JPEG/PNG/WebP inputs pass signature checks and full decoding; storage uses re-encoded WebP without original metadata. Never expose this directory through nginx/static hosting/CDN. Public images use a dedicated controller; receipts use authorized endpoints with `private, no-store` headers.

Cleanup removes old unreferenced upload metadata under locks, then files. Failed filesystem deletes are retried as file orphans. Crash-before-commit files are removed after retention if no metadata exists. Referenced financial receipts are never purged automatically; implement any required business retention policy explicitly.

Back up PostgreSQL (`pg_dump` with a restricted service account), the entire storage volume, and encrypted configuration/key backups to encrypted **off-server** storage. Coordinate database and filesystem snapshots so referenced images are present on restore; restore both together. Restrict receipt backup access. Monitor disk space, backup success, readiness and cleanup errors. **Test restore procedures before launch**, including guest access and private receipt retrieval. Production proxy behavior, storage durability, backup provider and restore operations are not verified by local tests.

No external deployment or hosting purchase is performed. Four moderate upstream audit findings remain in the Nest CLI/TypeORM glob dependency chains; forced major upgrades were not applied. Review dependencies before launch.
