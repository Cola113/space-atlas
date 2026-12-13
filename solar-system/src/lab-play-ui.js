// Secondary controls share the current scene, clock and selection. Expanding
// them does not create a second simulation, intercept input or replay a demo.
export function addMoreButton(before, signal, onChange) {
  const dialog = before.closest('dialog');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'lab-more-toggle';
  if (before.classList.contains('sl-info')) button.classList.add('sl-advanced');
  function expand(open) {
    dialog.dataset.more = String(open);
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? '收起' : '更多';
  }
  expand(false);
  button.addEventListener('click', () => {
    expand(dialog.dataset.more !== 'true');
    onChange?.();
  }, { signal });
  before.before(button);
  return () => dialog.dataset.more === 'true';
}
