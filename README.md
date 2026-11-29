# @supershop/shared

Shared TypeScript for the SuperShop projects: money and quantity primitives (integer paisa,
integer milli-units, VAT extraction, cash rounding, BDT formatting), roles, and — as the
project grows — permissions, Zod schemas, and the pricing engine.

```bash
pnpm install
pnpm check     # lint + typecheck + test
```

Consumed by the other projects as `"@supershop/shared": "file:../shared"`. It exports
TypeScript source; consumers compile it. Documentation: `../docs`.
