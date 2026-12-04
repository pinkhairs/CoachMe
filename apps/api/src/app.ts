import { requirePreviewAuth } from "./preview-auth.js";
import { resolve } from "node:path";
import Fastify from "fastify";
import staticFiles from "@fastify/static";
import rateLimit from "@fastify/rate-limit";
import { healthResponse, requestSchema } from "@coachme/contracts";
import { openQueue, readJob, submitJob } from "./jobs.js";
import { generate } from "./coach.js";
import { migrate, openDatabase, registerAccounts } from "./accounts.js";

export async function buildApp(options: {
  databaseUrl?: string;
  allowRegistration?: boolean;
  secureCookie?: boolean;
  logger?: boolean;
  webRoot?: string;
  previewAuth?: { username: string; password: string };
  backgroundJobs?: boolean;
  generateCoach?: typeof generate;
} = {}) {
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 1024 * 1024 });
  if (options.previewAuth) requirePreviewAuth(app, options.previewAuth.username, options.previewAuth.password);
  await app.register(rateLimit, { global: false });
  if (options.webRoot) await app.register(staticFiles, { root: resolve(options.webRoot) });
  let db: ReturnType<typeof openDatabase> | undefined;
  let boss: Awaited<ReturnType<typeof openQueue>> | undefined;
  let accountId: ReturnType<typeof registerAccounts> | undefined;
  if (options.databaseUrl) {
    const database = openDatabase(options.databaseUrl);
    db = database;
    app.addHook("onClose", () => database.destroy());
    try {
      await migrate(database);
      if (options.backgroundJobs) {
        const queue = await openQueue(options.databaseUrl);
        boss = queue;
        app.addHook("onClose", () => queue.stop());
      }
    }
    catch (error) { await app.close(); throw error; }
    accountId = registerAccounts(app, database, {
      allowRegistration: options.allowRegistration ?? false,
      secureCookie: options.secureCookie ?? true,
    });
  } else app.get("/api/account", async () => ({ enabled: false, registration: false, user: null }));

  app.get("/health", async () => healthResponse.parse({ status: "ok" }));
  app.get<{ Params: { id: string } }>("/api/coach/jobs/:id", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const owner = await accountId?.(request);
    if (!owner) return reply.code(401).send({ error: "Sign in to continue." });
    if (!db || !boss || !/^[a-f0-9-]{36}$/.test(request.params.id))
      return reply.code(404).send({ error: "Request not found." });
    const job = await readJob(db, boss, owner, request.params.id);
    if (job.state === "missing") return reply.code(404).send({ error: "Request not found." });
    if (job.state === "pending") return reply.code(202).send({ job: request.params.id });
    if (job.state === "failed") return reply.code(502).send({ error: "Coaching request could not complete." });
    return job.result;
  });
  app.post("/api/coach", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (request, reply) => {
    const owner = await accountId?.(request);
    const parsed = requestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid coaching request." });
    const guestSetup = options.previewAuth && options.allowRegistration &&
      (parsed.data.task === "discover" || parsed.data.task === "plan");
    if (accountId && !owner && !guestSetup) return reply.code(401).send({ error: "Sign in to continue." });
    try {
      if (owner && db && boss && ["plan", "review"].includes(parsed.data.task)) {
        const job = await submitJob(db, boss, owner, parsed.data);
        return reply.code(202).send({ job });
      }
      return await (options.generateCoach ?? generate)(parsed.data, usage => request.log.info({ usage }, "Model usage"));
    } catch (error) {
      request.log.warn({
        task: parsed.data.task,
        failure: error instanceof Error ? error.name : "UnknownError",
      }, "Coaching request failed");
      return reply.code(502).send({ error: "Check the server model settings or retry." });
    }
  });
  return app;
}
