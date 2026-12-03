import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { buildApp } from "../src/app.ts";

const password = "test passphrase only";
const databaseUrl = process.env.COACH_TEST_DATABASE_URL;

test("accounts isolate workspaces, reject stale writes, and revoke sessions", async t => {
  assert.ok(databaseUrl, "Set COACH_TEST_DATABASE_URL to a throwaway PostgreSQL database.");
  const app = await buildApp({ databaseUrl, allowRegistration: true });
  t.after(() => app.close());
  async function register() {
    const username = "t-" + randomUUID().slice(0, 12);
    const response = await app.inject({ method: "POST", url: "/api/account/register", payload: { username, password } });
    assert.equal(response.statusCode, 201, response.body);
    const header = response.headers["set-cookie"] as string;
    assert.match(header, /HttpOnly; SameSite=Strict; Secure/);
    return { cookie: header.split(";")[0], username };
  }

  assert.equal((await app.inject({ url: "/api/workspace" })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/api/coach", payload: {} })).statusCode, 401);
  const first = await register();
  const second = await register();
  const workspace = {
    version: 0, memory: ["Prefers examples"], selected: "coach-a",
    coaches: [
      { id: "coach-a", state: { goal: "Code Python", logs: [{ note: "example" }] } },
      { id: "coach-b", state: { goal: "Learn guitar" } },
    ],
  };
  const put = (version: number) => app.inject({
    method: "PUT", url: "/api/workspace", headers: first, payload: { ...workspace, version },
  });
  assert.equal((await put(0)).statusCode, 200);
  assert.equal((await put(0)).statusCode, 409);
  const conflicting = await Promise.all([put(1), put(1)]);
  assert.deepEqual(conflicting.map(result => result.statusCode).sort(), [200, 409]);

  const get = (headers: { cookie: string }) => app.inject({ url: "/api/workspace", headers });
  assert.deepEqual((await get(first)).json(), { ...workspace, version: 2 });
  assert.deepEqual((await get(second)).json(), { version: 0, memory: [], coaches: [], selected: null });
  assert.equal((await app.inject({ method: "POST", url: "/api/account/logout", headers: first })).statusCode, 204);
  assert.equal((await get(first)).statusCode, 401);
  const session = await app.inject({ method: "POST", url: "/api/account/login", payload: { username: first.username, password } });
  assert.equal(session.statusCode, 200);
  const newSession = { cookie: (session.headers["set-cookie"] as string).split(";")[0] };
  assert.deepEqual((await get(newSession)).json(), { ...workspace, version: 2 });
  for (const headers of [newSession, second]) {
    assert.equal((await app.inject({ method: "DELETE", url: "/api/account", headers, payload: { password } })).statusCode, 204);
    assert.equal((await get(headers)).statusCode, 401);
  }
});
