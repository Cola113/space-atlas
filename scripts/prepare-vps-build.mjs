import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { scenes } from '../platform/scenes.js';

const revision = process.argv[2];
if (!/^[a-f0-9]{40}$/.test(revision ?? '')) {
  throw new Error('Pass the full Git revision used to build dist.');
}

const prefix = `/__atlas/${revision}`;
const publicPaths = /(["'`]|url\()\/(?=(?:assets|ephemeris|surface|shared|licenses|landmarks)\/|solar-system\/(?:textures|sky|easter-eggs|three-forks|observatory-thumbs|eclipse|tiangong)(?=[/"'`])|(?:orion-nebula|whirlpool-galaxy)\/[\w-]+\.(?:json|webp))/g;
// Vite prepends `/` to these dependency paths when preloading dynamic imports.
// Give the preload and the subsequent relative import the same release URL.
const preloadPaths = /(["'])assets\/([\w.-]+\.(?:js|css))\1/g;
const pages = ['index.html', ...scenes.map(scene => `${scene.path.slice(1)}index.html`)];
const chunks = (await readdir('dist/assets')).filter(name => /\.(?:js|css)$/.test(name));
const chunkNames = new Set(chunks);
for (const relative of [...pages, ...chunks.map(name => join('assets', name))]) {
  const path = join('dist', relative);
  const source = await readFile(path, 'utf8');
  let output = source.replace(publicPaths, (_match, quote) => `${quote}${prefix}/`);
  if (relative.endsWith('.js')) {
    output = output.replace(preloadPaths, (match, quote, name) => chunkNames.has(name)
      ? `${quote}${prefix.slice(1)}/assets/${name}${quote}` : match);
  }
  await writeFile(path, output);
}
await writeFile('dist/deploy-revision.txt', `${revision}\n`);
