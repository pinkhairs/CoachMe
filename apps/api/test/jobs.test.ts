import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { buildApp } from "../src/app.ts";
import { openQueue, startWorker } from "../src/jobs.ts";

test("queued work survives a failed worker and is scoped to its account", async t => {
  const databaseUrl = process.env.COACH_TEST_DATABASE_URL;
  assert.ok(databaseUrl, "Set COACH_TEST_DATABASE_URL to a throwaway PostgreSQL database.");
  const app = await buildApp({ databaseUrl, allowRegistration: true, backgroundJobs: true });
  t.after(() => app.close());
  const boss = await openQueue(databaseUrl);
  t.after(() => boss.stop());
  const password = "test passphrase only";
  async function register() {
    const response = await app.inject({
      method: "POST", url: "/api/account/register",
      payload: { username: "job-" + randomUUID().slice(0, 12), password },
    });
    assert.equal(response.statusCode, 201, response.body);
    return { cookie: (response.headers["set-cookie"] as string).split(";")[0] };
  }
  const owner = await register();
  const other = await register();
  const enqueue = () => app.inject({
    method: "POST", url: "/api/coach", headers: owner,
    payload: { task: "review", context: { sourceVersion: randomSource } },
  });
  const randomSource = randomUUID();
  const responses = await Promise.all([enqueue(), enqueue()]);
  assert.equal(responses[0].statusCode, 202, responses[0].body);
  assert.equal(responses[1].statusCode, 202, responses[1].body);
  const { job } = responses[0].json();
  assert.equal(responses[1].json().job, job);
  const status = (headers = owner) => app.inject({ url: `/api/coach/jobs/${job}`, headers });
  assert.equal((await status(other)).statusCode, 404);
  assert.equal((await status()).statusCode, 202);

  let calls = 0;
  const expected = { memories: ["Prefers examples"], nextPractice: "", note: "Practice with examples" };
  const close = await startWorker(databaseUrl, async () => {
    calls++;
    if (calls === 1) throw Error("Simulated worker attempt failure");
    return expected;
  });
  t.after(close);
  let response = await status();
  for (let i = 0; i < 30 && response.statusCode === 202; i++) {
    await setTimeout(500);
    response = await status();
  }
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(calls, 2);
  assert.deepEqual(response.json(), expected);
  assert.equal((await enqueue()).json().job, job);
  assert.equal((await app.inject({ method: "DELETE", url: "/api/account", headers: owner, payload: { password } })).statusCode, 204);
  assert.equal((await status()).statusCode, 401);
  assert.equal((await status(other)).statusCode, 404);
  assert.deepEqual((await boss.getJobById("coach-work", job))?.data, { id: job });
  await app.inject({ method: "DELETE", url: "/api/account", headers: other, payload: { password } });
});
