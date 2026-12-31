const state = { items: [], type: "all", topic: "all", game: "all", query: "", sort: "newest" };
const ui = {
  grid: document.querySelector("#catalogGrid"),
  empty: document.querySelector("#emptyState"),
  count: document.querySelector("#catalogCount"),
  countLabel: document.querySelector("#catalogCountLabel"),
  status: document.querySelector("#catalogStatus"),
  search: document.querySelector("#searchInput"),
  topic: document.querySelector("#topicFilter"),
  game: document.querySelector("#gameFilter"),
  sort: document.querySelector("#sortSelect")
};

function formatSize(bytes) {
  if (!Number.isFinite(Number(bytes)) || Number(bytes) <= 0) return "";
  const size = Number(bytes);
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

function safeDownloadUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, document.baseURI);
    if (url.origin !== window.location.origin && url.protocol !== "https:") return null;
    return url.href;
  } catch {
    return null;
  }
}

function addText(parent, tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = String(value ?? "");
  parent.append(element);
  return element;
}

function makeCard(item) {
  const card = document.createElement("article");
  card.className = "catalog-card";
  const art = document.createElement("div");
  art.className = "card-art";
  addText(art, "span", "card-type", item.kind === "game" ? "JOGO" : "MOD");
  addText(art, "span", "card-art-mark", item.kind === "game" ? "G//" : "M//");
  if (item.version) addText(art, "span", "card-version", `V${item.version}`);

  const body = document.createElement("div");
  body.className = "card-body";
  const titleRow = document.createElement("div");
  titleRow.className = "card-title-row";
  const title = addText(titleRow, "h3", "card-title", item.title);
  title.title = String(item.title || "");
  if (item.category) addText(titleRow, "span", "card-category", item.category);
  body.append(titleRow);

  if (item.gameTitle) {
    addText(body, "p", "card-compatibility", item.gameVersion ? `${item.gameTitle} · ${item.gameVersion}` : item.gameTitle);
  }
  addText(body, "p", "card-description", item.description || "Sem descrição.");
  const footer = document.createElement("div");
  footer.className = "card-footer";
  addText(footer, "span", "card-author", item.uploader || "Comunidade");
  const meta = document.createElement("span");
  meta.className = "card-meta";
  if (item.fileSize) addText(meta, "span", "", formatSize(item.fileSize));
  if (Number.isFinite(Number(item.downloads))) addText(meta, "span", "", `${Number(item.downloads)} downloads`);
  if (item.updatedAt || item.createdAt) addText(meta, "span", "", formatDate(item.updatedAt || item.createdAt));
  footer.append(meta);
  body.append(footer);

  const href = safeDownloadUrl(item.downloadUrl || item.repoUrl);
  const download = document.createElement(href ? "a" : "span");
  download.className = "download-link";
  if (href) {
    download.href = href;
    download.target = "_blank";
    download.rel = "noopener noreferrer";
  }
  addText(download, "span", "", item.fileName || "Abrir download");
  addText(download, "span", "", href ? "Baixar ↗" : "Link indisponível");
  body.append(download);
  card.append(art, body);
  return card;
}

function uniqueValues(field) {
  return [...new Map(state.items
    .map((item) => String(item[field] || "").trim())
    .filter(Boolean)
    .map((value) => [value.toLocaleLowerCase(), value])).values()]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
}

function updateFacet(select, values, selected) {
  const options = [new Option("Todos", "all"), ...values.map((value) => new Option(value, value))];
  select.replaceChildren(...options);
  select.value = values.find((value) => value.toLocaleLowerCase() === selected.toLocaleLowerCase()) || "all";
  return select.value;
}

function updateFacets() {
  state.topic = updateFacet(ui.topic, uniqueValues("category"), state.topic);
  state.game = updateFacet(ui.game, uniqueValues("gameTitle"), state.game);
}

function filteredItems() {
  const query = state.query.trim().toLocaleLowerCase();
  const items = state.items.filter((item) => {
    if (state.type !== "all" && item.kind !== state.type) return false;
    if (state.topic !== "all" && String(item.category || "").toLocaleLowerCase() !== state.topic.toLocaleLowerCase()) return false;
    if (state.game !== "all" && String(item.gameTitle || "").toLocaleLowerCase() !== state.game.toLocaleLowerCase()) return false;
    if (!query) return true;
    return [item.title, item.category, item.gameTitle, item.gameVersion, item.description, item.uploader]
      .some((value) => String(value || "").toLocaleLowerCase().includes(query));
  });
  if (state.sort === "popular") items.sort((a, b) => Number(b.downloads || 0) - Number(a.downloads || 0));
  else items.sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
  return items;
}

function render() {
  const items = filteredItems();
  ui.grid.replaceChildren(...items.map(makeCard));
  ui.grid.hidden = items.length === 0;
  ui.empty.hidden = items.length > 0;
  ui.count.textContent = String(state.items.length);
  ui.countLabel.textContent = state.items.length === 1 ? "item no catálogo" : "itens no catálogo";
  const noMatches = state.items.length > 0 && items.length === 0;
  ui.empty.querySelector(".empty-title").textContent = noMatches ? "Nenhum resultado encontrado." : "Ainda não há itens no catálogo.";
  ui.empty.querySelector(".empty-copy").textContent = noMatches
    ? "Tente outra busca ou altere os filtros."
    : "Sugira o primeiro mod ou jogo. A equipe revisa a contribuição e publica no catálogo.";
  ui.empty.querySelector("a").hidden = noMatches;
  ui.status.textContent = `${items.length} ${items.length === 1 ? "resultado" : "resultados"}`;
}

async function loadCatalog() {
  try {
    const response = await fetch("./mods.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Não foi possível carregar mods.json.");
    const payload = await response.json();
    state.items = Array.isArray(payload) ? payload : Array.isArray(payload.mods) ? payload.mods : [];
    updateFacets();
    render();
  } catch (error) {
    state.items = [];
    updateFacets();
    render();
    ui.status.textContent = error.message;
  }
}

ui.search.addEventListener("input", () => { state.query = ui.search.value; render(); });
ui.topic.addEventListener("change", () => { state.topic = ui.topic.value; render(); });
ui.game.addEventListener("change", () => { state.game = ui.game.value; render(); });
ui.sort.addEventListener("change", () => { state.sort = ui.sort.value; render(); });
document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    state.type = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((item) => item.classList.toggle("is-selected", item === button));
    render();
  });
});

loadCatalog();

