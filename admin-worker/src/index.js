const GITHUB_API_VERSION = "2022-11-28";
let installationTokenCache = null;

class HttpError extends Error {
  constructor(status, message, code = "request_failed") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function jsonResponse(data, status, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
  });
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function pemToBytes(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(body);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function textToBase64(value) {
  return base64Url(new TextEncoder().encode(value));
}

function base64ToText(value) {
  return new TextDecoder().decode(Uint8Array.from(atob(value), character => character.charCodeAt(0)));
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = (env.SITE_ORIGINS || env.SITE_ORIGIN || "").split(",").map(value => value.trim()).filter(Boolean);
  const headers = {
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600"
  };
  if (origin && allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function validateConfig(env) {
  const required = ["GITHUB_APP_ID", "GITHUB_INSTALLATION_ID", "GITHUB_APP_PRIVATE_KEY", "CF_ACCESS_TEAM_DOMAIN", "CF_ACCESS_AUDIENCE"];
  if (required.some(key => !env[key])) throw new HttpError(503, "سرویس مدیریت پیکربندی نشده است.", "service_not_configured");
  if (!env.SITE_ORIGIN && !env.SITE_ORIGINS) throw new HttpError(503, "منبع سایت پیکربندی نشده است.", "service_not_configured");
}

async function verifyAccess(request, env, fetcher) {
  const assertion = request.headers.get("CF-Access-Jwt-Assertion");
  if (!assertion) throw new HttpError(401, "احراز هویت مدیر الزامی است.", "unauthorized");
  const parts = assertion.split(".");
  if (parts.length !== 3) throw new HttpError(401, "نشست مدیر نامعتبر است.", "unauthorized");
  let header;
  let payload;
  try {
    header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
  } catch {
    throw new HttpError(401, "نشست مدیر نامعتبر است.", "unauthorized");
  }
  if (!header.kid) throw new HttpError(401, "نشست مدیر نامعتبر است.", "unauthorized");
  if (!Number.isFinite(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, "نشست مدیر منقضی شده است.", "unauthorized");
  }
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(env.CF_ACCESS_AUDIENCE)) throw new HttpError(403, "دسترسی مدیر مجاز نیست.", "forbidden");

  const domain = env.CF_ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const certResponse = await fetcher(`https://${domain}/cdn-cgi/access/certs`, { headers: { Accept: "application/json" } });
  if (!certResponse.ok) throw new HttpError(502, "اعتبارسنجی نشست مدیر ناموفق بود.", "access_verification_failed");
  const certs = await certResponse.json();
  const publicKey = certs.keys?.find(key => key.kid === header.kid);
  if (!publicKey) throw new HttpError(401, "کلید نشست مدیر شناخته نیست.", "unauthorized");
  const key = await crypto.subtle.importKey("jwk", publicKey, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) throw new HttpError(401, "امضای نشست مدیر نامعتبر است.", "unauthorized");
  if (!payload.email) throw new HttpError(403, "شناسهٔ مدیر در نشست پیدا نشد.", "forbidden");
  return payload;
}

async function githubAppJwt(env) {
  const now = Math.floor(Date.now() / 1000);
  const header = textToBase64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = textToBase64(JSON.stringify({ iat: now - 30, exp: now + 540, iss: env.GITHUB_APP_ID }));
  const key = await crypto.subtle.importKey("pkcs8", pemToBytes(env.GITHUB_APP_PRIVATE_KEY), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${base64Url(new Uint8Array(signature))}`;
}

async function installationToken(env, fetcher) {
  if (installationTokenCache && installationTokenCache.expiresAt > Date.now() + 60_000) return installationTokenCache.value;
  const jwt = await githubAppJwt(env);
  const response = await fetcher(`https://api.github.com/app/installations/${encodeURIComponent(env.GITHUB_INSTALLATION_ID)}/access_tokens`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": GITHUB_API_VERSION }
  });
  if (!response.ok) throw new HttpError(502, "گرفتن مجوز GitHub ناموفق بود.", "github_auth_failed");
  const data = await response.json();
  installationTokenCache = { value: data.token, expiresAt: Date.parse(data.expires_at) };
  return data.token;
}

function questionsUrl(env) {
  return `https://api.github.com/repos/${encodeURIComponent(env.GITHUB_OWNER)}/${encodeURIComponent(env.GITHUB_REPO)}/contents/${env.QUESTIONS_FILE || "data/questions.json"}?ref=${encodeURIComponent(env.GITHUB_BRANCH || "main")}`;
}

async function readQuestions(env, fetcher) {
  const token = await installationToken(env, fetcher);
  const response = await fetcher(questionsUrl(env), {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": GITHUB_API_VERSION }
  });
  if (!response.ok) throw new HttpError(502, "خواندن بانک سؤال ناموفق بود.", "github_read_failed");
  const file = await response.json();
  const data = JSON.parse(base64ToText(file.content));
  if (!Array.isArray(data.questions)) throw new HttpError(502, "ساختار بانک سؤال معتبر نیست.", "invalid_questions_file");
  return { questions: data.questions, sha: file.sha, token };
}

function validateQuestions(value) {
  if (!Array.isArray(value) || value.length > 10_000) throw new HttpError(400, "بانک سؤال نامعتبر است.", "invalid_questions");
  const ids = new Set();
  for (const question of value) {
    if (!question || typeof question.id !== "string" || !/^Q[0-9A-Za-z]+$/.test(question.id) ||
      typeof question.lesson !== "string" || !question.lesson.trim() ||
      !Number.isInteger(question.chapter) || question.chapter < 1 ||
      typeof question.question !== "string" || !question.question.trim() ||
      !Array.isArray(question.options) || question.options.length < 2 || question.options.length > 4 ||
      question.options.some(option => typeof option !== "string" || !option.trim()) ||
      !Number.isInteger(question.answer) || question.answer < 0 || question.answer >= question.options.length ||
      typeof question.explanation !== "string") {
      throw new HttpError(400, "یکی از سؤال‌ها ساختار معتبر ندارد.", "invalid_question");
    }
    if (ids.has(question.id)) throw new HttpError(400, "شناسهٔ سؤال تکراری است.", "duplicate_question_id");
    ids.add(question.id);
  }
  return value;
}

async function writeQuestions(env, fetcher, token, sha, questions) {
  const content = JSON.stringify({ questions }, null, 2);
  const body = {
    message: "Update question bank through admin API",
    content: btoa(unescape(encodeURIComponent(content))),
    branch: env.GITHUB_BRANCH || "main",
    sha
  };
  const response = await fetcher(questionsUrl(env).split("?")[0], {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json", "X-GitHub-Api-Version": GITHUB_API_VERSION },
    body: JSON.stringify(body)
  });
  if (response.status === 409 || response.status === 422) return false;
  if (!response.ok) throw new HttpError(502, "ثبت بانک سؤال ناموفق بود.", "github_write_failed");
  return true;
}

async function handle(request, env) {
  validateConfig(env);
  const fetcher = env.FETCH || fetch;
  const cors = corsHeaders(request, env);
  const origin = request.headers.get("Origin");
  const allowed = (env.SITE_ORIGINS || env.SITE_ORIGIN || "").split(",").map(value => value.trim()).filter(Boolean);
  if (origin && !allowed.includes(origin)) throw new HttpError(403, "منبع درخواست مجاز نیست.", "origin_not_allowed");
  await verifyAccess(request, env, fetcher);
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (request.method === "GET" && path === "/api/admin/session") return jsonResponse({ ok: true, role: "Admin" }, 200, cors);
  if (request.method === "GET" && path === "/api/admin/questions") {
    const snapshot = await readQuestions(env, fetcher);
    return jsonResponse({ questions: snapshot.questions }, 200, cors);
  }
  if (request.method === "PUT" && path === "/api/admin/questions") {
    const body = await request.json();
    const questions = validateQuestions(body.questions);
    for (let attempt = 0; attempt < 5; attempt++) {
      const snapshot = await readQuestions(env, fetcher);
      if (await writeQuestions(env, fetcher, snapshot.token, snapshot.sha, questions)) {
        return jsonResponse({ ok: true, count: questions.length }, 200, cors);
      }
    }
    throw new HttpError(409, "تعارض هم‌زمان حل نشد؛ دوباره تلاش کنید.", "write_conflict");
  }
  throw new HttpError(404, "مسیر پیدا نشد.", "not_found");
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Headers": "Content-Type, CF-Access-Jwt-Assertion" } });
    }
    try {
      return await handle(request, env);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const code = error instanceof HttpError ? error.code : "internal_error";
      return jsonResponse({ error: code, message: error instanceof HttpError ? error.message : "خطای داخلی سرویس." }, status, cors);
    }
  }
};

export const __test = { validateQuestions };
