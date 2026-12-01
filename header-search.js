/* =========================================================
   NICHERZ — header search
   Static, instant search over the build-time catalog index.
   ========================================================= */

const form = document.querySelector("[data-site-search]");
const input = form?.querySelector('input[name="q"]');
const panel = form?.querySelector("#siteSearchPanel");

if (form && input && panel) {
  const MIN_CHARS = 2;
  const MAX_RESULTS = 6;
  const state = { items: null, loading: null, token: 0 };

  const faNumber = value => String(value ?? "").replace(/[0-9]/g, digit => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

  const normalize = value => String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[\u200C\u200D]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);

  const formatPrice = value => {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return "";
    return `${faNumber(Math.round(number).toLocaleString("en-US").replace(/,/g, "٬"))} تومان`;
  };

  function loadIndex() {
    if (state.items) return Promise.resolve(state.items);
    if (state.loading) return state.loading;
    state.loading = fetch("/search-index.json", { credentials: "same-origin" })
      .then(response => {
        if (!response.ok) throw new Error(`search index ${response.status}`);
        return response.json();
      })
      .then(rows => {
        state.items = Array.isArray(rows)
          ? rows.filter(item => item && item.slug).map(item => ({
            ...item,
            _title: normalize(item.title),
            _artist: normalize(item.artist),
            _search: normalize(item.search)
          }))
          : [];
        return state.items;
      })
      .catch(() => {
        state.items = [];
        return state.items;
      })
      .finally(() => {
        state.loading = null;
      });
    return state.loading;
  }

  function score(item, tokens) {
    const query = tokens.join(" ");
    if (item._title === query) return 0;
    if (item._title.startsWith(query)) return 1;
    if (tokens.every(token => item._title.includes(token))) return 2;
    if (item._artist.startsWith(query)) return 3;
    if (tokens.every(token => item._artist.includes(token))) return 4;
    return 5;
  }

  function matches(item, tokens) {
    return tokens.every(token => item._search.includes(token));
  }

  function renderEmpty(query) {
    panel.innerHTML = `<p class="site-search__empty">نتیجه‌ای برای «${escapeHtml(query)}» پیدا نشد.</p>
      <a class="site-search__all" href="/shop">مشاهده همه آلبوم‌ها</a>`;
    openPanel();
  }

  function renderResults(items, query) {
    const rows = items.slice(0, MAX_RESULTS).map(item => {
      const image = item.image
        ? `<img src="${escapeHtml(item.image)}" alt="" width="44" height="44" loading="lazy" decoding="async">`
        : `<span class="site-search__fallback" aria-hidden="true">N</span>`;
      const meta = [item.artist, item.year, item.genre].filter(Boolean).join(" · ");
      const price = formatPrice(item.price);
      return `<a class="site-search__item" href="/product/${encodeURIComponent(item.slug)}" role="option">
        <span class="site-search__thumb">${image}</span>
        <span class="site-search__info">
          <strong class="site-search__title">${escapeHtml(item.title)}</strong>
          <small class="site-search__meta">${escapeHtml(meta)}</small>
        </span>
        ${price ? `<span class="site-search__price">${escapeHtml(price)}</span>` : ""}
      </a>`;
    }).join("");

    panel.innerHTML = `<p class="site-search__label">آلبوم‌ها</p>${rows}
      <a class="site-search__all" href="/shop?q=${encodeURIComponent(query)}">مشاهده همه نتایج در فروشگاه</a>`;
    openPanel();
  }

  function positionPanel() {
    if (!window.matchMedia("(max-width: 860px)").matches) {
      panel.style.removeProperty("--search-panel-top");
      return;
    }
    const header = form.closest("[data-site-header]");
    const top = (header ? header.getBoundingClientRect().top : 0);
    const bottom = form.getBoundingClientRect().bottom;
    panel.style.setProperty("--search-panel-top", `${Math.round(bottom - top + 8)}px`);
  }

  function openPanel() {
    positionPanel();
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function closePanel() {
    panel.hidden = true;
    panel.innerHTML = "";
    input.setAttribute("aria-expanded", "false");
  }

  async function run() {
    const query = normalize(input.value);
    if (query.length < MIN_CHARS) {
      closePanel();
      return;
    }

    const token = ++state.token;
    const items = await loadIndex();
    if (token !== state.token) return;

    const tokens = query.split(" ").filter(Boolean);
    const matchesList = items
      .filter(item => matches(item, tokens))
      .sort((a, b) => score(a, tokens) - score(b, tokens) || a._title.localeCompare(b._title, "en"))
      .slice(0, MAX_RESULTS);

    if (!matchesList.length) renderEmpty(input.value.trim());
    else renderResults(matchesList, input.value.trim());
  }

  let timer = null;
  input.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 120);
  });

  input.addEventListener("focus", () => {
    if (normalize(input.value).length >= MIN_CHARS) run();
  });

  input.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closePanel();
      return;
    }
    if (event.key === "ArrowDown" && !panel.hidden) {
      const first = panel.querySelector("a");
      if (first) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  panel.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closePanel();
    input.focus();
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    const query = normalize(input.value);
    window.location.href = query ? `/shop?q=${encodeURIComponent(input.value.trim())}` : "/shop";
  });

  document.addEventListener("click", event => {
    if (panel.hidden) return;
    if (form.contains(event.target)) return;
    closePanel();
  });

  window.addEventListener("resize", () => {
    if (!panel.hidden) positionPanel();
  });

  const initial = new URLSearchParams(window.location.search).get("q");
  if (initial && !input.value) input.value = initial;
}
