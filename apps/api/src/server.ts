import { buildApp } from "./app.js";

const app = await buildApp({
  databaseUrl: process.env.DATABASE_URL,
  allowRegistration: process.env.COACH_ALLOW_REGISTRATION === "true",
  secureCookie: process.env.COACH_INSECURE_LOCAL_COOKIE !== "true",
  logger: true,
  previewAuth: process.env.COACH_PREVIEW_AUTH === "true" ? {
    username: process.env.COACH_PREVIEW_USERNAME ?? "",
    password: process.env.COACH_PREVIEW_PASSWORD ?? "",
  } : undefined,
  webRoot: process.env.COACH_WEB_ROOT,
  backgroundJobs: process.env.COACH_BACKGROUND_JOBS === "true",
});

try {
  await app.listen({ port: Number(process.env.PORT ?? 3001), host: process.env.HOST ?? "127.0.0.1" });
} catch (error) {
  app.log.error(error);
  await app.close();
  process.exitCode = 1;
}
