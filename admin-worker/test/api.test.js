import test from "node:test";
import assert from "node:assert/strict";
import worker, { __test } from "../src/index.js";

test("validates question bank structure and rejects duplicate IDs", () => {
  const valid = [{
    id: "Q01",
    lesson: "ریاضی",
    chapter: 1,
    question: "۱+۱؟",
    options: ["۱", "۲"],
    answer: 1,
    explanation: "پاسخ دو است."
  }];
  assert.deepEqual(__test.validateQuestions(valid), valid);
  assert.throws(() => __test.validateQuestions([
    valid[0],
    valid[0]
  ]), /duplicate|تکرار/);
});

test("rejects malformed question records", () => {
  assert.throws(() => __test.validateQuestions([{
    id: "Q02",
    lesson: "علوم",
    chapter: 0,
    question: "",
    options: ["یک"],
    answer: 0,
    explanation: ""
  }]));
});

test("requires configuration and rejects missing access identity", async () => {
  const env = {
    GITHUB_APP_ID: "",
    GITHUB_INSTALLATION_ID: "",
    GITHUB_APP_PRIVATE_KEY: "",
    CF_ACCESS_TEAM_DOMAIN: "",
    CF_ACCESS_AUDIENCE: "",
    SITE_ORIGIN: "https://shoja7876-jpg.github.io"
  };
  const response = await worker.fetch(new Request("https://admin.test/api/admin/session"), env);
  assert.equal(response.status, 503);
});

test("rejects admin API request without Cloudflare Access assertion", async () => {
  const env = {
    GITHUB_APP_ID: "1",
    GITHUB_INSTALLATION_ID: "1",
    GITHUB_APP_PRIVATE_KEY: "configured",
    CF_ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
    CF_ACCESS_AUDIENCE: "audience",
    SITE_ORIGIN: "https://shoja7876-jpg.github.io"
  };
  const response = await worker.fetch(new Request("https://admin.test/api/admin/session", {
    headers: { Origin: "https://shoja7876-jpg.github.io" }
  }), env);
  assert.equal(response.status, 401);
});
