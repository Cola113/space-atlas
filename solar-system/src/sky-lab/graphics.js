// Drawing coordinates are always CSS pixels, including pointer hit tests.
export function surface(canvas) {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, 2.5);
  const width = Math.max(1, Math.round(w * ratio)), height = Math.max(1, Math.round(h * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w + 1, h + 1);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  return { ctx, w, h };
}

export function path(ctx, points, color, width = 1, dash = []) {
  ctx.beginPath();
  for (const { x, y } of points) ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function line(ctx, x, y, endX, endY, color, width = 1, dash) {
  path(ctx, [{ x, y }, { x: endX, y: endY }], color, width, dash);
}

export function circle(ctx, x, y, radius, color, strokeWidth = 0) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  if (strokeWidth) { ctx.strokeStyle = color; ctx.lineWidth = strokeWidth; ctx.stroke(); }
  else { ctx.fillStyle = color; ctx.fill(); }
}

export function shine(ctx, x, y, radius, color) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'transparent');
  circle(ctx, x, y, radius, grad);
}

export function label(ctx, text, x, y, color, size = 12, align = 'center', mono = false) {
  ctx.font = `${size}px ${mono ? 'Consolas, monospace' : '"Microsoft YaHei", "PingFang SC", sans-serif'}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export function arrow(ctx, a, b, color, size = 5) {
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.save();
  ctx.translate(b.x, b.y); ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-size * 1.5, -size);
  ctx.lineTo(size / 2, 0);
  ctx.lineTo(-size * 1.5, size);
  ctx.lineTo(-size, 0);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

export function aim(ctx, x, y, radius, color) {
  ctx.save(); ctx.translate(x, y);
  for (let i = 0; i < 4; i++) {
    line(ctx, 0, radius, 0, radius + 5, color, 1.2);
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();
}
