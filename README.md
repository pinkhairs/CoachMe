# CoachMe

Requires Node.js 22.12 or newer and pnpm 11.

- `pnpm install` installs workspace dependencies.
- `pnpm dev` starts the web and API development servers.
- `pnpm check` type-checks the web app and API.
- `pnpm build` creates the web bundle in `apps/web/dist`.
- `GET http://localhost:3001/health` checks the API.

The Capacitor configuration points at the web bundle. The app ID is provisional until the release identifiers are chosen.
