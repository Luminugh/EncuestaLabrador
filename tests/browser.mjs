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
  assert.equal(await post({ ...data, revision: 0 }), 409);
  delete data.answers.mejora;
  delete data.answers.comentario;
  assert.equal(await post(data), 200);
  await unlink(file);
  console.log("OK");
} finally {
  await browser.close();
}
