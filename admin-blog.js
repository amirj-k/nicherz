import { supabase } from "./js/supabase.js";

/* =========================================================
   STATE
   ========================================================= */

let currentUser = null;
let posts = [];

let editingPostId = null;
let editingCoverPath = null;
let isSavingPost = false;
let hasPartialPostSave = false;
let slugTouched = false;

let blogSection = null;
let blogList = null;
let blogEmpty = null;
let blogSearch = null;

let blogFormModal = null;
let blogForm = null;
let blogFormTitle = null;
let blogSubmitButton = null;

let blogCoverInput = null;
let blogCoverPreview = null;
let blogCoverPreviewText = null;

let blogPublishedInput = null;
let blogSlugInput = null;
let blogSlugHint = null;
let blogMetaTitleCount = null;
let blogMetaDescCount = null;
let blogSerpUrl = null;
let blogSerpTitle = null;
let blogSerpDesc = null;

let blogContentInput = null;
let blogPreviewToggle = null;
let blogContentPreview = null;
let isPreviewMode = false;

const STATUS_PUBLISHED = true;
const BLOG_BUCKET = "blog_images";
const SITE_ORIGIN = "https://nicherz.ir";
const META_TITLE_GUIDE = 60;
const META_DESCRIPTION_GUIDE = 160;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/* =========================================================
   HELPERS
   ========================================================= */

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatDate(value) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

function formatNumber(value) {
  return new Intl.NumberFormat("fa-IR").format(
    Number(value) || 0
  );
}

function slugify(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function getPublicCoverUrl(storagePath) {
  if (!storagePath) {
    return "";
  }

  const raw = String(storagePath).trim();

  if (!raw) {
    return "";
  }

  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }

  let path = raw.replace(/^\/+/, "");

  if (path.startsWith("blog_images/")) {
    path = path.slice("blog_images/".length);
  }

  const { data } = supabase.storage
    .from(BLOG_BUCKET)
    .getPublicUrl(path);

  return data?.publicUrl || "";
}

function countCharacters(value) {
  return String(value ?? "").trim().length;
}

function showBlogMessage(
  message,
  type = "success"
) {
  if (
    type === "error" &&
    typeof window.showError === "function"
  ) {
    window.showError(message, "خطای وبلاگ");

    return;
  }

  if (
    type === "success" &&
    typeof window.showSuccess === "function"
  ) {
    window.showSuccess(message, "✓ وبلاگ");

    return;
  }

  console[
    type === "error" ? "error" : "log"
  ](message);
}

/* =========================================================
   ADMIN ACCESS
   ========================================================= */

async function getCurrentUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) {
    if (
      error?.name !== "AuthSessionMissingError" &&
      !/auth session missing/i.test(error?.message || "")
    ) {
      console.error(
        "Blog admin auth check failed:",
        error
      );
    }

    return null;
  }

  return user || null;
}

async function isCurrentUserAdmin() {
  if (!currentUser) {
    return false;
  }

  const {
    data,
    error,
  } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) {
    console.error(
      "Blog admin role check failed:",
      error
    );

    return false;
  }

  return data?.role === "admin";
}

/* =========================================================
   LOAD DATA
   ========================================================= */

async function loadPosts() {
  const {
    data,
    error,
  } = await supabase
    .from("blog_posts")
    .select(`
      id,
      author_id,
      title,
      h1,
      slug,
      focus_keyword,
      meta_title,
      meta_description,
      canonical_url,
      cover_image_path,
      cover_image_alt,
      content,
      tags,
      is_published,
      published_at,
      created_at,
      updated_at
    `)
    .order("created_at", {
      ascending: false,
    });

  if (error) {
    throw error;
  }

  posts = data || [];
}

/* =========================================================
   UI CREATION
   ========================================================= */

function buildBlogSection() {
  if (
    !document.getElementById("adminContent")
  ) {
    return;
  }

  const host =
    document.getElementById("adminContent");

  if (
    document.getElementById("adminBlogSection")
  ) {
    return;
  }

  const wrapper =
    document.createElement("section");

  wrapper.id = "adminBlogSection";

  wrapper.className =
    "admin-card admin-blog-section";

  wrapper.innerHTML = `
    <div class="admin-card-header">

      <div class="admin-section-number">
        04
      </div>

      <div>
        <h2>
          مدیریت وبلاگ
        </h2>

        <p>
          مدیریت نوشته‌ها و تنظیمات سئو
        </p>
      </div>

      <div class="admin-blog-actions">

        <input
          id="adminBlogSearch"
          class="admin-blog-search"
          type="search"
          placeholder="جستجوی نوشته…"
          autocomplete="off"
        >

        <button
          id="adminAddBlogBtn"
          class="admin-blog-add-button"
          type="button"
        >
          + نوشته جدید
        </button>

      </div>

    </div>

    <div
      id="adminBlogGrid"
      class="admin-blog-grid"
    ></div>

    <div
      id="adminBlogEmpty"
      class="admin-blog-empty"
      hidden
    >
      نوشته‌ای پیدا نشد
    </div>
  `;

  host.appendChild(wrapper);

  blogSection = wrapper;

  blogList = wrapper.querySelector(
    "#adminBlogGrid"
  );

  blogEmpty = wrapper.querySelector(
    "#adminBlogEmpty"
  );

  blogSearch = wrapper.querySelector(
    "#adminBlogSearch"
  );

  wrapper
    .querySelector("#adminAddBlogBtn")
    .addEventListener(
      "click",
      () => openBlogEditor()
    );

  blogSearch.addEventListener(
    "input",
    renderPosts
  );

  buildEditorModal();
}

/* =========================================================
   BLOG EDITOR MODAL
   ========================================================= */

function buildEditorModal() {
  if (
    document.getElementById("adminBlogEditor")
  ) {
    return;
  }

  const modal =
    document.createElement("div");

  modal.id = "adminBlogEditor";

  modal.className = "admin-blog-editor";

  modal.hidden = true;

  modal.innerHTML = `
    <div
      class="admin-blog-editor-backdrop"
      data-close-blog-editor
    ></div>

    <div class="admin-blog-editor-box">

      <button
        type="button"
        class="admin-blog-editor-close"
        id="adminBlogEditorClose"
        aria-label="Close"
      >
        ×
      </button>

      <div class="admin-blog-editor-header">

        <div class="admin-blog-editor-kicker">
          مدیریت وبلاگ
        </div>

        <h2 id="adminBlogFormTitle">
          نوشته جدید
        </h2>

      </div>

      <form
        id="adminBlogForm"
        class="admin-blog-form"
      >

        <!-- POST TITLE (internal) -->

        <div class="admin-blog-form-field">

          <label for="adminBlogTitle">
            عنوان داخلی نوشته
          </label>

          <input
            id="adminBlogTitle"
            name="title"
            required
            maxlength="160"
          >

        </div>

        <!-- PAGE H1 -->

        <div class="admin-blog-form-field">

          <label for="adminBlogH1">
            تیتر اصلی صفحه *
          </label>

          <input
            id="adminBlogH1"
            name="h1"
            required
            maxlength="160"
            placeholder="تیتر اصلی یکتای صفحه"
          >

        </div>

        <!-- SLUG -->

        <div class="admin-blog-form-field">

          <label for="adminBlogSlug">
            اسلاگ *
          </label>

          <input
            id="adminBlogSlug"
            name="slug"
            maxlength="180"
            placeholder="best-metal-albums-2026"
          >

          <p
            id="adminBlogSlugHint"
            class="admin-blog-field-hint"
          ></p>

        </div>

        <!-- کلمه کلیدی اصلی -->

        <div class="admin-blog-form-field">

          <label for="adminBlogFocusKeyword">
            کلمه کلیدی اصلی
          </label>

          <input
            id="adminBlogFocusKeyword"
            name="focus_keyword"
            maxlength="120"
            placeholder="آلبوم متال"
          >

        </div>

        <!-- META TITLE -->

        <div class="admin-blog-form-field">

          <label for="adminBlogMetaTitle">
            عنوان متا (تگ عنوان)
          </label>

          <input
            id="adminBlogMetaTitle"
            name="meta_title"
            maxlength="120"
          >

          <p
            id="adminBlogMetaTitleCount"
            class="admin-blog-counter"
          ></p>

        </div>

        <!-- توضیحات متا -->

        <div class="admin-blog-form-field">

          <label for="adminBlogMetaDescription">
            توضیحات متا
          </label>

          <textarea
            id="adminBlogMetaDescription"
            name="meta_description"
            maxlength="320"
          ></textarea>

          <p
            id="adminBlogMetaDescCount"
            class="admin-blog-counter"
          ></p>

        </div>

        <!-- CANONICAL URL -->

        <div class="admin-blog-form-field full">

          <label for="adminBlogCanonical">
            آدرس کانونیکال (اختیاری)
          </label>

          <input
            id="adminBlogCanonical"
            name="canonical_url"
            maxlength="320"
            placeholder="https://nicherz.ir/blog/..."
          >

        </div>

        <!-- محتوا -->

        <div class="admin-blog-form-field full">

          <label for="adminBlogContent">
            محتوا
          </label>

          <div
            id="adminBlogToolbar"
            class="admin-blog-toolbar"
            role="toolbar"
            aria-label="قالب‌بندی مارک‌داون"
          >

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="h2"
              title="تیتر ۲ — در وبلاگ به‌صورت <h2> نمایش داده می‌شود"
            >H2</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="h3"
              title="تیتر ۳ — در وبلاگ به‌صورت <h3> نمایش داده می‌شود"
            >H3</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="bold"
              title="ضخیم"
            >B</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="italic"
              title="مورب"
            >I</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="list"
              title="فهرست نقطه‌ای"
            >•</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="quote"
              title="نقل‌قول"
            >Q</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="link"
              title="افزودن لینک"
            >A</button>

            <span class="admin-blog-toolbar-spacer"></span>

            <button
              type="button"
              id="adminBlogPreviewToggle"
              class="admin-blog-tool admin-blog-tool-check"
              aria-pressed="false"
            >پیش‌نمایش زنده</button>

          </div>

          <textarea
            id="adminBlogContent"
            class="admin-blog-content-input"
            name="content"
            dir="auto"
            lang="fa"
          ></textarea>

          <p class="admin-blog-content-guide">
            # یا ## برای تیتر (H2 ضخیم) &nbsp;·&nbsp; ### برای زیرتیتر (H3) &nbsp;·&nbsp; **ضخیم** &nbsp;·&nbsp; *مورب* &nbsp;·&nbsp; - فهرست &nbsp;·&nbsp; &gt; نقل‌قول &nbsp;·&nbsp; [متن](https://link) &nbsp;·&nbsp; --- جداکننده — فاصله بعد از # اختیاری است و هر نشانه تیتر به‌صورت خودکار به &lt;h2&gt; / &lt;h3&gt; واقعی تبدیل می‌شود.
          </p>

          <div
            id="adminBlogContentPreview"
            class="admin-blog-content-preview"
            dir="rtl"
            lang="fa"
            hidden
          ></div>

        </div>

        <!-- TAGS -->

        <div class="admin-blog-form-field full">

          <label for="adminBlogTags">
            برچسب‌ها (با کاما جدا شود)
          </label>

          <input
            id="adminBlogTags"
            name="tags"
            maxlength="300"
            placeholder="آلبوم متال، آلبوم فیزیکی، خرید آلبوم"
          >

        </div>

        <!-- COVER PREVIEW -->

        <div
          class="admin-blog-cover-preview"
          id="adminBlogCoverPreview"
        >

          <span id="adminBlogCoverPreviewText">
            تصویر کاور انتخاب نشده
          </span>

        </div>

        <!-- تصویر کاور -->

        <div class="admin-blog-form-field">

          <label for="adminBlogCover">
            تصویر کاور
          </label>

          <input
            id="adminBlogCover"
            name="cover"
            type="file"
            accept="image/*"
          >

        </div>

        <!-- COVER ALT -->

        <div class="admin-blog-form-field">

          <label for="adminBlogCoverAlt">
            متن جایگزین تصویر کاور
          </label>

          <input
            id="adminBlogCoverAlt"
            name="cover_image_alt"
            maxlength="160"
            placeholder="توضیح تصویر برای سئو و دسترس‌پذیری"
          >

        </div>

        <!-- SEO PREVIEW -->

        <div class="admin-blog-serp">

          <p class="admin-blog-serp-label">
            پیش‌نمایش جستجوی گوگل
          </p>

          <p
            id="adminBlogSerpUrl"
            class="admin-blog-serp-url"
          ></p>

          <p
            id="adminBlogSerpTitle"
            class="admin-blog-serp-title"
          ></p>

          <p
            id="adminBlogSerpDesc"
            class="admin-blog-serp-desc"
          ></p>

        </div>

        <!-- PUBLISHED -->

        <div class="admin-blog-form-switch">

          <span>
            انتشار نوشته / نمایش در وبلاگ
          </span>

          <label class="admin-blog-toggle">

            <input
              id="adminBlogPublished"
              name="is_published"
              type="checkbox"
            >

            <span
              class="admin-blog-toggle-track"
            ></span>

          </label>

        </div>

        <!-- FOOTER -->

        <div class="admin-blog-form-footer">

          <button
            id="adminBlogCancelBtn"
            type="button"
            class="admin-blog-form-cancel"
          >
            انصراف
          </button>

          <button
            id="adminBlogSubmitBtn"
            type="submit"
            class="admin-blog-form-submit"
          >
            ذخیره نوشته
          </button>

        </div>

      </form>

    </div>
  `;

  document.body.appendChild(modal);

  blogFormModal = modal;

  blogForm = modal.querySelector(
    "#adminBlogForm"
  );

  blogFormTitle = modal.querySelector(
    "#adminBlogFormTitle"
  );

  blogSubmitButton = modal.querySelector(
    "#adminBlogSubmitBtn"
  );

  blogCoverInput = modal.querySelector(
    "#adminBlogCover"
  );

  blogCoverPreview = modal.querySelector(
    "#adminBlogCoverPreview"
  );

  blogCoverPreviewText = modal.querySelector(
    "#adminBlogCoverPreviewText"
  );

  blogPublishedInput = modal.querySelector(
    "#adminBlogPublished"
  );

  blogSlugInput = modal.querySelector(
    "#adminBlogSlug"
  );

  blogSlugHint = modal.querySelector(
    "#adminBlogSlugHint"
  );

  blogMetaTitleCount = modal.querySelector(
    "#adminBlogMetaTitleCount"
  );

  blogMetaDescCount = modal.querySelector(
    "#adminBlogMetaDescCount"
  );

  blogSerpUrl = modal.querySelector(
    "#adminBlogSerpUrl"
  );

  blogSerpTitle = modal.querySelector(
    "#adminBlogSerpTitle"
  );

  blogSerpDesc = modal.querySelector(
    "#adminBlogSerpDesc"
  );

  blogContentInput = modal.querySelector(
    "#adminBlogContent"
  );

  blogPreviewToggle = modal.querySelector(
    "#adminBlogPreviewToggle"
  );

  blogContentPreview = modal.querySelector(
    "#adminBlogContentPreview"
  );

  modal
    .querySelector("#adminBlogToolbar")
    .addEventListener(
      "click",
      handleBlogToolbarClick
    );

  modal
    .querySelector("#adminBlogEditorClose")
    .addEventListener(
      "click",
      closeBlogEditor
    );

  modal
    .querySelector("#adminBlogCancelBtn")
    .addEventListener(
      "click",
      closeBlogEditor
    );

  modal
    .querySelectorAll(
      "[data-close-blog-editor]"
    )
    .forEach((element) => {
      element.addEventListener(
        "click",
        closeBlogEditor
      );
    });

  blogCoverInput.addEventListener(
    "change",
    handleCoverPreview
  );

  blogForm.addEventListener(
    "input",
    handleEditorInput
  );

  blogForm.addEventListener(
    "submit",
    handleBlogSubmit
  );

  modal.addEventListener(
    "click",
    (event) => {
      event.stopPropagation();
    }
  );
}

/* =========================================================
   SEO LIVE HELPERS
   ========================================================= */

function updateSlugHint() {
  if (!blogSlugHint || !blogSlugInput) {
    return;
  }

  const slug = slugify(
    blogSlugInput.value
  );

  blogSlugHint.textContent = slug
    ? `URL: ${SITE_ORIGIN}/blog/${slug}`
    : `URL: ${SITE_ORIGIN}/blog/نام-نوشته`;
}

function updateCounter(
  element,
  value,
  guide
) {
  if (!element) {
    return;
  }

  const length =
    countCharacters(value);

  element.textContent =
    `${length} / ${guide} کاراکتر`;

  element.classList.toggle(
    "over",
    length > guide
  );

  element.classList.toggle(
    "good",
    length > 0 && length <= guide
  );
}

function updateSerpPreview() {
  if (!blogForm) {
    return;
  }

  const slug = slugify(
    blogSlugInput?.value
  );

  const metaTitle =
    String(
      blogForm.elements.meta_title.value
    ).trim();

  const metaDescription =
    String(
      blogForm.elements.meta_description.value
    ).trim();

  const h1 =
    String(
      blogForm.elements.h1.value
    ).trim();

  if (blogSerpUrl) {
    blogSerpUrl.textContent = slug
      ? `${SITE_ORIGIN}/blog/${slug}`
      : `${SITE_ORIGIN}/blog/…`;
  }

  if (blogSerpTitle) {
    blogSerpTitle.textContent =
      metaTitle || h1 || "عنوان متا…";
  }

  if (blogSerpDesc) {
    blogSerpDesc.textContent =
      metaDescription ||
      "توضیحات متا…";
  }

  updateCounter(
    blogMetaTitleCount,
    metaTitle,
    META_TITLE_GUIDE
  );

  updateCounter(
    blogMetaDescCount,
    metaDescription,
    META_DESCRIPTION_GUIDE
  );
}

function handleEditorInput(event) {
  if (
    event.target === blogSlugInput
  ) {
    slugTouched = true;
  }

  if (
    event.target === blogContentInput
  ) {
    refreshBlogContentPreview();
  }

  if (
    !isSavingPost &&
    editingPostId === null &&
    !slugTouched
  ) {
    const source =
      event.target.name === "h1"
        ? event.target.value
        : blogForm?.elements.h1?.value ||
          blogForm?.elements.title?.value;

    if (blogSlugInput) {
      blogSlugInput.value =
        slugify(source);
    }
  }

  updateSlugHint();
  updateSerpPreview();
}

/* =========================================================
   ابزار قالب‌بندی محتوا (markdown toolbar + live preview)

   The preview mirrors the exact safe-subset markdown the
   build script renders (`renderMarkdown` in
   scripts/build-blog.mjs), so what the admin sees here is
   what the public blog page produces at build time.
   ========================================================= */

function renderPreviewMarkdown(source) {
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

  for (const raw of escapeHtml(String(source ?? "")).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flushParagraph(); flushList(); continue; }

    /* Mirrors renderMarkdown in scripts/build-blog.mjs:
       #, ## or ### render as headings (space optional, single #
       maps to H2), > as blockquote, dash/asterisk as list items. */
    const heading = line.match(/^(#{1,3})\s*(\S.*)$/);
    if (heading) {
      flushParagraph();
      flushList();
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

function refreshBlogContentPreview() {
  if (
    !isPreviewMode ||
    !blogContentPreview ||
    !blogContentInput
  ) {
    return;
  }

  const html = renderPreviewMarkdown(blogContentInput.value);

  blogContentPreview.innerHTML = html
    ? html
    : `<p class="admin-blog-preview-empty">محتوا خالی است — در حالت WRITE تایپ کنید.</p>`;
}

function setBlogPreviewMode(enabled) {
  isPreviewMode = Boolean(enabled);

  if (blogContentInput) {
    blogContentInput.hidden = isPreviewMode;
  }

  if (blogContentPreview) {
    blogContentPreview.hidden = !isPreviewMode;
  }

  if (blogPreviewToggle) {
    blogPreviewToggle.setAttribute(
      "aria-pressed",
      isPreviewMode ? "true" : "false"
    );

    blogPreviewToggle.textContent = isPreviewMode
      ? "نوشتن"
      : "پیش‌نمایش زنده";
  }

  refreshBlogContentPreview();
}

function handleBlogToolbarClick(event) {
  const toolButton =
    event.target.closest("[data-blog-tool]");

  if (toolButton && !toolButton.id) {
    event.preventDefault();
    applyBlogTool(toolButton.dataset.blogTool);
    return;
  }

  if (
    event.target.closest("#adminBlogPreviewToggle")
  ) {
    setBlogPreviewMode(!isPreviewMode);
  }
}

function applyBlogTool(action) {
  if (!blogContentInput) {
    return;
  }

  const textarea = blogContentInput;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const value = textarea.value;
  const selected = value.slice(start, end);

  let nextValue;
  let nextStart;
  let nextEnd;

  if (
    action === "h2" ||
    action === "h3" ||
    action === "list" ||
    action === "quote"
  ) {
    const prefix =
      action === "h2"
        ? "## "
        : action === "h3"
          ? "### "
          : action === "list"
            ? "- "
            : "> ";

    const marker =
      action === "h2"
        ? /^#{2,3}\s*/
        : action === "h3"
          ? /^#{2,3}\s*/
          : action === "list"
            ? /^[-*]\s*/
            : /^>\s*/;

    const firstLineBreak =
      value.lastIndexOf("\n", Math.max(start - 1, 0)) + 1;

    const lastLineBreak = value.indexOf("\n", end);

    const blockEnd =
      lastLineBreak === -1
        ? value.length
        : lastLineBreak;

    const target = value.slice(firstLineBreak, blockEnd) || selected || "متن";

    const transformed = target
      .split("\n")
      .map(line =>
        line.trim()
          ? `${prefix}${line.replace(marker, "")}`
          : line
      )
      .join("\n");

    nextValue =
      value.slice(0, firstLineBreak) +
      transformed +
      value.slice(blockEnd);

    nextStart = firstLineBreak + prefix.length;
    nextEnd = firstLineBreak + transformed.length;
  } else if (action === "link") {
    const isBareUrl =
      /^https?:\/\/\S+$/i.test(selected.trim());

    const snippet = isBareUrl
      ? `[متن](${selected.trim()})`
      : `[${selected || "متن"}](https://)`;

    nextValue =
      value.slice(0, start) +
      snippet +
      value.slice(end);

    if (isBareUrl) {
      nextStart = start + snippet.length - 1;
      nextEnd = nextStart;
    } else {
      /* Select the "https://" placeholder so the first
         keystroke replaces it with the real URL. */
      nextStart = start + snippet.length - 9;
      nextEnd = start + snippet.length - 1;
    }
  } else {
    const wrapper =
      action === "bold"
        ? "**"
        : action === "italic"
          ? "*"
          : "";

    const body = selected || "متن";

    nextValue =
      value.slice(0, start) +
      wrapper +
      body +
      wrapper +
      value.slice(end);

    nextStart = start + wrapper.length;
    nextEnd = start + wrapper.length + body.length;
  }

  textarea.value = nextValue;

  textarea.focus();

  textarea.setSelectionRange(nextStart, nextEnd);

  refreshBlogContentPreview();
}

/* =========================================================
   تصویر کاور PREVIEW
   ========================================================= */

function showCoverPreview(src) {
  if (!blogCoverPreview) {
    return;
  }

  blogCoverPreview.innerHTML = "";

  const img =
    document.createElement("img");

  img.src = src;
  img.alt = "Cover preview";

  blogCoverPreview.appendChild(img);
}

function resetCoverPreview() {
  if (!blogCoverPreview) {
    return;
  }

  blogCoverPreview.innerHTML = `
    <span id="adminBlogCoverPreviewText">
      تصویر کاور انتخاب نشده
    </span>
  `;

  blogCoverPreviewText =
    blogCoverPreview.querySelector(
      "#adminBlogCoverPreviewText"
    );
}

function handleCoverPreview() {
  const file =
    blogCoverInput?.files?.[0];

  if (!file) {
    return;
  }

  const url =
    URL.createObjectURL(file);

  showCoverPreview(url);
}

/* =========================================================
   EDITOR
   ========================================================= */

function resetEditor() {
  editingPostId = null;
  editingCoverPath = null;
  hasPartialPostSave = false;
  slugTouched = false;

  if (blogForm) {
    blogForm.reset();
  }

  if (blogPublishedInput) {
    blogPublishedInput.checked = false;
  }

  resetCoverPreview();

  setBlogPreviewMode(false);

  updateSlugHint();
  updateSerpPreview();

  if (blogSubmitButton) {
    blogSubmitButton.textContent =
      "ذخیره نوشته";
  }
}

function openBlogEditor(postId = null) {
  if (isSavingPost) {
    return;
  }

  resetEditor();

  /* =====================================================
     نوشته جدید
     ===================================================== */

  if (postId === null) {
    blogFormTitle.textContent =
      "نوشته جدید";

    blogFormModal.hidden = false;

    document.body.style.overflow =
      "hidden";

    blogForm.elements.title.focus();

    return;
  }

  /* =====================================================
     ویرایش نوشته
     ===================================================== */

  const post = posts.find(
    (item) =>
      Number(item.id) ===
      Number(postId)
  );

  if (!post) {
    showBlogMessage(
      "نوشته پیدا نشد.",
      "error"
    );

    return;
  }

  editingPostId = post.id;

  editingCoverPath =
    post.cover_image_path ?? null;

  /* Once a post exists its slug is
     manual — never silently rewrite it. */
  slugTouched = true;

  blogFormTitle.textContent =
    "ویرایش نوشته";

  blogForm.elements.title.value =
    post.title || "";

  blogForm.elements.h1.value =
    post.h1 || "";

  blogForm.elements.slug.value =
    post.slug || "";

  blogForm.elements.focus_keyword.value =
    post.focus_keyword || "";

  blogForm.elements.meta_title.value =
    post.meta_title || "";

  blogForm.elements.meta_description.value =
    post.meta_description || "";

  blogForm.elements.canonical_url.value =
    post.canonical_url || "";

  blogForm.elements.content.value =
    post.content || "";

  blogForm.elements.tags.value =
    post.tags || "";

  blogForm.elements.cover_image_alt.value =
    post.cover_image_alt || "";

  if (blogPublishedInput) {
    blogPublishedInput.checked =
      post.is_published === true;
  }

  const coverUrl =
    getPublicCoverUrl(
      post.cover_image_path
    );

  if (coverUrl) {
    showCoverPreview(coverUrl);
  }

  blogFormModal.hidden = false;

  document.body.style.overflow =
    "hidden";

  updateSlugHint();
  updateSerpPreview();
}

function closeBlogEditor() {
  if (isSavingPost) {
    return;
  }

  if (!blogFormModal) {
    return;
  }

  blogFormModal.hidden = true;

  document.body.style.overflow = "";
}

/* =========================================================
   POST RENDERING
   ========================================================= */

function getFilteredPosts() {
  const query =
    String(blogSearch?.value || "")
      .trim()
      .toLowerCase();

  if (!query) {
    return posts;
  }

  return posts.filter((post) => {
    return [
      post.title,
      post.h1,
      post.slug,
      post.focus_keyword,
      post.meta_title,
      post.meta_description,
      post.tags,
    ]
      .filter(Boolean)
      .some((value) =>
        String(value)
          .toLowerCase()
          .includes(query)
      );
  });
}

function getPostExcerpt(post) {
  const metaDescription =
    String(
      post.meta_description || ""
    ).trim();

  if (metaDescription) {
    return metaDescription;
  }

  const content =
    String(post.content || "")
      .replace(/\s+/g, " ")
      .trim();

  if (content) {
    return content.slice(0, 140);
  }

  return "NO DESCRIPTION YET — ADD A توضیحات متا FOR SEO.";
}

function renderPosts() {
  if (!blogList || !blogEmpty) {
    return;
  }

  const visible =
    getFilteredPosts();

  blogList.innerHTML = "";

  blogEmpty.hidden =
    visible.length !== 0;

  visible.forEach((post) => {
    const card =
      document.createElement("article");

    card.className =
      "admin-blog-card";

    const coverUrl =
      getPublicCoverUrl(
        post.cover_image_path
      );

    const published =
      post.is_published === true;

    const descriptionLength =
      countCharacters(
        post.meta_description
      );

    card.innerHTML = `
      <div class="admin-blog-cover">

        ${
          coverUrl
            ? `
              <img
                src="${escapeHtml(
                  coverUrl
                )}"
                alt="${escapeHtml(
                  post.cover_image_alt ||
                    post.h1
                )}"
                loading="lazy"
              >
            `
            : `
              <div class="admin-blog-cover-placeholder">
                B
              </div>
            `
        }

        <span
          class="admin-blog-status-badge ${
            published
              ? ""
              : "draft"
          }"
        >
          ${
            published
              ? "منتشر شده"
              : "پیش‌نویس"
          }
        </span>

      </div>

      <div class="admin-blog-body">

        <p class="admin-blog-slug">${
          published
            ? `<a class="admin-blog-slug-link" href="/blog/${escapeHtml(
                post.slug
              )}" target="_blank" rel="noopener noreferrer">/blog/${escapeHtml(
                post.slug
              )} ↗</a>`
            : `/blog/${escapeHtml(post.slug)}`
        }</p>

        <h3 class="admin-blog-name">
          ${escapeHtml(post.h1)}
        </h3>

        <p class="admin-blog-excerpt">
          ${escapeHtml(
            getPostExcerpt(post)
          )}
        </p>

        <div class="admin-blog-meta">

          <div>
            <span>
              آخرین به‌روزرسانی
            </span>

            <strong>
              ${formatDate(
                post.updated_at
              )}
            </strong>
          </div>

          <div>
            <span>
              توضیحات متا
            </span>

            <strong>
              ${formatNumber(
                descriptionLength
              )} کاراکتر
            </strong>
          </div>

        </div>

        <div class="admin-blog-actions-row">

          <button
            type="button"
            class="admin-blog-edit-button"
            data-edit-blog="${escapeHtml(
              post.id
            )}"
          >
            ویرایش
          </button>

          <button
            type="button"
            class="admin-blog-publish-button"
            data-publish-blog="${escapeHtml(
              post.id
            )}"
          >
            ${
              published
                ? "لغو انتشار"
                : "انتشار"
            }
          </button>

          <button
            type="button"
            class="admin-blog-delete-button"
            data-delete-blog="${escapeHtml(
              post.id
            )}"
          >
            حذف
          </button>

        </div>

      </div>
    `;

    blogList.appendChild(card);
  });
}

/* =========================================================
   PUBLISH / UNPUBLISH
   ========================================================= */

async function togglePostPublished(
  postId
) {
  const post = posts.find(
    (item) =>
      Number(item.id) ===
      Number(postId)
  );

  if (!post) {
    return;
  }

  const nextPublished =
    post.is_published !== true;

  const confirmed =
    window.confirm(
      nextPublished
        ? `Publish "${post.h1}"? It will become visible on the blog.`
        : `Unpublish "${post.h1}"? It will be hidden from the blog.`
    );

  if (!confirmed) {
    return;
  }

  try {
    const {
      error,
    } = await supabase
      .from("blog_posts")
      .update({
        is_published:
          nextPublished,

        published_at:
          nextPublished &&
          !post.published_at
            ? new Date().toISOString()
            : post.published_at,

        updated_at:
          new Date().toISOString(),
      })
      .eq("id", post.id);

    if (error) {
      throw error;
    }

    post.is_published =
      nextPublished;

    if (
      nextPublished &&
      !post.published_at
    ) {
      post.published_at =
        new Date().toISOString();
    }

    renderPosts();

    showBlogMessage(
      nextPublished
        ? "نوشته منتشر شد."
        : "انتشار نوشته لغو شد.",
      "success"
    );
  } catch (error) {
    console.error(
      "Blog publish toggle failed:",
      error
    );

    showBlogMessage(
      error?.message ||
        "وضعیت انتشار به‌روزرسانی نشد.",
      "error"
    );
  }
}

/* =========================================================
   DELETE
   ========================================================= */

async function removeCoverFile(
  storagePath
) {
  if (!storagePath) {
    return;
  }

  let path =
    String(storagePath)
      .trim()
      .replace(/^\/+/, "");

  if (
    /^https?:\/\//i.test(path)
  ) {
    const marker =
      `/storage/v1/object/public/${BLOG_BUCKET}/`;

    const index =
      path.indexOf(marker);

    if (index >= 0) {
      path = path.slice(
        index + marker.length
      );
    } else {
      return;
    }
  }

  path = path.replace(
    /^blog_images\//i,
    ""
  );

  const {
    error,
  } = await supabase.storage
    .from(BLOG_BUCKET)
    .remove([path]);

  if (error) {
    throw error;
  }
}

async function deletePost(postId) {
  const post = posts.find(
    (item) =>
      Number(item.id) ===
      Number(postId)
  );

  if (!post) {
    return;
  }

  const confirmed =
    window.confirm(
      `Delete "${post.h1}" permanently? This cannot be undone.`
    );

  if (!confirmed) {
    return;
  }

  try {
    const {
      error,
    } = await supabase
      .from("blog_posts")
      .delete()
      .eq("id", post.id);

    if (error) {
      throw error;
    }

    if (post.cover_image_path) {
      try {
        await removeCoverFile(
          post.cover_image_path
        );
      } catch (cleanupError) {
        console.error(
          "Blog cover cleanup failed:",
          cleanupError
        );
      }
    }

    posts = posts.filter(
      (item) =>
        Number(item.id) !==
        Number(postId)
    );

    renderPosts();

    showBlogMessage(
      "نوشته حذف شد.",
      "success"
    );
  } catch (error) {
    console.error(
      "Blog delete failed:",
      error
    );

    showBlogMessage(
      error?.message ||
        "نوشته حذف نشد.",
      "error"
    );
  }
}

/* =========================================================
   COVER UPLOAD
   ========================================================= */

function getFileExtension(file) {
  const name =
    String(file?.name || "");

  const dot =
    name.lastIndexOf(".");

  return dot >= 0
    ? name
        .slice(dot + 1)
        .toLowerCase()
    : "jpg";
}

async function uploadBlogCover(
  slug,
  file
) {
  const extension =
    getFileExtension(file);

  const safeSlug =
    slugify(slug) ||
    `post-${Date.now()}`;

  const storagePath =
    `${safeSlug}/cover-${Date.now()}.${extension}`;

  const {
    error: uploadError,
  } = await supabase.storage
    .from(BLOG_BUCKET)
    .upload(storagePath, file, {
      cacheControl: "3600",
      upsert: false,
      contentType:
        file.type || undefined,
    });

  if (uploadError) {
    throw uploadError;
  }

  const publicUrl =
    getPublicCoverUrl(storagePath);

  return {
    storagePath,
    publicUrl,
  };
}

/* =========================================================
   ذخیره نوشته
   ========================================================= */

async function handleBlogSubmit(
  event
) {
  event.preventDefault();

  if (isSavingPost) {
    return;
  }

  const formData =
    new FormData(blogForm);

  const title =
    String(
      formData.get("title") || ""
    ).trim();

  const h1 =
    String(
      formData.get("h1") || ""
    ).trim();

  const slug = slugify(
    String(
      formData.get("slug") || ""
    ).trim()
  );

  const focusKeyword =
    String(
      formData.get(
        "focus_keyword"
      ) || ""
    ).trim();

  const metaTitle =
    String(
      formData.get("meta_title") ||
        ""
    ).trim();

  const metaDescription =
    String(
      formData.get(
        "meta_description"
      ) || ""
    ).trim();

  const canonicalUrl =
    String(
      formData.get(
        "canonical_url"
      ) || ""
    ).trim();

  const content =
    String(
      formData.get("content") || ""
    ).trim();

  const tags =
    String(
      formData.get("tags") || ""
    ).trim();

  const coverAlt =
    String(
      formData.get(
        "cover_image_alt"
      ) || ""
    ).trim();

  const isPublished =
    blogPublishedInput?.checked ??
    false;

  const coverFile =
    blogCoverInput?.files?.[0] ||
    null;

  /* =====================================================
     VALIDATION
     ===================================================== */

  if (!title) {
    showBlogMessage(
      "عنوان نوشته الزامی است.",
      "error"
    );

    return;
  }

  if (!h1) {
    showBlogMessage(
      "تیتر اصلی صفحه الزامی است — هر صفحه باید دقیقاً یک تیتر اصلی داشته باشد.",
      "error"
    );

    return;
  }

  if (!slug) {
    showBlogMessage(
      "یک اسلاگ انگلیسی معتبر لازم است.",
      "error"
    );

    return;
  }

  if (!SLUG_PATTERN.test(slug)) {
    showBlogMessage(
      "اسلاگ فقط می‌تواند شامل حروف کوچک انگلیسی، عدد و خط تیره باشد.",
      "error"
    );

    return;
  }

  const duplicatePost =
    posts.find(
      (post) =>
        post.slug === slug &&
        Number(post.id) !==
          Number(editingPostId)
    );

  if (duplicatePost) {
    showBlogMessage(
      `Another post already uses the slug "${slug}".`,
      "error"
    );

    return;
  }

  if (
    canonicalUrl &&
    !/^https?:\/\//i.test(
      canonicalUrl
    )
  ) {
    showBlogMessage(
      "آدرس کانونیکال باید با http:// یا https:// شروع شود.",
      "error"
    );

    return;
  }

  if (coverFile && !coverAlt) {
    showBlogMessage(
      "متن جایگزین تصویر کاور الزامی است (سئوی تصویر و دسترس‌پذیری).",
      "error"
    );

    return;
  }

  if (
    isPublished &&
    (editingCoverPath || coverFile) &&
    !coverAlt
  ) {
    showBlogMessage(
      "پیش از انتشار، متن جایگزین تصویر کاور را وارد کن.",
      "error"
    );

    return;
  }

  /* =====================================================
     SAVE
     ===================================================== */

  const disabledControls =
    Array.from(
      blogFormModal.querySelectorAll(
        "input, select, textarea, button"
      )
    ).map((control) => [
      control,
      control.disabled,
    ]);

  isSavingPost = true;
  disabledControls.forEach(
    ([control]) => {
      control.disabled = true;
    }
  );

  if (blogSubmitButton) {
    blogSubmitButton.disabled =
      true;

    blogSubmitButton.textContent =
      "در حال ذخیره…";
  }

  const wasEditing =
    editingPostId !== null;
  let saveStage = "جزئیات نوشته";
  let saveComplete = false;
  const cleanupWarnings = [];

  try {
    const existingPost =
      wasEditing
        ? posts.find(
            (item) =>
              Number(item.id) ===
              Number(editingPostId)
          )
        : null;

    const postPayload = {
      title,
      h1,
      slug,

      focus_keyword:
        focusKeyword || null,

      meta_title:
        metaTitle || null,

      meta_description:
        metaDescription || null,

      canonical_url:
        canonicalUrl || null,

      content: content || "",

      tags: tags || "",

      cover_image_alt:
        coverAlt || null,

      is_published: isPublished,

      published_at:
        isPublished &&
        !existingPost?.published_at
          ? new Date().toISOString()
          : existingPost?.published_at ??
            null,

      updated_at:
        new Date().toISOString(),
    };

    let postId = editingPostId;

    /* =====================================================
       CREATE POST
       ===================================================== */

    if (postId === null) {
      const {
        data,
        error,
      } = await supabase
        .from("blog_posts")
        .insert(postPayload)
        .select("id")
        .single();

      if (error) {
        throw error;
      }

      postId = data.id;
      editingPostId = postId;
      blogFormTitle.textContent =
        "ویرایش نوشته";
    }

    /* =====================================================
       UPDATE POST
       ===================================================== */

    else {
      const {
        data,
        error,
      } = await supabase
        .from("blog_posts")
        .update(postPayload)
        .eq("id", postId)
        .select("id")
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        throw new Error(
          "نوشته به‌روزرسانی نشد. صفحه را دوباره بارگذاری کن و دسترسی را بررسی کن."
        );
      }
    }

    hasPartialPostSave = true;

    /* =====================================================
       تصویر کاور
       ===================================================== */

    if (coverFile) {
      saveStage = "آپلود کاور";

      const uploaded =
        await uploadBlogCover(
          slug,
          coverFile
        );

      saveStage = "ثبت کاور";

      try {
        const {
          error: coverError,
        } = await supabase
          .from("blog_posts")
          .update({
            cover_image_path:
              uploaded.storagePath,

            cover_image_alt:
              coverAlt || null,

            updated_at:
              new Date().toISOString(),
          })
          .eq("id", postId);

        if (coverError) {
          throw coverError;
        }
      } catch (error) {
        try {
          await removeCoverFile(
            uploaded.storagePath
          );
        } catch (cleanupError) {
          cleanupWarnings.push(
            `کاور آپلودشده نگه داشته شد در ${uploaded.storagePath}: ${cleanupError?.message || "خطای نامشخص"}.`
          );
        }

        throw new Error(
          `${error?.message || "رکورد تصویر کاور ذخیره نشد."} ${cleanupWarnings.join(" ")}`
        );
      }

      const oldPath =
        editingCoverPath;

      editingCoverPath =
        uploaded.storagePath;
      blogCoverInput.value = "";

      if (
        oldPath &&
        oldPath !==
          uploaded.storagePath
      ) {
        try {
          await removeCoverFile(
            oldPath
          );
        } catch (error) {
          cleanupWarnings.push(
            `پاک‌سازی کاور قبلی ناموفق بود (${oldPath}): ${error?.message || "خطای نامشخص"}.`
          );
        }
      }
    }

    /* =====================================================
       REFRESH DATA
       ===================================================== */

    saveComplete = true;
    hasPartialPostSave = false;
    saveStage = "بازخوانی فهرست نوشته‌ها";

    await loadPosts();

    renderPosts();

    showBlogMessage(
      cleanupWarnings.length
        ? `نوشته ذخیره شد. ${cleanupWarnings.join(" ")}`
        : wasEditing
          ? "نوشته با موفقیت به‌روزرسانی شد."
          : "نوشته با موفقیت ساخته شد.",
      cleanupWarnings.length
        ? "error"
        : "success"
    );
  } catch (error) {
    console.error(
      "Blog save failed:",
      error
    );

    const message =
      saveComplete
        ? "نوشته ذخیره شد، اما بازخوانی فهرست نوشته‌ها ناموفق بود. صفحه را دوباره بارگذاری کن؛ نیازی به ذخیره دوباره نیست."
        : hasPartialPostSave
          ? `Partially saved post #${editingPostId}; ${saveStage} failed. Earlier changes remain saved. Retry in this editor to finish.`
          : "ذخیره جزئیات نوشته تأیید نشد.";

    showBlogMessage(
      `${message} ${error?.message || "خطای نامشخص."} ${cleanupWarnings.join(" ")}`.trim(),
      "error"
    );
  } finally {
    isSavingPost = false;
    disabledControls.forEach(
      ([control, disabled]) => {
        control.disabled = disabled;
      }
    );

    if (blogSubmitButton) {
      blogSubmitButton.textContent =
        editingPostId !== null
          ? "ذخیره تغییرات"
          : "ذخیره نوشته";
    }

    if (saveComplete) {
      closeBlogEditor();
    }
  }
}

/* =========================================================
   EVENTS
   ========================================================= */

function setupBlogEvents() {
  if (!blogList) {
    return;
  }

  blogList.addEventListener(
    "click",
    (event) => {
      const editButton =
        event.target.closest(
          "[data-edit-blog]"
        );

      if (editButton) {
        openBlogEditor(
          editButton.dataset.editBlog
        );

        return;
      }

      const publishButton =
        event.target.closest(
          "[data-publish-blog]"
        );

      if (publishButton) {
        togglePostPublished(
          publishButton.dataset
            .publishBlog
        );

        return;
      }

      const deleteButton =
        event.target.closest(
          "[data-delete-blog]"
        );

      if (deleteButton) {
        deletePost(
          deleteButton.dataset
            .deleteBlog
        );
      }
    }
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (
        event.key === "Escape" &&
        blogFormModal &&
        !blogFormModal.hidden
      ) {
        closeBlogEditor();
      }
    }
  );
}

/* =========================================================
   INIT
   ========================================================= */

async function initBlogManagement() {
  try {
    currentUser =
      await getCurrentUser();

    if (!currentUser) {
      return;
    }

    const admin =
      await isCurrentUserAdmin();

    if (!admin) {
      return;
    }

    buildBlogSection();

    await loadPosts();

    renderPosts();

    setupBlogEvents();
  } catch (error) {
    console.error(
      "Blog management initialization failed:",
      error
    );
  }
}

/* =========================================================
   START
   ========================================================= */

initBlogManagement();








