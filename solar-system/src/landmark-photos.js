let catalogPromise;

// The data stays in a separate Vite chunk until a gallery or photo query is opened.
export function loadLandmarkPhotoCatalog() {
  // Vite serves JSON as a JS module in the browser. Native Node needs the
  // JSON import attribute when reading the catalog directly from disk.
  catalogPromise ??= (import.meta.env?.DEV
    ? import('./landmark-photos-data.json')
    : import('./landmark-photos-data.json', { with: { type: 'json' } }))
    .then(({ default: { groups, targets } }) => ({
      groups,
      targets: targets.map(target => {
        const { key, titleZh, landmarkRef, appBodyId, inCatalog, systemGroup } = target;
        const context = { targetKey: key, targetTitleZh: titleZh, landmarkRef, appBodyId, inCatalog, systemGroup };
        return { ...target, photos: target.photos.map(photo => ({ ...photo, ...context })) };
      }),
    }))
    .catch(error => {
      catalogPromise = undefined;
      throw error;
    });
  return catalogPromise;
}

function uniquePhotos(targets) {
  const photos = new Map();
  for (const target of targets) {
    for (const photo of target.photos) {
      const key = photo.sha256_16;
      if (!photos.has(key)) photos.set(key, photo);
    }
  }
  return [...photos.values()];
}

export async function getTargetByKey(key) {
  const { targets } = await loadLandmarkPhotoCatalog();
  return targets.find(target => target.key === key) ?? null;
}

export async function getGalleryTargets({ systemGroup, bodyId, inCatalog, landmarkOnly = false } = {}) {
  const { targets } = await loadLandmarkPhotoCatalog();
  return targets.filter(target =>
    (systemGroup === undefined || target.systemGroup === systemGroup) &&
    (bodyId === undefined || target.appBodyId === bodyId) &&
    (inCatalog === undefined || target.inCatalog === inCatalog) &&
    (!landmarkOnly || target.landmarkRef !== null));
}

export async function getPhotosForBody(bodyId) {
  if (!bodyId) return [];
  return uniquePhotos(await getGalleryTargets({ bodyId, inCatalog: true }));
}

export async function getPhotosForLandmark(bodyId, landmarkId) {
  if (!bodyId || !landmarkId) return [];
  const { targets } = await loadLandmarkPhotoCatalog();
  return uniquePhotos(targets.filter(target =>
    target.landmarkRef?.bodyId === bodyId && target.landmarkRef.landmarkId === landmarkId));
}

export async function getGalleryGroups() {
  const { groups, targets } = await loadLandmarkPhotoCatalog();
  return groups.map(group => {
    const members = targets.filter(target => target.systemGroup === group.id);
    const photos = uniquePhotos(members);
    return { ...group, targets: members, photos, photoCount: photos.length };
  });
}
