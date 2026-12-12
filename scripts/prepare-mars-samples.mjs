// Offline by default. Optional --download obtains only the public mission records below.
// Run at project root; originals stay out of the distributable tree.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {parse} from 'csv-parse/sync';
import sharp from 'sharp';

const cache = 'work/mars-depot/';
const assets = 'public/solar-system/three-forks/';
await Promise.all([mkdir(cache,{recursive:true}),mkdir(assets,{recursive:true})]);
const archive = 'https://pds-geosciences.wustl.edu/m2020/urn-nasa-pds-mars2020_sample_depot_three_forks/';
const metadata = archive + 'miscellaneous/sample_metadata/sample_tube_';
const base = archive + 'miscellaneous/depot/m20_orbital_map_three_forks.';
const mmgis = 'https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_';
const media = 'https://assets.science.nasa.gov/content/dam/science/psd/mars/downloadable_items/4/';
const refs = {
  'wp.json': mmgis + 'waypoints.json',
  'path.json': mmgis + 'traverse.json',
  'sample_tube_locations.csv': metadata + 'locations.csv',
  'sample_tube_event_sols.csv': metadata + 'event_sols.csv',
  'sample_drop_timestamps.csv': archive + 'data/sample_drop_events/sample_drop_timestamps.csv',
  'm20_orbital_map_three_forks.xml': base + 'xml',
  'm20_orbital_map_three_forks.tiff': base + 'tiff',
  'PIA25682.jpg': media + '7/47939_PIA25682.jpg',
  'PIA25738-FigureA.png': media + '8/48001_PIA25738-FigureA.png',
};
// Manual measurements refer to these exact source frames and this PDS projection.
const expected = {
  'm20_orbital_map_three_forks.xml':'a1986ac08ec2350fd1d2d9bbc51b26ef3f8cc7c54b1da9a358d1f3ae8ab2052d',
  'm20_orbital_map_three_forks.tiff':'e029cfa38dcb01eebd897853d6f8874219f28a4f07b98c66c0f115238ba6b697',
  'PIA25682.jpg':'80da5b9e27fe9b4208ba81f5e533bd0c6b871c29923159b8d247523e543bfeb8',
  'PIA25738-FigureA.png':'4eec7b72aab32f337d3356974abd5212183f6b5a0853908325bd1b0cd28614d8',
};
for (const [name, url] of Object.entries(refs)) {
  if (process.argv.includes('--download')) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    await writeFile(cache+name, Buffer.from(await response.arrayBuffer()));
  }
  const sha = createHash('sha256').update(await readFile(cache+name)).digest('hex');
  if (expected[name]) assert.equal(sha,expected[name],`Re-check ${name} before regenerating`);
  console.log(sha,name);
}

const csv = async name => parse(await readFile(cache+name+'.csv'),{columns:true});
const [locations,events,times] = await Promise.all(
  ['sample_tube_locations','sample_tube_event_sols','sample_drop_timestamps'].map(csv));
const features = async key => JSON.parse(await readFile(cache+key+'.json','utf8')).features;
const points = (await features('wp')).map(f=>f.properties);
const paths = await features('path');
const waypoint = drive => points.find(p=>p.site===32 && p.drive===drive);
assert.equal(locations.length,10);
const samples = locations.map((r,i) => {
  const site = +r.Site, drive = +r.Drive, sol = +r['Dropoff Sol'];
  const lat = +r['Rover Latitude'], lon = +r['Rover Longitude'];
  const arrival = +events[i]['Bump Sol'];
  const stamp = times[i]['MARS_SURFACE Timestamp (LMST)'];
  for (const v of [events[i],times[i]]) assert.equal(v['Sample Designation'],r['Sample Designation']);
  assert.equal(+events[i]['Drop Sol'],sol);
  assert.equal(Number(stamp.slice(4,8)),sol);
  const p = waypoint(drive);
  assert.deepEqual([p.site,p.sol,p.lat,p.lon],[site,arrival,lat,lon]);
  return {name:r['Sample Name'],drive,lat,lon,arrival,sol,lmst:stamp.split('M')[1],bearing:+r['Sample Tube Azimuth']};
});

// The 668 segment duplicates the RMC pair of 667. Use the PDS arrival sol and
// matching end-of-drive localizations, not both. End the last drive at the
// Sol 693 picture stop, not at the day's final position another ~45 m on.
const drives = [148,250,378,482,580,672,774,896,1038,1174,1184,1208];
const route = drives.map((drive,i) => {
  const p = waypoint(drive);
  const from = waypoint(drives[i-1] ?? 0);
  const matches = paths.filter(({properties:q})=>q.sol===p.sol && q.fromRMC===from.RMC);
  assert.equal(matches.length,1);
  const [{properties,geometry}] = matches;
  const coords = geometry.coordinates;
  const end = coords.findIndex(([x,y])=>Math.abs(x-p.lon)<2e-8 && Math.abs(y-p.lat)<2e-8);
  assert(end>0,`Missing recorded stop ${drive}`);
  assert(Math.abs(coords[0][0]-from.lon)<2e-8 && Math.abs(coords[0][1]-from.lat)<2e-8);
  if (p.sol!==693) assert.equal(properties.toRMC,p.RMC);
  const path = coords.slice(0,p.sol===693?end+1:undefined).map(([x,y])=>[x,y]);
  return {drive,sol:p.sol,meters:p.sol===693?null:properties.length,path};
});
await writeFile('solar-system/src/mars-samples/record.json', JSON.stringify({samples,route},null,0)+'\n');

// Lossless grayscale base. Display-only tone and contrast are applied in CSS.
await sharp(cache+'m20_orbital_map_three_forks.tiff').greyscale()
  .webp({lossless:true}).toFile(assets+'orbital.webp');
await sharp(cache+'PIA25682.jpg').webp({quality:91}).toFile(assets+'deployment.webp');
// Photo centers in the original 6000x3296 WATSON mosaic. No rescaling or overlays.
const centers = [[521,811],[1827,856],[2989,857],[4200,855],[5467,841],
  [662,2495],[1826,2490],[2992,2495],[4191,2490],[5460,2494]];
for (const [i,[x,y]] of centers.entries()) {
  await sharp(cache+'PIA25738-FigureA.png')
    .extract({left:x-235,top:y-145,width:470,height:290})
    .webp({quality:88}).toFile(assets+`watson-${i+1}.webp`);
}
