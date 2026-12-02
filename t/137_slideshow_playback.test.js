import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadSlideshowImage, SlideshowPlayback } from '../www/fhem-cms/js/slideshow-playback.js';

const image = index => `media/${index.toString(16).padStart(32, '0')}.png`;

test('default playback timers preserve the browser global receiver on autoplay and disposal', async () => {
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const timers = new Map();
  let nextTimer = 0;
  let player;
  globalThis.setTimeout = function (callback, delay) {
    assert.equal(this, globalThis, 'setTimeout requires the Window receiver');
    const id = ++nextTimer;
    timers.set(id, { callback, delay });
    return id;
  };
  globalThis.clearTimeout = function (id) {
    assert.equal(this, globalThis, 'clearTimeout requires the Window receiver');
    timers.delete(id);
  };
  try {
    player = new SlideshowPlayback({ load: async () => {}, onChange: () => {} });
    await player.configure({ sources: [image(1), image(2)], autoplay: true, interval: 1 });
    const [id, timer] = [...timers][0];
    assert.equal(timer.delay, 1000);
    timers.delete(id);
    timer.callback();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(player.index, 1, 'autoplay advances to the next image');
    assert.equal(timers.size, 1);
    player.dispose();
    assert.equal(timers.size, 0, 'disposal cancels the next timer');
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
});

test('image loader permits only local image paths and releases handlers on load, failure and abort', async () => {
  const previous = globalThis.Image;
  const instances = [];
  globalThis.Image = class {
    constructor() { instances.push(this); }
    removeAttribute(name) { assert.equal(name, 'src'); this.src = ''; }
  };
  try {
    const controller = new AbortController();
    assert.throws(() => loadSlideshowImage('https://example.invalid/x.png', controller.signal), /Bildladeauftrag/);
    const success = loadSlideshowImage(image(1), controller.signal);
    assert.equal(instances[0].src, image(1));
    instances[0].onload();
    await success;
    assert.equal(instances[0].onerror, null);
    const failure = loadSlideshowImage(image(2), controller.signal);
    instances[1].onerror();
    await assert.rejects(failure, /nicht geladen/);
    const aborted = loadSlideshowImage(image(3), controller.signal);
    controller.abort();
    await assert.rejects(aborted, { name: 'AbortError' });
    assert.equal(instances[2].src, '');
    assert.equal(instances[2].onload, null);
    await assert.rejects(loadSlideshowImage(image(4), controller.signal), { name: 'AbortError' });
    assert.equal(instances.length, 3);
  } finally {
    if (previous === undefined) delete globalThis.Image;
    else globalThis.Image = previous;
  }
});

test('image loader releases resources if URL resolution or assigning src fails', async () => {
  const previousImage = globalThis.Image;
  const previousDocument = globalThis.document;
  const images = [];
  let added = 0, removed = 0;
  const controller = new AbortController();
  const signal = {
    get aborted() { return controller.signal.aborted; },
    addEventListener(...args) { added++; controller.signal.addEventListener(...args); },
    removeEventListener(...args) { removed++; controller.signal.removeEventListener(...args); },
  };
  globalThis.document = {baseURI:'https://example.test/not-a-cms-page'};
  globalThis.Image = class {
    constructor() { images.push(this); }
    set src(value) { throw new Error(`Bildquelle konnte nicht gesetzt werden: ${value}`); }
    removeAttribute() {}
  };
  try {
    await assert.rejects(loadSlideshowImage(`media/${'a'.repeat(32)}.webp`, signal),
      /CMS-Bildadresse nicht verfügbar/);
    assert.equal(added, removed, 'invalid WebP URL leaves no abort listener');
    await assert.rejects(loadSlideshowImage(image(1), signal), /Bildquelle konnte nicht gesetzt werden/);
    assert.equal(added, removed, 'a failing src setter leaves no abort listener');
    assert.equal(images.at(-1).onload, null);
    assert.equal(images.at(-1).onerror, null);
  } finally {
    if (previousImage === undefined) delete globalThis.Image;
    else globalThis.Image = previousImage;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

function harness(failures = new Set()) {
  const calls = [];
  const changes = [];
  const timers = new Map();
  let nextTimer = 0;
  const player = new SlideshowPlayback({
    load: async (source, signal) => {
      calls.push(source);
      if (signal.aborted || failures.has(source)) throw new Error('Bild nicht verfügbar');
    },
    onChange: change => changes.push(change),
    setTimer: (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
    clearTimer: id => timers.delete(id),
  });
  return { player, calls, changes, timers };
}

test('slideshow loads only current and next, loops and resets its timer on navigation', async () => {
  const { player, calls, changes, timers } = harness();
  const sources = Array.from({ length: 100 }, (_, index) => image(index));
  await player.configure({ sources, autoplay: true, interval: 10 });
  assert.deepEqual(calls, sources.slice(0, 2));
  assert.equal(timers.size, 1);
  assert.equal([...timers.values()][0].delay, 10000);
  const firstTimer = [...timers.keys()][0];
  await player.move(-1);
  assert.equal(changes.at(-1).source, sources.at(-1));
  assert.equal(timers.has(firstTimer), false);
  assert.equal(timers.size, 1);
  await player.move(1);
  assert.equal(changes.at(-1).source, sources[0]);
  player.dispose();
  assert.equal(timers.size, 0);
});

test('empty, single and paused sources do not schedule autoplay', async () => {
  const { player, changes, calls, timers } = harness();
  await player.configure({ sources: [], autoplay: true, interval: 10 });
  assert.equal(changes.at(-1).status, 'empty');
  await player.configure({ sources: [image(1)], autoplay: true, interval: 10 });
  assert.equal(changes.at(-1).status, 'ready');
  assert.deepEqual(calls, [image(1)]);
  assert.equal(timers.size, 0);
  await player.configure({ sources: [image(1), image(2)], autoplay: false, interval: 10 });
  assert.equal(timers.size, 0);
  player.dispose();
});

test('a folder refresh retains the current image if it is still present', async () => {
  const { player, changes, timers } = harness();
  await player.configure({ sources: [image(1), image(2)], autoplay: true, interval: 10 });
  await player.select(1);
  const oldTimer = [...timers.keys()][0];
  await player.configure({ sources: [image(3), image(1), image(2)], autoplay: true, interval: 10,
    preserveCurrent: true });
  assert.equal(changes.at(-1).source, image(2));
  assert.equal(changes.at(-1).index, 2);
  assert.equal(changes.at(-1).total, 3);
  assert.equal(timers.has(oldTimer), false);
  assert.equal(timers.size, 1);
  await player.configure({ sources: [image(3), image(1)], autoplay: false, interval: 10,
    preserveCurrent: true });
  assert.equal(changes.at(-1).source, image(3), 'removed current image falls back to the first image');
  await player.configure({ sources: [image(1), image(3)], autoplay: false, interval: 10 });
  assert.equal(changes.at(-1).source, image(1), 'a new selection starts at the beginning');
  player.dispose();
});

test('folder refresh happens at loop boundaries and an updated source cancels obsolete navigation', async () => {
  const changes = [];
  let loops = 0;
  let player;
  player = new SlideshowPlayback({
    load: async () => {},
    onChange: change => changes.push(change),
    onLoop: async () => {
      loops++;
      await player.configure({sources: [image(3)], autoplay: false, interval: 10});
    },
  });
  await player.configure({sources: [image(1), image(2)], autoplay: false, interval: 10});
  await player.move(1);
  assert.equal(loops, 0);
  await player.move(1);
  assert.equal(loops, 1);
  assert.equal(changes.at(-1).source, image(3));
  assert.equal(player.index, 0);
  player.dispose();
});

test('manual navigation cancels a pending loop refresh and resets autoplay immediately', async () => {
  const pending = [];
  const timers = new Map();
  const changes = [];
  let nextTimer = 0;
  const player = new SlideshowPlayback({
    load: async () => {},
    onChange: change => changes.push(change),
    onLoop: () => new Promise(resolve => pending.push(resolve)),
    setTimer: (fn, delay) => { const id = ++nextTimer; timers.set(id, {fn, delay}); return id; },
    clearTimer: id => timers.delete(id),
  });
  await player.configure({sources:[image(1), image(2)], autoplay:true, interval:10});
  await player.select(1);
  const firstTimer = [...timers.keys()][0];
  const waiting = player.move(1);
  assert.equal(timers.has(firstTimer), false, 'manual navigation cancels the existing timer immediately');
  await player.move(-1);
  assert.equal(changes.at(-1).source, image(1));
  assert.equal(timers.size, 1);
  pending[0]();
  await waiting;
  assert.equal(changes.at(-1).source, image(1), 'obsolete refresh must not override later navigation');
  assert.equal(timers.size, 1);
  player.dispose();
});

test('autoplay runs even if preloading stalls and aborts the obsolete preload', async () => {
  const pending = [];
  const changes = [];
  const timers = new Map();
  let nextTimer = 0;
  const player = new SlideshowPlayback({
    load: (source, signal) => source === image(1) ? Promise.resolve()
      : new Promise(resolve => pending.push({ source, signal, resolve })),
    onChange: change => changes.push(change),
    setTimer: (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
    clearTimer: id => timers.delete(id),
  });
  await player.configure({ sources: [image(1), image(2)], autoplay: true, interval: 3 });
  assert.equal(pending.length, 1);
  assert.equal(timers.size, 1);
  const timer = [...timers.values()][0];
  timers.clear();
  timer.fn();
  assert.equal(pending[0].signal.aborted, true);
  assert.equal(pending.length, 2);
  pending[1].resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(changes.at(-1).source, image(2));
  assert.equal(timers.size, 1);
  player.dispose();
});

test('broken images are skipped and an all-broken source terminates with an explicit error', async () => {
  const sources = [image(1), image(2), image(3)];
  const { player, calls, changes, timers } = harness(new Set([sources[0], sources[2]]));
  await player.configure({ sources, autoplay: true, interval: 1 });
  assert.deepEqual(calls, sources);
  assert.equal(changes.at(-1).source, sources[1]);
  assert.deepEqual(changes.at(-1).failed, [sources[0], sources[2]],
    'skipped images are observable even when playback can continue');
  assert.equal(timers.size, 0);
  await player.configure({ sources: [sources[0], sources[2]], autoplay: true, interval: 1 });
  assert.equal(changes.at(-1).status, 'error');
  assert.match(changes.at(-1).message, /Keines/);
  assert.equal(timers.size, 0);
  player.dispose();
});

test('a large source preloads sequentially, skips failures once and stops retrying after disposal', async () => {
  const sources = Array.from({length: 2000}, (_, index) => image(index));
  const calls = [];
  let active = 0;
  let maxActive = 0;
  const player = new SlideshowPlayback({
    load: async source => {
      calls.push(source);
      active++;
      maxActive = Math.max(maxActive, active);
      await Promise.resolve();
      active--;
      if (source !== sources[0] && source !== sources.at(-1)) throw new Error('broken');
    },
    onChange: () => {},
  });
  await player.configure({sources, autoplay:false, interval:10});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 2000);
  assert.equal(maxActive, 1);
  assert.equal(player.failed.size, 1998);
  await player.move(1);
  assert.equal(player.index, 1999);
  assert.equal(calls.length, 2002);
  player.dispose();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 2002);
});

test('reconfiguration and disposal prevent stale loads from updating the view', async () => {
  const pending = [];
  const changes = [];
  const player = new SlideshowPlayback({
    load: (source, signal) => new Promise(resolve => pending.push({ source, signal, resolve })),
    onChange: change => changes.push(change),
  });
  const old = player.configure({ sources: [image(1)], autoplay: false, interval: 10 });
  const current = player.configure({ sources: [image(2)], autoplay: false, interval: 10 });
  assert.equal(pending[0].signal.aborted, true);
  pending[0].resolve();
  pending[1].resolve();
  await Promise.all([old, current]);
  assert.deepEqual(changes.map(change => change.source), [image(2)]);
  const last = player.configure({ sources: [image(3)], autoplay: false, interval: 10 });
  player.dispose();
  assert.equal(pending[2].signal.aborted, true);
  pending[2].resolve();
  await last;
  assert.equal(changes.length, 1);
});

test('invalid input is rejected without disturbing the current playback', async () => {
  const { player, changes, timers } = harness();
  await player.configure({ sources: [image(1), image(2)], autoplay: true, interval: 10 });
  await assert.rejects(player.configure({ sources: ['https://example.invalid/x.png'], autoplay: true, interval: 10 }), /Konfiguration/);
  await assert.rejects(player.configure({ sources: [image(1), image(1)], autoplay: true, interval: 10 }), /Konfiguration/);
  await assert.rejects(player.configure({ sources: [image(1)], autoplay: true, interval: 0 }), /Konfiguration/);
  await assert.rejects(player.configure({ sources: [image(1)], autoplay: true, interval: 10,
    preserveCurrent: 'true' }), /Konfiguration/);
  await assert.rejects(player.select(3), /Bildindex/);
  assert.equal(changes.at(-1).source, image(1));
  assert.equal(timers.size, 1);
  player.dispose();
  await assert.rejects(player.move(1), /beendet/);
});
