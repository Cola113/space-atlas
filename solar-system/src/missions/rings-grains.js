// A close-up *illustration*, not a magnified photograph. The background
// light is driven by the measured profile; the little ice bodies merely
// explain what intercepts it. Never infer particle sizes or counts from τ.
function random(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}

function tile(w) {
  const c = document.createElement('canvas');
  c.width = c.height = w;
  return c;
}

// A small set of frosted sprites. Sample the height of a chipped ellipsoid
// and shade its finite-difference normal, with warm light on the sunward
// faces and a muted blue bounce in shadow. Generated once, on first use.
function ice(seed) {
  const c = tile(112), n = c.width, rnd = random(seed);
  const ctx = c.getContext('2d'), img = ctx.createImageData(n,n);
  const field = new Float32Array(n*n);
  const waves = Array.from({length:6}, (_, i) => {
    const a = rnd()*Math.PI, k = 4 * 1.85 ** i;
    return [k*Math.cos(a),k*Math.sin(a),rnd()*Math.PI*2,0.68/k];
  });
  const squash = .64 + rnd()*.34, skew = rnd()*.46-.23;
  const facets = Array.from({length:7}, (_,i) => {
    const a = (i+rnd()*.7)*2*Math.PI/7;
    return [Math.cos(a),Math.sin(a),.69 + rnd()*.28];
  });
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const u = (2*x/n-1)*1.23, v = (2*y/n-1)*1.23/squash + skew*u;
    const r2 = u*u+v*v;
    if (r2>1.3) continue;
    let rough=0;
    for (const [a,b,p,gain] of waves) rough += gain*Math.sin(u*a+v*b+p);
    let h = 1-r2+.65*rough;
    for (const [a,b,d] of facets) h = Math.min(h,1.45*(d-u*a-v*b)+.27*rough);
    if (h>0) field[y*n+x] = Math.sqrt(h) + .48*rough + .024*(rnd()-.5);
  }
  for (let i=n+1; i<n*(n-1)-1; i++) {
    const h = field[i];
    if (h<=0) continue;
    const dx = 22*(field[i-1]-field[i+1]), dy = 22*(field[i-n]-field[i+n]);
    const m = Math.hypot(dx,dy,1);
    const light = Math.max(0,(.36-dx*.52-dy*.78)/m);
    const rim = (1-1/m)**2, sparkle = rnd()**7*light;
    const glow = .18+.56*light+rim*.55+.22*sparkle;
    const v = glow*(.65+.35*Math.min(h*5,1))*(.8+.25*rnd());
    img.data.set([8+v*265,20+v*258,32+v*245,255],i*4);
  }
  ctx.putImageData(img,0,0);
  return c;
}

function glow(ctx, radius, color) {
  const g = ctx.createRadialGradient(0,0,0,0,0,radius);
  for (const [p,c] of color) g.addColorStop(p,c);
  ctx.fillStyle = g;
  ctx.fillRect(-radius,-radius,radius*2,radius*2);
}

function star(ctx, strength) {
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx,142,[[0,'#ffffff'],[.06,'#a5e5ff'],[.2,'#62b8ff96'],[.5,'#3784f330'],[1,'#0e348100']]);
  for (let i=0;i<8;i++) {
    const extent = i%2 ? 54 : i%4 ? 95 : 137;
    const g = ctx.createLinearGradient(0,0,extent,0);
    g.addColorStop(0,'#ffffff'); g.addColorStop(1,'#72baff00');
    ctx.fillStyle = g;
    ctx.beginPath();ctx.moveTo(0,-3);ctx.lineTo(extent,0);ctx.lineTo(0,3);ctx.fill();
    ctx.rotate(Math.PI/4);
  }
  ctx.restore();
}

export function createIceLens(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const rnd = random(235792);
  const rocks = Array.from({length:9},(_,i)=>ice(123456+i*1237));
  const background = tile(480), field = background.getContext('2d');
  field.translate(240,240);
  field.fillStyle='#030812';field.fillRect(-240,-240,480,480);
  glow(field,300,[[0,'#122842'],[1,'#090e1c00']]);
  for (let i=0;i<180;i++) {
    field.fillStyle='rgba(205,232,255,'+(.10+rnd()*.55)+')';
    const s = .75+rnd()*2;
    field.fillRect(rnd()*480-240,rnd()*480-240,s,s);
  }
  const particles=[];
  // Finer bodies silhouette a distant sheet; the larger ones have parallax
  // as the selected sightline moves. Draw in painter's order, back to front.
  for (const [size,count] of [[9,180],[24,80],[60,32],[105,12]]) {
    for (let i=0;i<count;i++) {
      const x = rnd()*560-280, y = rnd()*550-275;
      particles.push({x,y,size:size*(.55+rnd()*.8),sprite:rocks[i%9],angle:rnd()-.5});
    }
  }
  particles.push(
    {x:118,y:66,size:153,sprite:rocks[3],angle:-.33},
    {x:-144,y:-72,size:166,sprite:rocks[6],angle:.35},
    {x:-3,y:8,size:165,sprite:rocks[5],angle:.2},
  );
  let previous;
  return (transmission,radius) => {
    const strength = Math.sqrt(transmission), key = radius+':'+strength;
    if (key===previous) return;
    previous = key;
    ctx.setTransform(1,0,0,1,240,240);
    ctx.drawImage(background,-240,-240);
    const shift=22*Math.sin(radius*.00031);
    for (const {x,y,size,sprite,angle} of particles) {
      // Slightly oblique across the lens, echoing the orientation of the
      // ring plane. A clear view opens up in a gap, closes in a dense band.
      const side = y+.32*x>=0 ? 1 : -1;
      const spread = (122+size*.38)*strength;
      const px = x+shift*size/160+.22*spread*side;
      const py = y*(1-.49*strength)+spread*side;
      if (Math.hypot(px,py)>242+size*.6) continue;
      ctx.save();ctx.translate(px,py);ctx.rotate(angle);
      ctx.globalAlpha = Math.min(1,.43+size*.012);
      ctx.drawImage(sprite,-size/2,-size/2,size,size);
      ctx.restore();
    }
    // The flare is an exposure cue (sqrt mapping, like the main reticle).
    star(ctx,strength);
    glow(ctx,242,[[0,'#0d1b3100'],[.76,'#0d1b3100'],[.98,'#020d1d66'],[1,'#9ddaff36']]);
  };
}
