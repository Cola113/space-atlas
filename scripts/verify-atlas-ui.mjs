import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launchBrowser } from './browser-launch.mjs';
import { experiments } from '../solar-system/src/experiment-catalog.js';
import { scenes } from '../platform/scenes.js';
import { verifyNavigationKeyboard } from './navigation-keyboard-checks.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5389';
const output = 'test-results/atlas-ui/';
await mkdir(output, { recursive: true });
const browser = await launchBrowser();
const errors = [];
let p;
const ready = async () => {
  await p.waitForSelector('html[data-scene-ready=true]', {timeout:90000});
  await p.waitForTimeout(900);
};
const go = async path => {
  await p.goto(base + path, { waitUntil:'domcontentloaded', timeout:60000 });
  await ready();
};
const click = sel => p.locator(sel).first().click();
const key = k => p.keyboard.press(k);
const snap = () => p.evaluate(() => window.pillarsAtlas.snapshot());
const shot = name => p.screenshot({ path: output + name + '.png', timeout:20000 });
const check = async (selectors, label) => {
  const failures = await p.locator(selectors).evaluateAll(nodes => nodes.flatMap(el => {
    if (!el.checkVisibility({checkOpacity:true, checkVisibilityCSS:true})) return [];
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.left >= -.5 && r.right <= innerWidth + .5 && r.top >= -.5 && r.bottom <= innerHeight + .5
      && el.contains(hit) ? [] : [[el.id || el.textContent, r.x, r.y, r.width, r.height, hit?.id]];
  }));
  assert.deepEqual(failures, [], label);
};
async function openPage() {
  p = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce',hasTouch:true});
  p.setDefaultTimeout(12000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => {
    if (m.type() === 'error' && /shader|webgl/i.test(m.text())) errors.push(m.text().slice(0, 500));
  });
  await p.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: {writeText: async url => {window.link = url;}},
  }));
}
try {
  for (const scene of [...scenes].reverse()) {
    await openPage();
    await go(scene.path);
    assert.equal(await p.locator('link[rel=icon]').getAttribute('href'), scene.icon);
    assert.ok(await p.locator('#scene-switcher img').evaluate(el => el.naturalWidth > 0));
    assert.equal(await p.locator('html').getAttribute('data-theme'), 'mono');
    assert.equal(await p.locator('html').getAttribute('data-glass'), 'clear');
    await click('#scene-switcher');
    for (const theme of ['gold','mono','silver']) {
      await click('.atlas-themes [data-theme='+theme+']');
      assert.equal(await p.locator('html').getAttribute('data-theme'), theme);
      assert.equal(await p.locator('.atlas-glass').isVisible(), theme === 'mono');
      if (theme === 'mono') {
        for (const material of ['smoke','frost','clear']) {
          await click('.atlas-glass [data-glass='+material+']');
          assert.equal(await p.locator('html').getAttribute('data-glass'), material);
          assert.equal(await p.locator('.atlas-glass [aria-pressed=true]').getAttribute('data-glass'), material);
        }
      }
    }
    await verifyNavigationKeyboard(p);
    await click('#atlas-help');
    await p.locator('dialog[open]').first().waitFor();
    await key('Escape');
    await p.waitForTimeout(200);
    await key('/');
    await p.locator('.palette-input').fill('土星');
    await p.locator('.palette-item').first().waitFor();
    await key('Escape');
    await p.locator('.palette-input').waitFor({state:'hidden'});
    for (const [width,height] of [[1440,900],[1024,768],[800,450],[640,360],[390,844],[375,812],[320,568]]) {
      await p.setViewportSize({width,height});
      await p.waitForTimeout(200);
      assert.ok(await p.locator('#scene-switcher img').isVisible(), scene.id+' logo '+width);
      for (const theme of ['gold','silver','mono']) {
        await p.locator('.atlas-themes [data-theme='+theme+']').evaluate(el=>el.click());
        await check('.topbar button, .topbar summary, .dock button', scene.id+' '+width+' '+theme);
      }
    }
    console.log(scene.id, 'themes, help, search and toolbar OK');
    if(scene.id==='pillars-of-creation'){
      for (const [width,height] of [[320,568],[390,844]]) {
        await p.setViewportSize({width,height});
        await p.waitForTimeout(350);
        const track = await p.locator('#split-handle').boundingBox();
        assert.equal(track.height, width, 'curtain must stop at the image borders');
        if(width===390) assert.equal(await p.locator('.pillar-pin:visible').count(),5);
        await p.touchscreen.tap(width/2,height/2);
        assert.equal((await snap()).activeLandmark,null);
        await p.mouse.move(width/2,height/2);
        await p.mouse.down(); await p.mouse.move(width*.65,height/2,{steps:5}); await p.mouse.up();
        assert.ok((await snap()).splitFrac>.63);
        await p.mouse.move(width*.65,height/2); await p.mouse.down(); await p.mouse.move(width/2,height/2); await p.mouse.up();
        await check('.pillar-pin, .credit-line a','M16 labels '+width);
        await click('#btn-ruler');
        await check('#ruler-close','ruler close');
        await click('#ruler-close');
      }
      await p.setViewportSize({width:1440,height:900});
      await p.waitForTimeout(350);
      await check('#landmark-list button, .pillar-pin', 'M16 desktop landmarks');
      for(const [keyName, fraction] of [['Home',0],['End',1]]){
        await p.locator('#split-handle').press(keyName);
        await p.waitForFunction(f => document.querySelector('#split-handle').ariaValueNow === String(f*100), fraction);
        const track = await p.locator('#split-handle').boundingBox();
        assert.equal(track.x + track.width/2, 270 + fraction*900);
      }
      await click('#btn-reset');
      await click('#btn-zoom-in');
      await click('[data-pillars-view=miri]');
      assert.equal((await snap()).camZoom,1);
      await p.waitForFunction(()=>document.querySelector('#zoom-readout').textContent==='1.0×');
      assert.ok(await p.locator('#plate-scale').isHidden());
      await click('[data-pillars-view=compare]');
      assert.equal((await snap()).camZoom,1.45);
      await click('#btn-reset');
      await click('[data-pillars-view="3d"]');
      await p.locator('#btn-orbit[aria-label="开始自动环绕"]').waitFor();
      await click('#btn-orbit');
      await p.locator('#btn-orbit[aria-label="暂停自动环绕"]').waitFor();
      await click('#btn-orbit');
      await p.waitForTimeout(150);
      const pausedFrames = (await snap()).frames;
      await p.waitForTimeout(150);
      assert.equal((await snap()).frames, pausedFrames);
      await click('[data-flight=side]');
      const side = (await snap()).flightPose;
      assert.ok(side[0] > 180);
      await key('h');
      assert.ok(await p.locator('#pillars-dock').isHidden());
      await key('h');
      await p.keyboard.down('w'); await p.waitForTimeout(320); await p.keyboard.up('w');
      const moved = (await snap()).flightPose;
      assert.ok(moved[0]<side[0]);
      await click('#btn-share');
      const flightLink = await p.evaluate(()=>window.link);
      await go(flightLink.slice(base.length));
      await p.waitForFunction(()=>!!window.pillarsAtlas.snapshot().flightPose);
      const pose = (await snap()).flightPose;
      assert.ok(pose.every((n,i)=>Math.abs(n-moved[i])<1e-6));
      await click('#flight-tour');
      await p.waitForTimeout(500);
      assert.equal((await snap()).flying,true);
      await click('#flight-tour');
      assert.equal((await snap()).flying,false);
      await click('[data-flight=channel]');
      for (const [width,height] of [[320,568],[390,844],[640,360],[1440,900]]) {
        await p.setViewportSize({width,height}); await p.waitForTimeout(250);
        await check('.flight-stops button,#flight-tour,#clean-flight,#pillars-dock button,#blend-range', '3D controls '+width);
      }
      await click('[data-pillars-view=compare]');
      await click('[data-pillar-pin=pillar2-tip]');
      await click('#btn-share');
      const link = await p.evaluate(()=>window.link);
      const original = await snap();
      await p.close();
      await openPage();
      await go(link.slice(base.length));
      for(const k of ['camZoom','camU','camV','activeLandmark','splitFrac']) assert.equal((await snap())[k],original[k],k);
      await click('#mode-trappist');
      assert.equal(await p.locator('link[rel=icon]').getAttribute('href'), '/pillars-of-creation/trappist-mark.svg');
      await click('#tp-speed');
      assert.equal(await p.locator('#tp-speed').textContent(),'4×');
      await click('#tp-play');
      await click('[data-tp-planet=f]');
      for(const view of ['orbit','portrait']){
        await click('[data-trappist-view='+view+']');
        const originalPose = (await snap()).trappistPose;
        const a = await p.locator('#trappist-canvas').boundingBox();
        await p.mouse.move(a.x+a.width/2,a.y+a.height/2); await p.mouse.down();
        await p.mouse.move(a.x+a.width/2+80,a.y+a.height/2+36,{steps:4}); await p.mouse.up();
        assert.notDeepEqual((await snap()).trappistPose,originalPose);
      }
      const portrait = await snap();
      await click('#btn-share');
      await go((await p.evaluate(()=>window.link)).slice(base.length));
      assert.deepEqual((await snap()).trappistPose,portrait.trappistPose);
      assert.equal((await snap()).trappistPlanet,'f');
      assert.ok(Math.abs((await snap()).trappistDays-portrait.trappistDays)<1e-6);
      await click('[data-tp-planet=e]');
      await p.focus('[data-trappist-view=size]');
      await key('Space');
      assert.equal((await snap()).trappistView, 'size');
      for (const [width,height] of [[390,844],[320,568],[640,360]]) {
        await p.setViewportSize({width,height}); await p.waitForTimeout(350);
        await click('[data-trappist-view=sky]');
        for (let i=0;i<2;i++){
          await check('#tp-toggle,#tp-play,#trappist-canvas,.dock button','planet layout '+width);
          const free = await p.evaluate(()=>{
            const a=document.querySelector('#trappist-canvas').getBoundingClientRect();
            const b=document.querySelector('#trappist-card').getBoundingClientRect();
            return a.width>150 && a.height>60 && (a.bottom<=b.top+1 || a.right<=b.left+1);
          });
          assert.ok(free,'planet canvas overlapped '+width);
          await shot('trappist-'+width+'-'+i);
          await click('#tp-toggle');
        }
      }
      await click('[data-trappist-view=size]');
      for(const id of ['whirlpool-galaxy','pillars-of-creation']){
        await click('#scene-switcher');await click('[data-scene-link='+id+']');
        await p.waitForURL('**/'+id+'/');await ready();
      }
      assert.equal((await snap()).mainMode,'trappist1');
      assert.equal((await snap()).trappistView,'size');
      await p.reload({waitUntil:'domcontentloaded'});
      await ready();
      assert.equal((await snap()).trappistView,'size');
      await go('/pillars-of-creation/?mode=pillars&view=compare');
      assert.equal((await snap()).mainMode,'pillars');
      await p.goBack({waitUntil:'domcontentloaded'});
      await ready();
      assert.equal((await snap()).mainMode,'trappist1');
      console.log('M16 split, share, keyboard, layout and session OK');
    }
    if (scene.id==='orion-nebula') {
      await p.setViewportSize({width:640,height:360});
      await click('[data-atlas-trigger=measure-button]');
      await check('#orion-ruler-hud button','projection ruler');
      await shot('ruler-640');await click('#orion-ruler-close');
      await click('#scene-switcher'); await click('#atlas-find');
      await p.locator('.palette-input').fill('土星');
      await p.locator('.palette-item strong').filter({hasText:/^土星$/}).first().click();
      await p.waitForURL('**/solar-system/',{timeout:60000});await ready();
      await p.waitForFunction(()=>window.solarAtlas.snapshot().selected==='saturn');
    }
    if(scene.id==='solar-system'){
      assert.equal(await p.locator('#moments-observatory span[data-lab-count]').textContent(),experiments.length+' 项');
      await click('#display-settings summary');
      await click('#info-button');
      await p.locator('#credits-dialog[open]').waitFor();
      await key('Escape');
    }
    await p.close();
  }
  assert.deepEqual(errors,[]);
} catch(e) {
  console.error(errors);
  if (p && !p.isClosed()) await shot('failure').catch(()=>{});
  throw e;
} finally { await browser.close(); }
