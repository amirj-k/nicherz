#!/usr/bin/env node
import * as fs from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  esc,
  text,
  json,
  slugify,
  faNumber,
  formatPrice,
  imageVariant,
  renderAlbumCard,
  renderAlbumGrid,
  renderBreadcrumbs,
  renderFooter,
  renderHeader,
  renderPage,
  replaceMarker,
  replaceShell,
  genreSlug,
  genreLabel
} from "./shell.mjs";

export { formatPrice };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_URL = "https://nicherz.ir";
const DEFAULTS = {
  supabaseUrl: "https://upuqgnysdzqlxpfehqhp.supabase.co",
  publishableKey: "sb_publishable_6LUu00I0Jyqvufr7RC9Llg_asKqCMTF",
  bucket: "product_image"
};

/* Source files copied verbatim into dist (after the shell rewrite). */
const PUBLIC_FILES = new Set([
  "404.html", "account.html", "admin.html", "cart.html", "checkout.html", "contact.html",
  "index.html", "index-shop.html", "login.html", "orders.html", "payment.html",
  "product-detail.html", "recovery.html", "register.html", "reset-password.html",
  "account.css", "admin-blog.css", "admin-custom-orders.css", "admin-payment.css", "admin-products.css", "admin.css", "auth.css",
  "cart.css", "blog.css", "checkout.css", "font-typography.css", "home.css", "index-header-fix.css", "manual-payment.css",
  "nicherz.css",
  "orders-payment.css", "orders.css", "password-reset.css", "payment.css",
  "product-detail.css", "style-shop.css", "style.css", "toast.css", "ui-ux-overrides.css",
  "account.js", "admin-blog.js", "admin-custom-orders.js", "admin-products.js", "admin.js", "auth.js", "cart.js", "checkout.js",
  "config.js", "custom-order.js", "header-auth.js", "header-search.js", "home-search.js", "home.js", "orders-custom.js", "orders-payment.js", "orders.js", "payment.js",
  "product-detail.js", "products.js", "recovery.js", "reset-password.js", "script.js",
  "shop.js", "toast.js", ".htaccess", "robots.txt"
]);

const SELECT_BASE = "id,name,slug,description,type,material,price,is_active,updated_at,band_id,bands(id,name,slug,genre),categories(name,slug),product_variants(id,size,sku,stock,price),product_images(storage_path,alt_text,is_primary,sort_order)";
const SELECT_META = `${SELECT_BASE},release_year,format,condition,tracklist,label`;
const regexEscape = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const productUrl = slug => `${SITE_URL}/product/${encodeURIComponent(slug)}`;
const artistUrl = slug => `${SITE_URL}/artist/${encodeURIComponent(slug)}`;
const genreUrl = slug => `${SITE_URL}/genre/${encodeURIComponent(slug)}`;

/* =========================================================
   VALIDATION
   ========================================================= */

export function validateSlug(slug) {
  if (typeof slug !== "string" || !/^[\p{L}\p{N}][\p{L}\p{N}\p{M}_\-\u200c]*$/u.test(slug) || Buffer.byteLength(slug) > 200) {
    throw new Error(`Invalid product slug: ${JSON.stringify(slug)}`);
  }
  return slug;
}

function validateId(id) {
  if ((typeof id !== "string" && typeof id !== "number") || !/^[1-9][0-9]*$/.test(String(id)) || (typeof id === "number" && !Number.isSafeInteger(id))) {
    throw new Error("Invalid product id");
  }
  return String(id);
}

export function outputFilename(slug) {
  return `${createHash("sha256").update(validateSlug(slug)).digest("hex")}.html`;
}

export function validateCatalog(products) {
  const slugs = new Set();
  const ids = new Set();
  for (const product of products) {
    const key = validateSlug(product.slug).normalize("NFC").toLowerCase();
    const id = validateId(product.id);
    if (slugs.has(key) || ids.has(id)) throw new Error("Duplicate product slug or id");
    if (/^id-[1-9][0-9]*$/.test(product.slug) && product.slug !== `id-${id}`) throw new Error("Slug conflicts with legacy id route");
    slugs.add(key);
    ids.add(id);
  }
  return products;
}

/* =========================================================
   IMAGE
   ========================================================= */

export function resolveImage(value, options = {}) {
  const { supabaseUrl, bucket } = { ...DEFAULTS, ...options };
  let raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^(?:https?:)?\/\//i.test(raw)) {
    const url = new URL(raw.startsWith("//") ? `https:${raw}` : raw);
    if (url.username || url.password) return "";
    const localHost = /^(localhost|127\.[\d.]+|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+|\[::1\])$/i.test(url.hostname);
    const knownHost = localHost || url.origin === new URL(supabaseUrl).origin || /\.supabase\.(co|in)$/i.test(url.hostname);
    if (!knownHost) return url.href;
    const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/i);
    if (!match || !new Set([bucket, "product_image", "product-images"]).has(match[1])) {
      return !localHost && /^\/storage\/v1\/object\/public\//i.test(url.pathname) ? url.href : "";
    }
    raw = match[2];
  } else {
    if (/^[a-z][a-z\d+.-]*:/i.test(raw)) return "";
    raw = raw.replace(/^\/+/, "").replace(/^storage\/v1\/object\/(?:public|sign|authenticated)\//i, "");
    for (const prefix of new Set([bucket, "product_image", "product-images"])) {
      if (raw.startsWith(`${prefix}/`)) {
        raw = raw.slice(prefix.length + 1);
        break;
      }
    }
  }
  try {
    const parts = raw.split("/").map(part => decodeURIComponent(part));
    if (parts.some(part => !part || part === "." || part === ".." || /[\\/\x00-\x1f]/.test(part))) return "";
    return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${encodeURIComponent(bucket)}/${parts.map(encodeURIComponent).join("/")}`;
  } catch {
    return "";
  }
}

/* =========================================================
   NORMALIZE
   ========================================================= */

export function normalizeProduct(row, options = {}) {
  if (row?.is_active !== true) throw new Error("Catalog contains a non-public product");
  const variants = Array.isArray(row.product_variants) ? row.product_variants : [];
  const images = [...(Array.isArray(row.product_images) ? row.product_images : [])].sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
  const image = images.find(item => item.is_primary) || images[0];
  const category = Array.isArray(row.categories) ? row.categories[0] : row.categories;
  const band = Array.isArray(row.bands) ? row.bands[0] : row.bands;
  const stock = variants.reduce((sum, variant) => sum + Math.max(0, Number(variant.stock) || 0), 0);
  return {
    id: validateId(row.id),
    slug: validateSlug(row.slug),
    name: text(row.name) || `آلبوم ${row.id}`,
    description: text(row.description),
    type: text(row.type),
    material: text(row.material),
    categoryName: text(category?.name),
    price: row.price,
    stock,
    variants: variants.map(variant => ({
      id: variant.id ?? null,
      size: text(variant.size) || "One Size",
      sku: variant.sku ?? null,
      stock: Math.max(0, Number(variant.stock) || 0),
      price: variant.price ?? null
    })),
    image: resolveImage(image?.storage_path, options),
    imageAlt: text(image?.alt_text) || text(row.name),
    updatedAt: row.updated_at,
    bandId: row.band_id ?? null,
    bandName: text(band?.name),
    bandSlug: text(band?.slug),
    bandGenre: text(band?.genre),
    metaReady: Object.hasOwn(row, "release_year"),
    releaseYear: row.release_year ?? null,
    format: text(row.format) || "",
    condition: text(row.condition) || "",
    tracklist: text(row.tracklist) || "",
    label: text(row.label) || ""
  };
}

/* =========================================================
   FETCH (PostgREST, publishable key only)
   ========================================================= */

async function fetchPage({ url, publishableKey, fetchImpl, timeoutMs }) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetchImpl(url, { headers: { apikey: publishableKey, Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) {
          const error = new Error(`Supabase request failed (${response.status})`);
          error.status = response.status;
          throw error;
        }
        const body = await response.json();
        if (!Array.isArray(body)) throw new Error("Expected a public catalog array");
        return body;
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("Public catalog request timed out"));
        }, timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchProducts(options = {}) {
  const { supabaseUrl, publishableKey, fetchImpl = globalThis.fetch, timeoutMs = 15000, pageSize = 500, maxPages = 10000 } = { ...DEFAULTS, ...options };
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) throw new Error("A publishable Supabase key is required");
  if (!Number.isInteger(pageSize) || pageSize < 1 || !Number.isFinite(timeoutMs) || timeoutMs < 1) throw new Error("Invalid pagination or timeout settings");

  const makeUrl = (select, offset, limit) => {
    const url = new URL(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/products`);
    url.search = new URLSearchParams({ select, is_active: "eq.true", order: "id.asc", limit: String(limit), offset: String(offset) });
    return url;
  };

  let select = SELECT_META;
  try {
    await fetchPage({ url: makeUrl(SELECT_META, 0, 1), publishableKey, fetchImpl, timeoutMs });
  } catch (error) {
    if (error?.status !== 400) throw error;
    select = SELECT_BASE;
  }

  const products = [];
  let offset = 0;
  for (let page = 0; page < maxPages; page++) {
    const rows = await fetchPage({ url: makeUrl(select, offset, pageSize), publishableKey, fetchImpl, timeoutMs });
    if (!rows.length) return validateCatalog(products);
    products.push(...rows.map(row => normalizeProduct(row, options)));
    validateCatalog(products);
    offset += rows.length;
    if (rows.length < pageSize) return validateCatalog(products);
  }
  throw new Error("Public catalog pagination limit reached");
}

/* =========================================================
   ALBUM METADATA (data/albums.json)
   ========================================================= */

export async function loadAlbums(io = fs, path = join(ROOT, "data", "albums.json")) {
  let raw;
  try {
    raw = await io.readFile(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { list: [], byId: new Map(), bySlug: new Map() };
    throw error;
  }
  const parsed = JSON.parse(raw);
  const list = Array.isArray(parsed?.albums) ? parsed.albums : [];
  const byId = new Map();
  const bySlug = new Map();
  for (const album of list) {
    const id = Number(album.id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    if (!album.album || !album.artist) continue;
    byId.set(id, album);
    bySlug.set(validateSlug(album.slug), album);
  }
  return { list, byId, bySlug };
}

function parseName(name) {
  const raw = text(name);
  const index = raw.indexOf("|");
  if (index === -1) return { album: raw, artist: "" };
  return { album: raw.slice(0, index).trim(), artist: raw.slice(index + 1).trim() };
}

export function applyAlbumMeta(product, album) {
  if (!album) {
    const parsed = parseName(product.name);
    const artist = product.bandName || parsed.artist || "هنرمند";
    const albumTitle = product.bandName && parsed.album ? parsed.album : parsed.album || product.name;
    return {
      ...product,
      albumTitle,
      artistName: artist,
      artistSlug: product.bandSlug || slugify(artist),
      releaseYear: product.releaseYear ?? null,
      genre: product.genre || product.bandGenre || "",
      genreFa: genreLabel(product.genre || product.bandGenre, ""),
      label: product.label || "",
      format: product.format || "CD",
      condition: product.condition || "نو و باکیفیت",
      tracklist: product.tracklist || "",
      featured: false,
      metaReady: product.metaReady
    };
  }
  const artist = album.artist;
  const albumTitle = album.album;
  const releaseYear = product.metaReady && product.releaseYear != null ? product.releaseYear : (album.year ?? null);
  const genre = product.metaReady && product.genre ? product.genre : (album.genre || product.bandGenre || "");
  const genreFa = product.metaReady && product.genre ? (album.genreFa || genreLabel(genre)) : (album.genreFa || genreLabel(genre));
  return {
    ...product,
    slug: product.metaReady ? product.slug : validateSlug(album.slug || product.slug),
    name: `${artist} — ${albumTitle}`,
    albumTitle,
    artistName: artist,
    artistSlug: album.artistSlug || slugify(artist),
    releaseYear,
    genre,
    genreFa,
    label: product.metaReady && product.label ? product.label : (album.label || ""),
    format: product.metaReady && product.format ? product.format : (album.format || "CD"),
    condition: product.metaReady && product.condition ? product.condition : (album.condition || "نو و باکیفیت"),
    tracklist: product.metaReady && product.tracklist ? product.tracklist : (album.tracklist || ""),
    description: product.description || album.description || "",
    featured: Boolean(album.featured),
    metaReady: product.metaReady
  };
}

export function mergeCatalog(products, albums) {
  return products.map(product => applyAlbumMeta(product, albums.byId.get(Number(product.id))));
}

/* =========================================================
   SEO / SCHEMA
   ========================================================= */

export function purchaseLabel(product) {
  const type = text(product?.type).toLowerCase();
  const category = text(product?.categoryName).toLowerCase();
  return type === "album" || type === "albums" || type === "آلبوم" || category === "albums" || category === "آلبوم"
    ? "خرید آلبوم"
    : "خرید";
}

export function seoFor(product) {
  const artist = product.artistName || product.bandName || "";
  const album = product.albumTitle || product.name;
  const year = product.releaseYear ? ` (${product.releaseYear})` : "";
  const title = `${purchaseLabel(product)} ${album} از ${artist}${year} | NICHERZ`;
  const description = product.description
    ? `${album} از ${artist}؛ ${text(product.description).slice(0, 150)}`
    : `خرید آلبوم ${album} از ${artist}${year}؛ نسخه فیزیکی ${product.format || "CD"}، ${product.condition || "نو و باکیفیت"}. عکس واقعی، قیمت روشن و ارسال از تهران با بسته‌بندی محافظ.`;
  return { title, description: text(description), url: productUrl(product.slug) };
}

export function offerFor(product, url) {
  const price = Number(product?.price);
  if (!Number.isFinite(price) || price < 0) return null;
  return {
    "@type": "Offer",
    url,
    priceCurrency: "IRR",
    price: String(Math.round(price * 10)),
    priceValidUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    itemCondition: "https://schema.org/NewCondition",
    availability: Number(product?.stock) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    seller: { "@type": "Organization", name: "NICHERZ", url: SITE_URL }
  };
}

function productSchema(product, description) {
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${product.albumTitle || product.name} — ${product.artistName || ""}`.trim(),
    description,
    url: productUrl(product.slug),
    brand: { "@type": "Brand", name: product.artistName || "NICHERZ" },
    category: "آلبوم موسیقی"
  };
  if (product.image) data.image = [imageVariant(product.image, 1200)];
  if (product.releaseYear) data.releaseDate = String(product.releaseYear);
  const offer = offerFor(product, productUrl(product.slug));
  if (offer) data.offers = offer;
  return data;
}

function musicAlbumSchema(product) {
  const tracks = splitTracks(product.tracklist);
  const data = {
    "@context": "https://schema.org",
    "@type": "MusicAlbum",
    name: product.albumTitle || product.name,
    byArtist: { "@type": "MusicGroup", name: product.artistName || "", url: product.artistSlug ? artistUrl(product.artistSlug) : undefined },
    albumProductionType: "https://schema.org/StudioAlbum",
    albumReleaseType: "https://schema.org/AlbumRelease",
    url: productUrl(product.slug)
  };
  if (product.releaseYear) data.datePublished = String(product.releaseYear);
  if (product.genre) data.genre = product.genre;
  if (product.label) data.recordLabel = { "@type": "Organization", name: product.label };
  if (product.image) data.image = imageVariant(product.image, 1200);
  if (tracks.length) {
    data.numTracks = tracks.length;
    data.track = tracks.map((track, index) => ({
      "@type": "MusicRecording",
      name: track,
      position: index + 1
    }));
  }
  return data;
}

function breadcrumbSchema(items) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url
    }))
  };
}

function itemListSchema(name, url, products) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    url,
    numberOfItems: products.length,
    itemListElement: products.slice(0, 50).map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: productUrl(product.slug),
      name: `${product.albumTitle || product.name} — ${product.artistName || ""}`.trim()
    }))
  };
}

/* =========================================================
   HELPERS
   ========================================================= */

export function splitTracks(value) {
  return String(value ?? "")
    .split(/\r?\n/)
    .map(line => line.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean);
}

function ledeFor(description) {
  const raw = text(description);
  if (!raw) return "";
  const sentence = raw.split(/(?<=[.!؟])\s/)[0];
  return sentence.length > 220 ? `${sentence.slice(0, 217).trimEnd()}…` : sentence;
}

function artistGroups(products) {
  const map = new Map();
  for (const product of products) {
    const slug = product.artistSlug || slugify(product.artistName || "");
    if (!slug) continue;
    if (!map.has(slug)) map.set(slug, { slug, name: product.artistName || slug, items: [], genres: new Set() });
    const group = map.get(slug);
    group.items.push(product);
    if (product.genreFa || product.genre) group.genres.add(product.genreFa || product.genre);
  }
  return [...map.values()]
    .map(group => ({ ...group, genres: [...group.genres], items: group.items.sort((a, b) => (b.releaseYear || 0) - (a.releaseYear || 0)) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
}

function genreGroups(products) {
  const map = new Map();
  for (const product of products) {
    const name = product.genre || "Other";
    const slug = genreSlug(name);
    if (!map.has(slug)) map.set(slug, { slug, name, label: product.genreFa || genreLabel(name), items: [], artists: new Set() });
    const group = map.get(slug);
    group.items.push(product);
    if (product.artistName) group.artists.add(product.artistName);
  }
  return [...map.values()]
    .map(group => ({ ...group, artists: [...group.artists].sort(), items: group.items.sort((a, b) => (a.artistName || "").localeCompare(b.artistName || "", "en")) }))
    .sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, "en"));
}

function relatedFor(product, products, limit = 4) {
  const pool = products.filter(item => item.id !== product.id);
  const sameArtist = pool.filter(item => item.artistSlug === product.artistSlug);
  const sameGenre = pool.filter(item => item.genre === product.genre && item.artistSlug !== product.artistSlug);
  const rest = pool.filter(item => item.artistSlug !== product.artistSlug && item.genre !== product.genre);
  return [...sameArtist, ...sameGenre, ...rest].slice(0, limit);
}

function byYearDesc(a, b) {
  return (b.releaseYear || 0) - (a.releaseYear || 0) || (a.artistName || "").localeCompare(b.artistName || "", "en");
}

function albumCard(product, options = {}) {
  return renderAlbumCard(product, options);
}

/* =========================================================
   PRODUCT PAGE
   ========================================================= */

export function renderProductPage(product, template, options = {}) {
  const { related = [], albums = null } = options;
  const id = validateId(product.id);
  const { title, description, url } = seoFor(product);
  const tracks = splitTracks(product.tracklist);
  const album = product.albumTitle || product.name;
  const artist = product.artistName || product.bandName || "";
  const genre = product.genreFa || product.genre || "";
  const stock = Math.max(0, Number(product.stock) || 0);
  const price = formatPrice(product.price);
  const lede = ledeFor(product.description);
  const image = product.image ? imageVariant(product.image, 1000) : "";
  const imageAlt = product.imageAlt || `${album} — ${artist}`;
  const snapshot = {
    id: Number(id),
    slug: product.slug,
    name: product.name,
    album,
    artist,
    price: product.price,
    image: product.image,
    stock,
    variants: product.variants || []
  };

  const breadcrumbs = [
    { name: "خانه", url: `${SITE_URL}/` },
    { name: "آلبوم‌ها", url: `${SITE_URL}/shop` },
    ...(product.artistSlug ? [{ name: artist, url: artistUrl(product.artistSlug) }] : []),
    { name: album, url }
  ];

  const head = `<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${esc(url)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="product">
<meta property="og:url" content="${esc(url)}">
<meta property="og:locale" content="fa_IR">
<meta property="og:site_name" content="NICHERZ">
<meta property="product:price:amount" content="${esc(String(Math.round(Number(product.price || 0) * 10)))}">
<meta property="product:price:currency" content="IRR">
<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
${image ? `<meta property="og:image" content="${esc(image)}">\n<meta name="twitter:image" content="${esc(image)}">` : ""}
${image ? `<link rel="preload" as="image" href="${esc(image)}" fetchpriority="high">` : ""}
<script type="application/ld+json">${json(productSchema(product, description))}</script>
<script type="application/ld+json">${json(musicAlbumSchema(product))}</script>
<script type="application/ld+json">${json(breadcrumbSchema(breadcrumbs))}</script>`;

  const relatedCards = related.length
    ? related.map((item, index) => renderAlbumCard(item, { index })).join("\n")
    : `<p class="empty-state">آلبوم مشابهی پیدا نشد.</p>`;

  const specs = [
    ["فرمت", product.format || "CD"],
    ["وضعیت", product.condition || "نو و باکیفیت"],
    ["ناشر", product.label || "—"],
    ["سال انتشار", product.releaseYear ? faNumber(product.releaseYear) : "—"],
    ["هنرمند", artist || "—"],
    ["ژانر", genre || "—"]
  ].map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("\n");

  const main = `<main class="pdp wrap">
  ${renderBreadcrumbs([
    { href: "/", label: "خانه" },
    { href: "/shop", label: "آلبوم‌ها" },
    { label: album }
  ])}

  <section class="pdp__grid">
    <figure class="pdp__media">
      <img id="productImage" src="${esc(image || "/Images/logo.webp")}" alt="${esc(imageAlt)}" width="1000" height="1000" loading="eager" fetchpriority="high" decoding="async">
    </figure>

    <div class="pdp__info">
      <p class="pdp__kicker">
        ${product.artistSlug ? `<a href="/artist/${esc(product.artistSlug)}" id="productBand">${esc(artist)}</a>` : `<span id="productBand">${esc(artist)}</span>`}
        <span aria-hidden="true">·</span>
        <span id="productYear">${product.releaseYear ? faNumber(product.releaseYear) : "—"}</span>
        <span aria-hidden="true">·</span>
        <span id="productGenre">${esc(genre || "—")}</span>
      </p>

      <h1 id="productName">${esc(album)}</h1>
      <p class="pdp__artist" id="productArtistName">${esc(artist)}</p>

      <p class="pdp__lede" id="productDescription">${esc(lede || "نسخه فیزیکی این آلبوم با کیفیت مناسب و بسته‌بندی محافظ ارائه می‌شود.")}</p>

      <div class="pdp__buy">
        <div class="pdp__price-row">
          <span class="pdp__price"><span id="productPrice">${esc(price)}</span></span>
          <span class="pdp__stock${stock > 0 ? "" : " is-out"}" id="productStock">${stock > 0 ? `موجود (${faNumber(stock)})` : "ناموجود"}</span>
        </div>

        <div class="pdp__controls">
          <div class="qty" aria-label="تعداد">
            <button class="qty-btn" id="qtyDecrease" type="button" aria-label="کاهش تعداد">−</button>
            <input type="number" id="qtyInput" class="qty-input" value="1" min="1" max="${stock || 1}" inputmode="numeric" aria-label="تعداد">
            <button class="qty-btn" id="qtyIncrease" type="button" aria-label="افزایش تعداد">+</button>
          </div>
          <button id="addToCartBtn" class="btn btn--solid pdp__add" type="button"${stock > 0 ? "" : " disabled"}>${stock > 0 ? "افزودن به سبد" : "ناموجود"}</button>
        </div>

        <p class="pdp__note">نسخه فیزیکی نو و باکیفیت؛ اورجینال نیست. عکس محصول واقعی است. ارسال از تهران با بسته‌بندی محافظ.</p>
      </div>

      <dl class="pdp__specs" id="productSpecs">
${specs}
      </dl>
    </div>
  </section>

  <div class="pdp__sections">
    <section class="pdp-section" id="productAbout">
      <h2>درباره این آلبوم</h2>
      <div id="productAboutBody">
        <p>${esc(product.description || `${album} از ${artist}؛ نسخه فیزیکی ${product.format || "CD"} با کیفیت مناسب و بسته‌بندی محافظ.`)}</p>
      </div>
    </section>

    ${tracks.length ? `<section class="pdp-section" id="productTracklistSection">
      <h2>ترک‌لیست</h2>
      <ol class="tracklist" id="productTracklist">
${tracks.map((track, index) => `        <li><span>${faNumber(index + 1)}</span>${esc(track)}</li>`).join("\n")}
      </ol>
    </section>` : ""}

    <section class="pdp-section">
      <h2>ارسال و بسته‌بندی</h2>
      <p>سفارش‌ها از تهران ارسال می‌شوند. هزینه ارسال تهران ۱۵۰٬۰۰۰ تومان و شهرستان ۲۵۰٬۰۰۰ تومان است. هر آلبوم داخل بسته‌بندی محافظ و لایه ضدضربه ارسال می‌شود تا قاب و دیسک سالم به دستتان برسد.</p>
    </section>

    <section class="pdp-section" id="productArtistSection">
      <h2>درباره هنرمند</h2>
      <div class="artist-box">
        <span class="artist-box__mark" id="productArtistMark" aria-hidden="true">${esc((artist || "N").slice(0, 1).toUpperCase())}</span>
        <div>
          <h3 id="productArtistTitle">${esc(artist)}</h3>
          <p id="productArtistMeta">${esc([product.genreFa || product.genre, product.releaseYear ? `آلبوم ${album}، ${faNumber(product.releaseYear)}` : `آلبوم ${album}`].filter(Boolean).join(" · "))}</p>
        </div>
        ${product.artistSlug ? `<a id="productArtistLink" href="/artist/${esc(product.artistSlug)}">همه آلبوم‌های ${esc(artist)}</a>` : `<a id="productArtistLink" href="/artists">همه هنرمندان</a>`}
      </div>
    </section>

    <section class="pdp-section pdp__related" aria-labelledby="relatedTitle">
      <h2 id="relatedTitle">آلبوم‌های مشابه</h2>
      <div class="album-grid" id="relatedProductsGrid">
${relatedCards}
      </div>
    </section>
  </div>

  <script id="productSnapshot" type="application/json">${json(snapshot)}</script>
</main>`;

  let html = String(template);
  html = html
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\b[^>]*name=["']description["'][^>]*>/gi, "")
    .replace(/<meta\b[^>]*name=["']robots["'][^>]*>/gi, "")
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, "")
    .replace(/<meta\b[^>]*property=["']og:[^"']+["'][^>]*>/gi, "");
  html = html.replace(/<body\b[^>]*>/i, `<body data-product-id="${id}" data-product-slug="${esc(product.slug)}">`);
  html = replaceMarker(html, "HEAD_META", head);
  html = replaceMarker(html, "SITE_HEADER", renderHeader({ active: "shop" }));
  html = replaceMarker(html, "PRODUCT_MAIN", main);
  html = replaceMarker(html, "SITE_FOOTER", renderFooter());
  return html;
}

/* =========================================================
   SITEMAP + ROUTING
   ========================================================= */

export function searchIndexFor(products) {
  return products.map(product => {
    const title = product.albumTitle || product.name;
    const artist = product.artistName || product.bandName || "";
    return {
      id: product.id,
      title,
      artist,
      slug: product.slug,
      year: product.releaseYear || null,
      genre: product.genreFa || product.genre || "",
      genreEn: product.genre || "",
      label: product.label || "",
      image: product.image || "",
      price: Number.isFinite(Number(product.price)) ? Number(product.price) : null,
      stock: Number(product.stock) || 0,
      search: [title, artist, product.releaseYear, product.genreFa, product.genre, product.label].filter(Boolean).join(" ")
    };
  });
}

export function renderSitemap(products, extras = {}) {
  const urls = new Set(["/", "/shop", "/artists", "/genres", "/about", "/shipping", "/returns", "/faq", "/custom-order", "/contact"]);
  for (const product of products) {
    const date = product.updatedAt;
    const valid = typeof date === "string" && /^\d{4}-\d\d-\d\d(?:T| )\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d(?::?\d\d)?)$/.test(date) && Number.isFinite(Date.parse(date));
    urls.add(`/product/${encodeURIComponent(product.slug)}|${valid ? new Date(date).toISOString() : ""}`);
  }
  const artists = extras.artists || artistGroups(products);
  const genres = extras.genres || genreGroups(products);
  for (const artist of artists) urls.add(`/artist/${encodeURIComponent(artist.slug)}`);
  for (const genre of genres) urls.add(`/genre/${encodeURIComponent(genre.slug)}`);
  const lines = [...urls].map(entry => {
    const [path, lastmod] = entry.split("|");
    return `<url><loc>${esc(`${SITE_URL}${path}`)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join("\n")}\n</urlset>\n`;
}

export function mergeHistory(history, products) {
  if (!history || typeof history !== "object" || Array.isArray(history)) throw new Error("Invalid slug history");
  const next = Object.create(null);
  for (const [slug, id] of Object.entries(history)) {
    next[validateSlug(slug)] = validateId(id);
    if (/^id-[1-9][0-9]*$/.test(slug) && slug !== `id-${id}`) throw new Error("Historical slug conflicts with legacy id route");
  }
  for (const product of validateCatalog(products)) {
    if (Object.hasOwn(next, product.slug) && next[product.slug] !== String(product.id)) throw new Error("Historical slug belongs to another product");
    next[product.slug] = String(product.id);
  }
  const keys = new Set();
  for (const slug of Object.keys(next)) {
    const key = slug.normalize("NFC").toLowerCase();
    if (keys.has(key)) throw new Error("Colliding historical slugs");
    keys.add(key);
  }
  return next;
}

export function renderHtaccess(source, products, history) {
  if (!/^RewriteEngine\s+On\s*$/im.test(source)) throw new Error("Root routing requires RewriteEngine On");
  const active = new Map(products.map(product => [String(product.id), product]));
  const rules = [];
  for (const product of products) {
    const id = regexEscape(validateId(product.id));
    const target = productUrl(product.slug);
    rules.push(`RewriteCond %{QUERY_STRING} (?:^|&)id=0*${id}(?:&|$) [NC]`, `RewriteRule ^(?:product(?:-detail)?(?:\\.html)?)/?$ ${target} [R=301,L,NE,QSD]`);
    if (product.slug !== `id-${product.id}`) rules.push(`RewriteRule ^product/id-${id}(?:\\.html)?/?$ ${target} [R=301,L,NE,QSD]`);
  }
  for (const [slug, id] of Object.entries(history)) {
    const product = active.get(String(id));
    if (!product) rules.push(`RewriteRule ^product/${regexEscape(slug)}(?:\\.html)?/?$ - [R=404,L]`);
    else if (slug !== product.slug) rules.push(`RewriteRule ^product/${regexEscape(slug)}(?:\\.html)?/?$ ${productUrl(product.slug)} [R=301,L,NE,QSD]`);
  }
  for (const product of products) {
    const slug = regexEscape(product.slug);
    const target = productUrl(product.slug);
    rules.push(`RewriteRule ^product/${slug}/$ ${target} [R=301,L,NE]`);
    rules.push(`RewriteCond %{HTTPS} on`, `RewriteCond %{HTTP_HOST} ^nicherz\\.ir$ [NC]`);
    rules.push(`RewriteRule ^product/${slug}$ product/${outputFilename(product.slug)} [END]`);
  }
  return source.replace(/^RewriteEngine\s+On[^\S\r\n]*$/im, match => `${match}\n${rules.join("\n")}\n`);
}

/* =========================================================
   PAGE BUILDERS
   ========================================================= */

function homePage(products) {
  const featured = products.filter(product => product.featured).slice(0, 8);
  const gridProducts = featured.length ? featured : products.slice(0, 8);
  const hero = gridProducts[0];
  const genres = genreGroups(products).slice(0, 8);
  const artists = artistGroups(products).slice(0, 10);
  const title = "خرید آلبوم فیزیکی متال و راک | NICHERZ";
  const description = "آلبوم فیزیکی متال، راک و گرانج را از NICHERZ بخرید؛ نسخه‌های نو و باکیفیت با عکس واقعی، قیمت روشن و ارسال از تهران.";
  const heroImage = hero?.image ? imageVariant(hero.image, 1000) : "/Images/logo.webp";
  const genreCards = genres.map(genre => `<a class="genre-card" href="/genre/${esc(genre.slug)}">
  <strong>${esc(genre.label)}</strong>
  <span>${faNumber(genre.items.length)} آلبوم</span>
</a>`).join("\n");
  const artistChips = artists.map(artist => `<a class="artist-chip" href="/artist/${esc(artist.slug)}">
  <span class="artist-chip__mark" aria-hidden="true">${esc((artist.name || "N").slice(0, 1).toUpperCase())}</span>
  <span><strong>${esc(artist.name)}</strong><span>${faNumber(artist.items.length)} آلبوم</span></span>
</a>`).join("\n");

  const main = `<main>
  <section class="home-hero wrap">
    <div class="home-hero__grid">
      <div>
        <p class="kicker">فروشگاه آلبوم فیزیکی</p>
        <h1>آلبوم‌هایی که باید <em>داشته باشی</em>، نه فقط استریم کنی.</h1>
        <p class="home-hero__lead">NICHERZ آلبوم‌های فیزیکی متال و راک را با نسخه‌های نو و باکیفیت، عکس واقعی و قیمت روشن می‌فروشد. از ترش کلاسیک تا گرانج سیاتل و نیو متال؛ انتخاب کن، بخر و روی قفسه‌ات بگذار.</p>
        <div class="home-hero__actions">
          <a class="btn btn--solid" href="/shop">خرید آلبوم‌ها</a>
          <a class="btn" href="/artists">دیدن هنرمندان</a>
        </div>
        <div class="home-hero__proof">
          <span><strong>${faNumber(products.length)}</strong> آلبوم موجود</span>
          <span><strong>${faNumber(artistGroups(products).length)}</strong> هنرمند</span>
          <span><strong>ارسال</strong> از تهران</span>
        </div>
      </div>
      <div class="home-hero__media">
        ${hero ? `<a class="home-hero__cover" href="/product/${esc(hero.slug)}">
          <img src="${esc(heroImage)}" width="1000" height="1000" alt="${esc(hero.imageAlt || `${hero.albumTitle} — ${hero.artistName}`)}" loading="eager" fetchpriority="high" decoding="async">
          <span class="home-hero__caption">
            <span><strong>${esc(hero.albumTitle)}</strong><span>${esc(hero.artistName)}${hero.releaseYear ? ` · ${faNumber(hero.releaseYear)}` : ""}</span></span>
            <span>مشاهده آلبوم</span>
          </span>
        </a>
        <span class="home-hero__stamp">CD<br>NEW<br>PRESSING</span>` : `<div class="home-hero__cover"><img src="/Images/logo.webp" alt="NICHERZ" width="1000" height="1000"></div>`}
      </div>
    </div>
  </section>

  <div class="trust-strip">
    <div class="trust-strip__inner wrap">
      <div><strong>عکس واقعی محصول</strong><span>همان نسخه‌ای که ارسال می‌شود</span></div>
      <div><strong>نسخه فیزیکی نو</strong><span>باکیفیت، بدون ادعای اورجینال</span></div>
      <div><strong>بسته‌بندی محافظ</strong><span>ضدضربه برای قاب و دیسک</span></div>
      <div><strong>پرداخت امن</strong><span>درگاه بانکی و پیگیری سفارش</span></div>
    </div>
  </div>

  <section class="section wrap">
    <div class="section-head">
      <div><p class="kicker">انتخاب NICHERZ</p><h2>آلبوم‌هایی که این روزها بیشتر خریده می‌شوند</h2><p>پیشنهادهای ما از ترش، هوی متال، گرانج و نیو متال.</p></div>
      <a href="/shop">همه آلبوم‌ها ←</a>
    </div>
    ${renderAlbumGrid(gridProducts, { eager: true })}
  </section>

  <section class="section wrap">
    <div class="section-head">
      <div><p class="kicker">بر اساس ژانر</p><h2>از کجا شروع کنی؟</h2><p>اگر هنوز مطمئن نیستی، از ژانر مورد علاقه‌ات شروع کن.</p></div>
      <a href="/genres">همه ژانرها ←</a>
    </div>
    <div class="genre-grid">${genreCards}</div>
  </section>

  <section class="section wrap">
    <div class="section-head">
      <div><p class="kicker">هنرمندان</p><h2>آلبوم‌های هر هنرمند، یک‌جا</h2><p>از Metallica و Iron Maiden تا Nirvana و Radiohead.</p></div>
      <a href="/artists">همه هنرمندان ←</a>
    </div>
    <div class="artist-grid">${artistChips}</div>
  </section>

  <section class="custom-band">
    <div class="custom-band__inner wrap">
      <div>
        <h2>آلبوم یا پلاک با طرح دلخواه</h2>
        <p>اگر آلبوم مورد نظرت در فروشگاه نیست یا طرح اختصاصی می‌خواهی، سفارش خودت را ثبت کن. بعد از بررسی، قیمت و زمان تحویل را اعلام می‌کنیم.</p>
      </div>
      <a class="btn" href="/custom-order">ثبت سفارش اختصاصی</a>
    </div>
  </section>
</main>`;

  return renderPage({
    title,
    description,
    canonical: `${SITE_URL}/`,
    active: "",
    main,
    jsonLd: [
      itemListSchema("آلبوم‌های NICHERZ", `${SITE_URL}/`, gridProducts),
      {
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: "NICHERZ",
        url: SITE_URL,
        inLanguage: "fa-IR",
        potentialAction: {
          "@type": "SearchAction",
          target: `${SITE_URL}/shop?q={search_term_string}`,
          "query-input": "required name=search_term_string"
        }
      }
    ],
    ogImage: hero?.image ? imageVariant(hero.image, 1200) : undefined
  });
}

function shopPage(products) {
  const genres = genreGroups(products);
  const artists = artistGroups(products);
  const title = "خرید آلبوم فیزیکی متال و راک | فروشگاه NICHERZ";
  const description = "همه آلبوم‌های فیزیکی موجود در NICHERZ؛ فیلتر بر اساس ژانر، هنرمند و قیمت. نسخه‌های نو و باکیفیت با عکس واقعی و ارسال از تهران.";
  const genreFilters = genres.map(genre => `<label><input type="radio" name="genre" value="${esc(genre.slug)}"> ${esc(genre.label)} <span>(${faNumber(genre.items.length)})</span></label>`).join("\n");
  const artistOptions = artists.map(artist => `<option value="${esc(artist.slug)}">${esc(artist.name)}</option>`).join("\n");
  const chips = genres.map(genre => `<button type="button" class="shop-chip" data-genre-chip="${esc(genre.slug)}">${esc(genre.label)}</button>`).join("\n");

  const main = `<main>
  <section class="shop-hero wrap">
    <p class="kicker">فروشگاه</p>
    <h1>خرید آلبوم فیزیکی متال و راک</h1>
    <p>همه آلبوم‌های موجود، با نسخه فیزیکی نو و باکیفیت. با ژانر، هنرمند یا قیمت فیلتر کن و آلبومی را انتخاب کن که واقعاً می‌خواهی روی قفسه‌ات داشته باشی.</p>
  </section>

  <div class="wrap shop-layout">
    <aside class="shop-filters" id="shopFilters" aria-label="فیلتر آلبوم‌ها">
      <form id="shopFilterForm">
        <fieldset>
          <legend>جستجو</legend>
          <input type="search" id="shopSearch" name="q" placeholder="نام آلبوم یا هنرمند…" autocomplete="off">
        </fieldset>
        <fieldset>
          <legend>ژانر</legend>
          <label><input type="radio" name="genre" value="" checked> همه ژانرها</label>
          ${genreFilters}
        </fieldset>
        <fieldset>
          <legend>هنرمند</legend>
          <select id="shopArtist" name="artist">
            <option value="">همه هنرمندان</option>
            ${artistOptions}
          </select>
        </fieldset>
        <fieldset>
          <legend>مرتب‌سازی</legend>
          <select id="shopSort" name="sort">
            <option value="featured">پیشنهاد NICHERZ</option>
            <option value="newest">جدیدترین انتشار</option>
            <option value="price-asc">ارزان‌ترین</option>
            <option value="price-desc">گران‌ترین</option>
            <option value="artist">نام هنرمند</option>
          </select>
        </fieldset>
        <button type="button" class="btn btn--ghost" id="shopReset">پاک کردن فیلترها</button>
      </form>
    </aside>

    <section aria-labelledby="shopResultsTitle">
      <div class="shop-toolbar">
        <p id="shopCount" aria-live="polite"><strong>${faNumber(products.length)}</strong> آلبوم</p>
        <button type="button" class="btn btn--ghost shop-mobile-toggle" id="shopFilterToggle" aria-expanded="false" aria-controls="shopFilters">فیلترها</button>
      </div>
      <div class="shop-chips">
        <button type="button" class="shop-chip is-active" data-genre-chip="">همه</button>
        ${chips}
      </div>
      <h2 class="sr-only" id="shopResultsTitle">نتایج آلبوم‌ها</h2>
      <div class="album-grid" id="shopGrid">
        ${products.map((product, index) => albumCard(product, { index })).join("\n")}
      </div>
      <p class="shop-empty" id="shopEmpty" hidden>آلبومی با این فیلترها پیدا نشد. فیلترها را پاک کن و دوباره امتحان کن.</p>
    </section>
  </div>
</main>`;

  return renderPage({
    title,
    description,
    canonical: `${SITE_URL}/shop`,
    active: "shop",
    main,
    jsonLd: itemListSchema("فروشگاه آلبوم‌های NICHERZ", `${SITE_URL}/shop`, products),
    scripts: ["/shop.js"]
  });
}

function artistsPage(products) {
  const artists = artistGroups(products);
  const title = "هنرمندان | آلبوم‌های فیزیکی NICHERZ";
  const description = `آلبوم‌های فیزیکی ${faNumber(artists.length)} هنرمند متال و راک در NICHERZ؛ از Metallica و Iron Maiden تا Nirvana، Radiohead و Slipknot.`;
  const cards = artists.map(artist => `<a class="artist-index-card" href="/artist/${esc(artist.slug)}">
  <span><strong>${esc(artist.name)}</strong><br><span>${esc(artist.genres.slice(0, 2).join(" · "))}</span></span>
  <span>${faNumber(artist.items.length)} آلبوم</span>
</a>`).join("\n");
  const main = `<main class="wrap">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "هنرمندان" }])}
  <section class="listing-hero">
    <h1>هنرمندان</h1>
    <p>آلبوم‌های فیزیکی هر هنرمند را یک‌جا ببین. اگر آلبومی از این هنرمندان در فروشگاه نیست، از طریق سفارش اختصاصی درخواست بده.</p>
    <div class="listing-hero__meta"><span><strong>${faNumber(artists.length)}</strong> هنرمند</span><span><strong>${faNumber(products.length)}</strong> آلبوم</span></div>
  </section>
  <section class="listing-body">
    <div class="artist-index-grid">${cards}</div>
  </section>
</main>`;
  return renderPage({
    title,
    description,
    canonical: `${SITE_URL}/artists`,
    active: "artists",
    main,
    jsonLd: itemListSchema("هنرمندان NICHERZ", `${SITE_URL}/artists`, products)
  });
}

function artistPage(artist) {
  const title = `آلبوم‌های ${artist.name} | خرید آلبوم فیزیکی | NICHERZ`;
  const description = `آلبوم‌های فیزیکی ${artist.name} در NICHERZ؛ ${artist.items.map(item => item.albumTitle).slice(0, 4).join("، ")}. نسخه نو و باکیفیت با ارسال از تهران.`;
  const genres = artist.genres.join(" · ");
  const main = `<main class="wrap">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { href: "/artists", label: "هنرمندان" }, { label: artist.name }])}
  <section class="listing-hero">
    <p class="kicker">هنرمند</p>
    <h1>${esc(artist.name)}</h1>
    <p>آلبوم‌های فیزیکی ${esc(artist.name)} در NICHERZ. ${genres ? `ژانر: ${esc(genres)}.` : ""} همه نسخه‌ها نو و باکیفیت‌اند و با بسته‌بندی محافظ ارسال می‌شوند.</p>
    <div class="listing-hero__meta"><span><strong>${faNumber(artist.items.length)}</strong> آلبوم</span>${genres ? `<span>${esc(genres)}</span>` : ""}</div>
  </section>
  <section class="listing-body">
    ${renderAlbumGrid(artist.items)}
  </section>
</main>`;
  return renderPage({
    title,
    description,
    canonical: artistUrl(artist.slug),
    active: "artists",
    main,
    jsonLd: itemListSchema(`آلبوم‌های ${artist.name}`, artistUrl(artist.slug), artist.items)
  });
}

function genresPage(products) {
  const genres = genreGroups(products);
  const title = "ژانرهای متال و راک | آلبوم فیزیکی | NICHERZ";
  const description = "آلبوم‌های فیزیکی را بر اساس ژانر ببین: ترش متال، هوی متال، گرانج، نیو متال، آلترنتیو، بلک متال و بیشتر.";
  const cards = genres.map(genre => `<a class="genre-card" href="/genre/${esc(genre.slug)}">
  <span><strong>${esc(genre.label)}</strong><br><span>${esc(genre.name)}</span></span>
  <span>${faNumber(genre.items.length)} آلبوم</span>
</a>`).join("\n");
  const main = `<main class="wrap">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "ژانرها" }])}
  <section class="listing-hero">
    <h1>ژانرها</h1>
    <p>از ترش و هوی متال کلاسیک تا گرانج سیاتل، نیو متال و شوگیز. ژانر مورد علاقه‌ات را انتخاب کن و آلبوم‌های موجود را ببین.</p>
  </section>
  <section class="listing-body">
    <div class="genre-grid">${cards}</div>
  </section>
</main>`;
  return renderPage({
    title,
    description,
    canonical: `${SITE_URL}/genres`,
    active: "genres",
    main,
    jsonLd: itemListSchema("ژانرهای NICHERZ", `${SITE_URL}/genres`, products)
  });
}

function genrePage(genre) {
  const title = `آلبوم‌های ${genre.label} | خرید آلبوم فیزیکی | NICHERZ`;
  const description = `آلبوم‌های فیزیکی ${genre.label} در NICHERZ؛ ${genre.artists.slice(0, 5).join("، ")}. نسخه نو و باکیفیت با ارسال از تهران.`;
  const main = `<main class="wrap">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { href: "/genres", label: "ژانرها" }, { label: genre.label }])}
  <section class="listing-hero">
    <p class="kicker">ژانر</p>
    <h1>آلبوم‌های ${esc(genre.label)}</h1>
    <p>${faNumber(genre.items.length)} آلبوم ${esc(genre.label)} از ${faNumber(genre.artists.length)} هنرمند. همه نسخه‌ها فیزیکی، نو و باکیفیت‌اند.</p>
    <div class="listing-hero__meta"><span><strong>${faNumber(genre.items.length)}</strong> آلبوم</span><span><strong>${faNumber(genre.artists.length)}</strong> هنرمند</span><span>${esc(genre.name)}</span></div>
  </section>
  <section class="listing-body">
    ${renderAlbumGrid(genre.items)}
  </section>
</main>`;
  return renderPage({
    title,
    description,
    canonical: genreUrl(genre.slug),
    active: "genres",
    main,
    jsonLd: itemListSchema(`آلبوم‌های ${genre.label}`, genreUrl(genre.slug), genre.items)
  });
}

function aboutPage(products) {
  const title = "درباره NICHERZ | فروشگاه آلبوم فیزیکی متال و راک";
  const description = "NICHERZ فروشگاه آلبوم فیزیکی متال و راک است؛ نسخه‌های نو و باکیفیت، عکس واقعی، قیمت روشن و ارسال از تهران.";
  const main = `<main class="wrap prose-page">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "درباره NICHERZ" }])}
  <header class="prose-page__head">
    <p class="kicker">درباره ما</p>
    <h1>ما آلبوم می‌فروشیم، نه عکس آلبوم.</h1>
    <p>NICHERZ یک فروشگاه کوچک و مستقل برای آلبوم‌های فیزیکی متال و راک است. تمرکز ما روی چیزی است که در قفسه می‌ماند: دیسک، قاب، بوکلت و تجربه‌ی گوش دادن.</p>
  </header>

  <article class="prose">
    <h2>چه چیزی می‌فروشیم</h2>
    <p>آلبوم‌های فیزیکی، عمدتاً CD، از ترش و هوی متال کلاسیک تا گرانج، نیو متال، آلترنتیو و پروگرسیو. هر آلبوم با عکس واقعی همان نسخه‌ای نمایش داده می‌شود که ارسال می‌کنیم.</p>
    <p>نسخه‌هایی که می‌فروشیم <strong>اورجینال نیستند</strong>؛ نسخه‌های فیزیکی نو و باکیفیت با قیمت مناسب‌اند. این را شفاف می‌گوییم تا انتظار درستی از خرید داشته باشی.</p>

    <h2>چرا آلبوم فیزیکی</h2>
    <p>استریم راحت است، اما آلبوم فیزیکی چیز دیگری است: ترتیب قطعات را تحمیل می‌کند، باعث می‌شود یک آلبوم را کامل بشنوی و چیزی از آن در خانه‌ات بماند. برای ما این تنها دلیل کافی است.</p>

    <h2>چطور کار می‌کنیم</h2>
    <ul>
      <li>موجودی و قیمت هر آلبوم روی صفحه محصول به‌روز است.</li>
      <li>سفارش‌ها از تهران و با بسته‌بندی محافظ ارسال می‌شوند.</li>
      <li>اگر آلبومی موجود نبود یا آلبوم خاصی می‌خواستی، از <a href="/custom-order">سفارش اختصاصی</a> استفاده کن.</li>
      <li>برای سوال درباره وضعیت سفارش، از <a href="/contact">تماس</a> یا حساب کاربری استفاده کن.</li>
    </ul>

    <h2>شفافیت</h2>
    <p>قیمت‌ها به تومان است. عکس‌ها از نسخه موجود گرفته شده‌اند. اگر در توضیح محصول چیزی مبهم بود، قبل از خرید بپرس. ترجیح می‌دهیم سفارش کمتر و رضایت بیشتر داشته باشیم.</p>
    <p class="site-footer__tagline" lang="en" dir="ltr">NICHERZ — the more you larp, the less you larp</p>
  </article>
</main>`;
  return renderPage({ title, description, canonical: `${SITE_URL}/about`, active: "", main });
}

function shippingPage() {
  const title = "ارسال و بسته‌بندی | NICHERZ";
  const description = "هزینه و زمان ارسال آلبوم‌های فیزیکی NICHERZ از تهران؛ بسته‌بندی محافظ، ارسال تهران و شهرستان، و پیگیری سفارش.";
  const main = `<main class="wrap prose-page">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "ارسال و بسته‌بندی" }])}
  <header class="prose-page__head">
    <p class="kicker">راهنما</p>
    <h1>ارسال و بسته‌بندی</h1>
    <p>هر آلبوم قبل از ارسال بررسی و داخل بسته‌بندی محافظ بسته‌بندی می‌شود. هدف این است که قاب، دیسک و بوکلت سالم به دستت برسد.</p>
  </header>
  <article class="prose">
    <h2>هزینه ارسال</h2>
    <table>
      <thead><tr><th>مقصد</th><th>هزینه</th><th>زمان تقریبی</th></tr></thead>
      <tbody>
        <tr><td>تهران</td><td>۱۵۰٬۰۰۰ تومان</td><td>۱ تا ۲ روز کاری</td></tr>
        <tr><td>شهرستان</td><td>۲۵۰٬۰۰۰ تومان</td><td>۳ تا ۵ روز کاری</td></tr>
      </tbody>
    </table>
    <p>هزینه ارسال در مرحله پرداخت به سفارش اضافه می‌شود. برای سفارش‌های چند آلبومی، هزینه بر اساس یک بسته محاسبه می‌شود.</p>

    <h2>بسته‌بندی</h2>
    <ul>
      <li>هر آلبوم داخل پوشش محافظ و لایه ضدضربه قرار می‌گیرد.</li>
      <li>قاب و دیسک جداگانه بررسی می‌شوند.</li>
      <li>برای جلوگیری از آسیب، بسته با برچسب «شکستنی» ارسال می‌شود.</li>
    </ul>

    <h2>پیگیری</h2>
    <p>بعد از ثبت سفارش، وضعیت آن را از صفحه <a href="/orders">سفارش‌های من</a> پیگیری کن. اگر کد رهگیری را ندیدی یا سوالی داشتی، از <a href="/contact">تماس با ما</a> بپرس.</p>

    <h2>تحویل حضوری</h2>
    <p>در تهران، در صورت هماهنگی، امکان تحویل حضوری وجود دارد. برای هماهنگی قبل از ثبت سفارش پیام بده.</p>
  </article>
</main>`;
  return renderPage({ title, description, canonical: `${SITE_URL}/shipping`, active: "", main });
}

function returnsPage() {
  const title = "مرجوعی و تعویض | NICHERZ";
  const description = "شرایط مرجوعی و تعویض آلبوم‌های فیزیکی NICHERZ؛ هفت روز فرصت بررسی، شرط سالم بودن بسته و راه‌های تماس.";
  const main = `<main class="wrap prose-page">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "مرجوعی و تعویض" }])}
  <header class="prose-page__head">
    <p class="kicker">راهنما</p>
    <h1>مرجوعی و تعویض</h1>
    <p>اگر آلبوم آسیب‌دیده یا اشتباه ارسال شد، تعویض یا بازگشت وجه انجام می‌شود. برای تغییر نظر شخصی هم شرایط مشخصی داریم.</p>
  </header>
  <article class="prose">
    <h2>هفت روز فرصت</h2>
    <p>از زمان تحویل، هفت روز فرصت داری وضعیت آلبوم را بررسی کنی. اگر ایرادی دیدی، همان روز با عکس و توضیح پیام بده.</p>

    <h2>چه زمانی مرجوعی پذیرفته است</h2>
    <ul>
      <li>آلبوم آسیب‌دیده، شکسته یا خوانا نباشد.</li>
      <li>آلبوم اشتباهی ارسال شده باشد.</li>
      <li>نسخه ارسال‌شده با توضیح محصول تفاوت آشکار داشته باشد.</li>
    </ul>

    <h2>چه زمانی پذیرفته نیست</h2>
    <ul>
      <li>بسته باز شده و دیسک استفاده شده باشد (مگر ایراد فنی).</li>
      <li>آسیب ناشی از نگهداری نامناسب یا ضربه بعد از تحویل باشد.</li>
      <li>درخواست بعد از هفت روز ثبت شود.</li>
    </ul>

    <h2>مراحل</h2>
    <ol>
      <li>از <a href="/contact">تماس با ما</a> پیام بده و شماره سفارش را بنویس.</li>
      <li>عکس بسته و آلبوم را ارسال کن.</li>
      <li>بعد از تأیید، آلبوم را با بسته‌بندی محافظ برگردان.</li>
      <li>تعویض یا بازگشت وجه انجام می‌شود.</li>
    </ol>

    <h2>هزینه ارسال مرجوعی</h2>
    <p>اگر ایراد از ما باشد، هزینه ارسال برگشت با NICHERZ است. در غیر این صورت هزینه ارسال با مشتری است.</p>
  </article>
</main>`;
  return renderPage({ title, description, canonical: `${SITE_URL}/returns`, active: "", main });
}

const FAQ = [
  {
    q: "آلبوم‌ها اورجینال هستند؟",
    a: "نه. آلبوم‌هایی که در NICHERZ می‌بینی نسخه‌های فیزیکی نو و باکیفیت هستند، نه نسخه اورجینال. این را شفاف می‌گوییم تا انتظار درستی از خرید داشته باشی."
  },
  {
    q: "عکس محصول همان چیزی است که ارسال می‌شود؟",
    a: "بله. عکس هر آلبوم از همان نسخه موجود گرفته شده است. اگر نسخه‌ای تفاوت آشکار با عکس داشت، قبل از ارسال اطلاع می‌دهیم."
  },
  {
    q: "هزینه ارسال چقدر است؟",
    a: "ارسال تهران ۱۵۰٬۰۰۰ تومان و شهرستان ۲۵۰٬۰۰۰ تومان است. زمان تقریبی تحویل تهران ۱ تا ۲ روز کاری و شهرستان ۳ تا ۵ روز کاری است."
  },
  {
    q: "چطور می‌توانم سفارشم را پیگیری کنم؟",
    a: "بعد از ثبت سفارش، از صفحه سفارش‌های من وضعیت را ببین. اگر کد رهگیری ندیدی یا سوالی داشتی، از صفحه تماس پیام بده."
  },
  {
    q: "اگر آلبوم آسیب‌دیده برسد چه کنم؟",
    a: "تا هفت روز بعد از تحویل، با عکس بسته و آلبوم پیام بده. بعد از تأیید، تعویض یا بازگشت وجه انجام می‌شود."
  },
  {
    q: "آلبوم مورد نظرم در فروشگاه نیست. چه کنم؟",
    a: "از صفحه سفارش اختصاصی درخواست بده. اگر تهیه‌اش ممکن باشد، قیمت و زمان تحویل را اعلام می‌کنیم."
  },
  {
    q: "پرداخت امن است؟",
    a: "بله. پرداخت از طریق درگاه بانکی انجام می‌شود و اطلاعات کارت روی سایت ذخیره نمی‌شود."
  },
  {
    q: "سفارش اختصاصی چطور کار می‌کند؟",
    a: "نوع سفارش (پلاک یا آلبوم با طرح دلخواه)، نام هنرمند و آلبوم یا عنوان طرح را وارد می‌کنی، عکس طرح را بارگذاری می‌کنی و بعد از بررسی، قیمت نهایی و زمان تحویل اعلام می‌شود."
  }
];

function faqPage() {
  const title = "سوالات متداول | خرید آلبوم فیزیکی | NICHERZ";
  const description = "پاسخ سوالات متداول درباره خرید آلبوم فیزیکی از NICHERZ: اصالت نسخه‌ها، ارسال، مرجوعی، پرداخت و سفارش اختصاصی.";
  const items = FAQ.map(item => `<details>
  <summary>${esc(item.q)}</summary>
  <p>${esc(item.a)}</p>
</details>`).join("\n");
  const main = `<main class="wrap prose-page">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "سوالات متداول" }])}
  <header class="prose-page__head">
    <p class="kicker">راهنما</p>
    <h1>سوالات متداول</h1>
    <p>هر چیزی که قبل از خرید آلبوم فیزیکی باید بدانی. اگر جواب سوالت نبود، از صفحه تماس بپرس.</p>
  </header>
  <div class="faq-list">${items}</div>
</main>`;
  return renderPage({
    title,
    description,
    canonical: `${SITE_URL}/faq`,
    active: "",
    main,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map(item => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a }
      }))
    }
  });
}

function contactPage() {
  const title = "تماس با NICHERZ | سفارش و پشتیبانی آلبوم فیزیکی";
  const description = "برای سفارش آلبوم فیزیکی، پیگیری سفارش یا سوال درباره محصولات با NICHERZ تماس بگیر؛ اینستاگرام، تلگرام و تلفن.";
  const main = `<main class="wrap prose-page">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "تماس" }])}
  <header class="prose-page__head">
    <p class="kicker">تماس</p>
    <h1>سوالی داری؟ مستقیم بپرس.</h1>
    <p>برای سفارش، پیگیری، انتخاب آلبوم یا سفارش اختصاصی از یکی از راه‌های زیر پیام بده. در اولین فرصت جواب می‌دهیم.</p>
  </header>

  <div class="contact-grid">
    <a class="contact-card" href="https://instagram.com/nicherzz" target="_blank" rel="noopener noreferrer">
      <strong>اینستاگرام</strong>
      <span>@nicherzz</span>
      <em>پیام مستقیم</em>
    </a>
    <a class="contact-card" href="https://t.me/nicherz" target="_blank" rel="noopener noreferrer">
      <strong>تلگرام</strong>
      <span>nicherz</span>
      <em>کانال و پیام</em>
    </a>
    <a class="contact-card" href="tel:09122159432">
      <strong>تلفن</strong>
      <span>۰۹۱۲۲۱۵۹۴۳۲</span>
      <em>تماس مستقیم</em>
    </a>
  </div>

  <article class="prose" style="margin-top:34px">
    <h2>قبل از پیام دادن</h2>
    <ul>
      <li>برای پیگیری سفارش، شماره سفارش را بفرست.</li>
      <li>برای سفارش اختصاصی، از <a href="/custom-order">فرم سفارش اختصاصی</a> استفاده کن تا جزئیات طرح ثبت شود.</li>
      <li>موجودی و قیمت هر آلبوم روی صفحه محصول به‌روز است؛ همان‌جا می‌توانی سفارش بدهی.</li>
    </ul>

    <h2>ساعت پاسخ‌دهی</h2>
    <p>هر روز از ۱۰ صبح تا ۱۰ شب. پیام‌های خارج از این بازه در اولین فرصت پاسخ داده می‌شوند.</p>

    <h2>سفارش اختصاصی</h2>
    <p>اگر آلبوم مورد نظرت در فروشگاه نیست یا طرح دلخواه داری، از <a href="/custom-order">صفحه سفارش اختصاصی</a> درخواست بده. بعد از بررسی، قیمت و زمان تحویل اعلام می‌شود.</p>
  </article>
</main>`;
  return renderPage({ title, description, canonical: `${SITE_URL}/contact`, active: "contact", main });
}

function customOrderPage() {  const title = "سفارش اختصاصی آلبوم یا پلاک | NICHERZ";
  const description = "سفارش اختصاصی پلاک یا آلبوم با طرح دلخواه از NICHERZ؛ انتخاب هنرمند و آلبوم، بارگذاری طرح و بررسی قیمت قبل از پرداخت.";
  const main = `<main class="wrap custom-page">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "سفارش اختصاصی" }])}
  <div class="custom-page__grid">
    <div class="custom-page__intro">
      <p class="kicker">سفارش اختصاصی</p>
      <h1>طرحی که خودت انتخاب می‌کنی، روی پلاک یا آلبوم.</h1>
      <p>اگر آلبوم مورد نظرت در فروشگاه نیست یا طرح اختصاصی می‌خواهی، این فرم را پر کن. بعد از بررسی، قیمت نهایی و زمان تحویل را اعلام می‌کنیم. پرداخت فقط بعد از تأیید جزئیات انجام می‌شود.</p>
      <ul class="custom-page__points">
        <li>پلاک با طرح دلخواه یا آلبوم با کاور سفارشی</li>
        <li>بارگذاری تصویر طرح تا ۵ مگابایت</li>
        <li>بررسی و اعلام قیمت قبل از پرداخت</li>
        <li>ارسال با بسته‌بندی محافظ از تهران</li>
      </ul>
    </div>

    <div class="custom-form-card">
      <h2>فرم سفارش اختصاصی</h2>
      <p>برای ثبت سفارش باید وارد حساب کاربری باشی.</p>

      <div class="form-alert" id="customOrderGate" hidden>
        برای ثبت سفارش اختصاصی <a href="/login">وارد حساب</a> شو یا <a href="/register">حساب بساز</a>.
      </div>

      <div id="customOrderSuccess" class="form-success" hidden>
        اطلاعات طرح ثبت شد. حالا آدرس ارسال را در مرحله پرداخت وارد کن.
        <button type="button" class="btn btn--ghost" id="customOrderAnother">ثبت سفارش دیگر</button>
      </div>

      <div class="form-alert" id="customOrderFormAlert" hidden></div>

      <form id="customOrderForm" class="form-grid" novalidate hidden>
        <div class="form-field form-field--full">
          <span>نوع سفارش</span>
          <div class="radio-row">
            <label><input type="radio" name="customType" value="plaque" checked> پلاک با طرح دلخواه</label>
            <label><input type="radio" name="customType" value="album"> آلبوم با طرح دلخواه</label>
          </div>
        </div>

        <div class="form-field">
          <label for="customContactName">نام و نام خانوادگی</label>
          <input id="customContactName" name="contact_name" maxlength="120" autocomplete="name">
          <span class="form-note" id="customContactNameError"></span>
        </div>

        <div class="form-field">
          <label for="customContactPhone">شماره موبایل</label>
          <input id="customContactPhone" name="contact_phone" inputmode="tel" placeholder="09123456789" autocomplete="tel">
          <span class="form-note" id="customContactPhoneError"></span>
        </div>

        <div class="form-field" data-custom-field="album">
          <label for="customArtistName">نام خواننده یا گروه</label>
          <input id="customArtistName" name="artist_name" maxlength="120">
          <span class="form-note" id="customArtistNameError"></span>
        </div>

        <div class="form-field" data-custom-field="album">
          <label for="customAlbumName">نام آلبوم</label>
          <input id="customAlbumName" name="album_name" maxlength="120">
          <span class="form-note" id="customAlbumNameError"></span>
        </div>

        <div class="form-field form-field--full" data-custom-field="plaque">
          <label for="customDesignTitle">عنوان طرح دلخواه</label>
          <input id="customDesignTitle" name="design_title" maxlength="160">
          <span class="form-note" id="customDesignTitleError"></span>
        </div>

        <div class="form-field form-field--full">
          <label for="customDescription">توضیحات (اختیاری)</label>
          <textarea id="customDescription" name="description" maxlength="800" placeholder="جزئیات طرح، رنگ، متن یا هر نکته‌ای که باید بدانیم."></textarea>
        </div>

        <div class="form-field form-field--full">
          <label for="customDesignImage">تصویر طرح (اختیاری)</label>
          <input id="customDesignImage" name="design_image" type="file" accept="image/jpeg,image/png,image/webp,image/gif">
          <span class="form-note" id="customUploadError"></span>
          <div id="customUploadPreview" hidden>
            <img id="customUploadPreviewImg" alt="پیش‌نمایش طرح" width="160" height="160">
            <button type="button" class="btn btn--ghost" id="customUploadRemove">حذف تصویر</button>
          </div>
        </div>

        <div class="form-field form-field--full">
          <div class="pdp__price-row">
            <span>مبلغ پایه</span>
            <strong id="customSummaryPrice">—</strong>
          </div>
          <p class="form-note">نوع انتخاب‌شده: <span id="customSummaryType">—</span>. قیمت نهایی بعد از بررسی طرح اعلام می‌شود.</p>
        </div>

        <div class="form-field form-field--full">
          <button type="submit" class="btn btn--solid" id="customOrderSubmit">ادامه و تسویه حساب</button>
        </div>
      </form>
    </div>
  </div>
</main>`;
  return renderPage({
    title,
    description,
    canonical: `${SITE_URL}/custom-order`,
    active: "custom",
    main,
    scripts: ["/custom-order.js"]
  });
}

function productFallbackPage(products) {
  const main = `<main class="wrap">
  ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "آلبوم‌ها" }])}
  <section class="listing-hero">
    <p class="kicker">فروشگاه</p>
    <h1>یک آلبوم انتخاب کن</h1>
    <p>این آدرس به محصول مشخصی اشاره نمی‌کند. از فهرست زیر آلبوم مورد نظرت را انتخاب کن یا همه آلبوم‌ها را در فروشگاه ببین.</p>
    <div class="listing-hero__meta"><a class="btn" href="/shop">رفتن به فروشگاه</a></div>
  </section>
  <section class="listing-body">
    ${renderAlbumGrid(products.slice(0, 12))}
  </section>
</main>`;
  return renderPage({
    title: "آلبوم‌های NICHERZ | خرید آلبوم فیزیکی",
    description: "فهرست آلبوم‌های فیزیکی NICHERZ. آلبوم مورد نظرت را انتخاب کن.",
    canonical: `${SITE_URL}/shop`,
    active: "shop",
    main,
    noindex: true
  });
}

function notFoundPage() {
  const main = `<main class="wrap notfound">
  <div>
    <p class="notfound__code">404</p>
    <h1>این صفحه پیدا نشد</h1>
    <p>ممکن است آدرس عوض شده باشد یا آلبوم از فروشگاه حذف شده باشد. از فروشگاه شروع کن یا آلبوم‌ها را ببین.</p>
    <div class="notfound__actions">
      <a class="btn btn--solid" href="/shop">همه آلبوم‌ها</a>
      <a class="btn" href="/">صفحه اصلی</a>
    </div>
  </div>
</main>`;
  return renderPage({
    title: "صفحه پیدا نشد | NICHERZ",
    description: "صفحه مورد نظر پیدا نشد. از فروشگاه NICHERZ آلبوم‌های فیزیکی را ببین.",
    canonical: `${SITE_URL}/404`,
    active: "",
    main,
    noindex: true
  });
}

/* =========================================================
   BUILD
   ========================================================= */

async function readHistory(io, path) {
  try {
    return JSON.parse(await io.readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

async function copyPublic(io, root, stage) {
  for (const entry of await io.readdir(root, { withFileTypes: true })) {
    if (PUBLIC_FILES.has(entry.name)) {
      if (!entry.isFile()) throw new Error(`Public file is not a regular file: ${entry.name}`);
      await io.copyFile(join(root, entry.name), join(stage, entry.name));
    }
  }
  async function copyDirectory(from, to, extensions) {
    let entries;
    try {
      entries = await io.readdir(from, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    await io.mkdir(to, { recursive: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.isSymbolicLink()) throw new Error("Symlinks are not allowed in public assets");
      if (entry.isDirectory()) await copyDirectory(join(from, entry.name), join(to, entry.name), extensions);
      else if (entry.isFile() && extensions.test(entry.name)) await io.copyFile(join(from, entry.name), join(to, entry.name));
    }
  }
  for (const [directory, extensions] of [["js", /\.js$/i], ["Images", /\.(?:png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp4|webm)$/i], ["font", /\.(?:woff2?|ttf|otf)$/i]]) {
    const source = join(root, directory);
    try {
      if ((await io.lstat(source)).isSymbolicLink()) throw new Error("Public asset directory cannot be a symlink");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await copyDirectory(source, join(stage, directory), extensions);
  }
}

const SWAP_LOCK_CODES = new Set(["EPERM", "EBUSY", "EACCES", "ENOTEMPTY"]);

export function isSwapLockError(error) {
  return Boolean(error) && SWAP_LOCK_CODES.has(error.code);
}

export async function renameWithRetry(io, from, to, attempts = 3, delayMs = 200) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await io.rename(from, to);
    } catch (error) {
      lastError = error;
      if (!isSwapLockError(error) || attempt === attempts - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, delayMs * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function syncDirectoryInPlace(io, from, to) {
  const entries = await io.readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      await io.mkdir(target, { recursive: true });
      await syncDirectoryInPlace(io, source, target);
    } else {
      await io.copyFile(source, target);
    }
  }
  const keep = new Set(entries.map(entry => entry.name));
  for (const entry of await io.readdir(to, { withFileTypes: true })) {
    if (!keep.has(entry.name)) await io.rm(join(to, entry.name), { recursive: true, force: true });
  }
}

const SHELL_PAGES = [
  { file: "cart.html", active: "shop" },
  { file: "checkout.html", active: "shop" },
  { file: "payment.html", active: "shop" },
  { file: "orders.html", active: "" },
  { file: "account.html", active: "" },
  { file: "login.html", active: "" },
  { file: "register.html", active: "" },
  { file: "recovery.html", active: "" },
  { file: "reset-password.html", active: "" },
  { file: "admin.html", active: "" }
];

export async function buildProducts(options = {}) {
  const { root = ROOT, io = fs } = options;
  const output = join(root, "dist");
  const historyPath = join(root, "scripts", "slug-history.json");
  const lock = join(root, "scripts", ".build-products-lock");
  const token = randomUUID();
  const stage = join(root, `.dist-stage-${token}`);
  const backup = join(root, `.dist-backup-${token}`);
  const historyTemp = join(root, "scripts", `.slug-history-${token}.json`);
  await io.mkdir(lock);
  let previous = false;
  let promoted = false;
  let committed = false;
  let inPlace = false;
  try {
    const albums = await loadAlbums(io, join(root, "data", "albums.json"));
    const products = mergeCatalog(await fetchProducts(options), albums);
    validateCatalog(products);
    const history = mergeHistory(await readHistory(io, historyPath), products);
    const template = await io.readFile(join(root, "product-detail.html"), "utf8");
    const routing = await io.readFile(join(root, ".htaccess"), "utf8");
    await io.readFile(join(root, "robots.txt"), "utf8");
    await io.mkdir(stage);
    await copyPublic(io, root, stage);

    /* Storefront pages generated from the live catalog. */
    await io.writeFile(join(stage, "index.html"), homePage(products), "utf8");
    await io.writeFile(join(stage, "index-shop.html"), shopPage(products), "utf8");
    await io.writeFile(join(stage, "artists.html"), artistsPage(products), "utf8");
    await io.writeFile(join(stage, "genres.html"), genresPage(products), "utf8");
    await io.writeFile(join(stage, "about.html"), aboutPage(products), "utf8");
    await io.writeFile(join(stage, "shipping.html"), shippingPage(), "utf8");
    await io.writeFile(join(stage, "returns.html"), returnsPage(), "utf8");
    await io.writeFile(join(stage, "faq.html"), faqPage(), "utf8");
    await io.writeFile(join(stage, "custom-order.html"), customOrderPage(), "utf8");
    await io.writeFile(join(stage, "contact.html"), contactPage(), "utf8");
    await io.writeFile(join(stage, "404.html"), notFoundPage(), "utf8");
    await io.writeFile(join(stage, "product-detail.html"), productFallbackPage(products), "utf8");
    await io.writeFile(join(stage, "search-index.json"), JSON.stringify(searchIndexFor(products)), "utf8");

    /* Rebuild the shell on legacy account/cart pages. */
    for (const page of SHELL_PAGES) {
      let html;
      try {
        html = await io.readFile(join(root, page.file), "utf8");
      } catch (error) {
        if (error.code === "ENOENT") continue;
        throw error;
      }
      html = replaceShell(html, { active: page.active, rtl: true });
      await io.writeFile(join(stage, page.file), html, "utf8");
    }

    /* Product pages. */
    await io.mkdir(join(stage, "product"));
    for (const product of products) {
      const related = relatedFor(product, products);
      await io.writeFile(join(stage, "product", outputFilename(product.slug)), renderProductPage(product, template, { related }), "utf8");
    }

    /* Artist and genre landing pages. */
    const artists = artistGroups(products);
    const genres = genreGroups(products);
    await io.mkdir(join(stage, "artist"));
    for (const artist of artists) {
      await io.mkdir(join(stage, "artist", artist.slug));
      await io.writeFile(join(stage, "artist", artist.slug, "index.html"), artistPage(artist), "utf8");
    }
    await io.mkdir(join(stage, "genre"));
    for (const genre of genres) {
      await io.mkdir(join(stage, "genre", genre.slug));
      await io.writeFile(join(stage, "genre", genre.slug, "index.html"), genrePage(genre), "utf8");
    }

    await io.writeFile(join(stage, "sitemap.xml"), renderSitemap(products, { artists, genres }), "utf8");
    await io.writeFile(join(stage, ".htaccess"), renderHtaccess(routing, products, history), "utf8");
    await io.writeFile(historyTemp, `${JSON.stringify(history, null, 2)}\n`, { encoding: "utf8", flag: "wx", mode: 0o600 });
    try {
      await renameWithRetry(io, output, backup);
      previous = true;
    } catch (error) {
      if (error.code === "ENOENT") {
        /* First build — there is no previous dist to preserve. */
      } else if (isSwapLockError(error)) {
        inPlace = true;
      } else {
        throw error;
      }
    }
    if (inPlace) {
      console.warn("dist is locked by another program (open editor, preview, sync or server); syncing the new build in place.");
      await syncDirectoryInPlace(io, stage, output);
      promoted = true;
    } else {
      await renameWithRetry(io, stage, output);
      promoted = true;
    }
    await renameWithRetry(io, historyTemp, historyPath);
    committed = true;
    return { products: products.length, output, inPlace };
  } catch (error) {
    if (promoted && !inPlace) await io.rm(output, { recursive: true, force: true });
    if (previous) await io.rename(backup, output);
    throw error;
  } finally {
    await Promise.all([stage, historyTemp, lock, ...(committed ? [backup] : [])].map(path => io.rm(path, { recursive: true, force: true }).catch(() => {})));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildProducts({
    supabaseUrl: process.env.SUPABASE_URL || DEFAULTS.supabaseUrl,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || DEFAULTS.publishableKey,
    bucket: process.env.SUPABASE_PRODUCT_BUCKET || DEFAULTS.bucket
  }).then(result => console.log(`Built ${result.products} public product pages in ${result.output}`)).catch(error => {
    console.error(`Product build failed: ${error.message}`);
    process.exitCode = 1;
  });
}
