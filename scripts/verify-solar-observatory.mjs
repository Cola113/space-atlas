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
    assert.equal(await dialog.locator(".observatory-select,.observatory-summary").count(), 0, "Catalogue adds instructions instead of showing a simple set of choices");
    const prompts = await dialog.locator(".observatory-copy span").allTextContents();
    assert.equal(new Set(prompts.filter(Boolean)).size, 10, "Each experiment should have its own question or action");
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
    console.log(id + " picker, thumbnails, paused clock, focus & lazy requests passed");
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
        const lens=page.locator('#atlas-observation[open][data-ready="true"]');
        await lens.waitFor({timeout:45000});
        assert.equal(await lens.getAttribute('data-scene'),experiment);
        await lens.locator('input').fill('1420');
        await page.locator('#atlas-observation[data-position="1420"]').waitFor();
        if(touch) await lens.locator('.ob-tools').tap(); else await lens.locator('.ob-tools').click();
        await lens.waitFor({state:'hidden'});
        if (experiment === "earth-eclipse") await page.locator('.umbra-scene [data-plates="ready"]').waitFor();
        if (experiment === "echo") await page.locator('.echo-stage[data-ready="true"]').waitFor();
        if (experiment === "phobos") await page.locator('.pe-pair[data-texture="ready"]').waitFor();
        if (experiment === "venus") await page.locator('#sky-lab-dialog[data-clouds="ready"]').waitFor();
        if (experiment === "samples") {
          await page.locator('.tf-terrain').waitFor();
          // The hidden magnifier patch has no src until a user zooms.
          const photos = page.locator('.tf-terrain, .tf-tube img, .tf-pair img');
          assert.equal(await photos.count(), 13);
          await photos.evaluateAll(nodes => Promise.all(nodes.map(n => n.decode())));
        }
        if (experiment === "analemma") {
          for (const world of ['earth', 'mars'])
            await page.locator('[data-sky="' + world + '"][data-landscape="ready"]').waitFor();
        }
        if (experiment === "jupiter") await page.locator('.jupiter-lab[data-ready="true"]').waitFor({ timeout:30000 });
        assert.equal(await page.locator(".lab-guide:visible").count(),0,experiment+" still shows the old guide");
        const state = page.locator("[data-lab-play-state]:visible");
        await state.waitFor({timeout:30000});
        const more = state.locator(".lab-more-toggle:visible").first();
        assert.equal(await more.getAttribute("aria-expanded"), "false", experiment + " opens on the full control panel");
        const selector = '.lab-play-target:not(:disabled):not([aria-pressed="true"]):not([aria-selected="true"])';
        async function play() {
          const targets=state.locator(selector + ":visible");
          const positions=await targets.evaluateAll(els=>els.map(el=>{
            const b=el.getBoundingClientRect(), cx=b.left+b.width/2, cy=b.top+b.height/2;
            return b.width>=40 && b.height>=40 && b.left>=0 && b.top>=0 && b.right<=innerWidth+1 && b.bottom<=innerHeight+1
              && el.contains(document.elementFromPoint(cx,cy));
          }));
          const index=positions.indexOf(true);
          assert.ok(index>=0,experiment+" has no on-screen playable target in "+id);
          const action=targets.nth(index);
          const text=await action.evaluate(el=>el.getAttribute('aria-label') || el.innerText.trim() || el.getAttribute('title'));
          assert.ok(text,experiment+" has an unnamed target");
          const previous=await state.getAttribute("data-lab-play-state");
          assert.ok(previous !== null && previous !== "",experiment+" has no initialized visual state");
          if(touch) await action.tap(); else await action.click();
          await page.waitForFunction(([previous,id])=>{
            const s=[...document.querySelectorAll("[data-lab-play-state]")].find(el=>el.checkVisibility());
            const next=s?.dataset.labPlayState;
            if (!next) return false;
            return id==="echo" ? next.split(":")[0]!==previous.split(":")[0] : next!==previous;
          },[previous,experiment],{timeout:18000});
        }
        await page.screenshot({ path:join(output,id+"-"+experiment+".png"), animations:"disabled" });
        await play();
        await page.screenshot({ path:join(output,id+"-"+experiment+"-after.png"), animations:"disabled" });
        await play();
        const chosen = await state.getAttribute("data-lab-play-state");
        if (touch) await more.tap(); else await more.click();
        assert.equal(await more.getAttribute("aria-expanded"), "true", experiment + " controls cannot be recovered");
        if (touch) await more.tap(); else await more.click();
        assert.equal(await more.getAttribute("aria-expanded"), "false");
        const afterTools = await state.getAttribute("data-lab-play-state");
        // Sending a light pulse keeps its own elapsed clock running.
        if (experiment === "echo") {
          const [destination, elapsed] = chosen.split(":");
          const [actualDestination, actualElapsed] = afterTools.split(":");
          assert.equal(actualDestination, destination, "Echo lost the destination");
          assert.ok(Number(actualElapsed) >= Number(elapsed), "Echo reset the pulse");
        } else {
          assert.equal(afterTools, chosen, experiment + " lost the choice when using the More panel");
        }
        await page.keyboard.press("Escape");
        await lens.waitFor({timeout:25000});
        assert.equal(await lens.getAttribute("data-position"),"1420",experiment+" lost its shot");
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
      console.log(id + " two direct interactions & saved solar view passed for " + requested.length);
    }
    await context.close();
  }
} finally { await browser.close(); }
