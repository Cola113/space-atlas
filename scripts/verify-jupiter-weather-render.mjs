// Hold camera, attitude and lighting fixed. Measure motion in the rendered
// cloud texture around each annotated eye, not the planet's overall rotation.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { launchBrowser } from './browser-launch.mjs';
import { JUPITER_POLES } from '../solar-system/src/jupiter-poles.js';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5191';
const output = new URL('../test-results/jupiter-weather/render/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await launchBrowser();
const size = 768;
const errors = [];

function difference(a, b, lo = 0, hi = size) {
  let sum = 0, count = 0;
  for (let y = 0; y < size; ++y) for (let x = 0; x < size; ++x) {
    const r = Math.hypot(x - size/2, y - size/2);
    if (r < lo || r >= hi) continue;
    sum += Math.abs(a[y*size+x] - b[y*size+x]);
    count++;
  }
  return sum / count;
}

// Find the best angular registration over each inner cloud wall. Positive
// means CCW in the camera, whose image rows run downwards.
function rotations(before, after, pole, scale) {
  const px = 2 * pole.extentDeg / pole.size * scale;
  return pole.cells.map(([x,y,r], index) => {
    const cx = size/2 + (x - pole.size/2) * px;
    const cy = size/2 + (y - pole.size/2) * px;
    const sample = (img, rad, a) => {
      const u = Math.floor(cx + rad*Math.cos(a)), v = Math.floor(cy - rad*Math.sin(a));
      return img[v*size+u];
    };
    const scores = [];
    for (let deg = -45; deg <= 45; deg++) {
      let sum = 0;
      for (let ring = .25; ring < .62; ring += .055) for (let k=0; k<96; k++) {
        const a = k*Math.PI/48, radius = px*r*ring;
        sum += Math.abs(sample(before,radius,a)-sample(after,radius,a+deg*Math.PI/180));
      }
      scores.push({deg, sum});
    }
    const best = scores.reduce((a,b) => a.sum < b.sum ? a : b);
    return { index, deg:best.deg, gain:1-best.sum/scores[45].sum };
  });
}

try {
  const page = await browser.newPage({viewport:{width:size,height:size}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
  await page.route('**/__jupiter-weather-probe', route=>route.fulfill({contentType:'text/html',body:'<style>body{margin:0}</style>'}));
  await page.goto(base + '/__jupiter-weather-probe');
  const scale = await page.evaluate(async size => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const {patchJupiterWeather, createJupiterWeatherUniforms, JUPITER_POLAR_MAP_URLS} = await import('/solar-system/src/jupiter-weather.js');
    const {bodyModels} = await import('/solar-system/src/body-models.js');
    const {createBodyGeometry} = await import('/solar-system/src/body-geometry.js');
    const {bindPhysicalSun} = await import('/solar-system/src/physical-lighting.js');
    const {bindSkyDepth} = await import('/solar-system/src/surface/sky-depth.js');
    const renderer = new THREE.WebGLRenderer({preserveDrawingBuffer:true,antialias:true});
    renderer.setSize(size,size);
    document.body.append(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1,1,1,-1,.1,10);
    const light = new THREE.DirectionalLight('white',2.1);
    scene.add(light,new THREE.AmbientLight('white',.018));
    const loader = new THREE.TextureLoader();
    const [map,north,south] = await Promise.all(['/solar-system/textures/8k_jupiter.jpg',
      JUPITER_POLAR_MAP_URLS.north,JUPITER_POLAR_MAP_URLS.south].map(url=>loader.loadAsync(url)));
    for (const tex of [map,north,south]) tex.colorSpace = THREE.SRGBColorSpace;
    map.wrapS=THREE.RepeatWrapping;
    const u = createJupiterWeatherUniforms();
    u.uJupiterNorthPoleMap.value=north;u.uJupiterSouthPoleMap.value=south;
    u.uJupiterLightningEnabled.value=0;
    const materials=[new THREE.MeshStandardMaterial({map,roughness:1}),new THREE.MeshLambertMaterial({map})];
    for (const material of materials) {
      patchJupiterWeather(material,u);
      bindPhysicalSun(material,light.position);
    }
    bindSkyDepth(materials[1],{value:1e5},{value:new THREE.Vector2(100,20)});
    const model=bodyModels.jupiter;
    const mesh = new THREE.Mesh(createBodyGeometry(model,new THREE.SphereGeometry(1,256,160)),materials[0]);
    scene.add(mesh);
    const half=.211;
    window.renderPole=({side,time=0,enabled=true,loaded=true,sky=false,wide=false,night=false})=>{
      const s=side==='north'?1:-1;
      camera.zoom=1/(wide ? .77 : half);
      camera.updateProjectionMatrix();
      camera.position.set(0,s*3,0);camera.up.set(0,0,-s);camera.lookAt(0,0,0);
      light.position.set(.23,s*(night?-1:1),.15).normalize();
      u.uJupiterSunLocal.value.copy(light.position);
      u.uJupiterTime.value=time;
      u.uJupiterEnabled.value=Number(enabled&&!sky);
      u.uJupiterNorthPoleReady.value=u.uJupiterSouthPoleReady.value=Number(loaded);
      mesh.material=materials[Number(sky)];
      renderer.render(scene,camera);
    };
    return model.shape[1] * Math.PI/180 * size/(2*half);
  },size);
  const report={};
  for (const side of ['north','south']) {
    async function frame(tag,options={}) {
      await page.evaluate(o=>window.renderPole(o),{side,...options});
      if (errors.length) throw Error(errors.join('\n'));
      const png = await page.locator('canvas').screenshot();
      if (tag) await writeFile(new URL(side+'-'+tag+'.png',output),png);
      return sharp(png).greyscale().raw().toBuffer();
    }
    const start=await frame('start'), later=await frame('moving',{time:4});
    const spins=rotations(start,later,JUPITER_POLES[side],scale);
    console.log(side,spins);
    assert.ok(spins.every(c=> (side==='north'?c.deg:-c.deg)>1 && c.gain>0), 'wrong spin or stationary eye');
    assert.ok(new Set(spins.map(c=>c.deg)).size>2,'all eyes locked to one rate');
    // Browser compositing may differ by one 8-bit level on isolated pixels.
    assert.ok(difference(later,await frame(null,{time:4}))<.001);
    const quiet=await frame('off',{enabled:false});
    assert.ok(difference(quiet,await frame(null,{time:998,enabled:false}))<.001);
    const sky=await frame('sky',{sky:true});
    assert.ok(difference(sky,await frame(null,{time:11,sky:true}))<.001);
    const fallback=await frame('fallback',{loaded:false,time:2});
    assert.ok(difference(fallback,await frame(null,{loaded:false,time:7}))>.6);
    const wide=await frame('wide',{wide:true}),wide2=await frame(null,{wide:true,time:5});
    // 75-80, 70-75, 65-70, 60-65 and 55-60 degrees of latitude.
    const bands=[10,15,20,25,30].map(d=>difference(wide,wide2,scale*.211/.77*d,scale*.211/.77*(d+5)));
    console.log(side,'mean changes by latitude',bands);
    assert.ok(bands.every(x=>x>.15),'frozen band outside the pole');
    const dark=await frame('night',{night:true});
    assert.ok(Math.max(...dark.subarray(0,10000))<70,'self-lit polar clouds');
    const late=await frame('long',{time:3600});
    const jump=difference(late,await frame(null,{time:3599.985}));
    assert.ok(jump<1.5,'visible reset at 12 s phase wrap');
    assert.ok(difference(start,late)>1);
    report[side]={spins,bands,jump};
  }
  assert.deepEqual(errors,[]);
  await writeFile(new URL('report.json',output),JSON.stringify(report,null,2));
} finally {
  await browser.close();
}
