const formatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const productId = new URLSearchParams(window.location.search).get("id");
const loadingState = document.querySelector("#product-loading");
const notFoundState = document.querySelector("#product-not-found");
const purchasePage = document.querySelector("#purchase-page");
const favoriteButton = document.querySelector("#purchase-favorite");
const toast = document.querySelector("#product-toast");
const relatedSection = document.querySelector("#purchase-related-section");
const relatedProductsContainer = document.querySelector("#purchase-related-products");

function syncHeaderScrollState() {
  const header = document.querySelector(".site-header");
  if (!header) return;
  const atTop = window.scrollY <= 6;
  header.classList.toggle("is-at-top", atTop);
  header.classList.toggle("is-scrolled", !atTop);
}

window.addEventListener("scroll", syncHeaderScrollState, { passive: true });
syncHeaderScrollState();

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

function installmentPresentation(value) {
  if (!value) return null;
  const match = value.match(/(\d+)\s*(?:parcelas?|x)\s*de\s*(R\$\s*[\d.,]+)/i);
  return match
    ? { amount: match[1] + "x de " + match[2], note: "Valor aproximado · consulte as condições no checkout." }
    : { amount: value, note: "Consulte as condições no checkout." };
}

function setFavoriteButtonState(button, isFavorite, animate = false) {
  button.classList.toggle("is-favorite", isFavorite);
  button.setAttribute("aria-pressed", String(isFavorite));
  button.setAttribute("aria-label", isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos");
  if (!animate) return;
  button.classList.remove("is-animating");
  void button.offsetWidth;
  button.classList.add("is-animating");
  button.addEventListener("animationend", () => button.classList.remove("is-animating"), { once: true });
}

function setFavoriteState(isFavorite, animate = false) {
  setFavoriteButtonState(favoriteButton, isFavorite, animate);
}

function updateFavoriteControls(id, isFavorite, animate = false) {
  document.querySelectorAll(".product-favorite").forEach((button) => {
    if (button.dataset.id === id) setFavoriteButtonState(button, isFavorite, animate);
  });
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => toast.classList.remove("is-visible"), 2400);
}

function renderDescription(description) {
  const container = document.querySelector("#purchase-description");
  container.replaceChildren();
  const paragraphs = String(description || "Consulte as informações completas deste produto no checkout individual.")
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  paragraphs.forEach((text) => {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    container.append(paragraph);
  });
}

function renderSpecs(specifications) {
  const tableBody = document.querySelector("#purchase-specs");
  tableBody.replaceChildren();
  (specifications || []).forEach((rawValue) => {
    const value = String(rawValue || "").replace(/^\s*[•–-]\s*/, "").trim();
    if (!value) return;
    const separator = value.indexOf(":");
    const hasLabel = separator > 0 && separator < 65 && value.slice(separator + 1).trim();
    const row = document.createElement("tr");
    if (hasLabel) {
      const label = document.createElement("th");
      label.scope = "row";
      label.textContent = value.slice(0, separator).trim();
      const detail = document.createElement("td");
      detail.textContent = value.slice(separator + 1).trim();
      row.append(label, detail);
    } else {
      row.className = "purchase-specs-note";
      const detail = document.createElement("td");
      detail.colSpan = 2;
      detail.textContent = value;
      row.append(detail);
    }
    tableBody.append(row);
  });
  document.querySelector("#purchase-specs-section").hidden = tableBody.children.length === 0;
}

function relatedScore(candidate, product) {
  const currentParts = String(product.category || "").toLocaleLowerCase("pt-BR").split(" > ").map((part) => part.trim());
  const candidateParts = String(candidate.category || "").toLocaleLowerCase("pt-BR").split(" > ").map((part) => part.trim());
  let score = 0;
  if (product.category && candidate.category === product.category) score += 6;
  if (currentParts[currentParts.length - 1] && currentParts[currentParts.length - 1] === candidateParts[candidateParts.length - 1]) score += 4;
  if (currentParts[0] && currentParts[0] === candidateParts[0]) score += 2;
  if (product.group && candidate.group === product.group) score += 3;
  return score;
}

function makeRelatedCard(product) {
  const card = document.createElement("article");
  card.className = "purchase-related-card";

  const link = document.createElement("a");
  link.className = "purchase-related-link";
  link.href = `./produto.html?id=${encodeURIComponent(product.id)}`;
  link.setAttribute("aria-label", `Ver ${product.name}`);

  const imageWrap = document.createElement("span");
  imageWrap.className = "purchase-related-image-wrap";
  const image = document.createElement("img");
  image.src = safeHttps(product.image);
  image.alt = product.name;
  image.loading = "lazy";
  image.addEventListener("error", () => imageWrap.classList.add("image-unavailable"), { once: true });

  const badge = document.createElement("span");
  badge.className = "purchase-related-badge";
  badge.textContent = product.group === "Sazonal" ? "Natal Esttore" : (product.group || "Esttore");
  imageWrap.append(image, badge);

  const details = document.createElement("span");
  details.className = "purchase-related-info";
  const title = document.createElement("strong");
  title.className = "purchase-related-name";
  title.textContent = product.name;
  const price = document.createElement("strong");
  price.className = "purchase-related-price";
  price.textContent = formatter.format(Number(product.price) || 0);
  details.append(title, price);

  const installmentInfo = installmentPresentation(product.installmentText);
  if (installmentInfo) {
    const installment = document.createElement("span");
    installment.className = "purchase-related-installment";
    installment.textContent = installmentInfo.amount;
    details.append(installment);
  }
  const linkLabel = document.createElement("span");
  linkLabel.className = "purchase-related-action";
  linkLabel.textContent = "Ver produto";
  details.append(linkLabel);
  link.append(imageWrap, details);

  const favorite = document.createElement("button");
  favorite.className = "product-favorite purchase-related-favorite";
  favorite.type = "button";
  favorite.dataset.id = product.id;
  favorite.setAttribute("aria-pressed", "false");
  favorite.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.3 5.7a5.1 5.1 0 0 0-7.2 0L12 6.8l-1.1-1.1a5.1 5.1 0 0 0-7.2 7.2l1.1 1.1L12 21l7.2-7 1.1-1.1a5.1 5.1 0 0 0 0-7.2Z"></path></svg>';
  setFavoriteButtonState(favorite, readFavorites().includes(product.id));
  favorite.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const saved = readFavorites();
    const isFavorite = saved.includes(product.id);
    const updated = isFavorite ? saved.filter((id) => id !== product.id) : [...saved, product.id];
    writeFavorites(updated);
    updateFavoriteControls(product.id, !isFavorite, true);
    showToast(!isFavorite ? "Adicionado aos favoritos" : "Removido dos favoritos");
  });
  card.append(link, favorite);
  return card;
}

function renderRelatedProducts(product, products) {
  const candidates = products
    .filter((candidate) => candidate.id !== product.id && !candidate.soldOut && safeHttps(candidate.checkout))
    .map((candidate) => ({ product: candidate, score: relatedScore(candidate, product) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || String(a.product.name).localeCompare(String(b.product.name), "pt-BR"))
    .slice(0, 5)
    .map((entry) => entry.product);
  relatedProductsContainer.replaceChildren(...candidates.map(makeRelatedCard));
  relatedProductsContainer.dataset.count = String(candidates.length);
  relatedSection.hidden = candidates.length === 0;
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

function renderProduct(product, products) {
  loadingState.hidden = true;
  purchasePage.hidden = false;
  document.title = product.name + " | Esttore";
  document.querySelector('meta[name="description"]').setAttribute("content", product.name + " — detalhes e compra individual na Esttore");
  const productTag = document.querySelector("#purchase-tag");
  productTag.querySelector(".product-tag-label").textContent = product.soldOut ? "MUITO VENDIDO" : (product.group === "Sazonal" ? "Natal Esttore" : (product.group || "Esttore"));
  productTag.classList.toggle("holiday-tag", product.group === "Sazonal" && !product.soldOut);
  productTag.classList.toggle("sold-out-tag", Boolean(product.soldOut));
  document.querySelector("#purchase-category").textContent = (product.category || product.group || "Catálogo Esttore").split(" > ").join(" · ");
  document.querySelector("#purchase-title").textContent = product.name;
  document.querySelector("#purchase-brand").textContent = product.brand ? "Marca: " + product.brand : "";
  document.querySelector("#purchase-price").textContent = formatter.format(Number(product.price) || 0);
  const installment = document.querySelector("#purchase-installment");
  installment.replaceChildren();
  const installmentInfo = installmentPresentation(product.installmentText);
  if (installmentInfo) {
    const amount = document.createElement("strong");
    amount.className = "purchase-page-installment-value";
    amount.textContent = installmentInfo.amount;
    const note = document.createElement("span");
    note.className = "purchase-page-installment-note";
    note.textContent = installmentInfo.note;
    installment.setAttribute("aria-label", product.installmentText);
    installment.append(amount, note);
  }
  renderDescription(product.description);

  const image = document.querySelector("#purchase-image");
  image.src = safeHttps(product.image);
  image.alt = product.name;
  image.style.objectPosition = product.imagePosition || "center";
  image.addEventListener("error", () => {
    image.classList.add("image-failed");
    image.parentElement.classList.add("has-failed-image");
  }, { once: true });

  renderSpecs(product.specs);
  renderRelatedProducts(product, products);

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
    ? "Finalize em um checkout individual protegido. Confira frete, prazo pelo CEP e formas de pagamento antes de concluir."
    : "O checkout deste produto não está disponível no momento.";
}

favoriteButton.addEventListener("click", () => {
  const favorites = readFavorites();
  const isFavorite = favorites.includes(favoriteButton.dataset.id);
  const updated = isFavorite
    ? favorites.filter((id) => id !== favoriteButton.dataset.id)
    : [...favorites, favoriteButton.dataset.id];
  writeFavorites(updated);
  updateFavoriteControls(favoriteButton.dataset.id, !isFavorite, true);
  showToast(!isFavorite ? "Adicionado aos favoritos" : "Removido dos favoritos");
});

loadCatalog().then((products) => {
  const product = products.find((entry) => entry.id === productId);
  if (!product) {
    loadingState.hidden = true;
    notFoundState.hidden = false;
    return;
  }
  renderProduct(product, products);
}).catch(() => {
  loadingState.hidden = true;
  notFoundState.hidden = false;
});
