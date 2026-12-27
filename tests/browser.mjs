// Pruebas de la encuesta en un navegador real, contra `npm run dev`.
//
//   npm run e2e
//
// Cada recorrido va en su propio contexto y todos corren a la vez. Las
// respuestas que se guardan en .local/ se borran al terminar.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile, unlink } from "node:fs/promises";

const BASE = process.env.BASE_URL ?? "http://localhost:3245";
const API = BASE + "/api/respuestas";
const PHONE = { width: 390, height: 844 };
const NAMES = ["Gianpiere", "Walter", "Jota", "José", "Marco", "Rosa"];
const UNKNOWN = "No sé su nombre";
const saved = new Set();

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-proxy-server"],
});

/** Abre la encuesta, ya sin la presentación de entrada, con sus atajos. */
async function visit(viewport = PHONE, prepare) {
  const touch = viewport.width < 600;
  const context = await browser.newContext({
    viewport,
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("request", (request) => {
    if (request.url() === API) saved.add(request.postDataJSON().id);
  });
  await prepare?.(page);
  await page.goto(BASE, { timeout: 30000, waitUntil: "commit" });
  await page.waitForSelector('#intro[data-state="done"]', {
    state: "attached",
    timeout: 20000,
  });
  const radio = (name) => page.getByRole("radio", { name, exact: true });
  const submit = page.locator('button[type="submit"]');
  const at = (n) =>
    page
      .getByText(`Pregunta ${String(n).padStart(2, "0")} de 15`, {
        exact: false,
      })
      .waitFor();
  /** React ya atiende el formulario. */
  const ready = () =>
    page.waitForFunction(
      () =>
        Object.keys(document.querySelector("form") ?? {}).some((key) =>
          key.startsWith("__react"),
        ),
      null,
      { timeout: 20000 },
    );
  if (!prepare) await ready();
  return {
    context,
    page,
    ready,
    radio,
    submit,
    at,
    choose: (name) => (touch ? radio(name).tap() : radio(name).click()),
    next: () => page.getByRole("button", { name: "Continuar" }).click(),
    back: () => page.getByRole("button", { name: "Atrás" }).click(),
    /** El título completo y la parte que va en cursiva. */
    async title(text, italic) {
      await page.getByRole("heading", { name: text, exact: true }).waitFor();
      assert.equal(await page.locator("h1").textContent(), text);
      assert.equal(await page.locator("h1 em").textContent(), italic);
      assert(
        await page.getByRole("group", { name: text, exact: true }).isVisible(),
      );
    },
    checked: () =>
      page.evaluate(
        () => document.querySelector("input:checked")?.value ?? null,
      ),
  };
}

/** Contesta de la 5 a la 14: notas de 4, la primera opción y el orden mostrado. */
async function rest({ page, at, next }) {
  let ranked;
  for (let n = 5; n <= 14; n++) {
    await at(n);
    if (await page.locator(".tile").count()) {
      ranked = await page.locator(".tile span:last-child").allTextContents();
      for (let i = 0; i < 4; i++) await page.locator(".tile").nth(i).click();
    } else if (await page.locator(".scale").count())
      await page.getByRole("radio", { name: "4", exact: true }).click();
    else await page.getByRole("radio").first().click();
    await next();
  }
  await at(15);
  return {
    espera_servicio: 4,
    pedido: "Sí, a la primera",
    sabor: 4,
    temperatura: 4,
    carta: 4,
    ambiente: 4,
    limpieza: 4,
    precio: 4,
    valorado: ranked,
    volver: "Sí, seguro",
  };
}

/** Envía, comprueba lo que quedó guardado y devuelve el cuerpo enviado. */
async function send({ page }, expected) {
  const sent = page.waitForRequest(API);
  await page.getByRole("button", { name: "Enviar opinión" }).click();
  await page.getByText("¡Muchas gracias!").waitFor();
  const body = (await sent).postDataJSON();
  assert.deepEqual(body.answers, expected);
  const file = JSON.parse(await readFile(`.local/${body.id}.json`, "utf8"));
  assert.deepEqual(file.answers, expected);
  return body;
}

const flows = {
  // Con el dedo, de principio a fin, y luego la API con lo mismo que se envió.
  async "recorrido con nombre y API"() {
    const v = await visit();
    const { page, choose, next, back, at, title } = v;
    await at(1);
    assert.deepEqual(await page.locator(".name").allTextContents(), [
      ...NAMES,
      UNKNOWN,
    ]);
    await page.getByText("Toca su nombre", { exact: true }).waitFor();
    for (const text of ["Opcional", "Omitir", "Quitar selección"])
      assert.equal(await page.getByText(text).count(), 0, text);
    // Sin elegir no se avanza.
    await next();
    assert.equal(await page.locator("input:invalid").count(), 7);
    await at(1);
    await choose("Rosa");
    assert.equal(await page.getByText("Quitar selección").count(), 0);
    await next();
    await title("La amabilidad de Rosa", "Rosa");
    await next();
    assert.equal(await page.locator("input:invalid").count(), 5);
    await choose("5");
    await next();
    await title("La rapidez de Rosa al tomar tu pedido", "Rosa");
    await choose("3");
    await next();
    await title("¿Estuvo Rosa pendiente de tu mesa?", "Rosa");
    await choose("Solo a ratos");
    await next();
    await at(5);
    await back();
    assert.equal(await v.checked(), "Solo a ratos");
    await next();
    const answers = await rest(v);
    // La última es opcional; un fallo de red deja reintentar con el mismo id.
    await page.getByText("Opcional", { exact: false }).waitFor();
    await page.locator("textarea").fill("prueba");
    const first = page.waitForRequest(API);
    await page.route(API, (route) => route.abort(), { times: 1 });
    await v.submit.click();
    await page.getByText("No pudimos confirmar el envío.").waitFor();
    const { id } = (await first).postDataJSON();
    // Si la encuesta cambió mientras tanto, se avisa.
    await page.route(API, (route) => route.fulfill({ status: 409 }), {
      times: 1,
    });
    await v.submit.click();
    await page.getByText("La encuesta cambió o se cerró.").waitFor();
    const data = await send(v, {
      mozo: "Rosa",
      amabilidad: 5,
      espera_pedido: 3,
      pendiente: "Solo a ratos",
      ...answers,
      comentario: "prueba",
    });
    assert.equal(data.id, id);

    const post = async (change, top) =>
      (
        await page.request.post(API, {
          data: { ...data, ...top, answers: { ...data.answers, ...change } },
        })
      ).status();
    const { valorado } = data.answers;
    assert.equal(await post(), 200);
    assert.equal(await post({ mozo: "Pedro" }), 400);
    assert.equal(await post({ mozo: UNKNOWN }), 400);
    assert.equal(await post({ mozo: "" }), 400);
    assert.equal(await post({ pedido: "no" }), 400);
    assert.equal(await post({ valorado: valorado.slice(1) }), 400);
    assert.equal(
      await post({ valorado: [...valorado.slice(1), valorado[1]] }),
      400,
    );
    assert.equal(await post({}, { revision: 0 }), 409);
    // Las opcionales pueden faltar; una obligatoria, no.
    assert.equal(await post({ mozo: undefined, comentario: undefined }), 200);
    assert.equal(await post({ amabilidad: undefined }), 400);
    await v.context.close();
  },

  // Solo teclado y sin nombre: títulos neutros y `mozo` no se guarda.
  async "sin nombre, con teclado"() {
    const v = await visit({ width: 1440, height: 900 });
    const { page, title, at, back, next } = v;
    const { keyboard } = page;
    await page.locator("h1").focus();
    await keyboard.press("Tab");
    await keyboard.press("Space");
    assert.equal(await v.checked(), "Gianpiere");
    await keyboard.press("ArrowDown");
    assert.equal(await v.checked(), "Walter");
    await keyboard.press("ArrowUp");
    await keyboard.press("ArrowUp");
    assert(await v.radio(UNKNOWN).isChecked());
    await keyboard.press("Enter");
    await title("La amabilidad de quien te atendió", "quien te atendió");
    await back();
    assert(await v.radio(UNKNOWN).isChecked());
    await next();
    await v.choose("4");
    await next();
    await title(
      "La rapidez de quien te atendió al tomar tu pedido",
      "quien te atendió",
    );
    await v.choose("4");
    await next();
    await title(
      "¿Estuvo quien te atendió pendiente de tu mesa?",
      "quien te atendió",
    );
    await v.choose("Sí, todo el tiempo");
    await next();
    await at(5);
    await send(v, {
      amabilidad: 4,
      espera_pedido: 4,
      pendiente: "Sí, todo el tiempo",
      ...(await rest(v)),
    });
    await v.context.close();
  },

  // Si el servidor guardó pero la confirmación no llegó, ya no se corrige nada:
  // lo guardado es lo que se ve en pantalla. Tras un rechazo, sí se puede.
  async "envío sin confirmar"() {
    const v = await visit();
    const { page, choose, next, back, at } = v;
    await choose("José");
    for (const answer of ["4", "4", "Solo a ratos"]) {
      await next();
      await choose(answer);
    }
    await next();
    const answers = await rest(v);
    const submit = page.getByRole("button", { name: "Enviar opinión" });
    const failed = page.getByText("No pudimos confirmar el envío.");
    await page.route(API, (route) => route.fulfill({ status: 400 }), {
      times: 1,
    });
    await submit.click();
    await failed.waitFor();
    await back();
    await at(14);
    await next();
    await at(15);
    let stored;
    await page.route(
      API,
      async (route) => {
        stored = route.request().postDataJSON();
        assert((await route.fetch()).ok());
        await route.abort();
      },
      { times: 1 },
    );
    await submit.click();
    await failed.waitFor();
    assert.equal(await page.getByRole("button", { name: "Atrás" }).count(), 0);
    assert(await page.locator("textarea").isDisabled());
    const again = await send(v, {
      mozo: "José",
      amabilidad: 4,
      espera_pedido: 4,
      pendiente: "Solo a ratos",
      ...answers,
    });
    assert.deepEqual(again, stored);
    await v.context.close();
  },

  // Las notas de una persona no pasan a otra.
  async "cambiar de persona"() {
    const v = await visit();
    const { choose, next, back, title, at, checked } = v;
    /** Vuelve a la primera, marca los nombres en orden y avanza. */
    const swap = async (from, ...names) => {
      for (let n = from; n > 1; n--) {
        await back();
        await at(n - 1);
      }
      for (const name of names) await choose(name);
      await next();
      await at(2);
    };
    await choose("José");
    await next();
    await choose("2");
    await next();
    await choose("1");
    await next();
    await choose("Solo a ratos");
    await next();
    await at(5);
    await choose("5");
    // La misma persona, también tras tocar otra por error: se conserva.
    await swap(5, "José");
    assert.equal(await checked(), "2");
    await swap(2, "Jota", "José");
    await title("La amabilidad de José", "José");
    assert.equal(await checked(), "2");
    // Otra persona: se borran las tres ligadas y nada más.
    await swap(2, "Jota");
    await title("La amabilidad de Jota", "Jota");
    assert.equal(await checked(), null);
    await choose("4");
    await next();
    await at(3);
    assert.equal(await checked(), null);
    await choose("4");
    await next();
    await at(4);
    assert.equal(await checked(), null);
    await choose("Sí, todo el tiempo");
    await next();
    await at(5);
    assert.equal(await checked(), "5");
    // De un nombre a no saberlo, y al revés, también se borran.
    await swap(5, UNKNOWN);
    assert.equal(await checked(), null);
    await choose("3");
    await swap(2, "Marco");
    assert.equal(await checked(), null);
    await v.context.close();
  },

  // Con el JavaScript aún en camino, el nombre tocado no se pierde.
  async "elegir antes de que cargue el guion"() {
    let release;
    const gate = new Promise((done) => (release = done));
    const v = await visit(PHONE, (page) =>
      page.route(/\/_next\/static\/.*\.js/, async (route) => {
        await gate;
        await route.continue().catch(() => {});
      }),
    );
    await v.choose("José");
    // Continuar aún no responde, pero tampoco recarga la página.
    await v.next();
    await v.page.waitForTimeout(300);
    assert.equal(new URL(v.page.url()).search, "");
    release();
    await v.ready();
    assert.equal(await v.checked(), "José");
    await v.next();
    await v.title("La amabilidad de José", "José");
    await v.context.close();
  },

  // Jerarquía: no se avanza a medias y se conserva el orden tocado.
  async jerarquía() {
    const v = await visit({ width: 1440, height: 900 });
    const { page, choose, next, back, at } = v;
    await choose("Walter");
    await next();
    for (let n = 2; n <= 12; n++) {
      await at(n);
      if (await page.locator(".scale").count()) {
        await choose("4");
        await page.keyboard.press("ArrowRight");
        assert.equal(await v.checked(), "5");
      } else await page.getByRole("radio").first().click();
      await next();
    }
    await at(13);
    const tiles = page.locator(".tile");
    assert.equal(await tiles.count(), 4);
    await next();
    await page
      .getByText("Toca las opciones en orden para continuar.")
      .waitFor();
    await tiles.nth(3).click();
    await tiles.nth(1).click();
    await next();
    await page.getByText("Te falta ordenar 2 opciones.").waitFor();
    // Al quitar la primera, la siguiente sube a su puesto.
    await tiles.nth(3).click();
    assert.equal(await tiles.nth(1).locator(".place").textContent(), "1");
    await tiles.nth(0).focus();
    await page.keyboard.press("Enter");
    await tiles.nth(2).click();
    await tiles.nth(3).click();
    await next();
    await at(14);
    await back();
    await at(13);
    assert.deepEqual(await tiles.locator(".place").allTextContents(), [
      "2",
      "1",
      "3",
      "4",
    ]);
    await v.context.close();
  },
};

// Primera pantalla: sin desborde, con zonas de toque amplias, el botón a la
// vista y nada que cambie de sitio al elegir.
for (const [width, height] of [
  [320, 568],
  [360, 640],
  [390, 844],
  [430, 932],
  [1440, 900],
])
  flows[`primera pantalla ${width}×${height}`] = async () => {
    const v = await visit({ width, height });
    const measure = () =>
      v.page.evaluate(() => {
        const boxes = [
          ...document.querySelectorAll(".sheet label, .actions button"),
        ].map((el) => {
          const { left, top, width, height } = el.getBoundingClientRect();
          return [left, top, width, height].map(Math.round);
        });
        return {
          boxes,
          wide: document.documentElement.scrollWidth > innerWidth,
          spill: [...document.querySelectorAll(".name")].some(
            (el) => el.scrollWidth > el.clientWidth,
          ),
        };
      });
    const before = await measure();
    assert(!before.wide, "desborde horizontal");
    assert(!before.spill, "un nombre no cabe en su casilla");
    for (const [, , w, h] of before.boxes) assert(w >= 44 && h >= 44);
    const [, top, , tall] = before.boxes.at(-1);
    assert(top + tall <= height, `el botón queda a ${top + tall} px`);
    await v.choose("José");
    assert.deepEqual((await measure()).boxes, before.boxes);
    await v.context.close();
  };

try {
  const runs = await Promise.allSettled(
    Object.entries(flows).map(async ([name, run]) => {
      try {
        await run();
        console.log("ok  " + name);
      } catch (error) {
        console.error(`MAL ${name}\n`, error);
        throw error;
      }
    }),
  );
  if (runs.some((run) => run.status === "rejected")) process.exitCode = 1;
  else console.log("OK");
} finally {
  await browser.close();
  for (const id of saved) await unlink(`.local/${id}.json`).catch(() => {});
}
