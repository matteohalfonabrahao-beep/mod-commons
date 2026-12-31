const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { OAuth2Client } = require("google-auth-library");

const scrypt = promisify(crypto.scrypt);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = path.join(ROOT, "data");
const FILES_DIR = path.join(DATA_DIR, "files");
const RECORDS_DIR = path.join(DATA_DIR, "records");
const ACCOUNTS_FILE = path.join(DATA_DIR, "accounts.json");
const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD_BYTES = 150 * 1024 * 1024;
const SESSION_LIFETIME_SECONDS = 60 * 60 * 24 * 14;
const ALLOWED_EXTENSIONS = new Set([
  ".zip", ".7z", ".rar", ".mcpack", ".mcaddon", ".pak", ".pck", ".mod", ".jar"
]);
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || "";
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || "";
const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || "";
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || "";
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID || undefined);
const sessions = new Map();
const oauthStates = new Map();
let accountQueue = Promise.resolve();

function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(value));
}

function text(res, status, value, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": contentType, "X-Content-Type-Options": "nosniff" });
  res.end(value);
}

function redirect(res, location) {
  res.writeHead(303, { Location: location, "Cache-Control": "no-store" });
  res.end();
}

function appendCookie(res, value) {
  const current = res.getHeader("Set-Cookie");
  if (!current) return res.setHeader("Set-Cookie", value);
  res.setHeader("Set-Cookie", [...(Array.isArray(current) ? current : [current]), value]);
}

function requestError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function readJsonBody(req, maxBytes = 32 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw requestError(413, "Esse pedido ficou grande demais.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw requestError(400, "O pedido não contém JSON válido.");
  }
}

async function readAccounts() {
  try {
    return JSON.parse(await fsp.readFile(ACCOUNTS_FILE, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function atomicWrite(filePath, content) {
  const temporaryPath = `${filePath}.tmp-${crypto.randomBytes(6).toString("hex")}`;
  await fsp.writeFile(temporaryPath, content, { mode: 0o600 });
  await fsp.rename(temporaryPath, filePath);
}

function mutateAccounts(mutator) {
  const operation = accountQueue.then(async () => {
    const accounts = await readAccounts();
    const result = await mutator(accounts);
    await atomicWrite(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2));
    return result;
  });
  accountQueue = operation.catch(() => {});
  return operation;
}

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function makeUsername(value, accounts) {
  const base = String(value || "player")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 16) || "player";
  let candidate = base;
  let suffix = 2;
  while (accounts.some((account) => account.username.toLowerCase() === candidate.toLowerCase())) {
    candidate = `${base.slice(0, Math.max(3, 20 - String(suffix).length))}${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function publicAccount(account) {
  return { id: account.id, username: account.username };
}

async function createFederatedAccount(provider, subject, email, displayName) {
  const normalizedEmail = normalizeEmail(email) || null;
  return mutateAccounts((accounts) => {
    let account = accounts.find((item) => item.providers && item.providers[provider] === subject);
    if (!account && normalizedEmail) {
      account = accounts.find((item) => item.email && normalizeEmail(item.email) === normalizedEmail);
    }
    if (!account) {
      account = {
        id: crypto.randomBytes(16).toString("hex"),
        username: makeUsername(displayName || (normalizedEmail ? normalizedEmail.split("@")[0] : "player"), accounts),
        email: normalizedEmail,
        passwordSalt: null,
        passwordHash: null,
        providers: {},
        createdAt: new Date().toISOString()
      };
      accounts.push(account);
    }
    account.providers = account.providers || {};
    account.providers[provider] = subject;
    if (!account.email && normalizedEmail) account.email = normalizedEmail;
    return publicAccount(account);
  });
}

function parseCookies(req) {
  const result = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try { result[name] = decodeURIComponent(value); } catch { result[name] = value; }
  }
  return result;
}

function cookieFlags() {
  return `Path=/; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}

function establishSession(res, account) {
  const token = crypto.randomBytes(32).toString("base64url");
  sessions.set(token, { account: publicAccount(account), expiresAt: Date.now() + SESSION_LIFETIME_SECONDS * 1000 });
  appendCookie(res, `modcommons_session=${token}; ${cookieFlags()}; Max-Age=${SESSION_LIFETIME_SECONDS}`);
}

function currentAccount(req) {
  const token = parseCookies(req).modcommons_session;
  if (!token) return null;
  const session = sessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session.account;
}

function requireAccount(req, res) {
  const account = currentAccount(req);
  if (!account) {
    json(res, 401, { error: "Entre na sua conta para enviar arquivos." });
    return null;
  }
  return account;
}

function safeFileName(value) {
  const leaf = String(value || "arquivo.zip").replace(/^.*[\\/]/, "");
  return leaf.replace(/[^a-zA-Z0-9._()+ -]/g, "_").slice(0, 120) || "arquivo.zip";
}

function safeRecord(record) {
  return {
    id: record.id,
    title: record.title,
    kind: record.kind,
    category: record.category,
    version: record.version,
    gameTitle: record.gameTitle || "",
    gameVersion: record.gameVersion || "",
    description: record.description,
    fileName: record.fileName,
    fileSize: record.fileSize,
    uploader: record.uploader,
    createdAt: record.createdAt,
    downloads: record.downloads || 0,
    extension: record.extension
  };
}

async function readCatalog() {
  const names = await fsp.readdir(RECORDS_DIR);
  const records = await Promise.all(names.filter((name) => name.endsWith(".json")).map(async (name) => {
    try { return JSON.parse(await fsp.readFile(path.join(RECORDS_DIR, name), "utf8")); }
    catch { return null; }
  }));
  return records.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function metadataFromHeader(header) {
  if (!header || header.length > 16_000) throw requestError(400, "Os dados do envio estão faltando ou são grandes demais.");
  try { return JSON.parse(Buffer.from(header, "base64").toString("utf8")); }
  catch { throw requestError(400, "Os dados do envio não são válidos."); }
}

async function writeRequestBody(req, temporaryPath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(temporaryPath, { flags: "wx", mode: 0o600 });
    let size = 0;
    let tooLarge = false;
    let outputFailure = null;
    const finished = new Promise((done, fail) => {
      output.once("finish", done);
      output.once("error", fail);
    });
    finished.catch(() => {});

    output.on("error", (error) => {
      outputFailure = error;
      req.resume();
    });
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) {
        tooLarge = true;
        return;
      }
      if (!tooLarge && !outputFailure && !output.write(chunk)) {
        req.pause();
        output.once("drain", () => req.resume());
      }
    });
    req.once("aborted", () => {
      output.destroy();
      reject(new Error("O envio foi interrompido."));
    });
    req.once("error", (error) => {
      output.destroy();
      reject(error);
    });
    req.once("end", async () => {
      if (tooLarge) {
        const closed = output.closed ? Promise.resolve() : new Promise((done) => output.once("close", done));
        output.destroy();
        await closed;
        resolve({ size, tooLarge: true });
        return;
      }
      if (outputFailure) {
        reject(outputFailure);
        return;
      }
      output.end();
      try {
        await finished;
        resolve({ size, tooLarge: false });
      } catch (error) {
        reject(error);
      }
    });
  });
}

function getSiteOrigin(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, "");
  const forwarded = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const protocol = forwarded || (req.socket.encrypted ? "https" : "http");
  return `${protocol}://${req.headers.host || `localhost:${PORT}`}`;
}

function oauthRedirectUri(req, provider) {
  const environmentKey = `${provider.toUpperCase()}_REDIRECT_URI`;
  return process.env[environmentKey] || `${getSiteOrigin(req)}/auth/${provider}/callback`;
}

function oauthStateCookie(res, state) {
  appendCookie(res, `modcommons_oauth_state=${state}; ${cookieFlags()}; Max-Age=600`);
}

function clearOAuthStateCookie(res) {
  appendCookie(res, `modcommons_oauth_state=; ${cookieFlags()}; Max-Age=0`);
}

function startOAuth(req, res, provider) {
  const isDiscord = provider === "discord";
  const clientId = isDiscord ? DISCORD_CLIENT_ID : GITHUB_CLIENT_ID;
  const clientSecret = isDiscord ? DISCORD_CLIENT_SECRET : GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) return redirect(res, "/?auth=unconfigured");

  const state = crypto.randomBytes(24).toString("base64url");
  oauthStates.set(state, { provider, expiresAt: Date.now() + 10 * 60 * 1000 });
  oauthStateCookie(res, state);
  const redirectUri = oauthRedirectUri(req, provider);
  const authorizationUrl = new URL(isDiscord
    ? "https://discord.com/oauth2/authorize"
    : "https://github.com/login/oauth/authorize");
  authorizationUrl.searchParams.set("client_id", clientId);
  authorizationUrl.searchParams.set("redirect_uri", redirectUri);
  authorizationUrl.searchParams.set("response_type", "code");
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set("scope", isDiscord ? "identify email" : "read:user user:email");
  redirect(res, authorizationUrl.toString());
}

async function exchangeOAuthCode(provider, req, code) {
  const isDiscord = provider === "discord";
  const clientId = isDiscord ? DISCORD_CLIENT_ID : GITHUB_CLIENT_ID;
  const clientSecret = isDiscord ? DISCORD_CLIENT_SECRET : GITHUB_CLIENT_SECRET;
  const tokenUrl = isDiscord ? "https://discord.com/api/oauth2/token" : "https://github.com/login/oauth/access_token";
  const form = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: oauthRedirectUri(req, provider),
    grant_type: "authorization_code"
  });
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: form
  });
  const payload = await response.json();
  if (!response.ok || !payload.access_token) throw requestError(401, "O provedor recusou o login.");
  return payload.access_token;
}

async function fetchFederatedProfile(provider, accessToken) {
  const headers = { Authorization: `Bearer ${accessToken}`, Accept: "application/json" };
  if (provider === "discord") {
    const response = await fetch("https://discord.com/api/users/@me", { headers });
    const profile = await response.json();
    if (!response.ok || !profile.id) throw requestError(401, "Não foi possível ler o perfil do Discord.");
    return {
      subject: String(profile.id),
      email: profile.verified ? profile.email : null,
      displayName: profile.global_name || profile.username
    };
  }

  const profileResponse = await fetch("https://api.github.com/user", { headers: { ...headers, "X-GitHub-Api-Version": "2022-11-28" } });
  const profile = await profileResponse.json();
  if (!profileResponse.ok || !profile.id) throw requestError(401, "Não foi possível ler o perfil do GitHub.");
  let email = null;
  const emailResponse = await fetch("https://api.github.com/user/emails", { headers: { ...headers, "X-GitHub-Api-Version": "2022-11-28" } });
  if (emailResponse.ok) {
    const emails = await emailResponse.json();
    const preferred = emails.find((item) => item.primary && item.verified) || emails.find((item) => item.verified);
    if (preferred) email = preferred.email;
  }
  return { subject: String(profile.id), email, displayName: profile.login || profile.name || "player" };
}

async function handleOAuthCallback(req, res, url, provider) {
  const state = url.searchParams.get("state");
  const cookieState = parseCookies(req).modcommons_oauth_state;
  const savedState = state ? oauthStates.get(state) : null;
  clearOAuthStateCookie(res);
  if (!state || state !== cookieState || !savedState || savedState.provider !== provider || savedState.expiresAt <= Date.now()) {
    oauthStates.delete(state);
    return redirect(res, "/?auth=failed");
  }
  oauthStates.delete(state);
  const code = url.searchParams.get("code");
  if (!code) return redirect(res, "/?auth=failed");
  try {
    const accessToken = await exchangeOAuthCode(provider, req, code);
    const profile = await fetchFederatedProfile(provider, accessToken);
    const account = await createFederatedAccount(provider, profile.subject, profile.email, profile.displayName);
    establishSession(res, account);
    redirect(res, "/?auth=connected");
  } catch (error) {
    console.error(`${provider} OAuth failed:`, error.message);
    redirect(res, "/?auth=failed");
  }
}

async function handleUpload(req, res) {
  const account = requireAccount(req, res);
  if (!account) { req.resume(); return; }
  let metadata;
  try { metadata = metadataFromHeader(req.headers["x-upload-metadata"]); }
  catch (error) { req.resume(); throw error; }

  const title = String(metadata.title || "").trim();
  const kind = String(metadata.kind || "");
  const category = String(metadata.category || "").trim().slice(0, 48);
  const version = String(metadata.version || "").trim().slice(0, 24);
  const gameTitle = String(metadata.gameTitle || "").trim().slice(0, 80);
  const gameVersion = String(metadata.gameVersion || "").trim().slice(0, 32);
  const description = String(metadata.description || "").trim().slice(0, 800);
  const fileName = safeFileName(metadata.fileName);
  const extension = path.extname(fileName).toLowerCase();
  if (title.length < 3 || title.length > 80) throw requestError(400, "O título precisa ter entre 3 e 80 caracteres.");
  if (kind !== "mod" && kind !== "game") throw requestError(400, "Escolha se o arquivo é um mod ou um jogo.");
  if (!category || !version || !description) throw requestError(400, "Preencha categoria, versão e descrição.");
  if (!ALLOWED_EXTENSIONS.has(extension)) throw requestError(400, "Esse formato de arquivo ainda não é aceito.");
  if (metadata.rightsConfirmed !== true) throw requestError(400, "Confirme que você pode compartilhar esse arquivo.");

  const id = crypto.randomBytes(16).toString("hex");
  const temporaryPath = path.join(FILES_DIR, `.${id}.upload`);
  const filePath = path.join(FILES_DIR, `${id}${extension}`);
  let saved;
  try {
    saved = await writeRequestBody(req, temporaryPath);
    if (saved.tooLarge) {
      await fsp.rm(temporaryPath, { force: true });
      return json(res, 413, { error: "O arquivo passou do limite de 150 MB." });
    }
    if (saved.size === 0) {
      await fsp.rm(temporaryPath, { force: true });
      throw requestError(400, "Escolha um arquivo antes de enviar.");
    }
    await fsp.rename(temporaryPath, filePath);
    const record = {
      id,
      title,
      kind,
      category,
      version,
      gameTitle,
      gameVersion,
      description,
      fileName,
      fileSize: saved.size,
      extension,
      uploader: account.username,
      createdAt: new Date().toISOString(),
      downloads: 0
    };
    await fsp.writeFile(path.join(RECORDS_DIR, `${id}.json`), JSON.stringify(record, null, 2), { flag: "wx", mode: 0o600 });
    return json(res, 201, { upload: safeRecord(record) });
  } catch (error) {
    await fsp.rm(temporaryPath, { force: true }).catch(() => {});
    if (saved && !saved.tooLarge) await fsp.rm(filePath, { force: true }).catch(() => {});
    throw error;
  }
}

async function incrementDownloads(record) {
  const recordPath = path.join(RECORDS_DIR, `${record.id}.json`);
  const updated = { ...record, downloads: (record.downloads || 0) + 1 };
  try { await atomicWrite(recordPath, JSON.stringify(updated, null, 2)); } catch { /* A download must not fail because its counter could not be saved. */ }
}

async function serveDownload(res, id) {
  if (!/^[a-f0-9]{32}$/.test(id)) return text(res, 404, "Arquivo não encontrado.");
  let record;
  try { record = JSON.parse(await fsp.readFile(path.join(RECORDS_DIR, `${id}.json`), "utf8")); }
  catch { return text(res, 404, "Arquivo não encontrado."); }
  const filePath = path.join(FILES_DIR, `${id}${record.extension}`);
  let stat;
  try { stat = await fsp.stat(filePath); } catch { return text(res, 404, "Arquivo não encontrado."); }
  const encodedName = encodeURIComponent(record.fileName).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  res.writeHead(200, {
    "Content-Type": "application/octet-stream",
    "Content-Length": stat.size,
    "Content-Disposition": `attachment; filename*=UTF-8''${encodedName}`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store"
  });
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) text(res, 404, "Arquivo não encontrado.");
    else res.destroy();
  });
  stream.pipe(res);
  incrementDownloads(record);
}

function staticFile(res, relativePath) {
  const files = {
    "/": ["index.html", "text/html; charset=utf-8"],
    "/styles.css": ["styles.css", "text/css; charset=utf-8"],
    "/app.js": ["app.js", "text/javascript; charset=utf-8"]
  };
  const file = files[relativePath];
  if (!file) return text(res, 404, "Página não encontrada.");
  const stream = fs.createReadStream(path.join(PUBLIC_DIR, file[0]));
  res.writeHead(200, { "Content-Type": file[1], "X-Content-Type-Options": "nosniff" });
  stream.on("error", () => { if (!res.headersSent) text(res, 404, "Página não encontrada."); else res.destroy(); });
  stream.pipe(res);
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && ["/", "/styles.css", "/app.js"].includes(url.pathname)) return staticFile(res, url.pathname);

  if (req.method === "GET" && url.pathname === "/api/config") {
    return json(res, 200, {
      googleClientId: GOOGLE_CLIENT_ID,
      discordEnabled: Boolean(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET),
      githubEnabled: Boolean(GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET),
      maxUploadBytes: MAX_UPLOAD_BYTES
    });
  }

  if (req.method === "GET" && url.pathname === "/api/me") {
    return json(res, 200, { account: currentAccount(req) });
  }

  if (req.method === "GET" && url.pathname === "/api/catalog") {
    const catalog = await readCatalog();
    return json(res, 200, { uploads: catalog.map(safeRecord) });
  }

  if (req.method === "POST" && url.pathname === "/api/register") {
    const body = await readJsonBody(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw requestError(400, "Confira os dados enviados.");
    const email = normalizeEmail(body.email);
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw requestError(400, "Digite um e-mail válido.");
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) throw requestError(400, "O nome de usuário deve ter de 3 a 20 letras, números ou _.");
    if (password.length < 10 || password.length > 128) throw requestError(400, "A senha precisa ter de 10 a 128 caracteres.");
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = (await scrypt(password, salt, 64)).toString("hex");
    const account = await mutateAccounts((accounts) => {
      if (accounts.some((item) => normalizeEmail(item.email) === email)) throw requestError(409, "Esse e-mail já tem uma conta.");
      if (accounts.some((item) => item.username.toLowerCase() === username.toLowerCase())) throw requestError(409, "Esse nome de usuário já está em uso.");
      const item = {
        id: crypto.randomBytes(16).toString("hex"),
        username,
        email,
        passwordSalt: salt,
        passwordHash,
        providers: {},
        createdAt: new Date().toISOString()
      };
      accounts.push(item);
      return item;
    });
    establishSession(res, account);
    return json(res, 201, { account: publicAccount(account) });
  }

  if (req.method === "POST" && url.pathname === "/api/login") {
    const body = await readJsonBody(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw requestError(400, "Confira os dados enviados.");
    const email = normalizeEmail(body.email);
    const password = String(body.password || "");
    const accounts = await readAccounts();
    const account = accounts.find((item) => item.email && normalizeEmail(item.email) === email && item.passwordSalt && item.passwordHash);
    let valid = false;
    if (account && password.length <= 128) {
      const candidate = await scrypt(password, account.passwordSalt, 64);
      const expected = Buffer.from(account.passwordHash, "hex");
      valid = candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
    }
    if (!valid) throw requestError(401, "E-mail ou senha incorretos.");
    establishSession(res, account);
    return json(res, 200, { account: publicAccount(account) });
  }

  if (req.method === "POST" && url.pathname === "/api/logout") {
    const token = parseCookies(req).modcommons_session;
    if (token) sessions.delete(token);
    res.setHeader("Set-Cookie", `modcommons_session=; ${cookieFlags()}; Max-Age=0`);
    return json(res, 200, { ok: true });
  }

  if (req.method === "POST" && url.pathname === "/api/auth/google") {
    if (!GOOGLE_CLIENT_ID) throw requestError(503, "O login do Google ainda não está configurado.");
    const body = await readJsonBody(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw requestError(400, "Confira os dados enviados.");
    if (typeof body.credential !== "string" || body.credential.length > 10_000) throw requestError(400, "Credencial do Google inválida.");
    const cookieCsrfToken = parseCookies(req).g_csrf_token || "";
    const bodyCsrfToken = String(body.csrfToken || "");
    const cookieBytes = Buffer.from(cookieCsrfToken);
    const bodyBytes = Buffer.from(bodyCsrfToken);
    if (!cookieCsrfToken || cookieBytes.length !== bodyBytes.length || !crypto.timingSafeEqual(cookieBytes, bodyBytes)) {
      throw requestError(403, "A validação do login do Google falhou. Tente novamente.");
    }
    const ticket = await googleClient.verifyIdToken({ idToken: body.credential, audience: GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) throw requestError(401, "A conta Google precisa ter um e-mail verificado.");
    const account = await createFederatedAccount("google", payload.sub, payload.email, payload.name || payload.email.split("@")[0]);
    establishSession(res, account);
    return json(res, 200, { account });
  }

  if (req.method === "POST" && url.pathname === "/api/uploads") return handleUpload(req, res);

  const oauthStart = url.pathname.match(/^\/auth\/(discord|github)$/);
  if (req.method === "GET" && oauthStart) return startOAuth(req, res, oauthStart[1]);
  const oauthCallback = url.pathname.match(/^\/auth\/(discord|github)\/callback$/);
  if (req.method === "GET" && oauthCallback) return handleOAuthCallback(req, res, url, oauthCallback[1]);

  const download = url.pathname.match(/^\/api\/download\/([a-f0-9]{32})$/);
  if (req.method === "GET" && download) return serveDownload(res, download[1]);

  return text(res, 404, "Página não encontrada.");
}

async function main() {
  await Promise.all([
    fsp.mkdir(FILES_DIR, { recursive: true }),
    fsp.mkdir(RECORDS_DIR, { recursive: true })
  ]);
  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (error.status) return json(res, error.status, { error: error.message });
      console.error(error);
      if (!res.headersSent) json(res, 500, { error: "Algo deu errado no servidor." });
      else res.destroy();
    });
  });
  server.listen(PORT, process.env.HOST || "0.0.0.0", () => {
    console.log(`Mod Commons disponível em http://localhost:${PORT}`);
  });
}

for (const [state, value] of oauthStates) if (value.expiresAt <= Date.now()) oauthStates.delete(state);
setInterval(() => {
  const now = Date.now();
  for (const [token, value] of sessions) if (value.expiresAt <= now) sessions.delete(token);
  for (const [state, value] of oauthStates) if (value.expiresAt <= now) oauthStates.delete(state);
}, 10 * 60 * 1000).unref();

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

