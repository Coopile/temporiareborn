# Temporia update notes

This update is based on the uploaded `temporia - Copy.zip` project.

- Added `npm start`, Node syntax check scripts, `/healthz`, `render.yaml`, and `TEMPORIA_DATA_DIR` support for a persistent disk.
- Kept the local JSON database implementation, added migrations for Limited labels/copy counts, ads, resale listings and item commentary. No Supabase migration was performed because this copy does not use Supabase.
- Added `Limited` and `Limited U` badge selection and copy limits to Admin item creation/editing, admin refunds, and a review queue for user-submitted ad banners.
- Added RAP to profiles, Friends popup, Friends/Requests/Followers/Following tabs, profile relationships, and header search suggestions.
- Added owner pricing/sale controls for approved creator items and the Develop ad maker.
- Added limited-item private resale listings, serial numbers on new limited purchases, resale ownership/money transfer, recent sale-price history, and item Commentary.
- Retained the 585×559 transparent classic clothing template requirement and the existing dedicated Shirt/Pants texture path. Visual confirmation with your own shirt/pants templates is still recommended after deployment.
- Removed embedded Resend/Discord/game secrets from the included config; set replacements in Render environment variables. Rotate any real secrets that were present in the uploaded archive.

Validation performed locally: `npm run check`, Node syntax checks for `public/avatar.js` and extracted inline JavaScript, HTTP smoke checks for `/`, `/healthz`, search and active ads, seeded integration tests for refund idempotency, Limited copy limits, primary purchase, resale listing/buy, balance and inventory transfer, price history, and item comments.

The ZIP intentionally excludes `data/` so it does not overwrite user data. Since this code stores state in `data/db.json`, set `TEMPORIA_DATA_DIR` to an attached persistent disk (for example `/var/data`) or user data/uploads may not persist across Render deploys or restarts.
