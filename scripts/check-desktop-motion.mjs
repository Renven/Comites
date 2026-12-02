import assert from 'node:assert/strict';
import {Vector2, Vector3, Plane, Raycaster} from '../dist/assets/three.module.js';
import {desktopBounds, contains} from '../dist/desktop-routing.js';
import {DesktopBehavior} from '../dist/desktop-behavior.js';
import {createContentBounds, chooseViewport} from '../dist/desktop-viewport.js';

// The existing gait checks use this same minimal DOM harness to run the actual app.
// No motion, gait, model or desktop-routing implementation is mocked.
const elements = new Map();
const element = id => {
  if (!elements.has(id)) elements.set(id, {style: {}, value: '', textContent: '', events: {}, classList: {toggle() {}},
    addEventListener(type, handler) { this.events[type] = handler; }, setAttribute() {}, append() {}});
  return elements.get(id);
};
const listeners = new Map();
globalThis.innerWidth = 3360;
globalThis.innerHeight = 1080;
globalThis.devicePixelRatio = 1;
globalThis.window = globalThis;
globalThis.addEventListener = (type, callback) => listeners.set(type, callback);
globalThis.document = {getElementById: element, querySelectorAll: () => [],
  createElement: () => ({style: {}, events: {}, addEventListener(type, callback) {this.events[type] = callback;},
    setAttribute() {}, getContext: () => ({}), animate() {return {};}, remove() {}}),
  addEventListener: (type, callback) => listeners.set(type, callback), body: element('body')};
let timestamp = 0;
Object.defineProperty(globalThis, 'performance', {value: {now: () => timestamp}});
let frame;
globalThis.requestAnimationFrame = callback => { frame = callback; };
let seed = 123456;
Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const originalError = console.error;
console.error = () => {};
const {setLaserDot} = await import('../dist/app.js');
console.error = originalError;
const spider = window.__spider;
const ray = new Raycaster();
const floor = new Plane(new Vector3(0, 1, 0), 0);
const measure = createContentBounds(spider.scene, spider.camera);
function assertVisibleVertices(bounds, viewport) {
  const world = new Vector3(), projected = new Vector3(), shadow = new Vector3();
  const include = point => {
    projected.copy(point).project(spider.camera);
    const x = bounds.x + (projected.x + 1) * bounds.width / 2;
    const y = bounds.y + (1 - projected.y) * bounds.height / 2;
    assert(x >= viewport.x && x <= viewport.x + viewport.width
      && y >= viewport.y && y <= viewport.y + viewport.height, 'Visible geometry or its shadow was cropped');
  };
  spider.scene.traverseVisible(object => {
    if (!object.geometry || object.material?.isShadowMaterial) return;
    const positions = object.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      world.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld);
      include(world);
      if (object.castShadow) {
        const height = -.5 - world.y;
        include(shadow.set(world.x - .4 * height, -.5, world.z + .36 * height));
      }
    }
  });
}
const screen = (x, y, width, height) => ({frame: {x, y, width, height}, workArea: {x, y: y + 28, width, height: height - 28}});

if (process.argv.includes('--cat-idle-priority')) {
  checkCatIdlePriority();
  process.exit(0);
}

if (process.argv.includes('--cat-laser-point')) {
  checkLaserPoint();
  process.exit(0);
}

if (process.argv.includes('--cat-laser-chase')) {
  checkLaserChase();
  process.exit(0);
}

for (const [name, screens, mode, speed = 1.25] of [
  ['horizontal-roam', [screen(0, 0, 1440, 900), screen(1440, -180, 1920, 1080)], 'roam'],
  ['vertical-roam', [screen(0, 0, 1440, 900), screen(-300, -1080, 1920, 1080)], 'roam'],
  ['horizontal-follow', [screen(0, 0, 1440, 900), screen(-1920, 0, 1920, 1080)], 'follow'],
  ['high-speed-staggered-roam', [screen(0, 0, 1440, 900), screen(1440, -180, 1920, 1080)], 'roam', 3],
  ['high-speed-follow', [screen(0, 0, 1440, 900), screen(-1920, 0, 1920, 1080)], 'follow', 3],
]) {
  const bounds = desktopBounds(screens);
  delete window.__spiderDesktop;
  globalThis.innerWidth = bounds.width;
  globalThis.innerHeight = bounds.height;
  listeners.get('resize')();
  const worldPoint = point => {
    ray.setFromCamera(new Vector2((point.x - bounds.x) / bounds.width * 2 - 1,
      1 - (point.y - bounds.y) / bounds.height * 2), spider.camera);
    return ray.ray.intersectPlane(floor, new Vector3());
  };
  const project = world => {
    const p = world.clone().project(spider.camera);
    return {x: bounds.x + (p.x + 1) * bounds.width / 2, y: bounds.y + (1 - p.y) * bounds.height / 2};
  };
  const globalPoint = () => project(spider.position);
  spider.position.copy(worldPoint({x: 700, y: 450}));
  spider.velocity.set(0, 0, 0);
  spider.state.mode = mode;
  spider.state.speed = speed;
  spider.cancelManual();
  spider.patrol.beginTravel('long');
  spider.legs.forEach(leg => { leg.initialized = false; leg.stepping = false; });
  const behavior = new DesktopBehavior(spider, screens, false, project, worldPoint, bounds);
  window.__spiderDesktop = behavior;
  let viewport, measuredFrames = 0, nativeMoves = 0, surfaceResizes = 0;
  const targetScreen = screens[1].frame;
  const pointer = {x: targetScreen.x + targetScreen.width / 2, y: targetScreen.y + targetScreen.height / 2};
  behavior.pointer = pointer;
  if (mode === 'roam') spider.goal.copy(behavior.chooseGoal('long'));
  const looksBefore = spider.patrol.completedLooks;
  const phases = new Set(), legs = new Set();
  let maxHeadYaw = 0;
  let recoveryFrames = 0;
  let peakSpeed = 0;
  const initialSkids = spider.motion.skidSequence;
  spider.renderer.render = () => {
    const next = chooseViewport(measure(bounds), viewport, globalPoint(), spider.state.size);
    if (viewport && (next.x !== viewport.x || next.y !== viewport.y)) nativeMoves++;
    if (viewport && (next.width !== viewport.width || next.height !== viewport.height)) surfaceResizes++;
    viewport = next;
    if (measuredFrames++ % 200 === 0) assertVisibleVertices(bounds, viewport);
  };
  const visited = new Set();
  let plantedChecks = 0;
  let maxDisplacement = 0;
  for (let index = 0; index < 3600; index++) {
    const before = spider.position.clone();
    const slidingBefore = spider.motion.skid?.stage === 'slide';
    const old = spider.legs.map(leg => ({ready: leg.initialized, air: leg.stepping, foot: leg.foot.clone()}));
    timestamp += 1000 / 60;
    frame(timestamp);
    assert(spider.diagnostics.finite, `${name}: nonfinite pose`);
    assert(spider.legs.filter(leg => leg.stepping).length <= 4, `${name}: lost support set`);
    maxDisplacement = Math.max(maxDisplacement, before.distanceTo(spider.position));
    assert(before.distanceTo(spider.position) < 40, `${name}: position teleported`);
    assert(screens.some(display => contains(display.frame, globalPoint())), `${name}: walked into an invisible desktop notch`);
    spider.legs.forEach((leg, i) => {
      if (old[i].ready && !old[i].air && !leg.stepping && !slidingBefore && spider.motion.skid?.stage !== 'slide') {
        assert(old[i].foot.distanceTo(leg.foot) < 1e-6, `${name}: planted foot slid during a crossing`);
        plantedChecks++;
      }
    });
    screens.forEach((display, i) => { if (contains(display.frame, globalPoint())) visited.add(i); });
    phases.add(spider.patrol.phase); legs.add(spider.patrol.leg);
    if (spider.motion.skid?.stage === 'recover') recoveryFrames++;
    peakSpeed = Math.max(peakSpeed, spider.velocity.length());
    maxHeadYaw = Math.max(maxHeadYaw, Math.abs(spider.appearance.head.rotation.y));
  }
  assert.equal(visited.size, 2, `${name}: did not reach both displays`);
  assert.equal(surfaceResizes, 0, `${name}: resized the surface while walking`);
  if (mode === 'roam') {
    assert(spider.patrol.completedLooks > looksBefore + 1, `${name}: routing suppressed patrol observations`);
    assert(legs.has('short') && legs.has('long'), `${name}: routing suppressed short/long patrol legs`);
    assert(phases.has('left') && phases.has('right') && maxHeadYaw > .28, `${name}: head did not observe both sides`);
  }
  if (mode === 'follow' && speed === 3) assert(recoveryFrames > 0,
    `Follow routing did not complete inertia recovery: ${JSON.stringify({peakSpeed, skids: spider.motion.skidSequence - initialSkids,
      phase: spider.motion.phase, position: globalPoint(), goal: project(spider.goal), path: behavior.navigator.points})}`);
  console.log(JSON.stringify({scenario: name, displaysVisited: visited.size, plantedChecks,
    maxDisplacement: +maxDisplacement.toFixed(3), nativeMoves, surfaceResizes, viewport,
    completedLooks: spider.patrol.completedLooks - looksBefore, recoveryFrames, phases: [...phases]}));
}

for (const size of [.35, 2.1]) {
  spider.state.size = size;
  spider.state.speed = 3;
  const bounds = {x: 0, y: 0, width: innerWidth, height: innerHeight};
  spider.renderer.render = () => {
    const projected = spider.position.clone().project(spider.camera);
    const anchor = {x: (projected.x + 1) * bounds.width / 2, y: (1 - projected.y) * bounds.height / 2};
    const viewport = chooseViewport(measure(bounds), null, anchor, size);
    assertVisibleVertices(bounds, viewport);
  };
  for (let index = 0; index < 20; index++) { timestamp += 1000 / 60; frame(timestamp); }
  console.log(JSON.stringify({scenario: 'model-crop-at-size-extremes', size, frames: 20}));
}

spider.state.paused = true;
timestamp += 1000 / 60;
frame(timestamp);
const pausedFrame = spider.diagnostics.frameCount;
timestamp += 30000;
// The adapter dispatches this original handler before restarting its clock.
listeners.get('visibilitychange')();
spider.state.paused = false;
timestamp += 1000 / 60;
frame(timestamp);
assert(spider.diagnostics.frameCount - pausedFrame <= 3, 'Resume replayed suspended time as motion');
console.log(JSON.stringify({scenario: 'pause-resume-without-motion-catch-up',
  resumedSimulationSteps: spider.diagnostics.frameCount - pausedFrame}));

// Exercise real input callbacks with the same desktop hooks used in WKWebView.
{
  delete window.__spiderDesktop;
  const screens = [screen(0, 0, 1440, 900), screen(1440, -180, 1920, 1080)];
  const bounds = desktopBounds(screens);
  globalThis.innerWidth = bounds.width; globalThis.innerHeight = bounds.height;
  listeners.get('resize')();
  const project = world => {
    const p = world.clone().project(spider.camera);
    return {x: bounds.x + (p.x + 1) * bounds.width / 2, y: bounds.y + (1 - p.y) * bounds.height / 2};
  };
  const unproject = point => {
    ray.setFromCamera(new Vector2((point.x - bounds.x) / bounds.width * 2 - 1,
      1 - (point.y - bounds.y) / bounds.height * 2), spider.camera);
    return ray.ray.intersectPlane(floor, new Vector3());
  };
  spider.state.mode = 'roam'; spider.state.size = 1.5; spider.state.speed = .4;
  spider.cancelManual(); spider.position.copy(unproject({x: 2200, y: 420})); spider.velocity.set(0, 0, 0);
  spider.legs.forEach(leg => {leg.initialized = false; leg.stepping = false;});
  const behavior = new DesktopBehavior(spider, screens, false, project, unproject, bounds);
  window.__spiderDesktop = behavior;
  let dustFrames = 0;
  spider.renderer.render = () => {
    const viewport = chooseViewport(measure(bounds), null, project(spider.position), spider.state.size);
    assertVisibleVertices(bounds, viewport);
    spider.scene.traverseVisible(object => {
      if (object.renderOrder === 2 && object.material?.opacity > .005) dustFrames++;
    });
  };
  const step = () => {timestamp += 1000 / 60; frame(timestamp); assert(spider.diagnostics.finite);};
  const command = (point, fast) => {
    const event = {clientX: point.x - bounds.x, clientY: point.y - bounds.y, button: 0,
      target: {closest: () => null}, preventDefault() {}};
    spider.renderer.domElement.events.pointerdown(event);
    if (fast) {
      spider.renderer.domElement.events.pointerdown(event);
      spider.renderer.domElement.events.dblclick(event);
    }
  };
  const arrive = () => {
    let slid = false, anchors, anchoredChecks = 0;
    for (let index = 0; index < 500; index++) {
      step();
      assert(screens.some(display => contains(display.frame, project(spider.position))), 'Manual skid left visible displays');
      slid ||= spider.motion.skid?.stage === 'slide';
      if (spider.motion.skid?.frontAnchors) anchors = spider.motion.skid.frontAnchors;
      if (anchors) for (const anchor of anchors) {
        assert(spider.legs[anchor.i].foot.distanceTo(anchor.point) < 1e-6, 'Desktop recovery moved a front anchor');
        anchoredChecks++;
      }
      if (index > 3 && !spider.sprinting && !spider.motion.arriving && spider.velocity.length() < .1
        && (spider.motion.isAtGoal(spider.goal, spider.state.size) || spider.position.distanceTo(spider.goal) < 26)) {
        return {slid, anchoredChecks};
      }
    }
    assert.fail('Desktop manual destination did not settle');
  };
  command({x: 2850, y: 420}, true);
  step();
  const requested = spider.goal.clone();
  assert.equal(spider.sprinting, true);
  const dash = arrive();
  assert(dash.slid && dash.anchoredChecks > 10 && dustFrames > 0, 'Desktop dash lost skid, grip or dust');
  assert(spider.goal.distanceTo(requested) < 1e-6, 'Desktop routing replaced the dash destination');
  assert.equal(spider.state.speed, .4, 'Desktop dash overwrote the saved walking speed');
  command({x: 2500, y: 420}, true); step();
  command({x: 2650, y: 420}, false); step();
  assert.equal(spider.sprinting, false, 'Single click failed to interrupt the desktop dash');
  command({x: 3100, y: 430}, true);
  const edge = arrive();
  const stopped = project(spider.position);
  const area = screens[1].workArea;
  assert(stopped.x < area.x + area.width - 84 * spider.state.size, 'Dash ignored the screen-edge recovery allowance');
  // Manual ownership is explicit; it is not inferred from the render clock.
  spider.cancelManual();
  spider.state.mode = 'roam';
  behavior.manualCommand(unproject({x: 2600, y: 420}));
  const manualGoal = behavior.updateGoal({autonomous: false, manual: true});
  assert(manualGoal.distanceTo(unproject({x: 2600, y: 420})) < 1e-6);
  assert.equal(behavior.manualActive, true);
  command({x: 2500, y: 420}, true); step();
  behavior.relocate({x: 700, y: 420});
  assert.equal(spider.sprinting, false, 'Explicit relocation failed to cancel a manual dash');
  assert(behavior.routing && behavior.navigator.points.length > 1);
  console.log(JSON.stringify({scenario: 'desktop-manual-dash', dash, edge, dustFrames,
    speedRestored: spider.state.speed, clickInterrupted: true, relocationInterrupted: true}));
}

for (const [name, screens, speed, fast] of [
  ['manual-horizontal-slow', [screen(0, 0, 1440, 900), screen(1440, -180, 1920, 1080)], .35, false],
  ['manual-vertical-dash', [screen(0, 0, 1440, 900), screen(-300, -1080, 1920, 1080)], .4, true],
  ['manual-negative-origin-dash', [screen(0, 0, 1440, 900), screen(-1920, 0, 1920, 1080)], 1.25, true],
]) {
  spider.cancelManual(); delete window.__spiderDesktop;
  const bounds = desktopBounds(screens);
  globalThis.innerWidth = bounds.width; globalThis.innerHeight = bounds.height;
  listeners.get('resize')();
  const project = world => {
    const p = world.clone().project(spider.camera);
    return {x: bounds.x + (p.x + 1) * bounds.width / 2, y: bounds.y + (1 - p.y) * bounds.height / 2};
  };
  const unproject = point => {
    ray.setFromCamera(new Vector2((point.x - bounds.x) / bounds.width * 2 - 1,
      1 - (point.y - bounds.y) / bounds.height * 2), spider.camera);
    return ray.ray.intersectPlane(floor, new Vector3());
  };
  spider.position.copy(unproject({x: 650, y: 450})); spider.velocity.set(0, 0, 0);
  spider.state.mode = 'roam'; spider.state.size = 1.5; spider.state.speed = speed;
  spider.cancelManual(); spider.legs.forEach(leg => {leg.initialized = false; leg.stepping = false;});
  const behavior = new DesktopBehavior(spider, screens, false, project, unproject, bounds);
  window.__spiderDesktop = behavior;
  const destination = {x: screens[1].workArea.x + screens[1].workArea.width * .5,
    y: screens[1].workArea.y + screens[1].workArea.height * .5};
  // This public command is also called by the actual native-input event bridge.
  spider.commandMove({clientX: destination.x - bounds.x, clientY: destination.y - bounds.y, button: 0}, fast);
  const target = behavior.manualTarget.clone();
  let duration = 0, arrived = false, recovery = 0;
  const visited = new Set();
  const step = () => {timestamp += 1000 / 60; frame(timestamp);};
  spider.renderer.render = () => {
    const crop = chooseViewport(measure(bounds), null, project(spider.position), spider.state.size);
    assertVisibleVertices(bounds, crop);
  };
  for (let index = 0; index < 3600; index++) {
    step(); duration += 1 / 60;
    assert(spider.diagnostics.finite);
    const point = project(spider.position);
    assert(screens.some(display => contains(display.frame, point)), `${name}: entered an invisible desktop gap`);
    screens.forEach((display, i) => {if (contains(display.frame, point)) visited.add(i);});
    assert.equal(spider.patrol.active, false, `${name}: patrol took over a manual destination`);
    if (spider.motion.skid?.stage === 'recover') recovery++;
    if (index > 3 && !behavior.manualActive && !spider.sprinting && !spider.motion.arriving
      && spider.velocity.length() < 1 && (spider.motion.isAtGoal(target, 1.5) || spider.position.distanceTo(target) < 30)) {
      arrived = true; break;
    }
  }
  assert(arrived && visited.size === 2, `${name}: manual command failed to reach the other display`);
  assert.equal(spider.state.speed, speed, `${name}: changed saved walking speed`);
  if (!fast) assert(duration > 6, 'Slow route did not exercise the former six-second timeout');
  if (fast) assert(recovery > 0, `${name}: lost the final dash recovery`);
  console.log(JSON.stringify({scenario: name, duration, displaysVisited: visited.size, recoveryFrames: recovery}));
}

function checkCatIdlePriority() {
  const displays = [screen(0, 0, 1440, 900)];
  const bounds = desktopBounds(displays);
  globalThis.innerWidth = bounds.width;
  globalThis.innerHeight = bounds.height;
  spider.renderer.render = () => {};
  listeners.get('resize')();
  const project = world => {
    const p = world.clone().project(spider.camera);
    return {x: (p.x + 1) * bounds.width / 2, y: (1 - p.y) * bounds.height / 2};
  };
  const unproject = point => {
    ray.setFromCamera(new Vector2(point.x / bounds.width * 2 - 1, 1 - point.y / bounds.height * 2), spider.camera);
    return ray.ray.intersectPlane(floor, new Vector3());
  };
  const behavior = new DesktopBehavior(spider, displays, false, project, unproject, bounds);
  window.__spiderDesktop = behavior;
  const step = () => {timestamp += 1000 / 120; frame(timestamp);};
  for (const pet of ['cat-realistic', 'cat-cute']) {
    spider.setPet(pet);
    spider.state.mode = 'observe';
    spider.state.size = 0.5;
    const cat = spider.catAppearance;
    for (const mode of ['walk', 'sprint', 'avoid']) {
      spider.cancelManual();
      spider.position.copy(unproject({x: 600, y: 420}));
      spider.velocity.set(0, 0, 0);
      spider.goal.copy(spider.position);
      cat.idleActionSeconds = 16;
      step();
      assert(cat.action, `${pet} could not start an idle action`);
      if (mode === 'avoid') assert(behavior.avoid({x: 592, y: 418}));
      else spider.commandMove({clientX: 820, clientY: 415, button: 0}, mode === 'sprint');
      step();
      assert.equal(cat.action, null, `${pet} idle action ignored ${mode}`);
      assert.equal(cat.idleActionSeconds, 0);
      cat.idleActionSeconds = 16;
      step();
      assert.equal(cat.action, null, `${pet} started an idle action during ${mode}`);
    }
  }
  console.log(JSON.stringify({scenario: 'cat-idle-action-input-priority', styles: 2, commands: ['walk', 'sprint', 'avoid']}));
}

function laserDesktop() {
  const display = screen(-1240, -200, 1440, 900);
  const bounds = desktopBounds([display]);
  globalThis.innerWidth = bounds.width;
  globalThis.innerHeight = bounds.height;
  listeners.get('resize')();
  spider.state.size = 0.5;
  spider.state.mode = 'observe';
  const project = world => {
    const p = world.clone().project(spider.camera);
    return {x: bounds.x + (p.x + 1) * bounds.width / 2, y: bounds.y + (1 - p.y) * bounds.height / 2};
  };
  const unproject = point => {
    ray.setFromCamera(new Vector2((point.x - bounds.x) / bounds.width * 2 - 1,
      1 - (point.y - bounds.y) / bounds.height * 2), spider.camera);
    return ray.ray.intersectPlane(floor, new Vector3());
  };
  let viewport;
  const behavior = new DesktopBehavior(spider, [display], false, project, unproject, bounds, true, () => viewport);
  window.__spiderDesktop = behavior;
  const track = () => viewport = chooseViewport(measure(bounds), viewport, project(spider.position), spider.state.size);
  const place = point => {
    spider.cancelManual();
    spider.position.copy(unproject(point));
    spider.goal.copy(spider.position);
    spider.velocity.set(0, 0, 0);
    step();
    step();
    viewport = undefined;
    track();
  };
  const step = () => {timestamp += 1000 / 120; frame(timestamp);};
  spider.renderer.render = track;
  return {display, bounds, project, unproject, behavior, track, place, step};
}

function checkLaserPoint() {
  const {display, bounds, project, unproject, track, place} = laserDesktop();
  let reusable;
  for (const style of ['cat-realistic', 'cat-cute']) {
    spider.setPet(style);
    place({x: display.workArea.x + display.workArea.width - 65, y: display.workArea.y + display.workArea.height - 65});
    const before = measure(bounds), viewport = track();
    assert.deepEqual([viewport.width, viewport.height], [384, 384]);
    for (const offset of [-2500, 2500, -2500]) {
      const target = setLaserDot(unproject({x: offset, y: 2000}));
      const node = spider.scene.getObjectByName('cat-laser-dot');
      reusable ??= node;
      assert.equal(node, reusable);
      assert.equal(node.visible, true);
      assert.equal(node.castShadow, false);
      assert.equal(node.receiveShadow, false);
      assert.ok(Math.abs(target.y) < 1e-8);
      assert.equal(node.position.y, 0.16);
      assert(contains(display.workArea, project(node.position)));
      assert(contains(viewport, project(node.position)));
      assert.deepEqual(measure(bounds), before);
      assert.deepEqual(track(), viewport);
      setLaserDot(null);
      assert.equal(node.visible, false);
      assert.deepEqual(track(), viewport);
    }
  }
  console.log(JSON.stringify({scenario: 'cat-laser-point', reusedMeshes: 1, viewport: [384, 384]}));
}

function checkLaserChase() {
  const {display, bounds, project, track, place, step, behavior} = laserDesktop();
  const {workArea} = display;
  const edge = {x: workArea.x + workArea.width - 56, y: workArea.y + workArea.height - 56};
  const center = {x: workArea.x + workArea.width / 2, y: workArea.y + workArea.height / 2};
  const button = element('laserChase');
  assert.equal(button.events.click(), false);
  for (const pet of ['cat-realistic', 'cat-cute']) {
    spider.setPet(pet);
    const cat = spider.catAppearance;
    const rig = cat.rigs[cat.style];
    for (const [start, heading] of [[center, Math.PI * 0.62], [edge, -Math.PI * 0.74]]) {
      place(start);
      spider.motion.heading = heading;
      cat.headYaw = cat.gazeYaw = 0;
      const before = spider.position.clone();
      assert.equal(button.disabled, false);
      assert(button.events.click());
      assert.equal(button.disabled, true);
      assert.equal(button.events.click(), false);
      step();
      assert.ok(Math.abs(cat.gazeYaw) > Math.abs(cat.headYaw));
      assert.ok(rig.pupilAxes.value.x > rig.restingPupil.x);
      assert.equal(spider.motion.heading, heading);
      let changedSides = 0, previousWiggle = null;
      let airborne = false, checkedPaw = false;
      const hops = new Set(), phases = new Set();
      const dot = spider.scene.getObjectByName('cat-laser-dot');
      for (let i = 0; i < 840 && spider.laserChase; i++) {
        const chase = spider.laserChase;
        phases.add(chase.phase);
        hops.add(chase.hop);
        if (chase.phase === 'lock') {
          assert.ok(spider.position.distanceTo(before) < 0.001);
          const wiggle = Math.sign(rig.pelvisPivot.rotation.y);
          if (wiggle && previousWiggle !== null && wiggle !== previousWiggle) changedSides++;
          if (wiggle) previousWiggle = wiggle;
        }
        if (chase.phase === 'pounce' && chase.progress > 0.4 && chase.progress < 0.6) {
          airborne ||= rig.legs.every(leg => leg.pawPivot.getWorldPosition(new Vector3()).y > 1.5);
        }
        if (chase.phase === 'confirm') {
          assert.equal(dot.visible, false);
          const paws = rig.legs.filter(leg => leg.front).map(leg => leg.pawPivot.getWorldPosition(new Vector3()).y);
          checkedPaw ||= Math.abs(paws[0] - paws[1]) > 4 && rig.headPivot.rotation.x < -0.2;
        }
        const viewport = track();
        assert.deepEqual([viewport.width, viewport.height], [384, 384]);
        assert(contains(workArea, project(spider.position)));
        if (dot.visible) assert(contains(workArea, project(dot.position)) && contains(viewport, project(dot.position)));
        const previous = spider.position.clone();
        step();
        assert.equal(spider.motion.skid, null);
        assert(spider.position.distanceTo(previous) < 5);
      }
      assert.equal(spider.laserChase, null);
      assert.equal(button.disabled, false);
      assert.equal(dot.visible, false);
      assert.equal(spider.state.mode, 'observe');
      assert.ok(spider.position.distanceTo(before) > 20);
      assert.ok(changedSides >= 2);
      assert.deepEqual([...phases], ['lock', 'chase', 'pounce', 'confirm']);
      assert.ok(airborne, `${pet} never left the ground`);
      assert.ok(checkedPaw, `${pet} did not lift and inspect a paw`);
      assert.deepEqual([...hops], [0, 1, 2]);
    }
    for (const intent of ['walk', 'sprint', 'avoid']) {
      place(center);
      assert(spider.startLaserChase());
      for (let i = 0; i < 100; i++) step();
      if (intent === 'avoid') assert(behavior.avoid(center));
      else spider.commandMove({clientX: center.x - bounds.x - 190, clientY: center.y - bounds.y, button: 0}, intent === 'sprint');
      step();
      assert.equal(spider.laserChase, null);
      assert.equal(spider.scene.getObjectByName('cat-laser-dot').visible, false);
      assert.equal(behavior.manualSource, intent === 'avoid' ? 'avoid' : 'user');
      for (let i = 0; i < 400 && behavior.manualActive; i++) {
        step();
        assert.equal(spider.motion.skid, null);
      }
      assert.equal(behavior.manualActive, false, `${intent} gap ${spider.position.distanceTo(spider.goal)}, phase ${spider.motion.phase}`);
    }
    for (const mode of ['roam', 'follow']) {
      spider.state.mode = 'observe';
      place(center);
      spider.state.mode = mode;
      const destination = {x: center.x + 240, y: center.y - 70};
      behavior.pointer = destination;
      spider.goal.copy(mode === 'roam' ? behavior.chooseGoal('long') : behavior.unproject(destination));
      const savedGoal = spider.goal.clone();
      assert(spider.startLaserChase());
      assert.equal(spider.startLaserChase(), false);
      if (mode === 'roam') {
        assert(spider.cancelLaserChase());
        assert(spider.goal.equals(savedGoal));
      } else {
        spider.laserChase.elapsed = 6;
        step();
        assert(spider.goal.distanceTo(behavior.unproject(destination)) < 1e-6);
      }
      assert.equal(spider.state.mode, mode);
      assert.equal(spider.laserChase, null);
      assert.equal(spider.scene.getObjectByName('cat-laser-dot').visible, false);
      assert.deepEqual([track().width, track().height], [384, 384]);
    }
    spider.state.mode = 'observe';
  }
  console.log(JSON.stringify({scenario: 'cat-laser-chase', styles: 2, hops: 3, beats: 4, viewport: [384, 384]}));
}
