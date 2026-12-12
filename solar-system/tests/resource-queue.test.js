import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ResourceQueue, FrameWorkQueue } from '../src/resource-queue.js';
import { optimizedBaseTextures } from '../src/texture-variants.js';

const turn = () => new Promise(resolve => setImmediate(resolve));

test('resource queue limits concurrency, shares requests, and prioritizes a newly selected system', async () => {
  const queue = new ResourceQueue(4), starts = [], releases = new Map();
  const request = key => queue.run(key, () => new Promise(resolve => {
    starts.push(key); releases.set(key, resolve);
  }));
  const tasks = Array.from({ length: 8 }, (_, i) => request(String(i)));
  await turn();
  assert.deepEqual(starts, ['0', '1', '2', '3']);
  assert.equal(request('6'), tasks[6], 'duplicate body request must share its original promise');
  queue.setConcurrency(2);
  queue.reprioritize('6', 90);
  queue.reprioritize('7', 60);
  releases.get('0')(); releases.get('1')(); releases.get('2')();
  await turn();
  assert.deepEqual(starts, ['0', '1', '2', '3', '6']);
  releases.get('6')(); await turn();
  assert.equal(starts.at(-1), '7');
  for (const key of ['3', '7', '4', '5']) { releases.get(key)(); await turn(); }
  await Promise.all(tasks);
  assert.equal(queue.snapshot().peak, 4);
  assert.equal(queue.snapshot().active, 0);
  assert.equal(queue.snapshot().complete, 8);
  queue.dispose();
});

test('the latest focus takes one busy slot, then yielded jobs resume with their original subscribers', async () => {
  const queue = new ResourceQueue(2, { foregroundPriority: 85 });
  const starts = [], aborted = [], releases = new Map();
  const request = (key, priority) => queue.run(key, (signal, admittedPriority) => new Promise((resolve, reject) => {
    starts.push([key, admittedPriority]);
    releases.set(key, () => resolve(key));
    signal.addEventListener('abort', () => { aborted.push(key); reject(signal.reason); });
  }), { priority });
  const tasks = [request('sky', 20), request('background', 0), request('a', 0), request('b', 0)];
  await turn();
  queue.setPaused(true);
  queue.reprioritize('a', 95);
  tasks.push(request('family', 80));
  await turn();
  assert.deepEqual(aborted, []);
  queue.setPaused(false);
  await turn();
  assert.deepEqual(aborted, ['background']);
  assert.deepEqual(starts.at(-1), ['a', 95]);
  queue.setPaused(true);
  queue.reprioritize('a', 0);
  queue.reprioritize('b', 95);
  tasks.push(request('detail', 85));
  queue.setPaused(false);
  await turn();
  assert.deepEqual(aborted, ['background', 'a']);
  assert.deepEqual(starts.at(-1), ['b', 95]);
  assert.equal(request('b', 0), tasks[3]);
  for (const key of ['b', 'detail', 'family', 'background', 'a', 'sky']) {
    releases.get(key)();
    await turn();
  }
  assert.deepEqual(await Promise.all(tasks), ['sky', 'background', 'a', 'b', 'family', 'detail']);
  assert.deepEqual(starts.slice(4), [['detail', 85], ['family', 80], ['background', 0], ['a', 0]]);
  assert.equal(queue.snapshot().peak, 2);
  queue.dispose();
});

test('a focus window admits promoted work without starting more background transfers', async () => {
  const queue = new ResourceQueue(2, { foregroundPriority: 85 });
  const starts = [];
  queue.setMinimumPriority(95);
  const background = queue.run('background', () => starts.push('background'));
  const selected = queue.run('selected', () => starts.push('selected'));
  const high = queue.run('high', () => starts.push('high'), { priority: 85 });
  queue.reprioritize('selected', 95);
  await selected;
  await turn();
  assert.deepEqual(starts, ['selected']);
  queue.setPaused(true);
  queue.setMinimumPriority(-Infinity);
  await turn();
  assert.deepEqual(starts, ['selected']);
  queue.setPaused(false);
  await Promise.all([high, background]);
  assert.deepEqual(starts, ['selected', 'high', 'background']);
  queue.dispose();
});

test('timeout aborts a hanging fetch, frees a slot, and allows an explicit retry', async () => {
  const queue = new ResourceQueue(1);
  let aborted = false;
  const hung = queue.run('preview', signal => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => { aborted = true; reject(signal.reason); });
  }), { timeout: 20 });
  const other = queue.run('other', () => 42);
  await assert.rejects(hung, /timed out/);
  assert.equal(aborted, true);
  assert.equal(await other, 42);
  assert.equal(await queue.run('preview', () => 'recovered'), 'recovered');
  queue.dispose();
});

test('background admission pauses and disposal cancels queued and active work', async () => {
  const queue = new ResourceQueue(1);
  queue.setPaused(true);
  let started = false;
  const result = queue.run('waiting', signal => new Promise((resolve, reject) => {
    started = true;
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  await turn(); assert.equal(started, false);
  queue.setPaused(false); await turn(); assert.equal(started, true);
  const next = queue.run('next', () => { throw new Error('must never start'); });
  queue.dispose();
  await assert.rejects(result, /disposed/);
  await assert.rejects(next, /disposed/);
});

test('an explicit retry can yield a stuck background request without losing its subscribers', async () => {
  const queue = new ResourceQueue(1), attempts = [];
  let finish;
  const background = queue.run('background', signal => new Promise((resolve, reject) => {
    attempts.push('background'); finish = resolve;
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  await turn();
  const retry = queue.run('preview', () => { attempts.push('preview'); return 'visible'; }, { priority: 100, preempt: true });
  assert.equal(await retry, 'visible');
  await turn();
  assert.deepEqual(attempts, ['background', 'preview', 'background']);
  assert.equal(queue.run('background', () => 'must share'), background);
  finish('complete');
  assert.equal(await background, 'complete');
  assert.equal(queue.snapshot().peak, 1);
  queue.dispose();
});

test('uploads wait for visibility while allowing another body to prepare in the same frame', async () => {
  const queue = new FrameWorkQueue(), work = [];
  let visible = false;
  const hidden = queue.run('hidden', () => work.push('hidden'), { priority: 90, visible: () => visible });
  const normal = queue.run('mesh', () => work.push('mesh'));
  assert.equal(queue.drainOne(), true);
  assert.deepEqual(work, ['mesh']);
  assert.equal(queue.drainOne(), false);
  visible = true;
  assert.equal(queue.drainOne(), true);
  assert.deepEqual(work, ['mesh', 'hidden']);
  await Promise.all([hidden, normal]);
  queue.dispose();
});

test('thumbnail queue stays independent from a saturated heavy-texture queue and retries cleanly after failure', async () => {
  const heavy = new ResourceQueue(2);
  const thumbs = new ResourceQueue(4);
  const releaseHeavy = [];
  const h1 = heavy.run('8k_mars.jpg', () => new Promise(r => releaseHeavy.push(r)), { priority: 65 });
  const h2 = heavy.run('2k_mars.jpg', () => new Promise(r => releaseHeavy.push(r)), { priority: 90 });
  await turn();
  assert.equal(heavy.snapshot().active, 2);

  let thumbAttempts = 0;
  await assert.rejects(
    thumbs.run('phobos.webp', () => { thumbAttempts++; return Promise.reject(new Error('transient')); }),
    /transient/,
  );
  const recovered = await thumbs.run('phobos.webp', () => { thumbAttempts++; return 'blob:phobos'; });
  assert.equal(recovered, 'blob:phobos');
  assert.equal(thumbAttempts, 2);
  assert.equal(heavy.snapshot().active, 2, 'heavy queue remained busy while thumbnail loaded independently');

  for (const r of releaseHeavy) r('done');
  await Promise.all([h1, h2]);
  heavy.dispose();
  thumbs.dispose();
});

test('FrameWorkQueue.run never downgrades an already-promoted upload while reprioritize can explicitly lower it', async () => {
  const queue = new FrameWorkQueue(), order = [];
  const p1 = queue.run('upload:jupiter', () => order.push('jupiter'), { priority: 90 });
  const p2 = queue.run('upload:jupiter', () => order.push('duplicate'), { priority: -5 });
  assert.equal(p2, p1);
  const p3 = queue.run('upload:mars', () => order.push('mars'), { priority: 40 });
  assert.equal(queue.drainOne(), true);
  assert.deepEqual(order, ['jupiter'], 'duplicate low-priority run must not downgrade priority below mars');
  assert.equal(queue.drainOne(), true);
  assert.deepEqual(order, ['jupiter', 'mars']);
  await Promise.all([p1, p3]);

  const a = queue.run('upload:earth-clouds', () => order.push('earth-clouds'), { priority: 75 });
  const b = queue.run('upload:saturn', () => order.push('saturn'), { priority: 50 });
  queue.reprioritize('upload:earth-clouds', -5);
  assert.equal(queue.drainOne(), true);
  assert.equal(order.at(-1), 'saturn', 'explicit reprioritize must be able to demote unselected auxiliary work');
  assert.equal(queue.drainOne(), true);
  await Promise.all([a, b]);
  queue.dispose();
});

test('low-priority auxiliary and polar maps promote ahead of queued body textures, resolve independently, and retry cleanly', async () => {
  const queue = new ResourceQueue(2);
  const starts = [], releases = new Map();
  const enqueue = (key, priority) => queue.run(key, signal => new Promise((resolve, reject) => {
    starts.push(key);
    releases.set(key, { resolve, reject });
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }), { priority });

  queue.setPaused(true);
  const bodyA = enqueue('/solar-system/textures/2k_sun.jpg', 0);
  const bodyB = enqueue('/solar-system/textures/2k_mercury.jpg', 0);
  const bodyC = enqueue('/solar-system/textures/2k_mars.jpg', 0);
  const north = enqueue('/solar-system/textures/polar/jupiter-north-pole.webp', -5);
  const south = enqueue('/solar-system/textures/polar/jupiter-south-pole.webp', -5);
  const titanHazeUrl = '/solar-system/textures/' + optimizedBaseTextures['2k_titan-haze.png'];
  const titanHaze = enqueue(titanHazeUrl, -5);
  queue.setPaused(false);
  await turn();
  assert.deepEqual(starts, ['/solar-system/textures/2k_sun.jpg', '/solar-system/textures/2k_mercury.jpg'],
    'paused batch enqueue must admit priority-0 bodies ahead of -5 auxiliary maps');

  // Selecting Jupiter promotes both polar maps above queued priority-0 bodies.
  queue.reprioritize('/solar-system/textures/polar/jupiter-north-pole.webp', 92);
  queue.reprioritize('/solar-system/textures/polar/jupiter-south-pole.webp', 92);
  releases.get('/solar-system/textures/2k_sun.jpg').resolve('sun');
  releases.get('/solar-system/textures/2k_mercury.jpg').resolve('mercury');
  await turn();
  assert.deepEqual(starts.slice(2, 4), [
    '/solar-system/textures/polar/jupiter-north-pole.webp',
    '/solar-system/textures/polar/jupiter-south-pole.webp',
  ]);

  // Reprioritize the optimized auxiliary URL before releasing polar slots so it wins ahead of bodyC.
  queue.reprioritize(titanHazeUrl, 75);
  releases.get('/solar-system/textures/polar/jupiter-north-pole.webp').resolve('north-map');
  releases.get('/solar-system/textures/polar/jupiter-south-pole.webp').reject(new Error('timeout'));
  assert.equal(await north, 'north-map');
  await assert.rejects(south, /timeout/);
  await turn();
  assert.equal(starts[4], titanHazeUrl, 'reprioritizing the optimized base URL must beat remaining priority-0 body maps');

  // Explicit retry of the failed south pole can preempt the remaining lower-priority bodyC without losing subscribers.
  const southRetry = queue.run('/solar-system/textures/polar/jupiter-south-pole.webp', () => 'south-map-recovered', { priority: 100, preempt: true });
  assert.equal(await southRetry, 'south-map-recovered');
  await turn();
  releases.get(titanHazeUrl).resolve('haze');
  await turn();
  releases.get('/solar-system/textures/2k_mars.jpg').resolve('mars');
  await Promise.all([bodyA, bodyB, bodyC, titanHaze]);
  queue.dispose();
});
