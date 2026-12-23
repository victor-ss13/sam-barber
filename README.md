# SAM Barber

Online booking for a fictional barbershop in Brazil: a portfolio demo, in Portuguese.

Next.js (App Router), TypeScript, SCSS Modules, PostgreSQL 18, Drizzle and Better Auth.

## Set up a computer

Requires Node.js 26.

```sh
git config core.hooksPath .githooks
npm ci
npm run env:create
```

`env:create` writes `.env` with new secrets and never replaces an existing one. `.env.example` explains each variable.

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
npm run dev
```

The site runs at http://localhost:3000 and the staff area at http://localhost:3000/equipe. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your `.env`.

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
| Text                                  | `src/i18n/`      |
| Colors, type and spacing              | `src/styles/`    |
| Migrations                            | `drizzle/`       |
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

The image gets no secret at build time. At run time it needs `DATABASE_URL`, `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`. It does not run migrations.

## Problems

- **The database refuses the password after a new `.env`:** the Docker volume keeps the password of its first start. `docker compose down -v` erases this project's local data; then start again.

## Publishing

Only `main` is published, on Vercel, with the database on Neon. Both run in São Paulo (`gru1` in `vercel.json`). Other branches are not deployed: `**` also covers names with a slash, and `main` stays on because a branch that matches a rule set to `true` is deployed.

Variables required in Production: `DATABASE_URL` (the address with the pooler), `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.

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
