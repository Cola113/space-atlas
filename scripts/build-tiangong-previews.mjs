// Precompute the preview mip of each existing GIBS atlas. The projected area,
// time, colour convention and UV bounds are exactly the same as their full
// versions. These 3 small inputs ship only with the lazy station module.
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const root=new URL('../solar-system/src/tiangong/first-frame/',import.meta.url);
await mkdir(root,{recursive:true});
for(const name of ['andes','east-china','mozambique']){
  const original=new URL('../public/solar-system/tiangong/'+name+'.webp',import.meta.url);
  const mip=await sharp(await readFile(original))
    .resize({width:512}).webp({quality:78,effort:5}).toBuffer();
  await writeFile(new URL(name+'.webp',root),mip);
}
