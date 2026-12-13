import { clamp } from './model.js';

const tau = Math.PI * 2;
const black = '#030405';
function smooth(value) {
  const t = clamp(value, 0, 1);
  return t*t*(3-2*t);
}

function disc(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fillStyle = fill;
  ctx.fill();
}

// Fade only the edges of the rectangular Dallas frame. The fine structure
// inside it comes from the exposure, including its asymmetric streamers.
function feather(photo) {
  const plate = document.createElement('canvas');
  const w = plate.width = photo.naturalWidth, h = plate.height = photo.naturalHeight;
  const ctx = plate.getContext('2d');
  ctx.drawImage(photo, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  for (const fade of [ctx.createLinearGradient(0,0,w,0), ctx.createLinearGradient(0,0,0,h)]) {
    fade.addColorStop(0, 'transparent');
    fade.addColorStop(.12, 'black');
    fade.addColorStop(.88, 'black');
    fade.addColorStop(1, 'transparent');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, h);
  }
  return plate;
}

function glow(ctx, x, y, r, color) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, color);
  light.addColorStop(.16, '#fff3d73b');
  light.addColorStop(1, '#fff3d700');
  disc(ctx, x, y, r, light);
}

export function createSkyRenderer(canvas, strip, repaint) {
  const ctx = canvas.getContext('2d', { alpha: false }), band = strip.getContext('2d');
  const plates = {};
  const images = ['corona', 'photosphere'].map(name => {
    const image = new Image();
    image.onload = () => {
      plates[name] = name === 'corona' ? feather(image) : image;
      if (plates.corona && plates.photosphere) canvas.dataset.plates = 'ready';
      repaint();
    };
    image.onerror = () => {
      canvas.dataset.plates = 'fallback';
      repaint();
    };
    image.src = '/solar-system/eclipse/' + name + '.webp';
    return image;
  });

  function exposure(c, sky, x, y, r, miniature = false) {
    const { gap, dx, dy, ratio } = sky;
    const light = 1 - smooth(gap / .047);
    c.save();
    if (light > 0) {
      c.globalAlpha = light;
      if (plates.corona) {
        // The original lunar silhouette (313 px) fits INSIDE the solar
        // photosphere. Only the 2027 topocentric Moon determines occultation.
        const scale = r/317;
        const w = plates.corona.width*scale, h = plates.corona.height*scale;
        c.drawImage(plates.corona, x-w/2, y-h/2, w, h);
      } else glow(c, x, y, 2.7*r, '#fff');
      c.globalAlpha = 1;
    }
    if (gap > 0) {
      c.save();
      c.beginPath();
      c.arc(x, y, r, 0, tau);
      c.clip();
      if (!miniature && plates.photosphere) {
        c.drawImage(plates.photosphere, x-r, y-r, 2*r, 2*r);
      } else disc(c, x, y, r, '#ffdf99');
      // Simulated longer exposure during the last seconds of partial eclipse.
      if (light > 0) {
        c.globalAlpha = light;
        c.fillStyle = '#fffef8';
        c.fillRect(x-r,y-r,2*r,2*r);
      }
      c.restore();
    }
    const mx = x + r*dx, my = y + r*dy, mr = r*ratio;
    disc(c, mx, my, mr, miniature && !light ? '#192432' : black);
    if (!miniature && plates.corona && light > 0) {
      // Restore the faint scattered light INSIDE the silhouetted Moon from
      // the Dallas plate. The clip is the computed lunar limb. This pass
      // cannot alter how much of the photosphere is visible.
      c.save();
      c.clip();
      c.globalAlpha = light;
      c.drawImage(plates.corona, 857,457,626,626, mx-mr,my-mr,2*mr,2*mr);
      c.restore();
    }
    if (!miniature && gap > 0 && light > 0) {
      // Diffuse lens scatter follows the exposed limb, never a fixed flare.
      const px = x - r*Math.cos(sky.angle), py = y - r*Math.sin(sky.angle);
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = smooth(gap/.002)*light;
      glow(c, px, py, r*.65, '#fff9ee');
      glow(c, px, py, r*.19, '#ffffff');
    }
    c.restore();
  }

  function draw(sky, framing) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, Math.max(1.4, window.devicePixelRatio), 2400/Math.max(width, height));
    const w = Math.round(width*dpr), h = Math.round(height*dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.fillStyle = black;
    ctx.fillRect(0,0,w,h);
    const closeup = canvas.closest('[data-closeup]') !== null;
    const radius = closeup ? Math.min(w*.358, h*.339) : Math.min(w*.228, h*.255);
    if (framing) exposure(ctx,sky,framing.x*w/width,framing.y*h/height,framing.r*w/width);
    else exposure(ctx, sky, w/2, h/2, radius);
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
      band.save();
      band.beginPath();
      band.arc(x,h/2,r*(s.phase === 'total' ? 1.5 : 1),0,tau);
      band.clip();
      exposure(band, s, x, h/2, r, true);
      band.restore();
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
      for (const image of images) image.onload = image.onerror = null;
      if (plates.corona) plates.corona.width = 0;
      canvas.width = strip.width = 0;
    },
  };
}
