const themes = { silver: '冷银深空', gold: '黑金天文馆', mono: '极简黑白' };
const glass = { clear: '清透玻璃', smoke: '烟灰玻璃', frost: '柔雾磨砂' };
const isKey = <T extends object>(list: T, key: string | null): key is keyof T & string =>
  !!key && Object.hasOwn(list, key);

export function mountAppearance(menu: HTMLElement, signal: AbortSignal) {
  const query = new URLSearchParams(location.search);
  function preference(key: string) {
    if (query.has(key)) return query.get(key);
    try { return localStorage.getItem('space-atlas:' + key); } catch { return null; }
  }
  const initialTheme = preference('theme');
  const initialGlass = preference('glass');
  let theme = isKey(themes, initialTheme) ? initialTheme : 'mono';
  let material = isKey(glass, initialGlass) ? initialGlass : 'clear';

  function choices(key: 'theme' | 'glass', label: string, list: Record<string, string>) {
    const group = document.createElement('div');
    group.className = key === 'theme' ? 'atlas-themes' : 'atlas-glass';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    for (const [id, name] of Object.entries(list)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset[key] = id;
      button.textContent = name;
      button.addEventListener('click', () => {
        if (key === 'theme' && isKey(themes, id)) theme = id;
        if (key === 'glass' && isKey(glass, id)) material = id;
        apply();
        try {
          localStorage.setItem('space-atlas:theme', theme);
          if (theme === 'mono') localStorage.setItem('space-atlas:glass', material);
        } catch { /* Preferences are optional when storage is disabled. */ }
        const url = new URL(location.href);
        if (url.searchParams.has('theme') || url.searchParams.has('glass')) {
          url.searchParams.delete('theme');
          url.searchParams.delete('glass');
          history.replaceState(history.state, '', url);
        }
      }, { signal });
      group.append(button);
    }
    menu.append(group);
    return group;
  }

  const themeGroup = choices('theme', '界面主题', themes);
  const glassGroup = choices('glass', '极简黑白 · 玻璃质感', glass);
  function apply() {
    const root = document.documentElement;
    root.dataset.theme = theme;
    glassGroup.hidden = theme !== 'mono';
    if (theme === 'mono') root.dataset.glass = material;
    else delete root.dataset.glass;
    for (const button of themeGroup.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.theme === theme));
    }
    for (const button of glassGroup.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.glass === material));
    }
  }
  apply();
}
