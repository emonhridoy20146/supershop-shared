/**
 * Builds the Howlader Supershop brand assets (D-249).
 *
 *   mkdir build && cd build && npm init -y
 *   npm i --no-save opentype.js@1.3.4 @fontsource/bricolage-grotesque playwright
 *   node ../generate.cjs            (run from a folder that has those in node_modules)
 *
 * Writes the SVG lockups and marks next to this file, `../../src/brand.ts` (the same outlines
 * as data, for React, React Native and pdfkit) and `preview.png`.
 *
 * The wordmark is Bricolage Grotesque (SIL Open Font License 1.1, see OFL-BricolageGrotesque.txt)
 * converted to outlines: "Howlader" in ExtraBold 800, tracked -18; "Supershop" in Light 300,
 * tracked -6. The cart mark is drawn here by hand on a 64 grid: its handle is as thick as the
 * bold stem, its slot as thick as the light stem, at the size the mark has in the horizontal lockup.
 */
const fs = require("fs");
const path = require("path");
const opentype = require("opentype.js");

const OUT = process.env.BRAND_OUT || __dirname;
const TS_OUT = process.env.BRAND_TS || path.join(__dirname, "../../src/brand.ts");
const NAME = "Howlader Supershop";

// ---- colours: the design tokens of docs/05-design-system.md §3, as sRGB for static files ----
function oklch(l, c, h) {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return (
    "#" +
    lin
      .map((v) => {
        const c2 = Math.min(1, Math.max(0, v));
        const g = c2 <= 0.0031308 ? 12.92 * c2 : 1.055 * c2 ** (1 / 2.4) - 0.055;
        return Math.round(g * 255).toString(16).padStart(2, "0");
      })
      .join("")
  );
}
const COLOR = {
  light: {
    primary: oklch(0.49, 0.13, 160),
    foreground: oklch(0.2, 0.02, 160),
    accent: oklch(0.78, 0.15, 75),
    background: oklch(0.99, 0.002, 160),
    onPrimary: oklch(0.99, 0, 0),
  },
  dark: {
    primary: oklch(0.7, 0.15, 160),
    foreground: oklch(0.96, 0.005, 160),
    accent: oklch(0.82, 0.15, 78),
    background: oklch(0.17, 0.01, 160),
    onPrimary: oklch(0.17, 0.02, 160),
  },
};

// ---- the wordmark ----
function load(weight) {
  const p = require.resolve(`@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-${weight}-normal.woff`);
  const buf = fs.readFileSync(p);
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}
function outline(font, text, size, tracking) {
  const scale = size / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(text);
  let x = 0;
  let d = "";
  glyphs.forEach((g, i) => {
    d += g.getPath(x, 0, size).toPathData(1);
    x += g.advanceWidth * scale;
    if (i < glyphs.length - 1) x += font.getKerningValue(g, glyphs[i + 1]) * scale + (tracking / 1000) * size;
  });
  const last = glyphs[glyphs.length - 1];
  // the advance ends after the last glyph's right side bearing; the ink ends before it
  const ink = x - (last.advanceWidth - last.getBoundingBox().x2) * scale;
  const first = glyphs[0].getBoundingBox().x1 * scale;
  return { d, left: first, right: ink };
}
const SIZE = 100;
const bold = load(800), light = load(300);
const HOW = outline(bold, "Howlader", SIZE, -18);
const SUP = outline(light, "Supershop", SIZE, -6);
const ASC = 0.72 * SIZE; // top of l, d, h
const DESC = 0.169 * SIZE; // bottom of p

// ---- the cart mark, 64 x 64 ----
const DX = 0.25, DY = -3.3; // centres the drawing in the square
const f = (n) => String(Math.round(n * 100) / 100);
function rounded(points, radius) {
  const pts = points.map(([x, y]) => [x + DX, y + DY]);
  const n = pts.length;
  let d = "";
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const v1 = [p0[0] - p1[0], p0[1] - p1[1]], v2 = [p2[0] - p1[0], p2[1] - p1[1]];
    const l1 = Math.hypot(...v1), l2 = Math.hypot(...v2);
    const r = Array.isArray(radius) ? radius[i] : radius;
    d += `${i ? "L" : "M"}${f(p1[0] + (v1[0] / l1) * r)} ${f(p1[1] + (v1[1] / l1) * r)}Q${f(p1[0])} ${f(p1[1])} ${f(p1[0] + (v2[0] / l2) * r)} ${f(p1[1] + (v2[1] / l2) * r)}`;
  }
  return d + "Z";
}
function circle(cx, cy, r) {
  const x = cx + DX, y = cy + DY;
  return `M${f(x - r)} ${f(y)}A${r} ${r} 0 1 1 ${f(x + r)} ${f(y)}A${r} ${r} 0 1 1 ${f(x - r)} ${f(y)}Z`;
}
// Every outer shape runs clockwise and the slot runs the other way, so one path with the
// default (non-zero) fill draws the cart with the slot cut out.
const handle = rounded([[2, 8], [13.6, 8], [16.8, 10.4], [26.5, 47], [17.6, 47], [10.3, 16.4], [2, 16.4]], [2, 3, 2, 3, 3, 2, 2]);
const basket = rounded([[14.2, 22], [61.5, 22], [56, 47], [21, 47]], [1.5, 4.5, 6, 2]);
const slot = rounded([[26.2, 33], [52.1, 33], [52.9, 29.2], [25.2, 29.2]], 1.2);
const wheels = circle(27.6, 56.6, 5.2) + circle(49.4, 56.6, 5.2);
const MARK_BODY = basket + slot + handle + wheels;
// The disc: produce in the basket, a sun over its rim. It stops 2.2 units above the rim.
const disc = (() => {
  const cx = 37.5, r = 11, cut = 19.8, hx = Math.sqrt(r * r - (22 - cut) ** 2);
  return `M${f(cx - hx + DX)} ${f(cut + DY)}A${r} ${r} 0 1 1 ${f(cx + hx + DX)} ${f(cut + DY)}Z`;
})();
const MARK_ACCENT = disc;
const MARK_BOTTOM = 61.8 + DY; // the wheels' lowest point
const MARK_LEFT = 2 + DX, MARK_RIGHT = 61.5 + DX, MARK_TOP = 8 + DY;

// ---- lockups (units: the wordmark at 100 units per em) ----
const r1 = (n) => Math.round(n * 10) / 10;
const PAD = 6;
const horizontal = (() => {
  const s = 1.96; // the mark is 1.25 em tall: handle = bold stem, slot = light stem
  const gap = 30, word = 0.25 * SIZE;
  const markW = (MARK_RIGHT - MARK_LEFT) * s;
  const top = (MARK_BOTTOM - MARK_TOP) * s; // the mark stands on the baseline
  const x1 = PAD + markW + gap - HOW.left;
  const x2 = x1 + HOW.right + word - SUP.left + 0;
  const baseline = PAD + top;
  return {
    width: r1(x2 + SUP.right + PAD),
    height: r1(baseline + DESC + PAD),
    mark: { x: r1(PAD - MARK_LEFT * s), y: r1(baseline - MARK_BOTTOM * s), scale: s },
    howlader: { x: r1(x1), y: r1(baseline), scale: 1 },
    supershop: { x: r1(x2), y: r1(baseline), scale: 1 },
  };
})();
const stacked = (() => {
  const s = 2.6;
  const howW = HOW.right - HOW.left;
  const s2 = howW / (SUP.right - SUP.left); // "Supershop" is set to the width of "Howlader"
  const markW = (MARK_RIGHT - MARK_LEFT) * s, markH = (MARK_BOTTOM - MARK_TOP) * s;
  const width = howW + PAD * 2;
  const base1 = PAD + markH + 26 + ASC;
  const base2 = base1 + 20 + ASC * s2;
  return {
    width: r1(width),
    height: r1(base2 + DESC * s2 + PAD),
    mark: { x: r1((width - markW) / 2 - MARK_LEFT * s), y: r1(PAD - MARK_TOP * s), scale: s },
    howlader: { x: r1(PAD - HOW.left), y: r1(base1), scale: 1 },
    supershop: { x: r1(PAD - SUP.left * s2), y: r1(base2), scale: Math.round(s2 * 10000) / 10000 },
  };
})();

const tf = (t) => `translate(${t.x} ${t.y})${t.scale === 1 ? "" : ` scale(${t.scale})`}`;
function lockupSvg(layout, c) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="${NAME}"><title>${NAME}</title><g transform="${tf(layout.mark)}"><path fill="${c.accent}" d="${MARK_ACCENT}"/><path fill="${c.primary}" d="${MARK_BODY}"/></g><path fill="${c.primary}" transform="${tf(layout.howlader)}" d="${HOW.d}"/><path fill="${c.foreground}" transform="${tf(layout.supershop)}" d="${SUP.d}"/></svg>\n`;
}
function markSvg(c) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${NAME}"><title>${NAME}</title><path fill="${c.accent}" d="${MARK_ACCENT}"/><path fill="${c.primary}" d="${MARK_BODY}"/></svg>\n`;
}
/** The app icon: the mark in white on a brand-green tile. `bleed` fills the square (maskable). */
function iconSvg(bleed = false) {
  const c = COLOR.light;
  const s = bleed ? 0.92 : 1.08, o = (96 - 64 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="${NAME}"><title>${NAME}</title><rect width="96" height="96" rx="${bleed ? 0 : 21}" fill="${c.primary}"/><g transform="translate(${f(o)} ${f(o)}) scale(${s})"><path fill="${c.accent}" d="${MARK_ACCENT}"/><path fill="${c.onPrimary}" d="${MARK_BODY}"/></g></svg>\n`;
}

const files = {
  "logo-horizontal-light.svg": lockupSvg(horizontal, COLOR.light),
  "logo-horizontal-dark.svg": lockupSvg(horizontal, COLOR.dark),
  "logo-stacked-light.svg": lockupSvg(stacked, COLOR.light),
  "logo-stacked-dark.svg": lockupSvg(stacked, COLOR.dark),
  "mark-light.svg": markSvg(COLOR.light),
  "mark-dark.svg": markSvg(COLOR.dark),
  "app-icon.svg": iconSvg(false),
  "app-icon-maskable.svg": iconSvg(true),
};
for (const [name, svg] of Object.entries(files)) fs.writeFileSync(path.join(OUT, name), svg);

// ---- the same outlines as data ----
const ts = `/**
 * The Howlader Supershop brand (D-249): the shop's name and its logo as outlines, so the web,
 * the desktop POS, the Android app and the API's PDFs draw the same mark from one place.
 *
 * GENERATED by assets/brand/generate.cjs; do not edit by hand. The files in assets/brand are
 * the same drawing with the colours baked in. Consumers colour the parts with their own
 * design tokens: \`accent\` in the brand accent, the mark's body and "Howlader" in the
 * primary green, "Supershop" in the foreground.
 */

export const BRAND_NAME = "${NAME}";
/** For places with room for one word (a home-screen label). */
export const BRAND_SHORT_NAME = "Howlader";

/** The brand colours as sRGB, for places that cannot read CSS tokens (PDFs, manifests, native). */
export const BRAND_COLOR = ${JSON.stringify(COLOR, null, 2)} as const;

/** The cart mark on a 64 x 64 square. */
export const BRAND_MARK = {
  size: 64,
  /** Handle, basket and wheels. */
  body: "${MARK_BODY}",
  /** The disc over the basket's rim. */
  accent: "${MARK_ACCENT}",
} as const;

/** The two words as outlines, baseline at y = 0, 100 units per em. */
export const BRAND_WORDS = {
  howlader: "${HOW.d}",
  supershop: "${SUP.d}",
} as const;

export interface BrandPlacement {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}
export interface BrandLockup {
  readonly width: number;
  readonly height: number;
  readonly mark: BrandPlacement;
  readonly howlader: BrandPlacement;
  readonly supershop: BrandPlacement;
}

/** Where each part sits: translate by (x, y), then scale. */
export const BRAND_LOCKUP: { readonly horizontal: BrandLockup; readonly stacked: BrandLockup } = ${JSON.stringify({ horizontal, stacked }, null, 2)};
`;
fs.writeFileSync(TS_OUT, ts);

// ---- the preview sheet ----
if (process.env.BRAND_PREVIEW !== "0") {
  const L = COLOR.light, D = COLOR.dark;
  const inline = (svg, style) => svg.replace("<svg ", `<svg style="${style}" `);
  const sw = (name, hex, token, fg) =>
    `<div class="sw" style="background:${hex};color:${fg}"><b>${name}</b><span>${token}</span><span>${hex}</span></div>`;
  const html = `<!doctype html><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0}
  body{width:1600px;background:${L.background};font:15px/1.4 ui-sans-serif,system-ui,sans-serif;color:${L.foreground}}
  .grid{display:grid;grid-template-columns:repeat(12,1fr);gap:0}
  .cell{position:relative;display:flex;align-items:center;justify-content:center}
  .cap{position:absolute;left:28px;top:22px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.55}
  .sw{flex:1;padding:22px 24px 20px;display:flex;flex-direction:column;gap:2px;justify-content:flex-end;height:170px}
  .sw b{font-size:17px}.sw span{font-size:12.5px;opacity:.8;font-family:ui-monospace,monospace}
  .icons{display:flex;align-items:flex-end;gap:34px}
  .note{font-size:13.5px;line-height:1.55;max-width:420px;opacity:.75}
  </style>
  <div class="grid">
   <div class="cell" style="grid-column:span 12;height:430px;background:${L.background}"><span class="cap">Horizontal lockup · light</span>${inline(files["logo-horizontal-light.svg"], "width:1080px")}</div>
   <div class="cell" style="grid-column:span 7;height:400px;background:${D.background};color:${D.foreground}"><span class="cap">Horizontal lockup · dark</span>${inline(files["logo-horizontal-dark.svg"], "width:720px")}</div>
   <div class="cell" style="grid-column:span 5;height:400px;background:${L.primary};color:${L.onPrimary}"><span class="cap">Reversed on brand green</span>${inline(lockupSvg(stacked, { primary: L.onPrimary, foreground: L.onPrimary, accent: L.accent }), "width:300px")}</div>
   <div class="cell" style="grid-column:span 4;height:470px;background:#fff;border-right:1px solid #e6ece9;border-bottom:1px solid #e6ece9"><span class="cap">Stacked lockup · light</span>${inline(files["logo-stacked-light.svg"], "width:290px")}</div>
   <div class="cell" style="grid-column:span 4;height:470px;background:${D.background};color:${D.foreground}"><span class="cap">Stacked lockup · dark</span>${inline(files["logo-stacked-dark.svg"], "width:290px")}</div>
   <div class="cell" style="grid-column:span 4;height:470px;background:#eef3f0"><span class="cap">Cart mark</span>${inline(files["mark-light.svg"], "width:250px")}</div>
   <div class="cell" style="grid-column:span 7;height:330px;background:#fff;border-bottom:1px solid #e6ece9"><span class="cap">App icon · favicon · splash</span><div class="icons">
     ${inline(files["app-icon.svg"], "width:168px")}
     <div style="background:${D.background};padding:22px;border-radius:26px">${inline(files["mark-dark.svg"], "width:112px;display:block")}</div>
     ${inline(files["app-icon.svg"], "width:64px")}${inline(files["app-icon.svg"], "width:32px")}${inline(files["app-icon.svg"], "width:16px")}
     ${inline(files["mark-light.svg"], "width:48px")}${inline(files["mark-light.svg"], "width:24px")}
   </div></div>
   <div class="cell" style="grid-column:span 5;height:330px;background:#fff;border-left:1px solid #e6ece9;border-bottom:1px solid #e6ece9;padding:0 40px"><span class="cap">Construction</span>
     <p class="note" style="margin-top:26px"><b>Howlader</b> is Bricolage Grotesque ExtraBold, tracked −18; <b style="font-weight:400">Supershop</b> is Light, tracked −6, both converted to outlines (SIL OFL 1.1). The cart is drawn by hand on a 64 grid: its handle is as thick as the bold stem and its slot as thick as the light stem. The disc is produce in the basket and a sun over its rim.</p></div>
   <div style="grid-column:span 12;display:flex">
     ${sw("Brand green", L.primary, "--primary (light)", L.onPrimary)}
     ${sw("Brand green, dark theme", D.primary, "--primary (dark)", D.onPrimary)}
     ${sw("Marigold accent", L.accent, "--brand-accent", L.foreground)}
     ${sw("Ink", L.foreground, "--foreground (light)", L.onPrimary)}
     ${sw("Paper", L.background, "--background (light)", L.foreground)}
   </div>
  </div>`;
  const htmlPath = path.join(OUT, ".preview.html");
  fs.writeFileSync(htmlPath, html);
  (async () => {
    const { chromium } = require("playwright");
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
    await page.goto("file://" + htmlPath);
    await page.screenshot({ path: path.join(OUT, "preview.png"), fullPage: true });
    await browser.close();
    fs.unlinkSync(htmlPath);
    console.log("preview.png written");
  })();
}
console.log(JSON.stringify({ horizontal, stacked, COLOR }, null, 1));
