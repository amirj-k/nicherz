# NICHERZ — Project Context & Working Notes

> Purpose: a durable, self-contained handoff document for an AI coding agent (or developer) who
> needs to work in this repository without re-reading every file. It records architecture, data
> model, flows, commands, conventions, and known traps.
>
> Snapshot date: 2026-10-18. The working tree is dirty (see §12). Everything below was verified against
> the files in this folder unless phrased as "expected", "verify", or "unknown" (mostly live-DB internals
> that can't be read from this repo, such as RPC bodies and RLS policies).

> **2026-11 rebuild update:** The public storefront and legacy account/cart/checkout/admin pages now use
> one build-time RTL shell (`scripts/shell.mjs` + `nicherz.css`), `<html lang="fa-IR" dir="rtl">`, and a
> generated `search-index.json` for instant header search. `header-auth.js` now only syncs auth links and
> the cart counter; it no longer rebuilds the header/footer. The catalog is built from `data/albums.json`
> and the 53-album dataset, with optional DB metadata columns from `album-metadata.sql`. Treat older
> statements below about `lang="en"` and runtime header rewriting as historical.
>
> **Mobile pass (2026-12):** the header search panel is constrained to the viewport (fixed, 12px insets
> below 560px), the mobile nav wraps/centers below 620px instead of clipping, and `color-scheme: dark`
> keeps native radios/selects on-theme. Audited at 320/390/768 across all public routes: no page-level
> horizontal overflow. The only intentional overflow is the horizontal album track on blog posts.

---

## At a glance

- **Static site + Supabase.** No server, no framework: HTML/CSS/vanilla ES modules call PostgREST and RPCs
  directly with a public publishable key. All trust is in RLS/RPC.
- **Two build outputs matter:** `dist/product/<sha256(slug)>.html` and `dist/blog/<slug>/index.html`;
  `npm run build` regenerates `dist/`, `sitemap.xml`, `.htaccess`, and slug history.
- **Money is Toman integers**; shipping is hardcoded (Tehran 150,000 / other 250,000) and card-to-card
  payment uses a manually reviewed receipt upload.
- **Cart is dual-model:** guest `localStorage["cart"]` merged into DB `carts`/`cart_items` on the cart page.
- **Every root asset must be in `PUBLIC_FILES`** in `scripts/build-products.mjs`, or it won't ship.

---

## 1. What this project is

**NICHERZ** (`https://nicherz.ir`) is a Persian-language, dark/metal-styled e-commerce storefront for:

- Band merch, streetwear, accessories, necklaces, pendants, rings, albums, collectibles.
- **Custom orders**: a plaque ("پلاک") or album ("آلبوم") with a customer-uploaded design.
- A marketing **blog** (Persian posts generated from Supabase content).
- Customer accounts, cart, checkout, card-to-card (manual) payment with receipt upload, order history.
- A full **admin panel** for orders/payments, products, custom orders, and blog posts.

There is **no application server and no framework**. It is a static HTML/CSS/vanilla-JS site
(`type="module"` ES modules) that talks directly to **Supabase** (Postgres + Auth + Storage + RPC)
from the browser. A Node.js build step pre-renders SEO product pages and blog pages into `dist/`,
deployed to shared cPanel hosting via Apache.

- Brand voice: English display copy (Metal Mania font) + Persian body/UX copy.
- Currency: integer Toman-style amounts, formatted for display with Persian digits via
  `Intl.NumberFormat("fa-IR")`. The currency *code* is inconsistent: `settings.currency` seed is `IRT`,
  while the old `orders`/`payments` dump defaults to `IRR`.
- Social: Instagram `@nicherzz`, Telegram `nicherz`, phone `09122159432`.
- `<html lang="en">` on most pages (even Persian pages); Persian blocks use `lang="fa" dir="rtl"`.

---

## 2. Stack & runtime facts

| Concern | Choice / fact |
|---|---|
| Frontend | Static HTML5, hand-written CSS3, vanilla ES2020+ JavaScript |
| JS loading | `<script type="module">`; `js/supabase.js` imports Supabase from `https://esm.sh/@supabase/supabase-js@2` |
| Backend | Supabase project `https://upuqgnysdzqlxpfehqhp.supabase.co` |
| Supabase key | Publishable/anon `sb_publishable_6LUu00I0Jyqvufr7RC9Llg_asKqCMTF` (public by design) |
| Auth | Supabase Auth email+password, email confirmation, password recovery |
| Storage | public product/blog images; private design/receipt images |
| Data access | PostgREST (`supabase.from(...)`) + RPC (`supabase.rpc(...)`) |
| Build | Node.js ESM scripts in `scripts/`, **no build dependencies** (global `fetch`); Node 18+ |
| Tests | Node built-in runner (`node --test`) |
| Hosting | cPanel shared hosting, Apache `.htaccess`, deploy path `/home/nicher/public_html` |
| Local OS | Windows (`build.txt` uses `npm.cmd` / PowerShell) |
| node_modules | **Not installed** (`Test-Path node_modules` → False). The npm Supabase package is not used by the build. |

`package.json` scripts:

```json
"build:products": "node scripts/build-products.mjs",
"build:blog":     "node scripts/build-blog.mjs",
"build":          "npm run build:products && npm run build:blog",
"test":           "node --test \"tests/*.test.mjs\"",
"check:js":       "node -e \"...node --check each root .js file...\""
```

`build.txt` (the creator's one-liner):

```powershell
npm.cmd run check:js; if ($?) { node --test tests/build-products.test.mjs; if ($?) { Remove-Item -LiteralPath dist -Recurse -Force; npm.cmd run build } }
```

**Note:** it runs only the products test, then deletes `dist/` and rebuilds. `npm test` runs both
test files. `check:js` checks only root `*.js` — **not** `js/*.js`, `scripts/*.mjs`, or `dist/**`.

---

## 3. Directory map

```
nicherz/
├─ *.html                  # 15 hand-authored pages (see §4)
├─ *.css                   # 23 stylesheets (shared + per-page)
├─ *.js                    # 24 browser scripts (mostly ES modules; toast/products/recovery/reset-password are classic)
├─ js/
│  ├─ supabase.js          # shared Supabase client (esm.sh) + storage bucket alias shim
│  └─ design-image.js      # signed URL + save/share helpers for custom-order designs
├─ scripts/
│  ├─ build-products.mjs   # static product pages + sitemap + .htaccess router
│  ├─ build-blog.mjs       # static blog pages + sitemap merge
│  └─ slug-history.json    # slug → product id history (owned by the build; do not hand-edit)
├─ tests/                  # build-products.test.mjs, build-blog.test.mjs
├─ font/                   # IRANSansX, Vazir, Vazirmatn woff2 files
├─ Images/                 # logo.webp, insta.webp
├─ dist/                   # committed build output (deploy artifact)
│  ├─ product/<sha256(slug)>.html   # 51 generated snapshots at snapshot time
│  ├─ blog/index.html + blog/<slug>/index.html
│  ├─ .htaccess            # generated product redirects + hand-written rules
│  ├─ sitemap.xml
│  └─ copied public assets (whitelist only)
├─ .well-known/acme-challenge/      # empty (SSL challenge dir)
├─ .htaccess               # root routing source of truth (see §8)
├─ .user.ini               # cPanel PHP error logging (PHP otherwise unused)
├─ .cpanel.yaml            # deployment task list (see §9)
├─ config.js               # window.supabaseClient for recovery/reset pages only
├─ blog_posts.sql          # Supabase migration: blog_posts + RLS + blog_images bucket
├─ custom-orders.sql       # Supabase migration: custom catalog/table/RPC/RLS/bucket
├─ local_backup.sql        # pg_dump of an older local Supabase DB (reference, NOT current)
├─ selected_data.sql       # small data dump (categories, products, settings, promo WELCOME10)
├─ product_images_data.sql # small data dump of product_images (localhost URLs)
├─ sitemap.xml             # root copy (3 URLs; real one is generated into dist/)
├─ robots.txt, 404.html, build.txt, README.md ("# metal_shop"), package.json, package-lock.json
└─ empty files: .gitignore (0 bytes), git (0 bytes, stray)
```

At snapshot time `dist/` had **51 product pages** and **1 blog post directory** — the committed
build is older than the live catalog. Rebuild before deploying.

---

## 4. Pages → assets map

| Page (clean route) | File | Page CSS | Page JS |
|---|---|---|---|
| `/` | `index.html` | `style.css`, `auth.css`, `index-header-fix.css`, `home.css`, `ui-ux-overrides.css` | `script.js`, `home-search.js`, `home.js`, `custom-order.js`, `header-auth.js` (+ classic `toast.js`) |
| `/shop` | `index-shop.html` | `style-shop.css`, `toast.css`, `auth.css`, `ui-ux-overrides.css` | `shop.js`, `header-auth.js` |
| `/product`, `/product/<slug>`, `/product/id-N` | `product-detail.html` (template for generated pages) | `style-shop.css`, `product-detail.css`, `toast.css`, `ui-ux-overrides.css` | `products.js` (classic, no-op/commented), `product-detail.js`, `header-auth.js` (+ classic `toast.js`) |
| `/cart` | `cart.html` | `style-shop.css`, `cart.css`, `toast.css`, `auth.css`, `ui-ux-overrides.css` | `cart.js`, `header-auth.js` (+ classic `toast.js`) |
| `/checkout` | `checkout.html` | `style-shop.css`, `checkout.css`, `manual-payment.css`, `ui-ux-overrides.css` | `checkout.js`, `header-auth.js` |
| `/payment` | `payment.html` | `style-shop.css`, `payment.css`, `ui-ux-overrides.css` | `payment.js`, `header-auth.js` |
| `/orders` | `orders.html` | `style-shop.css`, `orders.css`, `orders-payment.css`, `ui-ux-overrides.css` | `orders.js`, `orders-payment.js`, `orders-custom.js`, `header-auth.js` |
| `/account` | `account.html` | `style-shop.css`, `account.css`, `ui-ux-overrides.css` | `account.js`, `header-auth.js` |
| `/login` | `login.html` | `style-shop.css`, `auth.css`, `toast.css`, `ui-ux-overrides.css` | `auth.js`, `header-auth.js` (+ classic `toast.js`) |
| `/register` | `register.html` | same as login | `auth.js`, `header-auth.js` (+ classic `toast.js`) |
| `/recovery` | `recovery.html` | `style-shop.css`, `auth.css`, `toast.css`, `ui-ux-overrides.css` | classic: Supabase CDN → `config.js` → `recovery.js` |
| `/reset-password` | `reset-password.html` | same as recovery | classic: Supabase CDN → `config.js` → `reset-password.js` |
| `/contact` | `contact.html` | `style-shop.css`, `toast.css`, `auth.css`, `ui-ux-overrides.css` + inline CSS | `header-auth.js` |
| `/admin` | `admin.html` | `toast.css`, `font-typography.css`, `style-shop.css`, `admin.css`, `admin-products.css`, `admin-payment.css`, `admin-custom-orders.css`, `admin-blog.css`, `ui-ux-overrides.css` | classic `toast.js`; modules `admin.js`, `admin-products.js`, `admin-custom-orders.js`, `admin-blog.js` |
| `/blog`, `/blog/<slug>` | generated by `build-blog.mjs` into `dist/blog/**` | `font-typography.css`, `style-shop.css`, `blog.css`, `toast.css`, `ui-ux-overrides.css` | inline carousel script + `header-auth.js` |
| 404 | `404.html` | `style-shop.css`, `auth.css`, `ui-ux-overrides.css` | none |

Two Supabase-client patterns exist (do not mix them up):

1. **Module pattern (most pages):** `import { supabase } from "./js/supabase.js"`.
2. **Classic-script pattern (recovery/reset only):** CDN `@supabase/supabase-js@2`, then
   `config.js` creates `window.supabaseClient`, then `recovery.js` / `reset-password.js` read it.

`header-auth.js` is a heavy runtime shell: it injects CSS, **rebuilds the header** (auth links,
account drawer, mobile nav), **rebuilds the footer**, creates the account drawer, hides it when
logged out, wires logout via `[data-auth-action]`, and normalizes band links. Any page including it
gets its own header/footer markup replaced at runtime. If you edit page headers, check
`header-auth.js` first — it may overwrite what you wrote.

---

## 5. Runtime flows (how the site actually works)

### 5.1 Auth & header
- `auth.js` handles both `#loginForm` and `#registerForm` (signInWithPassword / signUp).
- `redirect` query param is whitelisted to an allow-list (`cart`, `account`, `orders`, `admin`,
  `payment`, `shop`, `contact`, `product`, `home`). `checkout` → `/cart`, `customcheckout` → `/checkout?custom=1`.
  Unknown values fall back to `/shop` (prevents open redirects).
- Password minimum is **6** characters (client + `<input minlength="6">`).
- `account.js` requires a session; otherwise redirects to `/login?redirect=/account`.
  Profile is stored in `profiles` (`full_name`, `phone`, `address`; email comes from Auth).
- Admin = `profiles.role === "admin"` (checked in each admin module; RLS/RPC also enforce it).
- Password recovery: `recovery.js` calls `resetPasswordForEmail(email, { redirectTo: origin + "/reset-password" })`;
  `reset-password.js` calls `auth.updateUser({ password })` then sends the user to `/login`.

### 5.2 Cart (dual model: guest localStorage + per-user DB cart)
- **Guest cart:** `localStorage["cart"]`, an array of items written by `shop.js` and `product-detail.js`.
  The shapes differ: `shop.js` stores `{ productId, name, quantity, price, image }` **without a variant**,
  while `product-detail.js` stores the chosen `variantId` too. During the merge, items without a
  `variantId` get the first in-stock variant (or the first variant) as a fallback.
- **User cart:** `carts` (one row per user, `user_id`) + `cart_items`
  (`cart_id`, `product_variant_id`, `quantity > 0`).
- `cart.js` on load:
  1. resolves session; if logged in, gets/creates the DB cart;
  2. `mergeGuestCartIntoUserCart()` moves local items into `cart_items`
     (clamps to stock, sums duplicates, skips missing/out-of-stock variants, clears localStorage
     only if fully transferred);
  3. renders DB cart for logged-in users, local cart for guests.
- Stock is checked against `product_variants.stock`; quantity is clamped.
- Promo code is stored in `sessionStorage["appliedPromo"]` and re-validated server-side via
  `validate_promo_code` both on the cart page and immediately before order creation.

### 5.3 Shop & search
- `shop.js` fetches **all active products** once from `products` with nested
  `categories`, `bands` (via `band_id`), `product_variants(id,size,stock,price)`,
  `product_images(id,storage_path,alt_text,is_primary,sort_order)`.
- Filtering, search, and pagination are **client-side** (`PRODUCTS_PER_PAGE = 20`).
- URL params: `?category=<slug>`, `?band=<name>`, `?q=<query>`; buttons update the view.
- Search normalization handles Persian/Arabic variants (ي→ی, ك→ک, diacritics, ZWNJ) and Persian digits.
- `home-search.js` is a separate live-suggestion panel on `/` (min 2 chars, 220 ms debounce,
  max 6 products/5 categories, links to `/shop?q=...`).
- `home.js` renders the "new arrivals" slider: 12 newest active products by `created_at desc`.
- Band gallery on `/`: `script.js` loads `bands` where `is_featured = true`
  (`id,name,slug,description,image_url,quote,genre,founded_year,is_featured,sort_order`).

### 5.4 Product detail & generated pages
- `product-detail.js` resolves the identifier from, in order: `body[data-product-id]` (set by the
  generated static page), `/product/<slug>`, `/product?id=N`. Legacy `/product/id-N` also works.
- It fetches one product by `slug` (falling back to a numeric/`id-N` lookup) and hides the page if the
  product is missing or `is_active !== true`.
- Variants drive size buttons, stock display, quantity limits, and add-to-cart.
- Related products load from `products` (same category) into `#relatedProductsGrid`.
- `build-products.mjs` fills template IDs (`productBreadcrumbName`, `productName`,
  `productDescription`, `productType`, `productPrice`, `productStock`, `productBand`, `sizeOptions`,
  `productImage`, `addToCartBtn`), strips template comments, injects title/meta/canonical/OG/Twitter
  plus Product and Breadcrumb JSON-LD, and rewrites relative asset URLs to root-absolute URLs.

### 5.5 Checkout → order → payment
1. `/checkout` requires a session (`/login?redirect=checkout`, or `customcheckout`).
2. Normal mode loads the user's `carts`/`cart_items` and product/variant data; custom mode reads the
   `sessionStorage["pendingCustomOrder"]` draft and the `custom_order_products` price catalog.
3. Shipping is computed client-side: **Tehran = 150,000**, **other cities = 250,000** Toman
   (`checkout.js` constants); the stored address is `city، address، postalCode`, and the postal code must
   match `^[1-9][0-9]{9}$` (10 digits).
4. Promo is re-validated (`validate_promo_code`).
5. Order creation:
   - normal: `rpc("create_order_from_cart", { p_shipping_name, p_shipping_phone, p_shipping_address,
     p_shipping_postal_code, p_promo_code, p_shipping, p_tax: 0 })`
   - custom: `rpc("create_custom_order", { p_custom_type, p_contact_name, p_contact_phone, ...,
     p_image_path, p_shipping })`
6. Reads back `orders.order_number`; stores `sessionStorage["lastOrderId"]`, `["lastOrderNumber"]`.
7. Creates payment: `rpc("create_payment", { p_order_id, p_gateway: "card_to_card" })`, stores
   `lastPaymentId`, then navigates to `/payment`.
8. `/payment` loads `payments` + `orders` by those IDs, loads bank details via
   `rpc("get_payment_settings")`, shows the exact amount, and accepts a receipt image
   (JPG/PNG/WEBP, ≤ 5 MB).
9. The receipt uploads to the private `payment_receipts` bucket at `<user_id>/<payment_id>/receipt.webp`,
   then `rpc("submit_payment_receipt", { p_payment_id, p_receipt_path })` marks it awaiting review;
   the user is sent to `/orders`.
10. Admin approves/rejects in `/admin` (`admin_confirm_card_payment`, `admin_reject_card_payment`);
    order status changes via `admin_update_order_status`.

Order statuses: `pending, confirmed, processing, shipped, delivered, cancelled`.
Payment statuses (`orders.payment_status`): `unpaid, pending, paid, failed, refunded`.
Payment row statuses (`payments.status`): `pending, paid, failed, cancelled, refunded`.
The orders UI treats `unpaid`/`pending` as payable and hides "PAY NOW" once a receipt exists.

### 5.6 Orders page
- `orders.js` loads the user's `orders` (newest first), `order_items` for those orders, and cart count;
  renders cards with order/payment statuses plus a detail modal (items, totals, shipping info).
- `orders-payment.js` injects a **PAY NOW** button for payable cards, checks the latest payment row
  for an existing receipt, creates a payment if needed, and resumes `/payment`.
- `orders-custom.js` loads `custom_orders` for the user and resolves design previews with
  **short-lived signed URLs** from the private `custom_order_designs` bucket (`createDesignUrl`).

### 5.7 Custom orders
- `/` contains the custom order form (`#customOrderForm`) handled by `custom-order.js`. Login is
  required (a gate is shown otherwise). Types: `plaque` (380,000) and `album` (550,000); the UI mirrors
  those prices, but the DB catalog/trigger is authoritative.
- Validates contact name/phone, artist/album/design title per type, description, and an optional image
  (JPG/PNG/WEBP/GIF ≤ 5 MB).
- Uploads the design to `custom_order_designs/<user_id>/...`, saves a JSON draft in
  `sessionStorage["pendingCustomOrder"]`, and routes to `/checkout?custom=1`.
- `custom-orders.sql` defines `custom_order_products`, `custom_orders`, `create_custom_order(...)`
  (creates a real `orders` + `order_items` + `custom_orders` row and links `order_id`), a trigger that
  overrides client price/status from the server catalog, RLS, and the private bucket/policies.
- Admin management is in `admin-custom-orders.js` (list/search/status, signed image preview, note).

### 5.8 Admin panel
`admin.html` loads four modules sharing helpers from `admin.js`:
- `admin.js` — orders + payments: loads all orders/items/payments, stats, filters, detail modal,
  signed receipt URLs, status updates, approve/reject card payments. Mutations require fresh data,
  re-check the session, then refresh.
- `admin-products.js` — product CRUD with categories/bands, slug generation, image upload to
  `product_image`, primary image handling, variants/stock rows, activate/deactivate.
- `admin-custom-orders.js` — custom order review/status/notes/signed design images + download/share.
- `admin-blog.js` — blog CRUD, cover upload to `blog_images`, markdown editor + preview,
  meta title/description counters + SERP preview, publish toggle, delete (and cover cleanup).

---

## 6. Supabase data model

### 6.1 Tables used by the app

| Table | Key columns (as used by code) | Notes |
|---|---|---|
| `products` | `id, name, slug, description, category_id, band_id, type, price, material, is_active, created_at, updated_at` | `price` numeric Toman; `slug` unique and SEO-critical |
| `product_variants` | `id, product_id, size, sku, stock, price` | summed stock drives availability; `price` is an optional override |
| `product_images` | `id, product_id, storage_path, alt_text, is_primary, sort_order` | `storage_path` may be a path **or** a full Supabase public URL |
| `categories` | `id, name, slug` | `slug` used in `?category=` and category buttons |
| `bands` | `id, name, slug, description, image_url, quote, genre, founded_year, is_featured, sort_order` | gallery + `?band=` filtering |
| `carts` | `id, user_id, created_at, updated_at` | one active cart per user in practice |
| `cart_items` | `id, cart_id, product_variant_id, quantity, created_at, updated_at` | quantity > 0 |
| `orders` | `id, user_id, order_number, status, subtotal, shipping, tax, discount, total, currency, shipping_name, shipping_phone, shipping_address, shipping_postal_code / postal_code, payment_status, created_at, updated_at` | `order_number` + postal code are used by the frontend but are **absent from the old dump** |
| `order_items` | `id, order_id, product_variant_id, product_name, sku, quantity, unit_price, total_price, created_at` | snapshots product name/price at purchase time |
| `order_stock_reservations` | `id, order_id, product_variant_id, quantity, status, created_at, released_at, confirmed_at` | statuses `reserved` / `released` / `confirmed` |
| `payments` | `id, order_id, user_id, amount, gateway, authority, transaction_id, status, receipt_path, admin_note, created_at, paid_at` | `receipt_path` + `admin_note` are newer than the dump |
| `profiles` | `id` (= `auth.users.id`), `full_name, phone, address, role, created_at, updated_at` | `role` is `'admin'` or customer; see §13 |
| `promo_codes` | `id, code, discount_type ('percentage'/'fixed'), discount_value, minimum_order, max_uses, used_count, starts_at, expires_at, is_active, created_at` | seeded `WELCOME10` (10%, min 300,000) |
| `settings` | `id, tax_rate, shipping_fee, free_shipping_threshold, currency, ...` | dump has `tax_rate = 10`, `shipping_fee = 0`; checkout sends `p_tax: 0` |
| `blog_posts` | `id, author_id, title, h1, slug, focus_keyword, meta_title, meta_description, canonical_url, cover_image_path, cover_image_alt, content, tags, is_published, published_at, created_at, updated_at` | defined in `blog_posts.sql`; slug regex `^[a-z0-9]+(?:-[a-z0-9]+)*$` |
| `custom_order_products` | `code ('plaque'/'album'), label_fa, price, is_active, created_at` | seeded 380,000 / 550,000 |
| `custom_orders` | `id, user_id, order_id, custom_type, product_label, price, status, contact_name, contact_phone, artist_name, album_name, design_title, description, image_path, admin_note, created_at, updated_at` | statuses pending/approved/rejected/completed |

### 6.2 Storage buckets

| Bucket | Public? | Used by | Path convention |
|---|---|---|---|
| `product_image` | yes | shop, product detail, admin products, build scripts | `products/<file>` (build reads public URL) |
| `product-images` | legacy/alias | older rows | `js/supabase.js` rewrites this name → `product_image` |
| `blog_images` | yes | admin blog, build-blog | uploaded covers; build derives public URL |
| `custom_order_designs` | **no** | custom order form, orders page, admin | `<user_id>/<filename>`; previews use `createSignedUrl` |
| `payment_receipts` | **no** | payment page, admin payments | `<user_id>/<payment_id>/receipt.webp`; admin uses signed URLs |

### 6.3 RPCs called by the frontend

| RPC | Called from | Purpose |
|---|---|---|
| `validate_promo_code(p_code, p_order_subtotal)` | `cart.js`, `checkout.js` | returns promo row + computed discount, or error |
| `create_order_from_cart(p_shipping_name, p_shipping_phone, p_shipping_address, p_shipping_postal_code, p_promo_code, p_shipping, p_tax)` | `checkout.js` | creates `orders` + `order_items` + stock reservations, clears the cart, returns order id |
| `create_custom_order(p_custom_type, p_contact_name, p_contact_phone, p_artist_name, p_album_name, p_design_title, p_description, p_image_path, p_shipping)` | `checkout.js` | creates order + custom order rows from the server-side catalog |
| `create_payment(p_order_id, p_gateway)` | `checkout.js`, `orders-payment.js` | creates/reuses a pending payment, returns its id |
| `submit_payment_receipt(p_payment_id, p_receipt_path)` | `payment.js` | attaches receipt, sets status to pending review |
| `get_payment_settings()` | `payment.js` | returns bank card number/holder/instructions from `settings` |
| `admin_update_order_status(p_order_id, p_status)` | `admin.js` | validates status transition, admin-only |
| `admin_confirm_card_payment(p_payment_id)` | `admin.js` | marks the payment paid and syncs the order's payment/status fields |
| `admin_reject_card_payment(p_payment_id, p_admin_note)` | `admin.js` | rejects receipt, stores note |
| legacy `create_order`, `confirm_order_payment`, `fail_order_payment` | old code / dump only | superseded but still present in `local_backup.sql` |
| helpers `is_admin()`, `handle_new_user()` | RLS policies / trigger | role check; profile auto-create on signup |

**Schema drift warning:** `local_backup.sql` is a dump of an *older local* database. It does **not**
contain `order_number`, postal-code columns, `receipt_path`, `admin_note`, the custom-order objects,
`blog_posts`, `get_payment_settings`, `create_payment`, or the admin RPCs (grep confirmed). For those,
`custom-orders.sql` and `blog_posts.sql` are authoritative, and the **live Supabase project** is the
final source of truth. Never "restore" the dump over production.

### 6.4 Auth / RLS model (from the SQL files)

- `auth.users` → `profiles` via `handle_new_user()` (`SECURITY DEFINER`, on insert).
- RLS is enabled on all app tables. Typical policies:
  - Public read of `products` (only `is_active`), `product_variants`, `product_images`, `categories`,
    `bands`, and published `blog_posts`.
  - `carts` / `cart_items`: owner-only via `user_id = auth.uid()` (items via the parent cart).
  - `orders` / `order_items` / `payments`: owners read their own rows; **all writes go through
    `SECURITY DEFINER` RPCs**, not direct table writes.
  - `profiles`: user reads/updates own row; `is_admin()` policies allow admins to read all.
  - Admin-only policies on products/blog/custom orders use `is_admin()` (checks `profiles.role`).
  - Storage: private buckets restrict object paths to `<user_id>/...`; admins get read access.
- The anon key is public. **Any new sensitive operation must be an RPC with an internal auth/role
  check** — do not rely on hiding UI.

## 7. Money & pricing

- All DB amounts are Toman integers (numeric columns). No decimals are displayed.
- Order totals: `subtotal − discount + shipping + tax`; `checkout.js` sends `p_tax: 0` regardless of
  `settings.tax_rate = 10` (the dump's tax rate is not applied). If tax is ever required, change the RPC
  and the client together.
- Shipping constants are hardcoded in `checkout.js` (Tehran 150,000 / other 250,000) and are also passed
  to the RPC as `p_shipping`; the RPC should recompute/validate rather than trust it.
- Promo discounts: percentage or fixed, with `minimum_order`, `max_uses`, `starts_at`/`expires_at`.
- Display helpers format with `Number.toLocaleString("fa-IR")` and append `تومان`.

---

## 8. Routing (Apache `.htaccess`)

**The root `.htaccess` is the source of truth.** `npm run build:products` copies it into `dist/`
and injects generated rules directly under `RewriteEngine On`. Never delete that line.

Order matters (top → bottom):

1. **Canonical host:** force `https://nicherz.ir` (non-www) with a 301.
2. **Legacy `.html` → clean URL 301s** guarded by `%{THE_REQUEST}` to avoid rewrite loops:
   `/index-shop.html → /shop`, `/cart.html → /cart`, `/checkout.html → /checkout`, `/payment.html → /payment`,
   `/orders.html → /orders`, `/account.html → /account`, `/login.html → /login`, `/register.html → /register`,
   `/contact.html → /contact`, `/admin.html → /admin`, `/product-detail.html → /product`,
   `/recovery.html → /recovery`, `/reset-password.html → /reset-password`, `/index.html → /`, `/home → /`.
3. **Generated product rules** (injected):
   - `/product?id=123` → 301 `/product/<slug>`
   - `/product/id-123` → 301 `/product/<slug>`
   - historical slugs: renamed → 301 to the current slug; deleted product → `R=404`
   - `/product/<slug>/` → 301 `/product/<slug>` (trailing slash)
   - `/product/<slug>` → **`product/<sha256(slug)>.html`** `[END]` (only when HTTPS + exact host)
4. **Product fallbacks:**
   - `^product/[0-9a-f]{64}\.html$` → 404 (snapshots are never served by their hashed name)
   - `/product?id=N` → 301 `/product/id-N` → JS fallback page `product-detail.html`
   - bare `/product` (or `product-detail.html`) → `product-detail.html` (client-side resolver)
   - any other `/product/<slug>` → 404, so stale/retired snapshots can never leak.
5. **Security:** deny `*.sql, *.sql.gz, *.env, *.ini, *.log, *.bak, *.old`; `Options -Indexes`.
6. **Real file/directory short-circuit** (`-f` or `-d` → `[L]`).
7. **Clean routes:** `/ → index.html`, `/shop → index-shop.html` (QSA), `/cart`, `/checkout`, `/payment`,
   `/orders`, `/account`, `/login`, `/register`, `/contact`, `/admin`, `/recovery`, `/reset-password`.
8. **Blog:** real directories under `/blog` are served by `DirectoryIndex`; `^blog/([^/]+)/?$` → 404 for
   anything else (removed slugs die immediately). `dist/blog/index.html` is the blog index.
9. **Errors:** `ErrorDocument 404 /404.html`.
10. **Cache:** `.html/.htm/.css/.js/.mjs` → `Cache-Control: no-cache, must-revalidate`; images/fonts keep
    normal caching. `build-blog.mjs` also has an `ASSET_VERSION` constant for blog CSS/JS cache busting.

Deployment consequence: any new root-level page/asset **must** be added to `PUBLIC_FILES` inside
`scripts/build-products.mjs`, otherwise the build silently omits it from `dist/`.

---

## 9. Build pipeline & deployment

### 9.1 `npm run build:products` (`scripts/build-products.mjs`)
- Fetches **all** `products` via PostgREST (`/rest/v1/products`, paginated, 15 s timeout) using **only the
  publishable key** (no auth). The `SELECT` includes `categories(name,slug)`, `product_variants(size,stock)`,
  `product_images(storage_path,alt_text,is_primary,sort_order)`.
- Env overrides: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PRODUCT_BUCKET`
  (default bucket `product_image`).
- Validates slugs (`\p{L}\p{N}`, `_`, `-`, ZWNJ, ≤ 200 bytes), ids, duplicate slug/id collisions, and
  rejects a slug like `id-42` that does not match id 42.
- One page per product at `dist/product/<sha256(slug)>.html`, built from `product-detail.html`:
  fills title/meta/canonical/OG/Twitter, Product + Breadcrumb JSON-LD, price/stock/size/image, and strips
  leftover template comments. Relative asset URLs are rewritten to root-absolute.
- Writes `dist/sitemap.xml` with `/`, `/shop`, `/contact` + every product URL (+ `lastmod` when
  `updated_at` is a valid timestamp). Blog URLs are merged afterwards by `build-blog`.
- Writes `dist/.htaccess` from the root `.htaccess` + generated rules.
- Maintains `scripts/slug-history.json` (`{ "<old-slug>": <productId> }`) so renamed/deleted slugs get
  correct redirects/404s. **Never hand-edit this file**; it is generated with mode `0600`.
- **Atomic-ish swap:** builds into `.dist-stage-<uuid>` (same volume), backs up the old `dist` to
  `.dist-backup-<uuid>`, then renames. On Windows lock errors (`EPERM/EBUSY/EACCES/ENOTEMPTY`) it retries
  and finally falls back to `syncDirectoryInPlace` (copy + delete extraneous entries). A directory lock
  (`scripts/.build-products-lock`) serializes builds; temp/stage/backup dirs are cleaned up at the end.
- Public assets are copied by whitelist: the `PUBLIC_FILES` set (root HTML/CSS/JS + `.htaccess` + `robots.txt`),
  `js/**/*.js`, `Images/**` (images/fonts/media), `font/**` (fonts). Dotfiles inside those dirs are skipped;
  symlinks are rejected.
- Because the whole `dist` is replaced, **anything not generated or whitelisted disappears**.

### 9.2 `npm run build:blog` (`scripts/build-blog.mjs`)
- Fetches **published** `blog_posts` (paginated, 15 s timeout) and the **8 newest active products** for a
  shop strip. Env: `SUPABASE_BLOG_BUCKET` (default `blog_images`).
- Rejects non-public posts at build time (`is_published !== true` throws).
- Generates `dist/blog/index.html` and `dist/blog/<slug>/index.html` (plain directories) with
  canonical/OG/Twitter, BlogPosting JSON-LD, an inline carousel, and links to products.
- Content is stored as markdown; the builder renders it to HTML (headings, lists, links, images, quotes,
  code blocks) with escaping/sanitizing.
- Merges blog URLs into the **already generated** `dist/sitemap.xml`, so `build:products` must run first
  (the `build` script enforces that order).
- Rebuilds `dist/blog` from scratch each run, so removed/unpublished posts disappear.

### 9.3 Deploying (cPanel, manual)
1. `npm.cmd run check:js` (syntax), then `npm.cmd test` (build-script tests).
2. `Remove-Item -LiteralPath dist -Recurse -Force`, then `npm.cmd run build`.
3. Upload the **contents of `dist/`** to `/home/nicher/public_html/` (File Manager / FTP / rsync).
   `.htaccess` must be uploaded (enable "show hidden files").
4. Smoke-test: `/`, `/shop`, a product URL, an old product URL (301), `/blog`, a blog post, `/cart`,
   `/checkout`, `/payment`, `/orders`, `/admin`, and a nonexistent URL (custom 404).
5. Keep `/home/nicher/public_html/.well-known/acme-challenge/` intact for SSL renewals.

`.cpanel.yaml` contains the actual deploy task list:

```yaml
deployment:
  tasks:
    - /bin/rm -rf /home/nicher/public_html/product
    - /bin/cp -R dist/* /home/nicher/public_html/
    - /bin/cp dist/.htaccess /home/nicher/public_html/.htaccess
    - /bin/cp .user.ini /home/nicher/public_html/.user.ini
```

It removes the old `product/` directory (so deleted products can't linger) but **does not remove
`blog/`** — locally deleted blog posts stay live on the server until the directory is deleted manually.
Likewise, `cp -R` never deletes other stale files. `.user.ini` only configures cPanel PHP error logging;
PHP is unused by the site.

**There is no CI pipeline.** Builds and uploads are manual (or driven by cPanel's task list). `dist/` is
committed, so `git status` shows build noise.

---

## 10. Tests

Run:

```powershell
npm.cmd test          # node --test "tests/*.test.mjs"  (both files)
npm.cmd run check:js  # node --check on every root *.js
node --test tests/build-products.test.mjs
```

Both suites are **pure unit/integration tests with injected fake `fetch` and fake filesystem `io`** —
no network, no Supabase, no `dist/` mutation. They import the exported functions from the build scripts.

`tests/build-products.test.mjs` covers:
- one nested PostgREST `select`, `apikey`-only auth, pagination through server-capped pages;
- fail-closed behavior for HTTP errors, malformed bodies, inactive products, duplicates,
  non-publishable keys, and timeouts covering body reads;
- Unicode/case-safe sha256 output filenames; slug/id validation;
- legacy/local image URL migration to the configured production bucket without rewriting external URLs;
- template hydration IDs/assets/static content/disabled purchase state;
- Persian SEO intent + JSON-LD that cannot break out of its `<script>`;
- sitemap real timestamps only + URL-encoded Unicode slugs;
- slug-history ownership collisions, removed-product 404 rules, root-relative redirects;
- fresh allow-listed artifact cleans removed pages while preserving history and excluding private files;
- atomic swap failure preserves the previous `dist` + history; Windows-lock fallback to in-place sync;
- failed in-place sync never wipes the previous build; corrupt history fails closed; concurrent lock fails.

`tests/build-blog.test.mjs` covers:
- single `select`, publishable key only, pagination; fail-closed on malformed/unpublished/duplicate;
- strict lowercase slug regex + unsafe path rejection;
- post normalization (storage URLs, tags, dates) and duplicate detection;
- markdown escaping first, then a **safe subset only** (headings forgiving without a space, lists, links,
  images, quotes, code), excerpt truncation, SEO field preference + absolute canonical;
- one `<h1>`, article SEO tags, script-safe JSON-LD, index links every post + empty state;
- post pages replace the back link with a new-products slideshow + home CTA;
- sitemap merge keeps product entries verbatim and replaces stale blog entries;
- `buildBlog` writes directory-per-slug pages, merges the sitemap, removes stale output, and refuses to run
  without blog rewrite rules in `.htaccess`.

**There are no tests for browser modules.** Manual verification is the only check for cart/checkout/admin.
When changing shared logic, prefer adding a small pure exported helper + test if practical.

---

## 11. Styling & UI conventions

- Global look: near-black background, white text, thin translucent borders, uppercase Latin display text.
- Canonical design tokens live in `ui-ux-overrides.css` `:root`:
  `--ui-bg #070707`, `--ui-surface #101010`, `--ui-surface-2 #161616`,
  `--ui-border rgba(255,255,255,.10)`, `--ui-border-strong rgba(255,255,255,.18)`,
  `--ui-text #f5f5f5`, `--ui-muted #a5a5a5`, `--ui-accent #fff`, `--ui-accent-hover #e8e8e8`,
  `--ui-radius 12px`, `--ui-radius-sm 8px`, `--ui-content 1180px`,
  gradients `--grad-surface`, `--grad-surface-raised`, `--grad-surface-hover`, `--grad-sheen`, `--grad-cta`,
  `--grad-edge`, plus `--edge-highlight` and `--ring-focus`. New UI should reuse these rather than hardcode.
- Typography tokens in `font-typography.css`: `--font-fa-text` (IRANSansX → Arial → Vazirmatn),
  `--font-fa-head` (IRANSansX/Vazirmatn Bold), `--font-latin` (Arial). Display/logo uses **Metal Mania**
  (Google Fonts, loaded in page heads). `font/` contains IRANSansX + Vazir/Vazirmatn woff2.
- Load order convention: base (`style-shop.css`/`style.css`) → page CSS → `ui-ux-overrides.css` last,
  so the overrides file always wins. Several pages also load `auth.css`/`toast.css`/`font-typography.css`.
- All Persian text blocks should be `dir="rtl"`; numerals are Persian via `toLocaleString("fa-IR")`.
- Feedback patterns: inline error boxes (`showError`), `toast.js` (global `showToast`), loading spinners,
  disabled buttons during async work, `hidden` attribute toggles for loading/content states.
- Accessibility habits already in use: `aria-label`, `aria-live` for status, `role="dialog"` for modals,
  keyboard Escape handlers, focus rings via `--ring-focus`. Keep them when editing.

---

## 12. Repository state (snapshot 2026-10-18)

- Branch: default (`master`/`main`); latest commit `809b9ef updated whole site`.
- **Dirty tree:** 53 tracked files changed (+570 / −1315), 69 entries in `git status --porcelain`,
  plus this new untracked `PROJECT_CONTEXT.md`. Most churn is CSS + `dist/` copies.
- `dist/dist.zip` is deleted in the working tree.
- Line endings: repo files are LF, Git warns they will become CRLF on checkout (Windows). Do **not**
  mass-normalize line endings — it would create a huge diff and may break hashed/generated comparisons.
- `.gitignore` is **empty**, so `dist/`, `node_modules/`, and temp dirs are not ignored. Be careful not to
  commit `.dist-stage-*`, `.dist-backup-*`, `scripts/.build-products-lock`, or `*.zip`.
- Stray 0-byte file named `git` at the repo root — harmless, ignore it.
- Before committing user changes, review `git diff` for unintended edits to `dist/` (normally regenerated).
  Do not revert the user's WIP without asking.

---

## 13. Gotchas, risks & known issues

### 13.1 High-impact traps
1. **`PUBLIC_FILES` whitelist.** A new root page/CSS/JS is invisible in `dist/` unless added to
   `scripts/build-products.mjs`. This is the #1 "my change doesn't appear" cause.
2. **`header-auth.js` rewrites the DOM.** It replaces header/footer/account drawer at runtime and injects
   CSS. Editing header markup in HTML may have no visible effect; edit the JS template instead.
3. **`local_backup.sql` is stale and internally inconsistent.** Its `profiles.role` default is `'user'`
   while its CHECK allows only `'customer'`/`'admin'`; its `orders_status_check` lacks `confirmed` and
   `delivered`, which `admin.js`/`orders.js` use. It also lacks `order_number`, postal code, receipts,
   custom orders, and blog. **Treat the live Supabase project as the schema source of truth** and use the
   `.sql` files only for the features they define.
4. **Session-bound payment resume.** `/payment` depends on `sessionStorage.lastPaymentId` /
   `lastOrderId`. Opening it in a new tab, after closing the browser, or on another device shows the
   "no payment" state. `orders-payment.js` is the recovery path (create/reuse a payment from the order).
5. **Client-computed money.** Shipping, discounts, and totals are computed in the browser and passed to
   RPCs. The RPCs must recompute from DB data; if they trust client parameters, prices can be tampered
   with. Audit `create_order_from_cart`, `create_custom_order`, `create_payment` before launch.
6. **Tax mismatch.** `settings.tax_rate = 10` but checkout sends `p_tax: 0`; totals ignore tax. Decide the
   intended policy and align client + RPC + settings.
7. **Stock reservations on cancel/reject.** Order creation is expected to reserve stock via
   `order_stock_reservations`. Cancelling or rejecting must release reservations; if the admin RPC doesn't,
   stock leaks over time. Verify `admin_update_order_status` / `admin_reject_card_payment` handle it.
8. **Custom-order uploads happen before order creation.** Designs upload right after form submit, before
   the order exists. Abandoned checkouts leave orphan files in the private bucket (no cleanup job).
9. **`dist/` is committed and stale** (51 product pages, 1 blog post vs. the live catalog). Do not treat
   generated files as source, and do not deploy without rebuilding.
10. **Two Supabase clients.** Recovery/reset use `window.supabaseClient` from `config.js`; everything else
    uses the module client. A new page must pick one consistently or its calls fail.
11. **Order status drift.** `local_backup.sql` only allows `pending/paid/processing/shipped/completed/
    cancelled/refunded`, while the UI/admin use `pending/confirmed/processing/shipped/delivered/cancelled`.
    The live DB must have been migrated; confirm before writing new status logic.
12. **Deploys don't delete stale blog directories.** `.cpanel.yaml` wipes `product/` before copying but not
    `blog/`, and `/blog/<slug>` resolves for any real directory. Delete `/home/nicher/public_html/blog`
    manually when posts are removed/unpublished. `cp -R` also leaves behind any other deleted files.

### 13.2 Medium / maintenance
- `shop.js` and `product-detail.js` each implement their own `saveCart`/localStorage logic with
  **different item shapes** (shop has no `variantId` and stores name/price/image; product detail stores
  the variant). Keep both in sync or extract a shared module.
- `cart.js` merges the guest cart only when the cart page loads. Items added as a guest on other pages
  stay in `localStorage` until then (by design, but surprising).
- Cart badge count is literal text (`CART (n)`) in some templates; updating only the `<span>` can leave
  stale numbers.
- Empty `.gitignore` + committed `dist/` + committed `dist/dist.zip` (deleted in WIP) = noisy diffs and a
  risk of committing secrets/build temp dirs. Consider ignoring `node_modules`, `.dist-*`,
  `scripts/.build-products-lock`, `*.zip`, `.env*`, and data dumps.
- `README.md` is just `# metal_shop`; this file supersedes it as documentation.
- `html lang="en"` on Persian pages hurts screen readers/SEO language signals. Changing it is a broad but
  low-risk improvement (per page; keep `dir` correct on RTL blocks).
- Inline scripts exist on `index-shop.html`, `contact.html`, blog pages, and `admin.html` (classic
  `toast.js`). No CSP is configured; adding one would require nonces/hashes.
- `check:js` doesn't cover `js/design-image.js` or `scripts/*.mjs`; run `node --check` manually on those.
- `orders.js` silently coerces unknown order statuses to `pending`, and unknown payment statuses to
  `unpaid`; new DB values look wrong until the maps are updated.
- Persian/Arabic normalization is duplicated in `shop.js`, `home-search.js`, and admin slug generation;
  keep the character maps identical.
- `product_images.storage_path` accepts relative paths and absolute URLs; the build normalizes them, but
  ad-hoc admin uploads can produce mixed formats.
- Root `sitemap.xml` is a stale 3-URL copy; only `dist/sitemap.xml` (generated) is deployed.

### 13.3 Security notes
- The anon key is public by design. Security depends entirely on RLS + `SECURITY DEFINER` RPC checks.
- Admin UI is hidden/redirected client-side, but the real gate is `is_admin()` in RLS/RPC.
- Private buckets (`payment_receipts`, `custom_order_designs`) must not be made public; previews use
  short-lived signed URLs. Never log signed URLs (they grant temporary access).
- Receipt uploads accept images only and cap at 5 MB **client-side**; enforce MIME/size server-side too.
- `.htaccess` blocks `.sql/.env/.ini/.log/.bak/.old`, but `blog_posts.sql`, `custom-orders.sql`, and
  `local_backup.sql` sit in the repo root. They are excluded from `dist/` by the whitelist — never upload
  them to `public_html`.
- The auth redirect whitelist in `auth.js` prevents open redirects; extend it carefully.
- No HSTS/`X-Content-Type-Options`/`Referrer-Policy`/`Permissions-Policy` headers are set.

---

## 14. Recipes (common changes)

**Add a new static page**
1. Create `my-page.html` (+ optional CSS/JS) at the root.
2. Add every new root file name to `PUBLIC_FILES` in `scripts/build-products.mjs`.
3. Add a clean route `RewriteRule ^my-page/?$ my-page.html [L]` to the root `.htaccess` (clean routes
   section) and a legacy `.html →` clean redirect if needed.
4. Include `header-auth.js` if the page needs the standard header/footer.
5. Run `npm.cmd run build` and verify `dist/my-page.html` exists.

**Add a DB column used by the UI**
1. Add it in Supabase (dashboard or a new `.sql` migration committed to the repo).
2. Update the `select(...)` strings and renderers in the relevant JS (and admin forms).
3. If it affects SEO, update the `build-products.mjs` / `build-blog.mjs` selects + generated markup.
4. If it affects ordering/pricing, update the RPCs too — never compute money only on the client.

**Add an RPC**
1. Create it `SECURITY DEFINER` with `SET search_path = public`, validating `auth.uid()` / `is_admin()`.
2. Grant execute only to `authenticated` (or `anon` only for genuinely public reads).
3. Call it via `supabase.rpc("name", { p_... })`; handle `{ error }` with a Persian message.
4. Exercise it in the SQL editor (as a normal user and as admin) and document it here.

**Update product page SEO**
- Edit `build-products.mjs` (`metadata`, JSON-LD, `renderSitemap`) and/or `product-detail.html`, then
  rebuild. `tests/build-products.test.mjs` asserts escaping/JSON-LD/sitemap behavior — update tests too.

**Change theme colors**
- Prefer editing `--ui-*` tokens in `ui-ux-overrides.css`. Avoid hardcoded hex in page CSS; if unavoidable,
  check both `style.css` (home) and `style-shop.css` (shop).

**Debug "my change isn't on the site"**
1. Is the file in `PUBLIC_FILES` (root) or under `js/`, `Images/`, `font/`?
2. Did you rebuild, and is the file present in `dist/`?
3. Is it cached by a CDN/proxy/service worker? (`.htaccess` sets `no-cache` for html/css/js.)
4. Did `header-auth.js` overwrite the markup?
5. Is `dist/.htaccess` the generated one (contains product rules)?

---

## 15. Open questions / recommended next steps

1. **Reconcile the live schema with the SQL files.** Export the current Supabase schema and commit it as
   `schema.sql`. The dump in the repo is not trustworthy.
2. **Fix the `profiles.role` default/CHECK mismatch** if it still exists live (signup could fail).
3. **Verify server-side validation** of shipping/discount/total in the order RPCs; add checks if missing.
4. **Implement or verify stock release** on cancel/reject.
5. **Add `.gitignore`** entries and decide whether `dist/` should stay committed.
6. **Add browser-level smoke tests** (e.g. Playwright) for cart → checkout → payment and admin approval.
7. **Add security headers** (HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) and
   consider a CSP.
8. **Remove dead files** (0-byte `git`, no-op `products.js`, duplicate root `sitemap.xml`) after confirming
   they are unused.
9. **Update this document** whenever routes, RPCs, tables, build behavior, or conventions change.

---

## 16. Quick reference

| Thing | Value |
|---|---|
| Production site | `https://nicherz.ir` (non-www canonical) |
| Supabase URL | `https://upuqgnysdzqlxpfehqhp.supabase.co` |
| Publishable key | `sb_publishable_6LUu00I0Jyqvufr7RC9Llg_asKqCMTF` |
| Deploy path | `/home/nicher/public_html` (cPanel user `nicher`) |
| Build | `npm.cmd run build` = products then blog |
| Tests | `npm.cmd test` |
| Syntax check | `npm.cmd run check:js` |
| Product page output | `dist/product/<sha256(slug)>.html` |
| Blog output | `dist/blog/index.html`, `dist/blog/<slug>/index.html` |
| Cart storage | `localStorage["cart"]` (guest) / `carts` + `cart_items` (user) |
| Promo storage | `sessionStorage["appliedPromo"]` |
| Checkout handoff | `sessionStorage["lastOrderId"]`, `["lastOrderNumber"]`, `["lastPaymentId"]` |
| Custom draft | `sessionStorage["pendingCustomOrder"]` |
| Shipping | Tehran 150,000 / other 250,000 (client constant) |
| Custom prices | plaque 380,000 / album 550,000 (DB catalog authoritative) |
| Admin check | `profiles.role === "admin"` + `is_admin()` in RLS/RPC |
| Order statuses | pending / confirmed / processing / shipped / delivered / cancelled |
| Payment (order) | unpaid / pending / paid / failed / refunded |
| Payment (row) | pending / paid / failed / cancelled / refunded |
| Private buckets | `payment_receipts`, `custom_order_designs` |
| Public buckets | `product_image` (legacy alias `product-images`), `blog_images` |

<!-- END OF FILE -->

