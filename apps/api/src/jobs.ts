import { createHash, randomUUID } from "node:crypto";
import { PgBoss, fromKysely } from "pg-boss";
import { requestSchema } from "@coachme/contracts";
import { migrate, openDatabase } from "./accounts.js";
import { generate } from "./coach.js";

type Database = ReturnType<typeof openDatabase>;
type Request = ReturnType<typeof requestSchema.parse>;
const queue = "coach-work";

export async function openQueue(connectionString: string) {
  const boss = new PgBoss({ connectionString });
  boss.on("error", error => console.error("Coaching queue error", error.message));
  try {
    await boss.start();
    await boss.createQueue(queue, {
      retryLimit: 2, retryDelay: 2, retryBackoff: true,
      expireInSeconds: 150, retentionSeconds: 86400, deleteAfterSeconds: 86400,
    });
    return boss;
  } catch (error) {
    await boss.stop();
    throw error;
  }
}

export async function submitJob(db: Database, boss: PgBoss, accountId: string, request: Request) {
  const payload = JSON.stringify(request);
  const source = createHash("sha256").update(payload).digest("hex");
  const id = randomUUID();
  const expires_at = new Date(Date.now() + 86400_000);
  return db.transaction().execute(async trx => {
    await trx.deleteFrom("coaching_jobs").where("account_id", "=", accountId)
      .where("expires_at", "<=", new Date()).execute();
    const inserted = await trx.insertInto("coaching_jobs").values({
      id, source, account_id: accountId, payload, result: null, expires_at,
    }).onConflict(conflict => conflict.columns(["account_id", "source"]).doNothing()).returning("id").executeTakeFirst();
    if (!inserted) {
      const prior = await trx.selectFrom("coaching_jobs").select("id")
        .where("account_id", "=", accountId).where("source", "=", source).executeTakeFirstOrThrow();
      const options = { db: fromKysely(trx) };
      const previous = await boss.getJobById(queue, prior.id, options);
      if (previous?.state === "failed") await boss.retry(queue, prior.id, options);
      return prior.id;
    }
    if (!await boss.send(queue, { id }, { id, db: fromKysely(trx) })) throw Error("Could not queue request");
    return id;
  });
}

export async function readJob(db: Database, boss: PgBoss, accountId: string, id: string) {
  const job = await db.selectFrom("coaching_jobs").select("result").where("account_id", "=", accountId)
    .where("id", "=", id).where("expires_at", ">", new Date()).executeTakeFirst();
  if (!job) return { state: "missing" } as const;
  if (job.result) return { state: "done", result: job.result } as const;
  const queued = await boss.getJobById(queue, id);
  if (!queued || queued.state === "failed" || queued.state === "cancelled") {
    return { state: "failed" } as const;
  }
  return { state: "pending" } as const;
}

export async function startWorker(connectionString: string, generateCoach = generate) {
  const db = openDatabase(connectionString);
  let boss: PgBoss | undefined;
  let cleanup: ReturnType<typeof setInterval> | undefined;
  const close = async () => {
    if (cleanup) clearInterval(cleanup);
    try { await boss?.stop(); } finally { await db.destroy(); }
  };
  const purgeExpired = () => db.deleteFrom("coaching_jobs").where("expires_at", "<=", new Date()).execute();
  try {
    await migrate(db);
    await purgeExpired();
    boss = await openQueue(connectionString);
    await boss.work<{ id: string }>(queue, { pollingIntervalSeconds: 1 }, async ([job]) => {
      if (!job) return;
      const row = await db.selectFrom("coaching_jobs").select("payload").where("id", "=", job.data.id)
        .where("expires_at", ">", new Date()).executeTakeFirst();
      if (!row?.payload) return;
      const result = await generateCoach(row.payload, usage => console.info(JSON.stringify({ usage })));
      await db.updateTable("coaching_jobs").set({ payload: null, result: JSON.stringify(result) })
        .where("id", "=", job.data.id).where("result", "is", null).execute();
    });
    cleanup = setInterval(() => { void purgeExpired().catch(() => console.error("Could not purge expired coaching jobs")); }, 3600_000);
    cleanup.unref();
    return close;
  } catch (error) {
    await close();
    throw error;
  }
}
