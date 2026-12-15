import * as THREE from 'three';
import { ResourceQueue } from './resource-queue.js';

export const textureRoot = '/solar-system/textures/';
export const firstScreenTextures = [
  ['sun', '2k_sun.jpg'], ['mercury', '2k_mercury.jpg'],
  ['venus', '2k_venus_atmosphere.jpg'], ['earth', '2k_earth_daymap.jpg'],
  ['mars', '2k_mars.jpg'], ['jupiter', '2k_jupiter.jpg'],
  ['saturn', '2k_saturn.jpg'], ['uranus', '2k_uranus.jpg'], ['neptune', '2k_neptune.jpg'],
  ['earth-clouds', '2k_earth_clouds.jpg'],
].map(([id, key]) => ({ id, key, file: `previews/${id}.webp` }));
export const firstScreenIds = new Set(firstScreenTextures.slice(0, 9).map(item => item.id));

// Leave family maps (80) in the ordinary queue. The selected world's own
// maps can claim a slot even if both background downloads are stalled.
const foregroundPriority = 85;

// Reset the idle watchdog on incoming bytes. The queue still owns the hard
// deadline and can preempt this stream when a different world takes focus.
export async function downloadDetail(url, signal, priority, idleMs = 20000) {
  const idle = new AbortController();
  const attempt = AbortSignal.any([signal, idle.signal]);
  let timer;
  function progress() {
    clearTimeout(timer);
    timer = setTimeout(() => idle.abort(new Error('Texture transfer stalled')), idleMs);
  }
  progress();
  try {
    const response = await fetch(url, { signal: attempt, priority });
    if (!response.ok || !response.body) throw new Error(`Resource HTTP ${response.status}`);
    const stream = response.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        if (chunk.byteLength) progress();
        controller.enqueue(chunk);
      },
    }), { signal: attempt });
    return await new Response(stream, { headers: { 'Content-Type': response.headers.get('Content-Type') || '' } }).blob();
  } finally {
    clearTimeout(timer);
  }
}

export function createTextureResources(configure) {
  const queue = new ResourceQueue(4, { foregroundPriority });
  const thumbQueue = new ResourceQueue(4);
  const textures = new Set();
  const textureKeys = new WeakMap();
  const urls = new Set();
  let disposed = false;
  async function blob(url, signal, priority = 'auto') {
    const response = await fetch(url, { signal, priority });
    if (!response.ok) throw new Error(`Resource HTTP ${response.status}`);
    return response.blob();
  }
  function texture(url, { priority = 0, timeout = 15000, longitude = true, color = true, preempt = false, detail = false, fallbacks = [] } = {}) {
    async function decode(source, signal, priority) {
      const download = detail ? downloadDetail : blob;
      const imageUrl = URL.createObjectURL(await download(source, signal, priority));
      const image = new Image();
      const abort = () => { image.src = ''; };
      signal.addEventListener('abort', abort, { once: true });
      try {
        signal.throwIfAborted();
        image.src = imageUrl;
        await image.decode();
        signal.throwIfAborted();
        if (disposed) throw new Error('Textures disposed');
        const value = configure(new THREE.Texture(image), color, longitude);
        textures.add(value);
        textureKeys.set(value, url);
        value.userData.assetUrl = source;
        return value;
      } finally {
        signal.removeEventListener('abort', abort);
        URL.revokeObjectURL(imageUrl);
      }
    }
    return queue.run(url, async (signal, admittedPriority) => {
      // Jobs are often queued on startup, well before the user picks a body.
      const fetchPriority = admittedPriority >= foregroundPriority ? 'high' : admittedPriority <= 0 ? 'low' : 'auto';
      let failure;
      for (const source of [url, ...fallbacks]) {
        const attempt = !detail && fallbacks.length
          ? AbortSignal.any([signal, AbortSignal.timeout(Math.floor(timeout / (fallbacks.length + 1)))])
          : signal;
        try { return await decode(source, attempt, fetchPriority); }
        catch (error) { signal.throwIfAborted(); failure = error; }
      }
      throw failure;
    }, { priority, timeout, preempt });
  }
  return {
    queue, thumbQueue, texture,
    // Small 1–5 KB dock/atlas thumbnails use their own lightweight queue so they
    // never stall behind 2K–8K planet maps or live cloud requests.
    thumbnail(id) {
      const url = `${textureRoot}thumbnails/${id}.webp`;
      return thumbQueue.run(url, async signal => {
        const value = await blob(url, signal);
        signal.throwIfAborted();
        const imageUrl = URL.createObjectURL(value);
        urls.add(imageUrl);
        return imageUrl;
      }, { priority: 10, timeout: 12000 });
    },
    release(value) {
      if (!textures.delete(value)) return;
      queue.forget(textureKeys.get(value));
      value.dispose();
    },
    dispose() {
      disposed = true; queue.dispose(); thumbQueue.dispose();
      for (const value of textures) value.dispose();
      for (const url of urls) URL.revokeObjectURL(url);
      textures.clear(); urls.clear();
    },
  };
}
