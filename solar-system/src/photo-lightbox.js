const byId = id => document.getElementById(id);

export function photoElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

export function photoThumbnail(photo, { decorative = false, eager = false } = {}) {
  const image = photoElement('img');
  image.alt = decorative ? '' : photo.altZh;
  image.width = photo.thumbWidth;
  image.height = photo.thumbHeight;
  image.loading = eager ? 'eager' : 'lazy';
  image.decoding = 'async';
  image.draggable = false;
  image.src = photo.thumbUrl;
  return image;
}

function externalLink(text, url) {
  const link = photoElement('a', '', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  return link;
}

export function createPhotoLightbox({ onSceneJump, onModalChange }) {
  const dialog = byId('photo-lightbox');
  const stage = byId('lightbox-stage');
  const plane = byId('lightbox-plane');
  const film = byId('lightbox-film');
  const info = byId('lightbox-info');
  const closeButton = byId('close-lightbox');
  const infoToggle = byId('lightbox-info-toggle');
  const fitButton = byId('lightbox-fit');
  const nativeButton = byId('lightbox-native');
  const survey = byId('lightbox-survey');
  const brighten = byId('lightbox-brighten');
  const scene = byId('lightbox-scene');
  const previous = byId('lightbox-prev');
  const next = byId('lightbox-next');
  const loadStatus = byId('lightbox-load-status');
  let photos = [];
  let index = 0;
  let opener;
  let original;
  let gesture;
  let mode = 'fit';
  let scale = 1;
  let x = 0;
  let y = 0;
  let lifted = false;
  const current = () => photos[index];
  const fitScale = photo => Math.min(1, stage.clientWidth / photo.width, stage.clientHeight / photo.height);
  const bounds = photo => ({
    x: Math.max(0, (photo.width * scale - stage.clientWidth) / 2),
    y: Math.max(0, (photo.height * scale - stage.clientHeight) / 2),
  });
  const clamp = (value, range) => Math.max(-range, Math.min(range, value));

  function paint() {
    const photo = current();
    if (!photo || !stage.clientWidth || !stage.clientHeight) return;
    const limits = bounds(photo);
    x = clamp(x, limits.x);
    y = clamp(y, limits.y);
    plane.style.width = photo.width * scale + 'px';
    plane.style.height = photo.height * scale + 'px';
    plane.style.transform = 'translate(-50%, -50%) translate(' + x + 'px, ' + y + 'px)';
    stage.classList.toggle('can-pan', limits.x > 1 || limits.y > 1);
    stage.dataset.scale = scale.toFixed(4);
    stage.dataset.view = mode;
    fitButton.setAttribute('aria-pressed', String(mode === 'fit'));
    nativeButton.setAttribute('aria-pressed', String(mode === 'native'));
    survey.setAttribute('aria-pressed', String(mode === 'survey'));
  }

  function setMode(view, reset = true) {
    const photo = current();
    if (!photo || !stage.clientWidth || !stage.clientHeight) return;
    mode = view;
    if (reset) x = y = 0;
    if (mode === 'fit') scale = fitScale(photo);
    if (mode === 'native') scale = 1;
    if (mode === 'survey') {
      const wide = photo.aspectHint === 'panorama';
      scale = wide ? stage.clientHeight / photo.height : stage.clientWidth / photo.width;
      if (reset) {
        const limits = bounds(photo);
        if (wide) x = limits.x;
        else y = limits.y;
      }
    }
    paint();
  }

  function zoom(factor, pointX = 0, pointY = 0) {
    const photo = current();
    if (!photo) return;
    const fit = fitScale(photo);
    const target = Math.min(Math.max(8, scale), Math.max(fit, scale * factor));
    if (target <= fit) { setMode('fit'); return; }
    const ratio = target / scale;
    x = pointX - (pointX - x) * ratio;
    y = pointY - (pointY - y) * ratio;
    scale = target;
    mode = 'custom';
    paint();
  }

  function setBrightness(value) {
    lifted = value;
    stage.classList.toggle('is-brightened', lifted);
    brighten.setAttribute('aria-pressed', String(lifted));
    byId('lightbox-preview-note').hidden = !lifted;
  }

  function showImage(photo) {
    const thumbnail = photoThumbnail(photo, { eager: true });
    thumbnail.className = 'lightbox-thumbnail';
    const full = photoElement('img', 'lightbox-original');
    full.alt = photo.altZh;
    full.draggable = false;
    full.decoding = 'async';
    full.setAttribute('aria-hidden', 'true');
    original = full;
    loadStatus.hidden = true;
    thumbnail.addEventListener('error', () => thumbnail.remove(), { once: true });
    full.addEventListener('load', () => {
      if (original !== full || !dialog.open) return;
      full.classList.add('is-loaded');
      full.removeAttribute('aria-hidden');
      thumbnail.setAttribute('aria-hidden', 'true');
      stage.dataset.original = 'loaded';
    }, { once: true });
    full.addEventListener('error', () => {
      if (original !== full || !dialog.open) return;
      full.remove();
      stage.dataset.original = 'unavailable';
      loadStatus.textContent = '原图暂时无法加载，可查看官方来源页。';
      loadStatus.hidden = false;
    }, { once: true });
    stage.dataset.original = 'loading';
    plane.replaceChildren(thumbnail, full);
    full.src = photo.url;
  }

  function showMetadata(photo) {
    byId('lightbox-title').textContent = photo.titleZh;
    byId('lightbox-subject').textContent = photo.targetTitleZh;
    byId('lightbox-caption').textContent = photo.captionZh;
    byId('lightbox-badges').replaceChildren(...photo.imagingBadges.map(badge => photoElement('span', '', badge)));
    const size = photo.bytes >= 1024 ** 2
      ? (photo.bytes / 1024 ** 2).toFixed(2) + ' MiB'
      : (photo.bytes / 1024).toFixed(1) + ' KiB';
    const dateLabel = photo.observedOn ? '拍摄日期' : '来源日期';
    const telemetry = [
      [dateLabel, photo.observedOn || photo.date || '未注明'],
      ['原图', photo.width + ' × ' + photo.height + ' px'],
      ['体积', size],
      ['页码', (index + 1) + ' / ' + photos.length],
    ];
    byId('lightbox-telemetry').replaceChildren(...telemetry.map(([label, value]) => {
      const row = photoElement('div');
      const term = photoElement('dt', '', label);
      if (label === '来源日期') term.title = '原来源记录的日期，可能为拍摄、发布或收录日期。';
      row.append(term, photoElement('dd', '', value));
      return row;
    }));
    byId('lightbox-credit').textContent = photo.credit;
    const rights = byId('lightbox-rights');
    rights.hidden = !photo.rightsNoticeZh;
    rights.replaceChildren();
    if (photo.rightsNoticeZh) {
      rights.append(photo.rightsNoticeZh + ' ', externalLink('许可核对来源', photo.rightsSource));
    }
    byId('lightbox-links').replaceChildren(
      photo.licenseUrl ? externalLink(photo.license, photo.licenseUrl) : photoElement('span', '', photo.license),
      externalLink('官方来源页', photo.sourcePage),
      externalLink('打开原图', photo.url),
    );
    scene.hidden = !photo.inCatalog;
    info.scrollTop = 0;
  }

  function show(at) {
    index = (at + photos.length) % photos.length;
    const photo = current();
    const previouslyFocused = document.activeElement;
    survey.hidden = !['panorama', 'tall'].includes(photo.aspectHint) && !photo.imagingBadges.includes('窄幅长条');
    brighten.hidden = !photo.imagingBadges.includes('背光弱光');
    if (previouslyFocused?.hidden) closeButton.focus();
    setBrightness(false);
    showMetadata(photo);
    showImage(photo);
    setMode('fit');
    for (const [position, button] of [...film.children].entries()) {
      if (position === index) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
    const selected = film.children[index];
    if (selected && (selected.offsetLeft < film.scrollLeft ||
      selected.offsetLeft + selected.offsetWidth > film.scrollLeft + film.clientWidth)) {
      film.scrollLeft = selected.offsetLeft - (film.clientWidth - selected.offsetWidth) / 2;
    }
  }

  function step(direction) {
    if (photos.length > 1) show(index + direction);
  }

  function close(restore = true) {
    if (!dialog.open) return;
    dialog.close();
    original = null;
    gesture = null;
    stage.classList.remove('is-dragging');
    plane.replaceChildren();
    film.replaceChildren();
    photos = [];
    if (restore && opener?.getClientRects().length) opener.focus({ preventScroll: true });
    opener = null;
    onModalChange();
  }

  function setInfo(visible) {
    info.hidden = !visible;
    dialog.classList.toggle('hide-info', !visible);
    infoToggle.setAttribute('aria-expanded', String(visible));
  }

  function open(items, at, trigger) {
    if (!items[at] || dialog.open) return;
    photos = items;
    opener = trigger;
    setInfo(true);
    const single = photos.length === 1;
    dialog.classList.toggle('single-photo', single);
    previous.hidden = next.hidden = film.hidden = single;
    film.replaceChildren(...(single ? [] : photos.map((photo, position) => {
      const button = photoElement('button', 'photo-control lightbox-frame');
      button.type = 'button';
      button.setAttribute('aria-label', (position + 1) + ' · ' + photo.titleZh);
      button.append(photoThumbnail(photo, { decorative: true }));
      button.addEventListener('click', () => show(position));
      return button;
    })));
    dialog.showModal();
    show(at);
    onModalChange();
  }

  closeButton.addEventListener('click', () => close());
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  infoToggle.addEventListener('click', () => setInfo(info.hidden));
  fitButton.addEventListener('click', () => setMode('fit'));
  nativeButton.addEventListener('click', () => setMode('native'));
  survey.addEventListener('click', () => setMode('survey'));
  brighten.addEventListener('click', () => setBrightness(!lifted));
  byId('lightbox-zoom-out').addEventListener('click', () => zoom(1 / 1.3));
  byId('lightbox-zoom-in').addEventListener('click', () => zoom(1.3));
  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  scene.addEventListener('click', () => onSceneJump(current()));
  const shortcuts = new Map([
    ['ArrowLeft', () => step(-1)], ['ArrowRight', () => step(1)],
    ['+', () => zoom(1.3)], ['=', () => zoom(1.3)], ['-', () => zoom(1 / 1.3)], ['0', () => setMode('fit')],
  ]);
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    const action = shortcuts.get(event.key);
    if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    action();
  });
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    if (!event.deltaY) return;
    const rect = stage.getBoundingClientRect();
    zoom(event.deltaY < 0 ? 1.18 : 1 / 1.18, event.clientX - rect.left - rect.width / 2,
      event.clientY - rect.top - rect.height / 2);
  }, { passive: false });
  stage.addEventListener('dblclick', event => {
    if (mode !== 'fit') { setMode('fit'); return; }
    const photo = current();
    if (!photo) return;
    if (fitScale(photo) < 0.98) { setMode('native'); return; }
    const rect = stage.getBoundingClientRect();
    zoom(2, event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2);
  });
  stage.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    const pan = stage.classList.contains('can-pan');
    gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x, y, pan };
    stage.setPointerCapture(event.pointerId);
    stage.classList.toggle('is-dragging', pan);
  });
  stage.addEventListener('pointermove', event => {
    if (event.pointerId !== gesture?.id || !gesture.pan) return;
    x = gesture.x + event.clientX - gesture.startX;
    y = gesture.y + event.clientY - gesture.startY;
    paint();
  });
  stage.addEventListener('pointerup', event => {
    if (event.pointerId !== gesture?.id) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.pan && event.pointerType === 'touch' && Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      step(dx < 0 ? 1 : -1);
    }
  });
  stage.addEventListener('lostpointercapture', () => {
    gesture = null;
    stage.classList.remove('is-dragging');
  });
  new ResizeObserver(() => {
    if (dialog.open) setMode(mode, false);
  }).observe(stage);

  return { open, close, get isOpen() { return dialog.open; } };
}
