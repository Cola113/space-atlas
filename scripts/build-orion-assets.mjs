import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';

const execFileAsync = promisify(execFile);

const OPTICAL_URL = 'https://cdn.esahubble.org/archives/images/publicationjpg/heic0601a.jpg';
const OPTICAL_PAGE = 'https://esahubble.org/images/heic0601a/';
const OPTICAL_CREDIT =
  'NASA, ESA, M. Robberto (Space Telescope Science Institute/ESA) and the Hubble Space Telescope Orion Treasury Project Team';
const INFRARED_URL = 'https://cdn.eso.org/images/large/eso1006a.jpg';
const INFRARED_PAGE = 'https://www.eso.org/public/images/eso1006a/';
const INFRARED_CREDIT = 'ESO/J. Emerson/VISTA. Acknowledgment: Cambridge Astronomical Survey Unit';
const LICENSE = 'CC BY 4.0';
const LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';

const defaultOutputDir = fileURLToPath(new URL('../public/orion-nebula/', import.meta.url));
const registerScript = fileURLToPath(new URL('./register-orion.py', import.meta.url));

async function sha256File(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

async function resolveInput(argPath, url, tempDir, filename) {
  if (argPath) return path.resolve(argPath);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Source download failed (${url}): ${response.status}`);
  const target = path.join(tempDir, filename);
  await writeFile(target, Buffer.from(await response.arrayBuffer()));
  return target;
}

async function runRegistration(opticalPath, infraredPath, outputDir) {
  const candidates = process.env.PYTHON
    ? [[process.env.PYTHON, []]]
    : process.platform === 'win32'
      ? [['python', []], ['py', ['-3']]]
      : [['python3', []], ['python', []]];
  let lastError;
  for (const [command, prefixArgs] of candidates) {
    try {
      const { stdout } = await execFileAsync(
        command,
        [...prefixArgs, registerScript, opticalPath, infraredPath, outputDir],
        { maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      );
      return JSON.parse(stdout);
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        lastError = error;
        continue;
      }
      throw error;
    }
  }
  throw lastError ?? new Error('Python executable not found for register-orion.py');
}

const outputDir = process.argv[4] ? path.resolve(process.argv[4]) : defaultOutputDir;
await mkdir(outputDir, { recursive: true });

let tempDir = null;
try {
  if (!process.argv[2] || !process.argv[3]) {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'orion-assets-'));
  }

  const opticalPath = await resolveInput(process.argv[2], OPTICAL_URL, tempDir, 'heic0601a.jpg');
  const infraredPath = await resolveInput(process.argv[3], INFRARED_URL, tempDir, 'eso1006a.jpg');

  const metadata = await sharp(opticalPath).metadata();
  if (metadata.width !== 4000 || metadata.height !== 4000) {
    throw new Error(`Unexpected optical source dimensions: ${metadata.width}x${metadata.height}`);
  }

  const [opticalSha256, infraredSha256, registered] = await Promise.all([
    sha256File(opticalPath),
    sha256File(infraredPath),
    runRegistration(opticalPath, infraredPath, outputDir),
  ]);

  const manifest = {
    source: OPTICAL_URL,
    page: OPTICAL_PAGE,
    license: LICENSE,
    credit: OPTICAL_CREDIT,
    sourceSha256: opticalSha256,
    originalDimensions: [metadata.width, metadata.height],
    observationDimensions: [2048, 2048],
    generatedWithAI: false,
    starCandidates: registered.starCandidates,
    cloudGuideDimensions: [2048, 2048],
    densityGuideDimensions: [320, 320],
    modifications:
      'Local compact-star extraction with connected components and brightness-weighted centroids, masked ring interpolation, and registered 2048-pixel optical and near-infrared guides. Depth, extinction and stellar distances are illustrative.',
    visibleBands: ['B', 'V', 'H-alpha', 'I', 'Z', 'additional ground-based observations'],
    infrared: {
      source: INFRARED_URL,
      page: INFRARED_PAGE,
      license: LICENSE,
      sourceSha256: infraredSha256,
      originalDimensions: registered.nirDimensions,
      bands: ['Z', 'J', 'Ks'],
      wavelengthsMicrometers: [0.88, 1.25, 2.15],
      fieldArcminutes: [71.84, 88.35],
      starCandidates: registered.infraredCandidates,
      credit: INFRARED_CREDIT,
      licenseUrl: LICENSE_URL,
    },
    registration: registered.registration,
    creditReference: 'README.md',
    fieldArcminutes: [30.03, 30.03],
    licenseUrl: LICENSE_URL,
  };

  await writeFile(path.join(outputDir, 'source.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  await Promise.all(['emission.webp', 'cloud-detail.webp'].map(file => rm(path.join(outputDir, file), { force: true })));

  console.log(JSON.stringify({
    starCandidates: registered.starCandidates,
    infraredCandidates: registered.infraredCandidates,
    anchorCount: registered.registration.anchorCount,
    rmsPixels: registered.registration.rmsPixels,
    sourceDimensions: [metadata.width, metadata.height],
    infraredDimensions: registered.nirDimensions,
  }));
} finally {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
}
