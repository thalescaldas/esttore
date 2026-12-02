const formatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const productId = new URLSearchParams(window.location.search).get("id");
const loadingState = document.querySelector("#product-loading");
const notFoundState = document.querySelector("#product-not-found");
const purchasePage = document.querySelector("#purchase-page");
const favoriteButton = document.querySelector("#purchase-favorite");
const toast = document.querySelector("#product-toast");

function safeHttps(value) {
  if (typeof value === "string" && /^\.\/assets\/[a-z0-9._-]+$/i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function readFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem("esttore-favorites"));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function writeFavorites(favorites) {
  try {
    localStorage.setItem("esttore-favorites", JSON.stringify(favorites));
  } catch {
    // Keep the page usable when browser storage is unavailable.
  }
}

function setFavoriteState(isFavorite, animate = false) {
  favoriteButton.classList.toggle("is-favorite", isFavorite);
  favoriteButton.setAttribute("aria-pressed", String(isFavorite));
  favoriteButton.setAttribute("aria-label", isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos");
  if (!animate) return;
  favoriteButton.classList.remove("is-animating");
  void favoriteButton.offsetWidth;
  favoriteButton.classList.add("is-animating");
  favoriteButton.addEventListener("animationend", () => favoriteButton.classList.remove("is-animating"), { once: true });
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => toast.classList.remove("is-visible"), 2400);
}

async function loadCatalog() {
  if (window.location.protocol === "file:") {
    await new Promise((resolve, reject) => {
      const fallbackScript = document.createElement("script");
      fallbackScript.src = "./products.js";
      fallbackScript.addEventListener("load", resolve, { once: true });
      fallbackScript.addEventListener("error", reject, { once: true });
      document.head.append(fallbackScript);
    });
    return Array.isArray(window.ESTTORE_PRODUCTS) ? window.ESTTORE_PRODUCTS : [];
  }
  const response = await fetch("./products.json", { cache: "no-store" });
  if (!response.ok) throw new Error("catalog_unavailable");
  return response.json();
}

function renderProduct(product) {
  loadingState.hidden = true;
  purchasePage.hidden = false;
  document.title = product.name + " | Esttore";
  document.querySelector('meta[name="description"]').setAttribute("content", product.name + " — detalhes e compra individual na Esttore.");
  const productTag = document.querySelector("#purchase-tag");
  productTag.textContent = product.soldOut ? "MUITO VENDIDO" : (product.group === "Sazonal" ? "Natal Esttore" : (product.group || "Esttore"));
  productTag.classList.toggle("holiday-tag", product.group === "Sazonal" && !product.soldOut);
  productTag.classList.toggle("sold-out-tag", Boolean(product.soldOut));
  document.querySelector("#purchase-category").textContent = (product.category || product.group || "Catálogo Esttore").split(" > ").join(" · ");
  document.querySelector("#purchase-title").textContent = product.name;
  document.querySelector("#purchase-brand").textContent = product.brand ? "Marca: " + product.brand : "";
  document.querySelector("#purchase-price").textContent = formatter.format(Number(product.price) || 0);
  document.querySelector("#purchase-installment").textContent = product.installmentText || "";
  document.querySelector("#purchase-description").textContent = product.description || "Consulte as informações deste produto no checkout individual.";

  const image = document.querySelector("#purchase-image");
  image.src = safeHttps(product.image);
  image.alt = product.name;
  image.style.objectPosition = product.imagePosition || "center";
  image.addEventListener("error", () => {
    image.classList.add("image-failed");
    image.parentElement.classList.add("has-failed-image");
  }, { once: true });

  const specs = document.querySelector("#purchase-specs");
  specs.replaceChildren();
  (product.specs || []).forEach((description) => {
    const item = document.createElement("li");
    item.textContent = description;
    specs.append(item);
  });
  document.querySelector("#purchase-specs-section").hidden = specs.children.length === 0;

  favoriteButton.dataset.id = product.id;
  setFavoriteState(readFavorites().includes(product.id));

  const checkout = safeHttps(product.checkout);
  const buyButton = document.querySelector("#purchase-buy");
  if (product.soldOut || !checkout) {
    buyButton.removeAttribute("href");
    buyButton.setAttribute("aria-disabled", "true");
    buyButton.tabIndex = -1;
  } else {
    buyButton.href = checkout;
    buyButton.removeAttribute("aria-disabled");
    buyButton.tabIndex = 0;
  }
  buyButton.hidden = !checkout || Boolean(product.soldOut);
  document.querySelector("#purchase-stock-state").hidden = !product.soldOut;
  document.querySelector("#purchase-checkout-note").hidden = Boolean(product.soldOut);
  document.querySelector("#purchase-checkout-note").textContent = checkout
    ? "A compra é concluída no checkout individual. Consulte frete, prazo e formas de pagamento por lá."
    : "O checkout deste produto não está disponível no momento.";
}

favoriteButton.addEventListener("click", () => {
  const favorites = readFavorites();
  const isFavorite = favorites.includes(favoriteButton.dataset.id);
  const updated = isFavorite
    ? favorites.filter((id) => id !== favoriteButton.dataset.id)
    : [...favorites, favoriteButton.dataset.id];
  writeFavorites(updated);
  setFavoriteState(!isFavorite, true);
  showToast(!isFavorite ? "Adicionado aos favoritos" : "Removido dos favoritos");
});

loadCatalog().then((products) => {
  const product = products.find((entry) => entry.id === productId);
  if (!product) {
    loadingState.hidden = true;
    notFoundState.hidden = false;
    return;
  }
  renderProduct(product);
}).catch(() => {
  loadingState.hidden = true;
  notFoundState.hidden = false;
});

