import { PgBoss } from 'pg-boss';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');

const boss = new PgBoss({ connectionString });
boss.on('error', console.error);
await boss.start();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void boss.stop().catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
  });
}
