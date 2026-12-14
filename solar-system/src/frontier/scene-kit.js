import * as T from 'three';

const tau = 2 * Math.PI;
export function random(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
}

export function glow(parent, color, diameter, opacity = .68) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d'), grad = ctx.createRadialGradient(64,64,0,64,64,64);
  for (const [t,a] of [[0,1],[.09,.9],[.2,.42],[.44,.15],[.72,.045],[1,0]])
    grad.addColorStop(t, 'rgba(255,255,255,' + a + ')');
  ctx.fillStyle = grad; ctx.fillRect(0,0,128,128);
  const map = new T.CanvasTexture(c);
  const mat = new T.SpriteMaterial({ map, color, depthWrite:false, opacity, transparent:true, blending:T.AdditiveBlending });
  mat.userData.ownedMap = map;
  const sprite = new T.Sprite(mat);
  sprite.scale.setScalar(diameter);
  parent.add(sprite);
  return sprite;
}

export function points(parent, positions, colors, size, opacity = 1, attenuate = false) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors,colors.length===positions.length?3:4));
  const mat = new T.PointsMaterial({vertexColors:true, size, transparent:true, opacity, sizeAttenuation:attenuate, depthWrite:false});
  const cloud = new T.Points(geo,mat);
  parent.add(cloud);
  return cloud;
}

export function stars(scene) {
  const rng = random(888);
  for (let i=0; i<3; i++) {
    const pos=[], colors=[];
    for (let j=0;j<[7600,2500,320][i];j++) {
      const a=rng()*tau, b=Math.acos(2*rng()-1), d=140 + rng()*100;
      pos.push(d*Math.cos(a)*Math.sin(b), d*Math.sin(a)*Math.sin(b), d*Math.cos(b));
      const k=.28+rng()*.7;
      colors.push(k*(.51+rng()*.55),k*(.63+rng()*.4),k);
    }
    points(scene,pos,colors,[1,1.45,2][i],[.38,.58,.8][i]);
  }
}

export function line(scene, path, color, opacity = .65) {
  const geometry = new T.BufferGeometry().setFromPoints(path);
  const mat = new T.LineBasicMaterial({color, opacity, transparent:true, depthWrite:false});
  const curve = new T.Line(geometry,mat);
  scene.add(curve);
  return curve;
}

export function sun(ui) {
  const mesh = new T.Mesh(new T.SphereGeometry(.072,48,32),new T.MeshBasicMaterial({color:0xffefbf}));
  glow(mesh,0xffad45,1.4,.61);
  glow(mesh,0xffe8a9,.4,.78);
  ui.scene.add(mesh);
  return mesh;
}
