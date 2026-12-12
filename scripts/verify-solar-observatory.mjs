import { strict as assert } from "node:assert";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { launchBrowser } from "./browser-launch.mjs";

const base = process.env.ATLAS_URL || "http://127.0.0.1:52931";
const output = process.env.ATLAS_OUTPUT || "test-results/solar-observatory";
const configurations = [
  ["desktop", 1440, 900, false],
  ["portrait", 390, 844, true],
  ["short", 640, 360, false],
];
const requested = (process.env.ATLAS_LAB_IDS || "").split(",").map(value=>value.trim()).filter(Boolean);
const manifest = await readFile(new URL("../dist/.vite/manifest.json", import.meta.url), "utf8").then(JSON.parse, () => null);
const catalogue = manifest?.["solar-system/src/observatory.js"];
const experimentAssets = catalogue ? (catalogue.dynamicImports ?? []).flatMap(key => [
  manifest[key]?.file, ...(manifest[key]?.css ?? []),
].filter(Boolean)) : [];
const lazyOnEntry = new Set([catalogue?.file, ...(catalogue?.css ?? []), ...experimentAssets].filter(Boolean));
const requestedPath = (url) => new URL(url).pathname.replace(/^\/__atlas\/[0-9a-f]{40}\//, "").replace(/^\//, "");
if (requested.length === 10 && manifest) assert.equal(catalogue?.dynamicImports?.length, 10);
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
    assert.ok(!requests.some(url => lazyOnEntry.has(requestedPath(url))), "A built observatory chunk was requested before opt-in");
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
    assert.ok(!requests.some(url => experimentAssets.includes(requestedPath(url))), "A built experiment chunk loaded when merely browsing the catalogue");
    assert.ok(!requests.some(url=>/(?:mars-samples|cassini-e21|saturn-rings|mars-echo|venus-phases|eclipse-2027|sky-lab)/i.test(url)), requests.join("\n"));
    console.log(id + " picker, filter, paused clock, focus & lazy requests passed");
    if (requested.length) {
      // Stop the shared clock before switching experiments. Their own model
      // clocks may move, but the saved orbital view must not.
      await page.locator("#play-toggle").click();
      const before = await page.evaluate(() => {
        const {date, selected, playing} = window.solarAtlas.snapshot();
        return {date, selected, playing};
      });
      assert.equal(before.playing,false);
      await trigger.click();
      await dialog.waitFor();
      for (const experiment of requested) {
        await dialog.locator('[data-experiment="'+experiment+'"]').click();
        await dialog.waitFor({ state:"hidden", timeout:45000 });
        await page.waitForFunction(() => Array.from(document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]'))
          .some(el => el.id !== 'observatory-dialog' && el.getBoundingClientRect().width > 80), null, { timeout:45000 });
        if (experiment === "jupiter") await page.locator('.jupiter-lab[data-ready="true"]').waitFor({ timeout:30000 });
        await page.screenshot({ path:join(output,id+"-"+experiment+".png"), animations:"disabled" });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ timeout:25000 });
        const after = await page.evaluate(() => {
          const {date, selected, playing} = window.solarAtlas.snapshot();
          return {date, selected, playing};
        });
        assert.deepEqual(after,before,experiment+" mutated the shared state");
      }
      await dialog.getByRole("button",{name:"关闭观测实验室"}).click();
      assert.deepEqual(errors, []);
    }
    await context.close();
  }
} finally { await browser.close(); }