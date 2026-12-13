// Procedural atmospheres and foregrounds. They help show the change in
// exposure, not a forecast of weather, local terrain or astronomical seeing.
// The two offscreen paintings for a station are cached while moving the Moon.
export function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function vertical(ctx, top, bottom, stops) {
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
}

function clouds(ctx, width, horizon, night, rand) {
  for (let i = 0; i < 37; i++) {
    const x = rand()*width, y = horizon*(.64 + .35*rand());
    const length = (.03 + .21*rand())*width;
    const h = (.01 + rand()*.035)*horizon;
    if (Math.abs(x - width/2) < width/5 && y < horizon*.86) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(.045*(rand() - .5));
    ctx.scale(length, h);
    for (let l = 0; l < 3; l++) {
      ctx.fillStyle = night ? ['#43304c30','#ffb39f33','#ffc59d24'][l]
        : ['#d7ebf438','#fffaf458','#fffffb29'][l];
      ctx.beginPath();
      ctx.moveTo(-1, 0);
      ctx.bezierCurveTo(-.54, .08, -.48, -rand(), -.1, -.25);
      ctx.bezierCurveTo(.23, -rand(), .53, -.06, 1, -.06);
      ctx.quadraticCurveTo(.05, .16, -1, 0);
      ctx.fill();
      ctx.translate(-.11, -.09);
    }
    ctx.restore();
  }
}

function dunes(ctx, width, height, horizon, night, rand) {
  const shades = night ? ['#ac6472','#724463','#463456','#24223f','#16172f','#0a1023']
    : ['#ecd2ad','#e2b47c','#da985e','#c57f47','#97502f','#632820'];
  const light = night ? ['#ffc186','#db8373','#985a6e','#603555','#35203e','#171634']
    : ['#ffecd3','#ffd79d','#ffc979','#ffbb6e','#f5a04d','#d67138'];
  for (let layer = 0; layer < 6; layer++) {
    const n = 290, ridge = [], facet = [];
    const a = rand()*6, b = rand()*6, f = 7 + 16/(layer+1);
    for (let i = 0; i <= n; i++) {
      const u = i/n;
      const wave = Math.sin(a + f*u)*.5 + Math.sin(b + f*2.2*u)*.26;
      const slope = Math.sin(a + u*6)*(1 - Math.sin(Math.PI*u));
      const grain = (rand()-.5)*.0018;
      const y = horizon + height*(-.029 + layer*.042 + wave*(.014 + layer*.009)
        + slope*.11 + grain + .006*Math.sin(u*47 + b));
      ridge.push([width*u, y]);
      facet.push([width*u, y+height*(.014 + layer*.005)*(1 + Math.cos(u*f + a + .4))]);
    }
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (const [x,y] of ridge) ctx.lineTo(x,y);
    ctx.lineTo(width, height);
    ctx.fillStyle = shades[layer];
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(...ridge[0]);
    for (const [x,y] of ridge) ctx.lineTo(x,y);
    for (let i = n; i >= 0; i--) ctx.lineTo(...facet[i]);
    ctx.fillStyle = light[layer];
    ctx.fill();
    // Fine wind-carved ripples catch the grazing light.
    ctx.fillStyle = night ? '#f6b86d0d' : '#ffd49f20';
    for (let i = 0; i < 170; i++) {
      const [x,y] = ridge[Math.floor(n*rand())];
      ctx.fillRect(x, y + height*rand()*.05, width*rand()*.026, .5);
    }
  }
}

// An acacia and its irregular crown give the foreground a human scale.
function acacia(ctx, width, height, night, rand) {
  const size = Math.min(height/420, width/610);
  ctx.save();
  ctx.translate(.155*width, height*.975);
  ctx.scale(size, size);
  ctx.lineCap = 'round';
  ctx.strokeStyle = ctx.fillStyle = night ? '#101329' : '#552c23';
  for (const [x,y] of [[-38,-58],[-17,-66],[5,-70],[24,-65],[34,-58]]) {
    ctx.beginPath();
    ctx.moveTo(0,20);
    ctx.bezierCurveTo(-7,-22,8,-36,5,-42);
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(3,-34);
    ctx.quadraticCurveTo(x*.78,-47,x,y);
    ctx.stroke();
    for (let i=0; i<24; i++) {
      const a = rand()*2-1;
      ctx.beginPath();
      ctx.ellipse(x+15*a,y+5*a*a+rand()*4,1+8*rand(),1+3*rand(),a*.35,0,2*Math.PI);
      ctx.fill();
    }
  }
  ctx.restore();
}

function ocean(ctx, width, height, horizon, night, east, rand) {
  ctx.fillStyle = vertical(ctx, horizon, height, night
    ? [[0, '#965565'], [.2, '#452e51'], [1, '#070f21']]
    : [[0, '#4d9fbd'], [.26, '#17749b'], [1, '#103d5e']]);
  ctx.fillRect(0, horizon, width, height-horizon);
  for (let i = 0; i < 2400; i++) {
    const depth = rand()**1.2, x = width*rand();
    const y = horizon + depth*(height-horizon);
    const glint = Math.abs(x/width-.5) < (rand()**2)*(.045 + .18*depth);
    ctx.fillStyle = glint ? (night ? '#ffcb9b' : '#fffbe4') : (night ? '#fabbbf' : '#84deff');
    ctx.globalAlpha = (.16 + .75*rand())*(glint ? 1 : .23);
    ctx.fillRect(x, y, (1+depth*6)*rand()*width/250, .4 + depth*1.1);
  }
  ctx.globalAlpha = 1;
  // A tiny silhouette on the water gives the change in brightness a scale.
  ctx.save();
  ctx.translate(width*(east ? .24 : .81), horizon + .046*height);
  const size = Math.min(height/435, width/620);
  ctx.scale(east ? -size : size, size);
  ctx.fillStyle = night ? '#0c1327' : '#183b54';
  ctx.beginPath();
  ctx.moveTo(-34, -8);
  ctx.lineTo(32, -8);
  ctx.lineTo(21, 0);
  ctx.lineTo(-24, 0);
  ctx.fill();
  ctx.fillRect(-3, -66, 1.5, 62);
  ctx.beginPath();
  ctx.moveTo(-5, -62);
  ctx.quadraticCurveTo(-29, -33, -29, -13);
  ctx.lineTo(-5, -10);
  ctx.moveTo(0, -57);
  ctx.quadraticCurveTo(10, -34, 25, -12);
  ctx.lineTo(0, -12);
  ctx.fillStyle = night ? '#25233b' : '#fff2d0';
  ctx.fill();
  ctx.restore();
}

export function landscape(width, height, terrain, night) {
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const ctx = layer.getContext('2d');
  const rand = randomStream(terrain === 'west' ? 26 : terrain === 'east' ? 8 : 112);
  const horizon = Math.round(height*.795);
  ctx.fillStyle = vertical(ctx, 0, horizon, night
    ? [[0, '#03081a'], [.51, '#0c1931'], [.75, '#20395a'], [.86, '#54557d'],
      [.935, '#ad6175'], [.98, '#f39765'], [1, '#ffdc85']]
    : [[0, '#10397a'], [.5, '#3086ca'], [.78, '#69b5e4'], [.94,'#acd9ec'], [1, '#ffeed0']]);
  ctx.fillRect(0, 0, width, height);
  clouds(ctx, width, horizon, night, rand);
  if (terrain === 'dunes') {
    dunes(ctx, width, height, horizon, night, rand);
    acacia(ctx, width, height, night, rand);
  }
  if (terrain === 'west' || terrain === 'east') ocean(ctx, width, height, horizon, night, terrain === 'east', rand);
  if (terrain === 'haze') {
    ctx.fillStyle = vertical(ctx, horizon, height, night
      ? [[0,'#bf7068'],[.25,'#553749'],[1,'#060e21']]
      : [[0,'#dfe3da'],[1,'#7891ae']]);
    ctx.fillRect(0, horizon, width, height-horizon);
  }
  // An eastern morning and a western afternoon have distinct palettes;
  // both are art direction, not site-specific scattering predictions.
  if (terrain === 'west' || terrain === 'east') {
    const tint = terrain === 'west' ? '#399bde' : '#e55331';
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = .56;
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  return layer;
}
