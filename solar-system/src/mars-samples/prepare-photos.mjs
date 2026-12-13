// At repository root: node solar-system/src/mars-samples/prepare-photos.mjs [--download]
// Archival inputs stay under ignored work/. This never generates terrain or
// applies synthetic detail. The published pictures are independent WebP crops.
import {createHash} from 'node:crypto';
import {createReadStream, createWriteStream} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {field, frame, portraits} from './frames.js';
import {samples} from './mission.js';

const input='work/mars-find-tubes/', output='public/solar-system/three-forks/';
const root='https://assets.science.nasa.gov/content/dam/science/psd/';
const frames=[
  ['photojournal/pia/pia25/pia25736/PIA25736.jpg','acd6e086fc602f078049bf6299c39f2264d05682730f1eb07edc4471adbd2549'],
  ['mars/internal_resources/details/original/1557_PIA25736-FigureA.jpg','73c0fc3606a3f8b3ce94ae0fb9f99b2191d4427f9c60f3ac3b8303b6fe837a68'],
  ['photojournal/pia/pia26/pia26643/PIA26643.jpg','75fa8352d57bfe1e2eb0d655712283b5837f25577806bb66f3035bbdd834d01a'],
];
await mkdir(input,{recursive:true});
await mkdir(output,{recursive:true});
for (const [path,sha] of frames) {
  const local=input+path.split('/').at(-1);
  if (process.argv.includes('--download')) {
    const response=await fetch(root+path);
    if (!response.ok) throw Error(path+' '+response.status);
    await pipeline(response.body,createWriteStream(local));
  }
  const hash=createHash('sha256');
  for await (const bytes of createReadStream(local)) hash.update(bytes);
  assert.equal(hash.digest('hex'),sha,'Re-register this source: '+path);
}
const source=()=>sharp(input+'PIA25736.jpg',{limitInputPixels:600_000_000});
await source().extract(frame).resize(frame.width/8).webp({quality:84}).toFile(output+'depot.webp');
// Use original JPEG samples for the magnifiers, NOT the reduced overview.
// Only two horizontal strips contain tubes. Bound the decoded working set.
const top=2600, left=7400;
const strip=await source().extract({left,top,width:18400,height:1700}).png().toBuffer();
// PIA26643 zero-based [column,row], read by *name*. Amalik = WB3, not WB1.
// See the NASA manifest and the supporting PDS report linked in README.
const cells={
  Roubion:[1,0], Montdenier:[2,0], Coulettes:[5,0], Malay:[7,0], Atsah:[9,0],
  Skyland:[0,1], Bearwallow:[3,1], Mageik:[5,1], 'Amalik Witness':[6,1], 'Crosswind Lake':[9,1],
};
for (const {name,number} of samples) {
  const {x,y,crop}=portraits[name];
  const distant=y<top+1700;
  const {width,height}=field({name});
  await (distant?sharp(strip):source())
    .extract({left:x-width/2-(distant?left:0),top:y-height/2-(distant?top:0),width,height})
    .webp({quality:83}).toFile(output+'field-'+number+'.webp');
  await (distant?sharp(strip):source())
    .extract({left:x-crop/2-(distant?left:0),top:y-crop/2-(distant?top:0),width:crop,height:crop})
    .resize(218,218,{withoutEnlargement:true}).webp({quality:93}).toFile(output+'tube-'+number+'.webp');
  const [column,row]=cells[name];
  await sharp(input+'PIA26643.jpg')
    .extract({left:column*1150+55,top:row*1400+180,width:1040,height:1040})
    .resize(720).webp({quality:90}).toFile(output+'cache-'+number+'.webp');
}

// The catalogue juxtaposes views of Roubion (not one composite observation):
// the WATSON tube on the ground and a round CacheCam inset from before sealing.
const mask=Buffer.from('<svg width="128" height="128"><circle cx="64" cy="64" r="63" fill="white"/></svg>');
const ring=Buffer.from('<svg width="128" height="128"><circle cx="64" cy="64" r="62.5" stroke="#ffe8b5" stroke-width="2" fill="none"/></svg>');
const inside=await sharp(output+'cache-4.webp').resize(128).composite([{input:mask,blend:'dest-in'},{input:ring}]).png().toBuffer();
await sharp(output+'watson-4.webp').extract({left:70,top:32,width:384,height:216})
  .composite([{input:inside,left:244,top:65}]).webp({quality:91}).toFile('public/solar-system/observatory-thumbs/samples.webp');
