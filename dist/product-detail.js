import { supabase } from "./js/supabase.js";

/* =========================================================
   NICHERZ — product page hydration

   The product page is rendered at build time, so this script
   only handles the parts that must stay live: quantity, stock
   limits, cart state and a safe fallback for legacy URLs.
   ========================================================= */

const CART_KEY = "cart";

function readCart() {
  try {
    const cart = JSON.parse(localStorage.getItem(CART_KEY));
    return Array.isArray(cart) ? cart : [];
  } catch {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

function cartQuantity(cart, productId, variantId = null) {
  return cart.reduce((total, item) => {
    if (String(item.productId) !== String(productId)) return total;
    if (variantId !== null && String(item.variantId ?? "") !== String(variantId)) return total;
    return total + Math.max(0, Number(item.quantity) || 0);
  }, 0);
}

function updateCartCount() {
  const total = readCart().reduce((sum, item) => sum + Math.max(0, Number(item.quantity) || 0), 0);
  const node = document.getElementById("cartHeaderCount");
  if (node) node.textContent = `(${total.toLocaleString("fa-IR")})`;
}

function formatPrice(value) {
  const price = Number(value);
  if (!Number.isFinite(price) || price < 0) return "قیمت در حال بررسی";
  return `${Math.round(price).toLocaleString("fa-IR")} تومان`;
}

function toast(message, title, kind = "success") {
  const fn = kind === "warning" ? window.showWarning : window.showSuccess;
  if (typeof fn === "function") fn(message, title);
}

function readSnapshot() {
  const node = document.getElementById("productSnapshot");
  if (!node) return null;
  try {
    const data = JSON.parse(node.textContent);
    return data && Number.isSafeInteger(Number(data.id)) ? data : null;
  } catch {
    return null;
  }
}

function resolveRoute() {
  const params = new URLSearchParams(window.location.search);
  const id = Number(params.get("id"));
  if (Number.isSafeInteger(id) && id > 0) return { id };
  const match = (window.location.pathname || "").match(/^\/product\/([^/]+)\/?$/);
  if (match) {
    try {
      return { slug: decodeURIComponent(match[1]) };
    } catch {
      return {};
    }
  }
  return {};
}

async function fetchSnapshot() {
  const route = resolveRoute();
  if (!route.id && !route.slug) return null;
  let query = supabase
    .from("products")
    .select(`
      id,
      name,
      slug,
      price,
      product_variants (id, size, sku, stock, price),
      product_images (storage_path, alt_text, is_primary, sort_order)
    `)
    .eq("is_active", true);
  query = route.id ? query.eq("id", route.id) : query.eq("slug", route.slug);
  const { data, error } = await query.maybeSingle();
  if (error || !data) return null;
  const variants = (Array.isArray(data.product_variants) ? data.product_variants : []).map(variant => ({
    id: variant.id ?? null,
    size: variant.size || "One Size",
    sku: variant.sku ?? null,
    stock: Math.max(0, Number(variant.stock) || 0),
    price: variant.price ?? null
  }));
  const images = [...(Array.isArray(data.product_images) ? data.product_images : [])].sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
  const image = images.find(item => item.is_primary) || images[0];
  const raw = String(image?.storage_path || "");
  return {
    id: Number(data.id),
    slug: data.slug,
    name: data.name,
    album: data.name,
    artist: "",
    price: data.price,
    image: raw ? (raw.startsWith("http") ? raw : `https://upuqgnysdzqlxpfehqhp.supabase.co/storage/v1/object/public/product_image/${raw.replace(/^product_image\//, "")}`) : "",
    stock: variants.reduce((sum, variant) => sum + variant.stock, 0),
    variants
  };
}

function pickVariant(snapshot) {
  const variants = Array.isArray(snapshot.variants) ? snapshot.variants : [];
  const inStock = variants.find(variant => Number(variant.stock) > 0);
  if (inStock) return inStock;
  if (variants.length) return variants[0];
  return {
    id: null,
    size: "One Size",
    sku: null,
    stock: Math.max(0, Number(snapshot.stock) || 0),
    price: snapshot.price ?? null
  };
}

function syncQuantityBounds(limit) {
  const input = document.getElementById("qtyInput");
  if (!input) return;
  input.max = String(Math.max(1, limit));
  if (Number(input.value) > limit) input.value = String(Math.max(1, limit));
}

function setupQuantity(limit) {
  const input = document.getElementById("qtyInput");
  const decrease = document.getElementById("qtyDecrease");
  const increase = document.getElementById("qtyIncrease");
  if (!input) return;

  const clamp = () => {
    const value = Math.max(1, Math.min(limit || 1, Number.parseInt(input.value, 10) || 1));
    input.value = String(value);
    return value;
  };

  decrease?.addEventListener("click", () => {
    input.value = String(Math.max(1, (Number.parseInt(input.value, 10) || 1) - 1));
    clamp();
  });

  increase?.addEventListener("click", () => {
    input.value = String(Math.min(limit || 1, (Number.parseInt(input.value, 10) || 1) + 1));
    clamp();
  });

  input.addEventListener("change", clamp);
  input.addEventListener("blur", clamp);
}

function setupAddToCart(snapshot, variant) {
  const button = document.getElementById("addToCartBtn");
  if (!button) return;

  const stock = Math.max(0, Number(variant.stock) || 0);
  if (stock <= 0) {
    button.disabled = true;
    button.textContent = "ناموجود";
    return;
  }

  button.addEventListener("click", () => {
    if (button.disabled) return;

    const input = document.getElementById("qtyInput");
    const quantity = Math.max(1, Math.min(stock, Number.parseInt(input?.value, 10) || 1));
    const cart = readCart();
    const already = cartQuantity(cart, snapshot.id, variant.id);

    if (already + quantity > stock) {
      toast("بیشتر از موجودی این آلبوم نمی‌توانی اضافه کنی.", "محدودیت موجودی", "warning");
      return;
    }

    const price = variant.price != null ? Number(variant.price) : Number(snapshot.price);
    const existing = cart.find(item => String(item.productId) === String(snapshot.id) && String(item.variantId ?? "") === String(variant.id ?? ""));

    if (existing) {
      existing.quantity = Math.max(0, Number(existing.quantity) || 0) + quantity;
      existing.name = snapshot.name;
      existing.size = variant.size || "One Size";
      existing.variantId = variant.id;
      existing.sku = variant.sku || null;
      existing.price = price;
      existing.image = snapshot.image || existing.image || "";
    } else {
      cart.push({
        productId: snapshot.id,
        variantId: variant.id,
        name: snapshot.name,
        size: variant.size || "One Size",
        sku: variant.sku || null,
        quantity,
        price,
        image: snapshot.image || ""
      });
    }

    saveCart(cart);
    updateCartCount();

    toast(`${quantity} عدد «${snapshot.album || snapshot.name}» به سبد اضافه شد.`, "افزودن به سبد");

    const original = button.textContent;
    button.textContent = "به سبد اضافه شد";
    button.disabled = true;
    window.setTimeout(() => {
      button.textContent = original;
      const latest = cartQuantity(readCart(), snapshot.id, variant.id);
      button.disabled = latest >= stock;
      if (button.disabled) button.textContent = "موجودی سبد تکمیل شد";
    }, 1400);
  });
}

function applyFallback(snapshot) {
  const name = document.getElementById("productName");
  if (name) name.textContent = snapshot.album || snapshot.name;
  const price = document.getElementById("productPrice");
  if (price) price.textContent = formatPrice(snapshot.price);
  const image = document.getElementById("productImage");
  if (image && snapshot.image) {
    image.src = snapshot.image;
    image.alt = snapshot.name;
  }
  document.title = `${snapshot.name} | NICHERZ`;
}

async function init() {
  updateCartCount();

  let snapshot = readSnapshot();
  if (!snapshot) snapshot = await fetchSnapshot();
  if (!snapshot) return;

  if (!document.getElementById("productSnapshot")) applyFallback(snapshot);

  const variant = pickVariant(snapshot);
  const stock = Math.max(0, Number(variant.stock) || 0);

  syncQuantityBounds(stock);
  setupQuantity(stock);
  setupAddToCart(snapshot, variant);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
  init();
}
