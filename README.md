# SAM Barber

Online booking for a fictional barbershop in Brazil: a portfolio demo, in Portuguese. A customer books without an account; the staff has the agenda, the records and the time off; and anyone can walk into the staff area of the demo without a password.

Next.js (App Router), TypeScript, SCSS Modules, PostgreSQL 18, Drizzle and Better Auth.

## Set up a computer

Requires Node.js 26.

```sh
git config core.hooksPath .githooks
npm ci
npm run env:create
```

`env:create` writes `.env` with new secrets, with the demo on, and never replaces an existing one. `.env.example` explains each variable.

Then give it a database, one of two ways.

### With Docker

```sh
docker compose up -d --wait
```

It starts PostgreSQL 18 with two databases, `sam_barber` and `sam_barber_test`, on port 5432. Nothing to change in `.env`.

### With a cloud database (no Docker)

1. In a PostgreSQL 18 project used only for development (Neon, for example), create the databases `sam_barber` and `sam_barber_test`.
2. In `.env`, replace `DATABASE_URL` and `TEST_DATABASE_URL` with their addresses, ending in `?sslmode=verify-full`. Do not run `docker compose`.

The tests erase the database of `TEST_DATABASE_URL`.

### Both ways

```sh
npm run db:migrate
npm run db:create-admin
npm run db:demo-init
npm run dev
```

`db:demo-init` erases the database (only the real admins stay), writes the example and marks the database as one of the demo. It asks for the name of the database and only runs in a terminal. Without the demo, skip it and remove `DEMO_MODE` from `.env`.

The site runs at http://localhost:3000 and the staff area at http://localhost:3000/equipe. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your `.env`.

## The public demo

| Variable      | What it is for                                                                     |
| ------------- | ---------------------------------------------------------------------------------- |
| `DEMO_MODE`   | `on` turns the demo on. Without the line it is off; any other value stops the app. |
| `CRON_SECRET` | Opens the route of the daily cleaning, 32 characters or more.                      |

With the demo on, the home page has "Ver como admin" and "Ver como barbeiro": two users of the demo, without a password, for 2 hours. They use the agenda and the time off and only see the records. Bookings and codes have a daily limit for each visitor, and the code of the customer is shown on the screen, because nothing is sent.

Once a day `vercel.json` calls `GET /api/demo/reset`, with `Authorization: Bearer <CRON_SECRET>`. In one transaction it locks the tables, erases what the day left (only the real admins stay, still signed in) and writes the example again. Pages can still be read meanwhile, and writes wait. It only runs on a database that `db:demo-init` marked, and not twice within an hour. A call that fails changes nothing, and the next one is the next day. To run it by hand:

```sh
curl -H "Authorization: Bearer <CRON_SECRET>" http://localhost:3000/api/demo/reset
```

With the demo off, the entries, the codes of the customer and the cleaning are all closed.

## Day to day

```sh
docker compose up -d --wait   # Docker only
npm run db:migrate            # after pulling new migrations
npm run dev
npm test
docker compose stop           # Docker only
```

## Change the database

Edit `src/server/db/schema.ts`, then `npm run db:generate`, read the SQL in `drizzle/`, and `npm run db:migrate`.

The tables of Better Auth are generated: see the comment at the top of `scripts/auth-schema.config.ts`.

## Where things live

| What                                  | Where            |
| ------------------------------------- | ---------------- |
| Business rules                        | `DOMAIN.md`      |
| Design rules                          | `DESIGN.md`      |
| Pages and API routes                  | `src/app/`       |
| Server code, without Next.js          | `src/server/`    |
| Public demo: example, cleaning, limit | `src/server/demo/` |
| Text                                  | `src/i18n/`      |
| Colors, type and spacing              | `src/styles/`    |
| Shared components                     | `src/components/` |
| Migrations                            | `drizzle/`       |
| Command line                          | `scripts/`       |
| Tests                                 | `tests/`         |
| Credits                               | `CREDITS.md`     |

## Validate

```sh
npm run lint
npm run format:check
npm run build
npx tsc --noEmit
npm test
```

`npm audit` reports 4 moderate items, all from `drizzle-kit`, a development tool. Do not run `npm audit fix --force`.

## Docker image

```sh
docker build -t sam-barber .
```

The image gets no secret at build time. At run time it needs `DATABASE_URL`, `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`, and for the demo also `DEMO_MODE` and `CRON_SECRET`. It does not run migrations, and nothing in it calls the cleaning.

## Problems

- **The database refuses the password after a new `.env`:** the Docker volume keeps the password of its first start. `docker compose down -v` erases this project's local data; then start again.

## Publishing

Only `main` is published, on Vercel, with the database on Neon. Both run in São Paulo (`gru1` in `vercel.json`). Other branches are not deployed: `**` also covers names with a slash, and `main` stays on because a branch that matches a rule set to `true` is deployed.

Variables required in Production: `DATABASE_URL` (the address with the pooler), `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`; for the demo, also `DEMO_MODE` and `CRON_SECRET`. Without `DEMO_MODE` the customer gets no code to sign in.

The first time the demo is published: apply the migrations, then run `npm run db:demo-init` once against the direct address, set as `DATABASE_URL` in the same way as below, with `DEMO_MODE=on`.

To change the database:

1. Apply the migration with the direct address, without the pooler. In PowerShell, run one line at a time:

   ```powershell
   $env:DATABASE_URL = Read-Host "Direct address"
   if (-not $env:DATABASE_URL) { Write-Warning "Empty address: stop here, do not run the next line" }
   npm run db:migrate
   ```

   If the warning appears, stop: with an empty variable, `db:migrate` would use the address in `.env`. `Read-Host` keeps the password out of the command history. Close the terminal when you finish, so that the variable does not stay set.

2. Only then push the code.

A column that is dropped or renamed takes two publications: first the code that no longer uses it, then the migration.

A `DATABASE_URL` already set in the terminal wins over the one in `.env`: `--env-file-if-exists` does not replace a variable that exists.
