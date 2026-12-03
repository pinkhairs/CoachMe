import Fastify from 'fastify';
import { healthResponse } from '@coachme/contracts';

const app = Fastify({ logger: true });
app.get('/health', async () => healthResponse.parse({ status: 'ok' }));

try {
  await app.listen({ port: Number(process.env.PORT ?? 3001), host: '0.0.0.0' });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
