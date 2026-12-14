import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { systemMembers } from '../src/catalog.js';
import { bodies } from '../src/data.js';
import { landmarks } from '../src/landmarks.js';
import {
  getGalleryGroups,
  getGalleryTargets,
  getPhotosForBody,
  getPhotosForLandmark,
  getTargetByKey,
  loadLandmarkPhotoCatalog,
} from '../src/landmark-photos.js';

const publicDir = new URL('../../public/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('landmarks/manifest.json', publicDir), 'utf8'));
const { groups, targets } = await loadLandmarkPhotoCatalog();
const photos = targets.flatMap(target => target.photos);
const catalogBodies = new Map(bodies.map(body => [body.id, body]));
const publicPath = url => new URL(url.slice(1), publicDir);
const thumbnailUrl = url => url.replace(/^\/landmarks\/(.*)\.[^./]+$/, '/landmarks/thumbs/$1.webp');
const validLicenses = new Map([
  ['NASA-PD', ''],
  ['Public domain', ''],
  ['CC BY 2.0', 'https://creativecommons.org/licenses/by/2.0'],
  ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0'],
  ['CC BY-SA 2.0', 'https://creativecommons.org/licenses/by-sa/2.0'],
]);

test('observation catalog exactly matches the published subjects, files and attribution', () => {
  assert.equal(targets.length, 102);
  assert.equal(photos.length, 189);
  const originalsByKey = new Map(manifest.targets.map(target => [`${target.body}/${target.feature}`, target]));
  assert.deepEqual(targets.map(target => target.key).sort(), [...originalsByKey.keys()].sort());
  assert.equal(new Set(targets.map(target => target.key)).size, targets.length);
  for (const field of ['url', 'thumbUrl', 'sha256_16']) {
    assert.equal(new Set(photos.map(photo => photo[field])).size, photos.length, field);
  }

  for (const target of targets) {
    const original = originalsByKey.get(target.key);
    assert.equal(target.photos.length, original.photos.length, target.key);
    for (const [photoIndex, photo] of target.photos.entries()) {
      const source = original.photos[photoIndex];
      assert.equal(photo.url, `/landmarks/${source.file}`);
      assert.equal(photo.thumbUrl, thumbnailUrl(photo.url));
      for (const field of [
        'url', 'sha256_16', 'width', 'height', 'bytes', 'credit', 'license',
        'licenseUrl', 'sourcePage', 'sourceId', 'date', 'provider', 'role',
      ]) {
        assert.equal(photo[field], source[field], `${photo.url}: ${field}`);
      }
      assert.match(photo.sha256_16, /^[a-f0-9]{16}$/);
      assert.match(photo.credit, /\p{L}{2}/u);
      assert.ok(validLicenses.has(photo.license), photo.url);
      assert.equal(photo.licenseUrl, validLicenses.get(photo.license), photo.url);
      assert.ok(photo.sourceId.trim(), photo.url);
      assert.ok(['commons', 'nasa'].includes(photo.provider), photo.url);
      const sourceUrl = new URL(photo.sourcePage);
      assert.equal(sourceUrl.protocol, 'https:', photo.url);
      if (photo.provider === 'nasa') {
        assert.equal(sourceUrl.hostname, 'images.nasa.gov', photo.url);
        assert.equal(sourceUrl.pathname, `/details/${photo.sourceId}`, photo.url);
      } else {
        assert.equal(sourceUrl.hostname, 'commons.wikimedia.org', photo.url);
        assert.equal(decodeURIComponent(sourceUrl.pathname), `/wiki/File:${photo.sourceId}`, photo.url);
      }
    }
  }
});

test('all originals retain their checksums and WebP thumbnails fit without enlarging', async () => {
  const sameSize = [];
  for (const photo of photos) {
    const [original, thumbnail] = await Promise.all([
      readFile(publicPath(photo.url)),
      readFile(publicPath(photo.thumbUrl)),
    ]);
    assert.ok(original.length > 0 && thumbnail.length > 0, photo.url);
    assert.equal(original.length, photo.bytes, photo.url);
    assert.equal(createHash('sha256').update(original).digest('hex').slice(0, 16), photo.sha256_16, photo.url);
    assert.equal(thumbnail.length, photo.thumbBytes, photo.thumbUrl);
    assert.ok(thumbnail.length < original.length, photo.thumbUrl);

    const originalInfo = await sharp(original).metadata();
    const thumbnailInfo = await sharp(thumbnail).metadata();
    assert.deepEqual(originalInfo.autoOrient, { width: photo.width, height: photo.height }, photo.url);
    assert.equal(thumbnailInfo.format, 'webp', photo.thumbUrl);
    assert.equal(thumbnailInfo.width, photo.thumbWidth, photo.thumbUrl);
    assert.equal(thumbnailInfo.height, photo.thumbHeight, photo.thumbUrl);

    const ratio = photo.width / photo.height;
    const limit = ratio >= 2.4 || ratio <= 0.45 ? 960 : 640;
    const originalLongEdge = Math.max(photo.width, photo.height);
    const scale = Math.min(1, limit / originalLongEdge);
    assert.ok(photo.thumbWidth <= photo.width && photo.thumbHeight <= photo.height, photo.thumbUrl);
    assert.equal(Math.max(photo.thumbWidth, photo.thumbHeight), Math.min(limit, originalLongEdge), photo.thumbUrl);
    assert.ok(Math.abs(photo.thumbWidth - photo.width * scale) <= 1, photo.thumbUrl);
    assert.ok(Math.abs(photo.thumbHeight - photo.height * scale) <= 1, photo.thumbUrl);
    if (photo.thumbWidth === photo.width && photo.thumbHeight === photo.height) sameSize.push(photo.sourceId);
  }
  // These originals already fit the 640 px budget. All four still save bytes as WebP.
  assert.deepEqual(sameSize.sort(), ['PIA00278', 'PIA00607', 'PIA03016', 'PIA03620']);

  const directory = new URL('landmarks/thumbs/', publicDir);
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const files = entries.filter(entry => !entry.isDirectory()).map(entry => {
    assert.ok(entry.isFile(), entry.name);
    return `/landmarks/thumbs/${relative(fileURLToPath(directory), entry.parentPath).split(sep).join('/')}/${entry.name}`;
  });
  assert.deepEqual(files.sort(), photos.map(photo => photo.thumbUrl).sort());
});

test('all Chinese copy is populated and frame-specific, with source caveats preserved', () => {
  const placeholder = /待补充|待翻译|待定|暂无(?:资料|描述|图注)|占位|lorem ipsum|\b(?:todo|tbd|placeholder)\b/i;
  function assertChinese(value, minimum = 4) {
    assert.equal(typeof value, 'string');
    assert.equal(value, value.trim());
    assert.ok((value.match(/\p{Script=Han}/gu) ?? []).length >= minimum, value);
    assert.doesNotMatch(value, placeholder);
  }
  for (const group of groups) assertChinese(group.titleZh, 2);
  for (const target of targets) {
    assertChinese(target.titleZh, 2);
    assertChinese(target.summaryZh, 12);
  }
  for (const photo of photos) {
    assertChinese(photo.titleZh);
    assertChinese(photo.captionZh, 17);
    assertChinese(photo.altZh, 9);
    assert.match(photo.captionZh, /^(?:[^。！？]+[。！？]){1,2}$/, photo.url);
    assert.ok(Array.isArray(photo.imagingBadges), photo.url);
    assert.equal(new Set(photo.imagingBadges).size, photo.imagingBadges.length, photo.url);
    for (const badge of photo.imagingBadges) assertChinese(badge);
    const ratio = photo.width / photo.height;
    const aspect = ratio >= 2.4 ? 'panorama' : ratio <= 0.45 ? 'tall' : 'standard';
    assert.equal(photo.aspectHint, aspect, photo.url);
    if (aspect === 'panorama') assert.ok(photo.imagingBadges.includes('全景条带'), photo.url);
    if (aspect === 'tall') assert.ok(photo.imagingBadges.includes('窄幅长条'), photo.url);
    if (photo.role === 'still/illustration') {
      assert.ok(photo.imagingBadges.some(badge => ['观测数据重建', '观测数据示意'].includes(badge)), photo.url);
    }
  }
  for (const field of ['titleZh', 'captionZh', 'altZh']) {
    assert.equal(new Set(photos.map(photo => photo[field])).size, photos.length, field);
  }

  const bySource = new Map(photos.map(photo => [photo.sourceId, photo]));
  for (const id of ['PIA09180', 'PIA08448', 'PIA00149', 'PIA00241', 'PIA00254', 'PIA00106', 'Ishtar_terra_topo.jpg']) {
    assert.ok(bySource.get(id).imagingBadges.includes('雷达成像'), id);
  }
  for (const id of ['GSFC_20171208_Archive_e000266', 'PIA01984', 'PIA01977', 'PIA01493']) {
    assert.ok(!bySource.get(id).imagingBadges.includes('雷达成像'), id);
  }
  for (const id of ['PIA21919', 'PIA20050', 'Ishtar_terra_topo.jpg']) {
    assert.ok(bySource.get(id).imagingBadges.includes('地形高程'), id);
  }
  for (const id of ['PIA21530', 'PIA21196', 'PIA25350', 'PIA26252', 'PIA21176', 'PIA10058', 'PIA10024', 'PIA20050', 'PIA09996']) {
    assert.ok(bySource.get(id).imagingBadges.includes('窄幅长条'), id);
  }
  for (const id of ['PIA10383', 'PIA12909', 'Titania_(moon)_labeled.jpg', 'Voyager_2_picture_of_Oberon_mod.jpg',
    'PIA19841', 'PIA24968', 'PIA01285', 'PIA00607', 'PIA01289']) {
    assert.ok(bySource.get(id).imagingBadges.includes('含图注/拼版'), id);
  }
  for (const id of ['PIA14599', 'PIA14858']) assert.ok(bySource.get(id).imagingBadges.includes('背光弱光'), id);
  for (const id of ['PIA21443', 'PIA17660']) assert.ok(bySource.get(id).imagingBadges.includes('存在观测争议'), id);
  for (const id of ['PIA21068', 'PIA17485', '67P_Churyumov-Gerasimenko_-_Rosetta_(32755885495).png']) {
    const photo = bySource.get(id);
    assertChinese(photo.rightsNoticeZh, 12);
    assert.equal(new URL(photo.rightsSource).protocol, 'https:');
  }
  assert.match(bySource.get('PIA17660').captionZh, /凯克.*水汽.*韦布.*未检出/);
  assert.match(bySource.get('PIA01975').captionZh, /五颗卫星/);
  assert.match(bySource.get('PIA23792').captionZh, /C\/2020 F3/);
  assert.match(bySource.get('PIA18032').captionZh, /C\/2014 C3/);
  const occator = targets.find(target => target.key === 'ceres/occator');
  assert.equal(occator.titleZh, '奥卡托撞击坑');
  assert.deepEqual(occator.landmarkRef, { bodyId: 'ceres', landmarkId: 'occator' });
  assert.ok(occator.photos.every(photo => photo.titleZh.includes('奥卡托')));
});

test('subjects map to their real catalog bodies, existing landmarks and gallery groups', () => {
  const reassignedBodies = {
    'jupiter/amalthea': 'amalthea',
    'jupiter/callisto-craters': 'callisto',
    'jupiter/callisto-valhalla': 'callisto',
    'jupiter/europa-chaos': 'europa',
    'jupiter/europa-plumes': 'europa',
    'jupiter/ganymede-galileo': 'ganymede',
    'jupiter/himalia': 'himalia',
    'jupiter/io-loki': 'io',
    'pluto/charon-mordor': 'charon',
    'saturn/titan-lakes': 'titan',
    'saturn/daphnis': 'daphnis',
    'asteroid-eros/asteroid-eros': 'eros',
    'comet-halley/comet-halley': 'halley',
    'uranus/ariel': 'ariel',
    'uranus/oberon': 'oberon',
    'uranus/titania': 'titania',
    'uranus/umbriel': 'umbriel',
  };
  const outsideCatalog = new Set([
    'comet-hale-bopp/comet-hale-bopp', 'comet-neowise/comet-neowise',
    'solar-system/family-portrait', 'solar-system/pale-blue-dot',
  ]);
  const groupIds = new Set(groups.map(group => group.id));
  assert.equal(groupIds.size, groups.length);
  for (const target of targets) {
    const [manifestBody, feature] = target.key.split('/');
    const bodyId = outsideCatalog.has(target.key) ? null : reassignedBodies[target.key] ?? manifestBody;
    assert.equal(target.appBodyId, bodyId, target.key);
    assert.equal(target.inCatalog, bodyId !== null, target.key);
    if (bodyId !== null) assert.ok(catalogBodies.has(bodyId), target.key);
    const landmarkId = target.key === 'mars/dust-storm' ? 'mars-dust-storm' : feature;
    const exists = landmarks[bodyId]?.some(landmark => landmark.id === landmarkId);
    assert.deepEqual(target.landmarkRef, exists ? { bodyId, landmarkId } : null, target.key);

    const primary = catalogBodies.get(bodyId)?.parent ?? bodyId ?? manifestBody;
    const expectedGroup = primary === 'earth' ? 'earth-moon'
      : ['mercury', 'venus'].includes(primary) ? 'inner'
      : ['solar-system', 'sun', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'].includes(primary) ? primary
      : 'dwarf-and-small';
    assert.ok(groupIds.has(target.systemGroup), target.key);
    assert.equal(target.systemGroup, expectedGroup, target.key);
  }
  const spokes = targets.find(target => target.key === 'saturn/ring-spokes');
  assert.equal(spokes.landmarkRef, null);
  assert.match(spokes.summaryZh, /卡西尼号.*观测/);
  const attached = new Set(targets.filter(target => target.landmarkRef)
    .map(target => target.landmarkRef.bodyId + '/' + target.landmarkRef.landmarkId));
  const sceneLandmarks = Object.entries(landmarks).flatMap(([bodyId, features]) =>
    features.map(feature => bodyId + '/' + feature.id));
  assert.deepEqual(sceneLandmarks.filter(key => !attached.has(key)), ['moon/crystal-palace-l1']);
});

test('queries share a lazy catalog and return complete, deduplicated photo lists', async () => {
  assert.equal(loadLandmarkPhotoCatalog(), loadLandmarkPhotoCatalog());
  assert.deepEqual(await getGalleryTargets(), targets);
  assert.equal(await getTargetByKey('does-not-exist'), null);
  const europaChaos = await getTargetByKey('jupiter/europa-chaos');
  assert.equal(europaChaos.appBodyId, 'europa');
  const europaPlumes = await getTargetByKey('jupiter/europa-plumes');
  assert.deepEqual(europaPlumes.landmarkRef, { bodyId: 'europa', landmarkId: 'europa-plumes' });
  assert.ok((await getPhotosForLandmark('europa', 'europa-plumes')).length > 0);
  assert.deepEqual(await getPhotosForBody('europa'), [...europaChaos.photos, ...europaPlumes.photos]);
  assert.deepEqual(await getGalleryTargets({ systemGroup: 'jupiter', bodyId: 'europa', inCatalog: true }),
    [europaChaos, europaPlumes]);
  assert.deepEqual(await getGalleryTargets({ systemGroup: 'saturn', bodyId: 'daphnis', inCatalog: true }),
    [await getTargetByKey('saturn/daphnis')]);
  assert.ok((await getGalleryTargets({ landmarkOnly: true })).every(target => target.landmarkRef));

  for (const bodyId of new Set(targets.map(target => target.appBodyId).filter(Boolean))) {
    const result = await getPhotosForBody(bodyId);
    assert.deepEqual(result, targets.filter(target => target.appBodyId === bodyId).flatMap(target => target.photos), bodyId);
    assert.equal(new Set(result.map(photo => photo.sha256_16)).size, result.length, bodyId);
  }
  for (const target of targets) {
    const { key: targetKey, titleZh: targetTitleZh, landmarkRef, appBodyId, inCatalog, systemGroup } = target;
    for (const photo of target.photos) {
      assert.deepEqual([photo.targetKey, photo.targetTitleZh, photo.landmarkRef, photo.appBodyId, photo.inCatalog, photo.systemGroup],
        [targetKey, targetTitleZh, landmarkRef, appBodyId, inCatalog, systemGroup], photo.url);
    }
  }
  for (const target of targets.filter(target => target.landmarkRef)) {
    const { bodyId, landmarkId } = target.landmarkRef;
    assert.deepEqual(await getPhotosForLandmark(bodyId, landmarkId), target.photos, target.key);
  }
  assert.deepEqual(await getPhotosForLandmark('saturn', 'ring-spokes'), []);
  assert.deepEqual(await getPhotosForLandmark('mars', 'dust-storm'), []);
  for (const id of ['daphnis', 'arrokoth', 'eros', 'halley', 'comet-67p', 'bennu'])
    assert.ok((await getPhotosForBody(id)).length > 0, id);
  assert.deepEqual(await getPhotosForBody(null), []);

  const gallery = await getGalleryGroups();
  assert.deepEqual(gallery.map(group => group.id), groups.map(group => group.id));
  assert.deepEqual(gallery.flatMap(group => group.targets.map(target => target.key)).sort(),
    targets.map(target => target.key).sort());
  for (const group of gallery) {
    assert.ok(group.targets.length > 0, group.id);
    assert.equal(group.photoCount, new Set(group.targets.flatMap(target => target.photos.map(photo => photo.sha256_16))).size, group.id);
    assert.deepEqual(group.photos, group.targets.flatMap(target => target.photos));
    const primary = group.id === 'earth-moon' ? 'earth' : group.id;
    const members = systemMembers(primary);
    if (members.length > 1) {
      const displayed = new Set(group.targets.filter(target => target.inCatalog).map(target => target.appBodyId));
      assert.deepEqual([...displayed], members.map(body => body.id).filter(id => displayed.has(id)), group.id);
    }
  }
  assert.equal(gallery.reduce((total, group) => total + group.photoCount, 0), 189);
});
