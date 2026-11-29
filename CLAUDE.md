# shared — `@supershop/shared`

Independent project. Pure TypeScript used by every other project (API, web, desktop, Android).

**Read first:** `../CLAUDE.md` (all hard rules) and `../docs/PROGRESS.md`.
Rules for this package come from `../docs/07-business-rules.md` and `../docs/02-architecture.md` §6.

- No Node.js, DOM, or React APIs here — it must run in Node, browsers, Electron, and React Native.
- Only runtime dependency allowed: `zod` (peer dependency).
- Every exported function that touches money, quantity, VAT, or pricing has unit tests.
- Stay backward compatible: add, do not rename or remove, unless every consumer is updated in
  the same task. After changes, run `pnpm sync:shared` in `../api` and `../web`.
- Layout: `src/money.ts`, `src/roles.ts`, later `src/permissions.ts`, `src/schemas/<module>.ts`,
  `src/pricing/`, `src/barcode.ts`. Export everything public from `src/index.ts`.

Commands: `pnpm check` · `pnpm test` · `pnpm format`
