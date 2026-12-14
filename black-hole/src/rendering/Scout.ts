/**
 * One hand-drawn, deliberately enlarged marker for the geodesic renderer
 * and the flight diagram. Nose points along local +x, signal lamp at (0,0).
 * Draw once at high resolution; there are no network or image dependencies.
 */
let artwork: HTMLCanvasElement | undefined;

export function scoutArtwork() {
  if (artwork) return artwork;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(192, 192);
  ctx.scale(2, 2);
  const gradient = (from: number, to: number, ...colors: string[]) => {
    const fill = ctx.createLinearGradient(0, from, 0, to);
    colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
    return fill;
  };
  function paint(d: string, fill: string | CanvasGradient, stroke = '', width = 2) {
    const path = new Path2D(d);
    ctx.fillStyle = fill;
    ctx.fill(path);
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
  }
  const metal = gradient(-31, 31, '#989ebb','#ffffff','#e5eff6','#9faebc','#36425a');
  const rim = '#0a1c34';
  // Folded radiator wings, inset photovoltaic cells, gold shielding,
  // and two flanking engines. No plume: the craft is in free fall.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    paint('M-47 3 L39 13 -38 78 Q-47 84 -65 80 L-59 53 Z',
      gradient(18, 83, '#6f8497','#eff7fe','#b9d1e6','#fff7d9'), rim, 5);
    paint('M-44 20 L13 24 -36 69 -56 73 Z',
      gradient(20, 73, '#142638','#057bab','#72e8ff'), rim, 3);
    for (let i = 0; i < 4; i++) {
      const x = -41 + i * 12;
      paint(`M${x} 24 l-7 ${45 - i * 10} 2 0 7 ${-45 + i * 10} Z`, '#061d33aa');
    }
    paint('M-40 39 L-9 39 -11 41 -41 41 Z M-50 56 L-26 56 -28 58 -51 58 Z', '#e7fbff88');
    paint('M-36 70 L18 22 24 24 -31 69 Z', '#ffa344');
    paint('M-82 28 L-47 29 -55 46 -82 45 Z', '#36415b', rim, 3);
    paint('M-73 25 L-42 23 Q-18 27 -15 37 Q-32 48 -71 48 Z',
      gradient(26, 47, '#ffe5be','#ffaf36','#be4910','#70320e'), rim, 3);
    paint('M-71 25 L-64 25 -64 48 -71 48 Z', '#ffe1b6');
    ctx.restore();
  }
  // Ceramic fuselage, gold foil belt, dark visor with a reflected highlight.
  paint('M-84 -23 L-52 -18 -52 18 -84 23 Z', gradient(-23, 23, '#506579','#aab9c9','#25324c'), rim, 4);
  paint('M-65 -27 Q27 -40 78 -8 Q91 0 78 8 Q27 40 -65 27 Z', metal, rim, 5);
  paint('M-55 -27 L-42 -29 -42 29 -55 27 Z', gradient(-29, 29, '#fda648','#fff19c','#ee8c19','#83370b'));
  paint('M-31 -25 L-29 -25 -29 25 -31 25 Z M12 -26 L15 -25 15 25 12 26 Z', '#52647e');
  paint('M41 -22 Q83 -4 72 7 L41 22 Q55 1 41 -22', gradient(-20, 24, '#ffb445','#f2681c','#c74406'));
  paint('M23 -20 Q42 -19 49 -4 L49 4 Q42 19 23 20 Q31 0 23 -20 Z',
    gradient(-21, 21, '#1a3050','#32cdf9','#00578a','#0a1433'), rim, 3);
  paint('M26 -16 Q37 -15 42 -8 L30 -9 Z', '#fff');
  for (const [r, c] of [[19, '#1a2e41'],[16, '#039ad6'],[12, '#a1faff'],[8, '#fff']] as const) {
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 2 * Math.PI); ctx.fill();
  }
  artwork = canvas;
  return canvas;
}
