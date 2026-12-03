# CoachMe

Requires Node.js 22.12 or newer and pnpm 11.

- `pnpm install` installs workspace dependencies.
- `pnpm dev` starts the web and API development servers.
- `pnpm check` type-checks the web app and API.
- `pnpm build` creates the web bundle in `apps/web/dist`.
- `GET http://localhost:3001/health` checks the API.

The Capacitor configuration points at the web bundle. The app ID is com.pixelswithin.coachme.

## Local coaching preview

Set COACH_MODEL to a model available on your account. Set COACH_PROVIDER to
openai with OPENAI_API_KEY, or anthropic with ANTHROPIC_API_KEY, in the API
process environment. Run pnpm dev and open the Vite URL. Keep the API local
while account access and usage limits are pending.

This preview stores one coach in browser storage under coachme.local.v1.
Use sample data. Discovery answers, lesson context and recent logs can be sent
to the selected provider. Clearing site data removes the local coach.
The development proxy forwards /api to Fastify. Native packaging still needs
a reachable API endpoint.

## PostgreSQL workspaces

Set DATABASE_URL in the API process environment to enable accounts. Use
COACH_ALLOW_REGISTRATION=true for local testing or account setup. Enable
COACH_INSECURE_LOCAL_COOKIE=true only for loopback HTTP development. Account
workspaces and local previews have independent storage. Use Export data to
download a workspace. Deleting an account with its password removes its database
workspace, sessions and coaching job payloads. Existing database backups need
their own retention policy.

Set COACH_BACKGROUND_JOBS=true in the API and run
`pnpm --filter @coachme/worker start` with the same database and model settings
to process onboarding plans and progress reviews in the background.

## Local verification

- `pnpm check && pnpm build` runs TypeScript checks and the production build.
- `pnpm exec playwright install chromium` installs the browser for the test suite.
- `pnpm exec playwright test` runs the coaching examples with a simulated provider.
- Set COACH_TEST_DATABASE_URL to a disposable database before running
  `pnpm --filter @coachme/api test:db` and the account browser test.
- Set VITE_COACH_API_ORIGIN to the HTTPS API origin before building and syncing
  the native app. Web builds use same-origin requests.

## Self-host build

Docker Compose packages a web/API process, worker and PostgreSQL database.
Supply a strong URL-safe POSTGRES_PASSWORD, COACH_MODEL, COACH_PROVIDER and
the chosen provider's API key. Run `docker compose up -d --build`. The web/API
port is bound to loopback. Route HTTPS traffic to that port through your proxy.
Enable registration temporarily to create an account and disable it to close
registration. Billing and store credentials are unnecessary.

Back up with `docker compose exec -T db pg_dump -U coachme -Fc coachme > coachme.dump`.
To verify a backup, create an empty database and restore into that database
using pg_restore. Avoid restoring over a running workspace. Before updating the
application or PostgreSQL, make and verify a fresh backup. Application tables
are created at startup. Back up and upgrade PostgreSQL separately for major
database version changes.

The Compose preview requires COACH_PREVIEW_PASSWORD (at least 16 characters)
and uses COACH_PREVIEW_USERNAME (default preview). Set these as runtime
secrets in Coolify. Serve the preview via HTTPS.
