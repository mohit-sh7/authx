// AuthX Cloudflare Worker (D1 + KV + Web Crypto)
// Mirrors the AuthX Express 5 API on Cloudflare Workers Free Plan.

const DEFAULT_AUTH_CONFIG = {
  providers: {
    password: true,
    magicLink: true,
    passkeys: true,
    google: { enabled: false },
    github: { enabled: false },
  },
  mfa: { totp: true, emailOtp: true, required: false },
};

const DEFAULT_UI_CONFIG = {
  theme: "system",
  layout: "card",
  primaryColor: "#4f46e5",
  borderRadius: "10px",
};

const te = new TextEncoder();
const td = new TextDecoder();

function b64uEncode(bytes) {
  let bin = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64uDecode(str) {
  const pad = str.length % 4 ? "=".repeat(4 - (str.length % 4)) : "";
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomHex(bytes = 24) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(input) {
  const digest = await crypto.subtle.digest("SHA-256", te.encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    key,
    256
  );
  return `pbkdf2:100000:${b64uEncode(salt)}:${b64uEncode(bits)}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || "").split(":");
  if (parts[0] !== "pbkdf2" || parts.length !== 4) return false;
  const iterations = Number(parts[1]);
  const salt = b64uDecode(parts[2]);
  const expected = parts[3];
  const key = await crypto.subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    256
  );
  return b64uEncode(bits) === expected;
}

async function signJwt(payload, secret, ttlSeconds) {
  const header = b64uEncode(te.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const now = Math.floor(Date.now() / 1000);
  const body = b64uEncode(te.encode(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds })));
  const key = await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, te.encode(`${header}.${body}`));
  return `${header}.${body}.${b64uEncode(sig)}`;
}

async function verifyJwt(token, secret) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("INVALID_TOKEN");
  const [header, body, sig] = parts;
  const key = await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("HMAC", key, b64uDecode(sig), te.encode(`${header}.${body}`));
  if (!ok) throw new Error("INVALID_TOKEN");
  const payload = JSON.parse(td.decode(b64uDecode(body)));
  if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) throw new Error("INVALID_TOKEN");
  return payload;
}

async function verifyFirebaseIdToken(idToken, projectId) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) throw new Error("INVALID_FIREBASE_TOKEN");
  const [hB64, pB64, sB64] = parts;
  const header = JSON.parse(td.decode(b64uDecode(hB64)));
  const payload = JSON.parse(td.decode(b64uDecode(pB64)));
  const now = Math.floor(Date.now() / 1000);
  if (
    header.alg !== "RS256" ||
    !header.kid ||
    payload.aud !== projectId ||
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    !payload.sub ||
    (payload.exp && now > payload.exp)
  ) {
    throw new Error("INVALID_FIREBASE_TOKEN");
  }
  const jwksRes = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  const jwks = await jwksRes.json();
  const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("INVALID_FIREBASE_TOKEN");
  const pubKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    pubKey,
    b64uDecode(sB64),
    te.encode(`${hB64}.${pB64}`)
  );
  if (!ok) throw new Error("INVALID_FIREBASE_TOKEN");
  return payload;
}

async function getAesKey(base64Key) {
  const raw = Uint8Array.from(atob(base64Key), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encryptSecret(plaintext, base64Key) {
  const key = await getAesKey(base64Key);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, te.encode(plaintext));
  return `enc:v1:${btoa(String.fromCharCode(...iv))}.${btoa(String.fromCharCode(...new Uint8Array(ct)))}`;
}

async function decryptSecret(ciphertext, base64Key) {
  if (!ciphertext || !ciphertext.startsWith("enc:v1:")) return ciphertext;
  const [, , rest] = ciphertext.split(":");
  const [ivB64, ctB64] = rest.split(".");
  const key = await getAesKey(base64Key);
  const iv = Uint8Array.from(atob(ivB64), (c) => c.charCodeAt(0));
  const ct = Uint8Array.from(atob(ctB64), (c) => c.charCodeAt(0));
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  return td.decode(pt);
}

async function exchangeOAuthProfile(provider, code, clientId, clientSecret, redirectUri) {
  if (provider === "google") {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) throw new Error("OAUTH_EXCHANGE_FAILED");
    const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await userRes.json().catch(() => ({}));
    if (!userRes.ok || !profile.id || !profile.email) throw new Error("OAUTH_EMAIL_REQUIRED");
    return { providerUserId: String(profile.id), email: profile.email.toLowerCase(), name: profile.name || profile.email.split("@")[0] || "User" };
  }
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) throw new Error("OAUTH_EXCHANGE_FAILED");
  const headers = { Authorization: `Bearer ${tokenData.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "AuthX-Worker" };
  const userRes = await fetch("https://api.github.com/user", { headers });
  const profile = await userRes.json().catch(() => ({}));
  let email = profile.email;
  if (!email) {
    const emailsRes = await fetch("https://api.github.com/user/emails", { headers });
    if (emailsRes.ok) {
      const emails = await emailsRes.json();
      const primary = emails.find((e) => e.primary && e.verified) || emails[0];
      email = primary?.email;
    }
  }
  if (!userRes.ok || !profile.id || !email) throw new Error("OAUTH_EMAIL_REQUIRED");
  return { providerUserId: String(profile.id), email: email.toLowerCase(), name: profile.name || profile.login || "User" };
}

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function resolveAuthConfig(raw) {
  const obj = parseJsonSafe(raw, {});
  const p = obj.providers || {};
  const m = obj.mfa || {};
  return {
    providers: {
      password: typeof p.password === "boolean" ? p.password : true,
      magicLink: typeof p.magicLink === "boolean" ? p.magicLink : true,
      passkeys: typeof p.passkeys === "boolean" ? p.passkeys : true,
      google: { enabled: Boolean(p.google?.enabled), ...(p.google?.clientId ? { clientId: p.google.clientId } : {}), ...(p.google?.clientSecretEnc ? { clientSecretEnc: p.google.clientSecretEnc } : {}) },
      github: { enabled: Boolean(p.github?.enabled), ...(p.github?.clientId ? { clientId: p.github.clientId } : {}), ...(p.github?.clientSecretEnc ? { clientSecretEnc: p.github.clientSecretEnc } : {}) },
    },
    mfa: {
      totp: typeof m.totp === "boolean" ? m.totp : true,
      emailOtp: typeof m.emailOtp === "boolean" ? m.emailOtp : true,
      required: typeof m.required === "boolean" ? m.required : false,
    },
  };
}

function resolveUiConfig(raw) {
  const obj = parseJsonSafe(raw, {});
  return {
    theme: ["light", "dark", "system"].includes(obj.theme) ? obj.theme : "system",
    layout: ["card", "split", "minimal"].includes(obj.layout) ? obj.layout : "card",
    primaryColor: typeof obj.primaryColor === "string" && obj.primaryColor ? obj.primaryColor : "#4f46e5",
    borderRadius: typeof obj.borderRadius === "string" && obj.borderRadius ? obj.borderRadius : "10px",
    ...(obj.backgroundColor ? { backgroundColor: obj.backgroundColor } : {}),
    ...(obj.logoUrl !== undefined ? { logoUrl: obj.logoUrl } : {}),
    ...(obj.appName ? { appName: obj.appName } : {}),
  };
}

function toPublicProjectConfig(project) {
  const auth = resolveAuthConfig(project.authConfig);
  const ui = resolveUiConfig(project.uiConfig);
  return {
    ...(project.id ? { id: project.id } : {}),
    name: project.name,
    allowedOrigins: parseJsonSafe(project.allowedOrigins, []),
    providers: {
      password: auth.providers.password,
      magicLink: auth.providers.magicLink,
      passkeys: auth.providers.passkeys,
      google: { enabled: auth.providers.google.enabled, ...(auth.providers.google.clientId ? { clientId: auth.providers.google.clientId } : {}) },
      github: { enabled: auth.providers.github.enabled, ...(auth.providers.github.clientId ? { clientId: auth.providers.github.clientId } : {}) },
    },
    mfa: auth.mfa,
    ui,
  };
}

function getCookies(req) {
  const raw = req.headers.get("cookie") || "";
  const out = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      ...extraHeaders,
    },
  });
}

function applyCors(res, req, env, projectOrigins = null) {
  const origin = req.headers.get("origin");
  const allowed = [env.CORS_ORIGIN, "http://localhost:5173", ...(projectOrigins || [])].filter(Boolean);
  if (origin && allowed.includes(origin)) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Access-Control-Allow-Credentials", "true");
    res.headers.set("Vary", "Origin");
  }
  res.headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type,Authorization,x-project-key,x-org-id,x-org-key");
  return res;
}

async function authenticatePlatform(req, env) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  try {
    const payload = await verifyJwt(auth.slice(7).trim(), env.JWT_ACCESS_SECRET);
    if (payload.type !== "platform") return null;
    const user = await env.DB.prepare("SELECT id, name, email FROM PlatformUser WHERE id = ?").bind(payload.sub).first();
    return user || null;
  } catch {
    return null;
  }
}

async function authenticateProject(req, env) {
  const rawKey = req.headers.get("x-project-key");
  if (!rawKey) return null;
  const keyHash = await sha256Hex(rawKey);
  const row = await env.DB.prepare(
    "SELECT p.* FROM ApiKey k JOIN Project p ON k.projectId = p.id WHERE k.keyHash = ? AND k.revokedAt IS NULL AND p.deletedAt IS NULL AND k.type IN ('PROJECT_PUBLIC','PROJECT_SECRET')"
  ).bind(keyHash).first();
  return row || null;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method.toUpperCase();

    if (method === "OPTIONS") {
      return applyCors(new Response(null, { status: 204 }), req, env);
    }

    const respond = (data, status = 200, headers = {}, projectOrigins = null) =>
      applyCors(json(data, status, headers), req, env, projectOrigins);

    try {
      // Health & Readiness
      if (method === "GET" && path === "/health") {
        return respond({ status: "ok" });
      }
      if (method === "GET" && path === "/ready") {
        await env.DB.prepare("SELECT 1").first();
        await env.KV.get("health:ping");
        return respond({ status: "ready", dependencies: { database: "ok", kv: "ok" } });
      }

      // ================= PLATFORM AUTH =================
      if (method === "POST" && path === "/v1/platform/auth/register") {
        const body = await req.json().catch(() => ({}));
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const name = String(body.name || "User").trim() || "User";
        if (!email || password.length < 8) return respond({ error: "VALIDATION_ERROR" }, 400);

        const existing = await env.DB.prepare("SELECT id FROM PlatformUser WHERE email = ?").bind(email).first();
        if (existing) return respond({ error: "EMAIL_ALREADY_EXISTS" }, 409);

        const id = crypto.randomUUID();
        const pwHash = await hashPassword(password);
        await env.DB.prepare("INSERT INTO PlatformUser (id, name, email, passwordHash) VALUES (?, ?, ?, ?)").bind(id, name, email, pwHash).run();

        const accessToken = await signJwt({ sub: id, type: "platform" }, env.JWT_ACCESS_SECRET, 900);
        const refreshToken = await signJwt({ sub: id, type: "platform_refresh", jti: crypto.randomUUID() }, env.JWT_REFRESH_SECRET, 30 * 86400);
        return respond(
          { status: "PLATFORM_USER_REGISTERED", user: { id, name, email }, accessToken },
          201,
          { "Set-Cookie": `platform_refresh_token=${refreshToken}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=2592000` }
        );
      }

      if (method === "POST" && path === "/v1/platform/auth/login") {
        const body = await req.json().catch(() => ({}));
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const user = await env.DB.prepare("SELECT * FROM PlatformUser WHERE email = ?").bind(email).first();
        if (!user || !(await verifyPassword(password, user.passwordHash))) {
          return respond({ error: "INVALID_CREDENTIALS" }, 401);
        }
        const accessToken = await signJwt({ sub: user.id, type: "platform" }, env.JWT_ACCESS_SECRET, 900);
        const refreshToken = await signJwt({ sub: user.id, type: "platform_refresh", jti: crypto.randomUUID() }, env.JWT_REFRESH_SECRET, 30 * 86400);
        return respond(
          { status: "PLATFORM_SESSION_ISSUED", user: { id: user.id, name: user.name, email: user.email }, accessToken },
          200,
          { "Set-Cookie": `platform_refresh_token=${refreshToken}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=2592000` }
        );
      }

      if (method === "POST" && path === "/v1/platform/auth/refresh") {
        const token = getCookies(req).platform_refresh_token;
        if (!token) return respond({ error: "INVALID_REFRESH_TOKEN" }, 401);
        const revoked = await env.KV.get(`platform:refresh:revoked:${await sha256Hex(token)}`);
        if (revoked) return respond({ error: "INVALID_REFRESH_TOKEN" }, 401);
        try {
          const payload = await verifyJwt(token, env.JWT_REFRESH_SECRET);
          if (payload.type !== "platform_refresh") throw new Error("bad");
          const accessToken = await signJwt({ sub: payload.sub, type: "platform" }, env.JWT_ACCESS_SECRET, 900);
          return respond({ accessToken });
        } catch {
          return respond({ error: "INVALID_REFRESH_TOKEN" }, 401);
        }
      }

      if (method === "POST" && path === "/v1/platform/auth/logout") {
        const token = getCookies(req).platform_refresh_token;
        if (token) await env.KV.put(`platform:refresh:revoked:${await sha256Hex(token)}`, "1", { expirationTtl: 30 * 86400 });
        return respond(
          { status: "LOGGED_OUT" },
          200,
          { "Set-Cookie": "platform_refresh_token=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0" }
        );
      }

      if (method === "GET" && path === "/v1/platform/auth/me") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHORIZED" }, 401);
        return respond(user);
      }

      if (method === "PATCH" && path === "/v1/platform/auth/me") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHORIZED" }, 401);
        const body = await req.json().catch(() => ({}));
        const name = String(body.name || "").trim();
        if (!name) return respond({ error: "VALIDATION_ERROR" }, 400);
        await env.DB.prepare("UPDATE PlatformUser SET name = ? WHERE id = ?").bind(name, user.id).run();
        return respond({ id: user.id, name, email: user.email });
      }

      if (method === "DELETE" && path === "/v1/platform/auth/me") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHORIZED" }, 401);
        await env.DB.prepare("DELETE FROM PlatformOAuthAccount WHERE platformUserId = ?").bind(user.id).run();
        await env.DB.prepare("DELETE FROM PlatformUser WHERE id = ?").bind(user.id).run();
        return respond({ status: "PROFILE_DELETED" }, 200, { "Set-Cookie": "platform_refresh_token=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0" });
      }

      // ================= DASHBOARD STATS =================
      if (method === "GET" && path === "/v1/dashboard/stats") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const projCount = await env.DB.prepare("SELECT COUNT(*) as c FROM Project WHERE ownerId = ? AND deletedAt IS NULL").bind(user.id).first();
        const userCount = await env.DB.prepare("SELECT COUNT(*) as c FROM User u JOIN Project p ON u.projectId = p.id WHERE p.ownerId = ? AND p.deletedAt IS NULL AND u.deletedAt IS NULL").bind(user.id).first();
        const sessCount = await env.DB.prepare("SELECT COUNT(*) as c FROM Session s JOIN Project p ON s.projectId = p.id WHERE p.ownerId = ? AND p.deletedAt IS NULL AND s.status = 'ACTIVE'").bind(user.id).first();
        const mfaCount = await env.DB.prepare("SELECT COUNT(DISTINCT m.userId) as c FROM MfaMethod m JOIN Project p ON m.projectId = p.id WHERE p.ownerId = ? AND p.deletedAt IS NULL AND m.deletedAt IS NULL").bind(user.id).first();
        const recent = await env.DB.prepare("SELECT a.id, a.event, a.userId, a.metadata, a.createdAt FROM AuditLog a JOIN Project p ON a.projectId = p.id WHERE p.ownerId = ? ORDER BY a.createdAt DESC LIMIT 10").bind(user.id).all();
        const activityRows = await env.DB.prepare("SELECT substr(s.createdAt, 1, 10) as date, COUNT(*) as count FROM Session s JOIN Project p ON s.projectId = p.id WHERE p.ownerId = ? AND p.deletedAt IS NULL GROUP BY substr(s.createdAt, 1, 10) ORDER BY date ASC LIMIT 14").bind(user.id).all();
        const totalUsers = Number(userCount?.c || 0);
        const mfaUsers = Number(mfaCount?.c || 0);
        return respond({
          projects: Number(projCount?.c || 0),
          users: totalUsers,
          activeSessions: Number(sessCount?.c || 0),
          mfaAdoption: totalUsers > 0 ? Math.round((mfaUsers / totalUsers) * 100) : 0,
          recentEvents: recent.results || [],
          sessionActivity: (activityRows.results || []).map((r) => ({ date: String(r.date), count: Number(r.count || 0) })),
        });
      }

      // ================= USERS (PLATFORM) =================
      if (method === "GET" && path === "/v1/users") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const projectId = url.searchParams.get("projectId");
        const rows = projectId
          ? await env.DB.prepare("SELECT u.id, u.projectId, u.createdAt, u.deletedAt, (SELECT identifier FROM AuthMethod a WHERE a.userId = u.id AND a.identifier IS NOT NULL LIMIT 1) as email FROM User u JOIN Project p ON u.projectId = p.id WHERE p.ownerId = ? AND u.projectId = ? ORDER BY u.createdAt DESC LIMIT 100").bind(user.id, projectId).all()
          : await env.DB.prepare("SELECT u.id, u.projectId, u.createdAt, u.deletedAt, (SELECT identifier FROM AuthMethod a WHERE a.userId = u.id AND a.identifier IS NOT NULL LIMIT 1) as email FROM User u JOIN Project p ON u.projectId = p.id WHERE p.ownerId = ? ORDER BY u.createdAt DESC LIMIT 100").bind(user.id).all();
        return respond({ users: rows.results || [] });
      }

      const userMatch = /^\/v1\/users\/([^/]+)$/.exec(path);
      if (userMatch && (method === "PATCH" || method === "DELETE")) {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const targetId = userMatch[1];
        const existing = await env.DB.prepare("SELECT u.id FROM User u JOIN Project p ON u.projectId = p.id WHERE u.id = ? AND p.ownerId = ?").bind(targetId, user.id).first();
        if (!existing) return respond({ error: "USER_NOT_FOUND" }, 404);
        if (method === "DELETE") {
          await env.DB.prepare("DELETE FROM Session WHERE userId = ?").bind(targetId).run();
          await env.DB.prepare("DELETE FROM AuthMethod WHERE userId = ?").bind(targetId).run();
          await env.DB.prepare("DELETE FROM User WHERE id = ?").bind(targetId).run();
          return respond({ status: "USER_DELETED" });
        }
        const body = await req.json().catch(() => ({}));
        const disabled = Boolean(body.disabled);
        await env.DB.prepare("UPDATE User SET deletedAt = ? WHERE id = ?").bind(disabled ? new Date().toISOString() : null, targetId).run();
        return respond({ status: disabled ? "USER_DISABLED" : "USER_ENABLED" });
      }

      // ================= SESSIONS (PLATFORM) =================
      if (method === "GET" && path === "/v1/sessions") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const projectId = url.searchParams.get("projectId");
        const rows = projectId
          ? await env.DB.prepare("SELECT s.* FROM Session s JOIN Project p ON s.projectId = p.id WHERE p.ownerId = ? AND s.projectId = ? ORDER BY s.createdAt DESC LIMIT 100").bind(user.id, projectId).all()
          : await env.DB.prepare("SELECT s.* FROM Session s JOIN Project p ON s.projectId = p.id WHERE p.ownerId = ? ORDER BY s.createdAt DESC LIMIT 100").bind(user.id).all();
        return respond({ data: rows.results || [] });
      }

      const sessMatch = /^\/v1\/sessions\/([^/]+)$/.exec(path);
      if (sessMatch && method === "DELETE") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const sessId = sessMatch[1];
        const existing = await env.DB.prepare("SELECT s.id FROM Session s JOIN Project p ON s.projectId = p.id WHERE s.id = ? AND p.ownerId = ?").bind(sessId, user.id).first();
        if (!existing) return respond({ error: "SESSION_NOT_FOUND" }, 404);
        await env.DB.prepare("UPDATE Session SET status = 'REVOKED' WHERE id = ?").bind(sessId).run();
        await env.KV.delete(`session:refresh:${sessId}`);
        return respond({ status: "SESSION_REVOKED" });
      }

      // ================= ORGS (PLATFORM) =================
      if (method === "GET" && path === "/v1/orgs") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const projectId = url.searchParams.get("projectId");
        const rows = projectId
          ? await env.DB.prepare("SELECT o.* FROM Organization o JOIN Project p ON o.projectId = p.id WHERE p.ownerId = ? AND o.projectId = ? AND o.deletedAt IS NULL ORDER BY o.createdAt DESC").bind(user.id, projectId).all()
          : await env.DB.prepare("SELECT o.* FROM Organization o JOIN Project p ON o.projectId = p.id WHERE p.ownerId = ? AND o.deletedAt IS NULL ORDER BY o.createdAt DESC").bind(user.id).all();
        return respond({ organizations: rows.results || [] });
      }

      if (method === "POST" && path === "/v1/orgs") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const body = await req.json().catch(() => ({}));
        const name = String(body.name || "").trim();
        if (!name) return respond({ error: "NAME_REQUIRED" }, 400);
        let projectId = String(body.projectId || "").trim();
        if (!projectId) {
          const firstProj = await env.DB.prepare("SELECT id FROM Project WHERE ownerId = ? AND deletedAt IS NULL ORDER BY createdAt DESC LIMIT 1").bind(user.id).first();
          if (!firstProj) return respond({ error: "PROJECT_REQUIRED_FOR_ORG" }, 400);
          projectId = firstProj.id;
        } else {
          const owned = await env.DB.prepare("SELECT id FROM Project WHERE id = ? AND ownerId = ? AND deletedAt IS NULL").bind(projectId, user.id).first();
          if (!owned) return respond({ error: "PROJECT_NOT_FOUND" }, 404);
        }
        const orgId = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO Organization (id, projectId, name) VALUES (?, ?, ?)").bind(orgId, projectId, name).run();
        const created = await env.DB.prepare("SELECT * FROM Organization WHERE id = ?").bind(orgId).first();
        return respond({ organization: created }, 201);
      }

      // ================= AUDIT (PLATFORM) =================
      if (method === "GET" && path === "/v1/audit") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const projectId = url.searchParams.get("projectId");
        const rows = projectId
          ? await env.DB.prepare("SELECT a.* FROM AuditLog a JOIN Project p ON a.projectId = p.id WHERE p.ownerId = ? AND a.projectId = ? ORDER BY a.createdAt DESC LIMIT 100").bind(user.id, projectId).all()
          : await env.DB.prepare("SELECT a.* FROM AuditLog a JOIN Project p ON a.projectId = p.id WHERE p.ownerId = ? ORDER BY a.createdAt DESC LIMIT 100").bind(user.id).all();
        return respond({ events: rows.results || [], total: (rows.results || []).length });
      }

      if (method === "POST" && path === "/v1/platform/auth/firebase") {
        const body = await req.json().catch(() => ({}));
        const idToken = String(body.idToken || "");
        const projectId = env.FIREBASE_PROJECT_ID || "authx-40b8d";
        let fb;
        try {
          fb = await verifyFirebaseIdToken(idToken, projectId);
        } catch {
          return respond({ error: "INVALID_FIREBASE_TOKEN" }, 401);
        }
        const email = String(fb.email || "").trim().toLowerCase();
        if (!email) return respond({ error: "OAUTH_EMAIL_REQUIRED" }, 400);
        const name = String(fb.name || email.split("@")[0] || "User");
        const provider = String(fb.firebase?.sign_in_provider || "firebase");

        let user = await env.DB.prepare("SELECT * FROM PlatformUser WHERE email = ?").bind(email).first();
        if (!user) {
          const uid = crypto.randomUUID();
          await env.DB.prepare("INSERT INTO PlatformUser (id, name, email, passwordHash) VALUES (?, ?, ?, ?)").bind(uid, name, email, await hashPassword(randomHex(32))).run();
          user = { id: uid, name, email };
        }
        const existingOAuth = await env.DB.prepare("SELECT id FROM PlatformOAuthAccount WHERE provider = ? AND providerUserId = ?").bind(provider, fb.sub).first();
        if (!existingOAuth) {
          await env.DB.prepare("INSERT INTO PlatformOAuthAccount (id, platformUserId, provider, providerUserId) VALUES (?, ?, ?, ?)").bind(crypto.randomUUID(), user.id, provider, fb.sub).run();
        }
        const accessToken = await signJwt({ sub: user.id, type: "platform" }, env.JWT_ACCESS_SECRET, 900);
        const refreshToken = await signJwt({ sub: user.id, type: "platform_refresh", jti: crypto.randomUUID() }, env.JWT_REFRESH_SECRET, 30 * 86400);
        return respond(
          { status: "PLATFORM_SESSION_ISSUED", user: { id: user.id, name: user.name, email: user.email }, accessToken },
          200,
          { "Set-Cookie": `platform_refresh_token=${refreshToken}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=2592000` }
        );
      }

      // Platform OAuth (Google & GitHub)
      const platOAuthStart = /^\/v1\/platform\/auth\/(google|github)$/.exec(path);
      if (method === "GET" && platOAuthStart) {
        const provider = platOAuthStart[1];
        const clientId = provider === "google" ? env.GOOGLE_CLIENT_ID : env.GITHUB_CLIENT_ID;
        const clientSecret = provider === "google" ? env.GOOGLE_CLIENT_SECRET : env.GITHUB_CLIENT_SECRET;
        if (!clientId || !clientSecret) {
          return Response.redirect(`${env.APP_URL}/?oauthError=OAUTH_NOT_CONFIGURED&provider=${provider}`, 302);
        }
        const state = randomHex(24);
        await env.KV.put(`platform:oauth:state:${state}`, provider, { expirationTtl: 600 });
        const callbackUrl = `${url.origin}/v1/platform/auth/${provider}/callback`;
        const authUrl = provider === "google"
          ? `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: clientId, redirect_uri: callbackUrl, response_type: "code", scope: "openid email profile", state, access_type: "offline", prompt: "consent" })}`
          : `https://github.com/login/oauth/authorize?${new URLSearchParams({ client_id: clientId, redirect_uri: callbackUrl, scope: "read:user user:email", state })}`;
        return Response.redirect(authUrl, 302);
      }

      const platOAuthCb = /^\/v1\/platform\/auth\/(google|github)\/callback$/.exec(path);
      if (method === "GET" && platOAuthCb) {
        const provider = platOAuthCb[1];
        const code = url.searchParams.get("code") || "";
        const state = url.searchParams.get("state") || "";
        const stored = state ? await env.KV.get(`platform:oauth:state:${state}`) : null;
        if (!code || !state || stored !== provider) {
          return Response.redirect(`${env.APP_URL}/?oauthError=INVALID_OAUTH_STATE&provider=${provider}`, 302);
        }
        await env.KV.delete(`platform:oauth:state:${state}`);
        const clientId = provider === "google" ? env.GOOGLE_CLIENT_ID : env.GITHUB_CLIENT_ID;
        const clientSecret = provider === "google" ? env.GOOGLE_CLIENT_SECRET : env.GITHUB_CLIENT_SECRET;
        const callbackUrl = `${url.origin}/v1/platform/auth/${provider}/callback`;
        const profile = await exchangeOAuthProfile(provider, code, clientId, clientSecret, callbackUrl);

        const existingOAuth = await env.DB.prepare(
          "SELECT u.* FROM PlatformOAuthAccount o JOIN PlatformUser u ON o.platformUserId = u.id WHERE o.provider = ? AND o.providerUserId = ?"
        ).bind(provider, profile.providerUserId).first();

        let user = existingOAuth;
        if (!user) {
          user = await env.DB.prepare("SELECT * FROM PlatformUser WHERE email = ?").bind(profile.email).first();
          if (!user) {
            const uid = crypto.randomUUID();
            await env.DB.prepare("INSERT INTO PlatformUser (id, name, email, passwordHash) VALUES (?, ?, ?, ?)").bind(uid, profile.name, profile.email, await hashPassword(randomHex(32))).run();
            user = { id: uid, name: profile.name, email: profile.email };
          }
          await env.DB.prepare("INSERT INTO PlatformOAuthAccount (id, platformUserId, provider, providerUserId) VALUES (?, ?, ?, ?)").bind(crypto.randomUUID(), user.id, provider, profile.providerUserId).run();
        }
        const accessToken = await signJwt({ sub: user.id, type: "platform" }, env.JWT_ACCESS_SECRET, 900);
        const refreshToken = await signJwt({ sub: user.id, type: "platform_refresh", jti: crypto.randomUUID() }, env.JWT_REFRESH_SECRET, 30 * 86400);
        return new Response(null, {
          status: 302,
          headers: {
            Location: `${env.APP_URL}/oauth/callback?accessToken=${encodeURIComponent(accessToken)}`,
            "Set-Cookie": `platform_refresh_token=${refreshToken}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=2592000`,
          },
        });
      }

      // ================= PROJECTS =================
      if (method === "GET" && path === "/v1/projects") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const rows = await env.DB.prepare("SELECT * FROM Project WHERE ownerId = ? AND deletedAt IS NULL ORDER BY createdAt DESC").bind(user.id).all();
        return respond({
          projects: (rows.results || []).map((p) => ({
            id: p.id,
            name: p.name,
            publicKey: "Hidden",
            allowedOrigins: parseJsonSafe(p.allowedOrigins, []),
            createdAt: p.createdAt,
            environment: "development",
            config: toPublicProjectConfig(p),
          })),
        });
      }

      if (method === "POST" && path === "/v1/projects") {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const body = await req.json().catch(() => ({}));
        const name = String(body.name || "").trim();
        if (!name) return respond({ error: "INVALID_PROJECT_NAME" }, 400);

        const id = crypto.randomUUID();
        const publicKey = `pk_live_${randomHex(24)}`;
        const secretKey = `sk_live_${randomHex(24)}`;
        const pubHash = await sha256Hex(publicKey);
        const secHash = await sha256Hex(secretKey);
        const origins = JSON.stringify(Array.isArray(body.allowedOrigins) ? body.allowedOrigins : []);

        await env.DB.prepare(
          "INSERT INTO Project (id, ownerId, name, publicKeyHash, secretKeyHash, allowedOrigins, authConfig, uiConfig) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(id, user.id, name, pubHash, secHash, origins, JSON.stringify(DEFAULT_AUTH_CONFIG), JSON.stringify(DEFAULT_UI_CONFIG)).run();

        await env.DB.prepare("INSERT INTO ApiKey (id, projectId, type, keyHash, prefix) VALUES (?, ?, 'PROJECT_PUBLIC', ?, ?)").bind(crypto.randomUUID(), id, pubHash, publicKey.slice(0, 12)).run();
        await env.DB.prepare("INSERT INTO ApiKey (id, projectId, type, keyHash, prefix) VALUES (?, ?, 'PROJECT_SECRET', ?, ?)").bind(crypto.randomUUID(), id, secHash, secretKey.slice(0, 12)).run();
        await env.DB.prepare("INSERT INTO Organization (id, projectId, name) VALUES (?, ?, ?)").bind(crypto.randomUUID(), id, `${name} Default Org`).run();

        return respond({
          message: "Project created successfully",
          data: { id, name, apiKeys: { publicKey, secretKey }, sdkConfigUrl: `/v1/projects/${id}/config` },
        }, 201);
      }

      const projCfgPublicMatch = /^\/v1\/projects\/([^/]+)\/config$/.exec(path);
      if (method === "GET" && projCfgPublicMatch) {
        const project = await authenticateProject(req, env);
        if (!project) return respond({ error: "PROJECT_KEY_REQUIRED" }, 401);
        if (project.id !== projCfgPublicMatch[1]) return respond({ error: "FORBIDDEN" }, 403);
        const origins = parseJsonSafe(project.allowedOrigins, []);
        return respond(toPublicProjectConfig(project), 200, {}, origins);
      }

      if (method === "PATCH" && projCfgPublicMatch) {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const projectId = projCfgPublicMatch[1];
        const existing = await env.DB.prepare("SELECT * FROM Project WHERE id = ? AND ownerId = ? AND deletedAt IS NULL").bind(projectId, user.id).first();
        if (!existing) return respond({ error: "PROJECT_NOT_FOUND" }, 404);

        const body = await req.json().catch(() => ({}));
        const curAuth = resolveAuthConfig(existing.authConfig);
        const curUi = resolveUiConfig(existing.uiConfig);
        const incP = body.authConfig?.providers || {};

        const mergeOAuth = async (cur, inc) => {
          if (!inc) return cur;
          const next = { enabled: inc.enabled ?? cur.enabled };
          if (inc.clientId !== undefined) next.clientId = inc.clientId;
          else if (cur.clientId) next.clientId = cur.clientId;
          if (inc.clientSecret) next.clientSecretEnc = await encryptSecret(inc.clientSecret, env.MFA_ENCRYPTION_KEY);
          else if (cur.clientSecretEnc) next.clientSecretEnc = cur.clientSecretEnc;
          return next;
        };

        const nextAuth = {
          providers: {
            password: incP.password ?? curAuth.providers.password,
            magicLink: incP.magicLink ?? curAuth.providers.magicLink,
            passkeys: incP.passkeys ?? curAuth.providers.passkeys,
            google: await mergeOAuth(curAuth.providers.google, incP.google),
            github: await mergeOAuth(curAuth.providers.github, incP.github),
          },
          mfa: {
            totp: body.authConfig?.mfa?.totp ?? curAuth.mfa.totp,
            emailOtp: body.authConfig?.mfa?.emailOtp ?? curAuth.mfa.emailOtp,
            required: body.authConfig?.mfa?.required ?? curAuth.mfa.required,
          },
        };
        const nextUi = { ...curUi, ...(body.uiConfig || {}) };

        await env.DB.prepare("UPDATE Project SET authConfig = ?, uiConfig = ? WHERE id = ?")
          .bind(JSON.stringify(nextAuth), JSON.stringify(nextUi), projectId).run();

        const updated = await env.DB.prepare("SELECT * FROM Project WHERE id = ?").bind(projectId).first();
        return respond({ status: "PROJECT_CONFIG_UPDATED", config: toPublicProjectConfig(updated) });
      }

      const projRotateMatch = /^\/v1\/projects\/([^/]+)\/rotate-secret$/.exec(path);
      if (method === "POST" && projRotateMatch) {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const projectId = projRotateMatch[1];
        const existing = await env.DB.prepare("SELECT id FROM Project WHERE id = ? AND ownerId = ? AND deletedAt IS NULL").bind(projectId, user.id).first();
        if (!existing) return respond({ error: "PROJECT_NOT_FOUND" }, 404);

        const secretKey = `sk_live_${randomHex(24)}`;
        const secHash = await sha256Hex(secretKey);
        await env.DB.prepare("UPDATE ApiKey SET revokedAt = datetime('now') WHERE projectId = ? AND type = 'PROJECT_SECRET' AND revokedAt IS NULL").bind(projectId).run();
        await env.DB.prepare("INSERT INTO ApiKey (id, projectId, type, keyHash, prefix) VALUES (?, ?, 'PROJECT_SECRET', ?, ?)").bind(crypto.randomUUID(), projectId, secHash, secretKey.slice(0, 12)).run();
        await env.DB.prepare("UPDATE Project SET secretKeyHash = ? WHERE id = ?").bind(secHash, projectId).run();
        return respond({ secret: secretKey });
      }

      const projMatch = /^\/v1\/projects\/([^/]+)$/.exec(path);
      if (projMatch && (method === "PATCH" || method === "DELETE")) {
        const user = await authenticatePlatform(req, env);
        if (!user) return respond({ error: "UNAUTHENTICATED" }, 401);
        const projectId = projMatch[1];
        const existing = await env.DB.prepare("SELECT * FROM Project WHERE id = ? AND ownerId = ? AND deletedAt IS NULL").bind(projectId, user.id).first();
        if (!existing) return respond({ error: "PROJECT_NOT_FOUND" }, 404);

        if (method === "PATCH") {
          const body = await req.json().catch(() => ({}));
          const nextName = typeof body.name === "string" && body.name.trim() ? body.name.trim() : existing.name;
          const nextOrigins = Array.isArray(body.allowedOrigins) ? JSON.stringify(body.allowedOrigins) : existing.allowedOrigins;
          await env.DB.prepare("UPDATE Project SET name = ?, allowedOrigins = ? WHERE id = ?").bind(nextName, nextOrigins, projectId).run();
          return respond({ status: "PROJECT_UPDATED" });
        } else {
          await env.DB.prepare("UPDATE ApiKey SET revokedAt = datetime('now') WHERE projectId = ? AND revokedAt IS NULL").bind(projectId).run();
          await env.DB.prepare("UPDATE Project SET deletedAt = datetime('now') WHERE id = ?").bind(projectId).run();
          return respond({ status: "PROJECT_DELETED" });
        }
      }

      // ================= TENANT OAUTH (GOOGLE & GITHUB) =================
      const tenantOAuthStart = /^\/v1\/auth\/oauth\/(google|github)$/.exec(path);
      if (method === "GET" && tenantOAuthStart) {
        const provider = tenantOAuthStart[1];
        const projectId = url.searchParams.get("projectId") || "";
        if (!projectId) return respond({ error: "PROJECT_ID_REQUIRED" }, 400);
        const project = await env.DB.prepare("SELECT * FROM Project WHERE id = ? AND deletedAt IS NULL").bind(projectId).first();
        if (!project) return respond({ error: "PROJECT_NOT_FOUND" }, 404);
        const cfg = resolveAuthConfig(project.authConfig);
        const pCfg = cfg.providers[provider];
        if (!pCfg.enabled) return respond({ error: "PROVIDER_DISABLED" }, 403);
        if (!pCfg.clientId || !pCfg.clientSecretEnc) return respond({ error: "OAUTH_NOT_CONFIGURED" }, 400);
        const redirectUri = url.searchParams.get("redirectUri") || `${env.APP_URL}/u/${projectId}/login`;
        const state = randomHex(24);
        const callbackUrl = `${url.origin}/v1/auth/oauth/${provider}/callback`;
        await env.KV.put(`tenant:oauth:state:${state}`, JSON.stringify({ projectId, provider, redirectUri, callbackUrl }), { expirationTtl: 600 });
        const authUrl = provider === "google"
          ? `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: pCfg.clientId, redirect_uri: callbackUrl, response_type: "code", scope: "openid email profile", state, access_type: "offline", prompt: "consent" })}`
          : `https://github.com/login/oauth/authorize?${new URLSearchParams({ client_id: pCfg.clientId, redirect_uri: callbackUrl, scope: "read:user user:email", state })}`;
        return Response.redirect(authUrl, 302);
      }

      const tenantOAuthCb = /^\/v1\/auth\/oauth\/(google|github)\/callback$/.exec(path);
      if (method === "GET" && tenantOAuthCb) {
        const provider = tenantOAuthCb[1];
        const code = url.searchParams.get("code") || "";
        const state = url.searchParams.get("state") || "";
        const rawState = state ? await env.KV.get(`tenant:oauth:state:${state}`) : null;
        if (!code || !state || !rawState) return respond({ error: "INVALID_OAUTH_STATE" }, 400);
        await env.KV.delete(`tenant:oauth:state:${state}`);
        const st = JSON.parse(rawState);
        if (st.provider !== provider) return respond({ error: "INVALID_OAUTH_STATE" }, 400);
        const project = await env.DB.prepare("SELECT * FROM Project WHERE id = ? AND deletedAt IS NULL").bind(st.projectId).first();
        if (!project) return respond({ error: "PROJECT_NOT_FOUND" }, 404);
        const cfg = resolveAuthConfig(project.authConfig);
        const pCfg = cfg.providers[provider];
        if (!pCfg.enabled || !pCfg.clientId || !pCfg.clientSecretEnc) return respond({ error: "PROVIDER_DISABLED" }, 403);
        const clientSecret = await decryptSecret(pCfg.clientSecretEnc, env.MFA_ENCRYPTION_KEY);
        const profile = await exchangeOAuthProfile(provider, code, pCfg.clientId, clientSecret, st.callbackUrl);

        let authMethod = await env.DB.prepare("SELECT a.*, u.deletedAt as userDeleted FROM AuthMethod a JOIN User u ON a.userId = u.id WHERE a.projectId = ? AND a.identifier = ? AND a.deletedAt IS NULL").bind(project.id, profile.email).first();
        let userId;
        if (authMethod) {
          if (authMethod.userDeleted) return respond({ error: "USER_DELETED" }, 404);
          userId = authMethod.userId;
        } else {
          userId = crypto.randomUUID();
          await env.DB.prepare("INSERT INTO User (id, projectId) VALUES (?, ?)").bind(userId, project.id).run();
          await env.DB.prepare("INSERT INTO AuthMethod (id, userId, projectId, type, identifier, secretHash) VALUES (?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), userId, project.id, `OAUTH_${provider.toUpperCase()}`, profile.email, profile.providerUserId).run();
        }
        const sessionId = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO Session (id, userId, projectId, status, ipAddress, expiresAt) VALUES (?, ?, ?, 'ACTIVE', ?, ?)").bind(sessionId, userId, project.id, req.headers.get("cf-connecting-ip") || "0.0.0.0", new Date(Date.now() + 30 * 86400 * 1000).toISOString()).run();
        const refreshToken = `${sessionId}.${randomHex(32)}`;
        await env.KV.put(`session:refresh:${sessionId}`, await sha256Hex(refreshToken), { expirationTtl: 30 * 86400 });
        const accessToken = await signJwt({ sub: userId, sessionId, projectId: project.id, mfaVerified: false }, env.JWT_ACCESS_SECRET, 900);
        const target = new URL(st.redirectUri);
        target.searchParams.set("accessToken", accessToken);
        return new Response(null, {
          status: 302,
          headers: {
            Location: target.toString(),
            "Set-Cookie": `refresh_token=${refreshToken}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=2592000`,
          },
        });
      }

      // ================= TENANT AUTH =================
      if (path.startsWith("/v1/auth/")) {
        const project = await authenticateProject(req, env);
        if (!project) return respond({ error: "PROJECT_KEY_REQUIRED" }, 401);
        const origins = parseJsonSafe(project.allowedOrigins, []);
        const cfg = resolveAuthConfig(project.authConfig);

        if (method === "POST" && path === "/v1/auth/register") {
          if (!cfg.providers.password) return respond({ error: "PROVIDER_DISABLED" }, 403, {}, origins);
          const body = await req.json().catch(() => ({}));
          const email = String(body.email || "").trim().toLowerCase();
          const password = String(body.password || "");
          if (!email || password.length < 8) return respond({ error: "VALIDATION_ERROR" }, 400, {}, origins);

          const existing = await env.DB.prepare("SELECT id FROM AuthMethod WHERE projectId = ? AND identifier = ? AND deletedAt IS NULL").bind(project.id, email).first();
          if (existing) return respond({ error: "EMAIL_ALREADY_REGISTERED" }, 409, {}, origins);

          const userId = crypto.randomUUID();
          const pwHash = await hashPassword(password);
          await env.DB.prepare("INSERT INTO User (id, projectId) VALUES (?, ?)").bind(userId, project.id).run();
          await env.DB.prepare("INSERT INTO AuthMethod (id, userId, projectId, type, identifier, secretHash) VALUES (?, ?, ?, 'PASSWORD', ?, ?)").bind(crypto.randomUUID(), userId, project.id, email, pwHash).run();
          return respond({ status: "USER_REGISTERED", userId }, 201, {}, origins);
        }

        if (method === "POST" && path === "/v1/auth/login") {
          if (!cfg.providers.password) return respond({ error: "PROVIDER_DISABLED" }, 403, {}, origins);
          const body = await req.json().catch(() => ({}));
          const identifier = String(body.identifier || "").trim().toLowerCase();
          const credential = String(body.credential || "");
          const authMethod = await env.DB.prepare(
            "SELECT a.*, u.deletedAt as userDeleted FROM AuthMethod a JOIN User u ON a.userId = u.id WHERE a.projectId = ? AND a.identifier = ? AND a.type = 'PASSWORD' AND a.deletedAt IS NULL"
          ).bind(project.id, identifier).first();

          if (!authMethod || authMethod.userDeleted || !(await verifyPassword(credential, authMethod.secretHash))) {
            return respond({ error: "INVALID_CREDENTIALS" }, 401, {}, origins);
          }

          const sessionId = crypto.randomUUID();
          const expiresAt = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
          await env.DB.prepare("INSERT INTO Session (id, userId, projectId, status, ipAddress, expiresAt) VALUES (?, ?, ?, 'ACTIVE', ?, ?)")
            .bind(sessionId, authMethod.userId, project.id, req.headers.get("cf-connecting-ip") || "0.0.0.0", expiresAt).run();

          const refreshToken = `${sessionId}.${randomHex(32)}`;
          await env.KV.put(`session:refresh:${sessionId}`, await sha256Hex(refreshToken), { expirationTtl: 30 * 86400 });
          const accessToken = await signJwt({ sub: authMethod.userId, sessionId, projectId: project.id, mfaVerified: false }, env.JWT_ACCESS_SECRET, 900);

          return respond(
            { status: "SESSION_ISSUED", accessToken, expiresIn: 900, mfaRequired: false },
            200,
            { "Set-Cookie": `refresh_token=${refreshToken}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=2592000` },
            origins
          );
        }

        if (method === "POST" && path === "/v1/auth/magic-link/request") {
          if (!cfg.providers.magicLink) return respond({ error: "PROVIDER_DISABLED" }, 403, {}, origins);
          const body = await req.json().catch(() => ({}));
          const email = String(body.email || "").trim().toLowerCase();
          if (!email) return respond({ error: "VALIDATION_ERROR" }, 400, {}, origins);
          const rawToken = randomHex(32);
          await env.KV.put(`auth:magic:${await sha256Hex(rawToken)}`, JSON.stringify({ projectId: project.id, email }), { expirationTtl: 900 });
          return respond({ status: "MAGIC_LINK_SENT" }, 200, {}, origins);
        }
      }

      return respond({ error: "NOT_FOUND" }, 404);
    } catch (err) {
      console.error(err);
      return respond({ error: "INTERNAL_SERVER_ERROR" }, 500);
    }
  },
};
