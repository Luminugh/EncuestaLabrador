// Genera las capas de la intro (public/intro) a partir de los originales de
// assets/intro. Se ejecuta a mano cuando cambia el dibujo: npm run intro:assets
//
//   layer-bg.jpg  Florencia sin personajes ni barandal (2688×1512)
//   layer-fg.png  chico, labrador y barandal sobre transparente, mismo lienzo
//
// Las dos capas salen del mismo recorte y la misma escala, así que siguen
// alineadas píxel a píxel al superponerlas. Cada archivo lleva en el nombre la
// huella de su contenido (next.config.ts los sirve con caché permanente) y
// app/intro/layers.ts recoge las direcciones. También escribe
// app/intro/sheet.ts: el borde de la hoja de papel que tapa la escena por
// debajo, como en el cartel.
//
// Usa el sharp que instala Next; no hace falta declararlo aparte.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const source = (name) =>
  fileURLToPath(new URL("../assets/intro/" + name, import.meta.url));
const target = (name) =>
  fileURLToPath(new URL("../public/intro/" + name, import.meta.url));
const generated = (name) =>
  fileURLToPath(new URL("../app/intro/" + name, import.meta.url));

const W = 2688;
const H = 1512;

/**
 * Marco de la postal en fracciones del lienzo, medido sobre el cartel de
 * referencia: la acuarela termina ahí y deja ver el papel. intro.css usa el
 * mismo 84 % para colocar el rótulo debajo.
 */
const FRAME = { left: 0.021, top: 0.044, right: 0.978, bottom: 0.84 };
/**
 * Por debajo de ese 84 % la escena sigue, tapada por una hoja de papel que se
 * aparta con la cámara: Florencia llega hasta el final del lienzo, sin borde
 * (al acercarse tiene que llenar la pantalla; intro.css lo recoge en --paint),
 * y las figuras, lo justo para quedar bajo la hoja.
 */
const BELOW = { bg: null, fg: 0.875 };
/** Franja del lienzo, en píxeles alrededor del 84 %, que ocupa el borde de la hoja. */
const SHEET = { above: 40, below: 24 };

/**
 * «m» es la mitad central, lo único que ve un teléfono en vertical: el cielo
 * llega hasta arriba, sin borde superior.
 * «d» es la postal entera, con sus cuatro bordes.
 */
const VARIANTS = [
  {
    id: "m",
    width: 960,
    crop: { left: W / 4, top: 0, width: W / 2, height: H },
    frame: { ...FRAME, top: null },
  },
  { id: "d", width: 1920, crop: null, frame: FRAME },
];
const AVIF = { quality: 52, effort: 7 };
const WEBP = { quality: 76, alphaQuality: 88, effort: 6 };
const PAPER = [247, 244, 234];

const smooth = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Ruido suave y repetible: el borde sale igual en cada ejecución. */
function noise(seed) {
  const at = (ix, iy) => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  return (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const sx = smooth(0, 1, x - ix);
    const sy = smooth(0, 1, y - iy);
    const a = at(ix, iy);
    const b = at(ix + 1, iy);
    const c = at(ix, iy + 1);
    const d = at(ix + 1, iy + 1);
    return (
      (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * 2 - 1
    );
  };
}

/**
 * Borde de acuarela: un rectángulo de esquinas suaves cuyo contorno ondula y
 * deja un halo tenue de pigmento, como la mancha del cartel. Un lado en `null`
 * queda abierto (el dibujo llega hasta el borde del lienzo).
 * Devuelve el alfa del marco y qué píxeles quedan lejos del contorno.
 */
function wash(frame) {
  const FAR = 1e5;
  const L = frame.left === null ? -FAR : frame.left * W;
  const T = frame.top === null ? -FAR : frame.top * H;
  const R = frame.right === null ? FAR : frame.right * W;
  const B = frame.bottom === null ? FAR : frame.bottom * H;
  const RADIUS = 26;
  const HALO = 12;
  const cx = (L + R) / 2;
  const cy = (T + B) / 2;
  const hx = (R - L) / 2 - RADIUS;
  const hy = (B - T) / 2 - RADIUS;
  const wave = noise(1907);
  const grain = noise(41);
  const alpha = new Uint8Array(W * H);
  const outside = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const qx = Math.abs(x + 0.5 - cx) - hx;
      const qy = Math.abs(y + 0.5 - cy) - hy;
      // Distancia con signo al contorno: negativa dentro de la mancha.
      const d =
        Math.min(Math.max(qx, qy), 0) +
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) -
        RADIUS;
      const i = y * W + x;
      if (d < -16) {
        alpha[i] = 255;
        continue;
      }
      if (d > 16 + HALO) {
        outside[i] = 1;
        continue;
      }
      const e =
        d +
        7 * wave(x / 230, y / 230) +
        3 * wave(x / 61 + 9, y / 61 + 9) +
        1.3 * wave(x / 17 + 5, y / 17 + 5);
      const core = 1 - smooth(-1.6, 1.6, e);
      const halo =
        0.3 * (1 - smooth(0, HALO, e)) * (0.6 + 0.4 * grain(x / 37, y / 37));
      alpha[i] = Math.round(255 * Math.max(core, halo));
    }
  return { alpha, outside };
}

/**
 * El recorte original deja un filo claro semitransparente alrededor de las
 * figuras. Se corrige en dos pasos: el color de los píxeles opacos (la línea de
 * tinta) se extiende hacia fuera, y el alfa más tenue se descarta.
 */
async function cleanEdges(file) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H)
    throw new Error(`${file}: se esperaba un lienzo de ${W}×${H}.`);
  const SOLID = 250; // desde aquí el color es de fiar
  const REACH = 10; // píxeles que se extiende el color hacia fuera
  const FLOOR = 40; // alfa por debajo del cual el píxel se vuelve transparente
  const known = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) known[i] = data[i * 4 + 3] >= SOLID ? 1 : 0;

  const queued = new Uint8Array(W * H);
  let frontier = [];
  const enqueueAround = (i, into) => {
    const x = i % W;
    const y = (i - x) / W;
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (known[j] || queued[j]) continue;
      queued[j] = 1;
      into.push(j);
    }
  };
  for (let i = 0; i < W * H; i++) if (known[i]) enqueueAround(i, frontier);

  for (let ring = 0; ring < REACH && frontier.length; ring++) {
    const colors = new Float32Array(frontier.length * 3);
    frontier.forEach((i, k) => {
      const x = i % W;
      const y = (i - x) / W;
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (!known[j]) continue;
          r += data[j * 4];
          g += data[j * 4 + 1];
          b += data[j * 4 + 2];
          n++;
        }
      colors[k * 3] = r / n;
      colors[k * 3 + 1] = g / n;
      colors[k * 3 + 2] = b / n;
    });
    const next = [];
    frontier.forEach((i, k) => {
      data[i * 4] = colors[k * 3];
      data[i * 4 + 1] = colors[k * 3 + 1];
      data[i * 4 + 2] = colors[k * 3 + 2];
    });
    for (const i of frontier) known[i] = 1;
    for (const i of frontier) enqueueAround(i, next);
    frontier = next;
  }

  let dropped = 0;
  for (let i = 0; i < W * H; i++) {
    const a = data[i * 4 + 3];
    const cleaned =
      a <= FLOOR ? 0 : Math.round(((a - FLOOR) * 255) / (255 - FLOOR));
    if (a && !cleaned) dropped++;
    data[i * 4 + 3] = cleaned;
    // Lo que no se ve y queda lejos del borde va en negro: comprime mejor.
    if (!cleaned && !known[i])
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 0;
  }
  return { data, dropped };
}

/** Aplica el marco a una capa RGBA; lo que queda lejos y oculto se aplana. */
function framed(layer, { alpha, outside }) {
  const data = Buffer.from(layer);
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    data[o + 3] = Math.round((data[o + 3] * alpha[i]) / 255);
    if (outside[i]) {
      data[o] = PAPER[0];
      data[o + 1] = PAPER[1];
      data[o + 2] = PAPER[2];
    }
  }
  return data;
}

const front = await cleanEdges(source("layer-fg.png"));
const back = await sharp(source("layer-bg.jpg"))
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
if (back.info.width !== W || back.info.height !== H)
  throw new Error(`layer-bg.jpg: se esperaba un lienzo de ${W}×${H}.`);
await mkdir(target(""), { recursive: true });
// Las versiones anteriores sobran: su nombre ya no coincide con el contenido.
for (const old of await readdir(target("")))
  if (/^(bg|fg)-[md]\.[0-9a-f]+\.(avif|webp)$/.test(old)) await rm(target(old));

const report = [];
const urls = {};
for (const { id, width, crop, frame } of VARIANTS) {
  for (const [layer, pixels] of [
    ["bg", back.data],
    ["fg", front.data],
  ]) {
    const data = framed(pixels, wash({ ...frame, bottom: BELOW[layer] }));
    // Una capa sin borde ni huecos dentro de su recorte va sin transparencia:
    // pesa menos y el navegador no tiene que mezclarla con lo que hay detrás.
    const area = crop ?? { left: 0, top: 0, width: W, height: H };
    let opaque = true;
    for (let y = area.top; opaque && y < area.top + area.height; y++)
      for (let x = area.left; opaque && x < area.left + area.width; x++)
        opaque = data[(y * W + x) * 4 + 3] === 255;
    const shaped = () => {
      const image = sharp(data, { raw: { width: W, height: H, channels: 4 } });
      const cut = (crop ? image.extract(crop) : image).resize({ width });
      return opaque ? cut.removeAlpha() : cut;
    };
    for (const [format, options] of [
      ["avif", AVIF],
      ["webp", WEBP],
    ]) {
      const buffer = await shaped()[format](options).toBuffer();
      const print = createHash("sha256").update(buffer).digest("hex");
      const name = `${layer}-${id}.${print.slice(0, 10)}.${format}`;
      await writeFile(target(name), buffer);
      urls[`${layer}-${id}.${format}`] = "/intro/" + name;
      report.push({
        archivo: name,
        KiB: Number((buffer.length / 1024).toFixed(1)),
      });
    }
  }
}

const pair = (name) => `{
      avif: "${urls[name + ".avif"]}",
      webp: "${urls[name + ".webp"]}",
    }`;
await writeFile(
  generated("layers.ts"),
  `// Las dos capas de la escena, en AVIF y en WebP: \`tall\` es la mitad central,
// para teléfonos en vertical; \`wide\`, la postal entera. Los archivos están en
// public/intro, con la huella de su contenido en el nombre.
// Lo genera scripts/intro-assets.mjs; no se edita a mano.
export const layers = {
  far: {
    tall: ${pair("bg-m")},
    wide: ${pair("bg-d")},
  },
  near: {
    tall: ${pair("fg-m")},
    wide: ${pair("fg-d")},
  },
};
`,
);

// La hoja de papel es el negativo del marco: opaca donde la acuarela termina.
// Solo hace falta la franja del borde; por debajo, intro.css la da por opaca.
const stripTop = Math.round(FRAME.bottom * H) - SHEET.above;
const stripHeight = SHEET.above + SHEET.below;
const postcard = wash(FRAME).alpha;
const strip = Buffer.alloc(W * stripHeight * 4);
for (let y = 0; y < stripHeight; y++)
  for (let x = 0; x < W; x++)
    strip[(y * W + x) * 4 + 3] = 255 - postcard[(stripTop + y) * W + x];
const mask = await sharp(strip, {
  raw: { width: W, height: stripHeight, channels: 4 },
})
  .resize({ width: 1920 })
  .webp({ quality: 1, alphaQuality: 70, effort: 6 })
  .toBuffer();
await writeFile(
  generated("sheet.ts"),
  `// Borde de acuarela de la hoja de papel que tapa la escena por debajo del
// ${FRAME.bottom * 100} % del lienzo. \`top\` y \`height\` son fracciones del alto del lienzo;
// \`mask\` es la franja del borde, a todo el ancho.
// Lo genera scripts/intro-assets.mjs; no se edita a mano.
export const sheet = {
  top: ${(stripTop / H).toFixed(4)},
  height: ${(stripHeight / H).toFixed(4)},
  mask: "data:image/webp;base64,${mask.toString("base64")}",
};
`,
);
report.push({
  archivo: "sheet.ts (borde de la hoja)",
  KiB: Number((mask.length / 1024).toFixed(1)),
});

console.log(
  `Filo descartado en layer-fg: ${front.dropped} píxeles con alfa ≤ 40.`,
);
console.table(report);
