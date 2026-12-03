import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";

const hash = (value: string) => createHash("sha256").update(value).digest();

export function requirePreviewAuth(app: FastifyInstance, username: string, password: string) {
  if (!username || username.includes(":") || password.length < 16) {
    throw new Error("Preview auth requires a username and a password of at least 16 characters.");
  }
  const expected = hash(`${username}:${password}`);
  app.addHook("onRequest", async (request, reply) => {
    const authorization = request.headers.authorization;
    const match = authorization?.match(/^Basic ([A-Za-z0-9+/]+={0,2})$/i);
    if (match && timingSafeEqual(hash(Buffer.from(match[1], "base64").toString("utf8")), expected)) return;
    return reply
      .header("WWW-Authenticate", 'Basic realm="CoachMe Preview", charset="UTF-8"')
      .header("Cache-Control", "no-store")
      .code(401).send({ error: "Preview credentials required." });
  });
}
