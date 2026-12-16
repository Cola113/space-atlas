import {fileURLToPath} from 'node:url';
// Seamless procedural reflectance only. No image inputs or inferred craters.
import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
import {bodies} from '../solar-system/src/data.js';
import {random} from '../solar-system/src/frontier/scene-kit.js';

const root=new URL('../public/solar-system/textures/',import.meta.url);
await mkdir(new URL('dust/',root),{recursive:true});
const width=4096,height=2048;
for(const body of bodies.filter(b=>b.dustDegrees)){
  const rand=random(body.dustDegrees+600);
  const tint=Buffer.from(body.color.slice(1),'hex');
  const pixels=Buffer.alloc(width*height*3);
  const field=Float32Array.from({length:128**3},()=>rand()-.5);
  const at=(x,y,z)=>field[((z&127)<<14)+((y&127)<<7)+(x&127)];
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=x=>x*x*(3-2*x);
  function noise(x,y,z){
    const u=Math.floor(x),v=Math.floor(y),w=Math.floor(z);
    const a=smooth(x-u),b=smooth(y-v),c=smooth(z-w);
    const slice=k=>mix(mix(at(u,v,k),at(u+1,v,k),a),mix(at(u,v+1,k),at(u+1,v+1,k),a),b);
    return mix(slice(w),slice(w+1),c);
  }
  const contrast=body.id==='methone' ? .48 : 1;
  for(let j=0;j<height;j++){
    const lat=Math.PI*(j/(height-1)-.5), y=Math.sin(lat), r=Math.cos(lat);
    for(let i=0;i<width;i++){
      const lon=Math.PI*2*i/width,x=r*Math.cos(lon),z=r*Math.sin(lon);
      let variation=0;
      for(let k=0,f=3.1;k<9;k++,f*=2.07)
        variation+=noise(x*f,y*f,z*f)*(k<3?22:12);
      for(let c=0;c<3;c++)pixels[3*(j*width+i)+c]=Math.min(255,tint[c]+variation*contrast);
    }
  }
  const map=sharp(pixels,{raw:{width,height,channels:3}});
  await map.clone().webp({quality:91}).toFile(fileURLToPath(new URL(body.high,root)));
  await map.resize(1024).webp({quality:86}).toFile(fileURLToPath(new URL(body.baseTexture,root)));
}
