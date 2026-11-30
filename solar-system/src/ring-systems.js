import measuredRegions from './ring-regions.json';
import { overviewRingSystems, overviewRingSystemFor } from './ring-overview.js';
export { createRingSystemGeometry, ringSpan } from './ring-overview.js';

const saturn = { ...overviewRingSystems.saturn, regions: measuredRegions.regions };
export const ringSystems = { ...overviewRingSystems, saturn };
export const ringSystemFor = id => id === 'saturn' ? saturn : overviewRingSystemFor(id);
