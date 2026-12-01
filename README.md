# NICHERZ

فروشگاه فارسی آلبوم فیزیکی متال و راک — `https://nicherz.ir`

Static HTML/CSS/vanilla-JS storefront with Supabase (Auth, Postgres/PostgREST, Storage) and a Node build step that pre-renders SEO product and blog pages into `dist/`.

## Build

```powershell
node scripts/build-products.mjs
node scripts/build-blog.mjs
```

Products must build before blog because the blog step merges URLs into the generated sitemap. Deploy only the contents of `dist/`.

## Test

```powershell
node --test "tests/*.test.mjs"
```

## One-time Supabase migration

Run `album-metadata.sql` in the Supabase SQL editor before using the admin album bulk import. It adds `release_year`, `format`, `condition`, `tracklist`, and `label` to `public.products`.

## Notes

- The catalog source of truth is `data/albums.json`; the build also reads live price, stock, and image data from Supabase.
- Albums are new high-quality physical pressings, not original first-press copies. Do not claim «اورجینال».
- Header and footer are injected at build time by `scripts/shell.mjs`. `header-auth.js` only updates auth links and the cart counter.
- Header search uses the generated `search-index.json`; the shop filters the pre-rendered grid client-side.
- See `PROJECT_CONTEXT.md` for architecture, routes, schema notes, and deployment details.
