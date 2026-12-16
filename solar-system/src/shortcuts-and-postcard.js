import './shortcuts-and-postcard.css';

export const SHORTCUT_GROUPS = Object.freeze([
  {
    title: '全局与搜索',
    items: [
      ['/', '打开全站快搜面板'],
      ['Ctrl + K', '命令面板（天体/落点/奇观/实验室）'],
      ['?', '打开或关闭快捷键速查'],
      ['Esc', '关闭弹层或返回总览'],
    ],
  },
  {
    title: '时间与轨道',
    items: [
      ['Space', '暂停 / 继续模拟时间'],
      ['[ / ]', '降低 / 提高时间流速倍率'],
      ['O', '开关行星与卫星轨道线'],
      ['N', '开关天体名称标签'],
    ],
  },
  {
    title: '天球与任务层',
    items: [
      ['K', '开关全天 88 座 IAU 星座、网格与深空门'],
      ['G', '银河系三维漫游'],
      ['V', '开关深空探测器实时轨迹层'],
      ['F', '切换跟随目标自转镜头'],
      ['R', '重置当前视角'],
    ],
  },
  {
    title: '地表与深空场景',
    items: [
      ['+ / - / 0', '望远镜连续变焦与复位'],
      ['M', 'M42 / M51 / M16 天体测距标尺'],
      ['L', 'M42 / M51 / M16 满月视场参照框'],
      ['H', '观测实验室全屏隐藏界面'],
    ],
  },
]);

export function createShortcutsDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'atlas-shortcuts-dialog';
  dialog.className = 'atlas-shortcuts-dialog';
  dialog.setAttribute('aria-labelledby', 'atlas-shortcuts-title');
  dialog.innerHTML = `
    <header class="atlas-shortcuts-head">
      <h2 id="atlas-shortcuts-title">星际图鉴 · 键盘快捷键速查</h2>
      <button type="button" class="atlas-shortcuts-close" aria-label="关闭快捷键速查">×</button>
    </header>
    <div class="atlas-shortcuts-body">
      ${SHORTCUT_GROUPS.map((g) => `
        <section class="atlas-shortcuts-group">
          <h3>${g.title}</h3>
          <ul class="atlas-shortcuts-list">
            ${g.items.map(([k, desc]) => `<li><span>${desc}</span><kbd>${k}</kbd></li>`).join('')}
          </ul>
        </section>
      `).join('')}
    </div>
  `;
  document.body.append(dialog);
  const closeBtn = dialog.querySelector('.atlas-shortcuts-close');
  let opener = null;
  const close = () => {
    if (dialog.open) dialog.close();
    if (opener?.isConnected && opener.checkVisibility?.()) opener.focus({ preventScroll: true });
  };
  closeBtn.addEventListener('click', close);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  return {
    open(source = null) {
      opener = source || document.activeElement;
      if (!dialog.open) dialog.showModal();
      closeBtn.focus({ preventScroll: true });
    },
    close,
    toggle(source = null) {
      if (dialog.open) close();
      else this.open(source);
    },
    get openState() { return dialog.open; },
    dispose() { close(); dialog.remove(); },
  };
}

/**
 * Render an astronomical observation postcard PNG directly from the active WebGL canvas,
 * stamping UTC date, target name, heliocentric distance / light-time, FOV, and scientific caveat.
 */
export function exportSolarPostcard({
  canvas,
  renderNow,
  targetName = '太阳系总览',
  targetEnglish = 'SOLAR SYSTEM',
  date = new Date(),
  fovDeg = 45,
  distanceText = '',
  provenance = '星际图鉴 Space Atlas · JPL 星历与 Astronomy Engine 物理状态 · 总览间距与天体大小为展示比例',
}) {
  if (!canvas) return false;
  renderNow?.();
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return false;

  ctx.drawImage(canvas, 0, 0);
  const w = out.width;
  const h = out.height;
  const dpr = Math.max(1, w / Math.max(1, window.innerWidth));
  const barH = Math.round(96 * dpr);

  // Clean NASA Artemis smoked-glass telemetry footer strip
  const grad = ctx.createLinearGradient(0, h - barH - 24 * dpr, 0, h);
  grad.addColorStop(0, 'rgba(5, 8, 14, 0)');
  grad.addColorStop(0.28, 'rgba(5, 8, 14, 0.82)');
  grad.addColorStop(1, 'rgba(5, 8, 14, 0.94)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - barH - 24 * dpr, w, barH + 24 * dpr);

  // Subtle NASA vermilion hairline indicator
  ctx.fillStyle = '#fc3d21';
  ctx.fillRect(Math.round(22 * dpr), h - barH + Math.round(14 * dpr), Math.round(24 * dpr), Math.max(2, Math.round(2.5 * dpr)));

  const x0 = Math.round(22 * dpr);
  const utc = new Date(date).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  ctx.fillStyle = '#f4f7fc';
  ctx.font = `600 ${Math.round(16 * dpr)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(`星际图鉴 · ${targetName}  ${targetEnglish ? `/ ${targetEnglish}` : ''}`, x0, h - barH + Math.round(38 * dpr), w - x0 * 2);

  ctx.fillStyle = '#9ec4ee';
  ctx.font = `500 ${Math.round(11.5 * dpr)}px ui-monospace, Consolas, monospace`;
  const telemetry = [`${utc}`, `FOV ${fovDeg.toFixed(1)}°`, distanceText].filter(Boolean).join('  ·  ');
  ctx.fillText(telemetry, x0, h - barH + Math.round(60 * dpr), w - x0 * 2);

  ctx.fillStyle = '#8b99b2';
  ctx.font = `400 ${Math.round(10.5 * dpr)}px system-ui, sans-serif`;
  ctx.fillText(provenance, x0, h - barH + Math.round(80 * dpr), w - x0 * 2);

  out.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date(date).toISOString().slice(0, 10);
    a.href = url;
    a.download = `space-atlas-postcard-${stamp}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }, 'image/png');
  return true;
}
