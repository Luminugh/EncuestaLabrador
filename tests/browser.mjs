import { chromium } from "playwright";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { readFile, unlink } from "node:fs/promises";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-proxy-server"],
});
try {
  const page = await browser.newPage({ deviceScaleFactor: 0.75 });
  page.setDefaultTimeout(8000);
  await page.goto("http://localhost:3245");
  await page.waitForLoadState("networkidle");
  // La presentación de entrada tapa la encuesta unos segundos.
  await page.waitForFunction(
    () =>
      document.querySelector('#intro[data-state="done"]') &&
      !document.getAnimations().some((a) => a.id.startsWith("intro")),
  );
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 680],
  ]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({
      path: tmpdir() + "/enc" + width + ".png",
      fullPage: true,
    });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  }
  const send = page.getByText("Enviar opinión", { exact: false });
  const next = () => page.getByRole("button", { name: "Continuar" }).click();
  const back = () => page.getByRole("button", { name: "Atrás" }).click();
  await next();
  assert.equal(await page.locator("input:invalid").count(), 5);
  for (let i = 0; i < 5; i++) {
    assert.equal(await page.locator("fieldset").count(), 1);
    await page.locator(".scale").getByText("4").click();
    await page.keyboard.press("ArrowRight");
    await next();
  }
  await back();
  assert(await page.getByRole("radio", { name: "5" }).isChecked());
  await next();
  await page.getByText("Lo corrigieron").click();
  await next();
  // Jerarquía: no se avanza con el orden a medias y se guarda el orden tocado.
  const tiles = page.locator(".tile");
  const shown = await tiles.locator("span:last-child").allTextContents();
  assert.equal(shown.length, 4);
  await next();
  await page.getByText("Toca las opciones en orden para continuar.").waitFor();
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
  const ranked = [shown[1], shown[0], shown[2], shown[3]];
  await next();
  await back();
  assert.deepEqual(await tiles.locator(".place").allTextContents(), [
    "2",
    "1",
    "3",
    "4",
  ]);
  await next();
  await page.getByText("Tiempo de espera").click();
  await page.getByText("Quitar selección").click();
  await page.getByText("Omitir").click();
  await back();
  await page.getByText("Otro", { exact: true }).click();
  await next();
  await page.locator("textarea").fill("prueba");
  const sent = page.waitForRequest("**/api/respuestas");
  await send.click();
  await page.getByText("¡Muchas gracias!").waitFor();
  const data = (await sent).postDataJSON();
  const file = ".local/" + data.id + ".json";
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).answers, {
    espera_pedido: 5,
    espera_servicio: 5,
    amabilidad: 5,
    sabor: 5,
    ambiente: 5,
    pedido: "Lo corrigieron",
    valorado: ranked,
    mejora: "Otro",
    comentario: "prueba",
  });
  const post = async (payload) =>
    (
      await page.request.post("http://localhost:3245/api/respuestas", {
        data: payload,
      })
    ).status();
  assert.equal(await post(data), 200);
  assert.equal(
    await post({ ...data, answers: { ...data.answers, pedido: "no" } }),
    400,
  );
  for (const valorado of [ranked.slice(1), [...ranked.slice(1), ranked[1]]])
    assert.equal(
      await post({ ...data, answers: { ...data.answers, valorado } }),
      400,
    );
  assert.equal(await post({ ...data, revision: 0 }), 409);
  delete data.answers.mejora;
  delete data.answers.comentario;
  assert.equal(await post(data), 200);
  await unlink(file);
  console.log("OK");
} finally {
  await browser.close();
}
