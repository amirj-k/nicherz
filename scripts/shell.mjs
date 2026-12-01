import { createHash } from "node:crypto";

export const SITE_URL = "https://nicherz.ir";
export const ASSET_VERSION = "2026112601";

export const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
export const text = value => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
export const json = value => JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export function slugify(value) {
  return text(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 180);
}

export function faNumber(value) {
  return String(value ?? "").replace(/[0-9]/g, digit => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

export function formatPrice(value) {
  if (value === null || value === undefined || String(value).trim() === "") return "قیمت در حال بررسی";
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return "قیمت در حال بررسی";
  return `${faNumber(Math.round(number).toLocaleString("en-US").replace(/,/g, "٬"))} تومان`;
}

const NAV = [
  { href: "/shop", label: "آلبوم‌ها", key: "shop" },
  { href: "/artists", label: "هنرمندان", key: "artists" },
  { href: "/genres", label: "ژانرها", key: "genres" },
  { href: "/blog", label: "وبلاگ", key: "blog" },
  { href: "/custom-order", label: "سفارش اختصاصی", key: "custom" },
  { href: "/contact", label: "تماس", key: "contact" }
];

export function renderHeader({ active = "", compact = false } = {}) {
  const links = NAV.map(item => `<a href="${item.href}"${item.key === active ? ' class="is-active" aria-current="page"' : ""}>${item.label}</a>`).join("");
  return `<header class="site-header${compact ? " site-header--compact" : ""}" data-site-header>
  <div class="site-header__inner">
    <a class="site-brand" href="/" aria-label="NICHERZ — صفحه اصلی">
      <img src="/Images/logo.webp" alt="" width="34" height="34" decoding="async">
      <span class="site-brand__text"><strong>NICHERZ</strong><small>آلبوم فیزیکی</small></span>
    </a>
    <nav class="site-nav" aria-label="ناوبری اصلی">${links}</nav>
    <div class="site-actions">
      <form class="site-search" action="/shop" method="get" role="search" data-site-search>
        <label class="sr-only" for="site-search-input">جستجوی آلبوم یا هنرمند</label>
        <input id="site-search-input" name="q" type="search" placeholder="جستجو…" autocomplete="off" aria-controls="siteSearchPanel" aria-expanded="false">
        <button type="submit" aria-label="جستجو">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M10.5 3a7.5 7.5 0 0 1 5.9 12.14l4.23 4.23-1.42 1.42-4.23-4.23A7.5 7.5 0 1 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z" fill="currentColor"/></svg>
        </button>
        <div class="site-search__panel" id="siteSearchPanel" role="listbox" aria-label="نتایج جستجو" hidden></div>
      </form>
      <a class="site-action site-cart" href="/cart" aria-label="سبد خرید">سبد <span id="cartHeaderCount">(۰)</span></a>
      <a class="site-action" href="/account" data-auth-link>حساب</a>
    </div>
  </div>
</header>`;
}

export function renderFooter() {
  return `<footer class="site-footer">
  <div class="site-footer__grid">
    <div class="site-footer__brand">
      <a href="/" class="site-footer__logo">NICHERZ</a>
      <p>آلبوم‌های فیزیکی متال و راک؛ نسخه‌های نو و باکیفیت با عکس واقعی، قیمت روشن و ارسال از تهران.</p>
      <p class="site-footer__tagline" lang="en" dir="ltr">NICHERZ — the more you larp, the less you larp</p>
    </div>
    <div>
      <h2>فروشگاه</h2>
      <a href="/shop">همه آلبوم‌ها</a>
      <a href="/shop?sort=newest">تازه‌ترین‌ها</a>
      <a href="/artists">هنرمندان</a>
      <a href="/genres">ژانرها</a>
    </div>
    <div>
      <h2>راهنما</h2>
      <a href="/about">درباره NICHERZ</a>
      <a href="/shipping">ارسال و بسته‌بندی</a>
      <a href="/returns">مرجوعی و تعویض</a>
      <a href="/faq">سوالات متداول</a>
    </div>
    <div>
      <h2>ارتباط</h2>
      <a href="/contact">تماس با ما</a>
      <a href="/custom-order">سفارش اختصاصی</a>
      <a href="https://instagram.com/nicherzz" target="_blank" rel="noopener noreferrer">اینستاگرام</a>
      <a href="https://t.me/nicherz" target="_blank" rel="noopener noreferrer">تلگرام</a>
    </div>
  </div>
  <div class="site-footer__bottom">
    <span>© ۲۰۲۶ NICHERZ</span>
    <span>قیمت‌ها به تومان · ارسال از تهران · پرداخت امن</span>
  </div>
</footer>`;
}

export function renderBreadcrumbs(items) {
  return `<nav class="crumbs" aria-label="مسیر صفحه">${items.map((item, index) => {
    const last = index === items.length - 1;
    return last
      ? `<span aria-current="page">${esc(item.label)}</span>`
      : `<a href="${esc(item.href)}">${esc(item.label)}</a><span aria-hidden="true">/</span>`;
  }).join("")}</nav>`;
}

export function imageVariant(url, width = 600) {
  const raw = String(url || "");
  if (!raw) return "";
  const marker = "/storage/v1/object/public/";
  if (!raw.includes(marker)) return raw;
  return raw.replace(marker, "/storage/v1/render/image/public/") + `${raw.includes("?") ? "&" : "?"}width=${width}&quality=78`;
}

export function renderAlbumCard(product, { eager = false, index = 0 } = {}) {
  const href = `/product/${encodeURIComponent(product.slug)}`;
  const image = imageVariant(product.image, 600);
  const imageSmall = imageVariant(product.image, 360);
  const title = product.albumTitle || product.name;
  const artist = product.artistName || "";
  const genre = product.genreFa || product.genre || "";
  const meta = [product.releaseYear, genre].filter(Boolean).join(" · ");
  const soldOut = Number(product.stock) <= 0;
  const img = image
    ? `<img src="${esc(image)}"${imageSmall ? ` srcset="${esc(imageSmall)} 360w, ${esc(image)} 600w"` : ""} sizes="(max-width: 640px) 46vw, (max-width: 1100px) 30vw, 22vw" width="600" height="600" alt="${esc(product.imageAlt || `${title} — ${artist}`)}" loading="${eager ? "eager" : "lazy"}"${eager ? ' fetchpriority="high"' : ""} decoding="async">`
    : `<span class="album-card__fallback" aria-hidden="true">N</span>`;
  return `<a class="album-card${soldOut ? " is-sold-out" : ""}" href="${href}" data-album data-artist="${esc(slugify(artist))}" data-artist-name="${esc(artist)}" data-title="${esc(title)}" data-genre="${esc(slugify(product.genre || genre))}" data-year="${esc(product.releaseYear || "")}" data-price="${esc(product.price ?? "")}" data-stock="${esc(product.stock ?? 0)}" data-search="${esc(`${title} ${artist} ${genre} ${product.label || ""}`.toLowerCase())}" style="--i:${index}">
  <span class="album-card__cover">${img}<span class="album-card__format">${esc(product.format || "CD")}</span>${soldOut ? `<span class="album-card__sold">ناموجود</span>` : ""}</span>
  <span class="album-card__body">
    <span class="album-card__artist">${esc(artist)}</span>
    <strong class="album-card__title">${esc(title)}</strong>
    <span class="album-card__meta">${esc(meta)}</span>
    <span class="album-card__bottom"><span class="album-card__price">${esc(formatPrice(product.price))}</span><span class="album-card__cta">${soldOut ? "ناموجود" : "مشاهده"}</span></span>
  </span>
</a>`;
}

export function renderAlbumGrid(products, options = {}) {
  if (!products.length) return `<p class="empty-state">آلبومی برای نمایش وجود ندارد.</p>`;
  return `<div class="album-grid">${products.map((product, index) => renderAlbumCard(product, { ...options, index })).join("\n")}</div>`;
}

export function renderPage({
  title,
  description,
  canonical,
  active = "",
  main,
  jsonLd = null,
  ogImage = `${SITE_URL}/Images/logo.webp`,
  ogType = "website",
  bodyClass = "",
  scripts = [],
  noindex = false
}) {
  const ld = Array.isArray(jsonLd) ? jsonLd.filter(Boolean) : jsonLd ? [jsonLd] : [];
  return `<!doctype html>
<html lang="fa-IR" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="${noindex ? "noindex, follow" : "index, follow, max-image-preview:large"}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:type" content="${esc(ogType)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:locale" content="fa_IR">
  <meta property="og:site_name" content="NICHERZ">
  <meta property="og:image" content="${esc(ogImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${esc(ogImage)}">
  <meta name="theme-color" content="#0a0a0b">
  <link rel="icon" href="/Images/logo.webp">
  <link rel="preload" as="font" type="font/woff2" href="/font/Vazirmatn-Regular.woff2" crossorigin>
  <link rel="preload" as="font" type="font/woff2" href="/font/Vazirmatn-ExtraBold.woff2" crossorigin>
  <link rel="stylesheet" href="/nicherz.css?v=${ASSET_VERSION}">
  <link rel="stylesheet" href="/toast.css?v=${ASSET_VERSION}">
${ld.map(data => `  <script type="application/ld+json">${json(data)}</script>`).join("\n")}
</head>
<body class="${esc(bodyClass)}">
${renderHeader({ active })}
${main}
${renderFooter()}
  <script src="/toast.js?v=${ASSET_VERSION}"></script>
  <script type="module" src="/header-auth.js?v=${ASSET_VERSION}"></script>
  <script type="module" src="/header-search.js?v=${ASSET_VERSION}"></script>
${scripts.map(src => `  <script type="module" src="${esc(src)}${src.includes("?") ? "&" : "?"}v=${ASSET_VERSION}"></script>`).join("\n")}
</body>
</html>`;
}

export function replaceShell(html, { active = "", title = null, description = null, rtl = true } = {}) {
  let output = String(html);
  if (rtl) output = output.replace(/<html\b[^>]*>/i, '<html lang="fa-IR" dir="rtl">');
  output = output.replace(/<header\b[^>]*class=["'][^"']*(?:shop-header|site-header)[^"']*["'][^>]*>[\s\S]*?<\/header>/i, renderHeader({ active }));
  output = output.replace(/<footer\b[^>]*class=["'][^"']*(?:shop-footer|site-footer)[^"']*["'][^>]*>[\s\S]*?<\/footer>/i, renderFooter());
  output = output.replace(/<link\b[^>]*fonts\.googleapis\.com[^>]*>/gi, "");
  output = output.replace(/<link\b[^>]*fonts\.gstatic\.com[^>]*>/gi, "");
  if (title) output = output.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`);
  if (description) {
    if (/<meta\b[^>]*name=["']description["'][^>]*>/i.test(output)) {
      output = output.replace(/<meta\b[^>]*name=["']description["'][^>]*>/i, `<meta name="description" content="${esc(description)}">`);
    } else {
      output = output.replace(/<\/head>/i, `  <meta name="description" content="${esc(description)}">\n</head>`);
    }
  }
  output = output.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'][^"']*nicherz\.css[^"']*["'][^>]*>/gi, "");
  output = output.replace(/<\/head>/i, `  <link rel="stylesheet" href="/nicherz.css?v=${ASSET_VERSION}">\n</head>`);
  if (!/header-search\.js/.test(output)) {
    output = output.replace(/<\/body>/i, `  <script type="module" src="/header-search.js?v=${ASSET_VERSION}"></script>\n</body>`);
  }
  if (!/header-auth\.js/.test(output)) {
    output = output.replace(/<\/body>/i, `  <script type="module" src="/header-auth.js?v=${ASSET_VERSION}"></script>\n</body>`);
  }
  return output;
}

export function replaceMarker(html, marker, content) {
  const pattern = new RegExp(`<!--\\s*${marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*-->`, "g");
  if (!pattern.test(html)) throw new Error(`Missing marker: ${marker}`);
  return html.replace(pattern, content);
}

export function genreSlug(name) {
  const known = {
    "Thrash Metal": "thrash-metal",
    "Heavy Metal": "heavy-metal",
    "Groove Metal": "groove-metal",
    "Grunge": "grunge",
    "Alternative Rock": "alternative-rock",
    "Alternative Metal": "alternative-metal",
    "Nu Metal": "nu-metal",
    "Hard Rock": "hard-rock",
    "Progressive Rock": "progressive-rock",
    "Progressive Death Metal": "progressive-death-metal",
    "Black Metal": "black-metal",
    "Punk Rock": "punk-rock",
    "Shoegaze": "shoegaze",
    "Ambient": "ambient"
  };
  return known[name] || slugify(name);
}

export function genreLabel(name, fallback = "") {
  const known = {
    "Thrash Metal": "ترش متال",
    "Heavy Metal": "هوی متال",
    "Groove Metal": "گروو متال",
    "Grunge": "گرانج",
    "Alternative Rock": "آلترنتیو راک",
    "Alternative Metal": "آلترنتیو متال",
    "Nu Metal": "نیو متال",
    "Hard Rock": "هارد راک",
    "Progressive Rock": "پروگرسیو راک",
    "Progressive Death Metal": "پروگرسیو دث متال",
    "Black Metal": "بلک متال",
    "Punk Rock": "پانک راک",
    "Shoegaze": "شوگیز",
    "Ambient": "امبینت"
  };
  return fallback || known[name] || name;
}

export function imageForSeo(url) {
  return imageVariant(url, 1200);
}

export function hashId(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}
