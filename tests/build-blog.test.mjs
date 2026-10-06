import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { normalizeProduct } from "../scripts/build-products.mjs";
import {
  buildBlog, excerptFor, fetchPosts, mergeBlogSitemap, normalizePost,
  renderBlogIndexPage, renderBlogPostPage, renderBlogSitemap, renderMarkdown,
  resolveImage, seoFor, validatePosts, validateSlug
} from "../scripts/build-blog.mjs";

const row = (slug = "first-post", overrides = {}) => ({
  id: 1, slug, title: "First post", h1: "The First Post", focus_keyword: "metal jewelry",
  meta_title: "First Post Title", meta_description: "A short meta description.",
  canonical_url: null, cover_image_path: `blog_images/${slug}/cover.png`,
  cover_image_alt: "Cover alt", content: "Hello **world**.", tags: "metal, jewelry",
  is_published: true, published_at: "2026-01-02T03:04:05Z", created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-03T00:00:00Z", ...overrides
});
const post = (slug = "first-post", overrides = {}) => normalizePost(row(slug, overrides));
const mockFetch = rows => async url => ({
  ok: true,
  json: async () => rows.slice(Number(url.searchParams.get("offset")), Number(url.searchParams.get("offset")) + Number(url.searchParams.get("limit")))
});
const productRow = (slug = "band-tee", overrides = {}) => ({
  id: 5, name: "Band Tee", slug, description: " tee", type: "tee", material: "cotton",
  price: 850000, is_active: true, updated_at: "2026-09-01T00:00:00Z",
  categories: [{ name: "Merch", slug: "merch" }],
  product_variants: [{ size: "L", stock: 3 }],
  product_images: [{ storage_path: "panchiko/tee.png", alt_text: "", is_primary: true, sort_order: 1 }],
  ...overrides
});
/* Routes by endpoint so buildBlog's two fetches (blog + products) share one mock. */
const routedFetch = (blogRows, productRows = []) => async url => {
  if (String(url).includes("/rest/v1/products")) {
    return { ok: true, json: async () => productRows };
  }
  return mockFetch(blogRows)(url);
};
const HTACCESS = "RewriteEngine On\nRewriteRule ^blog/([^/]+)/?$ - [R=404,L]\nRewriteRule ^$ index.html [L]\n";

test("PostgREST uses one select, publishable key only, and continues through server-capped pages", async () => {
  const rows = [row("one"), row("two"), row("three")];
  const offsets = [];
  const posts = await fetchPosts({
    pageSize: 2,
    fetchImpl: async (url, init) => {
      assert.equal(url.pathname, "/rest/v1/blog_posts");
      assert.equal(url.searchParams.getAll("select").length, 1);
      assert.match(url.searchParams.get("select"), /h1,slug,focus_keyword,meta_title/);
      assert.equal(url.searchParams.get("is_published"), "eq.true");
      assert.equal(url.searchParams.get("order"), "published_at.desc");
      assert.equal([...url.searchParams.keys()].length, 5);
      assert.match(init.headers.apikey, /^sb_publishable_/);
      assert.equal(Object.keys(init.headers).some(key => key.toLowerCase() === "authorization"), false);
      assert.ok(init.signal instanceof AbortSignal);
      const offset = Number(url.searchParams.get("offset"));
      offsets.push(offset);
      return { ok: true, json: async () => rows.slice(offset, offset + 2) };
    }
  });
  assert.deepEqual(offsets, [0, 2]);
  assert.equal(posts.length, 3);
});

test("fetch fails closed on HTTP, malformed, unpublished, duplicate, and non-public-key inputs", async () => {
  await assert.rejects(fetchPosts({ fetchImpl: async () => ({ ok: false, status: 401 }) }), /401/);
  await assert.rejects(fetchPosts({ fetchImpl: async () => ({ ok: true, json: async () => ({ error: "bad" }) }) }), /array/);
  await assert.rejects(fetchPosts({ fetchImpl: mockFetch([{ ...row(), is_published: false }]) }), /non-public/);
  await assert.rejects(fetchPosts({ fetchImpl: mockFetch([{ ...row("same") }, { ...row("same"), id: 2 }]) }), /Duplicate/);
  await assert.rejects(fetchPosts({ fetchImpl: mockFetch([row("Bad_Slug")]) }), /Invalid/);
  await assert.rejects(fetchPosts({ publishableKey: "service-role-secret", fetchImpl: () => assert.fail("must not fetch") }), /publishable/);
});

test("timeout aborts a stalled blog request", async () => {
  let signal;
  await assert.rejects(fetchPosts({
    timeoutMs: 10,
    fetchImpl: async (_, init) => {
      signal = init.signal;
      return new Promise(() => {});
    }
  }), /timed out/);
  assert.equal(signal.aborted, true);
});

test("slugs are strict lowercase URL keys and unsafe paths never validate", () => {
  for (const slug of ["a", "first-post", "post-2-2", "a".repeat(200)]) {
    assert.equal(validateSlug(slug), slug);
  }
  for (const slug of [null, "", "A", "two words", "تی‌شرت", "a/b", "../x", "a_b", "-x", "x-", "x.", "x—y", "a".repeat(201)]) {
    assert.throws(() => validateSlug(slug), /Invalid/);
  }
});

test("normalizePost fails closed and maps storage, tags and dates", () => {
  const options = { supabaseUrl: "https://production.supabase.co", bucket: "covers" };
  assert.throws(() => normalizePost(row("x", { is_published: false })), /non-public/);
  assert.throws(() => normalizePost(row("x", { title: "   " })), /title/);
  assert.throws(() => normalizePost(row("x", { h1: "" })), /h1/);
  const mapped = normalizePost(row("my-post", {
    cover_image_path: "covers/my-post/a.png",
    tags: " metal , , jewelry ,,",
    meta_title: null,
    content: "Line one\n\nLine two"
  }), options);
  assert.equal(mapped.cover, "https://production.supabase.co/storage/v1/object/public/covers/my-post/a.png");
  assert.deepEqual(mapped.tags, ["metal", "jewelry"]);
  assert.equal(mapped.metaTitle, null);
  assert.equal(mapped.content, "Line one\n\nLine two");
  assert.equal(mapped.coverAlt, "Cover alt");
  assert.equal(resolveImage("javascript:alert(1)", options), "");
  assert.equal(resolveImage("https://evil.example.com/cover.png", options), "https://evil.example.com/cover.png");
  assert.equal(resolveImage("https://production.supabase.co/storage/v1/object/public/other/cover.png", options), "https://production.supabase.co/storage/v1/object/public/other/cover.png");
  assert.equal(resolveImage("https://production.supabase.co/storage/v1/object/sign/other/cover.png", options), "");
});

test("validatePosts rejects duplicate slugs", () => {
  assert.throws(() => validatePosts([post("same"), post("same")]), /Duplicate/);
  assert.equal(validatePosts([post("one"), post("two")]).length, 2);
});

test("markdown is escaped first, then supports the safe subset only", () => {
  const html = renderMarkdown([
    "## Section",
    "",
    "Some **bold** and *italic* with [a link](https://nicherz.ir/shop) and <script>alert(1)</script>.",
    "",
    "- one",
    "- two",
    "",
    "> quoted line",
    "",
    "---",
    "",
    "Line one",
    "Line two"
  ].join("\n"));
  assert.match(html, /<h2>Section<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<a href="https:\/\/nicherz\.ir\/shop" target="_blank" rel="noopener noreferrer">a link<\/a>/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<ul><li>one<\/li><li>two<\/li><\/ul>/);
  assert.match(html, /<blockquote><p>quoted line<\/p><\/blockquote>/);
  assert.match(html, /<hr>/);
  assert.match(html, /<p>Line one<br>Line two<\/p>/);

  const unsafe = renderMarkdown("[click](javascript:alert(1)) and [ok](//nicherz.ir/x)");
  assert.doesNotMatch(unsafe, /<a /);
});

test("heading markers stay forgiving when the author skips the space", () => {
  const html = renderMarkdown([
    "#تک هش",
    "",
    "##بدون فاصله",
    "",
    "###بدون فاصله",
    "",
    ">بدون فاصله",
    "",
    "-بدون فاصله",
    "* هم با فاصله",
    "",
    "####چهار هش"
  ].join("\n"));
  assert.match(html, /<h2>تک هش<\/h2>/);
  assert.match(html, /<h2>بدون فاصله<\/h2>/);
  assert.match(html, /<h3>بدون فاصله<\/h3>/);
  assert.match(html, /<blockquote><p>بدون فاصله<\/p><\/blockquote>/);
  assert.match(html, /<ul><li>بدون فاصله<\/li><li>هم با فاصله<\/li><\/ul>/);
  assert.match(html, /<h3>چهار هش<\/h3>/);
  assert.equal((html.match(/<h1\b/g) || []).length, 0);
});

test("excerptFor strips markdown and truncates with an ellipsis", () => {
  assert.equal(excerptFor({ content: "## Hello\n\n**world** from [NICHERZ](https://nicherz.ir)" }), "Hello world from NICHERZ");
  assert.equal(excerptFor({ content: "x".repeat(200) }).length, 160);
  assert.match(excerptFor({ content: "x".repeat(200) }), /…$/);
  assert.equal(excerptFor({ content: "" }), "");
});

test("seoFor prefers admin SEO fields and keeps canonical absolute", () => {
  const rich = seoFor(post("rich", { meta_title: "Custom Title", meta_description: "Custom description.", canonical_url: "https://nicherz.ir/other" }));
  assert.equal(rich.title, "Custom Title | NICHERZ");
  assert.equal(rich.description, "Custom description.");
  assert.equal(rich.url, "https://nicherz.ir/other");

  const bare = seoFor(post("bare", { meta_title: null, meta_description: null, canonical_url: null }));
  assert.equal(bare.title, "The First Post | NICHERZ");
  assert.equal(bare.url, "https://nicherz.ir/blog/bare");

  const branded = seoFor(post("branded", { meta_title: "Already NICHERZ" }));
  assert.equal(branded.title, "Already NICHERZ");

  const badCanonical = seoFor(post("bad", { canonical_url: "javascript:alert(1)" }));
  assert.equal(badCanonical.url, "https://nicherz.ir/blog/bad");
});

test("post pages carry one H1, Persian shell, article SEO tags and script-safe JSON-LD", () => {
  const html = renderBlogPostPage(post("seo-post", { h1: 'Loud & Proud "Forever" 5 < 6', meta_description: "Desc with <b>markup</b> risk" }));
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /<html lang="fa-IR" dir="rtl">/);
  assert.match(html, /<h1>Loud &amp; Proud &quot;Forever&quot; 5 &lt; 6<\/h1>/);
  assert.match(html, /<div class="blog-content">/);
  assert.match(html, /<meta name="robots" content="index, follow, max-image-preview:large">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/nicherz\.ir\/blog\/seo-post">/);
  assert.match(html, /<meta property="og:type" content="article">/);
  assert.match(html, /<meta property="og:description" content="Desc with markup risk">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/[^"]+blog_images\/seo-post\/cover\.png/);
  assert.match(html, /<img src="https:\/\/[^"]+blog_images\/seo-post\/cover\.png[^"]*" alt="Cover alt" loading="eager" fetchpriority="high">/);
  assert.match(html, /<ul class="blog-tags"><li dir="auto">metal<\/li><li dir="auto">jewelry<\/li><\/ul>/);
  assert.match(html, /<time class="blog-post__date" datetime="2026-01-02T03:04:05Z">/);
  assert.match(html, /<nav class="crumbs" aria-label="مسیر صفحه">/);
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 2);
  assert.ok(!blocks[0][1].includes("< 6"), "raw < must be escaped inside JSON-LD");
  assert.match(blocks[0][1], /\\u003c/);
  const [posting, breadcrumb] = blocks.map(match => JSON.parse(match[1]));
  assert.equal(posting["@type"], "BlogPosting");
  assert.equal(posting.headline, 'Loud & Proud "Forever" 5 < 6');
  assert.equal(posting.inLanguage, "fa");
  assert.equal(breadcrumb["@type"], "BreadcrumbList");
  assert.equal(breadcrumb.itemListElement.length, 3);
  const canonicalPost = renderBlogPostPage(post("canon", { canonical_url: "https://nicherz.ir/blog/other" }));
  assert.match(canonicalPost, /<link rel="canonical" href="https:\/\/nicherz\.ir\/blog\/other">/);
});

test("index pages link every post with a single H1 and handle the empty state", () => {
  const html = renderBlogIndexPage([post("one"), post("two")]);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.equal((html.match(/<h2\b/g) || []).length, 5);
  assert.match(html, /<a class="blog-card" href="https:\/\/nicherz\.ir\/blog\/one">/);
  assert.match(html, /<a class="blog-card" href="https:\/\/nicherz\.ir\/blog\/two">/);
  assert.match(html, /<a href="\/blog" class="is-active" aria-current="page">وبلاگ<\/a>/);
  assert.match(html, /"@type":"Blog"/);
  const empty = renderBlogIndexPage([]);
  assert.match(empty, /هنوز نوشته‌ای منتشر نشده است/);
  assert.doesNotMatch(empty, /blog-card/);
});

test("post pages append suggested album cards from the live catalog", () => {
  const product = normalizeProduct(productRow());
  const html = renderBlogPostPage(post("albums-show"), [product]);
  assert.match(html, /<a class="album-card" href="\/product\/band-tee"/);
  assert.match(html, /آلبوم‌های پیشنهادی/);
  assert.match(html, /class="blog-products__track"/);
  assert.doesNotMatch(html, /data-blog-slide/);

  const bare = renderBlogPostPage(post("albums-bare"));
  assert.doesNotMatch(bare, /blog-products__track/);
  assert.doesNotMatch(bare, /آلبوم‌های پیشنهادی/);
});

test("blog sitemap merge keeps product entries verbatim and replaces stale blog entries", () => {
  const existing = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>https://nicherz.ir/</loc></url>\n<url><loc>https://nicherz.ir/shop</loc></url>\n<url><loc>https://nicherz.ir/product/ok</loc><lastmod>2026-09-14T18:22:50.152Z</lastmod></url>\n<url><loc>https://nicherz.ir/blog</loc></url>\n<url><loc>https://nicherz.ir/blog/old-post</loc><lastmod>2025-01-01T00:00:00.000Z</lastmod></url>\n</urlset>\n`;
  const merged = mergeBlogSitemap(existing, [post("fresh", { updated_at: "2026-02-03T10:00:00Z" })]);
  assert.match(merged, /<url><loc>https:\/\/nicherz\.ir\/product\/ok<\/loc><lastmod>2026-09-14T18:22:50\.152Z<\/lastmod><\/url>/);
  assert.match(merged, /<url><loc>https:\/\/nicherz\.ir\/blog<\/loc><\/url>/);
  assert.match(merged, /<url><loc>https:\/\/nicherz\.ir\/blog\/fresh<\/loc><lastmod>2026-02-03T10:00:00\.000Z<\/lastmod><\/url>/);
  assert.doesNotMatch(merged, /old-post/);
  assert.equal(merged, mergeBlogSitemap(merged, [post("fresh", { updated_at: "2026-02-03T10:00:00Z" })]), "merge must be idempotent");
  assert.throws(() => mergeBlogSitemap("<urlset", []), /urlset/);

  const fresh = renderBlogSitemap([post("no-date", { updated_at: null, published_at: null })]);
  assert.doesNotMatch(fresh, /<lastmod>/);
  const badDate = renderBlogSitemap([{ ...post("bad-date"), updatedAt: "not-a-date", publishedAt: null }]);
  assert.doesNotMatch(badDate, /<lastmod>/);
  assert.match(badDate, /https:\/\/nicherz\.ir\/blog\/bad-date/);
});

test("buildBlog writes directory-per-slug pages, merges the sitemap and removes stale output", async t => {
  const base = process.platform === "win32" ? join(tmpdir(), "opencode") : tmpdir();
  const root = await fs.mkdtemp(join(base, "build-blog-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(join(root, "dist"), { recursive: true });
  await fs.writeFile(join(root, ".htaccess"), HTACCESS);
  await fs.writeFile(join(root, "dist", "sitemap.xml"), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>https://nicherz.ir/</loc></url>\n<url><loc>https://nicherz.ir/product/ok</loc></url>\n</urlset>\n');
  await fs.mkdir(join(root, "dist", "blog", "stale-post"), { recursive: true });
  await fs.writeFile(join(root, "dist", "blog", "stale-post", "index.html"), "stale");

  const options = { root, fetchImpl: routedFetch([row("live-post"), row("second-post", { id: 2 })], [productRow()]) };
  const result = await buildBlog(options);
  assert.equal(result.posts, 2);

  const index = await fs.readFile(join(root, "dist", "blog", "index.html"), "utf8");
  assert.match(index, /https:\/\/nicherz\.ir\/blog\/live-post/);
  const page = await fs.readFile(join(root, "dist", "blog", "live-post", "index.html"), "utf8");
  assert.match(page, /<h1>The First Post<\/h1>/);
  assert.match(page, /<a class="album-card" href="\/product\/band-tee"/);
  await assert.rejects(fs.readFile(join(root, "dist", "blog", "stale-post", "index.html"), "utf8"), /ENOENT/);

  const sitemap = await fs.readFile(join(root, "dist", "sitemap.xml"), "utf8");
  assert.match(sitemap, /https:\/\/nicherz\.ir\/product\/ok/);
  assert.match(sitemap, /https:\/\/nicherz\.ir\/blog</);
  assert.match(sitemap, /https:\/\/nicherz\.ir\/blog\/live-post/);
  assert.match(sitemap, /https:\/\/nicherz\.ir\/blog\/second-post/);
  await assert.rejects(fs.access(join(root, "scripts", ".build-blog-lock")));

  /* Unpublished posts never reach the fetch layer; a follow-up run
     with fewer posts must drop their directories and sitemap rows. */
  await buildBlog({ root, fetchImpl: routedFetch([row("live-post")], [productRow()]) });
  const shrunk = await fs.readFile(join(root, "dist", "sitemap.xml"), "utf8");
  assert.doesNotMatch(shrunk, /second-post/);
  await assert.rejects(fs.readFile(join(root, "dist", "blog", "second-post", "index.html"), "utf8"), /ENOENT/);
});

test("buildBlog refuses to run without the blog rewrite rules", async t => {
  const base = process.platform === "win32" ? join(tmpdir(), "opencode") : tmpdir();
  const root = await fs.mkdtemp(join(base, "build-blog-routing-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(join(root, "dist"), { recursive: true });
  await fs.writeFile(join(root, ".htaccess"), "RewriteEngine On\nRewriteRule ^$ index.html [L]\n");
  await assert.rejects(buildBlog({ root, fetchImpl: () => assert.fail("must not fetch") }), /blog routes/);
});
