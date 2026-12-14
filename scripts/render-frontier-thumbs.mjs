// Run against a local Vite development server to rebuild model-based dock thumbnails.
import { chromium } from 'playwright';
import sharp from 'sharp';
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'msedge'});
try {
  const page = await browser.newPage();
  const origin = process.argv[2] || 'http://127.0.0.1:5173';
  await page.goto(origin + '/solar-system/src/catalog.js');
  const renders = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { bodies } = await import('/solar-system/src/data.js');
    const { createBodyGeometry } = await import('/solar-system/src/body-geometry.js');
    const renderer = new THREE.WebGLRenderer({antialias:true, alpha:true});
    renderer.setSize(448,448);
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xfff4dd,3.6);
    sun.position.set(-2,3,2);
    scene.add(sun, new THREE.HemisphereLight(0xd5e3ff,0x5b6073,1.15));
    const camera = new THREE.OrthographicCamera(-1.045,1.045,1.045,-1.045,.1,10);
    camera.position.z = 4;
    const sphere = new THREE.SphereGeometry(1,128,96);
    const result = {};
    for (const body of bodies.filter(b=>b.frontier)) {
      const geometry = createBodyGeometry(body, sphere);
      const map = await new THREE.TextureLoader().loadAsync('/solar-system/textures/' + body.baseTexture);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.RepeatWrapping;
      const material = new THREE.MeshStandardMaterial({map, roughness:1, bumpMap:body.id==='arrokoth'?null:map, bumpScale:.008});
      const mesh = new THREE.Mesh(geometry,material);
      const angles = {selam:[.08,.13,-.33],dinkinesh:[.17,.29,-.33],apophis:[.3,.35,.44],atlas3i:[.19,-.36,-.21],arrokoth:[-1.47,0,.38],eros:[2.68,0,-.51],daphnis:[.5,.1,-.34],halley:[.3,.1,.44]};
      const [x,y,z] = angles[body.id] || [.45,1.3,-.38];
      mesh.rotation.set(x,y,z,'ZYX');
      scene.add(mesh);
      renderer.render(scene,camera);
      result[body.id] = renderer.domElement.toDataURL();
      scene.remove(mesh);
      geometry.dispose(); map.dispose(); material.dispose();
    }
    renderer.dispose();
    return result;
  });
  for (const [id, url] of Object.entries(renders)) {
    await sharp(Buffer.from(url.split(',')[1], 'base64')).resize(192).webp({quality:89})
      .toFile('public/solar-system/textures/thumbnails/' + id + '.webp');
    console.log(id);
  }
} finally {
  await browser.close();
}
