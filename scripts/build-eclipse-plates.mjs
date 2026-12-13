// Usage: node scripts/build-eclipse-plates.mjs path/to/originals
// Original filenames, checksums and credits are documented with the textures.
import { readFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import sharp from 'sharp';

const dest = 'public/solar-system/eclipse';
const source = JSON.parse(await readFile(join(dest, 'provenance.json'), 'utf8'));
const directory = process.argv[2];
if (!directory) throw Error('Expected directory with both NASA originals');
await mkdir(dest, { recursive: true });
for (const {file, sha256, crop, width, texture} of source.plates) {
  const input = await readFile(join(directory, file));
  if (createHash('sha256').update(input).digest('hex') !== sha256) throw Error('Unexpected input: ' + file);
  const reduced = sharp(input).extract(crop).resize(width);
  let result = reduced;
  if (texture === 'photosphere.webp') {
    // Map the single calibrated intensity channel to a warm solar-filter
    // display. Retain the real spots and centre-to-limb falloff.
    const grey = await reduced.greyscale().raw().toBuffer();
    const rgb = Buffer.alloc(grey.length * 3);
    for (let i = 0; i < grey.length; i++) {
      const v = grey[i] / 145;
      rgb[3*i] = Math.min(255, Math.round(255 * v ** .44));
      rgb[3*i+1] = Math.min(255, Math.round(215 * v ** .65));
      rgb[3*i+2] = Math.min(255, Math.round(143 * v ** .8));
    }
    result = sharp(rgb, {raw: {width, height:width, channels:3}});
  }
  const output = await result.webp({quality: 95, effort: 6, smartSubsample:true}).toFile(join(dest, texture));
  console.log(texture, output.width, output.height, output.size);
}
