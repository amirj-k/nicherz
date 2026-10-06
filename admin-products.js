import { supabase } from "./js/supabase.js";

/* =========================================================
   STATE
   ========================================================= */

let currentUser = null;
let bands = [];
let categories = [];
let products = [];

let editingProductId = null;
let editingImagePath = null;
let editingVariantStocks = new Map();
let variantRowSequence = 0;
let isSavingProduct = false;
let hasPartialProductSave = false;

let productSection = null;
let productList = null;
let productEmpty = null;
let productSearch = null;

let productFormModal = null;
let productForm = null;
let productFormTitle = null;
let productSubmitButton = null;

let productFileInput = null;
let productImagePreview = null;
let productImagePreviewText = null;

let productCategorySelect = null;
let productBandSelect = null;
let productActiveInput = null;

let variantsContainer = null;

const STATUS_ACTIVE = true;
const PRODUCT_BUCKET = "product_image";

/* =========================================================
   HELPERS
   ========================================================= */

async function loadBands() {
  const { data, error } = await supabase
    .from("bands")
    .select("id, name, slug")
    .order("name", {
      ascending: true,
    });

  if (error) {
    throw error;
  }

  bands = data || [];
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatPrice(value) {
  const price = Number(value) || 0;

  return `${new Intl.NumberFormat("fa-IR").format(
    Math.round(price)
  )} تومان`;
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

function getPublicImageUrl(storagePath) {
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

  if (path.startsWith("product-images/")) {
    path = path.slice("product-images/".length);
  }

  if (path.startsWith("product_image/")) {
    path = path.slice("product_image/".length);
  }

  const { data } = supabase.storage
    .from(PRODUCT_BUCKET)
    .getPublicUrl(path);

  return data?.publicUrl || "";
}

function renderBandOptions(selectedBandId = "") {
  if (!productBandSelect) {
    return;
  }

  productBandSelect.innerHTML = "";

  const noBandOption =
    document.createElement("option");

  noBandOption.value = "";
  noBandOption.textContent = "NO BAND";

  productBandSelect.appendChild(
    noBandOption
  );

  bands.forEach((band) => {
    const option =
      document.createElement("option");

    option.value = String(band.id);
    option.textContent =
      band.name ||
      band.slug ||
      `Band ${band.id}`;

    if (
      String(band.id) ===
      String(selectedBandId ?? "")
    ) {
      option.selected = true;
    }

    productBandSelect.appendChild(
      option
    );
  });

  if (
    selectedBandId === null ||
    selectedBandId === undefined ||
    selectedBandId === ""
  ) {
    productBandSelect.value = "";
  }
}

function getProductStock(product) {
  const variants =
    Array.isArray(
      product?.product_variants
    )
      ? product.product_variants
      : [];

  return variants.reduce(
    (total, variant) => {
      return (
        total +
        Number(variant.stock || 0)
      );
    },
    0
  );
}

function getProductPrice(product) {
  return Number(product?.price ?? 0);
}

function showProductMessage(
  message,
  type = "success"
) {
  if (
    type === "error" &&
    typeof window.showError ===
      "function"
  ) {
    window.showError(
      message,
      "Product Error"
    );

    return;
  }

  if (
    type === "success" &&
    typeof window.showSuccess ===
      "function"
  ) {
    window.showSuccess(
      message,
      "✓ Product"
    );

    return;
  }

  console[
    type === "error"
      ? "error"
      : "log"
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
      "Product admin auth check failed:",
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
      "Product admin role check failed:",
      error
    );

    return false;
  }

  return data?.role === "admin";
}

/* =========================================================
   LOAD DATA
   ========================================================= */

async function loadCategories() {
  const {
    data,
    error,
  } = await supabase
    .from("categories")
    .select("id, name, slug")
    .order("name", {
      ascending: true,
    });

  if (error) {
    throw error;
  }

  categories = data || [];
}

const PRODUCT_BASE_SELECT = `
  id,
  name,
  slug,
  description,
  type,
  price,
  material,
  is_active,
  category_id,
  band_id,
  created_at,
  updated_at,
  categories (id, name, slug),
  bands (id, name, slug, genre),
  product_variants (id, size, sku, stock, price),
  product_images (id, storage_path, alt_text, is_primary, sort_order)
`;

const PRODUCT_META_SELECT = `
  id,
  name,
  slug,
  description,
  type,
  price,
  material,
  is_active,
  category_id,
  band_id,
  release_year,
  format,
  condition,
  tracklist,
  label,
  created_at,
  updated_at,
  categories (id, name, slug),
  bands (id, name, slug, genre),
  product_variants (id, size, sku, stock, price),
  product_images (id, storage_path, alt_text, is_primary, sort_order)
`;

let albumColumnsAvailable = false;

async function loadProducts() {
  let result = await supabase
    .from("products")
    .select(PRODUCT_META_SELECT)
    .order("created_at", {
      ascending: false,
    });

  if (result.error) {
    albumColumnsAvailable = false;
    result = await supabase
      .from("products")
      .select(PRODUCT_BASE_SELECT)
      .order("created_at", {
        ascending: false,
      });
  } else {
    albumColumnsAvailable = true;
  }

  if (result.error) {
    throw result.error;
  }

  const data = result.data;

  products =
    (data || []).map(
      (product) => ({
        ...product,

        product_variants:
          Array.isArray(
            product.product_variants
          )
            ? product.product_variants
            : [],

        product_images:
          (
            Array.isArray(
              product.product_images
            )
              ? product.product_images
              : []
          ).sort((a, b) => {
            if (
              Boolean(b.is_primary) !==
              Boolean(a.is_primary)
            ) {
              return (
                Number(
                  Boolean(b.is_primary)
                ) -
                Number(
                  Boolean(a.is_primary)
                )
              );
            }

            return (
              (Number(a.sort_order) || 0) -
              (Number(b.sort_order) || 0)
            );
          }),
      })
    );
}

/* =========================================================
   UI CREATION
   ========================================================= */

function buildProductSection() {
  if (
    !document.getElementById(
      "adminContent"
    )
  ) {
    return;
  }

  const host =
    document.getElementById(
      "adminContent"
    );

  if (
    document.getElementById(
      "adminProductsSection"
    )
  ) {
    return;
  }

  const wrapper =
    document.createElement(
      "section"
    );

  wrapper.id =
    "adminProductsSection";

  wrapper.className =
    "admin-card admin-products-section";

  wrapper.innerHTML = `
    <div class="admin-card-header">

      <div class="admin-section-number">
        03
      </div>

      <div>
        <h2>
          PRODUCT MANAGEMENT
        </h2>

        <p>
          MANAGE CATALOG, STOCK AND IMAGES
        </p>
      </div>

      <div class="admin-products-actions">

        <input
          id="adminProductSearch"
          class="admin-products-search"
          type="search"
          placeholder="SEARCH PRODUCTS..."
          autocomplete="off"
        >

        <button
          id="adminImportProductsBtn"
          class="admin-product-add-button admin-product-import-button"
          type="button"
        >
          IMPORT JSON
        </button>

        <button
          id="adminAddProductBtn"
          class="admin-product-add-button"
          type="button"
        >
          + ADD PRODUCT
        </button>

      </div>

    </div>

    <div
      id="adminProductsGrid"
      class="admin-products-grid"
    ></div>

    <div
      id="adminProductsEmpty"
      class="admin-products-empty"
      hidden
    >
      NO PRODUCTS FOUND
    </div>
  `;

  host.appendChild(wrapper);

  productSection =
    wrapper;

  productList =
    wrapper.querySelector(
      "#adminProductsGrid"
    );

  productEmpty =
    wrapper.querySelector(
      "#adminProductsEmpty"
    );

  productSearch =
    wrapper.querySelector(
      "#adminProductSearch"
    );

  wrapper
    .querySelector(
      "#adminAddProductBtn"
    )
    .addEventListener(
      "click",
      () => openProductEditor()
    );

  wrapper
    .querySelector(
      "#adminImportProductsBtn"
    )
    .addEventListener(
      "click",
      () => openImportModal()
    );

  productSearch.addEventListener(
    "input",
    renderProducts
  );

  buildEditorModal();
  buildImportModal();
}

/* =========================================================
   PRODUCT EDITOR MODAL
   ========================================================= */

function buildEditorModal() {
  if (
    document.getElementById(
      "adminProductEditor"
    )
  ) {
    return;
  }

  const modal =
    document.createElement(
      "div"
    );

  modal.id =
    "adminProductEditor";

  modal.className =
    "admin-product-editor";

  modal.hidden = true;

  modal.innerHTML = `
    <div
      class="admin-product-editor-backdrop"
      data-close-product-editor
    ></div>

    <div class="admin-product-editor-box">

      <button
        type="button"
        class="admin-product-editor-close"
        id="adminProductEditorClose"
        aria-label="Close"
      >
        ×
      </button>

      <div class="admin-product-editor-header">

        <div class="admin-product-editor-kicker">
          PRODUCT MANAGEMENT
        </div>

        <h2 id="adminProductFormTitle">
          ADD PRODUCT
        </h2>

      </div>

      <form
        id="adminProductForm"
        class="admin-product-form"
      >

        <!-- PRODUCT NAME -->

        <div class="admin-product-form-field">

          <label
            for="adminProductName"
          >
            PRODUCT NAME
          </label>

          <input
            id="adminProductName"
            name="name"
            required
            maxlength="160"
          >

        </div>

        <!-- SLUG -->

        <div class="admin-product-form-field">

          <label
            for="adminProductSlug"
          >
            SLUG
          </label>

          <input
            id="adminProductSlug"
            name="slug"
            maxlength="180"
          >

        </div>

        <!-- DESCRIPTION -->

        <div class="admin-product-form-field full">

          <label
            for="adminProductDescription"
          >
            DESCRIPTION
          </label>

          <textarea
            id="adminProductDescription"
            name="description"
            maxlength="2000"
          ></textarea>

        </div>

        <!-- BASE PRICE -->

        <div class="admin-product-form-field">

          <label
            for="adminProductPrice"
          >
            BASE PRICE
          </label>

          <input
            id="adminProductPrice"
            name="price"
            type="number"
            min="0"
            step="1"
            required
          >

        </div>

        <!-- BAND -->

        <div class="admin-product-form-field">

          <label
            for="adminProductBand"
          >
            BAND
          </label>

          <select
            id="adminProductBand"
            name="band_id"
          >
            <option value="">
              NO BAND
            </option>
          </select>

        </div>

        <!-- CATEGORY -->

        <div class="admin-product-form-field">

          <label
            for="adminProductCategory"
          >
            CATEGORY
          </label>

          <select
            id="adminProductCategory"
            name="category_id"
          >
            <option value="">
              NO CATEGORY
            </option>
          </select>

        </div>

        <!-- TYPE -->

        <div class="admin-product-form-field">

          <label
            for="adminProductType"
          >
            TYPE
          </label>

          <input
            id="adminProductType"
            name="type"
            maxlength="80"
            placeholder="necklace / pendant / ring / t-shirt"
          >

        </div>

        <!-- MATERIAL -->

        <div class="admin-product-form-field">

          <label
            for="adminProductMaterial"
          >
            MATERIAL
          </label>

          <input
            id="adminProductMaterial"
            name="material"
            maxlength="120"
            placeholder="Stainless Steel"
          >

        </div>

        <!-- RELEASE YEAR -->

        <div class="admin-product-form-field">

          <label
            for="adminProductReleaseYear"
          >
            RELEASE YEAR
          </label>

          <input
            id="adminProductReleaseYear"
            name="release_year"
            type="number"
            min="1900"
            max="2100"
            step="1"
            placeholder="1991"
          >

        </div>

        <!-- FORMAT -->

        <div class="admin-product-form-field">

          <label
            for="adminProductFormat"
          >
            FORMAT
          </label>

          <input
            id="adminProductFormat"
            name="format"
            maxlength="40"
            placeholder="CD"
          >

        </div>

        <!-- CONDITION -->

        <div class="admin-product-form-field">

          <label
            for="adminProductCondition"
          >
            CONDITION
          </label>

          <input
            id="adminProductCondition"
            name="condition"
            maxlength="80"
            placeholder="نو و باکیفیت"
          >

        </div>

        <!-- LABEL -->

        <div class="admin-product-form-field">

          <label
            for="adminProductLabel"
          >
            LABEL
          </label>

          <input
            id="adminProductLabel"
            name="label"
            maxlength="120"
            placeholder="Roadrunner"
          >

        </div>

        <!-- TRACKLIST -->

        <div class="admin-product-form-field full">

          <label
            for="adminProductTracklist"
          >
            TRACKLIST (ONE TRACK PER LINE)
          </label>

          <textarea
            id="adminProductTracklist"
            name="tracklist"
            rows="6"
            maxlength="4000"
            placeholder="Track 1&#10;Track 2&#10;Track 3"
          ></textarea>

        </div>

        <!-- VARIANTS -->

        <div class="admin-product-form-field full">

          <div class="admin-product-variants-header">

            <div>

              <label>
                PRODUCT VARIANTS
              </label>

              <p>
                MANAGE SIZE, SKU, STOCK AND PRICE
              </p>

            </div>

            <button
              type="button"
              id="adminAddVariantBtn"
              class="admin-product-add-variant-button"
            >
              + ADD VARIANT
            </button>

          </div>

          <div
            id="adminProductVariants"
            class="admin-product-variants"
          ></div>

        </div>

        <!-- IMAGE PREVIEW -->

        <div
          class="admin-product-image-preview"
          id="adminProductImagePreview"
        >

          <span
            id="adminProductImagePreviewText"
          >
            NO IMAGE SELECTED
          </span>

        </div>

        <!-- IMAGE -->

        <div class="admin-product-form-field full">

          <label
            for="adminProductImage"
          >
            PRODUCT IMAGE
          </label>

          <input
            id="adminProductImage"
            name="image"
            type="file"
            accept="image/*"
          >

        </div>

        <!-- ACTIVE -->

        <div class="admin-product-form-switch">

          <span>
            PRODUCT ACTIVE / VISIBLE IN SHOP
          </span>

          <label class="admin-product-toggle">

            <input
              id="adminProductActive"
              name="is_active"
              type="checkbox"
              checked
            >

            <span
              class="admin-product-toggle-track"
            ></span>

          </label>

        </div>

        <!-- FOOTER -->

        <div class="admin-product-form-footer">

          <button
            id="adminProductCancelBtn"
            type="button"
            class="admin-product-form-cancel"
          >
            CANCEL
          </button>

          <button
            id="adminProductSubmitBtn"
            type="submit"
            class="admin-product-form-submit"
          >
            SAVE PRODUCT
          </button>

        </div>

      </form>

    </div>
  `;

  document.body.appendChild(
    modal
  );

  productFormModal =
    modal;

  productForm =
    modal.querySelector(
      "#adminProductForm"
    );

  productFormTitle =
    modal.querySelector(
      "#adminProductFormTitle"
    );

  productSubmitButton =
    modal.querySelector(
      "#adminProductSubmitBtn"
    );

  productFileInput =
    modal.querySelector(
      "#adminProductImage"
    );

  productImagePreview =
    modal.querySelector(
      "#adminProductImagePreview"
    );

  productImagePreviewText =
    modal.querySelector(
      "#adminProductImagePreviewText"
    );

  productCategorySelect =
    modal.querySelector(
      "#adminProductCategory"
    );

  productBandSelect =
    modal.querySelector(
      "#adminProductBand"
    );

  productActiveInput =
    modal.querySelector(
      "#adminProductActive"
    );

  variantsContainer =
    modal.querySelector(
      "#adminProductVariants"
    );

  modal
    .querySelector(
      "#adminProductEditorClose"
    )
    .addEventListener(
      "click",
      closeProductEditor
    );

  modal
    .querySelector(
      "#adminProductCancelBtn"
    )
    .addEventListener(
      "click",
      closeProductEditor
    );

  modal
    .querySelectorAll(
      "[data-close-product-editor]"
    )
    .forEach((element) => {
      element.addEventListener(
        "click",
        closeProductEditor
      );
    });

  modal
    .querySelector(
      "#adminAddVariantBtn"
    )
    .addEventListener(
      "click",
      () => addVariantRow()
    );

  productFileInput.addEventListener(
    "change",
    handleImagePreview
  );

  productForm.addEventListener(
    "submit",
    handleProductSubmit
  );

  modal.addEventListener(
    "click",
    (event) => {
      event.stopPropagation();
    }
  );

  renderBandOptions("");
}

/* =========================================================
   BULK IMPORT
   ========================================================= */

function buildImportModal() {
  if (
    document.getElementById(
      "adminProductImport"
    )
  ) {
    return;
  }

  const modal =
    document.createElement(
      "div"
    );

  modal.id =
    "adminProductImport";

  modal.className =
    "admin-product-editor admin-product-import-modal";

  modal.hidden = true;

  modal.innerHTML = `
    <div
      class="admin-product-editor-backdrop"
      data-close-import
    ></div>

    <div class="admin-product-editor-box">

      <button
        type="button"
        class="admin-product-editor-close"
        id="adminImportClose"
        aria-label="Close"
      >
        ×
      </button>

      <div class="admin-product-editor-header">
        <div class="admin-product-editor-kicker">
          BULK IMPORT
        </div>
        <h2>
          IMPORT ALBUMS FROM JSON
        </h2>
      </div>

      <div class="admin-product-form">

        <div class="admin-product-form-field full">
          <label for="adminImportFile">
            JSON FILE
          </label>
          <input
            id="adminImportFile"
            type="file"
            accept="application/json,.json"
          >
        </div>

        <div class="admin-product-form-field full">
          <label for="adminImportText">
            OR PASTE JSON
          </label>
          <textarea
            id="adminImportText"
            rows="12"
            placeholder='{"albums":[{"id":6,"artist":"Metallica","album":"Kill Em All","slug":"metallica-kill-em-all","year":1983}]}'
          ></textarea>
        </div>

        <p
          id="adminImportStatus"
          class="admin-product-import-status"
          role="status"
        ></p>

        <div class="admin-product-form-footer">
          <button
            id="adminImportCancel"
            type="button"
            class="admin-product-form-cancel"
          >
            CANCEL
          </button>
          <button
            id="adminImportRun"
            type="button"
            class="admin-product-form-submit"
          >
            IMPORT
          </button>
        </div>

      </div>
    </div>
  `;

  document.body.appendChild(
    modal
  );

  modal
    .querySelector("#adminImportClose")
    .addEventListener(
      "click",
      closeImportModal
    );

  modal
    .querySelector("#adminImportCancel")
    .addEventListener(
      "click",
      closeImportModal
    );

  modal
    .querySelector("[data-close-import]")
    .addEventListener(
      "click",
      closeImportModal
    );

  modal
    .querySelector("#adminImportFile")
    .addEventListener(
      "change",
      async (event) => {
        const file =
          event.target.files?.[0];

        if (!file) {
          return;
        }

        try {
          const text =
            await file.text();

          modal.querySelector(
            "#adminImportText"
          ).value = text;
        } catch (error) {
          showProductMessage(
            `Could not read the file: ${error?.message || "unknown error"}`,
            "error"
          );
        }
      }
    );

  modal
    .querySelector("#adminImportRun")
    .addEventListener(
      "click",
      runImport
    );
}

function openImportModal() {
  const modal =
    document.getElementById(
      "adminProductImport"
    );

  if (!modal) {
    return;
  }

  modal.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeImportModal() {
  const modal =
    document.getElementById(
      "adminProductImport"
    );

  if (!modal) {
    return;
  }

  modal.hidden = true;
  document.body.style.overflow = "";
}

async function ensureAlbumBand(
  name,
  genre
) {
  const clean =
    String(name || "").trim();

  if (!clean) {
    return null;
  }

  const found =
    bands.find(
      (band) =>
        String(band.name || "")
          .trim()
          .toLowerCase() ===
        clean.toLowerCase()
    );

  if (found) {
    return Number(found.id);
  }

  const slug =
    slugify(clean) ||
    `band-${Date.now()}`;

  const {
    data,
    error,
  } = await supabase
    .from("bands")
    .insert({
      name: clean,
      slug,
      genre: genre || null,
    })
    .select("id, name, slug")
    .single();

  if (error) {
    const {
      data: existing,
    } = await supabase
      .from("bands")
      .select("id, name, slug")
      .eq("slug", slug)
      .maybeSingle();

    if (existing) {
      bands.push(existing);
      return Number(existing.id);
    }

    throw error;
  }

  bands.push(data);

  return Number(data.id);
}

async function runImport() {
  const modal =
    document.getElementById(
      "adminProductImport"
    );

  const textarea =
    modal?.querySelector(
      "#adminImportText"
    );

  const status =
    modal?.querySelector(
      "#adminImportStatus"
    );

  const runButton =
    modal?.querySelector(
      "#adminImportRun"
    );

  if (!textarea || !status) {
    return;
  }

  let payload;

  try {
    payload = JSON.parse(
      textarea.value
    );
  } catch (error) {
    status.dataset.kind = "error";
    status.textContent =
      `JSON نامعتبر است: ${error?.message || "parse error"}`;
    return;
  }

  const albums =
    Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.albums)
        ? payload.albums
        : null;

  if (!albums || albums.length === 0) {
    status.dataset.kind = "error";
    status.textContent =
      "فایل باید یک آرایه یا آبجکت با کلید albums داشته باشد.";
    return;
  }

  const category =
    categories.find(
      (item) =>
        item.slug === "albums" ||
        String(item.name || "")
          .toLowerCase() === "albums"
    );

  if (!category) {
    status.dataset.kind = "error";
    status.textContent =
      "دسته Albums پیدا نشد. ابتدا album-metadata.sql را اجرا کن.";
    return;
  }

  runButton.disabled = true;
  textarea.disabled = true;

  let created = 0;
  let updated = 0;
  let failed = 0;
  const errors = [];

  for (let index = 0; index < albums.length; index++) {
    const album = albums[index] || {};

    try {
      if (
        !album.artist ||
        !album.album ||
        !album.slug
      ) {
        throw new Error(
          "artist، album و slug الزامی هستند."
        );
      }

      status.dataset.kind = "info";
      status.textContent =
        `در حال ایمپورت ${index + 1} از ${albums.length}: ${album.artist} — ${album.album}`;

      const bandId =
        await ensureAlbumBand(
          album.artist,
          album.genre
        );

      const existing =
        products.find(
          (product) =>
            String(product.id) ===
            String(album.id)
        ) ||
        products.find(
          (product) =>
            product.slug ===
            slugify(album.slug)
        );

      const base = {
        name:
          `${album.album} | ${album.artist}`,
        slug:
          slugify(album.slug) ||
          album.slug,
        description:
          album.description || null,
        type: "Album",
        band_id: bandId,
        category_id:
          category.id,
        is_active: true,
        updated_at:
          new Date().toISOString(),
      };

      if (albumColumnsAvailable) {
        Object.assign(base, {
          release_year:
            Number.isInteger(
              Number(album.year)
            )
              ? Number(album.year)
              : null,
          format:
            album.format || "CD",
          condition:
            album.condition ||
            "نو و باکیفیت",
          label:
            album.label || null,
          tracklist:
            album.tracklist || null,
        });
      }

      if (!existing) {
        const price =
          Number.isFinite(
            Number(album.price)
          )
            ? Number(album.price)
            : 620000;

        const {
          data,
          error,
        } = await supabase
          .from("products")
          .insert({
            ...base,
            price,
          })
          .select("id")
          .single();

        if (error) {
          throw error;
        }

        await supabase
          .from("product_variants")
          .insert({
            product_id: data.id,
            size: "One Size",
            stock:
              Number.isFinite(
                Number(album.stock)
              )
                ? Math.max(
                    0,
                    Number(album.stock)
                  )
                : 5,
            price,
          });

        created++;
      } else {
        const patch = {
          ...base,
        };

        if (
          Number.isFinite(
            Number(album.price)
          )
        ) {
          patch.price =
            Number(album.price);
        }

        const {
          error,
        } = await supabase
          .from("products")
          .update(patch)
          .eq("id", existing.id);

        if (error) {
          throw error;
        }

        const variants =
          existing.product_variants || [];

        if (variants.length === 0) {
          await supabase
            .from("product_variants")
            .insert({
              product_id: existing.id,
              size: "One Size",
              stock:
                Number.isFinite(
                  Number(album.stock)
                )
                  ? Math.max(
                      0,
                      Number(album.stock)
                    )
                  : 5,
              price:
                patch.price ??
                existing.price,
            });
        }

        updated++;
      }
    } catch (error) {
      failed++;
      errors.push(
        `${album.artist || "?"} — ${album.album || "?"}: ${error?.message || error}`
      );
    }
  }

  await Promise.all([
    loadBands(),
    loadProducts(),
  ]);

  renderBandOptions("");
  renderProducts();

  const lines = [
    `تمام شد: ${created} آلبوم جدید، ${updated} به‌روزرسانی، ${failed} خطا.`,
  ];

  if (errors.length) {
    lines.push(
      ...errors.slice(0, 6)
    );
  }

  if (!albumColumnsAvailable) {
    lines.push(
      "ستون‌های جدید آلبوم در دیتابیس موجود نیستند؛ ابتدا album-metadata.sql را در Supabase اجرا کن و بعد ایمپورت را تکرار کن."
    );
  }

  status.dataset.kind =
    failed ? "error" : "success";
  status.textContent =
    lines.join("\n");

  runButton.disabled = false;
  textarea.disabled = false;
}

/* =========================================================
   CATEGORY OPTIONS
   ========================================================= */

function renderCategoryOptions(
  selectedId = ""
) {
  if (!productCategorySelect) {
    return;
  }

  productCategorySelect.innerHTML = `
    <option value="">
      NO CATEGORY
    </option>
  `;

  categories.forEach((category) => {
    const option =
      document.createElement(
        "option"
      );

    option.value =
      String(category.id);

    option.textContent =
      category.name ||
      category.slug ||
      `Category ${category.id}`;

    if (
      String(category.id) ===
      String(selectedId ?? "")
    ) {
      option.selected = true;
    }

    productCategorySelect.appendChild(
      option
    );
  });

  if (
    selectedId === null ||
    selectedId === undefined ||
    selectedId === ""
  ) {
    productCategorySelect.value =
      "";
  }
}

/* =========================================================
   VARIANT MANAGEMENT
   ========================================================= */

function addVariantRow(
  variant = {}
) {
  if (!variantsContainer) {
    return;
  }

  const row =
    document.createElement(
      "div"
    );

  row.className =
    "admin-product-variant-row";

  row.dataset.variantId =
    variant.id
      ? String(variant.id)
      : "";

  const rowId = `adminProductVariant${++variantRowSequence}`;

  if (variant.id) {
    editingVariantStocks.set(Number(variant.id), Number(variant.stock ?? 0));
  }

  row.innerHTML = `
    <div class="admin-product-variant-field">

      <label for="${rowId}Size">
        SIZE
      </label>

      <input
        id="${rowId}Size"
        type="text"
        class="variant-size"
        maxlength="60"
        value="${escapeHtml(
          variant.size ||
            "One Size"
        )}"
        placeholder="S / M / L / XL"
      >

    </div>

    <div class="admin-product-variant-field">

      <label for="${rowId}Sku">
        SKU
      </label>

      <input
        id="${rowId}Sku"
        type="text"
        class="variant-sku"
        maxlength="120"
        value="${escapeHtml(
          variant.sku || ""
        )}"
        placeholder="PRODUCT-S-001"
      >

    </div>

    <div class="admin-product-variant-field">

      <label for="${rowId}Stock">
        STOCK
      </label>

      <input
        id="${rowId}Stock"
        type="number"
        class="variant-stock"
        required
        min="0"
        step="1"
        value="${Number(
          variant.stock ?? 0
        )}"
      >

    </div>

    <div class="admin-product-variant-field">

      <label for="${rowId}Price">
        PRICE OVERRIDE
      </label>

      <input
        id="${rowId}Price"
        type="number"
        class="variant-price"
        min="0"
        step="1"
        value="${escapeHtml(variant.price ?? "")}"
        placeholder="BASE PRICE"
        aria-describedby="${rowId}PriceHint"
      >
      <span id="${rowId}PriceHint" class="admin-product-variant-hint">
        Blank uses base price
      </span>

    </div>

    <button
      type="button"
      class="admin-product-remove-variant"
      data-remove-variant
      title="Remove variant"
      aria-label="Remove variant"
    >
      ×
    </button>
  `;

  const removeButton =
    row.querySelector(
      "[data-remove-variant]"
    );

  removeButton.addEventListener(
    "click",
    () => {
      const rows =
        variantsContainer.querySelectorAll(
          ".admin-product-variant-row"
        );

      if (rows.length <= 1) {
        showProductMessage(
          "A product must have at least one variant.",
          "error"
        );

        return;
      }

      row.remove();
    }
  );

  variantsContainer.appendChild(
    row
  );
}

function clearVariantRows() {
  if (!variantsContainer) {
    return;
  }

  variantsContainer.innerHTML = "";
}

function getVariantRows() {
  if (!variantsContainer) {
    return [];
  }

  return Array.from(
    variantsContainer.querySelectorAll(
      ".admin-product-variant-row"
    )
  );
}

function collectVariantsFromForm() {
  const rows =
    getVariantRows();

  return rows.map((row) => {
    const id =
      row.dataset.variantId
        ? Number(
            row.dataset.variantId
          )
        : null;

    const size =
      String(
        row.querySelector(
          ".variant-size"
        )?.value || ""
      ).trim();

    const sku =
      String(
        row.querySelector(
          ".variant-sku"
        )?.value || ""
      ).trim();

    const stock =
      Number(
        row.querySelector(
          ".variant-stock"
        )?.value
      );

    const priceValue =
      row.querySelector(".variant-price")?.value.trim() ?? "";
    const price = priceValue === "" ? null : Number(priceValue);

    return {
      row,
      id,
      size,
      sku,
      stock,
      price,
    };
  });
}

/* =========================================================
   PRODUCT RENDERING
   ========================================================= */

function getFilteredProducts() {
  const query =
    String(
      productSearch?.value ||
        ""
    )
      .trim()
      .toLowerCase();

  if (!query) {
    return products;
  }

  return products.filter(
    (product) => {
      const categoryName =
        product.categories
          ?.name || "";

      const bandName =
        product.bands?.name ||
        "";

      const variantValues =
        product.product_variants
          .flatMap((variant) => [
            variant.size,
            variant.sku,
          ])
          .filter(Boolean);

      return [
        product.name,
        product.slug,
        product.type,
        product.material,
        categoryName,
        bandName,
        ...variantValues,
      ]
        .filter(Boolean)
        .some((value) =>
          String(value)
            .toLowerCase()
            .includes(query)
        );
    }
  );
}

function renderProducts() {
  if (
    !productList ||
    !productEmpty
  ) {
    return;
  }

  const visible =
    getFilteredProducts();

  productList.innerHTML = "";

  productEmpty.hidden =
    visible.length !== 0;

  visible.forEach(
    (product) => {
      const card =
        document.createElement(
          "article"
        );

      card.className =
        "admin-product-card";

      const primaryImage =
        product.product_images?.[0];

      const imageUrl =
        getPublicImageUrl(
          primaryImage?.storage_path
        );

      const active =
        product.is_active === true;

      const stock =
        getProductStock(product);

      const price =
        getProductPrice(product);

      const categoryName =
        product.categories?.name ||
        "NO CATEGORY";

      const bandName =
        product.bands?.name ||
        "NO BAND";

      const variantCount =
        product.product_variants
          ?.length || 0;

      card.innerHTML = `
        <div class="admin-product-image">

          ${
            imageUrl
              ? `
                <img
                  src="${escapeHtml(
                    imageUrl
                  )}"
                  alt="${escapeHtml(
                    product.name
                  )}"
                  loading="lazy"
                >
              `
              : `
                <div class="admin-product-image-placeholder">
                  N
                </div>
              `
          }

          <span
            class="admin-product-active-badge ${
              active
                ? ""
                : "inactive"
            }"
          >
            ${
              active
                ? "ACTIVE"
                : "HIDDEN"
            }
          </span>

        </div>

        <div class="admin-product-body">

          <p class="admin-product-category">
            ${escapeHtml(
              categoryName
            )}
          </p>

          <p class="admin-product-category">
            ${escapeHtml(
              bandName
            )}
          </p>

          <h3 class="admin-product-name">
            ${escapeHtml(
              product.name
            )}
          </h3>

          <div class="admin-product-meta">

            <div>
              <span>
                PRICE
              </span>

              <strong>
                ${formatPrice(
                  price
                )}
              </strong>
            </div>

            <div>
              <span>
                STOCK
              </span>

              <strong>
                ${formatNumber(
                  stock
                )}
              </strong>
            </div>

          </div>

          <div class="admin-product-variant-count">
            ${formatNumber(
              variantCount
            )}

            ${
              variantCount === 1
                ? "VARIANT"
                : "VARIANTS"
            }
          </div>

          <div class="admin-product-actions">

            <button
              type="button"
              class="admin-product-edit-button"
              data-edit-product="${escapeHtml(
                product.id
              )}"
            >
              EDIT
            </button>

            <button
              type="button"
              class="admin-product-archive-button"
              data-archive-product="${escapeHtml(
                product.id
              )}"
            >
              ${
                active
                  ? "HIDE"
                  : "RESTORE"
              }
            </button>

          </div>

        </div>
      `;

      productList.appendChild(
        card
      );
    }
  );
}

/* =========================================================
   EDITOR
   ========================================================= */

function resetEditor() {
  editingProductId = null;
  editingImagePath = null;
  editingVariantStocks.clear();
  hasPartialProductSave = false;

  if (productForm) {
    productForm.reset();
  }

  if (
    productActiveInput
  ) {
    productActiveInput.checked =
      STATUS_ACTIVE;
  }

  renderCategoryOptions("");
  renderBandOptions("");

  clearVariantRows();

  addVariantRow({
    size: "One Size",
    sku: "",
    stock: 0,
    price: null,
  });

  if (productImagePreview) {
    productImagePreview.innerHTML = `
      <span id="adminProductImagePreviewText">
        NO IMAGE SELECTED
      </span>
    `;

    productImagePreviewText =
      productImagePreview.querySelector(
        "#adminProductImagePreviewText"
      );
  }

  if (productSubmitButton) {
    productSubmitButton.textContent =
      "SAVE PRODUCT";
  }
}

function openProductEditor(
  productId = null
) {
  if (isSavingProduct) {
    return;
  }

  resetEditor();

  /* =====================================================
     ADD PRODUCT
     ===================================================== */

  if (productId === null) {
    productFormTitle.textContent =
      "ADD PRODUCT";

    renderBandOptions("");

    productFormModal.hidden =
      false;

    document.body.style.overflow =
      "hidden";

    return;
  }

  /* =====================================================
     EDIT PRODUCT
     ===================================================== */

  const product =
    products.find(
      (item) =>
        Number(item.id) ===
        Number(productId)
    );

  if (!product) {
    showProductMessage(
      "Product not found.",
      "error"
    );

    return;
  }

  const image =
    product.product_images?.[0] ||
    null;

  editingProductId =
    product.id;

  editingImagePath =
    image?.storage_path ??
    null;

  productFormTitle.textContent =
    "EDIT PRODUCT";

  productForm.elements.name.value =
    product.name || "";

  productForm.elements.slug.value =
    product.slug || "";

  productForm.elements.description.value =
    product.description || "";

  productForm.elements.price.value =
    getProductPrice(product);

  productForm.elements.type.value =
    product.type || "";

  productForm.elements.material.value =
    product.material || "";

  if (productForm.elements.release_year) {
    productForm.elements.release_year.value =
      product.release_year ?? "";
  }

  if (productForm.elements.format) {
    productForm.elements.format.value =
      product.format || "";
  }

  if (productForm.elements.condition) {
    productForm.elements.condition.value =
      product.condition || "";
  }

  if (productForm.elements.label) {
    productForm.elements.label.value =
      product.label || "";
  }

  if (productForm.elements.tracklist) {
    productForm.elements.tracklist.value =
      product.tracklist || "";
  }

  if (productActiveInput) {
    productActiveInput.checked =
      product.is_active !== false;
  }

  renderCategoryOptions(
    product.category_id ??
      product.categories?.id ??
      ""
  );

  /*
    IMPORTANT:
    Load the saved band when editing.
  */
  renderBandOptions(
    product.band_id ??
      product.bands?.id ??
      ""
  );

  /* =====================================================
     VARIANTS
     ===================================================== */

  clearVariantRows();

  const variants =
    Array.isArray(
      product.product_variants
    )
      ? product.product_variants
      : [];

  if (
    variants.length ===
    0
  ) {
    addVariantRow({
      size: "One Size",
      sku: "",
      stock: 0,
      price: null,
    });
  } else {
    variants.forEach(
      (variant) => {
        addVariantRow(
          variant
        );
      }
    );
  }

  /* =====================================================
     IMAGE
     ===================================================== */

  const imageUrl =
    getPublicImageUrl(
      image?.storage_path
    );

  if (imageUrl) {
    showImagePreview(
      imageUrl
    );
  }

  productFormModal.hidden =
    false;

  document.body.style.overflow =
    "hidden";
}

function closeProductEditor() {
  if (isSavingProduct) {
    return;
  }

  if (!productFormModal) {
    return;
  }

  productFormModal.hidden =
    true;

  document.body.style.overflow =
    "";
}

function showImagePreview(
  src
) {
  if (!productImagePreview) {
    return;
  }

  productImagePreview.innerHTML =
    "";

  const img =
    document.createElement(
      "img"
    );

  img.src = src;
  img.alt =
    "Product preview";

  productImagePreview.appendChild(
    img
  );
}

function handleImagePreview() {
  const file =
    productFileInput
      ?.files?.[0];

  if (!file) {
    return;
  }

  const url =
    URL.createObjectURL(
      file
    );

  showImagePreview(
    url
  );
}

/* =========================================================
   IMAGE UPLOAD
   ========================================================= */

function getFileExtension(
  file
) {
  const name =
    String(
      file?.name || ""
    );

  const dot =
    name.lastIndexOf(
      "."
    );

  return dot >= 0
    ? name
        .slice(dot + 1)
        .toLowerCase()
    : "jpg";
}

async function uploadProductImage(
  slug,
  file
) {
  const extension =
    getFileExtension(
      file
    );

  const safeSlug =
    slugify(slug) ||
    `product-${Date.now()}`;

  const storagePath =
    `${safeSlug}/main-${Date.now()}.${extension}`;

  const {
    error: uploadError,
  } = await supabase.storage
    .from(PRODUCT_BUCKET)
    .upload(
      storagePath,
      file,
      {
        cacheControl:
          "3600",
        upsert: false,
        contentType:
          file.type ||
          undefined,
      }
    );

  if (uploadError) {
    throw uploadError;
  }

  const publicUrl =
    getPublicImageUrl(
      storagePath
    );

  return {
    storagePath,
    publicUrl,
  };
}

async function saveImageRecord(
  productId,
  storagePath,
  altText
) {
  const {
    data: existingPrimary,
    error: findError,
  } = await supabase
    .from("product_images")
    .select(
      "id, storage_path, is_primary, sort_order"
    )
    .eq(
      "product_id",
      productId
    )
    .order(
      "is_primary",
      {
        ascending:
          false,
      }
    )
    .order(
      "sort_order",
      {
        ascending:
          true,
      }
    )
    .limit(1)
    .maybeSingle();

  if (findError) {
    throw findError;
  }

  if (
    existingPrimary?.id
  ) {
    const {
      error,
    } = await supabase
      .from("product_images")
      .update({
        storage_path:
          storagePath,
        alt_text:
          altText || null,
        is_primary:
          true,
        sort_order:
          0,
      })
      .eq(
        "id",
        existingPrimary.id
      );

    if (error) {
      throw error;
    }

    return (
      existingPrimary.storage_path ||
      null
    );
  }

  const {
    error,
  } = await supabase
    .from("product_images")
    .insert({
      product_id:
        productId,
      storage_path:
        storagePath,
      alt_text:
        altText || null,
      is_primary:
        true,
      sort_order:
        0,
    });

  if (error) {
    throw error;
  }

  return null;
}

async function removeStorageFile(
  storagePath
) {
  if (!storagePath) {
    return;
  }

  let path =
    String(
      storagePath
    )
      .trim()
      .replace(/^\/+/, "");

  if (
    /^https?:\/\//i.test(
      path
    )
  ) {
    const marker =
      `/storage/v1/object/public/${PRODUCT_BUCKET}/`;

    const index =
      path.indexOf(
        marker
      );

    if (index >= 0) {
      path =
        path.slice(
          index +
            marker.length
        );
    } else {
      return;
    }
  }

  path =
    path.replace(
      /^product-images\//i,
      ""
    );

  path =
    path.replace(
      /^product_image\//i,
      ""
    );

  const {
    error,
  } = await supabase.storage
    .from(PRODUCT_BUCKET)
    .remove([path]);

  if (error) {
    throw error;
  }
}

async function cleanupFailedImageUpload(storagePath) {
  try {
    const { data, error } = await supabase
      .from("product_images")
      .select("id")
      .eq("storage_path", storagePath)
      .limit(1);

    if (error) {
      throw error;
    }

    if (data?.length) {
      return `Image record may have saved; uploaded object retained at ${storagePath}.`;
    }

    await removeStorageFile(storagePath);
    return "New uploaded object removed.";
  } catch (error) {
    return `Could not confirm or clean up uploaded object at ${storagePath}: ${error?.message || "unknown error"}.`;
  }
}

/* =========================================================
   SAVE VARIANTS
   ========================================================= */

async function saveProductVariants(
  productId,
  variants
) {
  const {
    data: existingVariants,
    error: existingError,
  } = await supabase
    .from("product_variants")
    .select(
      "id, size, sku, stock, price"
    )
    .eq(
      "product_id",
      productId
    );

  if (existingError) {
    throw existingError;
  }

  const existing =
    existingVariants || [];

  const keptIds =
    new Set();

  for (
    const variant of variants
  ) {
    const payload = {
      product_id:
        productId,
      size:
        variant.size,
      sku:
        variant.sku ||
        null,
      stock:
        variant.stock,
      price:
        variant.price,
    };

    if (
      variant.id !== null &&
      Number.isInteger(
        Number(
          variant.id
        )
      )
    ) {
      const variantId =
        Number(
          variant.id
        );

      const updatePayload = {
        size: payload.size,
        sku: payload.sku,
        price: payload.price,
      };

      const expectedStock =
        editingVariantStocks.get(
          variantId
        );

      if (!Number.isInteger(expectedStock)) {
        throw new Error(
          `Variant "${variant.size}" stock baseline is missing. Reload the page before saving.`
        );
      }

      const stockChanged =
        variant.stock !== expectedStock;

      if (stockChanged) {
        updatePayload.stock = variant.stock;
      }

      let updateQuery = supabase
        .from("product_variants")
        .update(updatePayload)
        .eq("id", variantId)
        .eq("product_id", productId);

      if (stockChanged) {
        updateQuery = updateQuery.eq("stock", expectedStock);
      }

      const { data, error } = await updateQuery
        .select("id")
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        throw new Error(
          `Variant "${variant.size}" was removed or its stock changed. Reload the page and review stock before saving again.`
        );
      }

      if (stockChanged) {
        editingVariantStocks.set(variantId, variant.stock);
      }

      keptIds.add(
        variantId
      );
    } else {
      const {
        data,
        error,
      } = await supabase
        .from(
          "product_variants"
        )
        .insert(
          payload
        )
        .select(
          "id"
        )
        .single();

      if (error) {
        throw error;
      }

      if (data?.id) {
        keptIds.add(
          Number(
            data.id
          )
        );

        variant.row.dataset.variantId =
          String(
            data.id
          );

        editingVariantStocks.set(
          Number(data.id),
          payload.stock
        );
      }
    }
  }

  const idsToDelete =
    existing
      .map(
        (variant) =>
          Number(
            variant.id
          )
      )
      .filter(
        (id) =>
          editingVariantStocks.has(id) &&
          !keptIds.has(
            id
          )
      );

  if (
    idsToDelete.length >
    0
  ) {
    const {
      error,
    } = await supabase
      .from(
        "product_variants"
      )
      .delete()
      .eq(
        "product_id",
        productId
      )
      .in(
        "id",
        idsToDelete
      );

    if (error) {
      throw error;
    }
  }
}

/* =========================================================
   SAVE PRODUCT
   ========================================================= */

async function handleProductSubmit(
  event
) {
  event.preventDefault();

  if (isSavingProduct) {
    return;
  }

  const formData =
    new FormData(
      productForm
    );

  const name =
    String(
      formData.get(
        "name"
      ) || ""
    ).trim();

  const slugInput =
    String(
      formData.get(
        "slug"
      ) || ""
    ).trim();

  const slug =
    slugify(
      slugInput ||
        name
    );

  const description =
    String(
      formData.get(
        "description"
      ) || ""
    ).trim();

  const type =
    String(
      formData.get(
        "type"
      ) || ""
    ).trim();

  const material =
    String(
      formData.get(
        "material"
      ) || ""
    ).trim();

  const releaseYearRaw =
    String(
      formData.get(
        "release_year"
      ) || ""
    ).trim();

  const releaseYear =
    releaseYearRaw
      ? Number(releaseYearRaw)
      : null;

  const format =
    String(
      formData.get(
        "format"
      ) || ""
    ).trim();

  const condition =
    String(
      formData.get(
        "condition"
      ) || ""
    ).trim();

  const label =
    String(
      formData.get(
        "label"
      ) || ""
    ).trim();

  const tracklist =
    String(
      formData.get(
        "tracklist"
      ) || ""
    ).trim();

  const categoryValue =
    String(
      formData.get(
        "category_id"
      ) || ""
    ).trim();

  const bandValue =
    String(
      formData.get(
        "band_id"
      ) || ""
    ).trim();

  const basePrice =
    Number(
      formData.get(
        "price"
      )
    );

  const isActive =
    productActiveInput?.checked ??
    true;

  const imageFile =
    productFileInput?.files?.[0] ||
    null;

  const variants =
    collectVariantsFromForm();

  /* =====================================================
     VALIDATION
     ===================================================== */

  if (!name) {
    showProductMessage(
      "Product name is required.",
      "error"
    );

    return;
  }

  if (!slug) {
    showProductMessage(
      "A valid English slug is required.",
      "error"
    );

    return;
  }

  if (
    !Number.isFinite(
      basePrice
    ) ||
    basePrice < 0
  ) {
    showProductMessage(
      "Enter a valid base price.",
      "error"
    );

    return;
  }

  if (
    variants.length ===
    0
  ) {
    showProductMessage(
      "Add at least one product variant.",
      "error"
    );

    return;
  }

  for (
    let index = 0;
    index <
    variants.length;
    index++
  ) {
    const variant =
      variants[index];

    if (!variant.size) {
      showProductMessage(
        `Variant ${index + 1}: size is required.`,
        "error"
      );

      return;
    }

    if (
      !Number.isInteger(
        variant.stock
      ) ||
      variant.stock <
        0
    ) {
      showProductMessage(
        `Variant ${index + 1}: enter a valid stock value.`,
        "error"
      );

      return;
    }

    if (
      variant.price !== null &&
      (!Number.isFinite(variant.price) || variant.price < 0)
    ) {
      showProductMessage(
        `Variant ${index + 1}: enter a valid price.`,
        "error"
      );

      return;
    }
  }

  const normalizedSizes =
    variants.map(
      (variant) =>
        variant.size
          .trim()
          .toLowerCase()
    );

  const hasDuplicateSizes =
    new Set(
      normalizedSizes
    ).size !==
    normalizedSizes.length;

  if (
    hasDuplicateSizes
  ) {
    showProductMessage(
      "Each variant must have a unique size.",
      "error"
    );

    return;
  }

  const disabledControls = Array.from(
    productFormModal.querySelectorAll("input, select, textarea, button")
  ).map((control) => [control, control.disabled]);

  isSavingProduct = true;
  disabledControls.forEach(([control]) => {
    control.disabled = true;
  });

  if (
    productSubmitButton
  ) {
    productSubmitButton.disabled =
      true;

    productSubmitButton.textContent =
      "SAVING...";
  }

  const wasEditing =
    editingProductId !==
    null;
  let saveStage = "product details";
  let saveComplete = false;
  const cleanupWarnings = [];

  try {
    const categoryId =
      categoryValue
        ? Number(
            categoryValue
          )
        : null;

    const bandId =
      bandValue
        ? Number(
            bandValue
          )
        : null;

    const productPayload = {
      name,
      slug,

      description:
        description ||
        null,

      type:
        type ||
        null,

      price:
        basePrice,

      material:
        material ||
        null,

      ...(albumColumnsAvailable
        ? {
            release_year:
              Number.isInteger(releaseYear)
                ? releaseYear
                : null,

            format:
              format ||
              null,

            condition:
              condition ||
              null,

            label:
              label ||
              null,

            tracklist:
              tracklist ||
              null,
          }
        : {}),

      category_id:
        Number.isInteger(
          categoryId
        )
          ? categoryId
          : null,

      /*
        IMPORTANT:
        Save the selected band ID.
      */
      band_id:
        Number.isInteger(
          bandId
        )
          ? bandId
          : null,

      is_active:
        isActive,

      updated_at:
        new Date().toISOString(),
    };

    let productId =
      editingProductId;

    /* =====================================================
       DEBUG
       ===================================================== */

    console.log(
      "Saving product:",
      {
        productId,
        bandId,
        bandName:
          bands.find(
            (band) =>
              Number(
                band.id
              ) ===
              Number(
                bandId
              )
          )?.name ||
          "NO BAND",
        productPayload,
      }
    );

    /* =====================================================
       CREATE PRODUCT
       ===================================================== */

    if (
      productId ===
      null
    ) {
      const {
        data,
        error,
      } = await supabase
        .from("products")
        .insert(
          productPayload
        )
        .select(
          "id"
        )
        .single();

      if (error) {
        throw error;
      }

      productId =
        data.id;
      editingProductId = productId;
      productFormTitle.textContent = "EDIT PRODUCT";
    }

    /* =====================================================
       UPDATE PRODUCT
       ===================================================== */

    else {
      const {
        data,
        error,
      } = await supabase
        .from("products")
        .update(
          productPayload
        )
        .eq(
          "id",
          productId
        )
        .select("id")
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        throw new Error("Product was not updated. Reload the page and check access.");
      }
    }

    /* =====================================================
       SAVE VARIANTS
       ===================================================== */

    hasPartialProductSave = true;
    saveStage = "variants";

    await saveProductVariants(
      productId,
      variants
    );

    /* =====================================================
       IMAGE
       ===================================================== */

    if (imageFile) {
      saveStage = "image upload";
      const uploaded =
        await uploadProductImage(
          slug,
          imageFile
        );

      saveStage = "image record";
      let oldPath;
      try {
        oldPath = await saveImageRecord(
          productId,
          uploaded.storagePath,
          name
        );
      } catch (error) {
        const cleanupMessage = await cleanupFailedImageUpload(uploaded.storagePath);
        throw new Error(`${error?.message || "Image record could not be saved."} ${cleanupMessage}`);
      }

      editingImagePath = uploaded.storagePath;
      productFileInput.value = "";

      if (oldPath && oldPath !== uploaded.storagePath) {
        try {
          await removeStorageFile(oldPath);
        } catch (error) {
          cleanupWarnings.push(
            `Old image cleanup failed (${oldPath}): ${error?.message || "unknown error"}.`
          );
        }
      }
    }

    /* =====================================================
       REFRESH DATA
       ===================================================== */

    saveComplete = true;
    hasPartialProductSave = false;
    saveStage = "catalog refresh";

    await loadProducts();

    renderProducts();

    showProductMessage(
      cleanupWarnings.length
        ? `Product saved. ${cleanupWarnings.join(" ")}`
        : wasEditing
          ? "Product updated successfully."
          : "Product created successfully.",
      cleanupWarnings.length ? "error" : "success"
    );
  } catch (error) {
    console.error(
      "Product save failed:",
      error
    );

    const message = saveComplete
      ? `Product saved, but catalog refresh failed. Reload the page; no save retry is needed.`
      : hasPartialProductSave
        ? `Partially saved product #${editingProductId}; ${saveStage} failed. Earlier changes remain saved. Retry in this editor to finish.`
        : `Product details were not confirmed saved.`;

    showProductMessage(
      `${message} ${error?.message || "Unknown error."} ${cleanupWarnings.join(" ")}`.trim(),
      "error"
    );
  } finally {
    isSavingProduct = false;
    disabledControls.forEach(([control, disabled]) => {
      control.disabled = disabled;
    });

    if (productSubmitButton) {
      productSubmitButton.textContent =
        editingProductId !== null
          ? "SAVE CHANGES"
          : "SAVE PRODUCT";
    }

    if (saveComplete) {
      closeProductEditor();
    }
  }
}

/* =========================================================
   ARCHIVE / RESTORE
   ========================================================= */

async function toggleProductActive(
  productId
) {
  const product =
    products.find(
      (item) =>
        Number(item.id) ===
        Number(productId)
    );

  if (!product) {
    return;
  }

  const nextActive =
    product.is_active !==
    true;

  const actionText =
    nextActive
      ? "restore"
      : "hide";

  const confirmed =
    window.confirm(
      nextActive
        ? `Restore ${product.name} to the shop?`
        : `Hide ${product.name} from the shop?`
    );

  if (!confirmed) {
    return;
  }

  try {
    const {
      error,
    } = await supabase
      .from("products")
      .update({
        is_active:
          nextActive,

        updated_at:
          new Date().toISOString(),
      })
      .eq(
        "id",
        product.id
      );

    if (error) {
      throw error;
    }

    product.is_active =
      nextActive;

    renderProducts();

    showProductMessage(
      nextActive
        ? "Product restored to the shop."
        : "Product hidden from the shop.",
      "success"
    );
  } catch (error) {
    console.error(
      `Product ${actionText} failed:`,
      error
    );

    showProductMessage(
      error?.message ||
        `Could not ${actionText} product.`,
      "error"
    );
  }
}

/* =========================================================
   EVENTS
   ========================================================= */

function setupProductEvents() {
  if (!productList) {
    return;
  }

  productList.addEventListener(
    "click",
    (event) => {
      const editButton =
        event.target.closest(
          "[data-edit-product]"
        );

      if (editButton) {
        openProductEditor(
          editButton.dataset
            .editProduct
        );

        return;
      }

      const archiveButton =
        event.target.closest(
          "[data-archive-product]"
        );

      if (archiveButton) {
        toggleProductActive(
          archiveButton.dataset
            .archiveProduct
        );
      }
    }
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (
        event.key ===
          "Escape" &&
        productFormModal &&
        !productFormModal.hidden
      ) {
        closeProductEditor();
      }
    }
  );
}

/* =========================================================
   INIT
   ========================================================= */

async function initProductManagement() {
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

    buildProductSection();

    /*
      Load all required data first.
    */
    await Promise.all([
      loadCategories(),
      loadBands(),
      loadProducts(),
    ]);

    /*
      Populate selects AFTER data has loaded.
    */
    renderCategoryOptions("");

    renderBandOptions("");

    renderProducts();

    setupProductEvents();

  } catch (error) {
    console.error(
      "Product management initialization failed:",
      error
    );
  }
}

/* =========================================================
   START
   ========================================================= */

initProductManagement();