import './command-palette.css';
import { PALETTE_GROUPS, buildPaletteIndex, searchPalette } from './command-palette-search.js';

const GROUP_TAG = {
  body: '天体',
  surface: '着陆',
  moment: '奇观',
  lab: '实验室',
  portal: '直达',
};

export function createCommandPalette({ bodies, landingSites, moments, scenes, onSelect, onClose }) {
  const index = buildPaletteIndex({ bodies, landingSites, moments, scenes });

  const dialog = document.createElement('dialog');
  dialog.id = 'command-palette-dialog';
  dialog.className = 'palette-dialog';
  dialog.setAttribute('aria-label', '全站快速跳转与指令搜索');
  dialog.innerHTML = `
    <div class="palette-shell">
      <div class="palette-input-row">
        <span class="palette-badge" aria-hidden="true">JUMP</span>
        <input type="search" class="palette-input" placeholder="搜索 76 天体、44 落点、42 奇观、12 实验室、天宫或黑洞…" aria-label="全站快速搜索" autocomplete="off" />
        <button type="button" class="palette-close" aria-label="关闭快速搜索">×</button>
      </div>
      <div class="palette-tabs" role="tablist" aria-label="搜索分类"></div>
      <div class="palette-results" role="listbox" aria-label="匹配结果"></div>
      <div class="palette-footer" aria-hidden="true">
        <span><kbd>/</kbd> 搜索</span>
        <span><kbd>Space</kbd> 播放/暂停</span>
        <span><kbd>O</kbd> 轨道</span>
        <span><kbd>N</kbd> 名称</span>
        <span><kbd>K</kbd> 星座</span>
        <span><kbd>F</kbd> 跟随自转</span>
        <span><kbd>R</kbd> 复位</span>
        <span><kbd>[</kbd><kbd>]</kbd> 调速</span>
      </div>
    </div>
  `;
  document.body.append(dialog);

  const $ = (sel) => dialog.querySelector(sel);
  const input = $('.palette-input');
  const tabsHost = $('.palette-tabs');
  const resultsHost = $('.palette-results');

  let activeGroup = 'all';
  let activeIndex = 0;
  let matches = [];
  let opener = null;
  let disposed = false;

  const tabButtons = PALETTE_GROUPS.map((group) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'tab';
    btn.className = 'palette-tab';
    btn.dataset.group = group.id;
    btn.textContent = group.label;
    btn.setAttribute('aria-selected', String(group.id === activeGroup));
    btn.addEventListener('click', () => {
      activeGroup = group.id;
      activeIndex = 0;
      for (const { btn: b, group: g } of tabButtons) b.setAttribute('aria-selected', String(g.id === activeGroup));
      render();
      input.focus();
    });
    tabsHost.append(btn);
    return { group, btn };
  });

  function render() {
    matches = searchPalette(index, input.value, activeGroup, 40);
    activeIndex = Math.max(0, Math.min(activeIndex, matches.length - 1));
    if (!matches.length) {
      resultsHost.innerHTML = '<div class="palette-empty">未找到匹配的天体、落点、实验室或深空目标。</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    matches.forEach((entry, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'option';
      btn.className = idx === activeIndex ? 'palette-item active' : 'palette-item';
      btn.dataset.index = String(idx);
      btn.setAttribute('aria-selected', String(idx === activeIndex));
      btn.innerHTML = `<span class="palette-item-copy"><strong></strong><span></span></span><span class="palette-item-tag">${GROUP_TAG[entry.group] || ''}</span>`;
      btn.querySelector('strong').textContent = entry.title;
      btn.querySelector('.palette-item-copy span').textContent = entry.subtitle;
      btn.addEventListener('click', () => choose(entry));
      btn.addEventListener('pointerenter', () => setActive(idx, false));
      frag.append(btn);
    });
    resultsHost.replaceChildren(frag);
  }

  function setActive(idx, scroll = true) {
    if (!matches.length) return;
    activeIndex = (idx + matches.length) % matches.length;
    const buttons = resultsHost.querySelectorAll('.palette-item');
    buttons.forEach((btn, i) => {
      const on = i === activeIndex;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
      if (on && scroll) btn.scrollIntoView({ block: 'nearest' });
    });
  }

  function close(restoreFocus = true) {
    if (dialog.open) dialog.close();
    if (restoreFocus && opener?.isConnected && opener.checkVisibility?.()) opener.focus({ preventScroll: true });
    onClose?.();
  }

  function choose(entry) {
    if (!entry) return;
    close(false);
    onSelect?.(entry);
  }

  const events = new AbortController();
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal: events.signal });

  listen(input, 'input', () => { activeIndex = 0; render(); });
  listen(dialog, 'keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(activeIndex + 1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(activeIndex - 1); }
    else if (event.key === 'Enter' && matches[activeIndex]) { event.preventDefault(); choose(matches[activeIndex]); }
  });
  listen($('.palette-close'), 'click', () => close(true));
  listen(dialog, 'cancel', (event) => { event.preventDefault(); close(true); });
  listen(dialog, 'click', (event) => { if (event.target === dialog) close(true); });

  return {
    get open() { return dialog.open; },
    show({ source = null, initialQuery = '' } = {}) {
      if (disposed) return;
      opener = source || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      input.value = initialQuery;
      activeIndex = 0;
      if (!dialog.open) dialog.showModal();
      render();
      input.focus();
      input.select();
    },
    close,
    dispose() {
      if (disposed) return;
      disposed = true;
      events.abort();
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
