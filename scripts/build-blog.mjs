#!/usr/bin/env node
import * as fs from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { formatPrice, normalizeProduct, fetchProducts, loadAlbums, mergeCatalog } from "./build-products.mjs";
import { esc as shellEsc, renderPage, renderAlbumGrid, renderAlbumCard, renderBreadcrumbs, imageVariant, ASSET_VERSION as SHELL_ASSET_VERSION } from "./shell.mjs";

/*
  NICHERZ — blog static page builder.

  Run AFTER `npm run build:products` (the npm `build` script does
  both in order): products owns the dist staging swap and writes a
  products-only sitemap; this builder then adds `dist/blog/**` and
  merges the blog URLs into the freshly generated sitemap.

  Blog pages are plain directories (`dist/blog/<slug>/index.html`),
  so Apache serves them through DirectoryIndex with no per-slug
  rewrite rules. The `.htaccess` only needs the static blog block
  (validated below), and unpublished or renamed posts disappear on
  the next run because `dist/blog` is rebuilt from scratch.
*/

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_URL = "https://nicherz.ir";
const BLOG_INDEX_PATH = "/blog";
const ASSET_VERSION = "2026101608";
const DEFAULTS = {
  supabaseUrl: "https://upuqgnysdzqlxpfehqhp.supabase.co",
  publishableKey: "sb_publishable_6LUu00I0Jyqvufr7RC9Llg_asKqCMTF",
  bucket: "blog_images"
};
const POST_SELECT = "id,title,h1,slug,focus_keyword,meta_title,meta_description,canonical_url,cover_image_path,cover_image_alt,content,tags,is_published,published_at,created_at,updated_at";
const PRODUCT_SELECT = "id,name,slug,description,type,material,price,is_active,updated_at,categories(name,slug),product_variants(size,stock),product_images(storage_path,alt_text,is_primary,sort_order)";
const PRODUCT_LIMIT = 8;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LASTMOD_PATTERN = /^\d{4}-\d\d-\d\d(?:T| )\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d(?::?\d\d)?)$/;

const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
const text = value => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const json = value => JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const trimOrNull = value => { const raw = text(value); return raw || null; };
const blogUrl = slug => `${SITE_URL}${BLOG_INDEX_PATH}/${encodeURIComponent(slug)}`;
const productUrl = slug => `${SITE_URL}/product/${encodeURIComponent(slug)}`;
const blogIndexUrl = `${SITE_URL}${BLOG_INDEX_PATH}`;

export function validateSlug(slug) {
  if (typeof slug !== "string" || !SLUG_PATTERN.test(slug) || slug.length > 200) {
    throw new Error(`Invalid blog slug: ${JSON.stringify(slug)}`);
  }
  return slug;
}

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
    if (!match || match[1] !== bucket) {
      return !localHost && /^\/storage\/v1\/object\/public\//i.test(url.pathname) ? url.href : "";
    }
    raw = match[2];
  } else {
    if (/^[a-z][a-z\d+.-]*:/i.test(raw)) return "";
    raw = raw.replace(/^\/+/, "").replace(/^storage\/v1\/object\/(?:public|sign|authenticated)\//i, "");
    if (raw.startsWith(`${bucket}/`)) raw = raw.slice(bucket.length + 1);
  }
  try {
    const parts = raw.split("/").map(part => decodeURIComponent(part));
    if (parts.some(part => !part || part === "." || part === ".." || /[\\/\x00-\x1f]/.test(part))) return "";
    return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${encodeURIComponent(bucket)}/${parts.map(encodeURIComponent).join("/")}`;
  } catch {
    return "";
  }
}

export function parseTags(value) {
  return String(value ?? "")
    .split(",")
    .map(tag => text(tag))
    .filter(Boolean)
    .slice(0, 12);
}

export function normalizePost(row, options = {}) {
  if (row?.is_published !== true) throw new Error("Blog build contains a non-public post");
  const slug = validateSlug(row.slug);
  const title = text(row.title);
  const h1 = text(row.h1);
  if (!title) throw new Error(`Blog post ${slug} has no title`);
  if (!h1) throw new Error(`Blog post ${slug} has no h1`);
  return {
    id: row.id,
    slug,
    title,
    h1,
    focusKeyword: trimOrNull(row.focus_keyword),
    metaTitle: trimOrNull(row.meta_title),
    metaDescription: trimOrNull(row.meta_description),
    canonicalUrl: trimOrNull(row.canonical_url),
    cover: resolveImage(row.cover_image_path, options),
    coverAlt: trimOrNull(row.cover_image_alt) || h1,
    content: String(row.content ?? ""),
    tags: parseTags(row.tags),
    publishedAt: typeof row.published_at === "string" ? row.published_at : null,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null
  };
}

export function validatePosts(posts) {
  if (!Array.isArray(posts)) throw new Error("Expected a blog post array");
  const slugs = new Set();
  for (const post of posts) {
    const key = validateSlug(post.slug).normalize("NFC");
    if (slugs.has(key)) throw new Error("Duplicate blog slug");
    slugs.add(key);
  }
  return posts;
}

/* =========================================================
   FETCH (PostgREST, publishable key only)
   ========================================================= */

export async function fetchPosts(options = {}) {
  const { supabaseUrl, publishableKey, fetchImpl = globalThis.fetch, timeoutMs = 15000, pageSize = 500, maxPages = 10000 } = { ...DEFAULTS, ...options };
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) throw new Error("A publishable Supabase key is required");
  if (!Number.isInteger(pageSize) || pageSize < 1 || !Number.isFinite(timeoutMs) || timeoutMs < 1) throw new Error("Invalid pagination or timeout settings");
  const posts = [];
  let offset = 0;
  for (let page = 0; page < maxPages; page++) {
    const url = new URL(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/blog_posts`);
    url.search = new URLSearchParams({ select: POST_SELECT, is_published: "eq.true", order: "published_at.desc", limit: String(pageSize), offset: String(offset) });
    const controller = new AbortController();
    let timer;
    try {
      const rows = await Promise.race([
        (async () => {
          const response = await fetchImpl(url, { headers: { apikey: publishableKey, Accept: "application/json" }, signal: controller.signal });
          if (!response.ok) throw new Error(`Supabase request failed (${response.status})`);
          const body = await response.json();
          if (!Array.isArray(body)) throw new Error("Expected a public blog post array");
          return body;
        })(),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error("Public blog request timed out"));
          }, timeoutMs);
        })
      ]);
      posts.push(...rows.map(row => normalizePost(row, options)));
      validatePosts(posts);
      if (rows.length < pageSize) return posts;
      offset += rows.length;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Public blog pagination limit reached");
}

/* =========================================================
   NEW PRODUCTS (for the post-page slideshow)
   ========================================================= */

export async function fetchNewProducts(options = {}, limit = PRODUCT_LIMIT) {
  const { supabaseUrl, publishableKey, fetchImpl = globalThis.fetch, timeoutMs = 15000 } = { ...DEFAULTS, ...options };
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) throw new Error("A publishable Supabase key is required");
  const url = new URL(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/products`);
  url.search = new URLSearchParams({ select: PRODUCT_SELECT, is_active: "eq.true", order: "id.desc", limit: String(limit), offset: "0" });
  const controller = new AbortController();
  let timer;
  try {
    const rows = await Promise.race([
      (async () => {
        const response = await fetchImpl(url, { headers: { apikey: publishableKey, Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) throw new Error(`Supabase request failed (${response.status})`);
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
    return rows.map(row => normalizeProduct(row, { ...options, bucket: "product_image" }));
  } finally {
    clearTimeout(timer);
  }
}

/* =========================================================
   CONTENT (safe minimal markdown)
   ========================================================= */

export function renderMarkdown(source) {
  const escaped = esc(String(source ?? ""));
  const blocks = [];
  let paragraph = [];
  let list = null;

  const inline = line => line
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, (_, label, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);

  const flushParagraph = () => {
    if (paragraph.length) blocks.push(`<p>${paragraph.join("<br>")}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push(`<ul>${list.map(item => `<li>${inline(item)}</li>`).join("")}</ul>`);
    list = null;
  };

  for (const raw of escaped.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flushParagraph(); flushList(); continue; }

    /* Headings: #, ## or ### — a trailing space is optional, so
       Persian typing like "##عنوان" works. A single # also maps
       to <h2> because the page already owns exactly one <h1>. */
    const heading = line.match(/^(#{1,3})\s*(\S.*)$/);
    if (heading) {
      flushParagraph(); flushList();
      const level = heading[1].length === 1 ? 2 : heading[1].length;
      const headingText = inline(heading[2].replace(/^#+\s*/, "").trim());
      blocks.push(`<h${level}>${headingText}</h${level}>`);
      continue;
    }

    if (/^-{3,}$/.test(line)) { flushParagraph(); flushList(); blocks.push("<hr>"); continue; }

    const quote = line.match(/^&gt;\s?(.*)$/);
    if (quote) { flushParagraph(); flushList(); blocks.push(`<blockquote><p>${inline(quote[1])}</p></blockquote>`); continue; }

    const item = line.match(/^-\s*(.*)$|^\*\s+(.*)$/);
    if (item) { flushParagraph(); if (!list) list = []; list.push(item[1] ?? item[2]); continue; }

    flushList();
    paragraph.push(inline(line));
  }

  flushParagraph();
  flushList();
  return blocks.join("\n");
}

export function excerptFor(post, max = 160) {
  const plain = String(post?.content ?? "")
    .replace(/\[([^\]]+)\]\((?:https?:\/\/[^\s)]+|[^)]*)\)/gi, "$1")
    .replace(/[#>*]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return "";
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

/* =========================================================
   SEO
   ========================================================= */

export function seoFor(post) {
  const base = text(post.metaTitle) || post.h1;
  const branded = base.replace(/nicherz/gi, "NICHERZ");
  const title = /nicherz/i.test(base) ? branded : `${base} | NICHERZ`;
  const description = text(post.metaDescription) || excerptFor(post) || post.h1;
  const canonical = post.canonicalUrl && /^https?:\/\//i.test(post.canonicalUrl) ? post.canonicalUrl : blogUrl(post.slug);
  return { title, description, url: canonical };
}

function validLastmod(post) {
  const date = post.updatedAt || post.publishedAt;
  return typeof date === "string" && LASTMOD_PATTERN.test(date) && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString() : null;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fa-IR", { year: "numeric", month: "long", day: "numeric" }).format(date);
}

/* =========================================================
   PAGE CHROME (shared header / footer, mirrors shop pages)
   ========================================================= */

function pageShell({ title, description, canonical, ogType, ogImage, jsonLd, blogActive, main }) {
  return renderPage({
    title,
    description,
    canonical,
    ogType,
    ogImage: ogImage || undefined,
    active: "blog",
    main,
    jsonLd
  });
}

function legacyPageShell({ title, description, canonical, ogType, ogImage, jsonLd, blogActive, main }) {
  const asset = version => `${version}?v=${ASSET_VERSION}`;
  return `<!doctype html>
<html lang="en">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#040404">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="preload" as="font" type="font/woff2" href="/font/IRANSansX_Regular.woff2" crossorigin>
  <link rel="preload" as="font" type="font/woff2" href="/font/IRANSansX_Bold.woff2" crossorigin>
  <link rel="stylesheet" href="${asset("/font-typography.css")}">
  <link rel="stylesheet" href="${asset("/style-shop.css")}">
  <link rel="stylesheet" href="${asset("/blog.css")}">
  <link rel="stylesheet" href="${asset("/toast.css")}">
  <link href="https://fonts.googleapis.com/css2?family=Metal+Mania&display=swap" rel="stylesheet">
  <link rel="icon" href="/Images/logo.webp">
  <link rel="stylesheet" href="${asset("/ui-ux-overrides.css")}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${esc(ogType)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:locale" content="fa_IR">
<meta property="og:site_name" content="NICHERZ">
<meta name="twitter:card" content="${ogImage ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">\n<meta name="twitter:image" content="${esc(ogImage)}">` : ""}
<script type="application/ld+json">${json(jsonLd)}</script>
</head>

<body>

  <div class="smoke-background" aria-hidden="true">
    <div class="smoke smoke-one"></div>
    <div class="smoke smoke-two"></div>
    <div class="smoke smoke-three"></div>
  </div>

  <header class="shop-header">
    <div class="shop-header-inner">
      <div class="brand-wrap" aria-label="Brand logo">
        <div class="brand-mark">
          <img src="/Images/logo.webp" alt="NICHERZ logo" style="width: 100%; height: 100%; object-fit: cover; border-radius: 2px;">
        </div>
        <div class="brand-copy">
          <span class="brand-name">NICHERZ</span>
          <small>BLOG</small>
        </div>
      </div>
      <nav class="header-nav" aria-label="Main navigation">
        <a href="/">HOME</a>
        <a href="/shop">SHOP</a>
        <a href="/blog"${blogActive ? ' class="active-nav" aria-current="page"' : ""}>BLOG</a>
        <a href="/contact">CONTACT</a>
        <div id="auth-nav" class="auth-nav"></div>
      </nav>
      <div class="header-actions">
        <a href="/cart" class="cart-pill" aria-label="Shopping cart">CART <span id="cartHeaderCount">(0)</span></a>
      </div>
    </div>
  </header>

${main}

  <footer class="shop-footer">
    <div class="footer-grid">
      <div class="footer-brand">
        <span class="footer-logo">N</span>
        <div>
          <h3>NICHERZ</h3>
          <p>Curated chaos for the loudest souls.</p>
        </div>
      </div>
      <div class="footer-links">
        <h4>SHOP</h4>
        <a href="/shop?category=band-merch">Band Merch</a>
        <a href="/shop?category=streetwear">Streetwear</a>
        <a href="/shop?category=accessories">Accessories</a>
      </div>
      <div class="footer-links">
        <h4>INFO</h4>
        <a href="/contact">About</a>
        <a href="/blog">Blog</a>
        <a href="#">Shipping</a>
        <a href="#">Support</a>
      </div>
      <div class="footer-links">
        <h4>FOLLOW</h4>
        <a href="https://instagram.com/nicherzz" target="_blank" rel="noopener noreferrer">Instagram</a>
        <a href="https://t.me/nicherz" target="_blank" rel="noopener noreferrer">Telegram</a>
      </div>
    </div>
    <div class="footer-bottom">
      <span>© 2026 NICHERZ</span>
      <span>WEAR THE LEGEND</span>
    </div>
  </footer>

  <script src="${asset("/toast.js")}"></script>
  <script type="module" src="${asset("/header-auth.js")}"></script>

</body>

</html>
`;
}

/* =========================================================
   BLOG POST PAGE
   ========================================================= */

export function renderBlogPostPage(post, products = []) {
  const { title, description, url } = seoFor(post);
  const productsSection = products.length
    ? `<section class="blog-products" aria-labelledby="blogProductsTitle">
      <div class="blog-products__head">
        <h2 id="blogProductsTitle">آلبوم‌های پیشنهادی</h2>
        <p>از فروشگاه NICHERZ</p>
      </div>
      <div class="blog-products__track">
${products.map(product => renderAlbumCard(product)).join("\n")}
      </div>
    </section>`
    : "";
  const carouselScript = "";
  const data = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.h1,
    description,
    url,
    mainEntityOfPage: url,
    inLanguage: "fa",
    datePublished: post.publishedAt || undefined,
    dateModified: validLastmod(post) || undefined,
    author: { "@type": "Organization", name: "NICHERZ" },
    publisher: { "@type": "Organization", name: "NICHERZ", logo: { "@type": "ImageObject", url: `${SITE_URL}/Images/logo.webp` } }
  };
  if (post.focusKeyword) data.keywords = post.focusKeyword;
  if (post.cover) data.image = post.cover;
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "خانه", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "بلاگ", item: blogIndexUrl },
      { "@type": "ListItem", position: 3, name: post.h1, item: url }
    ]
  };
  const dateLine = post.publishedAt
    ? `<time class="blog-post__date" datetime="${esc(post.publishedAt)}">${esc(formatDate(post.publishedAt))}</time>`
    : "";
  const coverFigure = post.cover
    ? `<figure class="blog-cover"><img src="${esc(imageVariant(post.cover, 1200))}" alt="${esc(post.coverAlt)}" loading="eager" fetchpriority="high"></figure>`
    : "";
  const tags = post.tags.length
    ? `<ul class="blog-tags">${post.tags.map(tag => `<li dir="auto">${esc(tag)}</li>`).join("")}</ul>`
    : "";
  const main = `<main class="blog-page wrap">
    ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { href: "/blog", label: "وبلاگ" }, { label: post.h1 }])}

    <article class="blog-post">

      <header class="blog-post__head">
        <p class="kicker">وبلاگ NICHERZ</p>
        <h1>${esc(post.h1)}</h1>
        ${dateLine}
      </header>

      ${coverFigure}

      <div class="blog-content">
${renderMarkdown(post.content)}
      </div>

      ${tags}

    </article>

${productsSection}

  </main>`;
  return pageShell({
    title,
    description,
    canonical: url,
    ogType: "article",
    ogImage: post.cover,
    jsonLd: [data, breadcrumbs],
    blogActive: false,
    main
  });
}

/* =========================================================
   BLOG INDEX PAGE
   ========================================================= */

export function renderBlogIndexPage(posts) {
  const title = "وبلاگ NICHERZ | آلبوم، بند و صحنه";
  const description = "نوشته‌های NICHERZ درباره آلبوم‌های فیزیکی متال و راک، تاریخ بندها و فرهنگ شنیدن آلبوم کامل.";
  const cards = posts.map(post => {
    const { url } = seoFor(post);
    const cover = post.cover
      ? `<img src="${esc(imageVariant(post.cover, 800))}" alt="${esc(post.coverAlt)}" loading="lazy">`
      : `<div class="blog-card__placeholder">N</div>`;
    const date = post.publishedAt
      ? `<time class="blog-card__date" datetime="${esc(post.publishedAt)}">${esc(formatDate(post.publishedAt))}</time>`
      : "";
    return `<a class="blog-card" href="${esc(url)}">
        <div class="blog-card__cover">${cover}</div>
        <div class="blog-card__body">
          ${date}
          <h2>${esc(post.h1)}</h2>
          <p>${esc(excerptFor(post) || post.h1)}</p>
          <span class="blog-card__more">ادامه مطلب ←</span>
        </div>
      </a>`;
  }).join("\n");
  const grid = posts.length
    ? `<div class="blog-grid">\n${cards}\n    </div>`
    : `<p class="empty-state">هنوز نوشته‌ای منتشر نشده است.</p>`;
  const data = {
    "@context": "https://schema.org",
    "@type": "Blog",
    name: "NICHERZ Blog",
    url: blogIndexUrl,
    description,
    inLanguage: "fa"
  };
  const main = `<main class="blog-page wrap">
    ${renderBreadcrumbs([{ href: "/", label: "خانه" }, { label: "وبلاگ" }])}

    <header class="blog-page__head">
      <p class="kicker">وبلاگ</p>
      <h1>داستان آلبوم‌ها و صحنه‌ای که ساختشان</h1>
      <p>نوشته‌هایی درباره آلبوم‌های فیزیکی، تاریخ بندها و چیزهایی که در استریم کردن گم می‌شوند.</p>
    </header>

    ${grid}

  </main>`;
  return pageShell({
    title,
    description,
    canonical: blogIndexUrl,
    ogType: "website",
    ogImage: "",
    jsonLd: data,
    blogActive: true,
    main
  });
}

/* =========================================================
   SITEMAP
   ========================================================= */

export function renderBlogSitemap(posts) {
  const urls = [blogIndexUrl].map(path => `<url><loc>${esc(path)}</loc></url>`);
  for (const post of posts) {
    const lastmod = validLastmod(post);
    urls.push(`<url><loc>${esc(blogUrl(post.slug))}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

export function mergeBlogSitemap(existing, posts) {
  const source = String(existing ?? "");
  if (!/<urlset[\s>]/.test(source)) throw new Error("Sitemap has no urlset");
  const kept = [];
  for (const match of source.match(/<url>[\s\S]*?<\/url>/g) || []) {
    const loc = (match.match(/<loc>([\s\S]*?)<\/loc>/) || [])[1] || "";
    if (loc === blogIndexUrl || loc.startsWith(`${blogIndexUrl}/`)) continue;
    kept.push(match);
  }
  const fresh = renderBlogSitemap(posts)
    .match(/<url>[\s\S]*?<\/url>/g) || [];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...kept, ...fresh].join("\n")}\n</urlset>\n`;
}

/* =========================================================
   BUILD
   ========================================================= */

export async function buildBlog(options = {}) {
  const { root = ROOT, io = fs } = options;
  const output = join(root, "dist");
  const lock = join(root, "scripts", ".build-blog-lock");
  await io.mkdir(lock, { recursive: true });
  try {
    const routing = await io.readFile(join(root, ".htaccess"), "utf8");
    if (!/^RewriteEngine\s+On\s*$/im.test(routing)) throw new Error("Root routing requires RewriteEngine On");
    if (!/RewriteRule\s+\^blog\//.test(routing)) throw new Error("Root .htaccess is missing the blog routes");

    const posts = validatePosts(await fetchPosts(options));
    const albums = await loadAlbums(io, join(root, "data", "albums.json"));
    const catalog = mergeCatalog(await fetchProducts({ ...options, bucket: "product_image" }), albums);
    const products = [...catalog].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, PRODUCT_LIMIT);

    let sitemap = "";
    try {
      sitemap = await io.readFile(join(output, "sitemap.xml"), "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }

    /* dist/blog is rebuilt from scratch so unpublished,
       renamed or deleted posts can never leave stale pages. */
    await io.rm(join(output, "blog"), { recursive: true, force: true });
    await io.mkdir(join(output, "blog"), { recursive: true });
    await io.writeFile(join(output, "blog", "index.html"), renderBlogIndexPage(posts), "utf8");
    for (const post of posts) {
      await io.mkdir(join(output, "blog", post.slug), { recursive: true });
      await io.writeFile(join(output, "blog", post.slug, "index.html"), renderBlogPostPage(post, products), "utf8");
    }

    if (sitemap) {
      await io.writeFile(join(output, "sitemap.xml"), mergeBlogSitemap(sitemap, posts), "utf8");
    } else {
      console.warn("No dist/sitemap.xml found — run `npm run build:products` first. Writing a blog-only sitemap.");
      await io.writeFile(join(output, "sitemap.xml"), renderBlogSitemap(posts), "utf8");
    }

    return { posts: posts.length, output };
  } finally {
    await io.rm(lock, { recursive: true, force: true }).catch(() => {});
  }
}

/* =========================================================
   START
   ========================================================= */

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildBlog({
    supabaseUrl: process.env.SUPABASE_URL || DEFAULTS.supabaseUrl,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || DEFAULTS.publishableKey,
    bucket: process.env.SUPABASE_BLOG_BUCKET || DEFAULTS.bucket
  }).then(result => console.log(`Built ${result.posts} public blog pages in ${result.output}`)).catch(error => {
    console.error(`Blog build failed: ${error.message}`);
    process.exitCode = 1;
  });
}




