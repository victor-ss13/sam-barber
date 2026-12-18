# CLAUDE.md

Standards: the `site-standards` repository, next to this one (`../site-standards`), read only. Read the doc for the area before changing it. This file only says what is specific to this project.

## Project

SAM Barber: online booking for a fictional barbershop in Brazil (portfolio demo).

- Main goal: book a time.
- Languages: Portuguese only, at `/`.
- Every page is `noindex` and says that the shop does not exist.

## Stack

Next.js (App Router) full stack, TypeScript, SCSS Modules, PostgreSQL 18, Drizzle and Better Auth.

The standards assume a static site. Here there is a server, so these do **not** apply: `output: "export"`, `images.unoptimized`, Cloudflare, `wrangler.jsonc`, the photo scripts and `LocalBusinessJsonLd`.

- `src/server/` does not import Next.js or `src/app/` (the lint enforces it). Routes and pages are the bridge.
- Every internal page and action calls `requireRole` (`src/app/_auth/require-role.ts`). `proxy.ts` alone is not protection.
- Only `compose.yaml` may depend on Docker: application, scripts and tests use the database address alone. The other computer uses a cloud database.
- Logs never carry passwords, cookies, codes, e-mails, phones, names or database error messages.
- `experimental.authInterrupts` (`forbidden()`, the real 403) is experimental in Next.js: check it at every Next update, including an HTTP request to `/equipe` as a customer, which the tests do not cover.
- Before using an API, read the documentation of the installed version (`node_modules/next/dist/docs/`, the types of `better-auth`).

## Source of truth

`DOMAIN.md` for the business rules. `DESIGN.md` for the visual system; it wins over the mockups in `design/`.

## Division of work

- The owner types the code of the feature slices.
- Claude Code does infrastructure and review, and edits `src/` only when explicitly asked.
- Claude Code does not write business rules or business tables without authorization in the task.
- Review reports are read-only.

## Git rules

`../site-standards/docs/git.md`. In every new clone, run once: `git config core.hooksPath .githooks`.
No push, PR, merge or deploy without an explicit request.

## Next.js agent rules

<!-- next dev creates AGENTS.md -->
@AGENTS.md
