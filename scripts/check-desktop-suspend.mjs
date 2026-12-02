import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEpochRequest, subscribeSystemSuspend} from '../dist/desktop-suspend.js';

test('an event observed while fetching the snapshot supersedes the older snapshot', async () => {
  let listener;
  const observed = [];
  const unlisten = () => {};
  const tauri = {
    event: {
      async listen(name, handler) {
        assert.equal(name, 'system-suspend');
        listener = handler;
        return unlisten;
      },
    },
    core: {
      async invoke() {
        listener({payload: {suspended: true, epoch: 1}});
        return {suspended: false, epoch: 0};
      },
    },
  };
  await subscribeSystemSuspend(tauri, value => observed.push(value), cleanup => assert.equal(cleanup, unlisten));
  listener({payload: {suspended: true, epoch: 1}});
  listener({payload: {suspended: false, epoch: 2}});
  assert.deepEqual(observed, [{suspended: true, epoch: 1}, {suspended: false, epoch: 2}]);
});

test('a late old layout invocation cannot block or replace the resume refresh', () => {
  const requests = createEpochRequest();
  const old = requests.begin(0);
  assert.equal(requests.begin(0), null);
  const resumed = requests.begin(2);
  assert.ok(resumed);
  assert.equal(requests.isCurrent(old), false);
  requests.finish(old);
  assert.equal(requests.isCurrent(resumed), true);
  assert.equal(requests.begin(2), null);
  requests.finish(resumed);
  assert.ok(requests.begin(2));
});

test('the Tauri original waits for the snapshot, suspends its rAF, and keeps manual pause', async t => {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {style: {}, events: new Map(), classList: {toggle() {}},
        addEventListener(type, handler) { this.events.set(type, handler); },
        setAttribute() {}, append() {}});
    }
    return elements.get(id);
  }

  let deliver, resolveSnapshot, pagehide, disposed = false, serial = 0;
  const frames = new Map(), windowEvents = new Map(), documentEvents = new Map();
  const modes = ['roam', 'follow', 'observe'].map(mode => Object.assign(element('mode-' + mode), {dataset: {mode}}));
  Object.assign(globalThis, {
    window: globalThis, self: globalThis, top: globalThis,
    innerWidth: 1363, innerHeight: 936, devicePixelRatio: 1,
    document: {
      getElementById: element, querySelectorAll: selector => selector === '[data-mode]' ? modes : [],
      createElement: () => ({style: {}, addEventListener() {}, setAttribute() {}, getContext() { return null; }}),
      addEventListener(type, handler) { documentEvents.set(type, handler); }, body: element('body'), hidden: false,
    },
    addEventListener(type, handler) { windowEvents.set(type, handler); if (type === 'pagehide') pagehide = handler; },
    requestAnimationFrame(callback) { frames.set(++serial, callback); return serial; },
    cancelAnimationFrame(id) { frames.delete(id); },
    __TAURI__: {
      event: {
        async listen(_, handler) {
          deliver = snapshot => handler({payload: snapshot});
          return () => { disposed = true; };
        },
      },
      core: {
        invoke() { return new Promise(resolve => { resolveSnapshot = resolve; }); },
      },
    },
  });

  const previousConsoleError = console.error;
  console.error = () => {};
  try { await import('../dist/app.js'); }
  finally { console.error = previousConsoleError; }

  assert.equal(frames.size, 0);
  resolveSnapshot({suspended: true, epoch: 1});
  await Promise.resolve();
  assert.equal(frames.size, 0);
  window.__spider.state.paused = true;
  deliver({suspended: false, epoch: 2});
  assert.equal(frames.size, 1);
  assert.equal(window.__spider.state.paused, true);
  deliver({suspended: true, epoch: 3});
  assert.equal(frames.size, 0);
  deliver({suspended: false, epoch: 4});
  assert.equal(frames.size, 1);

  await t.test('cat frames skip hidden leg meshes and switching a paused cat to spider refreshes them', () => {
    const app = window.__spider;
    const hip = app.legs[0].pose.hip;
    const copy = hip.copy;
    let solutions = 0;
    hip.copy = function(source) {
      solutions++;
      return copy.call(this, source);
    };
    app.renderer.render = () => {};
    let now = performance.now();
    for (const pet of ['cat-realistic', 'cat-cute']) {
      app.setPet(pet);
      app.state.paused = false;
      const [id, animate] = frames.entries().next().value;
      frames.delete(id);
      const previousFrame = app.diagnostics.frameCount;
      now += 100;
      animate(now);
      assert.ok(app.diagnostics.frameCount > previousFrame);
      assert.equal(solutions, 0, `${pet} solved an invisible spider leg`);
    }
    app.state.paused = true;
    app.setPet('spider');
    assert.equal(solutions, 1);
    assert.equal(app.state.paused, true);
  });

  await t.test('paused redraws interpolate only the currently visible companion', t => {
    const app = window.__spider;
    const spider = t.mock.method(app.legs[0].marker.position, 'lerpVectors');
    const spiderFoot = t.mock.method(app.legs[0].foot, 'lerpVectors');
    const redraw = () => {
      assert.equal(app.state.paused, true);
      const [id, animate] = frames.entries().next().value;
      frames.delete(id);
      animate(performance.now());
    };

    app.setPet('cat-cute');
    const cat = t.mock.method(app.catAppearance.root.position, 'lerpVectors');
    redraw();
    assert.equal(spider.mock.callCount(), 0);
    assert.equal(spiderFoot.mock.callCount(), 0);
    assert.equal(cat.mock.callCount(), 1);

    app.setPet('spider');
    redraw();
    assert.equal(spider.mock.callCount(), 1);
    assert.equal(spiderFoot.mock.callCount(), 1);
    assert.equal(cat.mock.callCount(), 1);
  });

  await t.test('a cat catch-up frame refreshes world matrices only around rendering', t => {
    const app = window.__spider;
    app.setPet('cat-realistic');
    app.state.paused = false;
    const matrices = t.mock.method(app.catAppearance.root, 'updateMatrixWorld');
    const before = app.diagnostics.frameCount;
    const [id, animate] = frames.entries().next().value;
    frames.delete(id);
    animate(performance.now() + 100);
    assert.ok(app.diagnostics.frameCount - before >= 3);
    assert.equal(matrices.mock.callCount(), 2);
  });

  await t.test('both cat styles freeze every action on pause and clear it on lifecycle boundaries', t => {
    const app = window.__spider;
    let now = performance.now(), epoch = 4;
    t.mock.method(performance, 'now', () => now);
    const tick = (seconds = 0.05) => {
      const [id, callback] = frames.entries().next().value;
      frames.delete(id);
      now += seconds * 1000;
      callback(now);
    };
    const mode = value => element('mode-' + value).events.get('click')();
    const pause = () => element('pause').events.get('click')();
    const show = visible => {
      document.hidden = !visible;
      documentEvents.get('visibilitychange')();
    };
    const start = (pet, action) => {
      app.setPet(pet);
      mode('observe');
      app.cancelManual();
      app.position.set(0, 0, 0);
      app.goal.copy(app.position);
      app.velocity.set(0, 0, 0);
      assert.equal(app.state.paused, false);
      if (action === 'laser-chase') assert(app.startLaserChase());
      else assert(app.catAppearance.startAction(action));
      tick();
      assert.ok(app.laserChase || app.catAppearance.action);
    };
    const progress = () => app.laserChase?.elapsed ?? app.catAppearance.action?.elapsed;
    const assertCleared = rig => {
      assert.equal(app.laserChase, null);
      assert.ok(!app.scene.getObjectByName('cat-laser-dot')?.visible);
      assert.equal(app.catAppearance.action, null);
      assert.equal(app.catAppearance.idleActionSeconds, 0);
      assert.deepEqual(rig.torsoMesh.morphTargetInfluences, [0, 0]);
      assert.equal(rig.pelvisPivot.rotation.y, 0);
      assert.equal(rig.tongue.visible, false);
    };
    show(true);
    for (const pet of ['cat-realistic', 'cat-cute']) for (const action of ['stretch', 'loaf', 'lick', 'laser-chase']) {
      start(pet, action);
      const rig = app.catAppearance.rigs[app.catAppearance.style];
      const pending = progress();
      pause();
      tick(0.2);
      assert.equal(progress(), pending);
      assert.equal(app.startLaserChase(), false);
      pause();
      tick();
      assert.ok(progress() > pending && progress() - pending < 0.06);
      mode('follow');
      assertCleared(rig);

      start(pet, action);
      show(false);
      assertCleared(rig);
      assert.equal(app.startLaserChase(), false);
      const hiddenFrame = app.diagnostics.frameCount;
      tick(0.2);
      assert.equal(app.diagnostics.frameCount, hiddenFrame);
      show(true);
      tick();
      assert.equal(progress(), undefined);

      start(pet, action);
      app.setPet('spider');
      assertCleared(rig);

      start(pet, action);
      windowEvents.get('resize')();
      assertCleared(rig);

      start(pet, action);
      pause();
      deliver({suspended: true, epoch: ++epoch});
      assertCleared(rig);
      assert.equal(frames.size, 0);
      deliver({suspended: false, epoch: epoch - 1});
      assert.equal(frames.size, 0);
      now += 10000;
      deliver({suspended: false, epoch: ++epoch});
      assert.equal(frames.size, 1);
      const before = app.diagnostics.frameCount;
      tick();
      assert.equal(app.state.paused, true);
      assert.equal(app.diagnostics.frameCount, before);
      pause();
      tick();
      assert.ok(app.diagnostics.frameCount - before <= 6);
      assert.equal(progress(), undefined);
    }
  });

  pagehide();
  assert.equal(frames.size, 0);
  assert.equal(disposed, true);
});
