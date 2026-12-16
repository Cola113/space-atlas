import { mountAppearance } from './appearance';
import { createElement, Search, Keyboard, Ruler, Moon, Share2, Orbit, Aperture, Sparkles, LoaderPinwheel, Layers, ChevronDown, Check } from 'lucide';
import { scenes, sceneById } from './scenes.js';
import './tokens.css';
import './style.css';
import './observatory-theme.css';

const BRAND_MARK_SVG = `<svg viewBox="0 0 28 28" fill="none" aria-hidden="true">
  <circle cx="14" cy="14" r="9.2" stroke="currentColor" stroke-opacity="0.34" stroke-width="1.2" />
  <ellipse cx="14" cy="14" rx="12.4" ry="4.3" transform="rotate(-24 14 14)" stroke="currentColor" stroke-width="1.35" />
  <circle cx="22.8" cy="9.7" r="2.1" fill="var(--nasa-signal, #fc3d21)" />
</svg>`;

export function mountNavigation(id: string) {
  const host = document.getElementById('scene-navigation');
  const scene = sceneById(id);
  if (!host || !scene) return () => {};
  const events = new AbortController();
  const options = { signal: events.signal };
  document.documentElement.dataset.scene = id;
  host.innerHTML = `<button id="scene-switcher" type="button" popovertarget="scene-menu" aria-label="切换探索场景，当前${scene.name}" aria-expanded="false" aria-controls="scene-menu">
    <span class="space-atlas-mark" aria-hidden="true">${BRAND_MARK_SVG}</span><span class="space-atlas-title">星际图鉴<small>${scene.name} · ${scene.english}</small></span><span class="space-atlas-chevron" aria-hidden="true"></span>
  </button>`;
  const button = host.querySelector<HTMLButtonElement>('button')!;
  host.querySelector('.space-atlas-chevron')!.append(createElement(ChevronDown));
  const menu = document.createElement('nav');
  menu.id = 'scene-menu';
  menu.popover = 'auto';
  menu.setAttribute('aria-label', '探索场景');
  menu.innerHTML = `<div class="space-atlas-menu-title">探索目的地</div>`;
  const tools = document.createElement('div');
  tools.className = 'atlas-menu-actions';
  tools.innerHTML = '<button id="atlas-find" type="button">全站搜索 <kbd>/</kbd></button><button id="atlas-help" type="button">快捷键 <kbd>?</kbd></button>';
  menu.append(tools);
  const find = tools.querySelector<HTMLButtonElement>('#atlas-find')!;
  const help = tools.querySelector<HTMLButtonElement>('#atlas-help')!;
  find.prepend(createElement(Search));
  help.prepend(createElement(Keyboard));
  mountAppearance(menu, events.signal);
  for (const item of scenes) {
    const link = document.createElement('a');
    link.href = item.path;
    link.dataset.sceneLink = item.id;
    link.innerHTML = `<span class="space-atlas-destination-icon" aria-hidden="true"></span><span>${item.name}<small>${item.english}</small></span>`;
    link.querySelector('.space-atlas-destination-icon')!.append(createElement(item.icon === 'aperture' ? Aperture : item.icon === 'sparkles' ? Sparkles : item.icon === 'spiral' ? LoaderPinwheel : item.icon === 'layers' ? Layers : Orbit));
    if (item.id === id) { link.setAttribute('aria-current', 'page'); link.append(createElement(Check)); }
    menu.append(link);
  }
  document.getElementById('app')!.append(menu);
  const icons = { 'share-button': Share2, 'measure-button': Ruler, 'moon-ref-button': Moon };
  for (const proxy of document.querySelectorAll<HTMLButtonElement>('[data-atlas-trigger]')) {
    const key = proxy.dataset.atlasTrigger as keyof typeof icons;
    const target = document.getElementById(key);
    if (!target) continue;
    proxy.replaceChildren(createElement(icons[key]));
    proxy.addEventListener('click', () => target.click(), options);
    const sync = () => {
      const pressed = target.getAttribute('aria-pressed');
      if (pressed !== null && proxy.getAttribute('aria-pressed') !== pressed) proxy.setAttribute('aria-pressed', pressed);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(target, { attributes: true, attributeFilter: ['aria-pressed'] });
    events.signal.addEventListener('abort', () => observer.disconnect());
  }
  let palette: ReturnType<typeof import('./explorer.js').createExplorer> | undefined;
  let loading = false;
  const search = async () => {
    if (loading) return;
    const source = menu.matches(':popover-open') ? button : document.activeElement as HTMLElement;
    menu.hidePopover();
    if (id === 'solar-system') {
      source?.focus({ preventScroll: true });
      document.getElementById('quick-search-button')?.click();
      return;
    }
    loading = true;
    try {
      const { createExplorer } = await import('./explorer.js');
      if (events.signal.aborted || document.querySelector('dialog[open]')) return;
      palette ??= createExplorer();
      palette.show({ source });
    } catch {
      menu.showPopover();
      find.textContent = '加载失败，重试搜索';
    } finally { loading = false; }
  };
  const guide = document.createElement('dialog');
  guide.className = 'atlas-guide';
  guide.setAttribute('aria-label', '当前观测快捷键');
  document.body.append(guide);
  const showHelp = () => {
    menu.hidePopover();
    button.focus({ preventScroll: true });
    if (id === 'solar-system') { document.getElementById('shortcuts-button')?.click(); return; }
    const tp = document.getElementById('mode-trappist')?.getAttribute('aria-selected') === 'true';
    const keys = id === 'black-hole'
      ? [['1–4','切换视角'],['C','自动巡游'],['空格','暂停或继续时间'],['+ / −','靠近或远离'],['R','返回全景']]
      : tp ? [['空格','画布上暂停或继续公转'],['Tab','选择行星或视图按钮'],['Enter','执行当前按钮']]
      : [['M','投影测距'],['L','满月参照'],['R','返回全景'],
        ...(id === 'orion-nebula' ? [['S','认证亮星'],['I','切换波段'],['空格','巡游']] :
          id === 'whirlpool-galaxy' ? [['方向键','平移'],['+ / −','缩放']] : [['← / →','聚焦拉帘后微调']])];
    guide.innerHTML = '<form method="dialog"><button aria-label="关闭快捷键">×</button><h2>' + (tp ? 'TRAPPIST-1' : scene.name) + ' · 快捷键</h2></form>';
    for (const [key, text] of [['/ 或 Ctrl K','全站搜索'],...keys,['Esc','收起当前面板']]) {
      const row = document.createElement('p');
      const kbd = document.createElement('kbd');
      kbd.textContent = key;
      row.append(text, kbd);
      guide.append(row);
    }
    guide.showModal();
  };
  find.addEventListener('click', search, options);
  help.addEventListener('click', showHelp, options);
  document.addEventListener('keydown', e => {
    if (id === 'solar-system' || e.defaultPrevented || e.altKey || e.isComposing || document.querySelector('dialog[open]')) return;
    if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl ? e.key.toLowerCase() !== 'k' : !['/', '?'].includes(e.key)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === '?') showHelp(); else void search();
  }, { capture: true, ...options });
  const position = () => {
    const anchor = button.getBoundingClientRect();
    menu.style.left = `${Math.max(12, Math.min(anchor.left, innerWidth - Math.min(292, innerWidth - 24) - 12))}px`;
    menu.style.top = `${anchor.bottom + 12}px`;
    menu.style.maxHeight = `${Math.max(100, innerHeight - anchor.bottom - 28)}px`;
  };
  button.addEventListener('click', position, options);
  window.addEventListener('resize', position, options);
  menu.addEventListener('toggle', () => button.setAttribute('aria-expanded', String(menu.matches(':popover-open'))), options);
  // Handle menu keys before a scene interprets Escape as a camera reset.
  document.addEventListener('keydown', (event) => {
    if (!menu.matches(':popover-open')) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); menu.hidePopover(); button.focus(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopImmediatePropagation();
      const links = [...menu.querySelectorAll<HTMLElement>('button, a')];
      const current = links.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'ArrowDown' ? current + 1 : (current < 0 ? -1 : current - 1);
      links[(next + links.length) % links.length].focus();
    }
  }, { ...options, capture: true });
  menu.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    menu.hidePopover();
    if (link.dataset.sceneLink === id) { button.focus(); return; }
    window.dispatchEvent(new Event('space-atlas:leaving'));
    const destination = new URL(link.href);
    const query = new URLSearchParams(location.search);
    for (const key of ['theme', 'glass']) {
      const preview = query.get(key);
      if (preview && preview === document.documentElement.dataset[key]) destination.searchParams.set(key, preview);
    }
    location.assign(destination.href);
  }, options);
  return () => { events.abort(); palette?.dispose(); guide.remove(); menu.remove(); host.replaceChildren(); };
}

// Register the version-aware PWA Service Worker gently in production builds only (never blocks Vite HMR).
if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  }, { once: true });
}
