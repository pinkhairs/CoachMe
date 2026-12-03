import { startWorker } from "@coachme/api/jobs";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");
const close = await startWorker(connectionString);
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    if (stopping) return;
    stopping = true;
    void close().catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
  });
}
