// Standalone, loopback-only optical-bench test. No server or account required.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { createServer } from 'vite';
import { launchBrowser } from './browser-launch.mjs';

const dir = process.env.ATLAS_RINGS_OUTPUT || 'test-results/saturn-rings';
await mkdir(dir, { recursive: true });
const server = await createServer({
  configFile: false, appType: 'custom', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { include: ['three'], noDiscovery: true },
});
server.middlewares.use((req,res,next)=>{
  if (req.url!=='/bench') return next();
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end(`<!doctype html><html lang="zh-CN"><head>
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <link rel="icon" href="data:,">
  </head><body>
    <button id="launch">Open</button>
    <script type="module">
      import '/platform/tokens.css';
      import '/solar-system/src/style.css';
      import '/solar-system/src/controls-layout.css';
      import '/solar-system/src/photo-gallery.css';
      window.closedByUser=0;
      document.getElementById('launch').onclick=async()=>{
        const {openSaturnRings}=await import('/solar-system/src/missions/saturn-rings.js');
        window.abort=new AbortController();
        window.lab=openSaturnRings({signal:abort.signal,onClose:()=>window.closedByUser++});
      };
    </script>
  </body></html>`);
});
const browser = await launchBrowser();

async function check(phone) {
  const viewport = phone ? {width:390,height:844} : {width:1280,height:720};
  const page = await browser.newPage({
    viewport, deviceScaleFactor: phone ? 2 : 1, isMobile:phone, hasTouch:phone,
  });
  try {
    const errors = [], urls = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>urls.push(req.url()));
    const settle = () => page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    const state = () => page.evaluate(()=>window.lab.snapshot());
    const shot = async name => {
      await settle();
      const controls=await page.locator('.oc-lab button:visible,.oc-lab input:visible,.oc-reticle').evaluateAll(nodes=>nodes.map(n=>{
        const b=n.getBoundingClientRect();
        return [n.outerHTML.slice(0,100),b.left,b.top,b.right-innerWidth,b.bottom-innerHeight];
      }));
      for (const [which,x,y,right,bottom] of controls) {
        assert.ok(x>=-1 && y>=-1 && right<=1 && bottom<=1, name+' clipped: '+which);
      }
      return page.screenshot({ path:join(dir,name+'.png'),scale:'css' });
    };
    const act = async selector => { await page.locator(selector).click(); await settle(); };
    const center = async () => {
      const b=await page.locator('.oc-reticle').boundingBox();
      return {x:b.x+b.width/2,y:b.y+b.height/2};
    };
    const intensity = async buf => {
      const {x,y}=await center(), {width,data}=PNG.sync.read(buf);
      return data[4*(Math.floor(y)*width+Math.floor(x))+2];
    };
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/bench');
    assert.ok(!urls.some(u=>/rings|ring-tau|saturn.jpg/.test(u)));
    await act('#launch');
    await page.waitForFunction(()=>window.lab?.snapshot().texture, null, {timeout:12000});
    await shot(phone ? 'phone-play':'desktop-play');
    assert.equal(await page.locator('.oc-readout').isVisible(),false);
    const centreLight=()=>page.locator('.oc-loupe canvas').evaluate(canvas=>{
      const rgba=canvas.getContext('2d').getImageData(232,232,16,16).data;
      return rgba.filter((_,i)=>i%4===2).reduce((a,b)=>a+b,0)/256;
    });
    await act('[data-ring="B 环"]');
    assert.ok((await state()).transmission<.001);
    const unlit=await centreLight();
    assert.match(await page.locator('.oc-cause b').innerText(),/挡住/);
    await shot(phone?'phone-ice':'desktop-ice');
    await act('.oc-lens');
    assert.ok(await centreLight()>unlit+35,'light broke through the ring but not the enlarged view');
    assert.match(await page.locator('.oc-cause b').innerText(),/穿过/);
    await shot(phone?'phone-clear':'desktop-clear');
    await act('[data-ring="恩克缝"]');
    assert.ok((await state()).transmission>.98);
    await act('.lab-more-toggle');
    await act('[data-action=reset]');
    await shot(phone ? 'phone':'desktop');
    const init=await state();
    assert.equal(init.view,'rings');
    assert.ok(init.transmission>.75 && init.transmission<.77);
    await settle();
    assert.equal((await state()).frames,init.frames,'unattended rendering');

    if (phone) {
      const cdp = await page.context().newCDPSession(page);
      const touch = (type,...xs)=>cdp.send('Input.dispatchTouchEvent',{
        type, touchPoints:xs.map((x,id)=>({id,x,y:300})),
      });
      await touch('touchStart',155,245);
      await touch('touchMove',95,305);
      await touch('touchEnd');
      await settle();
      const zoom=await state();
      assert.ok(zoom.zoom>2.25&&zoom.zoom<2.4,'pinch');
      await act('[data-action=reset]');
      const p=await center();
      await touch('touchStart',p.x);
      await touch('touchMove',p.x-50);
      await touch('touchEnd');
      await settle();
      assert.ok((await state()).radius<init.radius-14000,'single-finger drag');
      await act('[data-action=reset]');
      for (const [width,height] of [[568,320],[640,360],[320,568],[360,640]]) {
        await page.setViewportSize({width,height});
        await shot('touch-'+width+'x'+height);
      }
      await act('[data-action=info]');
      await page.keyboard.press('Escape');
      await settle();
      assert.equal(await page.locator('#saturn-rings[open]').count(),1);
      assert.equal(await page.locator('.oc-help[open]').count(),0);
    } else {
      const p=await center();
      await page.mouse.move(p.x+7,p.y);
      await page.mouse.down();
      await page.mouse.move(p.x-140,p.y,{steps:6});
      await page.mouse.up();
      await settle();
      const moved=await state();
      assert.ok(Math.abs(moved.radius-(init.radius-147/(1280*(.927-.365))*66121))<130);
      assert.equal(moved.draws,init.draws,'moving only the star must not rerender the planet');
      await page.mouse.down();
      await page.mouse.move(p.x-140,p.y-100,{steps:5});
      await page.mouse.up();
      await settle();
      const tilted=await state();
      assert.ok(tilted.elevation>init.elevation+15);
      assert.equal(tilted.radius,moved.radius);
      await page.mouse.wheel(0,-200);
      await page.waitForFunction(()=>window.lab.snapshot().zoom>2.6);
      await act('[data-action=reset]');
      await act('[data-spot="1"]');
      const dark=await intensity(await shot('opaque-B'));
      assert.ok((await state()).transmission<1e-8);
      await act('[data-spot="3"]');
      const light=await intensity(await shot('encke'));
      assert.ok((await state()).transmission>.98);
      assert.ok(light>dark+48,`star did not brighten: ${dark} → ${light}`);
      await page.locator('.oc-graph canvas').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal((await state()).radius,133601);
      await page.keyboard.press('End');
      assert.equal((await state()).radius,140612);
      await act('[data-action=reset]');
      const before = await state();
      await page.locator('.oc-space').evaluate(node=>node.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
      await page.waitForFunction(()=>window.lab.snapshot().view==='strip');
      await shot('fallback');
      assert.equal((await state()).transmission,before.transmission);
      await act('[data-spot="4"]');
      assert.equal((await state()).name,'基勒缝');
    }
    await act('[data-action=close]');
    assert.equal(await page.locator('#saturn-rings').count(),0);
    assert.equal(await page.evaluate(()=>window.closedByUser),1);
    await act('#launch');
    await page.evaluate(()=>{window.abort.abort();window.lab.dispose();});
    assert.equal(await page.locator('#saturn-rings').count(),0);
    assert.equal(await page.evaluate(()=>window.closedByUser),1);
    assert.deepEqual(errors,[]);
    console.log(phone ? 'Touch OK':'Desktop OK');
  } finally {
    await page.close();
  }
}

try {
  await server.listen();
  await check(false);
  await check(true);
} finally {
  await browser.close();
  await server.close();
}
