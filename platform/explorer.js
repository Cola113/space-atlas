// Loaded only when a deep-sky visitor asks for the catalogue. No scene renderer is mounted here.
import { scenes } from './scenes.js';
import { bodies } from '../solar-system/src/data.js';
import { landingSites } from '../solar-system/src/surface/geometry.js';
import { CELESTIAL_MOMENTS } from '../solar-system/src/celestial-moments.js';
import { createCommandPalette } from '../solar-system/src/command-palette.js';

export function createExplorer() {
  return createCommandPalette({
    bodies, landingSites, scenes, moments: CELESTIAL_MOMENTS, includeSolar: true,
    onSelect(entry) {
      if (entry.kind === 'shortcuts') { document.getElementById('atlas-help')?.click(); return; }
      let destination = entry.href || '/solar-system/';
      if (!entry.href) {
        // Hand off only an index key. External URLs cannot trigger downloads or commands.
        try { sessionStorage.setItem('space-atlas:jump', entry.id); }
        catch { destination += '?find=' + encodeURIComponent(entry.title); }
      }
      window.dispatchEvent(new Event('space-atlas:leaving'));
      location.assign(destination);
    },
  });
}
