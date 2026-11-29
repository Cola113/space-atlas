import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const revision = process.argv[2];
if (!/^[a-f0-9]{40}$/.test(revision ?? '')) {
  throw new Error('Pass the full Git revision used to build dist.');
}

const prefix = `/__atlas/${revision}`;
const publicPaths = /(["'`]|url\()\/(?=(?:assets|ephemeris|surface|shared|licenses)\/|solar-system\/(?:textures|sky|easter-eggs)(?=[/"'`])|orion-nebula\/[\w-]+\.(?:json|webp))/g;
const pages = ['index.html', 'solar-system/index.html', 'black-hole/index.html', 'orion-nebula/index.html'];
const chunks = (await readdir('dist/assets')).filter(name => /\.(?:js|css)$/.test(name));
for (const relative of [...pages, ...chunks.map(name => join('assets', name))]) {
  const path = join('dist', relative);
  const source = await readFile(path, 'utf8');
  const output = source.replace(publicPaths, (_match, quote) => `${quote}${prefix}/`);
  await writeFile(path, output);
}
await writeFile('dist/deploy-revision.txt', `${revision}\n`);
