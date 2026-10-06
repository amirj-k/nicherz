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
    window.showError(message, "Blog Error");

    return;
  }

  if (
    type === "success" &&
    typeof window.showSuccess === "function"
  ) {
    window.showSuccess(message, "✓ Blog");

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
    console.error(
      "Blog admin auth check failed:",
      error
    );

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
          BLOG MANAGEMENT
        </h2>

        <p>
          MANAGE BLOG PAGES AND SEO SETTINGS
        </p>
      </div>

      <div class="admin-blog-actions">

        <input
          id="adminBlogSearch"
          class="admin-blog-search"
          type="search"
          placeholder="SEARCH POSTS..."
          autocomplete="off"
        >

        <button
          id="adminAddBlogBtn"
          class="admin-blog-add-button"
          type="button"
        >
          + ADD POST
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
      NO POSTS FOUND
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
          BLOG MANAGEMENT
        </div>

        <h2 id="adminBlogFormTitle">
          ADD POST
        </h2>

      </div>

      <form
        id="adminBlogForm"
        class="admin-blog-form"
      >

        <!-- POST TITLE (internal) -->

        <div class="admin-blog-form-field">

          <label for="adminBlogTitle">
            POST TITLE (INTERNAL)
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
            PAGE H1 *
          </label>

          <input
            id="adminBlogH1"
            name="h1"
            required
            maxlength="160"
            placeholder="The single <h1> of the page"
          >

        </div>

        <!-- SLUG -->

        <div class="admin-blog-form-field">

          <label for="adminBlogSlug">
            SLUG *
          </label>

          <input
            id="adminBlogSlug"
            name="slug"
            maxlength="180"
            placeholder="best-metal-jewelry-2026"
          >

          <p
            id="adminBlogSlugHint"
            class="admin-blog-field-hint"
          ></p>

        </div>

        <!-- FOCUS KEYWORD -->

        <div class="admin-blog-form-field">

          <label for="adminBlogFocusKeyword">
            FOCUS KEYWORD
          </label>

          <input
            id="adminBlogFocusKeyword"
            name="focus_keyword"
            maxlength="120"
            placeholder="metal jewelry"
          >

        </div>

        <!-- META TITLE -->

        <div class="admin-blog-form-field">

          <label for="adminBlogMetaTitle">
            META TITLE (TITLE TAG)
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

        <!-- META DESCRIPTION -->

        <div class="admin-blog-form-field">

          <label for="adminBlogMetaDescription">
            META DESCRIPTION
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
            CANONICAL URL (OPTIONAL)
          </label>

          <input
            id="adminBlogCanonical"
            name="canonical_url"
            maxlength="320"
            placeholder="https://nicherz.ir/blog/..."
          >

        </div>

        <!-- CONTENT -->

        <div class="admin-blog-form-field full">

          <label for="adminBlogContent">
            CONTENT
          </label>

          <div
            id="adminBlogToolbar"
            class="admin-blog-toolbar"
            role="toolbar"
            aria-label="Markdown formatting"
          >

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="h2"
              title="Heading 2 — renders as <h2> on the blog"
            >H2</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="h3"
              title="Heading 3 — renders as <h3> on the blog"
            >H3</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="bold"
              title="Bold"
            >B</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="italic"
              title="Italic"
            >I</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="list"
              title="Bullet list"
            >•</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="quote"
              title="Blockquote"
            >Q</button>

            <button
              type="button"
              class="admin-blog-tool"
              data-blog-tool="link"
              title="Insert link"
            >A</button>

            <span class="admin-blog-toolbar-spacer"></span>

            <button
              type="button"
              id="adminBlogPreviewToggle"
              class="admin-blog-tool admin-blog-tool-check"
              aria-pressed="false"
            >LIVE PREVIEW</button>

          </div>

          <textarea
            id="adminBlogContent"
            class="admin-blog-content-input"
            name="content"
            dir="auto"
            lang="fa"
          ></textarea>

          <p class="admin-blog-content-guide">
            # or ## TITLE (bold H2) &nbsp;·&nbsp; ### SUB-TITLE (H3) &nbsp;·&nbsp; **bold** &nbsp;·&nbsp; *italic* &nbsp;·&nbsp; - list &nbsp;·&nbsp; &gt; quote &nbsp;·&nbsp; [text](https://link) &nbsp;·&nbsp; --- separator — space after the # is optional, and every title marker renders as a real bold &lt;h2&gt; / &lt;h3&gt; on the blog automatically.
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
            TAGS (COMMA SEPARATED)
          </label>

          <input
            id="adminBlogTags"
            name="tags"
            maxlength="300"
            placeholder="metal jewelry, silver plaque, custom design"
          >

        </div>

        <!-- COVER PREVIEW -->

        <div
          class="admin-blog-cover-preview"
          id="adminBlogCoverPreview"
        >

          <span id="adminBlogCoverPreviewText">
            NO COVER IMAGE SELECTED
          </span>

        </div>

        <!-- COVER IMAGE -->

        <div class="admin-blog-form-field">

          <label for="adminBlogCover">
            COVER IMAGE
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
            COVER IMAGE ALT TEXT
          </label>

          <input
            id="adminBlogCoverAlt"
            name="cover_image_alt"
            maxlength="160"
            placeholder="Describe the image for SEO and a11y"
          >

        </div>

        <!-- SEO PREVIEW -->

        <div class="admin-blog-serp">

          <p class="admin-blog-serp-label">
            SEARCH PREVIEW (GOOGLE)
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
            POST PUBLISHED / VISIBLE ON THE BLOG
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
            CANCEL
          </button>

          <button
            id="adminBlogSubmitBtn"
            type="submit"
            class="admin-blog-form-submit"
          >
            SAVE POST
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
    : `URL: ${SITE_ORIGIN}/blog/your-slug`;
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
    `${length} / ${guide} CHARS`;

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
      metaTitle || h1 || "Meta title…";
  }

  if (blogSerpDesc) {
    blogSerpDesc.textContent =
      metaDescription ||
      "Meta description…";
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
   CONTENT FORMATTING (markdown toolbar + live preview)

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
      ? "WRITE"
      : "LIVE PREVIEW";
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
   COVER IMAGE PREVIEW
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
      NO COVER IMAGE SELECTED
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
      "SAVE POST";
  }
}

function openBlogEditor(postId = null) {
  if (isSavingPost) {
    return;
  }

  resetEditor();

  /* =====================================================
     ADD POST
     ===================================================== */

  if (postId === null) {
    blogFormTitle.textContent =
      "ADD POST";

    blogFormModal.hidden = false;

    document.body.style.overflow =
      "hidden";

    blogForm.elements.title.focus();

    return;
  }

  /* =====================================================
     EDIT POST
     ===================================================== */

  const post = posts.find(
    (item) =>
      Number(item.id) ===
      Number(postId)
  );

  if (!post) {
    showBlogMessage(
      "Blog post not found.",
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
    "EDIT POST";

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

  return "NO DESCRIPTION YET — ADD A META DESCRIPTION FOR SEO.";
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
              ? "PUBLISHED"
              : "DRAFT"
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
              UPDATED
            </span>

            <strong>
              ${formatDate(
                post.updated_at
              )}
            </strong>
          </div>

          <div>
            <span>
              META DESC
            </span>

            <strong>
              ${formatNumber(
                descriptionLength
              )} CHARS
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
            EDIT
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
                ? "UNPUBLISH"
                : "PUBLISH"
            }
          </button>

          <button
            type="button"
            class="admin-blog-delete-button"
            data-delete-blog="${escapeHtml(
              post.id
            )}"
          >
            DELETE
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
        ? "Post published."
        : "Post unpublished.",
      "success"
    );
  } catch (error) {
    console.error(
      "Blog publish toggle failed:",
      error
    );

    showBlogMessage(
      error?.message ||
        "Could not update publish state.",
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
      "Post deleted.",
      "success"
    );
  } catch (error) {
    console.error(
      "Blog delete failed:",
      error
    );

    showBlogMessage(
      error?.message ||
        "Could not delete post.",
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
   SAVE POST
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
      "Post title is required.",
      "error"
    );

    return;
  }

  if (!h1) {
    showBlogMessage(
      "Page H1 is required — every page needs exactly one H1.",
      "error"
    );

    return;
  }

  if (!slug) {
    showBlogMessage(
      "A valid English slug is required.",
      "error"
    );

    return;
  }

  if (!SLUG_PATTERN.test(slug)) {
    showBlogMessage(
      "The slug may only contain lowercase letters, numbers and hyphens.",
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
      "Canonical URL must start with http:// or https://.",
      "error"
    );

    return;
  }

  if (coverFile && !coverAlt) {
    showBlogMessage(
      "Cover image alt text is required (image SEO and accessibility).",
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
      "Add cover image alt text before publishing this post.",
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
      "SAVING...";
  }

  const wasEditing =
    editingPostId !== null;
  let saveStage = "post details";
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
        "EDIT POST";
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
          "Post was not updated. Reload the page and check access."
        );
      }
    }

    hasPartialPostSave = true;

    /* =====================================================
       COVER IMAGE
       ===================================================== */

    if (coverFile) {
      saveStage = "cover upload";

      const uploaded =
        await uploadBlogCover(
          slug,
          coverFile
        );

      saveStage = "cover record";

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
            `Uploaded cover retained at ${uploaded.storagePath}: ${cleanupError?.message || "unknown error"}.`
          );
        }

        throw new Error(
          `${error?.message || "Cover record could not be saved."} ${cleanupWarnings.join(" ")}`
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
            `Old cover cleanup failed (${oldPath}): ${error?.message || "unknown error"}.`
          );
        }
      }
    }

    /* =====================================================
       REFRESH DATA
       ===================================================== */

    saveComplete = true;
    hasPartialPostSave = false;
    saveStage = "post list refresh";

    await loadPosts();

    renderPosts();

    showBlogMessage(
      cleanupWarnings.length
        ? `Post saved. ${cleanupWarnings.join(" ")}`
        : wasEditing
          ? "Post updated successfully."
          : "Post created successfully.",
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
        ? "Post saved, but the post list refresh failed. Reload the page; no save retry is needed."
        : hasPartialPostSave
          ? `Partially saved post #${editingPostId}; ${saveStage} failed. Earlier changes remain saved. Retry in this editor to finish.`
          : "Post details were not confirmed saved.";

    showBlogMessage(
      `${message} ${error?.message || "Unknown error."} ${cleanupWarnings.join(" ")}`.trim(),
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
          ? "SAVE CHANGES"
          : "SAVE POST";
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








