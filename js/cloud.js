(function () {
  const config = window.AZMOON_API_CONFIG;
  const cachePrefix = "azmoon-yar:account:";
  const tokenKey = config.sessionKey;
  const userKey = config.userKey;
  const profileQueuePrefix = "azmoon-yar:account:";

  class CloudError extends Error {
    constructor(message, status, code) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }

  function configured() {
    return Boolean(config?.baseUrl && !config.baseUrl.includes("REPLACE_WITH_"));
  }

  function token() {
    return sessionStorage.getItem(tokenKey);
  }

  function current() {
    try {
      return JSON.parse(sessionStorage.getItem(userKey) || "null");
    } catch {
      return null;
    }
  }

  function saveCurrent(user) {
    sessionStorage.setItem(userKey, JSON.stringify(user));
    window.AzmoonStorage.login(user);
    window.dispatchEvent(new CustomEvent("azmoon:session", { detail: user }));
  }

  function clearSession() {
    sessionStorage.removeItem(tokenKey);
    sessionStorage.removeItem(userKey);
    window.AzmoonStorage.logout();
    window.dispatchEvent(new CustomEvent("azmoon:session", { detail: null }));
  }

  function accountKey(user = current()) {
    if (!user?.id) throw new CloudError("برای دسترسی به اطلاعات وارد شوید.", 401, "unauthorized");
    return `${cachePrefix}${user.id}:results`;
  }

  function getCachedResults(user = current()) {
    if (!user?.id) return [];
    try {
      const value = JSON.parse(localStorage.getItem(accountKey(user)) || "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function setCachedResults(results, user = current()) {
    localStorage.setItem(accountKey(user), JSON.stringify(results));
    return results;
  }

  function profileQueueKey(user = current()) {
    if (!user?.id) throw new CloudError("برای به‌روزرسانی پروفایل وارد شوید.", 401, "unauthorized");
    return `${profileQueuePrefix}${user.id}:profile`;
  }

  async function request(path, options = {}) {
    if (!configured()) throw new CloudError("نشانی Cloudflare Worker هنوز تنظیم نشده است.", 503, "not_configured");
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    if (token() && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token()}`);
    let response;
    try {
      response = await fetch(`${config.baseUrl.replace(/\/+$/, "")}${path}`, {
        ...options,
        headers,
        cache: "no-store"
      });
    } catch (error) {
      throw new CloudError("اتصال به سرویس حساب برقرار نشد؛ اطلاعات محلی حفظ شده است.", 0, "network_error");
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw new CloudError("پاسخ سرویس حساب قابل خواندن نیست.", response.status, "invalid_response");
    }
    if (!response.ok) {
      if (response.status === 401 && path !== "/api/auth/login" && path !== "/api/auth/register") clearSession();
      throw new CloudError(data.message || "درخواست ناموفق بود.", response.status, data.error || "request_failed");
    }
    return data;
  }

  function storeAuth(data) {
    if (typeof data.token !== "string" || !data.user?.id) throw new CloudError("پاسخ ورود معتبر نیست.", 502, "invalid_auth_response");
    sessionStorage.setItem(tokenKey, data.token);
    saveCurrent(data.user);
    return data.user;
  }

  async function register({ username, fullName, password }) {
    const data = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, fullName, password })
    });
    return storeAuth(data);
  }

  async function login({ username, password }) {
    const data = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password })
    });
    return storeAuth(data);
  }

  async function logout() {
    try {
      if (token()) await request("/api/auth/logout", { method: "POST", body: "{}" });
    } finally {
      clearSession();
    }
  }

  async function me() {
    const data = await request("/api/auth/me");
    saveCurrent(data.user);
    return data.user;
  }

  async function refreshSession() {
    if (!token()) return null;
    try {
      const data = await request("/api/auth/refresh", { method: "POST", body: "{}" });
      sessionStorage.setItem(tokenKey, data.token);
      saveCurrent(data.user);
      return data.user;
    } catch (error) {
      if (error.status === 401) clearSession();
      throw error;
    }
  }

  async function updateProfile({ fullName, settings }) {
    const user = current();
    const profilePatch = { fullName, settings };
    if (!navigator.onLine) {
      localStorage.setItem(profileQueueKey(user), JSON.stringify(profilePatch));
      const updated = { ...user, fullName };
      saveCurrent(updated);
      return updated;
    }
    try {
      const data = await request("/api/profile", {
        method: "PATCH",
        body: JSON.stringify(profilePatch)
      });
      localStorage.removeItem(profileQueueKey(user));
      saveCurrent(data.user);
      return data.user;
    } catch (error) {
      if (error.status && error.status < 500 && error.status !== 429) throw error;
      localStorage.setItem(profileQueueKey(user), JSON.stringify(profilePatch));
      const updated = { ...user, fullName };
      saveCurrent(updated);
      return updated;
    }
  }

  async function updatePassword({ currentPassword, newPassword }) {
    const data = await request("/api/auth/password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword })
    });
    sessionStorage.setItem(tokenKey, data.token);
    saveCurrent(data.user);
    return data.user;
  }

  async function syncPending(user = current()) {
    if (!navigator.onLine || !token() || !user?.id) return getCachedResults(user);
    const queuedProfile = localStorage.getItem(profileQueueKey(user));
    if (queuedProfile) {
      await request("/api/profile", { method: "PATCH", body: queuedProfile });
      localStorage.removeItem(profileQueueKey(user));
    }
    const pending = getCachedResults(user).filter(result => result.syncStatus !== "synced");
    for (const result of pending) {
      const { syncStatus, ...payload } = result;
      await request("/api/results", { method: "POST", body: JSON.stringify(payload) });
      const currentResults = getCachedResults(user);
      const index = currentResults.findIndex(item => item.id === result.id);
      if (index >= 0) currentResults[index] = { ...currentResults[index], syncStatus: "synced" };
      setCachedResults(currentResults, user);
    }
    window.dispatchEvent(new CustomEvent("azmoon:sync", { detail: { userId: user.id } }));
    return getCachedResults(user);
  }

  async function results() {
    const user = current();
    if (!user) throw new CloudError("برای مشاهدهٔ نتیجه‌ها وارد شوید.", 401, "unauthorized");
    if (!navigator.onLine) return getCachedResults(user);
    const remote = await request("/api/results");
    const local = getCachedResults(user);
    const remoteIds = new Set(remote.results.map(item => item.id));
    const merged = [
      ...local.filter(item => !remoteIds.has(item.id)),
      ...remote.results.map(item => ({ ...item, syncStatus: "synced" }))
    ].sort((a, b) => Number(b.date) - Number(a.date));
    setCachedResults(merged, user);
    await syncPending(user);
    return getCachedResults(user);
  }

  function saveLocalResult(result, user = current()) {
    if (!user?.id) throw new CloudError("برای ثبت نتیجه وارد شوید.", 401, "unauthorized");
    const results = getCachedResults(user);
    const existing = results.find(item => item.id === result.id);
    const saved = { ...result, syncStatus: existing?.syncStatus || "pending" };
    if (existing) Object.assign(existing, saved);
    else results.unshift(saved);
    setCachedResults(results, user);
    return saved;
  }

  async function saveResult(result) {
    const user = current();
    const saved = saveLocalResult(result, user);
    if (!navigator.onLine) return saved;
    try {
      const { syncStatus, ...payload } = saved;
      await request("/api/results", { method: "POST", body: JSON.stringify(payload) });
      return saveLocalResult({ ...saved, syncStatus: "synced" }, user);
    } catch (error) {
      if (error.status && error.status < 500 && error.status !== 429) throw error;
      console.warn("Result sync deferred; local result retained.", error);
      return saved;
    }
  }

  function prepareLegacyResults(username) {
    const oldResults = window.AzmoonStorage.legacyResults(username);
    const prepared = oldResults.map(result => {
      const questionDetails = Array.isArray(result.questionDetails) ? result.questionDetails : Array.isArray(result.question_details) ? result.question_details : [];
      const count = Number(result.count ?? questionDetails.length);
      const correct = Number(result.correct || 0);
      const wrong = Number(result.wrong || 0);
      const unanswered = Number(result.unanswered ?? Math.max(0, count - correct - wrong));
      const chapters = Array.isArray(result.chapters) ? result.chapters : [...new Set(questionDetails.map(question => Number(question.chapter)).filter(Number.isInteger))];
      return {
        id: result.id || crypto.randomUUID(),
        lesson: String(result.lesson || "آزمون"),
        chapters,
        date: Number(result.date || result.ended || Date.now()),
        count,
        correct,
        wrong,
        unanswered,
        percent: Number(result.percent ?? (count ? Math.round(correct / count * 100) : 0)),
        questionDetails,
        wrongIds: Array.isArray(result.wrongIds) ? result.wrongIds : questionDetails.filter(question => question.selected != null && question.selected !== question.answer).map(question => question.id).filter(Boolean),
        username: result.username
      };
    });
    window.AzmoonStorage.replaceLegacyResults(username, prepared);
    return prepared;
  }

  async function importLegacyResults(resultsToImport) {
    if (!Array.isArray(resultsToImport) || !resultsToImport.length) return { added: 0 };
    const response = await request("/api/results/import", {
      method: "POST",
      body: JSON.stringify({ results: resultsToImport })
    });
    const user = current();
    const local = getCachedResults(user);
    const ids = new Set(resultsToImport.map(item => item.id));
    setCachedResults(
      [...local.filter(item => !ids.has(item.id)), ...resultsToImport.map(item => ({ ...item, syncStatus: "synced" }))],
      user
    );
    return response;
  }

  window.addEventListener("online", () => {
    if (!current()) return;
    syncPending().catch(error => console.warn("Queued changes remain local until sync succeeds.", error));
  });

  if (current() && token()) {
    const refreshTimer = window.setInterval(() => {
      refreshSession().catch(error => console.warn("Session refresh deferred.", error));
    }, 10 * 60 * 1000);
    window.addEventListener("beforeunload", () => window.clearInterval(refreshTimer));
  }

  window.AzmoonCloud = {
    configured, token, current, clearSession, request, register, login, logout, me, refreshSession, updateProfile, updatePassword,
    results, saveResult, saveLocalResult, syncPending, getCachedResults, prepareLegacyResults,
    importLegacyResults,
    error: CloudError
  };
})();
