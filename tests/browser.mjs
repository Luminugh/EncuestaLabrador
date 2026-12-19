import { tmpdir } from "node:os";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile, unlink } from "node:fs/promises";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-proxy-server"],
});
try {
  const page = await browser.newPage({ deviceScaleFactor: 0.65 });
  page.setDefaultTimeout(7000);
  await page.goto("http://localhost:3245");
  await page.waitForLoadState("networkidle");
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({
      path: tmpdir() + "/enc" + width + ".png",
      fullPage: true,
    });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  }
  const next = () => page.getByText("Continuar").click();
  await next();
  await page.locator("form [role=alert]").waitFor();
  await page.getByRole("radio").first().focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await next();
  await page.getByText("Atrás").click();
  assert(await page.getByRole("radio").last().isChecked());
  await next();
  for (let i = 0; i < 3; i++) {
    await page.getByText("Buena", { exact: true }).click();
    await next();
  }
  await page.locator("textarea").fill("prueba");
  const sent = page.waitForRequest("**/api/respuestas");
  await page.getByText("Enviar respuestas").click();
  await page.getByText("¡Muchas gracias!").waitFor();
  const data = (await sent).postDataJSON();
  const file = ".local/" + data.id + ".json";
  assert.deepEqual(
    JSON.parse(await readFile(file, "utf8")).ratings,
    [5, 4, 4, 4],
  );
  const post = async (payload) =>
    (
      await page.request.post("http://localhost:3245/api/respuestas", {
        data: payload,
      })
    ).status();
  assert.equal(await post(data), 200);
  assert.equal(await post({ ...data, ratings: [0, 1, 2, 3] }), 400);
  assert.equal(await post({ ...data, survey_id: "closed" }), 409);
  await unlink(file);
  console.log("OK");
} finally {
  await browser.close();
}
