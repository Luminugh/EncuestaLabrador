// Dibuja el rótulo «LABRADOR / FIRENZE • ITALIA» como trazados y lo escribe en
// app/intro/wordmark.ts. Solo hace falta volver a ejecutarlo si cambia el texto
// o su composición. Usa opentype.js, que no está entre las dependencias:
//
//   npm install --no-save opentype.js
//   node scripts/intro-wordmark.mjs
//
// Las proporciones están medidas sobre el cartel de referencia: la segunda
// línea ocupa la mitad del ancho del nombre y sus mayúsculas, un tercio del alto.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let opentype;
try {
  opentype = require("opentype.js");
} catch {
  console.error("Falta opentype.js: npm install --no-save opentype.js");
  process.exit(1);
}

const file = (path) => fileURLToPath(new URL("../" + path, import.meta.url));
const font = (path) => {
  const bytes = readFileSync(file("node_modules/@fontsource/" + path));
  return opentype.parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  );
};
const serif = font(
  "cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff",
);
const sans = font("dm-sans/files/dm-sans-latin-500-normal.woff");

const NAME = { text: "LABRADOR", size: 100, spacing: 0.02 };
const PLACE = { words: ["FIRENZE", "ITALIA"], size: 32, spacing: 0.1 };
const GAP = 0.3; // separación entre líneas, en altos de mayúscula del nombre
const DOT_GAP = 17; // aire a cada lado del punto
const PAD = 1; // margen para el trazo que engrosa el nombre (ver intro.css)

const moved = (path, dx, dy) => {
  const copy = new opentype.Path();
  copy.commands = path.commands.map((command) => {
    const c = { ...command };
    for (const k of ["x", "x1", "x2"]) if (k in c) c[k] += dx;
    for (const k of ["y", "y1", "y2"]) if (k in c) c[k] += dy;
    return c;
  });
  return copy;
};
const draw = (face, text, { size, spacing }) =>
  face.getPath(text, 0, 0, size, { kerning: true, letterSpacing: spacing });

const name = draw(serif, NAME.text, NAME);
const nameBox = name.getBoundingBox();
const [first, second] = PLACE.words.map((word) => draw(sans, word, PLACE));
const firstBox = first.getBoundingBox();
const secondBox = second.getBoundingBox();

const nameWidth = nameBox.x2 - nameBox.x1;
const cap = -nameBox.y1;
const smallCap = -firstBox.y1;
const dot = smallCap * 0.15;
const firstWidth = firstBox.x2 - firstBox.x1;
const placeWidth =
  firstWidth + DOT_GAP * 2 + dot * 2 + (secondBox.x2 - secondBox.x1);
const width = Math.max(nameWidth, placeWidth);
const height = cap + cap * GAP + smallCap;
const placeX = (width - placeWidth) / 2 + PAD;
const baseline = height + PAD;

const namePath = moved(
  name,
  (width - nameWidth) / 2 - nameBox.x1 + PAD,
  cap + PAD,
).toPathData(1);
const placePath =
  moved(first, placeX - firstBox.x1, baseline).toPathData(1) +
  moved(
    second,
    placeX + firstWidth + DOT_GAP * 2 + dot * 2 - secondBox.x1,
    baseline,
  ).toPathData(1);
const n = (value) => value.toFixed(1);
const svg =
  `<svg class="intro-mark" viewBox="0 0 ${n(width + PAD * 2)} ${n(height + PAD * 2)}">` +
  `<path class="intro-mark-name" d="${namePath}"/>` +
  `<path d="${placePath}"/>` +
  `<circle cx="${n(placeX + firstWidth + DOT_GAP + dot)}" cy="${n(baseline - smallCap / 2)}" r="${n(dot)}"/>` +
  `</svg>`;

writeFileSync(
  file("app/intro/wordmark.ts"),
  `// Rótulo «LABRADOR / FIRENZE • ITALIA» como trazados: aparece en el primer
// pintado sin esperar a las fuentes y no se pixela al ampliarse.
//   LABRADOR          Cormorant Garamond 700, interletra 0,02 em
//   FIRENZE • ITALIA  DM Sans 500, interletra 0,1 em
// Lo genera scripts/intro-wordmark.mjs; no se edita a mano.
export const wordmark =
  '${svg}';
`,
);
console.log(
  `app/intro/wordmark.ts: ${n(width + PAD * 2)} × ${n(height + PAD * 2)}, ${svg.length} caracteres`,
);
