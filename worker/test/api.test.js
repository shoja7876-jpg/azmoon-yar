import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker, { __test } from "../src/index.js";

const encoder = new TextEncoder();
const password = "test-passphrase-not-a-real-account-47";

function base64(bytes) {
  return Buffer.from(bytes).toString("base64");
}

function pem(bytes) {
  const content = base64(bytes).match(/.{1,64}/g).join("\n");
  return `-----BEGIN PRIVATE KEY-----\n${content}\n-----END PRIVATE KEY-----`;
}

function rateLimiter() {
  return { limit: async () => ({ success: true }) };
}

async function setup() {
  const keyPair = await webcrypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const privateKey = await webcrypto.subtle.exportKey("pkcs8", keyPair.privateKey);
  const github = { sha: 1, writes: 0, users: [{ schemaVersion: 1, users: [] }], conflictNextWrite: false };
  const fakeFetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname === "/app/installations/99/access_tokens") {
      return Response.json({ token: "ephemeral-installation-token", expires_at: new Date(Date.now() + 60 * 60_000).toISOString() });
    }
    if (url.pathname === "/repos/shoja7876-jpg/azmoon-yar/contents/data/users.json") {
      if (options.method === "PUT") {
        github.writes++;
        const body = JSON.parse(options.body);
        if (github.conflictNextWrite) {
          github.conflictNextWrite = false;
          github.users[0].users.push({ id: "external-preserved", username: "external", role: "Student", results: [], history: [], settings: {} });
          github.sha++;
          return Response.json({ message: "sha conflict" }, { status: 409 });
        }
        if (body.sha !== String(github.sha)) return Response.json({ message: "sha conflict" }, { status: 409 });
        github.users = [JSON.parse(Buffer.from(body.content, "base64").toString("utf8"))];
        github.sha++;
        return Response.json({ content: { sha: String(github.sha) } });
      }
      return Response.json({
        sha: String(github.sha),
        content: Buffer.from(JSON.stringify(github.users[0]), "utf8").toString("base64")
      });
    }
    throw new Error(`Unexpected mocked GitHub request: ${options.method || "GET"} ${url}`);
  };
  const env = {
    GITHUB_APP_ID: "123",
    GITHUB_INSTALLATION_ID: "99",
    GITHUB_APP_PRIVATE_KEY: pem(privateKey),
    GITHUB_OWNER: "shoja7876-jpg",
    GITHUB_REPO: "azmoon-yar",
    GITHUB_BRANCH: "main",
    USERS_FILE: "data/users.json",
    PASSWORD_PEPPER: "test-pepper-value-that-is-not-a-production-secret",
    PASSWORD_PEPPER_VERSION: "v1",
    SESSION_SECRET: "test-session-signing-value-that-is-not-a-production-secret",
    SESSION_TTL_SECONDS: "1800",
    SITE_ORIGINS: "https://shoja7876-jpg.github.io,http://localhost:8080",
    ADMIN_BOOTSTRAP_TOKEN: "test-admin-bootstrap-token",
    LOGIN_IP_LIMITER: rateLimiter(),
    LOGIN_USER_LIMITER: rateLimiter(),
    FETCH: fakeFetch
  };
  return { env, github };
}

async function request(env, path, { method = "GET", body, token, headers = {}, origin = "https://shoja7876-jpg.github.io" } = {}) {
  const requestHeaders = new Headers({ Origin: origin, "CF-Connecting-IP": "198.51.100.10", ...headers });
  if (token) requestHeaders.set("Authorization", `Bearer ${token}`);
  if (body !== undefined) requestHeaders.set("Content-Type", "application/json");
  return worker.fetch(new Request(`https://api.test${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body)
  }), env);
}

async function body(response) {
  return response.json();
}

test("register hashes passwords server-side and authenticates a shared account", async () => {
  const { env, github } = await setup();
  const registered = await request(env, "/api/auth/register", {
    method: "POST",
    body: { username: "student-one", fullName: "آزمون دانش‌آموز", password }
  });
  assert.equal(registered.status, 201);
  const auth = await body(registered);
  assert.equal(auth.user.role, "Student");
  assert.equal("passwordHash" in auth.user, false);
  assert.equal("salt" in auth.user, false);

  const stored = github.users[0].users[0];
  assert.notEqual(stored.passwordHash, password);
  assert.notEqual(stored.salt, "");
  assert.equal(stored.passwordIterations, 600_000);
  assert.equal(stored.pepperVersion, "v1");
  assert.equal(stored.username, "student-one");

  const loggedIn = await request(env, "/api/auth/login", {
    method: "POST",
    body: { username: "student-one", password }
  });
  assert.equal(loggedIn.status, 200);
  const login = await body(loggedIn);
  assert.equal(login.user.id, auth.user.id);
  assert.ok(github.users[0].users[0].lastLoginAt);
});

test("rejects duplicate usernames, weak passwords, and unauthorized origins", async () => {
  const { env } = await setup();
  const first = await request(env, "/api/auth/register", {
    method: "POST", body: { username: "same-user", fullName: "One", password }
  });
  assert.equal(first.status, 201);
  const duplicate = await request(env, "/api/auth/register", {
    method: "POST", body: { username: "same-user", fullName: "Two", password }
  });
  assert.equal(duplicate.status, 409);
  const weak = await request(env, "/api/auth/register", {
    method: "POST", body: { username: "weak-user", fullName: "Three", password: "short" }
  });
  assert.equal(weak.status, 400);
  const hostile = await request(env, "/api/health", { origin: "https://evil.example" });
  assert.equal(hostile.status, 403);
});

test("does not grant admin by username and requires one-time server bootstrap", async () => {
  const { env, github } = await setup();
  const response = await request(env, "/api/auth/register", {
    method: "POST", body: { username: "shoja-m", fullName: "Admin Claim", password }
  });
  const auth = await body(response);
  assert.equal(auth.user.role, "Student");
  const promoted = await request(env, "/api/admin/bootstrap", {
    method: "POST", headers: { "X-Admin-Bootstrap-Token": env.ADMIN_BOOTSTRAP_TOKEN },
    body: { username: "shoja-m" }
  });
  assert.equal(promoted.status, 200);
  assert.equal((await body(promoted)).user.role, "Admin");
  assert.equal(github.users[0].users[0].role, "Admin");
  const secondPromotion = await request(env, "/api/admin/bootstrap", {
    method: "POST", headers: { "X-Admin-Bootstrap-Token": env.ADMIN_BOOTSTRAP_TOKEN },
    body: { username: "shoja-m" }
  });
  assert.equal(secondPromotion.status, 409);
  const missingToken = await request(env, "/api/admin/bootstrap", {
    method: "POST", body: { username: "shoja-m" }
  });
  assert.equal(missingToken.status, 403);
});

test("bootstraps a shared admin account without storing the plaintext password", async () => {
  const { env, github } = await setup();
  const promoted = await request(env, "/api/admin/bootstrap", {
    method: "POST",
    headers: { "X-Admin-Bootstrap-Token": env.ADMIN_BOOTSTRAP_TOKEN },
    body: { username: "shoja-m", fullName: "مدیر آزمون‌یار", password }
  });
  assert.equal(promoted.status, 200);
  const admin = await body(promoted);
  assert.equal(admin.user.role, "Admin");
  const stored = github.users[0].users.find(user => user.username === "shoja-m");
  assert.ok(stored);
  assert.equal(stored.role, "Admin");
  assert.notEqual(stored.passwordHash, password);
  assert.ok(stored.salt);
  const login = await request(env, "/api/auth/login", {
    method: "POST",
    body: { username: "shoja-m", password }
  });
  assert.equal(login.status, 200);
  assert.equal((await body(login)).user.role, "Admin");
});

test("uses a supported GitHub REST API version", () => {
  assert.equal(__test.GITHUB_API_VERSION, "2022-11-28");
});

test("updates profile and password while revoking older sessions", async () => {
  const { env } = await setup();
  const auth = await body(await request(env, "/api/auth/register", {
    method: "POST", body: { username: "profile-user", fullName: "نام قبلی", password }
  }));
  const profile = await request(env, "/api/profile", {
    method: "PATCH", token: auth.token, body: { fullName: "نام تازه", settings: { theme: "light" } }
  });
  assert.equal((await body(profile)).user.fullName, "نام تازه");
  const changed = await request(env, "/api/auth/password", {
    method: "POST", token: auth.token,
    body: { currentPassword: password, newPassword: "different-new-passphrase-48" }
  });
  assert.equal(changed.status, 200);
  assert.equal((await request(env, "/api/auth/me", { token: auth.token })).status, 401);
  const oldLogin = await request(env, "/api/auth/login", {
    method: "POST", body: { username: "profile-user", password }
  });
  assert.equal(oldLogin.status, 401);
  const newLogin = await request(env, "/api/auth/login", {
    method: "POST", body: { username: "profile-user", password: "different-new-passphrase-48" }
  });
  assert.equal(newLogin.status, 200);
});

test("stores results idempotently and separates account result lists", async () => {
  const { env, github } = await setup();
  const alice = await body(await request(env, "/api/auth/register", {
    method: "POST", body: { username: "alice-user", fullName: "Alice", password }
  }));
  const bob = await body(await request(env, "/api/auth/register", {
    method: "POST", body: { username: "bob-user", fullName: "Bob", password }
  }));
  const result = {
    id: "0a000000-0000-4000-8000-000000000001",
    lesson: "ریاضی", chapters: [2], date: 1700000000000, count: 1,
    correct: 1, wrong: 0, unanswered: 0, percent: 100,
    questionDetails: [{ id: "Q01", lesson: "ریاضی", chapter: 2, question: "۱+۱؟", options: ["۱", "۲"], answer: 1, explanation: "دو", selected: 1 }],
    wrongIds: []
  };
  const saved = await request(env, "/api/results", { method: "POST", token: alice.token, body: result });
  assert.equal(saved.status, 200);
  const duplicate = await request(env, "/api/results", { method: "POST", token: alice.token, body: result });
  assert.equal((await body(duplicate)).added, 0);
  assert.equal((await body(await request(env, "/api/results", { token: alice.token }))).results.length, 1);
  assert.equal((await body(await request(env, "/api/results", { token: bob.token }))).results.length, 0);
  assert.equal(github.users[0].users.find(user => user.id === alice.user.id).history.length, 1);
});

test("retries SHA conflicts without overwriting concurrent users", async () => {
  const { env, github } = await setup();
  const auth = await body(await request(env, "/api/auth/register", {
    method: "POST", body: { username: "retry-user", fullName: "Retry", password }
  }));
  github.conflictNextWrite = true;
  const result = {
    id: "0a000000-0000-4000-8000-000000000002",
    lesson: "علوم", chapters: [1], date: 1700000001000, count: 1,
    questionDetails: [{ id: "Q02", lesson: "علوم", chapter: 1, question: "آب؟", options: ["بله", "نه"], answer: 0, explanation: "هیدروژن", selected: 0 }]
  };
  const response = await request(env, "/api/results", { method: "POST", token: auth.token, body: result });
  assert.equal(response.status, 200);
  assert.ok(github.users[0].users.some(user => user.id === "external-preserved"));
  assert.ok(github.users[0].users.some(user => user.id === auth.user.id && user.results.length === 1));
});

test("logout revokes the active session", async () => {
  const { env } = await setup();
  const auth = await body(await request(env, "/api/auth/register", {
    method: "POST", body: { username: "logout-user", fullName: "Logout", password }
  }));
  const logout = await request(env, "/api/auth/logout", { method: "POST", token: auth.token, body: {} });
  assert.equal(logout.status, 200);
  const me = await request(env, "/api/auth/me", { token: auth.token });
  assert.equal(me.status, 401);
});

test("refreshes an active session and updates shared progress", async () => {
  const { env, github } = await setup();
  const auth = await body(await request(env, "/api/auth/register", {
    method: "POST", body: { username: "refresh-user", fullName: "Refresh", password }
  }));
  const refresh = await request(env, "/api/auth/refresh", {
    method: "POST", token: auth.token, body: {}
  });
  assert.equal(refresh.status, 200);
  const refreshed = await body(refresh);
  assert.ok(refreshed.token);
  assert.equal(refreshed.user.id, auth.user.id);

  const result = {
    id: "0a000000-0000-4000-8000-000000000003",
    lesson: "ریاضی", chapters: [1], date: 1700000002000, count: 2,
    questionDetails: [
      { id: "Q10", lesson: "ریاضی", chapter: 1, question: "یک؟", options: ["۱", "۲"], answer: 0, explanation: "یک", selected: 0 },
      { id: "Q11", lesson: "ریاضی", chapter: 1, question: "دو؟", options: ["۱", "۲"], answer: 1, explanation: "دو", selected: 0 }
    ]
  };
  const savedWrites = github.writes;
  const saved = await request(env, "/api/results", { method: "POST", token: refreshed.token, body: result });
  assert.equal(saved.status, 200);
  assert.equal(github.writes, savedWrites + 1);
  const duplicateWrites = github.writes;
  const duplicate = await request(env, "/api/results", { method: "POST", token: refreshed.token, body: result });
  assert.equal(duplicate.status, 200);
  assert.equal(github.writes, duplicateWrites);
  const stored = github.users[0].users.find(user => user.id === auth.user.id);
  assert.equal(stored.progress.totalExams, 1);
  assert.equal(stored.progress.totalCorrect, 1);
  assert.equal(stored.progress.totalWrong, 1);
  assert.equal(stored.progress.percent, 50);
});

test("allows independent sessions on two devices and keeps account data isolated", async () => {
  const { env } = await setup();
  const registered = await body(await request(env, "/api/auth/register", {
    method: "POST", body: { username: "device-user", fullName: "کاربر دو دستگاه", password }
  }));
  const deviceOne = await body(await request(env, "/api/auth/login", {
    method: "POST", body: { username: "device-user", password }
  }));
  const deviceTwo = await body(await request(env, "/api/auth/login", {
    method: "POST", body: { username: "device-user", password }
  }));
  assert.ok(deviceOne.token);
  assert.ok(deviceTwo.token);
  assert.notEqual(deviceOne.token, deviceTwo.token);
  assert.equal((await request(env, "/api/auth/me", { token: deviceOne.token })).status, 200);
  assert.equal((await request(env, "/api/auth/me", { token: deviceTwo.token })).status, 200);
  const logoutOne = await request(env, "/api/auth/logout", { method: "POST", token: deviceOne.token, body: {} });
  assert.equal(logoutOne.status, 200);
  assert.equal((await request(env, "/api/auth/me", { token: deviceOne.token })).status, 401);
  assert.equal((await request(env, "/api/auth/me", { token: deviceTwo.token })).status, 200);
  assert.equal(deviceOne.user.id, registered.user.id);
  assert.equal(deviceTwo.user.id, registered.user.id);
});

test("honors configured login throttling", async () => {
  const { env } = await setup();
  env.LOGIN_IP_LIMITER.limit = async () => ({ success: false });
  const response = await request(env, "/api/auth/login", {
    method: "POST", body: { username: "nobody", password }
  });
  assert.equal(response.status, 429);
});
