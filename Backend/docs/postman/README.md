# Test Zenith with Postman

Import both files using Postman's **Import** button:

- `ZENITH.postman_collection.json`
- `ZENITH.local.postman_environment.json`

Select **ZENITH Local** as the active environment. The default `base_url` is `http://localhost:3000/api`, without a trailing slash. The collection intentionally permits localhost addresses only.

## 1. Start the backend and create an admin

From a terminal in `Backend`:

```powershell
npm.cmd run migration:run
$env:ADMIN_EMAIL='owner@example.com'
$env:ADMIN_PASSWORD=[System.Net.NetworkCredential]::new('', (Read-Host 'Initial admin password (12+ characters)' -AsSecureString)).Password
npm.cmd run admin:create
Remove-Item Env:ADMIN_PASSWORD
npm.cmd run start:dev
```

Use your own admin email. If that email already exists, the command preserves its original password; use that original password to log in. Never put a real password in the shared collection.

## 2. Configure local Postman variables

In **Environments → ZENITH Local**, set `admin_email` and `admin_password` to the admin you created. Keep password/token/replay-secret values local and secure, without shared values. The exported template contains no credentials. Postman documents local versus shared environment values here: https://learning.postman.com/docs/sending-requests/variables/managing-environments/.

Login automatically saves `admin_token`. Subsequent admin requests inherit its bearer authorization. Guest requests explicitly disable bearer auth and use the correct `X-Guest-Token` instead. Successful responses save the fixture product, variant IDs, order IDs, references, guest tokens and totals into environment variables. Collection scripts never log these secrets.

Do not share a populated environment, screenshots of tokens/passwords, Postman console exports, or real receipts. If exporting local values for personal backup, name the file `ZENITH.private.postman_environment.json` (ignored by Git). Do not overwrite the blank tracked template with real credentials. Financial test dates are generated as explicit UTC timestamps immediately before each request.

## 3. Run the automated COD flow

Open each folder and click **Run**, or send its requests from top to bottom. Run these folders in this order:

1. **00 Public checks** — liveness/readiness, catalog, shipping, methods, unauthorized access. No admin or sample data required; an empty catalog is valid.
2. **01 Admin login** — log in and check the current admin.
3. **02 Create disposable catalog fixture** — creates a unique bilingual perfume, a 55ml bottle and independent paid 5ml tester, adds stock, and creates a uniquely named SAMPLE shipping destination. Existing shipping rates/products remain unchanged.
4. **03 COD** — checkout, identical replay, conflicting replay, authorized/unauthorized guest reads, confirmation, preparing, shipping, delivery, collection and courier remittance. Assertions check order IDs, prices, guest token protection and independent payment/order state.
5. **07 Logout** — optional; run last when you have finished admin requests.

In Collection Runner, **exclude folders 04, 05 and 06**. They are manual reference workflows, not part of the automated run. Run one iteration; for a fresh iteration run folder 02 again to generate a fresh fixture and reset order/replay variables. A second run of folder 03 alone reuses its previous order; earlier transitions will conflict once that order is already delivered. Resending the checkout request alone intentionally replays the same order.

The setup and workflow folders create actual local database records, reserve/consume fixture stock, and record simulated manual financial actions. They do not execute payments or contact couriers. Each setup uses a new product slug/SKU and `TEST-*` destination; no seed is required. Test records remain for inspection/history. Money is integer piastres: 65000 = EGP 650.00, 9000 = EGP 90.00, and the sample shipping fee is 6000. These are examples, not verified prices or courier rates.

## 4. Test transfer receipts manually

Transfer methods are disabled by default. To test one, configure both recipient and name in your backend `.env`, then restart the backend:

```dotenv
ENABLED_PAYMENT_METHODS=CASH_ON_DELIVERY,VODAFONE_CASH
VODAFONE_RECIPIENT=your_valid_recipient_number
VODAFONE_NAME=your_recipient_display_name
```

For InstaPay use `INSTAPAY` in the enabled list and configure `INSTAPAY_RECIPIENT` plus `INSTAPAY_NAME`. Set the Postman `transfer_method` variable to `VODAFONE_CASH` or `INSTAPAY`. Changing Postman alone does not enable a method on the backend. Recipient values must satisfy backend validation; don't leave the placeholders above as real configuration.

Use **04 Transfer** one request at a time. In the receipt request, select **Body → form-data → file → Select Files** and choose a local JPEG, PNG or WebP. Let Postman generate the multipart Content-Type/boundary. The request captures submission/image IDs automatically. The following requests verify private guest/admin access, that the public image route cannot expose a receipt, and that the COD guest token cannot read a transfer order's receipt. Folder 03 must have run to supply that separate COD token.

Inspect the receipt and verify the actual payment outside Zenith before sending approval for anything other than these disposable local fixtures. Approval confirms the order; then use preparing/shipped/delivered. Approval never moves funds.

Use **05 Transfer** for a separate order: first upload → reject → corrected upload → approve → cancel → record full external refund. Choose a file in **both** upload requests, and wait at least **60 seconds since the first upload** before resubmission. The rejection starts a fresh resubmission deadline. Payment references are unique per test order and stable for repeated approval requests. Full refund uses the captured server total, not a manually entered amount. It only records a refund already completed outside the backend.

## 5. Optional administration and cleanup

Folder **06** provides individual requests for product/variant edits, stock history, public image upload/attachment/reordering/removal, scent notes, order filters and admin-assisted receipt upload. Send only the relevant requests in their documented order; they are not an automatic suite. Admin-assisted receipt upload is an alternative while a transfer order is pending, and correctly fails after approval or closure.

Archive the fixture product/deactivate its tester and disable its SAMPLE shipping rate last if desired. Historical orders/payments are preserved; there is no destructive database reset request. Unattached public uploads are cleaned up after the backend's configured retention window.

## Troubleshooting

| Result | Action |
| --- | --- |
| Connection refused | Start `npm.cmd run start:dev`; check local port and `base_url`. |
| 401 on admin routes | Run folder 01 again with correct local credentials; session may have expired or been logged out. |
| 400 payment unavailable | Configure/enable the transfer method in backend `.env` and restart. |
| 400 invalid image / 413 | Select an actual supported image within configured size/dimension limits. |
| 404 guest order/receipt | Check the flow-specific guest token/reference/image ID; run that flow's checkout/upload first. |
| 409 on transition | Check the current status; use a fresh fixture for a new lifecycle. |
| 409 on resubmission | Wait 60 seconds and check rejection/deadline/count eligibility. |
| 429 | Wait for the rate window. Login allows 5 attempts/5min; checkout 10/5min; uploads have separate limits. |
| Unresolved variable | Select ZENITH Local and run the prerequisite requests successfully first. |

Check each request's **Test Results** tab for assertions. A failed setup request must be resolved before continuing. See [the complete API guide](../API.md) for business rules and authorization details.
