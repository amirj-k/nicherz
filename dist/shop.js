/* =========================================================
   NICHERZ — shop filtering

   The shop grid is rendered at build time. This script only
   filters, sorts and syncs the URL; it never fetches products.
   ========================================================= */

const grid = document.getElementById("shopGrid");
const empty = document.getElementById("shopEmpty");
const count = document.getElementById("shopCount");
const searchInput = document.getElementById("shopSearch");
const headerSearch = document.getElementById("site-search-input");
const artistSelect = document.getElementById("shopArtist");
const sortSelect = document.getElementById("shopSort");
const filterForm = document.getElementById("shopFilterForm");
const filtersPanel = document.getElementById("shopFilters");
const filterToggle = document.getElementById("shopFilterToggle");
const resetButton = document.getElementById("shopReset");
const chips = [...document.querySelectorAll("[data-genre-chip]")];

if (grid) {
  const cards = [...grid.querySelectorAll("[data-album]")];
  const params = new URLSearchParams(window.location.search);

  const state = {
    q: (params.get("q") || "").trim(),
    genre: params.get("genre") || "",
    artist: params.get("artist") || "",
    sort: params.get("sort") || "featured"
  };

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[\u064A]/g, "ی")
      .replace(/[\u0643]/g, "ک")
      .replace(/\s+/g, " ")
      .trim();
  }

  function updateUrl() {
    const next = new URLSearchParams();
    if (state.q) next.set("q", state.q);
    if (state.genre) next.set("genre", state.genre);
    if (state.artist) next.set("artist", state.artist);
    if (state.sort && state.sort !== "featured") next.set("sort", state.sort);
    const query = next.toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
    window.history.replaceState(null, "", url);
  }

  function apply() {
    const query = normalize(state.q);
    let visible = 0;

    for (const card of cards) {
      const matchesQuery = !query || normalize(card.dataset.search).includes(query);
      const matchesGenre = !state.genre || card.dataset.genre === state.genre;
      const matchesArtist = !state.artist || card.dataset.artist === state.artist;
      const show = matchesQuery && matchesGenre && matchesArtist;
      card.hidden = !show;
      if (show) visible++;
    }

    const sorted = [...cards].sort((a, b) => {
      if (state.sort === "newest") return (Number(b.dataset.year) || 0) - (Number(a.dataset.year) || 0);
      if (state.sort === "price-asc") return (Number(a.dataset.price) || 0) - (Number(b.dataset.price) || 0);
      if (state.sort === "price-desc") return (Number(b.dataset.price) || 0) - (Number(a.dataset.price) || 0);
      if (state.sort === "artist") return String(a.dataset.artistName || "").localeCompare(String(b.dataset.artistName || ""), "en");
      return 0;
    });

    for (const card of sorted) grid.appendChild(card);

    if (count) {
      count.innerHTML = `<strong>${visible.toLocaleString("fa-IR")}</strong> آلبوم`;
    }
    if (empty) empty.hidden = visible !== 0;

    for (const chip of chips) {
      chip.classList.toggle("is-active", (chip.dataset.genreChip || "") === state.genre);
    }
    updateUrl();
  }

  function syncControls() {
  if (searchInput) searchInput.value = state.q;
  if (headerSearch) headerSearch.value = state.q;
  if (artistSelect) artistSelect.value = state.artist;
  if (sortSelect) sortSelect.value = state.sort;
  const radios = filterForm?.querySelectorAll('input[name="genre"]') || [];
  for (const radio of radios) radio.checked = radio.value === state.genre;
}
    if (searchInput) searchInput.value = state.q;
    if (artistSelect) artistSelect.value = state.artist;
    if (sortSelect) sortSelect.value = state.sort;
    const radios = filterForm?.querySelectorAll('input[name="genre"]') || [];
    for (const radio of radios) radio.checked = radio.value === state.genre;
  }

  searchInput?.addEventListener("input", () => {
    state.q = searchInput.value;
    apply();
  });

  // Live header search synchronization
  headerSearch?.addEventListener("input", () => {
    state.q = headerSearch.value;
    // Keep the sidebar search input in sync
    if (searchInput) searchInput.value = headerSearch.value;
    apply();
  });

  artistSelect?.addEventListener("change", () => {
    state.artist = artistSelect.value;
    apply();
  });

  sortSelect?.addEventListener("change", () => {
    state.sort = sortSelect.value;
    apply();
  });

  filterForm?.querySelectorAll('input[name="genre"]').forEach(radio => {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      state.genre = radio.value;
      apply();
    });
  });

  for (const chip of chips) {
    chip.addEventListener("click", () => {
      state.genre = chip.dataset.genreChip || "";
      syncControls();
      apply();
    });
  }

  resetButton?.addEventListener("click", () => {
    state.q = "";
    state.genre = "";
    state.artist = "";
    state.sort = "featured";
    syncControls();
    apply();
  });

  filterToggle?.addEventListener("click", () => {
    if (!filtersPanel) return;
    const open = filtersPanel.classList.toggle("is-open");
    filterToggle.setAttribute("aria-expanded", String(open));
  });

  syncControls();
  apply();
}
