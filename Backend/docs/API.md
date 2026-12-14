# Angular API integration

Base `/api`. JSON uses `snake_case`, returns both language fields, integer EGP piastres and UTC timestamps. Errors: `{statusCode,message,requestId}`. Typical statuses: 201 create, 200 read/update, 204 logout/remove, 400 input, 401 admin auth, 404 unavailable guest resource, 409 state/uniqueness/idempotency conflict, 413 oversized multipart, 429 throttled. Unknown body/query properties are rejected.

**Admin authorization:** login returns `accessToken` and `expiresAt`. Send `Authorization: Bearer <accessToken>`. Store in memory, never a URL. Logout revokes the current session. Every admin has the same role in this release. No public registration.

**Guest authorization:** checkout returns `guest_access_token`; send `X-Guest-Token` for that order. Reference alone or another order’s token is insufficient. Retain the original `Idempotency-Key` and `X-Checkout-Secret` for retries. Keep secrets out of public browser storage, analytics and logs. See README for replay derivation/recovery limits.

## Route table

All paths below are relative to `/api`. Lists take `page`/`limit` (default 1/20, max 100) and return `{items,total,page,limit}`, except small shipping/method lists. Resource IDs are UUIDs.

| Method | Path | Authorization / behavior |
| --- | --- | --- |
| POST | `/auth/login` | Public `{email,password}`, 5/IP/5min |
| GET | `/auth/me` | Admin safe current account |
| POST | `/auth/logout` | Admin session revocation |
| GET | `/admin/admins` | Admin safe bounded account list |
| GET | `/products` | Public; `search,audience,product_type,volume_ml,min_price,max_price,sort,featured,page,limit` |
| GET | `/products/featured` | Public featured listing |
| GET | `/products/:slug` | Public active product/details |
| GET, POST | `/admin/products` | Admin list/create |
| GET, PATCH, DELETE | `/admin/products/:id` | Admin details/edit/archive |
| POST | `/admin/products/:id/variants` | Admin bottle/tester creation, zero initial stock; SKU generated when omitted |
| PATCH, DELETE | `/admin/variants/:id` | Admin edit/deactivate; omitted SKU keeps the existing code |
| POST | `/admin/variants/:id/stock` | Admin `{delta,reason}` with history |
| GET | `/admin/variants/:id/stock-history` | Admin last 100 events |
| POST | `/admin/products/:id/images` | Admin `{upload_id,display_order}` |
| PATCH, DELETE | `/admin/products/:id/images/:child` | Admin replace/reorder using full image DTO / remove |
| POST | `/admin/products/:id/notes` | Admin `{name_en,name_ar,upload_id?,display_order}` |
| PATCH, DELETE | `/admin/products/:id/notes/:child` | Admin replace/reorder using full note DTO / remove |
| GET | `/announcement` | Public bilingual storefront banner and visibility |
| GET, PUT | `/admin/announcement` | Admin read/save `{announcement_ar,announcement_en,enabled}` |
| GET | `/shipping` | Public enabled destinations/rates |
| GET, PUT | `/admin/shipping` | Admin list/upsert `{code,name_en,name_ar,fee,enabled}` |
| GET | `/payments/methods` | Public configured/enabled methods |
| POST | `/orders` | Public checkout; idempotency/replay headers, 10/IP/5min |
| GET | `/orders/:reference` | Guest token, 60/IP/min |
| GET | `/admin/orders` | Admin filters `reference,status,payment_method,payment_status,from,to,page,limit` |
| GET | `/admin/orders/:id` | Admin snapshots, receipts, transitions/payment history |
| PATCH | `/admin/orders/:id/status` | Admin `{status,reason?,courier_name?,tracking_reference?}` |
| POST | `/admin/orders/:id/payments/:submission/review` | Admin `{decision,reason?,transaction_reference?}` |
| POST | `/admin/orders/:id/refund` | Record externally completed full transfer refund |
| POST | `/admin/orders/:id/collection` | Record full COD customer collection after delivery |
| POST | `/admin/orders/:id/remittance` | Record full COD courier remittance after collection |
| POST | `/admin/uploads` | Admin public image, 20/IP/min |
| GET | `/uploads/public/:id` | Public image only, never receipts |
| POST | `/orders/:reference/receipts` | Guest eligible receipt, 5/IP/min plus per-order limits |
| GET | `/orders/:reference/receipts/:id` | Guest private image |
| POST | `/admin/orders/:id/receipts` | Admin receipt on customer’s behalf, 10/IP/min |
| GET | `/admin/orders/:orderId/receipts/:id` | Admin private image |
| GET | `/health` | Public liveness |
| GET | `/health/ready` | Public DB readiness or 503 |

Uploads accept exactly one multipart `file` and no text fields. Only bounded single-frame JPEG/PNG/WebP images pass; stored files are WebP. Catalog images expose `upload_id`; build `/api/uploads/public/<upload_id>`. Receipt display requires an authorized binary fetch, not a public image URL. Never cache receipts.

Enums: audience `FOR_HER|FOR_HIM|UNISEX`, type `PERFUME|MUSK`, format `FULL_BOTTLE|TESTER`, sort `newest|price_asc|price_desc`. Same active variant must match volume/price filters. Sorting/from-price use the lowest price of **all active variants**, including testers. Sold-out variants remain visible with `available_stock:0`; reservation counts are admin-only.

Product example:

```json
{"slug":"midnight-blue","name_en":"Midnight Blue","name_ar":"ميدنايت بلو","description_en":"Editable perfume example","description_ar":"وصف عطر قابل للتعديل","inspired_by_en":"Bleu de Chanel","inspired_by_ar":"بلو دو شانيل","audience":"FOR_HIM","product_type":"PERFUME","featured":true}
```

Variant: `{"sku":"MIDNIGHT-TESTER-5","volume_ml":5,"format":"TESTER","price":9000,"active":true}`. Add stock via `{"delta":20,"reason":"Initial warehouse intake"}`. Archive/deactivate instead of deleting; restore with `active:true`. Historical snapshots remain unchanged.

## Complete request sequences

These examples use Unix shell, `curl`, `jq`, and Node. PowerShell users can translate variable syntax or use WSL. All prices/rates seeded by the project are examples. Supply admin credentials securely. Do not run manual approval/refund records unless the actual funds were verified/returned outside Zenith.

```sh
BASE=http://localhost:3000/api
ADMIN=$(curl -fsS "$BASE/auth/login" -H 'Content-Type: application/json' -d "$(jq -n --arg email "$ADMIN_EMAIL" --arg password "$ADMIN_PASSWORD" '{email:$email,password:$password}')" | jq -r .accessToken)
VARIANT=$(curl -fsS "$BASE/products" | jq -r '.items[0].variants[0].id')
# Generate a fresh pair for each NEW order; retain this pair for retries.
KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
REPLAY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
```

### A. COD checkout, confirmation, shipping, collection, remittance

```sh
BODY=$(jq -n --arg variant "$VARIANT" '{items:[{variant_id:$variant,quantity:1}],customer_name:"Example Guest",phone:"01000000000",governorate_code:"CAI",city:"Nasr City",address:"10 Example Street, Cairo",payment_method:"CASH_ON_DELIVERY"}')
ORDER=$(curl -fsS "$BASE/orders" -H 'Content-Type: application/json' -H "Idempotency-Key: $KEY" -H "X-Checkout-Secret: $REPLAY" -d "$BODY")
ID=$(echo "$ORDER" | jq -r .id)
REF=$(echo "$ORDER" | jq -r .reference)
GUEST=$(echo "$ORDER" | jq -r .guest_access_token)
TOTAL=$(echo "$ORDER" | jq -r .total)
curl -fsS "$BASE/orders/$REF" -H "X-Guest-Token: $GUEST"
curl -fsS -X PATCH "$BASE/admin/orders/$ID/status" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"status":"CONFIRMED"}'
curl -fsS -X PATCH "$BASE/admin/orders/$ID/status" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"status":"PREPARING"}'
curl -fsS -X PATCH "$BASE/admin/orders/$ID/status" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"status":"SHIPPED","courier_name":"Manual courier","tracking_reference":"MANUAL-123"}'
curl -fsS -X PATCH "$BASE/admin/orders/$ID/status" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"status":"DELIVERED"}'
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
RECORD=$(jq -n --argjson amount "$TOTAL" --arg at "$NOW" '{amount:$amount,reference:"COLLECTION-123",occurred_at:$at,note:"Courier confirmed full customer collection"}')
curl -fsS "$BASE/admin/orders/$ID/collection" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d "$RECORD"
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
RECORD=$(jq -n --argjson amount "$TOTAL" --arg at "$NOW" '{amount:$amount,reference:"REMITTANCE-123",occurred_at:$at,note:"Store received full courier remittance"}')
curl -fsS "$BASE/admin/orders/$ID/remittance" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d "$RECORD"
```

### B. Transfer checkout, receipt, approval, fulfillment

Configure/enable the transfer method. Generate a **new KEY and REPLAY** using the common commands. Then:

```sh
BODY=$(jq -n --arg variant "$VARIANT" '{items:[{variant_id:$variant,quantity:1}],customer_name:"Transfer Guest",phone:"01000000000",governorate_code:"CAI",city:"Nasr City",address:"10 Example Street, Cairo",payment_method:"VODAFONE_CASH"}')
ORDER=$(curl -fsS "$BASE/orders" -H 'Content-Type: application/json' -H "Idempotency-Key: $KEY" -H "X-Checkout-Secret: $REPLAY" -d "$BODY")
ID=$(echo "$ORDER" | jq -r .id); REF=$(echo "$ORDER" | jq -r .reference)
GUEST=$(echo "$ORDER" | jq -r .guest_access_token); TOTAL=$(echo "$ORDER" | jq -r .total)
# ORDER.recipient contains the snapshotted recipient/name; TOTAL is exact payable piastres.
SUBMISSION=$(curl -fsS "$BASE/orders/$REF/receipts" -H "X-Guest-Token: $GUEST" -F 'file=@/path/to/actual-receipt.png')
SID=$(echo "$SUBMISSION" | jq -r .id); IMAGE=$(echo "$SUBMISSION" | jq -r .upload_id)
curl -fsS "$BASE/admin/orders/$ID/receipts/$IMAGE" -H "Authorization: Bearer $ADMIN" -o private-review.webp
# Human verifies actual funds outside the application before this request.
curl -fsS "$BASE/admin/orders/$ID/payments/$SID/review" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"decision":"APPROVED","reason":"Funds verified externally","transaction_reference":"actual-provider-reference"}'
```

Approval atomically sets order CONFIRMED and payment APPROVED. Continue A’s PREPARING, SHIPPED and DELIVERED requests; do not use COD collection/remittance. Use `INSTAPAY` for the other supported transfer method. References are normalized by Unicode NFKC, removing whitespace and lowercasing; approval references are unique per method even after refunds. Omit reference when the provider supplies none. Never approve based on image content alone.

### C. Rejection, resubmission, cancellation/full refund

Create a **new transfer order** with new checkout headers as in B, extract ID/REF/GUEST/TOTAL, upload its first receipt and extract SID. Then:

```sh
curl -fsS "$BASE/admin/orders/$ID/payments/$SID/review" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"decision":"REJECTED","reason":"Funds not found; provide corrected proof"}'
# A fresh deadline is returned by guest lookup. Wait >=60 seconds since the last upload.
SUBMISSION=$(curl -fsS "$BASE/orders/$REF/receipts" -H "X-Guest-Token: $GUEST" -F 'file=@/path/to/corrected-receipt.png')
SID=$(echo "$SUBMISSION" | jq -r .id)
# Only after actual external verification:
curl -fsS "$BASE/admin/orders/$ID/payments/$SID/review" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"decision":"APPROVED","reason":"Corrected transfer verified","transaction_reference":"actual-second-provider-reference"}'
curl -fsS -X PATCH "$BASE/admin/orders/$ID/status" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"status":"CANCELLED","reason":"Customer cancelled before shipment"}'
# Now CANCELLED/REFUND_REQUIRED. Complete the full external refund FIRST.
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
RECORD=$(jq -n --argjson amount "$TOTAL" --arg at "$NOW" '{amount:$amount,reference:"actual-manual-refund-reference",occurred_at:$at,note:"Full refund manually completed outside Zenith"}')
curl -fsS "$BASE/admin/orders/$ID/refund" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d "$RECORD"
```

Alternatively cancel before approval: stock is released and no refund is due. Cancelled/expired orders reject uploads/approvals. Repeated identical final actions do not repeat stock/money side effects; conflicting money records return 409. Partial payments/refunds and returns are outside scope.

Financial record `occurred_at` must contain an explicit timezone (`Z` or an ISO offset), between checkout and the present (one-minute clock tolerance). Rate limits are PostgreSQL-backed per trusted IP, so NAT users share a budget. Back off on 429; retry checkout using the **same** key/replay secret/payload. Per-order upload count/spacing also applies. Only the configured fixed proxy hop count may influence the client IP.
