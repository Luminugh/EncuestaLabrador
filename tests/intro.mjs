// Pruebas de la presentación de entrada (app/intro) en un navegador real.
//
//   npm run e2e:intro                                 contra `npm run dev`
//   BASE_URL=http://localhost:3260 npm run e2e:intro  contra otro servidor
//
// Comprueba el recorrido completo en teléfono y escritorio con red 4G emulada,
// el encuadre en varios tamaños y las salidas: saltar, movimiento reducido,
// imágenes lentas o rotas, sin JavaScript y sin guion. Deja las capturas de
// los momentos clave en .local/intro/.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  introReport as report,
  openPage,
  smoothness,
  vitals,
  watchIntro as watch,
} from "./metrics.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3245";
const SHOTS = fileURLToPath(new URL("../.local/intro/", import.meta.url));
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const LAYER = /\/(bg|fg)-[md]\.[^/]+\.(avif|webp)$/;

// Lo que ocupan el chico y el perro en el lienzo original (2688 × 1512) y la
// línea donde empieza el papel. Son medidas del dibujo, no de la página.
const PAIR = { left: 0.3631, right: 0.67, top: 0.261 };
const PAPER_LINE = 0.84;

/** Deja en pausa cada animación de la intro al crearse, para situarla a mano. */
function freeze() {
  window.__frozen = [];
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (frames, timing) {
    const animation = animate.call(this, frames, timing);
    if (timing && String(timing.id).startsWith("intro")) {
      animation.pause();
      window.__frozen.push(animation);
    }
    return animation;
  };
}

const seek = (page, ms) =>
  page.evaluate(async (ms) => {
    for (const animation of window.__frozen) animation.currentTime = ms;
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
  }, ms);

const state = (page, value) =>
  page.waitForSelector(`#intro[data-state="${value}"]`, {
    state: "attached",
    timeout: 20000,
  });

/** La encuesta responde: se puede contestar la primera pregunta y avanzar. */
async function answers(page) {
  await page.getByRole("radio", { name: "Rosa" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByText("Pregunta 02 de", { exact: false }).waitFor();
}

/** Color de unos puntos de una captura (posiciones de 0 a 1), leído en la página. */
const colors = (page, png, points) =>
  page.evaluate(
    async ({ src, points }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const pen = canvas.getContext("2d");
      pen.drawImage(img, 0, 0);
      return points.map(([x, y]) =>
        Array.from(
          pen
            .getImageData(
              Math.round(x * (canvas.width - 1)),
              Math.round(y * (canvas.height - 1)),
              1,
              1,
            )
            .data.slice(0, 3),
        ),
      );
    },
    { src: "data:image/png;base64," + png.toString("base64"), points },
  );

// Lo que tiene que verse en dos momentos, por puntos de la captura: el chico
// y el perro al pasar la cámara entre ellos, y Florencia de lado a lado
// después. Las medidas del DOM no ven un plano mal dibujado; los píxeles sí.
const PAIR_AT = {
  "390x844": { boy: [0.25, 0.55], dog: [0.78, 0.6] },
  "1440x900": { boy: [0.45, 0.7], dog: [0.57, 0.75] },
};
const CITY_AT = [
  [0.03, 0.3],
  [0.97, 0.3],
  [0.03, 0.62],
  [0.97, 0.62],
  [0.1, 0.99],
  [0.5, 0.99],
  [0.9, 0.99],
];
const paper = ([r, g, b]) => r > 232 && g > 228 && b > 218;

async function drawn(page, label, moment, png) {
  if (moment === "2-zoom") {
    const { boy, dog } = PAIR_AT[label];
    const [hoodie, fur] = await colors(page, png, [boy, dog]);
    assert(
      hoodie[0] + hoodie[1] + hoodie[2] < 180,
      `${label} ${moment}: falta el chico (${hoodie})`,
    );
    assert(!paper(fur), `${label} ${moment}: falta el perro (${fur})`);
  }
  if (moment === "3-florencia")
    for (const color of await colors(page, png, CITY_AT))
      assert(
        !paper(color),
        `${label} ${moment}: Florencia no llena el encuadre (${color})`,
      );
}

/**
 * Florencia en el instante en que están detenidas las animaciones: cuánto
 * papel asoma por cada borde (izquierda, arriba, derecha, abajo; ≤ 0 es que lo
 * pintado lo tapa), el aire del campanario y de la cúpula con los lados, y su
 * tamaño. Usa las medidas del dibujo que declara intro.css.
 */
const city = (page) =>
  page.evaluate(() => {
    const root = document.getElementById("intro");
    const look = getComputedStyle(root);
    const list = (name) =>
      look.getPropertyValue(name).trim().split(/\s+/).map(Number);
    const paint = list("--paint");
    const keep = list("--keep");
    const view = root.getBoundingClientRect();
    const far = document.querySelector(".intro-far");
    const box = far.getBoundingClientRect();
    const x = (f) => box.left + f * box.width - view.left;
    const y = (f) => box.top + f * box.height - view.top;
    return {
      bare: [
        x(paint[0]),
        y(paint[1]),
        view.width - x(paint[2]),
        view.height - y(paint[3]),
      ],
      air: [x(keep[0]), view.width - x(keep[1])],
      scale: box.width / far.offsetWidth,
    };
  });

const results = [];
const ok = (name, detail = "") => {
  results.push(name);
  console.log("ok  " + name + (detail ? "  ·  " + detail : ""));
};

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-proxy-server"],
});
await mkdir(SHOTS, { recursive: true });
try {
  // 1. Recorrido completo, a velocidad real y con 4G emulada.
  for (const [label, viewport] of [
    ["390x844", PHONE],
    ["1440x900", DESKTOP],
  ]) {
    const { context, page } = await openPage(browser, {
      viewport,
      network: "4g",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.addInitScript(watch);
    await page.goto(BASE);
    await state(page, "done");
    await page.waitForFunction(
      () => !document.getAnimations().some((a) => a.id.startsWith("intro")),
    );
    const run = await report(page);
    const { marks, watch: seen } = run;
    assert.equal(run.end, "played", "la presentación llega hasta el final");
    assert.deepEqual(seen.states.slice(-3), ["loading", "playing", "done"]);
    assert.deepEqual(seen.exposed, [], "la encuesta no asoma antes de tiempo");
    assert(
      seen.faded >= seen.reveal,
      "la capa no se aclara antes de descubrir la encuesta",
    );
    // De lo primero que se mueve a lo último que se asienta.
    const total = seen.motion - seen.began;
    assert(
      total >= 1800 && total <= 2500,
      `duración fuera de 1,8–2,5 s: ${Math.round(total)} ms`,
    );
    assert.equal(
      seen.sizes.length,
      1,
      `el documento cambia de tamaño durante la presentación: ${seen.sizes}`,
    );
    const free = marks.end - seen.began;
    const smooth = smoothness(seen.frames);
    const { cls } = await vitals(page);
    assert(cls < 0.01, `desplazamiento de diseño: ${cls}`);
    assert.deepEqual(errors, [], "sin errores en la consola");
    assert(
      await page
        .evaluate(
          () => getComputedStyle(document.getElementById("intro")).display,
        )
        .then((display) => display === "none"),
    );
    await answers(page);
    ok(
      `recorrido ${label} con 4G`,
      `${Math.round(total)} ms de animación, encuesta libre a los ${Math.round(free)} ms, CLS ${cls}, hilo principal a ${smooth.fps} de 60 fps (peor fotograma ${smooth.worst} ms)`,
    );
    await context.close();
  }

  // 2. Momentos clave, con las animaciones detenidas en un instante fijo.
  for (const [label, viewport] of [
    ["390x844", PHONE],
    ["1440x900", DESKTOP],
  ]) {
    const { context, page } = await openPage(browser, { viewport });
    await page.addInitScript(freeze);
    await page.goto(BASE);
    await state(page, "playing");
    const total = await page.evaluate(() =>
      Math.max(
        ...window.__frozen.map((a) => a.effect.getComputedTiming().endTime),
      ),
    );
    for (const [moment, ms] of [
      ["1-inicio", 320],
      ["2-zoom", 1250],
      ["3-florencia", 1650],
      ["4-entrada", 2050],
      ["5-encuesta", total],
    ]) {
      await seek(page, ms);
      const png = await page.screenshot({
        path: `${SHOTS}${label}-${moment}.png`,
      });
      await drawn(page, label, moment, png);
    }
    ok(`capturas ${label}`, SHOTS);
    await context.close();
  }

  // 3. Encuadre en reposo: ni el chico ni el perro se recortan, y el rótulo cabe.
  //    Teléfonos, tres pantallas casi cuadradas (una tableta en vertical con la
  //    barra del navegador, una ventana cuadrada y otra algo más ancha que alta)
  //    y un escritorio.
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [360, 800],
    [390, 844],
    [412, 915],
    [430, 932],
    [768, 954],
    [800, 800],
    [1000, 900],
    [1440, 900],
  ]) {
    const { context, page } = await openPage(browser, {
      viewport: { width, height },
    });
    await page.addInitScript(freeze);
    await page.goto(BASE);
    await state(page, "playing");
    await seek(page, 320);
    const box = await page.evaluate(() => {
      const rect = (selector) => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      const img = document.querySelector(".intro-near img");
      const plane = rect(".intro-near");
      return {
        plane,
        mark: rect(".intro-mark"),
        skip: rect(".intro-skip"),
        loaded: img.complete && img.naturalWidth > 0,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    const x = (f) => box.plane.left + f * (box.plane.right - box.plane.left);
    const y = (f) => box.plane.top + f * (box.plane.bottom - box.plane.top);
    assert(box.loaded, "la capa de las figuras está cargada");
    assert(x(PAIR.left) >= 8, `${width}×${height}: el chico se recorta`);
    assert(
      x(PAIR.right) <= width - 8,
      `${width}×${height}: el perro se recorta`,
    );
    assert(y(PAIR.top) >= 8, `${width}×${height}: la cabeza se recorta`);
    assert(box.mark.top >= y(PAPER_LINE) + 8, "el rótulo va bajo el dibujo");
    assert(box.mark.bottom <= height - 12, "el rótulo cabe en el papel");
    assert(box.mark.left >= 12 && box.mark.right <= width - 12);
    assert(
      box.skip.bottom < box.mark.top || box.skip.left > box.mark.right,
      "«Saltar» no pisa el rótulo",
    );
    assert(!box.overflow, "sin desborde horizontal");
    // Desde que las figuras empiezan a desvanecerse hasta que Florencia se
    // disuelve, lo pintado tapa la pantalla: en un teléfono alto el dibujo es
    // más bajo que la pantalla y tiene que acercarse más.
    const size = `${width}×${height}`;
    const pass = await page.evaluate(() => {
      const timing = (id) =>
        window.__frozen.find((a) => a.id === id).effect.getComputedTiming();
      const fade = timing("intro-pass");
      return {
        from: fade.delay,
        to: fade.delay + fade.duration,
        end: timing("intro-dissolve").endTime,
      };
    });
    await seek(page, pass.from);
    const then = await city(page);
    assert(
      Math.max(...then.bare) <= 0,
      `${size}: asoma papel tras las figuras (${then.bare.map(Math.round)})`,
    );
    await seek(page, pass.to);
    for (const color of await colors(page, await page.screenshot(), [
      [0.1, 0.995],
      [0.5, 0.995],
      [0.9, 0.995],
    ]))
      assert(!paper(color), `${size}: Florencia no llega al pie (${color})`);
    await seek(page, pass.end);
    const last = await city(page);
    assert(Math.max(...last.bare) <= 0, `${size}: asoma papel al final`);
    assert(
      Math.min(...last.air) >= 0,
      `${size}: el campanario o la cúpula se salen (${last.air.map(Math.round)})`,
    );
    ok(
      `encuadre ${size}`,
      `márgenes ${Math.round(x(PAIR.left))} y ${Math.round(width - x(PAIR.right))} px; Florencia llena la pantalla a ×${then.scale.toFixed(2)} y termina a ×${last.scale.toFixed(2)}`,
    );
    await context.close();
  }

  // 4. Saltar: con el botón, tocando la escena y con el teclado. Quien tenía
  //    el foco en «Saltar» lo recibe en el título de la pregunta.
  for (const [how, act, focus] of [
    [
      "el botón",
      (page) => page.getByRole("button", { name: "Saltar" }).click(),
      "title",
    ],
    ["un toque", (page) => page.touchscreen.tap(120, 300), ""],
    ["Escape", (page) => page.keyboard.press("Escape"), ""],
    ["el tabulador", (page) => page.keyboard.press("Tab"), "title"],
  ]) {
    const { context, page } = await openPage(browser, { viewport: PHONE });
    await page.addInitScript(watch);
    await page.goto(BASE);
    await state(page, "playing");
    await page.waitForTimeout(500);
    const pressed = await page.evaluate(() => performance.now());
    await act(page);
    await state(page, "done");
    const { marks, end } = await report(page);
    assert.equal(end, "skipped");
    assert(
      marks.end - pressed < 450,
      `saltar tarda ${Math.round(marks.end - pressed)} ms`,
    );
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      focus,
      `saltar con ${how}: el foco queda en su sitio`,
    );
    await answers(page);
    ok(`saltar con ${how}`, `${Math.round(marks.end - pressed)} ms`);
    await context.close();
  }

  //    «Saltar» se retira antes que la escena, con y sin movimiento: desde
  //    entonces ni se toca ni recibe el foco.
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const { context, page } = await openPage(browser, {
      viewport: PHONE,
      reducedMotion,
    });
    await page.goto(BASE);
    await state(page, "playing");
    const retired = await page.waitForFunction(() => {
      const chip = document.querySelector(".intro-skip");
      if (!chip || getComputedStyle(chip).visibility !== "hidden") return false;
      const box = chip.getBoundingClientRect();
      chip.focus();
      return {
        state: document.getElementById("intro").dataset.state,
        touched:
          document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          ) === chip,
        focused: document.activeElement === chip,
      };
    });
    assert.deepEqual(
      await retired.jsonValue(),
      { state: "playing", touched: false, focused: false },
      `«Saltar» sigue ahí tras desvanecerse (${reducedMotion})`,
    );
    await state(page, "done");
    await answers(page);
    await context.close();
  }
  ok("«Saltar» se retira antes que la escena");

  // 5. Movimiento reducido: postal quieta y fundido, sin desplazamientos.
  {
    const { context, page } = await openPage(browser, {
      viewport: PHONE,
      reducedMotion: "reduce",
    });
    await page.addInitScript(watch);
    await page.addInitScript(() => {
      window.__moved = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, timing) {
        if (frames.some((frame) => "transform" in frame))
          window.__moved.push(timing.id);
        return animate.call(this, frames, timing);
      };
    });
    await page.goto(BASE);
    await state(page, "playing");
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}390x844-movimiento-reducido.png` });
    await state(page, "done");
    const { marks, end } = await report(page);
    assert.equal(end, "played");
    assert.deepEqual(await page.evaluate(() => window.__moved), []);
    assert(marks.end - marks.start < 1800);
    await answers(page);
    await context.close();
    // Cuando asoma la encuesta ya no quedan ni la postal ni «Saltar».
    const still = await openPage(browser, {
      viewport: PHONE,
      reducedMotion: "reduce",
    });
    await still.page.addInitScript(freeze);
    await still.page.goto(BASE);
    await state(still.page, "playing");
    await seek(
      still.page,
      await still.page.evaluate(() =>
        Math.min(
          ...window.__frozen
            .filter((a) => a.id === "intro-page")
            .map((a) => a.effect.getComputedTiming().delay),
        ),
      ),
    );
    assert.deepEqual(
      await still.page.evaluate(() =>
        [".intro-skip", ".intro-mark", ".intro-veil"].map((selector) =>
          Number(getComputedStyle(document.querySelector(selector)).opacity),
        ),
      ),
      [0, 0, 1],
      "movimiento reducido: la postal o «Saltar» siguen a la vista",
    );
    await still.context.close();
    ok("movimiento reducido", `${Math.round(marks.end - marks.start)} ms`);
  }

  // 6. Imágenes que no llegan a tiempo, o que fallan: se entra a la encuesta.
  for (const [how, expected, handle] of [
    [
      "lentas",
      "slow",
      async (route) => {
        await new Promise((done) => setTimeout(done, 6000));
        await route.continue().catch(() => {});
      },
    ],
    ["rotas", "broken", (route) => route.abort()],
  ]) {
    const { context, page } = await openPage(browser, { viewport: PHONE });
    await page.addInitScript(watch);
    await page.route(LAYER, handle);
    await page.goto(BASE, { waitUntil: "commit" });
    if (how === "lentas") {
      // Mientras espera se ven el papel, el rótulo y «Saltar», que responde.
      await state(page, "loading");
      await page.waitForTimeout(800);
      const png = await page.screenshot({
        path: `${SHOTS}390x844-0-espera.png`,
      });
      const waiting = await page.evaluate(() => {
        const chip = document
          .querySelector(".intro-skip")
          .getBoundingClientRect();
        const mark = document
          .querySelector(".intro-mark")
          .getBoundingClientRect();
        return {
          state: document.getElementById("intro").dataset.state,
          chip:
            document.elementFromPoint(
              chip.left + chip.width / 2,
              chip.top + chip.height / 2,
            ).className === "intro-skip",
          mark: [mark.left, mark.top, mark.width, mark.height],
        };
      });
      assert.equal(waiting.state, "loading");
      assert(waiting.chip, "esperando: «Saltar» no se puede tocar");
      for (const color of await colors(page, png, [
        [0.5, 0.3],
        [0.2, 0.55],
        [0.8, 0.6],
      ]))
        assert(paper(color), `esperando: asoma la escena a medias (${color})`);
      // El rótulo está dibujado: dentro de su caja hay tinta.
      const [left, top, width, height] = waiting.mark;
      const ink = [];
      for (let i = 0; i < 60; i++)
        for (let j = 0; j < 8; j++)
          ink.push([
            (left + ((i + 0.5) / 60) * width) / PHONE.width,
            (top + ((j + 0.5) / 8) * height) / PHONE.height,
          ]);
      const dark = (await colors(page, png, ink)).filter(
        ([r, g, b]) => r + g + b < 300,
      ).length;
      assert(dark > 20, `esperando: no se ve el rótulo (${dark} puntos)`);
    }
    await state(page, "done");
    const { marks, end, watch: seen } = await report(page);
    assert.equal(end, expected);
    assert.deepEqual(seen.exposed, []);
    await answers(page);
    ok(`imágenes ${how}`, `encuesta libre a los ${Math.round(marks.end)} ms`);
    await context.close();
  }

  // 7. Sin JavaScript no hay capa; sin el guion, se retira sola.
  {
    const { context, page } = await openPage(browser, {
      viewport: PHONE,
      javaScriptEnabled: false,
    });
    await page.goto(BASE);
    assert(!(await page.locator("#intro").isVisible()));
    assert(await page.locator("h1").first().isVisible());
    ok("sin JavaScript");
    await context.close();
  }
  {
    // El guion de la intro muere en su primera línea; el resto de la página no.
    const { context, page } = await openPage(browser, { viewport: PHONE });
    await page.addInitScript(() => {
      const find = Document.prototype.getElementById;
      Document.prototype.getElementById = function (id) {
        if (id !== "intro") return find.call(this, id);
        Document.prototype.getElementById = find;
        throw new Error("guion roto (simulado)");
      };
    });
    const started = Date.now();
    await page.goto(BASE);
    assert.equal(
      await page.locator("#intro").getAttribute("data-state"),
      "idle",
    );
    assert(await page.locator("#intro").isVisible());
    await page.locator("#intro").waitFor({ state: "hidden", timeout: 12000 });
    const waited = Date.now() - started;
    await answers(page);
    ok("guion roto: la capa se retira sola", `a los ${waited} ms`);
    await context.close();
  }

  // 8. Motor de Safari (WebKit), sin emulación de red.
  {
    const safari = await webkit.launch().catch(() => null);
    if (!safari) console.log("--  WebKit no está instalado: sin probar");
    else {
      try {
        const context = await safari.newContext({
          viewport: PHONE,
          deviceScaleFactor: 3,
          hasTouch: true,
        });
        const page = await context.newPage();
        const errors = [];
        const listen = (page) => {
          page.on("pageerror", (error) => errors.push(error.message));
          page.on(
            "console",
            (m) => m.type() === "error" && errors.push(m.text()),
          );
        };
        listen(page);
        await page.addInitScript(watch);
        await page.goto(BASE);
        await state(page, "done");
        await page.waitForFunction(
          () => !document.getAnimations().some((a) => a.id.startsWith("intro")),
        );
        const { marks, end, watch: seen } = await report(page);
        assert.equal(end, "played");
        assert.deepEqual(seen.exposed, []);
        assert.deepEqual(errors, []);
        const total = seen.motion - seen.began;
        assert(
          total >= 1800 && total <= 2500,
          `WebKit: ${Math.round(total)} ms`,
        );
        await answers(page);
        await context.close();

        const still = await safari.newContext({
          viewport: PHONE,
          deviceScaleFactor: 3,
          hasTouch: true,
        });
        const frozen = await still.newPage();
        listen(frozen);
        await frozen.addInitScript(freeze);
        await frozen.goto(BASE);
        await state(frozen, "playing");
        for (const [moment, ms] of [
          ["1-inicio", 320],
          ["2-zoom", 1250],
          ["3-florencia", 1650],
        ]) {
          await seek(frozen, ms);
          const png = await frozen.screenshot({
            path: `${SHOTS}webkit-390x844-${moment}.png`,
          });
          await drawn(frozen, "390x844", moment, png);
        }
        assert.deepEqual(errors, [], "WebKit: sin errores en la consola");
        ok("WebKit 390x844", `${Math.round(total)} ms de animación`);
      } finally {
        await safari.close();
      }
    }
  }
  console.log(
    `\n${results.length} comprobaciones correctas. Capturas en ${SHOTS}`,
  );
} finally {
  await browser.close();
}
