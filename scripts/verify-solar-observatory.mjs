import { strict as assert } from "node:assert";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { launchBrowser } from "./browser-launch.mjs";

const base = process.env.ATLAS_URL || "http://127.0.0.1:52931";
const output = process.env.ATLAS_OUTPUT || "test-results/solar-observatory";
const configurations = [
  ["desktop", 1440, 900, false],
  ["portrait", 390, 844, true],
  ["short", 640, 360, false],
];
const browser = await launchBrowser();
try {
  await mkdir(output, { recursive: true });
  for (const [id, width, height, touch] of configurations) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
    const page = await context.newPage();
    const requests = [], errors = [];
    page.on("request", request => requests.push(request.url()));
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(new URL("/solar-system/", base).href);
    await page.waitForFunction(() => window.solarAtlas?.snapshot().ready && document.getElementById("loading-screen").hidden, null, { timeout:90000 });
    assert.ok(!requests.some(url => /(?:observatory[-.]|mars-samples|cassini-e21|saturn-rings|mars-echo|venus-phases|eclipse-2027|sky-lab)/i.test(url)), 'Observatory loaded before opt-in');
    const wasPlaying = await page.evaluate(() => window.solarAtlas.snapshot().playing);
    if (!wasPlaying) await page.locator("#play-toggle").click();
    await page.waitForFunction(() => window.solarAtlas.snapshot().playing);
    const clockBefore = await page.evaluate(() => window.solarAtlas.snapshot());
    const trigger = page.getByRole("button", { name: "观测实验室", exact:true });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name:"观测实验室" });
    await dialog.waitFor();
    assert.equal(await dialog.locator(".observatory-card:visible").count(), 10);
    assert.equal(await dialog.getByRole("button", {name:"全部",exact:true}).getAttribute("aria-pressed"), "true");
    await dialog.getByRole("button", {name:"档案",exact:true}).click();
    assert.equal(await dialog.locator(".observatory-card:visible").count(), 2);
    await dialog.getByRole("button", {name:"全部",exact:true}).click();
    await page.screenshot({ path:join(output,id+"-picker.png"), animations:"disabled" });
    const position = await dialog.evaluate(element => {
      const r=element.getBoundingClientRect();
      const c=document.getElementById("topbar-observatory").getBoundingClientRect();
      return [r.left,r.top,r.right,r.bottom,c.left,c.right,innerWidth,innerHeight];
    });
    const [l,t,r,b,cl,cr,vw,vh] = position;
    assert.ok(l>=0 && t>=0 && r<=vw && b<=vh && cl>=0 && cr<=vw, JSON.stringify(position));
    const atPause1=await page.evaluate(() => window.solarAtlas.snapshot().date);
    await page.waitForTimeout(160);
    const atPause2=await page.evaluate(() => window.solarAtlas.snapshot().date);
    assert.equal(atPause1,atPause2,"Solar clock advanced behind observatory");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state:"hidden" });
    assert.equal(await page.evaluate(() => document.activeElement.id), "topbar-observatory");
    assert.equal((await page.evaluate(() => window.solarAtlas.snapshot())).selected, clockBefore.selected);
    await page.waitForFunction(date => window.solarAtlas.snapshot().date !== date, atPause2);
    await page.locator("#topbar-moments").click();
    await page.locator("#moments-observatory").click();
    await dialog.waitFor();
    assert.equal(await page.locator("#moments-dialog").evaluate(el => el.open), false);
    await dialog.getByRole("button", { name:"关闭观测实验室" }).click();
    await dialog.waitFor({ state:"hidden" });
    assert.deepEqual(errors, []);
    // Only the catalogue itself should be loaded here, not a mission payload.
    assert.ok(!requests.some(url=>/(?:mars-samples|cassini-e21|saturn-rings|mars-echo|venus-phases|eclipse-2027|sky-lab)/i.test(url)), requests.join("\n"));
    console.log(id + " picker, filter, paused clock, focus & lazy requests passed");
    await context.close();
  }
} finally { await browser.close(); }