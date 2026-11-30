import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { landingSites } from '../solar-system/src/surface/geometry.js';
import { easterEggLandingSites } from '../solar-system/src/easter-eggs/songbird-2077.js';
import {
  highTextureCandidates, largeTextureKeys, optimizedArtKeys,
  optimizedBaseTextures, optimizedPanoramas,
} from '../solar-system/src/texture-variants.js';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const textureRoot = 'solar-system/textures/';
const previewMinimumBytes = 1_000_000;
const checksum = buffer => createHash('sha256').update(buffer).digest('hex');
const entries = [];

function variationPixels(data, width, height) {
  let seam = 0;
  for (let y = 0; y < height; y++) {
    const left = y * width * 4;
    const right = left + (width - 1) * 4;
    for (let channel = 0; channel < 3; channel++)
      seam += Math.abs(data[left + channel] - data[right + channel]);
  }
  return seam / (height * 3);
}

async function convert(source, output, {width, quality, maxQuality = quality, lossless = false, preserveAlpha = false}) {
  const input = await readFile(resolve(publicDir, source));
  const prepared = sharp(input).toColourspace('srgb');
  if (width) prepared.resize({width, withoutEnlargement:true});
  const avif = output.endsWith('.avif');
  const options = avif ? {quality, effort:3, chromaSubsampling:'4:4:4'} : {quality, effort:5, lossless, alphaQuality:100};
  const allPixels = input => input.ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const baseline = await allPixels(prepared.clone());
  const {width: measuredWidth, height} = baseline.info;
  const sourceSeam = variationPixels(baseline.data, measuredWidth, height);
  let encoded, psnr, seam;
  for (let attempt = quality; attempt <= maxQuality; attempt += 2) {
    options.quality = attempt;
    const image = prepared.clone();
    encoded = await (avif ? image.avif(options) : image.webp(options)).toBuffer();
    const decoded = await allPixels(sharp(encoded).toColourspace('srgb'));
    if (measuredWidth !== decoded.info.width || height !== decoded.info.height)
      throw new Error(`Unexpected output size: ${output}`);
    let squaredError = 0;
    let visibleChannels = 0;
    for (let i = 0; i < baseline.data.length; i += 4) {
      const alpha = baseline.data[i + 3];
      if (preserveAlpha && alpha !== decoded.data[i + 3]) throw new Error(`Alpha changed: ${output}`);
      if (!alpha) continue;
      for (let channel = 0; channel < 3; channel++) squaredError += (baseline.data[i + channel] - decoded.data[i + channel]) ** 2;
      visibleChannels += 3;
    }
    psnr = squaredError ? 10 * Math.log10(255 ** 2 * visibleChannels / squaredError) : null;
    seam = variationPixels(decoded.data, measuredWidth, height);
    if (lossless && !baseline.data.equals(decoded.data)) throw new Error(`Lossless conversion changed pixels: ${output}`);
    if ((psnr === null || psnr >= 35) && seam <= sourceSeam + 3) break;
  }
  if (encoded.length >= input.length || (psnr !== null && psnr < 35) || seam > sourceSeam + 3)
    throw new Error(`Review ${output}: ${encoded.length}/${input.length} bytes, PSNR ${psnr}, seam ${sourceSeam} to ${seam}`);
  const target = resolve(publicDir, output);
  await mkdir(dirname(target), {recursive:true});
  await writeFile(target, encoded);
  const original = await sharp(input).metadata();
  entries.push({
    source, sourceSize:[original.width, original.height], sourceBytes:input.length, sourceSha256:checksum(input),
    output, size:[measuredWidth, height], bytes:encoded.length, sha256:checksum(encoded), options, psnr,
    sourceSeam, seam, ...(preserveAlpha && {alphaIdentical:true}), ...(lossless && {pixelsIdentical:true}),
  });
  console.log(`${output} ${(encoded.length / 1e6).toFixed(2)} MB ${psnr?.toFixed(2) ?? 'lossless'}`);
}

for (const source of [...largeTextureKeys, ...optimizedArtKeys]) {
  const isLarge = largeTextureKeys.has(source);
  const candidates = highTextureCandidates(source).filter(candidate => candidate !== source);
  for (const candidate of candidates)
    await convert(textureRoot + source, textureRoot + candidate, {
      width: isLarge ? 4096 : undefined, quality: candidate.endsWith('.avif') ? 82 : 90,
    });
}
for (const [source, output] of Object.entries(optimizedBaseTextures))
  await convert(textureRoot + source, textureRoot + output, {quality:100, lossless:true});
for (const [source, output] of Object.entries(optimizedPanoramas))
  await convert(source.slice(1), output.slice(1), {quality:88, preserveAlpha:true});

const previews = {};
for (const site of Object.values({ ...landingSites, ...easterEggLandingSites })) {
  const urls = [...new Set([site.texture, site.mobileTexture || site.texture])];
  const fullSizes = await Promise.all(urls.map(url => stat(resolve(publicDir, (optimizedPanoramas[url] || url).slice(1)))));
  const eligible = urls.filter((_, index) => fullSizes[index].size >= previewMinimumBytes);
  if (!eligible.length) continue;
  const output = `/surface/optimized/${site.siteId}-preview.webp`;
  await convert((site.mobileTexture || site.texture).slice(1), output.slice(1), {
    width:1920, quality:88, maxQuality:96, preserveAlpha:true,
  });
  for (const url of eligible) previews[url] = output;
}
await writeFile(new URL('../solar-system/src/surface/panorama-previews.json', import.meta.url), JSON.stringify(previews, null, 2) + '\n');

await writeFile(resolve(publicDir, textureRoot, 'optimized/provenance.json'), JSON.stringify({encoder:sharp.versions, entries}, null, 2) + '\n');
