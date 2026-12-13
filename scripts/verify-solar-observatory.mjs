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
const isThumb = (url) => requestedPath(url).startsWith("solar-system/observatory-thumbs/");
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
    assert.ok(!requests.some(isThumb), "An experiment thumbnail was requested before opt-in");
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
    const thumbnails = dialog.locator(".observatory-card img");
    assert.equal(await thumbnails.count(), 10);
    for (const thumbnail of await thumbnails.all()) {
      await thumbnail.scrollIntoViewIfNeeded();
      const image = await thumbnail.evaluate(async (el) => {
        await el.decode();
        return {src: el.currentSrc, id: el.closest("[data-experiment]").dataset.experiment, w: el.naturalWidth, h: el.naturalHeight};
      });
      assert.equal(requestedPath(image.src), "solar-system/observatory-thumbs/" + image.id + ".webp");
      assert.deepEqual([image.w, image.h], [384, 216]);
    }
    assert.equal(new Set(requests.filter(isThumb).map(requestedPath)).size, 10);
    await dialog.locator(".observatory-list").evaluate(el => { el.scrollTop = 0; });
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
        const guide = page.locator(".lab-guide:visible");
        const action = guide.locator(".lab-guide-action");
        const result = guide.locator(".lab-guide-result");
        await action.waitFor({timeout:30000});
        assert.equal(await guide.count(), 1, experiment + " has no clear first step");
        assert.ok((await guide.innerText()).trim().length > 10, experiment + " has no useful instruction");
        assert.ok((await action.innerText()).trim().length > 1, experiment + " action is not named");
        const fullyVisible = await action.evaluate(el => {
          const b = el.getBoundingClientRect();
          const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
          return b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1
            && el.contains(document.elementFromPoint(cx,cy));
        });
        assert.ok(fullyVisible, experiment + " has no unobstructed first step on entry in " + id);
        await page.screenshot({ path:join(output,id+"-"+experiment+".png"), animations:"disabled" });
        const beforeResult = await result.textContent();
        if (touch) await action.tap(); else await action.click();
        await result.waitFor({timeout:20000});
        await page.waitForFunction(previous => {
          const node = document.querySelector(".lab-guide-result");
          return node?.textContent.trim() && node.textContent !== previous;
        }, beforeResult, {timeout:25000});
        await page.screenshot({ path:join(output,id+"-"+experiment+"-after.png"), animations:"disabled" });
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
      console.log(id + " guided first actions, result feedback & saved solar view passed for " + requested.length);
    }
    await context.close();
  }
} finally { await browser.close(); }
