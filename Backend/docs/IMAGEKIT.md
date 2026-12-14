# ImageKit storage

Configure the following **backend-only** environment variables on the backend host:

```env
MEDIA_STORAGE=imagekit
IMAGEKIT_PRIVATE_KEY=private_...
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your-account
# Optional for this server-side integration; not required by the upload API
IMAGEKIT_PUBLIC_KEY=public_...
STORAGE_PATH=./storage
```

`STORAGE_PATH` must be writable. It holds existing local originals during migration; a writable temporary directory is sufficient for a fresh cloud-only deployment once all database uploads have been migrated. Keep an offline backup of the original files.

Deploy sequence:

1. Build the backend and run `npm run migration:run`.
2. Set the backend environment values above and restart the backend.
3. With access to the original local storage and the same database, run `node scripts/migrate-imagekit.mjs`.
4. Confirm `remaining: 0`, then test the storefront, dashboard uploads, review video playback and authenticated receipt access before deploying without the old disk.

The migration is repeatable. It uploads to reserved `/zenith/public` and `/zenith/receipts` folders using the existing random filenames, never overwrites files and updates only `uploads.imagekit_file_id`. Product, note, review and receipt references retain their IDs. Local originals remain in place. An interrupted migration can be rerun; already migrated rows are skipped. If a prior upload completed but its acknowledgement was lost, the migration recovers the existing matching filename.

All new dashboard images are validated, converted to compressed WebP, then uploaded from the backend. Review MP4s retain the existing size, duration and H264 validation. Public `/api/uploads/public/:id` links redirect to ImageKit; clients do not need new URLs, and the CDN handles video byte ranges.

Receipts are uploaded with `isPrivateFile=true`. Guest/admin authentication is checked before the backend downloads them with an internally generated 60-second signed URL. Neither the private key nor signed receipt URLs are returned to the browser. The existing public upload route rejects receipt IDs. Do not configure public named transformations granting access to the reserved receipts folder.

Existing local uploads remain readable until their migration succeeds. Once a row points to ImageKit, its remote media is used even if a local original still exists. Keep ImageKit account credentials configured for as long as the database references that account. Do not rename or move the reserved folders through ImageKit.

Cloud failures return a sanitized 503 error rather than silently falling back to an ephemeral disk. A failed database save compensates its confirmed new upload; ambiguous commits retain media for reconciliation instead of deleting potentially committed assets. If the database is unavailable during compensation, an unlinked remote file may be retained and should be reconciled after recovery. Orphan cleanup protects referenced images, posters, and receipts; a failed remote deletion retains database metadata so it can be retried.

Keys belong in the backend environment only, not Angular code or version control. Database metadata contains remote file IDs, not credentials. Deploy the database together with the matching ImageKit configuration.
