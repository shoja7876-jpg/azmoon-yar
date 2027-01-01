const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const MAX_FILE_BYTES = 950_000;
const MAX_RESULTS_PER_IMPORT = 100;
const PBKDF2_ITERATIONS = 600_000;
const GITHUB_API_VERSION = "2022-11-28";
const APP_JWT_TTL = 540;
let cachedInstallationToken = null;

class HttpError extends Error {
  constructor(status, message, code = "request_failed") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function jsonResponse(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...corsHeaders } });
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
  const bytes = Uint8Array.from(atob(value.replace(/\s/g, "")), character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function equalBytes(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index++) mismatch |= left[index] ^ right[index];
  return mismatch === 0;
}

function normalizeUsername(value) {
  if (typeof value !== "string") throw new HttpError(400, "نام کاربری نامعتبر است.", "invalid_username");
  const username = value.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new HttpError(400, "نام کاربری باید ۳ تا ۳۲ نویسه و شامل حروف لاتین، عدد، نقطه، خط تیره یا زیرخط باشد.", "invalid_username");
  }
  return username;
}

function validatePassword(value) {
  if (typeof value !== "string" || value.length < 12 || value.length > 128) {
    throw new HttpError(400, "رمز باید بین ۱۲ تا ۱۲۸ نویسه باشد.", "invalid_password");
  }
}

function validateBootstrapPassword(value) {
  if (typeof value !== "string" || value.length < 10 || value.length > 128) {
    throw new HttpError(400, "رمز راه‌اندازی مدیر باید بین ۱۰ تا ۱۲۸ نویسه باشد.", "invalid_password");
  }
}

function validateFullName(value) {
  if (typeof value !== "string") throw new HttpError(400, "نام و نام خانوادگی الزامی است.", "invalid_profile");
  const fullName = value.trim();
  if (!fullName || fullName.length > 100) throw new HttpError(400, "نام و نام خانوادگی باید حداکثر ۱۰۰ نویسه باشد.", "invalid_profile");
  return fullName;
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    settings: user.settings || {},
    progress: user.progress || { totalExams: 0, totalCorrect: 0, totalWrong: 0, percent: 0, updatedAt: null }
  };
}

function validateConfig(env) {
  const required = ["GITHUB_APP_ID", "GITHUB_INSTALLATION_ID", "GITHUB_APP_PRIVATE_KEY", "PASSWORD_PEPPER", "SESSION_SECRET"];
  const missing = required.filter(key => !env[key]);
  if (!env.SITE_ORIGIN && !env.SITE_ORIGINS) missing.push("SITE_ORIGINS");
  if (missing.length) throw new HttpError(503, "سرویس حساب هنوز پیکربندی نشده است.", "service_not_configured");
  if (env.PASSWORD_PEPPER.length < 32 || env.SESSION_SECRET.length < 32) {
    throw new HttpError(503, "کلیدهای امضای نشست و pepper باید حداقل ۳۲ نویسه باشند.", "weak_server_secret");
  }
}

async function jsonBody(request, maxBytes = 700_000) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) throw new HttpError(413, "درخواست بیش از حد بزرگ است.", "request_too_large");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "بدنهٔ JSON معتبر نیست.", "invalid_json");
  }
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowedOrigins = (env.SITE_ORIGINS || env.SITE_ORIGIN || "").split(",").map(value => value.trim()).filter(Boolean);
  const headers = { Vary: "Origin", "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Bootstrap-Token", "Access-Control-Max-Age": "600" };
  if (origin && allowedOrigins.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

async function githubAppJwt(env) {
  const now = Math.floor(Date.now() / 1000);
  const header = textToBase64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = textToBase64(JSON.stringify({ iat: now - 30, exp: now + APP_JWT_TTL, iss: env.GITHUB_APP_ID }));
  const signingInput = `${header}.${payload}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToBytes(env.GITHUB_APP_PRIVATE_KEY),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${base64Url(new Uint8Array(signature))}`;
}

async function installationToken(env, fetcher) {
  if (cachedInstallationToken && cachedInstallationToken.expiresAt > Date.now() + 60_000) {
    return cachedInstallationToken.value;
  }
  const jwt = await githubAppJwt(env);
  const response = await fetcher(`https://api.github.com/app/installations/${encodeURIComponent(env.GITHUB_INSTALLATION_ID)}/access_tokens`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": GITHUB_API_VERSION }
  });
  if (!response.ok) throw new HttpError(502, "گرفتن مجوز موقت GitHub ناموفق بود.", "github_auth_failed");
  const data = await response.json();
  if (!data.token || !data.expires_at) throw new HttpError(502, "پاسخ GitHub برای مجوز موقت معتبر نیست.", "github_auth_failed");
  cachedInstallationToken = { value: data.token, expiresAt: Date.parse(data.expires_at) };
  return data.token;
}

function githubFileUrl(env) {
  return `https://api.github.com/repos/${encodeURIComponent(env.GITHUB_OWNER)}/${encodeURIComponent(env.GITHUB_REPO)}/contents/${env.USERS_FILE || "data/users.json"}?ref=${encodeURIComponent(env.GITHUB_BRANCH || "main")}`;
}

async function readUsers(env, fetcher) {
  const token = await installationToken(env, fetcher);
  const response = await fetcher(githubFileUrl(env), {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": GITHUB_API_VERSION }
  });
  if (response.status === 404) return { users: [], sha: null, token };
  if (!response.ok) throw new HttpError(response.status === 403 || response.status === 429 ? 503 : 502, "خواندن فایل کاربران از GitHub ناموفق بود.", "github_read_failed");
  const file = await response.json();
  const data = JSON.parse(base64ToText(file.content || ""));
  if (data.schemaVersion !== 1 || !Array.isArray(data.users)) throw new HttpError(502, "ساختار فایل کاربران معتبر نیست.", "invalid_users_file");
  return { users: data.users, sha: file.sha, token };
}

async function writeUsers(env, fetcher, token, users, sha, message) {
  const content = JSON.stringify({ schemaVersion: 1, users }, null, 2);
  const bytes = new TextEncoder().encode(content);
  if (bytes.length > MAX_FILE_BYTES) throw new HttpError(413, "فایل کاربران به سقف امن این روش رسیده است؛ پیش از ادامه باید داده‌ها بایگانی شوند.", "users_file_too_large");
  const body = {
    message,
    content: btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join("")),
    branch: env.GITHUB_BRANCH || "main"
  };
  if (sha) body.sha = sha;
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetcher(githubFileUrl(env).split("?")[0], {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json", "X-GitHub-Api-Version": GITHUB_API_VERSION },
      body: JSON.stringify(body)
    });
    if (response.status === 409 || response.status === 422) return false;
    if (response.ok) return true;
    if ([429, 500, 502, 503, 504].includes(response.status) && attempt < 2) {
      const retryAfter = Number(response.headers.get("Retry-After")) || (attempt + 1);
      await new Promise(resolve => setTimeout(resolve, Math.min(retryAfter, 5) * 1000));
      continue;
    }
    throw new HttpError(response.status === 403 || response.status === 429 ? 503 : 502, "ثبت تغییر در GitHub ناموفق بود؛ دادهٔ محلی حفظ شده است.", "github_write_failed");
  }
  return false;
}

async function mutateUsers(env, fetcher, message, mutate) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const snapshot = await readUsers(env, fetcher);
    const outcome = await mutate(snapshot.users);
    if (outcome.noWrite) return outcome.value;
    if (await writeUsers(env, fetcher, snapshot.token, snapshot.users, snapshot.sha, message)) return outcome.value;
    await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1)));
  }
  throw new HttpError(409, "تعارض هم‌زمان نوشتن حل نشد؛ دوباره تلاش کنید.", "write_conflict");
}

async function hashPassword(password, salt, env) {
  const pepper = env.PASSWORD_PEPPER;
  if (!pepper || pepper.length < 32) throw new HttpError(503, "تنظیم pepper سمت سرور معتبر نیست.", "weak_server_secret");
  const material = new TextEncoder().encode(`${password}\u0000${pepper}`);
  const key = await crypto.subtle.importKey("raw", material, "PBKDF2", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    key,
    256
  );
  return new Uint8Array(derived);
}

async function createPasswordRecord(password, env) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashPassword(password, salt, env);
  return {
    passwordHash: base64Url(hash),
    salt: base64Url(salt),
    passwordIterations: PBKDF2_ITERATIONS,
    pepperVersion: env.PASSWORD_PEPPER_VERSION || "v1"
  };
}

async function verifyPassword(password, user, env) {
  const currentVersion = env.PASSWORD_PEPPER_VERSION || "v1";
  const pepper = user.pepperVersion === currentVersion ? env.PASSWORD_PEPPER : env[`PASSWORD_PEPPER_${String(user.pepperVersion || "").toUpperCase()}`];
  if (!pepper || pepper.length < 32 || user.passwordIterations !== PBKDF2_ITERATIONS) return false;
  let salt;
  let expected;
  try {
    salt = decodeBase64Url(user.salt);
    expected = decodeBase64Url(user.passwordHash);
  } catch {
    return false;
  }
  const material = new TextEncoder().encode(`${password}\u0000${pepper}`);
  const key = await crypto.subtle.importKey("raw", material, "PBKDF2", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS }, key, 256);
  const actual = new Uint8Array(derived);
  return equalBytes(actual, expected);
}

async function createSession(user, env) {
  const ttl = Math.max(300, Math.min(Number(env.SESSION_TTL_SECONDS) || 1800, 3600));
  const now = Math.floor(Date.now() / 1000);
  const header = textToBase64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = textToBase64(JSON.stringify({ sub: user.id, sv: user.sessionVersion || 0, iat: now, exp: now + ttl, jti: crypto.randomUUID() }));
  const input = `${header}.${payload}`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(input));
  return `${input}.${base64Url(new Uint8Array(signature))}`;
}

async function verifySession(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const parts = token.split(".");
  if (parts.length !== 3) throw new HttpError(401, "برای ادامه دوباره وارد شوید.", "unauthorized");
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, decodeBase64Url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!valid || !payload.sub || !payload.jti || !Number.isInteger(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) throw new Error("invalid session");
  } catch {
    throw new HttpError(401, "نشست نامعتبر یا منقضی شده است؛ دوباره وارد شوید.", "unauthorized");
  }
  return payload;
}

async function authenticatedUser(request, env, fetcher) {
  const session = await verifySession(request, env);
  const { users } = await readUsers(env, fetcher);
  const user = users.find(candidate => candidate.id === session.sub);
  if (!user) throw new HttpError(401, "حساب این نشست دیگر موجود نیست.", "unauthorized");
  if ((session.sv || 0) !== (user.sessionVersion || 0)) throw new HttpError(401, "نشست با تغییر اطلاعات امنیتی منقضی شده است.", "unauthorized");
  if ((user.revokedSessions || []).some(item => item.jti === session.jti)) throw new HttpError(401, "این نشست خارج شده است؛ دوباره وارد شوید.", "unauthorized");
  return user;
}

function validateResult(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpError(400, "نتیجهٔ آزمون نامعتبر است.", "invalid_result");
  if (typeof input.id !== "string" || !/^[0-9a-f-]{36}$/i.test(input.id)) throw new HttpError(400, "شناسهٔ نتیجه باید UUID باشد.", "invalid_result");
  if (typeof input.lesson !== "string" || !input.lesson.trim() || input.lesson.length > 100) throw new HttpError(400, "نام درس نامعتبر است.", "invalid_result");
  const chapters = input.chapters;
  if (!Array.isArray(chapters) || chapters.length > 30 || chapters.some(value => !Number.isInteger(value) || value < 1 || value > 100)) {
    throw new HttpError(400, "فصل‌های آزمون نامعتبرند.", "invalid_result");
  }
  if (!Array.isArray(input.questionDetails) || input.questionDetails.length < 1 || input.questionDetails.length > 100) throw new HttpError(400, "جزئیات پاسخ‌ها نامعتبر است.", "invalid_result");
  if (new TextEncoder().encode(JSON.stringify(input)).length > 500_000) throw new HttpError(413, "حجم نتیجه بیش از حد مجاز است.", "result_too_large");
  const questionDetails = input.questionDetails.map(question => {
    const selected = question?.selected ?? null;
    if (!question || typeof question !== "object" || typeof question.question !== "string" ||
        typeof question.explanation !== "string" || !Array.isArray(question.options) ||
        question.options.length < 2 || question.options.length > 4 ||
        !Number.isInteger(question.answer) || question.answer < 0 || question.answer >= question.options.length ||
        (selected !== null && (!Number.isInteger(selected) || selected < 0 || selected >= question.options.length)) ||
        question.question.length > 5000 || question.explanation.length > 10000 ||
        question.options.some(option => typeof option !== "string" || option.length > 1000)) {
      throw new HttpError(400, "یکی از سؤال‌های نتیجه نامعتبر است.", "invalid_result");
    }
    return {
      id: typeof question.id === "string" ? question.id.slice(0, 64) : "",
      lesson: typeof question.lesson === "string" ? question.lesson.slice(0, 100) : input.lesson.trim(),
      chapter: Number.isInteger(question.chapter) ? question.chapter : 0,
      question: question.question,
      options: question.options,
      answer: question.answer,
      explanation: question.explanation,
      selected
    };
  });
  if (Number.isInteger(input.count) && input.count !== questionDetails.length) throw new HttpError(400, "تعداد سؤال با جزئیات نتیجه سازگار نیست.", "invalid_result");
  const correct = questionDetails.filter(question => question.selected === question.answer).length;
  const wrong = questionDetails.filter(question => question.selected !== null && question.selected !== question.answer).length;
  const unanswered = questionDetails.length - correct - wrong;
  return {
    id: input.id,
    lesson: input.lesson.trim(),
    chapters: [...new Set(chapters)],
    date: Number.isFinite(input.date) ? input.date : Date.now(),
    count: questionDetails.length,
    correct,
    wrong,
    unanswered,
    percent: Math.round(correct / questionDetails.length * 100),
    questionDetails,
    wrongIds: questionDetails.filter(question => question.selected !== null && question.selected !== question.answer).map(question => question.id).filter(Boolean)
  };
}

async function saveResults(userId, inputs, env, fetcher) {
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > MAX_RESULTS_PER_IMPORT) {
    throw new HttpError(400, "تعداد نتایج ارسالی نامعتبر است.", "invalid_results");
  }
  const results = inputs.map(validateResult);
  return mutateUsers(env, fetcher, "Update shared student results", users => {
    const user = users.find(candidate => candidate.id === userId);
    if (!user) throw new HttpError(404, "حساب پیدا نشد.", "user_not_found");
    user.results ||= [];
    user.history ||= [];
    let added = 0;
    let changed = false;
    for (const result of results) {
      const existing = user.results.find(item => item.id === result.id);
      if (existing) {
        if (JSON.stringify(existing) !== JSON.stringify(result)) throw new HttpError(409, "شناسهٔ نتیجه از قبل با محتوای دیگری ثبت شده است.", "result_conflict");
        continue;
      }
      user.results.unshift(result);
      user.history.unshift({ id: crypto.randomUUID(), resultId: result.id, event: "exam_result", date: result.date });
      added++;
      changed = true;
    }
    if (!changed) return { value: { results: user.results, added: 0 }, noWrite: true };
    const totalExams = user.results.length;
    const totalCorrect = user.results.reduce((sum, item) => sum + (Number(item.correct) || 0), 0);
    const totalWrong = user.results.reduce((sum, item) => sum + (Number(item.wrong) || 0), 0);
    const totalQuestions = user.results.reduce((sum, item) => sum + (Number(item.count) || 0), 0);
    user.progress = {
      totalExams,
      totalCorrect,
      totalWrong,
      percent: totalQuestions ? Math.round(totalCorrect / totalQuestions * 100) : 0,
      updatedAt: new Date().toISOString()
    };
    return { value: { results: user.results, added } };
  });
}

async function rateLimit(request, username, env) {
  if (!env.LOGIN_IP_LIMITER || !env.LOGIN_USER_LIMITER ||
      typeof env.LOGIN_IP_LIMITER.limit !== "function" || typeof env.LOGIN_USER_LIMITER.limit !== "function") {
    throw new HttpError(503, "محدودکنندهٔ ورود پیکربندی نشده است.", "rate_limiter_not_configured");
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const [ipLimit, userLimit] = await Promise.all([
    env.LOGIN_IP_LIMITER.limit({ key: ip }),
    env.LOGIN_USER_LIMITER.limit({ key: username })
  ]);
  if (!ipLimit.success || !userLimit.success) throw new HttpError(429, "تلاش‌های زیاد؛ کمی بعد دوباره امتحان کنید.", "rate_limited");
}

async function handle(request, env) {
  validateConfig(env);
  const fetcher = env.FETCH || fetch;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method === "GET" && path === "/api/health") {
    return jsonResponse({ ok: true, service: "azmoon-yar-api" }, 200, corsHeaders(request, env));
  }
  if (request.method === "POST" && path === "/api/auth/register") {
    const body = await jsonBody(request, 10_000);
    const username = normalizeUsername(body.username);
    validatePassword(body.password);
    const fullName = validateFullName(body.fullName);
    await rateLimit(request, username, env);
    const passwordRecord = await createPasswordRecord(body.password, env);
    const user = {
      id: crypto.randomUUID(),
      username,
      fullName,
      ...passwordRecord,
      role: "Student",
      sessionVersion: 0,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
      results: [],
      history: [],
      settings: {}
    };
    const created = await mutateUsers(env, fetcher, "Register shared student account", users => {
      if (users.some(candidate => candidate.username === username)) throw new HttpError(409, "این نام کاربری قبلاً ثبت شده است.", "username_taken");
      users.push(user);
      return { value: user };
    });
    const token = await createSession(created, env);
    return jsonResponse({ token, user: publicUser(created), expiresIn: Math.min(Number(env.SESSION_TTL_SECONDS) || 1800, 3600) }, 201, corsHeaders(request, env));
  }
  if (request.method === "POST" && path === "/api/auth/login") {
    const body = await jsonBody(request, 10_000);
    const username = normalizeUsername(body.username);
    if (typeof body.password !== "string" || body.password.length > 128) throw new HttpError(400, "نام کاربری یا رمز عبور نامعتبر است.", "invalid_credentials");
    await rateLimit(request, username, env);
    const snapshot = await readUsers(env, fetcher);
    const user = snapshot.users.find(candidate => candidate.username === username);
    const dummyRecord = {
      salt: base64Url(new Uint8Array(16).fill(7)),
      passwordHash: base64Url(new Uint8Array(32)),
      passwordIterations: PBKDF2_ITERATIONS,
      pepperVersion: env.PASSWORD_PEPPER_VERSION || "v1"
    };
    const validPassword = await verifyPassword(body.password, user || dummyRecord, env);
    if (!user || !validPassword) {
      throw new HttpError(401, "نام کاربری یا رمز عبور اشتباه است.", "invalid_credentials");
    }
    const updated = await mutateUsers(env, fetcher, "Record account login", async users => {
      const current = users.find(candidate => candidate.id === user.id);
      if (!current) throw new HttpError(401, "حساب پیدا نشد.", "unauthorized");
      current.lastLoginAt = new Date().toISOString();
      current.revokedSessions = (current.revokedSessions || []).filter(item => item.exp > Math.floor(Date.now() / 1000));
      if (current.pepperVersion !== (env.PASSWORD_PEPPER_VERSION || "v1")) {
        Object.assign(current, await createPasswordRecord(body.password, env));
      }
      return { value: current };
    });
    const token = await createSession(updated, env);
    return jsonResponse({ token, user: publicUser(updated), expiresIn: Math.min(Number(env.SESSION_TTL_SECONDS) || 1800, 3600) }, 200, corsHeaders(request, env));
  }
  if (request.method === "POST" && path === "/api/auth/logout") {
    const session = await verifySession(request, env);
    await authenticatedUser(request, env, fetcher);
    await mutateUsers(env, fetcher, "Revoke account session", users => {
      const current = users.find(candidate => candidate.id === session.sub);
      if (!current) throw new HttpError(401, "حساب پیدا نشد.", "unauthorized");
      current.revokedSessions = (current.revokedSessions || []).filter(item => item.exp > Math.floor(Date.now() / 1000));
      if (!current.revokedSessions.some(item => item.jti === session.jti)) {
        current.revokedSessions.push({ jti: session.jti, exp: session.exp });
      }
      return { value: true };
    });
    return jsonResponse({ ok: true }, 200, corsHeaders(request, env));
  }
  if (request.method === "POST" && path === "/api/auth/refresh") {
    const session = await verifySession(request, env);
    const user = await authenticatedUser(request, env, fetcher);
    const token = await createSession(user, env);
    return jsonResponse({ token, user: publicUser(user), expiresIn: Math.min(Number(env.SESSION_TTL_SECONDS) || 1800, 3600) }, 200, corsHeaders(request, env));
  }
  if (request.method === "POST" && path === "/api/admin/bootstrap") {
    if (!env.ADMIN_BOOTSTRAP_TOKEN) throw new HttpError(404, "مسیر پیدا نشد.", "not_found");
    const supplied = request.headers.get("X-Admin-Bootstrap-Token") || "";
    if (!equalBytes(new TextEncoder().encode(supplied), new TextEncoder().encode(env.ADMIN_BOOTSTRAP_TOKEN))) {
      throw new HttpError(403, "مجوز راه‌اندازی مدیر نامعتبر است.", "forbidden");
    }
    const body = await jsonBody(request, 10_000);
    const username = normalizeUsername(body.username);
    const password = typeof body.password === "string" ? body.password : null;
    if (password) validateBootstrapPassword(password);
    const fullName = typeof body.fullName === "string" && body.fullName.trim()
      ? validateFullName(body.fullName)
      : "مدیر آزمون‌یار";
    const passwordRecord = password ? await createPasswordRecord(password, env) : null;
    const admin = await mutateUsers(env, fetcher, "Bootstrap first administrator", users => {
      if (users.some(candidate => candidate.role === "Admin")) throw new HttpError(409, "مدیر از قبل راه‌اندازی شده است.", "admin_exists");
      let target = users.find(candidate => candidate.username === username);
      if (!target) {
        if (!passwordRecord) throw new HttpError(400, "برای ساخت حساب مدیر، رمز عبور الزامی است.", "password_required");
        target = {
          id: crypto.randomUUID(),
          username,
          fullName,
          ...passwordRecord,
          role: "Admin",
          sessionVersion: 0,
          createdAt: new Date().toISOString(),
          lastLoginAt: null,
          results: [],
          history: [],
          settings: {}
        };
        users.push(target);
      } else {
        target.role = "Admin";
        target.fullName = fullName;
        if (passwordRecord) Object.assign(target, passwordRecord);
        target.sessionVersion = (target.sessionVersion || 0) + 1;
        target.revokedSessions = [];
      }
      return { value: target };
    });
    return jsonResponse({ user: publicUser(admin) }, 200, corsHeaders(request, env));
  }

  const user = await authenticatedUser(request, env, fetcher);
  if (request.method === "GET" && path === "/api/auth/me") {
    return jsonResponse({ user: publicUser(user), expiresAt: Math.floor(Date.now() / 1000) + Math.min(Number(env.SESSION_TTL_SECONDS) || 1800, 3600) }, 200, corsHeaders(request, env));
  }
  if (request.method === "POST" && path === "/api/auth/password") {
    const body = await jsonBody(request, 10_000);
    validatePassword(body.newPassword);
    if (typeof body.currentPassword !== "string" || !(await verifyPassword(body.currentPassword, user, env))) {
      throw new HttpError(401, "رمز فعلی اشتباه است.", "invalid_credentials");
    }
    const passwordRecord = await createPasswordRecord(body.newPassword, env);
    const updated = await mutateUsers(env, fetcher, "Change account password", users => {
      const current = users.find(candidate => candidate.id === user.id);
      if (!current) throw new HttpError(404, "حساب پیدا نشد.", "user_not_found");
      Object.assign(current, passwordRecord);
      current.sessionVersion = (current.sessionVersion || 0) + 1;
      current.revokedSessions = [];
      return { value: current };
    });
    const newToken = await createSession(updated, env);
    return jsonResponse({ token: newToken, user: publicUser(updated), expiresIn: Math.min(Number(env.SESSION_TTL_SECONDS) || 1800, 3600) }, 200, corsHeaders(request, env));
  }
  if (request.method === "PATCH" && path === "/api/profile") {
    const body = await jsonBody(request, 20_000);
    const fullName = validateFullName(body.fullName);
    const settings = body.settings && typeof body.settings === "object" && !Array.isArray(body.settings) ? body.settings : undefined;
    if (settings && JSON.stringify(settings).length > 5000) throw new HttpError(400, "تنظیمات بیش از حد بزرگ است.", "invalid_profile");
    const updated = await mutateUsers(env, fetcher, "Update student profile", users => {
      const current = users.find(candidate => candidate.id === user.id);
      if (!current) throw new HttpError(404, "حساب پیدا نشد.", "user_not_found");
      current.fullName = fullName;
      if (settings) current.settings = settings;
      return { value: current };
    });
    return jsonResponse({ user: publicUser(updated) }, 200, corsHeaders(request, env));
  }
  if (request.method === "GET" && path === "/api/results") {
    return jsonResponse({ results: user.results || [] }, 200, corsHeaders(request, env));
  }
  if (request.method === "POST" && (path === "/api/results" || path === "/api/results/import")) {
    const body = await jsonBody(request);
    const inputs = path.endsWith("/import") ? body.results : [body];
    const saved = await saveResults(user.id, inputs, env, fetcher);
    return jsonResponse(saved, 200, corsHeaders(request, env));
  }
  throw new HttpError(404, "مسیر پیدا نشد.", "not_found");
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    const origin = request.headers.get("Origin");
    const allowedOrigins = (env.SITE_ORIGINS || env.SITE_ORIGIN || "").split(",").map(value => value.trim()).filter(Boolean);
    if (origin && !allowedOrigins.includes(origin)) return jsonResponse({ error: "origin_not_allowed" }, 403, cors);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Bootstrap-Token" } });
    }
    try {
      return await handle(request, env);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const code = error instanceof HttpError ? error.code : "internal_error";
      if (!(error instanceof HttpError)) console.error("Azmoon Yar API operation failed", error);
      return jsonResponse({ error: code, message: error instanceof HttpError ? error.message : "خطای داخلی سرویس." }, status, cors);
    }
  }
};

export const __test = { normalizeUsername, validateResult, hashPassword, verifyPassword, PBKDF2_ITERATIONS, GITHUB_API_VERSION, readUsers, mutateUsers, publicUser };
