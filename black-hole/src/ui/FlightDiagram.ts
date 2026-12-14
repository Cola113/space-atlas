import { scoutArtwork } from '../rendering/Scout';
import { PROBE_PRESETS, type ProbeFlight } from '../simulation/Probe';

const turn = Math.PI * 2;
const ink = (c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string | CanvasGradient) => {
  c.fillStyle = color;
  c.beginPath(); c.arc(x, y, r, 0, turn); c.fill();
};

function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const halo = c.createRadialGradient(x, y, 0, x, y, r);
  halo.addColorStop(0, color + 'be'); halo.addColorStop(.25, color + '57'); halo.addColorStop(1, color + '00');
  ink(c, x, y, r, halo);
}

// Reuse the two stationary backdrops. Only the ship and its path need to
// be redrawn while the flight is running.
const backdrops = new Map<boolean, HTMLCanvasElement>();
const w = 340, h = 136;

/** A schematic of distance to the horizon, not a second observer or a
 * camera feed. Its ruler has an enlarged end stop for the finite-size icon.
 * In circular mode we show orbital angle instead of distance. */
function backdrop(orbit: boolean, cx: number, cy: number, rim: number) {
  const cached = backdrops.get(orbit);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 2 * w;
  canvas.height = 2 * h;
  const c = canvas.getContext('2d')!;
  c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);

  const sky = c.createLinearGradient(0, 0, w, h);
  sky.addColorStop(0, '#09121f'); sky.addColorStop(.62, '#080f1d'); sky.addColorStop(1, '#1a1317');
  c.fillStyle = sky; c.fillRect(0, 0, w, h);
  glow(c, 22, 93, 172, '#133453');
  glow(c, cx, cy, rim * 3, '#9a400f');
  // Fixed background stars make the flight's displacement easier to see.
  for (let i = 0; i < 108; i++) {
    ink(c, i * 139.2 % w, ((i + 8) * (i + 1) * 1.51) % h, i % 13 ? .54 : .93, i % 3 ? '#bae6ff77' : '#fff5dc9a');
  }
  const light = c.createRadialGradient(cx, cy, rim, cx, cy, rim * 1.62);
  light.addColorStop(0, '#fff5c7'); light.addColorStop(.05, '#ffae55');
  light.addColorStop(.23, '#f8761f99'); light.addColorStop(.55, '#f8761f33'); light.addColorStop(1, '#f8761f00');
  ink(c, cx, cy, rim * 1.62, light);
  for (let i = 0; i < 42; i++) {
    const start = 2.39996 * i;
    c.beginPath(); c.arc(cx, cy, rim + 1 + 38 * ((i % 13) / 13) ** 2, start, start + 1.1);
    c.strokeStyle = i % 2 ? '#ffe4a941' : '#74322255';
    c.lineWidth = .8 + i % 4 * .35; c.stroke();
  }
  ink(c, cx, cy, rim + 1, '#ffe9a4');
  ink(c, cx, cy, rim, '#02040a');
  backdrops.set(orbit, canvas);
  return canvas;
}

export function drawFlight(canvas: HTMLCanvasElement, flight: ProbeFlight) {
  const c = canvas.getContext('2d')!;
  const { current, radii, preset } = flight;
  const orbit = preset === 'isco';
  const cx = orbit ? w * .5 : 331, cy = orbit ? 72 : 80;
  const rim = orbit ? 28 : 75;
  c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  c.drawImage(backdrop(orbit, cx, cy, rim), 0, 0, w, h);
  let x: number, y: number, heading: number;
  const size = orbit ? 42 : 66;
  if (orbit) {
    // A foreshortened guide; the craft advances with the integrated azimuth.
    const a = current.angle + .98; // same opening azimuth as the main view
    const rx = 116, ry = 40;
    x = cx + rx * Math.cos(a); y = cy + ry * Math.sin(a);
    heading = Math.atan2(ry * Math.cos(a), -rx * Math.sin(a));
    c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, turn);
    c.lineWidth = 1.2; c.strokeStyle = '#99eaff88'; c.stroke();
  } else {
    // With spin the non-zero angular momentum trajectory can turn back
    // well beyond the release point. Never depict it as a guaranteed plunge.
    const start = PROBE_PRESETS[preset].radius;
    const bound = preset === 'spiral' ? 14 : start;
    const position = (r: number) => cx - rim - .44 * size - 181 * Math.min(1, (r - radii.horizon) / (bound - radii.horizon));
    x = position(current.radius); y = cy;
    heading = current.radialVelocity > .00001 ? Math.PI : 0;
    const path = c.createLinearGradient(position(start), 0, x, 0);
    path.addColorStop(0, '#7beaff00'); path.addColorStop(1, '#7beaff99');
    c.beginPath(); c.moveTo(position(start), y); c.lineTo(x, y);
    c.strokeStyle = path; c.lineWidth = 2; c.stroke();
  }
  c.save();
  c.translate(x, y); c.rotate(heading);
  c.shadowColor = '#000'; c.shadowBlur = 11; c.shadowOffsetY = 5;
  c.drawImage(scoutArtwork(), -size / 2, -size / 2, size, size);
  c.restore();
  // At the ship the lamp remains lit, even when the distant signal fades.
  glow(c, x, y, .45 * size, '#00cfff');
  ink(c, x, y, .064 * size, '#ebffff');
}
