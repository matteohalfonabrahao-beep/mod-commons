const state = {
  account: null,
  uploads: [],
  filter: "all",
  topic: "all",
  game: "all",
  search: "",
  sort: "newest",
  authMode: "login",
  config: null
};

const elements = {
  accountArea: document.querySelector("#accountArea"),
  catalogGrid: document.querySelector("#catalogGrid"),
  emptyState: document.querySelector("#emptyState"),
  catalogCount: document.querySelector("#catalogCount"),
  catalogCountLabel: document.querySelector("#catalogCountLabel"),
  searchInput: document.querySelector("#searchInput"),
  topicFilter: document.querySelector("#topicFilter"),
  gameFilter: document.querySelector("#gameFilter"),
  sortSelect: document.querySelector("#sortSelect"),
  authModal: document.querySelector("#authModal"),
  authCard: document.querySelector(".auth-card"),
  authForm: document.querySelector("#authForm"),
  authMessage: document.querySelector("#authMessage"),
  authSubmit: document.querySelector("#authSubmit"),
  authTitle: document.querySelector("#authTitle"),
  authSubtitle: document.querySelector("#authSubtitle"),
  uploadModal: document.querySelector("#uploadModal"),
  uploadForm: document.querySelector("#uploadForm"),
  uploadMessage: document.querySelector("#uploadMessage"),
  uploadSubmit: document.querySelector("#uploadSubmit"),
  fileInput: document.querySelector("#uploadFile"),
  fileDropMain: document.querySelector("#fileDropMain"),
  toast: document.querySelector("#toast"),
  googleButton: document.querySelector("#googleButton"),
  discordButton: document.querySelector("#discordButton"),
  githubButton: document.querySelector("#githubButton"),
  providerDivider: document.querySelector("#providerDivider"),
  providerStack: document.querySelector("#providerStack")
};

function escapeText(value) {
  return String(value ?? "");
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function relativeDate(value) {
  const date = new Date(value);
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
  if (days === 0) return "hoje";
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

async function api(url, options = {}) {
  const response = await fetch(url, { credentials: "same-origin", ...options });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Não foi possível concluir o pedido.");
  return payload;
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 3600);
}

function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  const focusTarget = modal.querySelector("input:not([type=checkbox]), button:not([data-close])");
  window.setTimeout(() => focusTarget?.focus(), 20);
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  if (!document.querySelector(".modal-backdrop.is-open")) document.body.style.overflow = "";
}

function setAuthMessage(message, success = false) {
  elements.authMessage.textContent = message;
  elements.authMessage.classList.toggle("is-success", success);
}

function setUploadMessage(message, success = false) {
  elements.uploadMessage.textContent = message;
  elements.uploadMessage.classList.toggle("is-success", success);
}

function openAuth(mode = "login") {
  setAuthMode(mode);
  setAuthMessage("");
  openModal("authModal");
}

function setAuthMode(mode) {
  state.authMode = mode;
  const isRegister = mode === "register";
  elements.authCard.classList.toggle("is-register", isRegister);
  elements.authTitle.innerHTML = isRegister ? "Crie sua <em>conta.</em>" : "Entre pra <em>jogar.</em>";
  elements.authSubtitle.textContent = isRegister
    ? "Crie um perfil para publicar mods e jogos da comunidade."
    : "Acesse sua conta para enviar e acompanhar suas criações.";
  elements.authSubmit.innerHTML = isRegister ? "Criar conta <span aria-hidden=\"true\">↗</span>" : "Entrar <span aria-hidden=\"true\">↗</span>";
  document.querySelectorAll("[data-auth-mode]").forEach((button) => {
    const active = button.dataset.authMode === mode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  document.querySelector("#usernameInput").required = isRegister;
  document.querySelector("#passwordInput").autocomplete = isRegister ? "new-password" : "current-password";
  setAuthMessage("");
}

function renderAccount() {
  elements.accountArea.replaceChildren();
  if (!state.account) {
    const loginButton = document.createElement("button");
    loginButton.type = "button";
    loginButton.className = "button button-quiet";
    loginButton.textContent = "Entrar";
    loginButton.addEventListener("click", () => openAuth("login"));

    const registerButton = document.createElement("button");
    registerButton.type = "button";
    registerButton.className = "button button-lime button-small";
    registerButton.innerHTML = "Criar conta <span aria-hidden=\"true\">↗</span>";
    registerButton.addEventListener("click", () => openAuth("register"));
    elements.accountArea.append(loginButton, registerButton);
    return;
  }

  const signedIn = document.createElement("div");
  signedIn.className = "signed-in";
  const badge = document.createElement("span");
  badge.className = "user-badge";
  badge.textContent = state.account.username.slice(0, 2);
  const username = document.createElement("span");
  username.textContent = state.account.username;
  const logoutButton = document.createElement("button");
  logoutButton.type = "button";
  logoutButton.className = "button button-quiet";
  logoutButton.textContent = "Sair";
  logoutButton.addEventListener("click", logout);
  signedIn.append(badge, username, logoutButton);
  elements.accountArea.append(signedIn);
}

function makeCard(upload) {
  const article = document.createElement("article");
  article.className = "catalog-card";

  const art = document.createElement("div");
  art.className = "card-art";
  const type = document.createElement("span");
  type.className = "card-type";
  type.textContent = upload.kind === "game" ? "JOGO" : "MOD";
  const mark = document.createElement("span");
  mark.className = "card-art-mark";
  mark.textContent = upload.kind === "game" ? "G//" : "M//";
  const version = document.createElement("span");
  version.className = "card-version";
  version.textContent = `V${escapeText(upload.version)}`;
  art.append(type, mark, version);

  const body = document.createElement("div");
  body.className = "card-body";
  const titleRow = document.createElement("div");
  titleRow.className = "card-title-row";
  const title = document.createElement("h3");
  title.className = "card-title";
  title.title = escapeText(upload.title);
  title.textContent = escapeText(upload.title);
  const category = document.createElement("span");
  category.className = "card-category";
  category.textContent = escapeText(upload.category);
  titleRow.append(title, category);

  let compatibility = null;
  if (upload.gameTitle) {
    compatibility = document.createElement("p");
    compatibility.className = "card-compatibility";
    compatibility.textContent = upload.gameVersion
      ? `${upload.gameTitle} · ${upload.gameVersion}`
      : upload.gameTitle;
  }

  const description = document.createElement("p");
  description.className = "card-description";
  description.textContent = escapeText(upload.description);

  const footer = document.createElement("div");
  footer.className = "card-footer";
  const author = document.createElement("span");
  author.className = "card-author";
  author.textContent = escapeText(upload.uploader);
  const meta = document.createElement("span");
  meta.className = "card-meta";
  const size = document.createElement("span");
  size.textContent = formatSize(upload.fileSize);
  const downloads = document.createElement("span");
  downloads.textContent = `${upload.downloads || 0} downloads`;
  footer.append(author, meta);
  meta.append(size, downloads);

  const download = document.createElement("a");
  download.className = "download-link";
  download.href = `/api/download/${encodeURIComponent(upload.id)}`;
  download.setAttribute("download", "");
  const fileLabel = document.createElement("span");
  fileLabel.textContent = escapeText(upload.fileName);
  const arrow = document.createElement("span");
  arrow.textContent = "Baixar ↗";
  download.append(fileLabel, arrow);
  body.append(titleRow);
  if (compatibility) body.append(compatibility);
  body.append(description, footer, download);
  article.append(art, body);
  return article;
}

function visibleUploads() {
  const needle = state.search.trim().toLowerCase();
  const filtered = state.uploads.filter((upload) => {
    if (state.filter !== "all" && upload.kind !== state.filter) return false;
    if (state.topic !== "all" && String(upload.category || "").toLowerCase() !== state.topic.toLowerCase()) return false;
    if (state.game !== "all" && String(upload.gameTitle || "").toLowerCase() !== state.game.toLowerCase()) return false;
    if (!needle) return true;
    return [upload.title, upload.category, upload.gameTitle, upload.gameVersion, upload.description, upload.uploader, upload.fileName]
      .some((value) => String(value || "").toLowerCase().includes(needle));
  });
  if (state.sort === "popular") filtered.sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
  else filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return filtered;
}

function renderFacetOptions(select, values, currentValue, label) {
  const options = [new Option(label, "all"), ...values.map((value) => new Option(value, value))];
  select.replaceChildren(...options);
  const exists = values.some((value) => value.toLowerCase() === currentValue.toLowerCase());
  select.value = exists ? values.find((value) => value.toLowerCase() === currentValue.toLowerCase()) : "all";
  return select.value;
}

function renderFacets() {
  const unique = (field) => [...new Map(state.uploads
    .map((item) => String(item[field] || "").trim())
    .filter(Boolean)
    .map((value) => [value.toLowerCase(), value])).values()]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  state.topic = renderFacetOptions(elements.topicFilter, unique("category"), state.topic, "Todos");
  state.game = renderFacetOptions(elements.gameFilter, unique("gameTitle"), state.game, "Todos");
}

function renderCatalog() {
  const visible = visibleUploads();
  elements.catalogGrid.replaceChildren(...visible.map(makeCard));
  elements.emptyState.hidden = visible.length > 0;
  elements.catalogGrid.hidden = visible.length === 0;
  elements.catalogCount.textContent = String(state.uploads.length);
  elements.catalogCountLabel.textContent = state.uploads.length === 1 ? "arquivo compartilhado" : "arquivos compartilhados";
  if (state.uploads.length && !visible.length) {
    elements.emptyState.querySelector(".empty-title").textContent = "Nenhum resultado por enquanto.";
    elements.emptyState.querySelector(".empty-copy").textContent = "Tente outra busca ou escolha um filtro diferente.";
    elements.emptyState.querySelector("button").hidden = true;
  } else {
    elements.emptyState.querySelector(".empty-title").textContent = "A biblioteca começa com você.";
    elements.emptyState.querySelector(".empty-copy").textContent = "Ainda não há arquivos por aqui. Entre na sua conta e compartilhe a primeira criação.";
    elements.emptyState.querySelector("button").hidden = false;
  }
}

async function loadCatalog() {
  try {
    const payload = await api("/api/catalog");
    state.uploads = payload.uploads || [];
    renderFacets();
    renderCatalog();
  } catch (error) {
    showToast(error.message);
  }
}

async function loadAccount() {
  try {
    const payload = await api("/api/me");
    state.account = payload.account;
    renderAccount();
  } catch {
    state.account = null;
    renderAccount();
  }
}

async function loadConfig() {
  try {
    state.config = await api("/api/config");
    const googleEnabled = Boolean(state.config.googleClientId);
    elements.discordButton.hidden = !state.config.discordEnabled;
    elements.githubButton.hidden = !state.config.githubEnabled;
    elements.googleButton.hidden = !googleEnabled;
    elements.providerStack.hidden = !(googleEnabled || state.config.discordEnabled || state.config.githubEnabled);
    elements.providerDivider.hidden = elements.providerStack.hidden;
    elements.discordButton.addEventListener("click", () => { window.location.href = "/auth/discord"; });
    elements.githubButton.addEventListener("click", () => { window.location.href = "/auth/github"; });
    if (state.config.googleClientId) loadGoogleButton(state.config.googleClientId);
  } catch {
    state.config = null;
  }
}

function loadGoogleButton(clientId) {
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  script.onload = () => {
    if (!window.google?.accounts?.id) return;
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: async (response) => {
        setAuthMessage("");
        try {
          const csrfToken = readCookie("g_csrf_token");
          const payload = await api("/api/auth/google", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ credential: response.credential, csrfToken })
          });
          state.account = payload.account;
          renderAccount();
          closeModal("authModal");
          showToast(`Bem-vindo, ${payload.account.username}.`);
        } catch (error) {
          setAuthMessage(error.message);
        }
      }
    });
    window.google.accounts.id.renderButton(elements.googleButton, {
      theme: "filled_black",
      size: "large",
      shape: "rectangular",
      text: "continue_with",
      width: Math.min(390, Math.max(240, window.innerWidth - 100))
    });
  };
  script.onerror = () => { elements.googleButton.textContent = "Login do Google indisponível no momento."; };
  document.head.append(script);
}

function readCookie(name) {
  const prefix = `${name}=`;
  const item = document.cookie.split(";").map((value) => value.trim()).find((value) => value.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : "";
}

async function logout() {
  try { await api("/api/logout", { method: "POST" }); }
  finally {
    state.account = null;
    renderAccount();
    showToast("Você saiu da sua conta.");
  }
}

function openUpload() {
  if (!state.account) {
    openAuth("register");
    setAuthMessage("Entre ou crie uma conta para enviar arquivos.");
    return;
  }
  setUploadMessage("");
  openModal("uploadModal");
}

async function submitAuth(event) {
  event.preventDefault();
  setAuthMessage("");
  elements.authSubmit.disabled = true;
  elements.authSubmit.textContent = state.authMode === "register" ? "Criando conta..." : "Entrando...";
  const form = new FormData(elements.authForm);
  const body = {
    email: String(form.get("email") || "").trim(),
    password: String(form.get("password") || "")
  };
  const endpoint = state.authMode === "register" ? "/api/register" : "/api/login";
  if (state.authMode === "register") body.username = String(form.get("username") || "").trim();
  try {
    const payload = await api(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    state.account = payload.account;
    renderAccount();
    closeModal("authModal");
    elements.authForm.reset();
    showToast(state.authMode === "register" ? `Conta criada. Bem-vindo, ${payload.account.username}.` : `Bem-vindo de volta, ${payload.account.username}.`);
  } catch (error) {
    setAuthMessage(error.message);
  } finally {
    elements.authSubmit.disabled = false;
    setAuthMode(state.authMode);
  }
}

function utf8Base64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

async function submitUpload(event) {
  event.preventDefault();
  setUploadMessage("");
  const file = elements.fileInput.files[0];
  if (!file) return setUploadMessage("Escolha um arquivo para enviar.");
  const maxBytes = state.config?.maxUploadBytes || 150 * 1024 * 1024;
  if (file.size > maxBytes) return setUploadMessage("O arquivo passou do limite de 150 MB.");
  const metadata = {
    title: document.querySelector("#uploadTitleInput").value.trim(),
    kind: document.querySelector("#uploadKind").value,
    category: document.querySelector("#uploadCategory").value.trim(),
    version: document.querySelector("#uploadVersion").value.trim(),
    gameTitle: document.querySelector("#uploadGameTitle").value.trim(),
    gameVersion: document.querySelector("#uploadGameVersion").value.trim(),
    description: document.querySelector("#uploadDescription").value.trim(),
    fileName: file.name,
    rightsConfirmed: document.querySelector("#rightsConfirmed").checked
  };
  elements.uploadSubmit.disabled = true;
  elements.uploadSubmit.textContent = "Enviando arquivo...";
  try {
    await api("/api/uploads", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Upload-Metadata": utf8Base64(JSON.stringify(metadata))
      },
      body: file
    });
    elements.uploadForm.reset();
    elements.fileDropMain.textContent = "Escolha um arquivo ou solte aqui";
    closeModal("uploadModal");
    await loadCatalog();
    showToast("Arquivo publicado no catálogo.");
    document.querySelector("#catalogo").scrollIntoView({ behavior: "smooth" });
  } catch (error) {
    setUploadMessage(error.message);
  } finally {
    elements.uploadSubmit.disabled = false;
    elements.uploadSubmit.innerHTML = "Publicar arquivo <span aria-hidden=\"true\">↗</span>";
  }
}

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => closeModal(button.dataset.close));
});
document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeModal(backdrop.id);
  });
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") document.querySelectorAll(".modal-backdrop.is-open").forEach((modal) => closeModal(modal.id));
});
document.querySelectorAll("[data-auth-mode]").forEach((button) => button.addEventListener("click", () => setAuthMode(button.dataset.authMode)));
document.querySelector("#loginButton").addEventListener("click", () => openAuth("login"));
document.querySelector("#registerButton").addEventListener("click", () => openAuth("register"));
document.querySelector("#heroUploadButton").addEventListener("click", openUpload);
document.querySelector("#emptyUploadButton").addEventListener("click", openUpload);
document.querySelector("#bannerUploadButton").addEventListener("click", openUpload);
elements.authForm.addEventListener("submit", submitAuth);
elements.uploadForm.addEventListener("submit", submitUpload);
elements.searchInput.addEventListener("input", () => { state.search = elements.searchInput.value; renderCatalog(); });
elements.topicFilter.addEventListener("change", () => { state.topic = elements.topicFilter.value; renderCatalog(); });
elements.gameFilter.addEventListener("change", () => { state.game = elements.gameFilter.value; renderCatalog(); });
elements.sortSelect.addEventListener("change", () => { state.sort = elements.sortSelect.value; renderCatalog(); });
document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    state.filter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((item) => item.classList.toggle("is-selected", item === button));
    renderCatalog();
  });
});
elements.fileInput.addEventListener("change", () => {
  const file = elements.fileInput.files[0];
  elements.fileDropMain.textContent = file ? `${file.name} · ${formatSize(file.size)}` : "Escolha um arquivo ou solte aqui";
});
const fileDrop = document.querySelector(".file-drop");
fileDrop.addEventListener("dragover", (event) => {
  event.preventDefault();
  fileDrop.classList.add("is-dragging");
});
fileDrop.addEventListener("dragleave", () => fileDrop.classList.remove("is-dragging"));
fileDrop.addEventListener("drop", (event) => {
  event.preventDefault();
  fileDrop.classList.remove("is-dragging");
  if (event.dataTransfer.files.length) {
    elements.fileInput.files = event.dataTransfer.files;
    elements.fileInput.dispatchEvent(new Event("change", { bubbles: true }));
  }
});

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("auth") === "connected") showToast("Login conectado com sucesso.");
if (urlParams.get("auth") === "failed") showToast("Não foi possível conectar essa conta. Tente novamente.");
if (urlParams.get("auth") === "unconfigured") showToast("Esse provedor ainda não foi configurado pelo administrador.");
if (["connected", "failed", "unconfigured"].includes(urlParams.get("auth"))) {
  window.history.replaceState({}, "", window.location.pathname);
}

Promise.all([loadAccount(), loadCatalog(), loadConfig()]);

