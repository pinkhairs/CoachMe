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
