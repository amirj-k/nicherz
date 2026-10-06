import { supabase } from "./js/supabase.js";

/* =========================================================
   NICHERZ — header state

   The header is rendered at build time. This module only keeps
   the account link and cart counter in sync; it never rebuilds
   the header or footer.
   ========================================================= */

function updateCartCount() {
  let total = 0;
  try {
    const cart = JSON.parse(localStorage.getItem("cart") || "[]");
    if (Array.isArray(cart)) {
      total = cart.reduce((sum, item) => sum + Math.max(0, Number(item.quantity) || 0), 0);
    }
  } catch {
    total = 0;
  }
  document.querySelectorAll("#cartHeaderCount, [data-cart-count]").forEach(node => {
    node.textContent = `(${total.toLocaleString("fa-IR")})`;
  });
}

function setAuthLink(user) {
  document.querySelectorAll("[data-auth-link]").forEach(link => {
    if (user) {
      link.textContent = "حساب من";
      link.href = "/account";
    } else {
      link.textContent = "ورود";
      link.href = "/login";
    }
  });
}

async function init() {
  updateCartCount();
  window.addEventListener("storage", event => {
    if (!event.key || event.key === "cart") updateCartCount();
  });

  try {
    const { data } = await supabase.auth.getSession();
    setAuthLink(data?.session?.user || null);
  } catch {
    setAuthLink(null);
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    setAuthLink(session?.user || null);
    updateCartCount();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
  init();
}
