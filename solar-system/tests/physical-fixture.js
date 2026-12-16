import { readFile } from 'node:fs/promises';
import { PhysicalState, physicalState } from '../src/physics/state.js';
import { EphemerisStore, EPHEMERIS_SYSTEM_IDS } from '../src/physics/ephemeris.js';

export const localFetcher = async path => {
  const buffer = await readFile(new URL(`../../public${path}`,import.meta.url));
  return {ok:true,arrayBuffer:async()=>buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength)};
};
export const localPhysics = () => new PhysicalState({ephemeris:new EphemerisStore({fetcher:localFetcher})});
export async function prepareSurfaceTests() {
  physicalState.ephemeris.fetcher=localFetcher;
  physicalState.ephemeris.maxEntries=400;
  for(const year of [1900,1971,1986,2000,2014,2015,2020,2023,2026,2027,2028,2029,2030,2031,2032,2040,2100]) {
    await physicalState.ephemeris.ensure(new Date(`${year}-01-01T00:00:00Z`),EPHEMERIS_SYSTEM_IDS,{prefetch:false});
  }
}
