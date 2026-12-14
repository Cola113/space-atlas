// Offline preparation only. No cross-origin dependencies in the scene.
// Run: node scripts/build-tiangong-tiles.mjs
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const cache=new URL('../test-results/tiangong/tiles/',import.meta.url);
const output=new URL('../public/solar-system/tiangong/',import.meta.url);
await mkdir(cache,{recursive:true});await mkdir(output,{recursive:true});
const service='https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/';
const sources=[
  {name:'andes',product:'VIIRS_Black_Marble/default/2016-01-01',level:6,row:21,col:21,format:'png'},
  {name:'mozambique',product:'BlueMarble_ShadedRelief/default',level:6,row:24,col:46,format:'jpeg'},
  {name:'east-china',product:'VIIRS_Black_Marble/default/2016-01-01',level:7,row:24,col:128,format:'png'},
];
const manifest=[];
for(const layer of sources){
  const {name,product,level,row,col,format}=layer;
  const tiles=[];
  for(let j=0;j<4;j++)for(let i=0;i<8;i++){
    tiles.push({id:tiles.length,row:row+j,col:col+i,left:i*512,top:j*512});
  }
  let next=0;
  async function worker(){
    while(next<tiles.length){
      const tile=tiles[next++];
      const file=new URL(name+'-'+tile.row+'-'+tile.col+'.'+format,cache);
      const link=service+product+'/500m/'+level+'/'+tile.row+'/'+tile.col+'.'+format;
      try{ tile.input=await readFile(file); }
      catch{
        for(let attempt=0;attempt<3;attempt++){
          try{
            const res=await fetch(link,{signal:AbortSignal.timeout(24000)});
            if(!res.ok)throw Error(link+' '+res.status);
            tile.input=Buffer.from(await res.arrayBuffer());
            const image=await sharp(tile.input).metadata();
            assert.equal(image.width,512);assert.equal(image.height,512);
            await writeFile(file,tile.input);break;
          }catch(error){if(attempt===2)throw error;}
        }
      }
      if(tile.id%8===0)console.log(name,tile.id);
    }
  }
  await Promise.all(Array.from({length:3},()=>worker()));
  // Atlas packaging only: preserve every pixel centre; no reprojection, fake
  // relief or upscaling. One 4096 x 2048 map for each of the close views.
  const atlas=await sharp({create:{width:4096,height:2048,channels:3,background:'#000'}})
    .composite(tiles.map(({left,top,input})=>({input,left,top})))
    .webp({quality:89,smartSubsample:true,effort:5}).toBuffer();
  await writeFile(new URL(name+'.webp',output),atlas);
  const degrees=360/(1.25*2**level);
  manifest.push({...layer,bounds:[-180+col*degrees,90-row*degrees,-180+(col+8)*degrees,90-(row+4)*degrees],
    width:4096,height:2048,bytes:atlas.length,source:service+product+'/500m/'+level+'/{row}/{col}.'+format,
    sourceSHA256:createHash('sha256').update(Buffer.concat(tiles.map(t=>t.input))).digest('hex')});
  console.log(name,atlas.length);
}
await writeFile(new URL('tiles.json',output),JSON.stringify(manifest,null,2)+'\n');
