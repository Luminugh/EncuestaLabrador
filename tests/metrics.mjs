// Mide una visita nueva (sin caché) con la red y la CPU emuladas por el protocolo
// de DevTools: peso transferido por tipo de recurso, LCP, CLS y primer pintado.
// Son medidas de laboratorio en Chrome de escritorio: sirven para comparar antes
// y después, no sustituyen a un teléfono real.
export const NETWORKS = {
  "4g": { down: 9e6, up: 1.5e6, latency: 170 },
  "4g-lenta": { down: 1.6e6, up: 750e3, latency: 150 },
};

export function describeNetwork(name) {
  const n = NETWORKS[name];
  if (!n) return "sin límite";
  const mbps = (bits) => (bits / 1e6).toLocaleString("es") + " Mbps";
  return `${name}: ${mbps(n.down)} de bajada, ${mbps(n.up)} de subida, ${n.latency} ms`;
}

/** Abre una página con el dispositivo, la red y la CPU pedidos; aún sin navegar. */
export async function openPage(browser, options = {}) {
  const {
    viewport = { width: 390, height: 844 },
    mobile = viewport.width < 600,
    network,
    cpu = 1,
    reducedMotion = "no-preference",
    javaScriptEnabled = true,
    recordVideo,
  } = options;
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: mobile ? 3 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion,
    javaScriptEnabled,
    recordVideo,
  });
  const page = await context.newPage();
  const resources = new Map();
  let cdp = null;
  // El protocolo de DevTools solo existe en Chromium; en WebKit se prueba sin emular.
  if (browser.browserType().name() === "chromium") {
    cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    if (NETWORKS[network]) {
      const n = NETWORKS[network];
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: n.latency,
        downloadThroughput: n.down / 8,
        uploadThroughput: n.up / 8,
      });
    }
    if (cpu > 1)
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    cdp.on("Network.responseReceived", ({ requestId, type, response }) =>
      resources.set(requestId, {
        url: response.url,
        type,
        status: response.status,
        bytes: 0,
      }),
    );
    cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
      const item = resources.get(requestId);
      if (item) item.bytes = encodedDataLength;
    });
  }
  await page.addInitScript(() => {
    const m = (window.__m = { lcp: null, cls: 0, shifts: [], paints: {} });
    const watch = (type, each) =>
      new PerformanceObserver((list) =>
        list.getEntries().forEach(each),
      ).observe({
        type,
        buffered: true,
      });
    try {
      watch("largest-contentful-paint", (e) => {
        const el = e.element;
        m.lcp = {
          ms: Math.round(e.startTime),
          size: e.size,
          element: el
            ? el.tagName.toLowerCase() +
              (el.id ? "#" + el.id : "") +
              (typeof el.className === "string" && el.className
                ? "." + el.className.split(" ")[0]
                : "")
            : "(retirado)",
          url: e.url ? e.url.split("/").pop().slice(0, 60) : "",
        };
      });
      watch("layout-shift", (e) => {
        if (e.hadRecentInput) return;
        m.cls += e.value;
        m.shifts.push({ ms: Math.round(e.startTime), value: e.value });
      });
      watch("paint", (e) => (m.paints[e.name] = Math.round(e.startTime)));
    } catch {
      /* Motores sin estas entradas (WebKit): se informa como no medido. */
    }
  });
  return { context, page, cdp, resources };
}

/** Resume lo transferido, agrupado como lo pide el informe. */
export function weigh(resources) {
  const groups = { html: 0, css: 0, js: 0, fuentes: 0, imagenes: 0, otros: 0 };
  const names = {
    Document: "html",
    Stylesheet: "css",
    Script: "js",
    Font: "fuentes",
    Image: "imagenes",
  };
  const list = [...resources.values()].filter((r) => r.status < 400);
  for (const r of list) groups[names[r.type] ?? "otros"] += r.bytes;
  const total = Object.values(groups).reduce((a, b) => a + b, 0);
  return { ...groups, total, requests: list.length, list };
}

export async function vitals(page) {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const m = window.__m ?? {};
    return {
      ttfb: nav ? Math.round(nav.responseStart) : null,
      fcp: m.paints?.["first-contentful-paint"] ?? null,
      lcp: m.lcp ?? null,
      cls: m.cls === undefined ? null : Number(m.cls.toFixed(4)),
      shifts: m.shifts ?? [],
    };
  });
}

export const kb = (bytes) => (bytes / 1024).toFixed(1) + " KiB";

/**
 * Para `page.addInitScript`: anota, fotograma a fotograma, qué hace la
 * presentación de entrada (app/intro). Los tiempos van en milisegundos desde
 * que empieza la navegación, el mismo reloj de `performance.now()`.
 */
export function watchIntro() {
  const w = (window.__intro = {
    states: [],
    exposed: [], // instantes en que la encuesta asoma con la capa aún puesta
    faded: null, // primer fotograma con la capa translúcida
    began: null, // arranque real de las animaciones
    reveal: null, // instante en que la capa empieza a retirarse
    motion: null, // último fotograma con algo de la intro en movimiento
    frames: [], // lo que dura cada fotograma mientras se mueve
    sizes: [], // tamaños del documento vistos mientras corre
  });
  let last = "";
  let before = null;
  const tick = (now) => {
    const intro = document.getElementById("intro");
    if (intro) {
      const state = intro.dataset.state;
      if (state !== last) w.states.push((last = state));
      const mine = document
        .getAnimations()
        .filter((a) => a.id.startsWith("intro"));
      const started = mine.map((a) => a.startTime).filter((t) => t !== null);
      if (started.length) {
        if (w.began === null) w.began = Math.min(...started);
        if (before !== null) w.frames.push(now - before);
        before = now;
        w.motion = now;
      } else before = null;
      const curtain = mine.find((a) => a.id === "intro-curtain");
      if (curtain && w.reveal === null && curtain.startTime !== null)
        w.reveal = curtain.startTime + curtain.effect.getComputedTiming().delay;
      const page = document.scrollingElement;
      if (page && state === "playing") {
        const size = page.scrollWidth + "x" + page.scrollHeight;
        if (!w.sizes.includes(size)) w.sizes.push(size);
      }
      if (state !== "done") {
        const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        if (!top || !intro.contains(top)) w.exposed.push(Math.round(now));
        if (w.faded === null && Number(getComputedStyle(intro).opacity) < 1)
          w.faded = now;
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Para `page.addInitScript`: anota cuándo arrancan de verdad las animaciones
 * de la intro (el compositor les pone hora unos fotogramas después de crearlas)
 * y cuándo acaba la última. Deja de mirar en cuanto lo sabe: a diferencia de
 * `watchIntro`, no ocupa el hilo principal mientras dura la animación.
 */
export function watchStart() {
  const look = () => {
    const mine = document
      .getAnimations()
      .filter((a) => a.id.startsWith("intro") && a.startTime !== null);
    if (!mine.length) return requestAnimationFrame(look);
    window.__introRun = {
      began: Math.min(...mine.map((a) => a.startTime)),
      ends: Math.max(
        ...mine.map((a) => a.startTime + a.effect.getComputedTiming().endTime),
      ),
    };
  };
  requestAnimationFrame(look);
}

/** Lo que anotaron los vigilantes, las marcas `intro:*` y cómo terminó. */
export async function introReport(page) {
  return page.evaluate(() => {
    const marks = {};
    for (const mark of performance.getEntriesByType("mark"))
      if (mark.name.startsWith("intro:"))
        marks[mark.name.slice(6)] = mark.startTime;
    const intro = document.getElementById("intro");
    return {
      marks,
      end: intro ? (intro.dataset.end ?? null) : null,
      watch: window.__intro ?? null,
      run: window.__introRun ?? null,
    };
  });
}

const SLOT = 1000 / 60;

/**
 * Cuántos intervalos de una pantalla de 60 Hz tuvieron fotograma nuevo. El
 * navegador de pruebas no tiene pantalla y puede dar más de 60 por segundo:
 * contar fotogramas brutos daría cifras como «205 fps» que no dicen nada.
 * `times` son instantes en milisegundos dentro de una ventana de `span`.
 */
function at60(times, span) {
  const slots = Math.max(1, Math.round(span / SLOT));
  const filled = new Set(
    times.map((t) => Math.min(slots - 1, Math.floor(t / SLOT))),
  ).size;
  return { slots, filled, fps: Number(((filled / slots) * 60).toFixed(1)) };
}

/**
 * Fluidez del hilo principal a partir de lo que duró cada fotograma. Las
 * animaciones de la intro corren en el compositor, así que esto no mide lo que
 * pinta la GPU de un teléfono: avisa si la página se atasca mientras tanto.
 */
export function smoothness(frames) {
  if (!frames || !frames.length) return null;
  let now = 0;
  const times = [0, ...frames.map((ms) => (now += ms))];
  return {
    ...at60(times, now),
    worst: Math.round(Math.max(...frames)),
    count: frames.length,
  };
}

/** Graba una traza de Chrome mientras corre `run` y devuelve sus eventos. */
export async function trace(cdp, run) {
  const events = [];
  const collect = ({ value }) => events.push(...value);
  cdp.on("Tracing.dataCollected", collect);
  await cdp.send("Tracing.start", {
    transferMode: "ReportEvents",
    traceConfig: {
      // Las marcas `intro:*` y un evento por fotograma del compositor.
      includedCategories: [
        "blink.user_timing",
        "disabled-by-default-devtools.timeline.frame",
      ],
    },
  });
  try {
    await run();
  } finally {
    const done = new Promise((resolve) =>
      cdp.once("Tracing.tracingComplete", resolve),
    );
    await cdp.send("Tracing.end");
    await done;
    cdp.off("Tracing.dataCollected", collect);
  }
  return events;
}

/**
 * Fotogramas que el compositor llevó a pantalla, según la traza, durante los
 * `span` milisegundos que empiezan `offset` ms después de la marca `mark`.
 * Es lo más cerca que se puede medir de «los fps de la animación» sin una
 * pantalla: cuenta lo que la GPU de esta máquina llegó a presentar.
 */
export function presented(events, { mark, offset = 0, span }) {
  const origin = events.find((e) => e.name === mark);
  if (!origin) return null;
  const from = origin.ts + offset * 1000;
  // Cada fotograma es un par b/e con el mismo identificador (que se reutiliza):
  // «b» dice cómo terminó y «e» lleva la hora en que llegó a pantalla.
  const reports = events
    .filter((e) => e.name === "PipelineReporter" && e.pid === origin.pid)
    .sort((a, b) => a.ts - b.ts || (a.ph === "b" ? -1 : 1));
  const open = new Map();
  const times = [];
  for (const e of reports) {
    const id = e.id2?.local ?? e.id;
    if (e.ph === "b") open.set(id, e);
    else if (e.ph === "e" && open.has(id)) {
      const state = open.get(id).args?.frame_reporter?.state ?? "";
      open.delete(id);
      const t = (e.ts - from) / 1000;
      if (state.includes("PRESENTED") && t >= 0 && t <= span) times.push(t);
    }
  }
  times.sort((a, b) => a - b);
  // El mayor rato sin fotograma nuevo y el instante en que empieza.
  let gap = times.length ? times[0] : span;
  let gapAt = 0;
  for (let i = 1; i < times.length; i++)
    if (times[i] - times[i - 1] > gap) {
      gap = times[i] - times[i - 1];
      gapAt = times[i - 1];
    }
  return {
    ...at60(times, span),
    frames: times.length,
    gap: Math.round(gap),
    gapAt: Math.round(gapAt),
  };
}
