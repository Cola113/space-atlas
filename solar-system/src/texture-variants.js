const optimized = 'optimized/';
const artMaps = new Set([
  'adrastea', 'amalthea', 'ariel', 'haumea', 'himalia', 'hydra', 'hyperion',
  'miranda', 'nereid', 'nix', 'pandora', 'phoebe', 'styx', 'umbriel',
]);

export const largeTextureKeys = new Set([
  '8k_mercury.jpg', '8k_venus_surface.jpg', '8k_earth_daymap.jpg', '8k_mars.jpg',
]);

export const optimizedBaseTextures = Object.freeze({
  '2k_titan-haze.png': `${optimized}titan-haze.webp`,
});

export const optimizedPanoramas = Object.freeze({
  '/surface/mars.webp': '/surface/optimized/mars.webp',
});

export function highTextureCandidates(source, fullResolution = false) {
  if (largeTextureKeys.has(source) && !fullResolution) {
    const stem = source.slice(3, -4);
    const webp = `${optimized}${stem}-4096.webp`;
    if (source === '8k_earth_daymap.jpg' || source === '8k_mars.jpg') return [webp];
    return [`${optimized}${stem}-4096.avif`, webp];
  }
  const art = /^artistic\/(.+)-3840\.webp$/.exec(source)?.[1];
  return artMaps.has(art) ? [`${optimized}${art}-3840.avif`, source] : [source];
}

export const optimizedArtKeys = [...artMaps].map(id => `artistic/${id}-3840.webp`);
