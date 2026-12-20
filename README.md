# TPMS

The frontend is in `index.html`; authenticated features use the Node.js API and MySQL database configured in `server/`.

- Demo accounts (password `Password@123`): admin@tpms.test, coordinator@tpms.test, volunteer@tpms.test
- `code-listing.html` shows the key source code of the real PHP + MySQL system.
- New Plantings records are seedling orders. Orders create stock when marked Delivered; stock is deducted when marked Planted.
- Before deploying this update, run `npm run migrate:planting-orders` from `server/` using the target database environment variables. Existing planting records are retained and default to Planted.
- `migrate-to-railway.js` is for the initial database import and is not the routine schema migration.
