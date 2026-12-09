# Howlader Supershop — brand assets (D-249)

| File                                    | Use                                                          |
| --------------------------------------- | ------------------------------------------------------------ |
| `logo-horizontal-light.svg` / `-dark`   | The main logo: cart mark and the full name on one line       |
| `logo-stacked-light.svg` / `-dark`      | Narrow or square spaces: mark over the two words             |
| `mark-light.svg` / `mark-dark.svg`      | The cart alone, where the name is already next to it         |
| `app-icon.svg`, `app-icon-maskable.svg` | App icon, favicon, splash: the mark in white on a green tile |
| `preview.png`                           | The sheet with everything on it                              |
| `../../src/brand.ts`                    | The same outlines as data, for React, React Native, pdfkit   |

"Light" files are for light backgrounds, "dark" for dark ones.

## Rules

- The logo is always the **full name**. Never shorten it to initials or to "Howlader" alone; the
  cart alone is only an icon (app icon, favicon, splash, a collapsed side bar).
- Do not recolour, stretch, outline or rotate it. Keep clear space of one cart wheel on every side.
- In an app, draw it from `brand.ts` with the design tokens (`--primary`, `--foreground`,
  `--brand-accent`) so it follows the theme. Use the SVG files where tokens are not available.

## Construction

- **Wordmark:** Bricolage Grotesque converted to outlines. "Howlader" is ExtraBold 800 tracked
  −18, "Supershop" is Light 300 tracked −6, a quarter em apart. In the stacked lockup "Supershop"
  is set to the exact width of "Howlader".
- **Cart mark:** drawn by hand on a 64 grid in `generate.cjs`. In the horizontal lockup its
  handle is as thick as the bold stem and its slot as thick as the light stem; the corners take
  the typeface's small radius. The marigold disc is produce in the basket and a sun over its rim.
- **Colours:** the design tokens of `docs/05-design-system.md` §3 converted to sRGB.

## Licence

Bricolage Grotesque is © The Bricolage Grotesque Project Authors, under the SIL Open Font
License 1.1 (`OFL-BricolageGrotesque.txt`). The licence allows outlines in a logo. The cart mark
and the lockups are original work for Howlader Supershop.

## Rebuilding

`generate.cjs` needs `opentype.js`, `@fontsource/bricolage-grotesque` and `playwright`. They are
not dependencies of this package: install them in a scratch folder, set `NODE_PATH` to its
`node_modules`, run `node assets/brand/generate.cjs`, then `pnpm format`.
