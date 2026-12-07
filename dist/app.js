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
const searchForm = document.querySelector("#search-form");
const catalogSearchInput = document.querySelector("#catalog-site-search");
const catalogSearchForm = document.querySelector("#catalog-search-form");
const searchControls = [
  { input: searchInput, form: searchForm, list: document.querySelector("#header-search-suggestions") },
  { input: catalogSearchInput, form: catalogSearchForm, list: document.querySelector("#catalog-search-suggestions") },
];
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

function installmentPresentation(value) {
  if (!value) return null;
  const match = value.match(/(\d+)\s*(?:parcelas?|x)\s*de\s*(R\$\s*[\d.,]+)/i);
  return match
    ? { amount: match[1] + "x de " + match[2], note: "valor aproximado · consulte as condições no checkout" }
    : { amount: value, note: "consulte as condições no checkout" };
}

function normalizeSearchText(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

function searchableProductText(product) {
  return normalizeSearchText([
    product.name,
    product.brand,
    product.category,
    product.group,
    product.description,
    ...(product.specs || []),
  ].join(" "));
}

function closeSearchSuggestions(control) {
  control.list.hidden = true;
  control.input.setAttribute("aria-expanded", "false");
}

function closeAllSearchSuggestions() {
  searchControls.forEach(closeSearchSuggestions);
}

function matchingSearchSuggestions(query) {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length < 2) return [];
  return products
    .filter((product) => matchesSelectedGroup(product)
      && (!favoritesOnly || favorites.includes(product.id))
      && searchableProductText(product).includes(normalizedQuery))
    .sort((a, b) => {
      const left = normalizeSearchText(a.name);
      const right = normalizeSearchText(b.name);
      const leftRank = left.startsWith(normalizedQuery) ? 0 : left.includes(normalizedQuery) ? 1 : 2;
      const rightRank = right.startsWith(normalizedQuery) ? 0 : right.includes(normalizedQuery) ? 1 : 2;
      return leftRank - rightRank || left.localeCompare(right, "pt-BR");
    })
    .slice(0, 6);
}

function renderSearchSuggestions(control, query) {
  control.list.replaceChildren();
  const normalizedQuery = normalizeSearchText(query);
  const suggestions = matchingSearchSuggestions(normalizedQuery);
  if (normalizedQuery.length < 2) {
    closeSearchSuggestions(control);
    return;
  }

  if (!suggestions.length) {
    const item = document.createElement("li");
    item.className = "search-suggestion-empty";
    item.setAttribute("role", "option");
    item.textContent = "Nenhum produto encontrado";
    control.list.append(item);
  } else {
    suggestions.forEach((product) => {
      const item = document.createElement("li");
      item.setAttribute("role", "presentation");
      const link = document.createElement("a");
      link.className = "search-suggestion";
      link.href = productPageHref(product.id);
      link.setAttribute("role", "option");
      link.setAttribute("aria-label", `${product.name}, ${formatPrice(product.price)}`);

      const thumbnail = document.createElement("span");
      thumbnail.className = "search-suggestion-thumb";
      const imageSource = safeHttps(product.image);
      if (imageSource) {
        const image = document.createElement("img");
        image.src = imageSource;
        image.alt = "";
        image.loading = "lazy";
        thumbnail.append(image);
      } else {
        thumbnail.textContent = "✦";
      }
      const copy = document.createElement("span");
      copy.className = "search-suggestion-copy";
      const name = document.createElement("strong");
      name.textContent = product.name;
      const price = document.createElement("small");
      price.textContent = formatPrice(product.price);
      copy.append(name, price);
      link.append(thumbnail, copy);
      item.append(link);
      control.list.append(item);
    });
  }

  control.list.hidden = false;
  control.input.setAttribute("aria-expanded", "true");
}

function applySearchInput(control) {
  const value = control.input.value;
  searchTerm = normalizeSearchText(value);
  favoritesOnly = false;
  searchControls.forEach((otherControl) => {
    if (otherControl === control) return;
    otherControl.input.value = value;
    closeSearchSuggestions(otherControl);
  });
  renderProducts(true);
  renderSearchSuggestions(control, value);
}

function focusSearchSuggestion(control, direction, currentTarget) {
  const links = Array.from(control.list.querySelectorAll("a.search-suggestion"));
  if (!links.length) return;
  const currentIndex = links.indexOf(currentTarget);
  const nextIndex = currentIndex + direction;
  if (nextIndex < 0) {
    control.input.focus();
    return;
  }
  links[nextIndex % links.length].focus();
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
  const query = normalizeSearchText(searchTerm);
  const filtered = products.filter((product) => {
    return matchesSelectedGroup(product)
      && (!query || searchableProductText(product).includes(query))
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
  card.className = "product-card" + (product.group === "Sazonal" ? " is-holiday-product" : "");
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
  imageWrap.append(imageLink);

  const tag = document.createElement("span");
  tag.className = "product-tag";
  if (product.soldOut) tag.classList.add("sold-out-tag");
  else if (product.group === "Sazonal") tag.classList.add("holiday-tag");
  tag.innerHTML = '<svg class="product-tag-ornament product-tag-tree" viewBox="0 0 24 28" aria-hidden="true"><path d="M12 1 7 8h3L5 14h4l-6 7h18l-6-7h4l-5-6h3l-5-7Z" fill="currentColor"/><path d="M10 20h4v7h-4z" fill="#e6bd69"/><circle cx="8" cy="11" r="1" fill="#f7d98e"/><circle cx="16" cy="16" r="1" fill="#f7d98e"/></svg><span class="product-tag-star" aria-hidden="true">✦</span><span class="product-tag-label"></span><svg class="product-tag-ornament product-tag-gift" viewBox="0 0 28 26" aria-hidden="true"><path d="M3 10h22v14H3zM1 7h26v5H1z" fill="currentColor"/><path d="M12 7h4v17h-4z" fill="#f7d98e"/><path d="M14 7C7 7 7 1 11 1c3 0 3 4 3 6Zm0 0c7 0 7-6 3-6-3 0-3 4-3 6Z" fill="none" stroke="#f7d98e" stroke-width="2" stroke-linecap="round"/></svg>';
  tag.querySelector(".product-tag-label").textContent = product.soldOut ? "MUITO VENDIDO" : (product.group === "Sazonal" ? "Natal Esttore" : product.group);

  const favoriteButton = document.createElement("button");
  favoriteButton.className = "product-favorite" + (favorites.includes(product.id) ? " is-favorite" : "");
  favoriteButton.type = "button";
  favoriteButton.dataset.action = "favorite";
  favoriteButton.dataset.id = product.id;
  favoriteButton.setAttribute("aria-label", favorites.includes(product.id) ? "Remover dos favoritos" : "Adicionar aos favoritos");
  favoriteButton.setAttribute("aria-pressed", String(favorites.includes(product.id)));
  favoriteButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.3 5.7a5.1 5.1 0 0 0-7.2 0L12 6.8l-1.1-1.1a5.1 5.1 0 0 0-7.2 7.2l1.1 1.1L12 21l7.2-7 1.1-1.1a5.1 5.1 0 0 0 0-7.2Z"></path></svg><span>' + (favorites.includes(product.id) ? "Salvo" : "Favoritar") + "</span>";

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
  const installmentInfo = installmentPresentation(product.installmentText);
  if (installmentInfo) {
    const amount = document.createElement("strong");
    amount.className = "product-installment-value";
    amount.textContent = installmentInfo.amount;
    const note = document.createElement("small");
    note.className = "product-installment-note";
    note.textContent = installmentInfo.note;
    installment.setAttribute("aria-label", product.installmentText);
    installment.title = product.installmentText;
    installment.append(amount, note);
  }

  const priceBlock = document.createElement("div");
  priceBlock.className = "product-price-block";
  if (product.group === "Sazonal") {
    const context = document.createElement("span");
    context.className = "product-price-context";
    context.textContent = "Destaque de Natal";
    priceBlock.append(context);
  }
  priceBlock.append(price, installment);
  info.append(category, name, favoriteButton, brand, priceBlock);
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
  card.append(imageWrap, tag, info);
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
  document.querySelectorAll(".holiday-guide-actions button[data-group]").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.group === selectedGroup && !favoritesOnly);
  });
  favoritesToggle.classList.toggle("is-active", favoritesOnly);
}

function fitProductNames() {
  const mobile = window.matchMedia("(max-width: 760px)").matches;
  document.querySelectorAll(".product-name").forEach((title) => {
    title.style.removeProperty("--product-title-size");
    const style = window.getComputedStyle(title);
    const baseSize = Number.parseFloat(style.fontSize);
    const lineHeight = Number.parseFloat(style.lineHeight) || baseSize * 1.3;
    const maxHeight = lineHeight * 3.05;
    const minSize = Math.max(mobile ? 9.5 : 11.5, baseSize - 1.5);
    let size = baseSize;
    while (title.scrollHeight > maxHeight + 1 && size > minSize) {
      size = Math.max(minSize, size - 0.25);
      title.style.setProperty("--product-title-size", `${size}px`);
    }
  });
}

let productNameFitFrame = 0;
window.addEventListener("resize", () => {
  window.cancelAnimationFrame(productNameFitFrame);
  productNameFitFrame = window.requestAnimationFrame(fitProductNames);
}, { passive: true });

function renderProducts(resetLimit = false) {
  if (resetLimit) visibleLimit = 16;
  const filtered = getFilteredProducts();
  const visible = filtered.slice(0, visibleLimit);
  grid.replaceChildren(...visible.map(makeProductCard));
  fitProductNames();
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
  closeAllSearchSuggestions();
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
    label.textContent = count;
    label.setAttribute("aria-label", `${count} ${count === 1 ? "produto" : "produtos"}`);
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
    const favoriteLabel = button.querySelector("span");
    if (favoriteLabel) favoriteLabel.textContent = isFavorite ? "Salvo" : "Favoritar";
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

  document.querySelectorAll(".holiday-guide, .benefit, .section-heading, .category-tile, .products-footer, .feature-image, .feature-copy, .closing-callout, .footer-top, .holiday-guide-actions button, .product-card").forEach((element, index) => prepareReveal(element, index));
}

function resetFilters() {
  searchInput.value = "";
  catalogSearchInput.value = "";
  closeAllSearchSuggestions();
  searchTerm = "";
  selectedGroup = "all";
  favoritesOnly = false;
  categorySelect.value = "all";
  sortSelect.value = "seasonal";
  renderProducts(true);
}

searchControls.forEach((control) => {
  control.form.addEventListener("submit", (event) => {
    event.preventDefault();
    closeAllSearchSuggestions();
    if (control === searchControls[0]) scrollToCatalog();
  });
  control.input.addEventListener("input", () => applySearchInput(control));
  control.input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeSearchSuggestions(control);
    else if (event.key === "ArrowDown" && !control.list.hidden) {
      event.preventDefault();
      focusSearchSuggestion(control, 1, null);
    }
  });
  control.list.addEventListener("keydown", (event) => {
    const currentTarget = event.target.closest("a.search-suggestion");
    if (event.key === "Escape") {
      event.preventDefault();
      closeSearchSuggestions(control);
      control.input.focus();
    } else if (event.key === "ArrowDown" && currentTarget) {
      event.preventDefault();
      focusSearchSuggestion(control, 1, currentTarget);
    } else if (event.key === "ArrowUp" && currentTarget) {
      event.preventDefault();
      focusSearchSuggestion(control, -1, currentTarget);
    }
  });
});

sortSelect.addEventListener("change", () => renderProducts(true));
categorySelect.addEventListener("change", () => {
  selectedGroup = categorySelect.value;
  favoritesOnly = false;
  renderProducts(true);
});

document.addEventListener("click", (event) => {
  searchControls.forEach((control) => {
    if (!control.form.contains(event.target)) closeSearchSuggestions(control);
  });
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
  document.querySelector("#product-total").textContent = String(products.length);
  document.querySelector("#product-total").setAttribute("aria-label", products.length + " produtos");
  renderProducts(true);
  setupSoftAnimations();
}

loadCatalog();
