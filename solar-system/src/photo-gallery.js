import { getGalleryGroups, getPhotosForBody, getPhotosForLandmark } from './landmark-photos.js';
import { createPhotoLightbox, photoElement, photoThumbnail } from './photo-lightbox.js';

const byId = id => document.getElementById(id);
const normalize = value => value.normalize('NFKC').toLowerCase();
const missions = [
  ['卡西尼', 'Cassini'], ['惠更斯', 'Huygens'], ['哈勃', 'Hubble HST'], ['韦布', 'Webb JWST'],
  ['朱诺', 'Juno JunoCam'], ['旅行者', 'Voyager'], ['新视野', 'New Horizons'], ['麦哲伦', 'Magellan'],
  ['伽利略', 'Galileo'], ['黎明号', 'Dawn'], ['罗塞塔', 'Rosetta'], ['信使号', 'MESSENGER'],
  ['奥德赛', 'Mars Odyssey'], ['火星勘测轨道器', 'MRO HiRISE'], ['国际空间站', 'ISS'],
  ['太阳动力学观测台', 'SDO'], ['阿波罗', 'Apollo'], ['海盗号', 'Viking'], ['新智号', 'NEOWISE'],
];

function keywordIndex(photo) {
  const text = [photo.targetTitleZh, photo.titleZh, photo.captionZh, photo.credit, photo.sourceId,
    ...photo.imagingBadges].join(' ');
  return normalize([text, ...missions.filter(([name]) => text.includes(name)).map(([, alias]) => alias)].join(' '));
}

function badges(values) {
  const list = photoElement('span', 'photo-badges');
  list.append(...values.map(value => photoElement('span', '', value)));
  return list;
}

function photoButton(photo, className, onClick) {
  const button = photoElement('button', 'photo-control ' + className);
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'photo-lightbox');
  button.setAttribute('aria-label', '查看：' + photo.titleZh);
  button.addEventListener('click', () => onClick(button));
  return button;
}

export function createPhotoGallery({ onSceneJump, onModalChange, onBriefChange }) {
  const dialog = byId('photo-gallery-dialog');
  const groups = byId('photo-gallery-groups');
  const status = byId('photo-gallery-status');
  const grid = byId('photo-gallery-grid');
  const search = byId('photo-gallery-search');
  const brief = byId('landmark-photo-strip');
  const bodySection = byId('body-photo-gallery');
  const bodySubjects = byId('body-photo-subjects');
  let groupData;
  let overviewSubjects = [];
  let searchIndex;
  let group = 'all';
  let opener;
  let briefRequest = 0;
  let bodyRequest = 0;
  let galleryRequest = 0;

  const lightbox = createPhotoLightbox({
    onModalChange,
    onSceneJump(photo) {
      lightbox.close(false);
      close(false);
      onSceneJump(photo);
    },
  });

  function statusText(message) {
    status.textContent = message;
    status.hidden = !message;
  }

  function clearBrief() {
    briefRequest += 1;
    brief.hidden = true;
    brief.replaceChildren();
  }

  async function showBrief(bodyId, landmarkId) {
    clearBrief();
    const request = briefRequest;
    try {
      const photos = await getPhotosForLandmark(bodyId, landmarkId);
      if (request !== briefRequest || !photos.length) return;
      const label = photoElement('span', 'landmark-photo-count photo-telemetry', '实拍 ' + photos.length + ' 张');
      brief.append(label, ...photos.map((photo, at) => {
        const button = photoButton(photo, 'landmark-photo-button', trigger => lightbox.open(photos, at, trigger));
        button.append(photoThumbnail(photo, { decorative: true, eager: true }));
        return button;
      }));
      brief.hidden = false;
      onBriefChange();
    } catch {
      // The scene and its landmark brief are still available if the photo data cannot load.
    }
  }

  function clearBody() {
    bodyRequest += 1;
    bodySection.hidden = true;
    bodySubjects.replaceChildren();
  }

  async function showBody(bodyId) {
    clearBody();
    const request = bodyRequest;
    try {
      const photos = await getPhotosForBody(bodyId);
      if (request !== bodyRequest || !byId('body-details-dialog').open || !photos.length) return;
      const subjects = new Map();
      for (const [at, photo] of photos.entries()) {
        let list = subjects.get(photo.targetKey);
        if (!list) {
          const section = photoElement('section', 'body-photo-subject');
          list = photoElement('div', 'body-photo-grid');
          section.append(photoElement('h3', '', photo.targetTitleZh), list);
          bodySubjects.append(section);
          subjects.set(photo.targetKey, list);
        }
        const button = photoButton(photo, 'body-photo-button', trigger => lightbox.open(photos, at, trigger));
        button.append(photoThumbnail(photo, { eager: true }), photoElement('span', 'body-photo-caption', photo.titleZh));
        if (photo.imagingBadges.length) button.append(badges(photo.imagingBadges));
        list.append(button);
      }
      bodySection.hidden = false;
    } catch {
      // Leave the existing body details available if the photo data cannot load.
    }
  }

  function close(restore = true) {
    if (!dialog.open) return;
    galleryRequest += 1;
    dialog.close();
    if (restore && opener?.getClientRects().length) opener.focus({ preventScroll: true });
    opener = null;
    onModalChange();
  }

  function renderResults() {
    if (!groupData) return;
    const source = group === 'all' ? overviewSubjects : groupData.find(item => item.id === group).targets;
    const words = normalize(search.value).trim().split(/\s+/).filter(Boolean);
    const items = source.map(target => ({
      target,
      photos: words.length
        ? target.photos.filter(photo => words.every(word => searchIndex.get(photo).includes(word)))
        : target.photos,
    })).filter(item => item.photos.length);
    const count = items.reduce((total, item) => total + item.photos.length, 0);
    byId('photo-gallery-count').textContent = items.length + ' 个题材 · ' + count + ' 张图';
    statusText(items.length ? '' : '没有匹配的影像。');
    grid.replaceChildren(...items.map(({ target, photos }) => {
      const tile = photoElement('article', 'photo-subject-card');
      tile.dataset.targetKey = target.key;
      const open = photoButton(photos[0], 'photo-subject-open', trigger => lightbox.open(photos, 0, trigger));
      open.setAttribute('aria-label', target.titleZh + ' · ' + photos.length + ' 张影像');
      const image = photoElement('span', 'photo-subject-cover');
      image.append(photoThumbnail(photos[0]));
      const heading = photoElement('span', 'photo-subject-heading');
      heading.append(photoElement('span', 'photo-subject-title', target.titleZh),
        photoElement('span', 'photo-telemetry', photos.length + ' 张'));
      open.append(image, heading);
      const labels = [...new Set(photos.flatMap(photo => photo.imagingBadges))];
      if (labels.length) open.append(badges(labels));
      tile.append(open);
      if (target.inCatalog) {
        const jump = photoElement('button', 'photo-control photo-subject-jump', '在 3D 场景中查看');
        jump.type = 'button';
        jump.addEventListener('click', () => {
          close(false);
          onSceneJump(photos[0]);
        });
        tile.append(jump);
      }
      return tile;
    }));
    byId('photo-gallery-results').scrollTop = 0;
  }

  function renderGroups() {
    const all = { id: 'all', titleZh: '全部', photoCount: groupData.reduce((sum, item) => sum + item.photoCount, 0) };
    groups.replaceChildren(...[all, ...groupData].map(item => {
      const button = photoElement('button', 'photo-control photo-group');
      button.type = 'button';
      button.dataset.group = item.id;
      button.setAttribute('aria-pressed', String(item.id === group));
      button.setAttribute('aria-label', item.titleZh + '，' + item.photoCount + ' 张影像');
      button.append(photoElement('span', 'photo-group-name', item.titleZh),
        photoElement('span', 'photo-group-count', String(item.photoCount)));
      return button;
    }));
  }

  async function open(trigger) {
    if (dialog.open) return;
    opener = trigger;
    const request = ++galleryRequest;
    group = 'all';
    search.value = '';
    byId('photo-gallery-count').textContent = '';
    dialog.showModal();
    onModalChange();
    try {
      if (!groupData) {
        statusText('正在载入影像目录…');
        groupData = await getGalleryGroups();
        overviewSubjects = groupData.flatMap(item => item.targets);
        searchIndex = new Map(overviewSubjects.flatMap(target => target.photos.map(photo => [photo, keywordIndex(photo)])));
      }
      if (request !== galleryRequest) return;
      renderGroups();
      renderResults();
    } catch {
      if (request === galleryRequest) statusText('暂时无法载入影像目录，关闭后可重试。');
    }
  }

  byId('close-photo-gallery').addEventListener('click', () => close());
  byId('atlas-photo-gallery').addEventListener('click', event => void open(event.currentTarget));
  byId('body-all-photos').addEventListener('click', event => void open(event.currentTarget));
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  search.addEventListener('input', renderResults);
  groups.addEventListener('click', event => {
    const button = event.target.closest('[data-group]');
    if (!button || button.dataset.group === group) return;
    group = button.dataset.group;
    for (const item of groups.children) item.setAttribute('aria-pressed', String(item === button));
    renderResults();
  });

  return { open, showBrief, clearBrief, showBody, clearBody, get isOpen() { return dialog.open || lightbox.isOpen; } };
}
