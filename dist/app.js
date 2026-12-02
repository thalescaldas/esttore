const TECHNOLOGY_GROUPS = new Set([
  "Celulares e Telefones",
  "Câmeras e Acessórios",
  "Eletrônicos, Áudio e Vídeo",
  "Eletrodomésticos",
  "Games",
  "Informática",
]);

const formatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const grid = document.querySelector("#product-grid");
const emptyState = document.querySelector("#empty-state");
const searchInput = document.querySelector("#site-search");
const sortSelect = document.querySelector("#sort-products");
const categorySelect = document.querySelector("#category-select");
const filterRow = document.querySelector("#filter-row");
const favoritesToggle = document.querySelector("#favorites-toggle");
const loadMoreButton = document.querySelector("#load-more");
const toast = document.querySelector("#toast");

let products = [];
let selectedGroup = "all";
let searchTerm = "";
let favoritesOnly = false;
let favorites = readStorage("esttore-favorites", []);
let visibleLimit = 16;
let toastTimeout;
let revealObserver;

function readStorage(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function saveFavorites() {
  try {
    localStorage.setItem("esttore-favorites", JSON.stringify(favorites));
  } catch {
    // Favorites remain usable when browser storage is unavailable.
  }
}

function safeHttps(value) {
  if (typeof value === "string" && /^\.\/assets\/[a-z0-9._-]+$/i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function productPageHref(productId) {
  return "./produto.html?id=" + encodeURIComponent(productId);
}

function formatPrice(value) {
  return formatter.format(value);
}

function categoryLabel(product) {
  return product.category || product.group || "Catálogo Esttore";
}

function compactInstallment(value) {
  if (!value) return "";
  const match = value.match(/(\d+)\s+parcelas?\s+de\s+(R\$\s*[\d.,]+)/i);
  return match ? "até " + match[1] + "x de " + match[2] : value;
}

function scrollToCatalog() {
  const productsSection = document.querySelector("#produtos");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  productsSection.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
}

function matchesSelectedGroup(product) {
  if (selectedGroup === "all") return true;
  if (selectedGroup === "technology") return TECHNOLOGY_GROUPS.has(product.group);
  return product.group === selectedGroup;
}

function getFilteredProducts() {
  const query = searchTerm.toLocaleLowerCase("pt-BR");
  const filtered = products.filter((product) => {
    const text = [
      product.name,
      product.brand,
      product.category,
      product.description,
      ...(product.specs || []),
    ].join(" ").toLocaleLowerCase("pt-BR");
    return matchesSelectedGroup(product)
      && (!query || text.includes(query))
      && (!favoritesOnly || favorites.includes(product.id));
  });

  switch (sortSelect.value) {
    case "price-low":
      filtered.sort((a, b) => a.price - b.price);
      break;
    case "price-high":
      filtered.sort((a, b) => b.price - a.price);
      break;
    case "name":
      filtered.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      break;
    case "seasonal":
      filtered.sort((a, b) => Number(b.group === "Sazonal") - Number(a.group === "Sazonal"));
      break;
  }
  return filtered;
}

function makeProductCard(product) {
  const card = document.createElement("article");
  card.className = "product-card";
  card.dataset.id = product.id;

  const imageWrap = document.createElement("div");
  imageWrap.className = "product-image-wrap product-tone-" + (Number(product.id) % 5);
  const imageLink = document.createElement("a");
  imageLink.className = "product-image-link";
  imageLink.href = productPageHref(product.id);
  imageLink.setAttribute("aria-label", "Ver produto: " + product.name);
  const image = document.createElement("img");
  image.src = safeHttps(product.image);
  image.alt = product.name;
  image.style.objectPosition = product.imagePosition || "center";
  image.loading = "lazy";
  image.addEventListener("error", () => {
    image.classList.add("image-failed");
    imageWrap.classList.add("has-failed-image");
  }, { once: true });
  imageLink.append(image);
  const openIndicator = document.createElement("span");
  openIndicator.className = "product-open-indicator";
  openIndicator.setAttribute("aria-hidden", "true");
  openIndicator.textContent = "↗";
  imageLink.append(openIndicator);
  imageWrap.append(imageLink);

  const tag = document.createElement("span");
  tag.className = "product-tag";
  if (product.soldOut) tag.classList.add("sold-out-tag");
  else if (product.group === "Sazonal") tag.classList.add("holiday-tag");
  tag.textContent = product.soldOut ? "MUITO VENDIDO" : (product.group === "Sazonal" ? "Natal Esttore" : product.group);
  imageWrap.append(tag);

  const favoriteButton = document.createElement("button");
  favoriteButton.className = "product-favorite" + (favorites.includes(product.id) ? " is-favorite" : "");
  favoriteButton.type = "button";
  favoriteButton.dataset.action = "favorite";
  favoriteButton.dataset.id = product.id;
  favoriteButton.setAttribute("aria-label", favorites.includes(product.id) ? "Remover dos favoritos" : "Adicionar aos favoritos");
  favoriteButton.setAttribute("aria-pressed", String(favorites.includes(product.id)));
  favoriteButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.3 5.7a5.1 5.1 0 0 0-7.2 0L12 6.8l-1.1-1.1a5.1 5.1 0 0 0-7.2 7.2l1.1 1.1L12 21l7.2-7 1.1-1.1a5.1 5.1 0 0 0 0-7.2Z"></path></svg>';
  imageWrap.append(favoriteButton);

  const info = document.createElement("div");
  info.className = "product-info";

  const category = document.createElement("span");
  category.className = "product-category";
  category.textContent = categoryLabel(product);

  const name = document.createElement("h3");
  name.className = "product-name";
  const nameLink = document.createElement("a");
  nameLink.href = productPageHref(product.id);
  nameLink.textContent = product.name;
  name.append(nameLink);

  const brand = document.createElement("span");
  brand.className = "product-brand";
  brand.textContent = product.brand ? "Marca: " + product.brand : "";

  const price = document.createElement("strong");
  price.className = "product-price";
  price.textContent = formatPrice(product.price);

  const installment = document.createElement("span");
  installment.className = "product-installments";
  installment.textContent = compactInstallment(product.installmentText);

  info.append(category, name, brand, price, installment);
  if (product.soldOut) {
    const stockNote = document.createElement("span");
    stockNote.className = "product-stock-note";
    const stockIcon = document.createElement("span");
    stockIcon.setAttribute("aria-hidden", "true");
    stockIcon.textContent = "✦";
    const stockText = document.createElement("span");
    stockText.textContent = "Fora de estoque no momento";
    stockNote.append(stockIcon, stockText);
    info.append(stockNote);
  }
  card.append(imageWrap, info);
  return card;
}

function syncFilterState() {
  document.querySelectorAll(".filter-chip").forEach((button) => {
    button.classList.toggle("active", button.dataset.group === selectedGroup && !favoritesOnly);
  });
  document.querySelectorAll(".category-tile[data-group]").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.group === selectedGroup);
  });
  document.querySelectorAll('[data-group="Sazonal"]').forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.group === selectedGroup && !favoritesOnly);
  });
  favoritesToggle.classList.toggle("is-active", favoritesOnly);
}

function renderProducts(resetLimit = false) {
  if (resetLimit) visibleLimit = 16;
  const filtered = getFilteredProducts();
  const visible = filtered.slice(0, visibleLimit);
  grid.replaceChildren(...visible.map(makeProductCard));
  Array.from(grid.children).forEach((card, index) => prepareReveal(card, index));
  grid.hidden = visible.length === 0;
  emptyState.hidden = visible.length !== 0;
  document.querySelector("#product-visible-count").textContent = String(visible.length);
  document.querySelector("#product-total").textContent = String(filtered.length);
  loadMoreButton.hidden = visible.length >= filtered.length;
  syncFilterState();
  prepareReveal(document.querySelector(".products-footer"));
}

function setGroup(group, scrollToProducts = true) {
  selectedGroup = group;
  favoritesOnly = false;
  categorySelect.value = Array.from(categorySelect.options).some((option) => option.value === group) ? group : "all";
  renderProducts(true);
  if (scrollToProducts) scrollToCatalog();
}

function populateCategorySelect() {
  const groups = [...new Set(products.map((product) => product.group).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  groups.forEach((group) => {
    const option = document.createElement("option");
    option.value = group;
    option.textContent = group;
    categorySelect.append(option);
  });
}

function populateCategoryCounts() {
  document.querySelectorAll("[data-count-for]").forEach((label) => {
    const group = label.dataset.countFor;
    const count = group === "technology"
      ? products.filter((product) => TECHNOLOGY_GROUPS.has(product.group)).length
      : products.filter((product) => product.group === group).length;
    label.textContent = count + (count === 1 ? " produto" : " produtos");
  });
}

function setupHeroProducts() {
  const seasonal = products.filter((product) => product.group === "Sazonal");
  if (!seasonal.length) return;
  const primary = seasonal[0];
  const secondary = seasonal[1] || seasonal[0];
  const heroPrimaryImage = document.querySelector("#hero-primary-image");
  heroPrimaryImage.src = safeHttps(primary.image);
  heroPrimaryImage.alt = primary.name;
  document.querySelector("#hero-primary-name").textContent = primary.name;

  const heroSecondaryImage = document.querySelector("#hero-secondary-image");
  heroSecondaryImage.src = safeHttps(secondary.image);
  heroSecondaryImage.alt = secondary.name;

}

function toggleFavorite(id) {
  if (favorites.includes(id)) favorites = favorites.filter((favorite) => favorite !== id);
  else favorites.push(id);
  saveFavorites();
  const isFavorite = favorites.includes(id);
  document.querySelectorAll(".product-favorite").forEach((button) => {
    if (button.dataset.id !== id) return;
    button.classList.toggle("is-favorite", isFavorite);
    button.setAttribute("aria-pressed", String(isFavorite));
    button.setAttribute("aria-label", isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos");
    button.classList.remove("is-animating");
    void button.offsetWidth;
    button.classList.add("is-animating");
    button.addEventListener("animationend", () => button.classList.remove("is-animating"), { once: true });
  });
  if (favoritesOnly && !isFavorite) renderProducts();
  const product = products.find((entry) => entry.id === id);
  if (product) showToast(isFavorite ? "Adicionado aos favoritos: " + product.name : "Removido dos favoritos: " + product.name);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove("is-visible"), 2500);
}

function prepareReveal(element, index = 0) {
  if (!element) return;
  const siblingIndex = element.parentElement
    ? Array.from(element.parentElement.children).indexOf(element)
    : index;
  if (element.classList.contains("product-card")) {
    element.style.setProperty("--reveal-delay", `${(siblingIndex % 4) * 70}ms`);
  } else if (element.matches(".category-tile, .holiday-guide-actions button")) {
    element.style.setProperty("--reveal-delay", `${(siblingIndex % 3) * 70}ms`);
  }
  if (!revealObserver) return;
  element.classList.add("reveal-item");
  revealObserver.observe(element);
}

function setupSoftAnimations() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      revealObserver.unobserve(entry.target);
    });
  }, { threshold: 0.1, rootMargin: "0px 0px -8% 0px" });

  document.querySelectorAll(".holiday-guide, .benefit, .section-heading, .category-tile, .products-footer, .feature-image, .feature-copy, .closing-callout, .footer-top, .footer-bottom, .holiday-guide-actions button, .product-card").forEach((element, index) => prepareReveal(element, index));
}

function resetFilters() {
  searchInput.value = "";
  searchTerm = "";
  selectedGroup = "all";
  favoritesOnly = false;
  categorySelect.value = "all";
  sortSelect.value = "seasonal";
  renderProducts(true);
}

document.querySelector("#search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  scrollToCatalog();
});

searchInput.addEventListener("input", () => {
  searchTerm = searchInput.value.trim().toLocaleLowerCase("pt-BR");
  favoritesOnly = false;
  renderProducts(true);
});

sortSelect.addEventListener("change", () => renderProducts(true));
categorySelect.addEventListener("change", () => {
  selectedGroup = categorySelect.value;
  favoritesOnly = false;
  renderProducts(true);
});

document.addEventListener("click", (event) => {
  const groupControl = event.target.closest("[data-group]");
  if (groupControl) {
    if (groupControl.tagName === "A") event.preventDefault();
    setGroup(groupControl.dataset.group);
    return;
  }

  const action = event.target.closest("[data-action]");
  if (!action) return;
  if (action.dataset.action === "favorite") toggleFavorite(action.dataset.id);
});

favoritesToggle.addEventListener("click", () => {
  favoritesOnly = !favoritesOnly;
  selectedGroup = "all";
  categorySelect.value = "all";
  renderProducts(true);
  scrollToCatalog();
});

document.querySelector("#clear-filters").addEventListener("click", resetFilters);
loadMoreButton.addEventListener("click", () => {
  visibleLimit += 16;
  renderProducts();
});

grid.addEventListener("error", (event) => {
  if (event.target instanceof HTMLImageElement) event.target.classList.add("image-failed");
}, true);

async function loadCatalog() {
  if (location.protocol === "file:") {
    try {
      await new Promise((resolve, reject) => {
        const fallbackScript = document.createElement("script");
        fallbackScript.src = "./products.js";
        fallbackScript.addEventListener("load", resolve, { once: true });
        fallbackScript.addEventListener("error", reject, { once: true });
        document.head.append(fallbackScript);
      });
      products = Array.isArray(window.ESTTORE_PRODUCTS) ? window.ESTTORE_PRODUCTS : [];
    } catch {
      products = [];
    }
  } else {
    try {
      const response = await fetch("./products.json", { cache: "no-store" });
      if (!response.ok) throw new Error("catalog_unavailable");
      products = await response.json();
    } catch {
      products = Array.isArray(window.ESTTORE_PRODUCTS) ? window.ESTTORE_PRODUCTS : [];
    }
  }

  if (!products.length) {
    document.querySelector("#product-subtitle").textContent = "Não foi possível carregar o catálogo.";
    grid.hidden = true;
    emptyState.hidden = false;
    emptyState.querySelector("b").textContent = "Catálogo indisponível";
    emptyState.querySelector("p").textContent = "Recarregue a página para tentar novamente.";
    document.querySelector("#product-total").textContent = "0";
    return;
  }

  products.forEach((product, index) => { product.sourceOrder = index; });
  const validIds = new Set(products.map((product) => product.id));
  favorites = favorites.filter((id) => validIds.has(id));
  saveFavorites();
  populateCategorySelect();
  populateCategoryCounts();
  setupHeroProducts();
  const seasonalCount = products.filter((product) => product.group === "Sazonal").length;
  document.querySelector("#product-subtitle").textContent =
    products.length + " produtos do catálogo enviado · " + seasonalCount + " opções de Natal.";
  document.querySelector("#product-total").textContent = String(products.length);
  document.querySelector("#product-total").setAttribute("aria-label", products.length + " produtos");
  renderProducts(true);
  setupSoftAnimations();
}

loadCatalog();

