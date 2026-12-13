import { clamp } from './model.js';
import { landscape, randomStream } from './scenery.js';

const TAU = Math.PI * 2;
function disc(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}
function radial(ctx, x, y, r, stops) {
  const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, color] of stops) fill.addColorStop(at, color);
  return fill;
}

// Generate a reusable luminous shell, not a purported photo of the 2027
// corona. A seeded set of curved, tapered streamers prevents flickering.
function buildCorona() {
  const layer = document.createElement('canvas');
  layer.width = layer.height = 1024;
  const ctx = layer.getContext('2d'), rand = randomStream(20270802);
  ctx.translate(512, 512);
  ctx.scale(128, 128);
  disc(ctx, 0, 0, 4, radial(ctx, 0, 0, 4, [
    [0,'#fff'], [.255, '#fff'], [.278, '#f4faffca'], [.31, '#d3eeff84'],
    [.37, '#adceec40'], [.5, '#9abcd920'], [.78, '#719bda08'], [1, '#223e7e00'],
  ]));
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 2900; i++) {
    const t = rand()*TAU, side = Math.cos(2*t+.8);
    const peak = .5 + .25*side + .19*Math.cos(7*t+.2) + .14*Math.cos(13*t+2.9);
    const curl = .39*Math.sin(2*t+.8) - .23*Math.sin(7*t+.2);
    const reach = Math.min(4, 1.06 + (.52 + 2.6*peak)*(.14 + rand()**2));
    ctx.save();
    ctx.rotate(t);
    const fade = ctx.createLinearGradient(1, 0, reach, 0);
    fade.addColorStop(0, '#fbefff');
    fade.addColorStop(.32, '#c7e8ff66');
    fade.addColorStop(1, '#a6ccff00');
    const w = .002 + rand()**3*.031;
    ctx.fillStyle = fade;
    ctx.globalAlpha = .015 + rand()**3*.105;
    const bend = (reach - 1)*curl;
    ctx.beginPath();
    ctx.moveTo(1, -w);
    ctx.quadraticCurveTo(1.26, -w*.8, reach, bend);
    ctx.quadraticCurveTo(1.23, w*.8, 1, w);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  // Rose-coloured prominence loops peak just beyond the apparent lunar limb.
  for (const t of [.25, 1.05, 1.48, 2.3, 2.42, 3.88, 4.6, 5.51]) {
    ctx.save();
    ctx.rotate(t);
    const h = .105 + rand()**2*.11;
    for (let i = 0; i < 16; i++) {
      ctx.strokeStyle = '#ff344958';
      ctx.lineWidth = .004 + rand()*.013;
      ctx.beginPath();
      ctx.moveTo(1.02, -.08 + rand()*.12);
      ctx.bezierCurveTo(1+h, -.1*rand(), 1+h*rand(), rand()*.075, 1.02, .07);
      ctx.stroke();
    }
    ctx.restore();
  }
  return layer;
}

function flash(ctx, x, y, r, alpha) {
  if (alpha < .003) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x,y);
  ctx.rotate(-.24);
  ctx.globalCompositeOperation = 'lighter';
  const flare = radial(ctx, 0, 0, r, [
    [0, '#fff'], [.045,'#ffffffef'], [.15, '#ffdfa986'], [.47,'#f2954630'], [1,'#ee764a00'],
  ]);
  disc(ctx, 0, 0, r, flare);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(TAU/8);
    ctx.save();
    ctx.scale(i === 3 ? 1.7 : .9, .032);
    disc(ctx, 0, 0, r, flare);
    ctx.restore();
  }
  ctx.restore();
}

// Draw only the part of the photosphere not eclipsed. During partial phases
// the unilluminated Moon is not a second black disc on a blue daytime sky.
function sun(ctx, x, y, r, sky, paint) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x,y,r,0,TAU);
  ctx.clip();
  ctx.beginPath();
  ctx.rect(x-r-1,y-r-1,2*r+2,2*r+2);
  ctx.moveTo(x + (sky.dx + sky.ratio)*r, y + sky.dy*r);
  ctx.arc(x + sky.dx*r, y + sky.dy*r, sky.ratio*r, 0, TAU);
  ctx.clip('evenodd');
  ctx.fillStyle = paint;
  ctx.fillRect(x-r-1,y-r-1,2*r+2,2*r+2);
  ctx.restore();
}

function eclipse(ctx, x, y, radius, sky, corona) {
  const r = radius, mx = x + sky.dx*r, my = y + sky.dy*r, mr = sky.ratio*r;
  const total = clamp(1 - Math.max(0,sky.gap)*23, 0, 1);
  const bead = clamp(1 - Math.abs(sky.gap-.003)/.015, 0, 1);
  if (total > 0) {
    ctx.globalAlpha = total;
    // Fade only the visible corona, never the flares hidden behind the Moon.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 4*r, y - 4*r, 8*r, 8*r);
    ctx.moveTo(mx+mr, my);
    ctx.arc(mx, my, mr, 0, TAU);
    ctx.clip('evenodd');
    ctx.drawImage(corona, x - 4*r, y - 4*r, 8*r, 8*r);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(mx,my,mr,0,TAU);
    ctx.lineWidth = Math.max(2,r*.025);
    ctx.strokeStyle = '#fffefa';
    ctx.stroke();
    disc(ctx, mx, my, mr, radial(ctx, mx, my, mr, [[0,'#020511'], [.93,'#030814'], [1,'#070d1c']]));
    ctx.globalAlpha = 1;
  }
  if (sky.gap > 0) {
    // Shift the scattered light toward the last visible crescent.
    const amount = Math.min(1, Math.sqrt(sky.gap)*2.9);
    const offset = r*clamp(1 - sky.gap*.57, 0, .96);
    const a = x - Math.cos(sky.angle)*offset, b = y - Math.sin(sky.angle)*offset;
    ctx.globalAlpha = amount;
    disc(ctx,a,b,r*3.6,radial(ctx, a,b,r*3.6,
      [[0,'#fffbe688'], [.34,'#ffe7983a'], [.62,'#ffebbb14'], [1,'#eca94a00']]));
    ctx.globalAlpha = 1;
    sun(ctx,x,y,r,sky,radial(ctx,x,y,r,[[0,'#fffef9'],[.78,'#fff2bf'],[.95,'#ffda78'],[1,'#ffae57']]));
  }
  flash(ctx,x - r*Math.cos(sky.angle),y - r*Math.sin(sky.angle),r*.78,bead);
}

export function createSkyRenderer(canvas, strip) {
  const ctx = canvas.getContext('2d'), band = strip.getContext('2d');
  const corona = buildCorona();
  let day, night, key;
  function draw(sky, terrain) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, Math.max(1.35, window.devicePixelRatio), 1700/Math.max(width, height));
    const w = Math.round(width*dpr), h = Math.round(height*dpr);
    const next = [terrain, w, h].join(':');
    if (next !== key) {
      key = next;
      canvas.width = w;
      canvas.height = h;
      day = landscape(w, h, terrain, false);
      night = landscape(w, h, terrain, true);
    }
    // An illustrative long-lens composition compresses the sky to leave
    // room for the horizon. Both discs always share the same magnification.
    const x = w*.5, y = h*(.52 - sky.altitude*.00155);
    const r = Math.min(w*.18, h*.198);
    ctx.drawImage(night, 0, 0);
    const light = Math.pow(clamp(sky.gap*1.9, 0, 1), .43);
    if (light > 0) {
      ctx.globalAlpha = light;
      ctx.drawImage(day,0,0);
      ctx.globalAlpha = 1;
    }
    eclipse(ctx,x,y,r,sky,corona);
  }
  function film(phases, sky, fraction) {
    const w = strip.clientWidth, h = strip.clientHeight;
    if (!w || !h) return;
    if (strip.width !== w*2 || strip.height !== h*2) {
      strip.width = w*2;
      strip.height = h*2;
    }
    band.setTransform(2,0,0,2,0,0);
    band.clearRect(0,0,w,h);
    const r = Math.min(11, (w-36)/(phases.length-1)*.29, h*.25);
    const mark = 18 + (w-36)*fraction;
    function badge(s,x) {
      if (s.phase === 'total') {
        band.drawImage(corona, x-3*r,h/2-3*r,6*r,6*r);
        disc(band,x,h/2,r*.78,'#070e1c');
      } else {
        disc(band,x,h/2,r,'#28364b');
        sun(band,x,h/2,r,s,'#ffe5a0');
      }
    }
    phases.forEach((s,i) => {
      const x = 18 + (w-36)*i/(phases.length-1);
      if (Math.abs(x-mark) > 18+r) badge(s,x);
    });
    badge(sky,mark);
  }
  return {
    draw, film,
    dispose() {
      day = night = null;
      corona.width = canvas.width = strip.width = 0;
    },
  };
}
