import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { accountInput, workspaceInput, type Workspace } from "@coachme/contracts";

interface Database {
  accounts: { id: string; username: string; salt: string; password_hash: string; version: number; memory: string };
  sessions: { token_hash: string; account_id: string; expires_at: Date };
  coach_states: { account_id: string; id: string; position: number; state: string };
  coaching_jobs: { id: string; account_id: string; source: string; payload: string | null; result: string | null; expires_at: Date };
  selected_coach: { account_id: string; coach_id: string };
}

export function openDatabase(connectionString: string) {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString }) }) });
}

export async function migrate(db: Kysely<Database>) {
  await db.transaction().execute(async trx => {
    await sql`select pg_advisory_xact_lock(9876514)`.execute(trx);
    await sql`
      create table if not exists accounts (
        id uuid primary key, username text not null unique,
        salt text not null, password_hash text not null, version integer not null default 0,
        memory jsonb not null default '[]'
      );
      create table if not exists sessions (
        token_hash text primary key, account_id uuid not null references accounts on delete cascade,
        expires_at timestamptz not null
      );
      create index if not exists sessions_account_idx on sessions(account_id);
      create table if not exists coach_states (
        account_id uuid not null references accounts on delete cascade, id text not null,
        position integer not null, state jsonb not null, primary key (account_id, id)
      );
      create table if not exists coaching_jobs (
        id uuid primary key, account_id uuid not null references accounts on delete cascade,
        source text not null, payload jsonb, result jsonb, expires_at timestamptz not null,
        unique (account_id, source)
      );
      create index if not exists coaching_jobs_expiry_idx on coaching_jobs(expires_at);
      create table if not exists selected_coach (
        account_id uuid primary key references accounts on delete cascade, coach_id text not null
      )
    `.execute(trx);
  });
}

const derive = promisify(scrypt);
const cookie = "coachme_session";
const duration = 7 * 24 * 60 * 60;
const invalidPasswordSalt = randomBytes(16).toString("hex");
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

function tokenHash(request: FastifyRequest) {
  const match = request.headers.cookie?.match(/(?:^|;\s*)coachme_session=([a-f0-9]{64})(?=;|$)/);
  return match ? digest(match[1]) : null;
}

type Options = { secureCookie: boolean; allowRegistration: boolean };
export function registerAccounts(app: FastifyInstance, db: Kysely<Database>, options: Options) {
  const suffix = `; Path=/; HttpOnly; SameSite=Strict${options.secureCookie ? "; Secure" : ""}`;
  async function accountId(request: FastifyRequest) {
    const hash = tokenHash(request);
    if (!hash) return null;
    return (await db.selectFrom("sessions").select("account_id").where("token_hash", "=", hash)
      .where("expires_at", ">", new Date()).executeTakeFirst())?.account_id ?? null;
  }

  async function createSession(id: string, previous: string | null) {
    const token = randomBytes(32).toString("hex");
    await db.transaction().execute(async trx => {
      await trx.deleteFrom("sessions").where("account_id", "=", id).where("expires_at", "<=", new Date()).execute();
      if (previous) await trx.deleteFrom("sessions").where("token_hash", "=", previous).execute();
      await trx.insertInto("sessions").values({
        token_hash: digest(token), account_id: id, expires_at: new Date(Date.now() + duration * 1000),
      }).execute();
    });
    return `${cookie}=${token}${suffix}; Max-Age=${duration}`;
  }

  app.addHook("onSend", async (request, reply, payload) => {
    if (request.url.startsWith("/api/account") || request.url.startsWith("/api/workspace")) {
      reply.header("cache-control", "no-store");
    }
    return payload;
  });

  const authRate = { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } };
  app.get("/api/account", async request => {
    const id = await accountId(request);
    const account = id && await db.selectFrom("accounts").select("username").where("id", "=", id).executeTakeFirst();
    return { enabled: true, registration: options.allowRegistration, user: account ? account.username : null };
  });
  app.post("/api/account/register", authRate, async (request, reply) => {
    if (!options.allowRegistration) return reply.code(403).send({ error: "Registration is disabled." });
    const credentials = accountInput.safeParse(request.body);
    if (!credentials.success) return reply.code(400).send({ error: "Use a 3–32 character username and a password of at least 12 characters." });
    const { username, password } = credentials.data;
    const id = randomUUID();
    const salt = randomBytes(16).toString("hex");
    const password_hash = Buffer.from(await derive(password, salt, 64) as Buffer).toString("hex");
    const account = await db.insertInto("accounts").values({ id, username, salt, password_hash, version: 0, memory: "[]" })
      .onConflict(oc => oc.column("username").doNothing()).returning("id").executeTakeFirst();
    if (!account) return reply.code(409).send({ error: "That username is unavailable." });
    return reply.header("set-cookie", await createSession(id, tokenHash(request))).code(201).send({ user: username });
  });
  app.post("/api/account/login", authRate, async (request, reply) => {
    const credentials = accountInput.safeParse(request.body);
    if (!credentials.success) return reply.code(400).send({ error: "Check your username and password." });
    const { username, password } = credentials.data;
    const account = await db.selectFrom("accounts").selectAll().where("username", "=", username).executeTakeFirst();
    const actual = await derive(password, account?.salt ?? invalidPasswordSalt, 64) as Buffer;
    if (!account || !timingSafeEqual(actual, Buffer.from(account.password_hash, "hex"))) {
      return reply.code(401).send({ error: "Check your username and password." });
    }
    return reply.header("set-cookie", await createSession(account.id, tokenHash(request))).send({ user: username });
  });
  app.post("/api/account/logout", async (request, reply) => {
    const hash = tokenHash(request);
    if (hash) await db.deleteFrom("sessions").where("token_hash", "=", hash).execute();
    return reply.header("set-cookie", `${cookie}=${suffix}; Max-Age=0`).code(204).send();
  });
  app.get("/api/workspace", async (request, reply) => {
    const id = await accountId(request);
    if (!id) return reply.code(401).send({ error: "Sign in to continue." });
    return db.transaction().setIsolationLevel("repeatable read").execute(async trx => {
      const account = await trx.selectFrom("accounts").select(["version", "memory"]).where("id", "=", id).executeTakeFirst();
      if (!account) return reply.code(401).send({ error: "Sign in to continue." });
      const coaches = await trx.selectFrom("coach_states").select(["id", "state"])
        .where("account_id", "=", id).orderBy("position").execute();
      const selection = await trx.selectFrom("selected_coach").select("coach_id").where("account_id", "=", id).executeTakeFirst();
      return { version: account.version, memory: account.memory, coaches, selected: selection?.coach_id ?? null };
    });
  });
  app.put("/api/workspace", async (request, reply) => {
    const id = await accountId(request);
    if (!id) return reply.code(401).send({ error: "Sign in to continue." });
    const result = workspaceInput.safeParse(request.body);
    if (!result.success) return reply.code(400).send({ error: "Invalid workspace." });
    const { version, memory, coaches, selected }: Workspace = result.data;
    const saved = await db.transaction().execute(async trx => {
      const next = await trx.updateTable("accounts").set({ version: version + 1, memory: JSON.stringify(memory) })
        .where("id", "=", id).where("version", "=", version).returning("version").executeTakeFirst();
      if (!next) return null;
      await trx.deleteFrom("coach_states").where("account_id", "=", id).execute();
      if (coaches.length) await trx.insertInto("coach_states").values(coaches.map((coach, position) => ({
        account_id: id, id: coach.id, position, state: JSON.stringify(coach.state),
      }))).execute();
      await trx.deleteFrom("selected_coach").where("account_id", "=", id).execute();
      if (selected) await trx.insertInto("selected_coach").values({ account_id: id, coach_id: selected }).execute();
      return next;
    });
    return saved ?? reply.code(409).send({ error: "Another session saved newer changes. Reload before saving again." });
  });
  app.delete("/api/account", authRate, async (request, reply) => {
    const id = await accountId(request);
    if (!id) return reply.code(401).send({ error: "Sign in to continue." });
    const account = await db.selectFrom("accounts").select(["password_hash", "salt"]).where("id", "=", id).executeTakeFirst();
    const { password } = request.body as { password?: unknown } ?? {};
    if (!account || typeof password !== "string" || password.length > 128
      || !timingSafeEqual(await derive(password, account.salt, 64) as Buffer, Buffer.from(account.password_hash, "hex"))) {
      return reply.code(401).send({ error: "Check your password." });
    }
    await db.deleteFrom("accounts").where("id", "=", id).execute();
    return reply.header("set-cookie", `${cookie}=${suffix}; Max-Age=0`).code(204).send();
  });
  return accountId;
}
