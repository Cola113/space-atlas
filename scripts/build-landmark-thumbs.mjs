import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';
import sharp from 'sharp';

const root = new URL('../public/landmarks/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8'));
const destinations = new Set();
const jobs = manifest.targets.flatMap(({ body, feature, photos }) => photos.map(photo => {
  const parts = photo.file.split('/');
  if (parts.length !== 3 || parts[0] !== body || parts[1] !== feature ||
      body.toLowerCase() === 'thumbs' ||
      parts.some(part => !part || part === '.' || part === '..' || /[\\%?#:]/.test(part)) ||
      !/\.(?:jpe?g|png)$/i.test(parts[2]) || photo.url !== `/landmarks/${photo.file}`) {
    throw new Error(`Invalid original path: ${photo.file}`);
  }
  const destination = `thumbs/${photo.file.slice(0, -posix.extname(photo.file).length)}.webp`;
  const destinationKey = destination.toLowerCase();
  if (destinations.has(destinationKey)) throw new Error(`Duplicate thumbnail path: ${destination}`);
  destinations.add(destinationKey);
  return { photo, destination };
}));

let bytes = 0;
let updated = 0;
const sameDimensions = [];
const largerFiles = [];

for (const { photo, destination } of jobs) {
  const original = new URL(photo.file, root);
  const output = new URL(destination, root);
  const image = sharp(await readFile(original));
  const { autoOrient: { width, height } } = await image.metadata();
  if (width !== photo.width || height !== photo.height) {
    throw new Error(`Original dimensions differ from manifest: ${photo.file}`);
  }
  const ratio = width / height;
  const limit = ratio >= 2.4 || ratio <= 0.45 ? 960 : 640;
  const { data, info } = await image.autoOrient()
    .resize({ width: limit, height: limit, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });

  const previous = await readFile(output).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!previous?.equals(data)) {
    await mkdir(new URL(`${posix.dirname(destination)}/`, root), { recursive: true });
    const temporary = new URL(`${destination}.${randomUUID()}.tmp`, root);
    try {
      await writeFile(temporary, data, { flag: 'wx' });
      await rename(temporary, output);
    } finally {
      await rm(temporary, { force: true });
    }
    updated += 1;
  }

  bytes += info.size;
  if (info.width === width && info.height === height) sameDimensions.push(photo.file);
  if (info.size >= photo.bytes) largerFiles.push(photo.file);
}

console.log(`Thumbnails: ${jobs.length} WebP, ${bytes} bytes (${(bytes / 1024 ** 2).toFixed(2)} MiB), ${updated} written.`);
if (sameDimensions.length) {
  console.log(`Originals already fit the size limit:\n${sameDimensions.join('\n')}`);
}
if (largerFiles.length) {
  console.log(`WebP encoding did not reduce file size:\n${largerFiles.join('\n')}`);
}
