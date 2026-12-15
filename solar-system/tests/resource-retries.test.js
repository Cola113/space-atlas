import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceRetries } from '../src/resource-retries.js';
import { downloadDetail } from '../src/texture-resources.js';

test('only visible failures retry, back off indefinitely, and stop after success', async () => {
  let now = 0, visible = false, calls = 0;
  const retries = new ResourceRetries(() => now);
  const load = () => {
    calls++;
    retries.record('map', load, () => visible);
    throw new Error('offline');
  };
  retries.record('map', load, () => visible);
  now = 5000;
  await retries.run(true);
  assert.equal(calls, 0);
  visible = true;
  await retries.run();
  for (const delay of [4000, 8000, 16000, 32000, 60000, 60000]) {
    const before = calls;
    now += delay - 1;
    await retries.run();
    assert.equal(calls, before);
    now++;
    await retries.run();
    assert.equal(calls, before + 1);
  }
  retries.clear('map');
  now += 100000;
  await retries.run();
  assert.equal(calls, 7);
});

test('manual and automatic retries share in-flight work and leave other resources eligible', async () => {
  let now = 0, calls = 0, finish;
  const retries = new ResourceRetries(() => now);
  retries.record('a', () => new Promise(resolve => { calls++; finish = resolve; }), () => true);
  retries.record('b', () => { calls++; retries.clear('b'); }, () => true);
  now += 3000;
  const first = retries.run();
  await retries.run();
  const manual = retries.run(true);
  await Promise.resolve();
  assert.equal(calls, 2);
  finish();
  await Promise.all([first, manual]);
  assert.equal(retries.current().length, 1);
});

test('detail transfers keep making progress past the idle interval, and abort when stalled', async t => {
  let stream;
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) { stream = controller; },
  }), { headers: { 'Content-Type': 'image/webp' } }));
  const parent = new AbortController();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const result = downloadDetail('map', parent.signal, 'high', 1000);
  const turn = () => new Promise(resolve => setImmediate(resolve));
  for (let i = 0; i < 5; i++) {
    stream.enqueue(new Uint8Array([i]));
    await turn();
    t.mock.timers.tick(600);
  }
  stream.close();
  const blob = await result;
  assert.equal(blob.size, 5);
  assert.equal(blob.type, 'image/webp');
  const stalled = downloadDetail('stalled', parent.signal, 'high', 1000);
  await turn();
  t.mock.timers.tick(1000);
  await assert.rejects(stalled, /stalled/);
  assert.equal(parent.signal.aborted, false);
  const preempted = downloadDetail('old', parent.signal, 'low');
  await turn();
  parent.abort(new Error('yielded'));
  await assert.rejects(preempted, /yielded/);
});
