import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { PerspectiveCamera, Vector3 } from 'three';
import { launchBrowser } from './browser-launch.mjs';

const url = new URL('/black-hole/', process.env.ATLAS_URL || 'http://127.0.0.1:3000');
const out = 'test-results/black-hole-probe';
const viewports = [
  ['desktop', 1440, 900], ['phone', 390, 844], ['short', 800, 450], ['compact', 640, 360],
];
const browser = await launchBrowser(process.env.ATLAS_SOFTWARE_RENDERER ? {
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
} : {});
const report = [];
await mkdir(out, { recursive: true });

function pixelDiff(base, next, threshold = 8) {
  const a = PNG.sync.read(base);
  const b = PNG.sync.read(next);
  let changed = 0;
  let cyan = 0;
  assert.equal(a.width, b.width);
  assert.equal(a.height, b.height);
  for (let i = 0; i < a.data.length; i += 4) {
    const dr = b.data[i] - a.data[i];
    const dg = b.data[i + 1] - a.data[i + 1];
    const db = b.data[i + 2] - a.data[i + 2];
    if (Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db)) > threshold) changed++;
    if (dg > dr + 9 && db > dr + 9) cyan++;
  }
  return { changed, cyan };
}

function measureBeacon(off,on,projected) {
  const a=PNG.sync.read(off),b=PNG.sync.read(on);
  let contrast=0,directPixels=0;
  for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){
    const i=(y*a.width+x)*4;
    const red=b.data[i]-a.data[i],green=b.data[i+1]-a.data[i+1],blue=b.data[i+2]-a.data[i+2];
    contrast+=Math.max(0,green-red)+Math.max(0,blue-red);
    if(Math.hypot(x-projected.x*a.width,y-projected.y*a.height)<=10&&Math.max(red,green,blue)>8)directPixels++;
  }
  return {contrast,directPixels};
}

async function verifyOcclusion() {
  const width=800,height=450,cases=[];
  for(const side of ['front','back'])for(const control of [false,true]){
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
    try {
      if(control)await page.addInitScript(()=>{
        const shaderSource=WebGL2RenderingContext.prototype.shaderSource;
        WebGL2RenderingContext.prototype.shaderSource=function(shader,source){
          // Bypass preceding disk intersections for probe light only. Leave
          // local opacity, ray paths, disk/sky light and capture unchanged.
          const marker='hit.probeLight += hit.transmittance * (1. - disk.a * .53) * glow;';
          if(source.includes(marker)){
            window.probeForegroundControl=true;
            source=source.replace(marker,'hit.probeLight += (1. - disk.a * .53) * glow;');
          }
          return shaderSource.call(this,shader,source);
        };
      });
      const azimuth=Math.PI/2-1.79+(side==='back'?Math.PI:0);
      const view=new URL(url);
      view.search=new URLSearchParams({v:'1',p:'0',t:'24',spin:'.94',cam:[.96,1.31,azimuth,0,0,0].join('~')}).toString();
      await page.goto(view.href);
      await page.waitForFunction(()=>window.observatory?.getState().ready&&document.querySelector('#loading').hidden);
      await page.evaluate(()=>window.observatory.setQuality('low'));
      await page.waitForFunction(()=>window.observatory.getState().idle);
      const state=await page.evaluate(()=>window.observatory.getState());
      assert.deepEqual(state.shaderErrors,[]);
      assert.equal(await page.evaluate(()=>Boolean(window.probeForegroundControl)),control);
      const camera=new PerspectiveCamera(45,width/height,.1,1000);
      camera.position.fromArray(state.position);
      camera.lookAt(...state.camera.target);
      camera.updateMatrixWorld();
      const {radius,angle}=state.probe;
      const p=new Vector3(radius*Math.cos(angle),0,radius*Math.sin(angle)).project(camera);
      const projected={x:(p.x+1)/2,y:(1-p.y)/2};
      const direct=await page.evaluate(({x,y})=>window.observatory.pickVacuum(x,y).structure,projected);
      const sample=async()=>{
        const hidden=await page.addStyleTag({content:'#interface,#notice{visibility:hidden!important}'});
        try{return await page.locator('#universe').screenshot();}
        finally{await hidden.evaluate(style=>style.remove());}
      };
      const off=await sample();
      await page.locator('#probe-button').click();
      await page.waitForFunction(()=>window.observatory.getState().idle);
      const on=await sample();
      const measured=measureBeacon(off,on,projected);
      if(side==='back'){
        assert.equal(direct,'shadow');
        assert.equal(measured.directPixels,0,'Direct far-side beacon leaked into the vacuum shadow');
        await writeFile(`${out}/desktop-kerr-far-side${control?'-control':''}.png`,on);
      }
      cases.push({side,control,projected,direct,...measured});
    } finally {
      await page.close();
    }
  }
  const [front,frontControl,back,backControl]=cases;
  assert.ok(front.contrast>2000&&back.contrast>2000,'The lensed probe must remain visible in both views');
  const frontChange=1-front.contrast/frontControl.contrast;
  const backChange=1-back.contrast/backControl.contrast;
  assert.ok(Math.abs(frontChange)<.05&&backChange>.10,JSON.stringify({frontChange,backChange}));
  return {spin:.94,cases,frontChange,backChange};
}

try {
  for (const [name, width, height] of viewports.filter(([name]) => !process.env.ATLAS_VIEWPORT || process.env.ATLAS_VIEWPORT === name)) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < height });
    const page = await context.newPage();
    page.setDefaultTimeout(45_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const read = () => page.evaluate(() => window.observatory.getState());
    const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const screenshot = suffix => page.screenshot({ path: `${out}/${name}-${suffix}.png`, timeout: 45_000 });
    const canvasOnly = async () => {
      await page.evaluate(() => document.querySelector('#interface').style.visibility = 'hidden');
      try {
        await frames();
        return await page.locator('#universe').screenshot();
      } finally {
        await page.evaluate(() => document.querySelector('#interface').style.removeProperty('visibility'));
      }
    };
    try {
      await page.goto(url.href);
      await page.waitForFunction(() => window.observatory?.getState().frames >= 2 && document.querySelector('#loading').hidden);
      await page.evaluate(() => {
        window.observatory.setPaused(true);
        window.observatory.setView('overview', true);
        window.observatory.setTime(24);
      });
      assert.equal((await read()).probe.enabled, false);
      await screenshot('standby');
      const off = await canvasOnly();
      await page.locator('#probe-button').click();
      assert.equal(await page.locator('#close-probe').evaluate(el => el === document.activeElement), true);
      const on = await canvasOnly();
      const delta = pixelDiff(off, on);
      assert.ok(delta.changed > 22 && delta.cyan > 12, `${name} probe pixel change: ${JSON.stringify(delta)}`);
      await screenshot('ready');

      const layout = await page.evaluate(() => {
        const ids = ['probe-button', 'settings-button', 'close-probe', 'probe-preset', 'probe-run', 'probe-reset', 'probe-speed', 'speed-button'];
        const boxes = Object.fromEntries(ids.map(id => {
          const { x, y, width, height } = document.getElementById(id).getBoundingClientRect();
          return [id, { x, y, width, height }];
        }));
        const panel = document.querySelector('#probe-panel').getBoundingClientRect();
        const dock = document.querySelector('.dock').getBoundingClientRect();
        const content = document.querySelector('#probe-panel .panel-content');
        return {
          boxes, panelBottom: panel.bottom, dockTop: dock.top,
          horizontalOverflow: Math.max(document.documentElement.scrollWidth - innerWidth, content.scrollWidth - content.clientWidth),
        };
      });
      for (const [id, box] of Object.entries(layout.boxes)) {
        assert.ok(box.width >= 44 && box.height >= 44, `${name} ${id}: ${JSON.stringify(box)}`);
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 0.01 && box.y + box.height <= height + 0.01, `${name} ${id} viewport`);
      }
      for (const [left, right] of [['probe-button', 'settings-button'], ['probe-run', 'probe-reset'], ['probe-reset', 'probe-speed']]) {
        const a = layout.boxes[left], b = layout.boxes[right];
        assert.ok(b.x - a.x - a.width >= 7.95, `${name} ${left}–${right} gap`);
      }
      assert.ok(layout.dockTop - layout.panelBottom >= 8);
      assert.equal(layout.horizontalOverflow, 0);
      await page.keyboard.press('Tab');
      assert.ok(await page.locator('#probe-preset').evaluate(el => el === document.activeElement && parseFloat(getComputedStyle(el).outlineWidth) >= 2));

      await page.locator('#probe-preset').selectOption('isco');
      await page.locator('#probe-run').click();
      await page.waitForFunction(() => window.observatory.getState().probe.tau > 0.3);
      await page.locator('#probe-run').click();
      const isco = (await read()).probe;
      assert.ok(Math.abs(isco.radius - 3) < 1e-9 && isco.phase === 'paused');
      await frames();
      assert.equal((await read()).probe.tau, isco.tau);
      await page.locator('#probe-reset').click();
      assert.equal((await read()).probe.tau, 0);

      await page.locator('#probe-preset').selectOption('spiral');
      await page.locator('#probe-speed').click();
      await page.locator('#probe-speed').click();
      assert.equal((await read()).speed, 4);
      await page.evaluate(() => {
        window.probeZones = new Set();
        const record = () => {
          const probe = window.observatory.getState().probe;
          window.probeZones.add(probe.zone);
          if (probe.phase !== 'arrived') requestAnimationFrame(record);
        };
        record();
      });
      await page.locator('#probe-run').click();
      await page.waitForFunction(() => {
        const { radius } = window.observatory.getState().probe;
        if (radius > 2.85) return false;
        window.observatory.setPaused(true);
        return true;
      }, null, { timeout: 120_000 });
      const moving = (await read()).probe;
      assert.ok(moving.radius > 1.5 && moving.tau > 0 && moving.redshift > 1.3);
      await frames();
      await screenshot('plunge');
      const withTrail = await canvasOnly();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#probe-button').evaluate(el => el === document.activeElement), true);
      const withoutTrail = await canvasOnly();
      const trail = pixelDiff(withoutTrail, withTrail);
      assert.ok(trail.changed > 32, `${name} trail pixel difference ${trail.changed}`);
      await page.locator('#probe-button').click();
      assert.equal((await read()).probe.tau, moving.tau);
      await page.locator('#probe-run').click();
      await page.waitForFunction(() => window.observatory.getState().probe.phase === 'arrived', null, { timeout: 120_000 });
      await page.evaluate(() => window.observatory.setPaused(true));
      const end = (await read()).probe;
      const zones = await page.evaluate(() => Array.from(new Set([...window.probeZones,window.observatory.getState().probe.zone])));
      assert.deepEqual(zones, ['outer', 'isco', 'photon', 'freeze', 'horizon']);
      assert.ok(end.radius === 1 && end.time > moving.time && end.redshift > 1e7);
      await page.waitForFunction(() => document.querySelector('#probe-zone').textContent.includes('已抵达视界'));
      const chart = page.locator('.probe-figure');
      await chart.scrollIntoViewIfNeeded();
      assert.ok((await page.locator('#probe-radius-line').getAttribute('points')).split(' ').length > 10);
      await screenshot('curves');
      await page.locator('.probe-note').scrollIntoViewIfNeeded();
      assert.match(await page.locator('.probe-note').innerText(), /真空类时测地线.*光行时差.*弯曲光线/);
      await page.locator('#close-probe').click();
      await page.evaluate(() => window.observatory.setTime(24));
      const offAgain = await canvasOnly();
      // A handful of near-critical GPU samples can round differently after redraw.
      const offResidual = pixelDiff(off, offAgain, 8).changed;
      assert.ok(offResidual <= 4, `${name} disabled overlay changes ${offResidual} default pixels`);
      let kerr;
      if(name==='desktop'){
        await page.evaluate(()=>window.observatory.setSpin(.94));
        await page.locator('#probe-button').click();
        await page.locator('#probe-preset').selectOption('radial');
        const initial=(await read()).probe;
        await page.locator('#probe-run').click();
        const samples=[initial];
        for(const radius of [6.6,4,2,1.15]){
          await page.waitForFunction(value=>window.observatory.getState().probe.radius<value,radius,{timeout:90000});
          samples.push((await read()).probe);
        }
        await page.evaluate(()=>window.observatory.setPaused(true));
        const rotating=(await read()).probe;
        const curve=samples.map(({radius,angle,tau})=>({radius,angle,tau}));
        const angularRates=curve.slice(1).map((sample,i)=>(sample.angle-curve[i].angle)/(sample.tau-curve[i].tau));
        assert.ok(angularRates.every((speed,i)=>speed>0&&(!i||speed>angularRates[i-1])));
        kerr={spin:.94,initialAngle:initial.angle,angle:rotating.angle,properTime:rotating.tau,curve,angularRates};
        await screenshot('kerr-dragging');
      }
      assert.deepEqual(errors, []);
      report.push({ name, width, height, delta, trail, offResidual, zones, iscoRadius: isco.radius, end, layout, kerr });
      await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
      console.log(name, 'probe passed', delta, trail);
    } catch (error) {
      await screenshot('failure').catch(() => {});
      await writeFile(`${out}/failure-${name}.json`, JSON.stringify({ errors, error: error.stack, state: await read().catch(() => null) }, null, 2));
      throw error;
    } finally {
      await context.close();
    }
  }
  const desktop=report.find(item=>item.name==='desktop');
  if(desktop){
    desktop.occlusion=await verifyOcclusion();
    console.log('Kerr foreground transfer',JSON.stringify(desktop.occlusion));
    await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));
  }
} finally {
  await browser.close();
}
