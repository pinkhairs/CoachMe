import { generate } from "./coach.js";
import Fastify from "fastify";
import { healthResponse } from "@coachme/contracts";

const app = Fastify({ logger: true });
app.get("/health", async () => healthResponse.parse({ status: "ok" }));

app.post("/api/coach", async (request, reply) => {
  try {
    return await generate(request.body);
  } catch {
    return reply
      .code(502)
      .send({ error: "Check the server model settings or retry." });
  }
});

try {
  await app.listen({
    port: Number(process.env.PORT ?? 3001),
    host: "127.0.0.1",
  });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
