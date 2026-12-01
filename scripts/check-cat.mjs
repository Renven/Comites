import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/assets/three.module.js';
import {createCatAppearance, solveTwoBoneIK} from '../dist/cat.js';
import {createContentBounds} from '../dist/desktop-viewport.js';
import {desktopStrings} from '../dist/desktop-i18n.js';

function createBothRigs() {
  const cat = createCatAppearance(new THREE.Scene());
  cat.setActive(true);
  cat.setStyle('cute');
  return cat;
}

test('pet selector labels are localized in English and Chinese', () => {
  const en = desktopStrings('en');
  const zh = desktopStrings('zh-CN');
  for (const key of ['petLabel', 'petSpider', 'petCatRealistic', 'petCatCute']) {
    assert(en[key] && en[key].length > 0, `missing en.${key}`);
    assert(zh[key] && zh[key].length > 0, `missing zh.${key}`);
  }
});

test('first activation creates only the selected cat rig and later switches reuse it', () => {
  const cat = createCatAppearance(new THREE.Scene());
  cat.setStyle('cute');
  assert.deepEqual(Object.keys(cat.rigs), []);
  cat.setActive(true);
  assert.deepEqual(Object.keys(cat.rigs), ['cute']);
  const cute = cat.rigs.cute;
  assert.equal(cute.root.visible, true);

  cat.setActive(false);
  cat.setStyle('realistic');
  assert.deepEqual(Object.keys(cat.rigs), ['cute']);
  assert.equal(cute.root.visible, false);
  cat.setActive(true);
  const realistic = cat.rigs.realistic;
  assert.equal(realistic.root.visible, true);

  cat.setStyle('cute');
  assert.equal(cat.rigs.cute, cute);
  assert.equal(realistic.root.visible, false);
  cat.setStyle('realistic');
  assert.equal(cat.rigs.realistic, realistic);
  assert.equal(cat.root.children.length, 2);
});

test('the eyes lead head turns and settle back into the sockets', () => {
  const still = new THREE.Vector3();
  for (const style of ['realistic', 'cute']) {
    const cat = createCatAppearance(new THREE.Scene());
    cat.setStyle(style);
    cat.setActive(true);
    const rig = cat.rigs[style];
    const pose = {position: still, velocity: still, heading: 0, size: 0.5, gesture: {headYaw: 0.35}, idle: true};
    cat.update(1 / 120, pose);
    assert.equal(rig.eyeballs?.length, 2);
    assert.ok(rig.eyeballs.every(eye => eye.rotation.y > 0.02));
    assert.ok(rig.headPivot.rotation.y < 0.1);

    for (let i = 0; i < 120; i++) cat.update(1 / 120, pose);
    assert.ok(rig.headPivot.rotation.y > 0.45);
    assert.ok(rig.eyeballs.every(eye => Math.abs(eye.rotation.y) < 0.001));
  }
});

test('pupils dilate during a sprint and relax after it ends', () => {
  const still = new THREE.Vector3();
  for (const style of ['realistic', 'cute']) {
    const cat = createCatAppearance(new THREE.Scene());
    cat.setStyle(style);
    cat.setActive(true);
    const rig = cat.rigs[style];
    const pose = {position: still, velocity: still, heading: 0, size: 0.5, idle: true};
    cat.update(1 / 60, pose);
    assert.ok(rig.pupilAxes);
    const narrow = rig.pupilAxes.value.x;
    const sprint = {...pose, velocity: new THREE.Vector3(250, 0, 0), sprinting: true, idle: false};
    for (let i = 0; i < 30; i++) cat.update(1 / 60, sprint);
    assert.ok(rig.pupilAxes.value.x > narrow + 0.12);
    for (let i = 0; i < 60; i++) cat.update(1 / 60, pose);
    assert.ok(Math.abs(rig.pupilAxes.value.x - narrow) < 0.001);
  }
});

test('muzzle whiskers are batched once per side', () => {
  const cat = createBothRigs();
  const color = new THREE.Color('#fbf9f5');
  for (const {headPivot} of Object.values(cat.rigs)) {
    const groups = new Map();
    headPivot.traverse(object => {
      if (!object.material?.isMeshBasicMaterial || !object.material.color.equals(color)) return;
      assert.equal(object.castShadow, false);
      const {geometry} = object;
      geometry.computeBoundingBox();
      const {min, max} = geometry.boundingBox;
      assert.ok(min.x >= 0 || max.x <= 0);
      const group = groups.get(object.parent) ?? [];
      group.push([min.x >= 0 ? 1 : -1, geometry.index.count]);
      groups.set(object.parent, group);
    });
    const cylinderIndices = cat.shared.cylGeo.index.count;
    assert.equal(groups.size, 1);
    const [muzzle] = groups.keys();
    assert.equal(muzzle.parent, headPivot);
    assert.deepEqual(groups.get(muzzle), [[-1, 6 * cylinderIndices], [1, 6 * cylinderIndices]]);
  }
});

test('toe batches keep each paw joint, its fur attributes, and the original shadow caster', () => {
  const cat = createBothRigs();
  for (const {legs} of Object.values(cat.rigs)) {
    const toeGeometries = new Set();
    for (const {kneePivot, pawPivot} of legs) {
      const shin = kneePivot.children.find(mesh => mesh.geometry?.type === 'CylinderGeometry');
      assert.equal(shin.castShadow, true);
      assert.equal(shin.receiveShadow, false);
      assert.equal(shin.geometry.parameters.openEnded, true);
      const meshes = pawPivot.children;
      assert.equal(meshes.length, 3);
      const casters = meshes.filter(mesh => mesh.castShadow);
      assert.equal(casters.length, 1);
      const mainPaw = casters[0];
      assert.equal(mainPaw.geometry, cat.shared.lowSphereGeo);
      const toes = meshes.find(mesh => mesh !== mainPaw && mesh.material === mainPaw.material);
      toeGeometries.add(toes.geometry);
      assert.equal(toes.geometry.index.count, 3 * mainPaw.geometry.index.count);
      assert.equal(toes.geometry.attributes.normal.count, toes.geometry.attributes.position.count);
      assert.equal(toes.geometry.attributes.uv.count, toes.geometry.attributes.position.count);
      assert.ok(meshes.some(mesh => mesh.material !== mainPaw.material));
    }
    assert.equal(toeGeometries.size, 1);
  }
});

test('the ruff has one opaque shadow-casting surface', () => {
  const cat = createBothRigs();
  for (const {maneGroup} of Object.values(cat.rigs)) {
    const [chest] = maneGroup.children;
    assert.equal(maneGroup.children.length, 1);
    assert.equal(chest.castShadow, true);
    assert.equal(chest.receiveShadow, true);
    assert.equal(chest.material.transparent, false);
  }
});

test('cheek and flank fur are integrated into the head and torso surfaces', () => {
  const cat = createBothRigs();
  for (const {headPivot, bodyPivot, chestPivot, maneGroup} of Object.values(cat.rigs)) {
    const white = maneGroup.children[0].material.color;
    const usesWhiteFur = mesh => mesh.material?.map?.image.width === 1 && mesh.material.color.equals(white);
    assert.equal(headPivot.children.filter(usesWhiteFur).length, 0);
    assert.equal(chestPivot.children.filter(usesWhiteFur).length, 1);
    for (const pivot of [headPivot, bodyPivot]) {
      const mappedMeshes = pivot.children.filter(mesh => mesh.material?.map?.image.width > 1);
      assert.equal(mappedMeshes.length, 1);
      assert.equal(mappedMeshes[0].castShadow, true);
    }
  }
});

test('an opaque painted tail surface follows the original chain of joints', () => {
  const cat = createBothRigs();
  for (const {tailMesh, tailSegments} of Object.values(cat.rigs)) {
    assert.deepEqual(tailMesh.skeleton.bones, tailSegments);
    assert.equal(tailMesh.material.transparent, false);
    assert.equal(tailMesh.material.vertexColors, true);
    assert.equal(tailMesh.castShadow, true);
    const {position, color, skinWeight} = tailMesh.geometry.attributes;
    assert.equal(color.count, position.count);
    assert.equal(skinWeight.count, position.count);
    for (const [i, segment] of tailSegments.entries()) {
      if (i > 0) assert.equal(segment.parent, tailSegments[i - 1]);
      assert.ok(segment.children.every(child => child.isBone));
    }
    const vertex = position.count - 1;
    const rest = tailMesh.getVertexPosition(vertex, new THREE.Vector3());
    tailSegments[1].rotation.x = 0.35;
    cat.root.updateMatrixWorld(true);
    assert.ok(rest.distanceTo(tailMesh.getVertexPosition(vertex, new THREE.Vector3())) > 1);
  }
});

test('cat actions advance exclusively in fixed steps and give patrol control back', () => {
  const trace = (style, name) => {
    const cat = createBothRigs();
    cat.setStyle(style);
    const still = new THREE.Vector3();
    const input = {position: still, velocity: still, heading: 0.7, size: 0.5, idle: true,
      gesture: Object.freeze({bodyYaw: 0.2, height: 7, headYaw: 0.45, leanZ: -7})};
    const rig = cat.rigs[style];
    assert.equal(rig.headPivot.parent, rig.chestPivot);
    assert.equal(rig.tailSegments[0].parent, rig.pelvisPivot);
    assert.equal(cat.startAction('invalid'), false);
    assert.equal(cat.startAction(name), true);
    assert.equal(cat.startAction(name), false);
    cat.update(0, input);
    assert.equal(cat.action.elapsed, 0);
    const samples = [];
    for (let i = 0; cat.action && i < 200; i++) {
      cat.update(1 / 24, input);
      if (cat.action?.phase === 'hold') {
        assert.equal(cat.actionBlend, 1);
        assert.equal(cat.root.rotation.y, input.heading);
        assert.ok(Math.abs(rig.bodyPivot.position.z) < 1e-9);
      }
      samples.push([cat.action?.phase, cat.actionBlend, rig.headPivot.rotation.y]);
    }
    assert.deepEqual([...new Set(samples.map(sample => sample[0]))], ['enter', 'hold', 'exit', undefined]);
    assert.ok(samples.every(([, blend, yaw]) => blend >= 0 && blend <= 1 && Number.isFinite(yaw)));
    assert.ok(Math.abs(cat.root.rotation.y - 0.84) < 1e-9);
    assert.equal(cat.startAction(name), true);
    cat.cancelAction();
    assert.equal(cat.action, null);
    assert.equal(cat.actionBlend, 0);
    return samples;
  };
  for (const style of ['realistic', 'cute']) {
    for (const action of ['stretch', 'loaf', 'lick']) {
      assert.deepEqual(trace(style, action), trace(style, action));
    }
  }
});

test('analytical two-bone IK preserves length for reachable, clamped and degenerate targets', () => {
  const origin = new THREE.Vector3(1, 2, 3);
  const pole = new THREE.Vector3(0, -1, 0);
  const knee = new THREE.Vector3();
  const end = new THREE.Vector3();
  const close = (value, expected) => assert.ok(Math.abs(value - expected) < 0.0001, `${value} vs ${expected}`);
  for (const [target, reach] of [[new THREE.Vector3(1, -2, 3), 4], [new THREE.Vector3(9, 6, 7), 5], [origin, 1]]) {
    solveTwoBoneIK(origin, target, pole, 3, 2, knee, end);
    close(origin.distanceTo(end), reach);
    close(origin.distanceTo(knee), 3);
    close(knee.distanceTo(end), 2);
  }
  solveTwoBoneIK(origin, new THREE.Vector3(3, 2, 3), pole, 3, 2, knee, end);
  close(end.distanceTo(new THREE.Vector3(3, 2, 3)), 0);
  assert.ok(knee.y < origin.y);
});

test('both cats lower the chest and extend the front paws with all four paws grounded at the stretch peak', () => {
  const cat = createBothRigs();
  const position = new THREE.Vector3(30, 0, 30);
  const pose = {position, velocity: new THREE.Vector3(), size: 0.5, heading: Math.PI * 0.75, idle: true};
  for (const style of ['realistic', 'cute']) {
    cat.setStyle(style);
    cat.sitBlend = 1;
    cat.update(0, pose);
    const {root, legs, cfg, chestPivot, pelvisPivot, torsoMesh, chestCore} = cat.rigs[style];
    assert.equal(cat.startAction('stretch'), true);
    for (let i = 0; i < 26; i++) cat.update(1 / 24, pose);
    assert.equal(cat.action.phase, 'hold');
    assert.equal(torsoMesh.morphTargetInfluences[0], 1);
    const chest = chestPivot.getWorldPosition(new THREE.Vector3());
    const pelvis = pelvisPivot.getWorldPosition(new THREE.Vector3());
    assert.ok(pelvis.y - chest.y > 4);
    for (const mesh of [chestCore, torsoMesh]) {
      const point = new THREE.Vector3();
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        assert.ok(mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y >= 0, `${style} reaches below the floor`);
      }
    }
    for (const leg of legs) {
      const point = leg.pawPivot.localToWorld(new THREE.Vector3(0, -cfg.pawScale[1] * 0.65, 0));
      assert.ok(Math.abs(point.y) < 1e-7, `${style} ${leg.name} ${point.y}`);
      root.worldToLocal(point);
      if (leg.front) assert.ok(point.z < cfg.frontHip[2] - cfg.legUpperLen * 1.25);
    }
    cat.cancelAction();
    cat.update(0, pose);
    assert.equal(torsoMesh.morphTargetInfluences[0], 0);
  }
});

test('stretch keeps the planted toes still through the tremble and eases back into sitting at 24fps', () => {
  const cat = createBothRigs();
  const still = new THREE.Vector3();
  const pose = {position: still, velocity: still, size: 0.5, heading: -2.5, idle: true};
  for (const style of ['realistic', 'cute']) {
    cat.setStyle(style);
    cat.sitBlend = 1;
    cat.update(0, pose);
    const {legs, cfg, torsoMesh, bodyPivot} = cat.rigs[style];
    const feet = legs.filter(leg => leg.front).map(leg => leg.pawPivot);
    const toes = () => feet.map(foot => foot.localToWorld(new THREE.Vector3(0, -cfg.pawScale[1] * 0.65, -cfg.pawScale[2] * 0.82)));
    const width = cfg.pawScale[0] * 2 * 0.5 * cfg.scaleBoost;
    let previous = toes();
    let planted;
    let arch = 0;
    const heights = [];
    cat.startAction('stretch');
    for (let frame = 0; cat.action && frame < 80; frame++) {
      cat.update(1 / 24, pose);
      const current = toes();
      arch = Math.max(arch, torsoMesh.morphTargetInfluences[1]);
      if (cat.action?.phase === 'hold') {
        planted ??= current;
        heights.push(bodyPivot.position.y);
        for (const [index, toe] of current.entries()) {
          assert.ok(Math.hypot(toe.x - planted[index].x, toe.z - planted[index].z) <= width * 0.1);
          assert.ok(Math.abs(toe.y) < 1e-7);
        }
      }
      for (const [index, toe] of current.entries()) {
        assert.ok(toe.distanceTo(previous[index]) <= 0.55 * width, `${style} ${cat.action?.phase} ${toe.distanceTo(previous[index]) / width}`);
      }
      previous = current;
    }
    assert.equal(cat.action, null);
    assert.ok(heights.length >= 20 && Math.max(...heights) - Math.min(...heights) > 0.4);
    assert.ok(arch > 0.95);
    assert.deepEqual(torsoMesh.morphTargetInfluences, [0, 0]);
    assert.equal(cat.sitBlend, 1);
  }
});

test('the loaf settles with both front paws tucked and keeps breathing and slow blinking', () => {
  const cat = createBothRigs();
  const still = new THREE.Vector3();
  const pose = {position: still, velocity: still, size: 0.5, heading: Math.PI, idle: true};
  for (const style of ['realistic', 'cute']) {
    cat.setStyle(style);
    cat.sitBlend = 1;
    cat.blinkTimer = 30;
    cat.clock = 0;
    cat.update(0, pose);
    const {root, legs, cfg, bodyPivot, torsoMesh, chestCore, eyelids, pupilAxes} = cat.rigs[style];
    const restingHeight = bodyPivot.position.y;
    const restingPupil = pupilAxes.value.x;
    const heights = [], lids = [];
    cat.startAction('loaf');
    for (let frame = 0; frame < 110; frame++) {
      cat.update(1 / 24, pose);
      if (cat.action?.phase !== 'hold') continue;
      heights.push(bodyPivot.position.y);
      lids.push(eyelids[0].rotation.x);
      assert.ok(bodyPivot.position.y < restingHeight - 0.15);
      assert.ok(pupilAxes.value.x < restingPupil);
      for (const leg of legs.filter(leg => leg.front)) {
        const sole = leg.pawPivot.localToWorld(new THREE.Vector3(0, -cfg.pawScale[1] * 0.65, 0));
        assert.ok(Math.abs(sole.y) < 1e-7);
        root.worldToLocal(sole);
        assert.ok(Math.abs(sole.x) < cfg.frontHip[0] * 0.7);
        assert.ok(sole.z > cfg.frontHip[2] - 6);
      }
    }
    assert.ok(Math.max(...heights) - Math.min(...heights) > 0.2);
    assert.ok(Math.max(...lids) - Math.min(...lids) > 1);
    for (const mesh of [chestCore, torsoMesh]) {
      const point = new THREE.Vector3();
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        assert.ok(mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y >= 0);
      }
    }
  }
});

test('the loaf settles and rises continuously, returning both front paws to the sitting pose at 24fps', () => {
  const cat = createBothRigs();
  const still = new THREE.Vector3();
  const pose = {position: still, velocity: still, size: 0.5, heading: 2.3, idle: true};
  for (const style of ['realistic', 'cute']) {
    cat.setStyle(style);
    cat.sitBlend = 1;
    cat.clock = 0;
    cat.update(0, pose);
    const {legs, cfg, torsoMesh} = cat.rigs[style];
    const paws = legs.filter(leg => leg.front).map(leg => leg.pawPivot);
    const positions = () => paws.map(paw => paw.getWorldPosition(new THREE.Vector3()));
    const phases = new Set();
    const width = cfg.pawScale[0] * cfg.scaleBoost;
    let previous = positions();
    cat.startAction('loaf');
    for (let frame = 0; cat.action && frame < 150; frame++) {
      cat.update(1 / 24, pose);
      phases.add(cat.action?.phase);
      const current = positions();
      for (const [index, point] of current.entries()) {
        assert.ok(point.distanceTo(previous[index]) < width * 0.28, `${style} ${cat.action?.phase} ${point.distanceTo(previous[index]) / width}`);
        if (cat.action?.phase === 'exit' && cat.action.progress < 0.20) {
          assert.ok(Math.abs(point.y - cfg.pawScale[1] * 0.65 * 0.5 * cfg.scaleBoost) < 1e-7);
        }
      }
      previous = current;
    }
    assert.deepEqual([...phases], ['enter', 'hold', 'exit', undefined]);
    assert.equal(cat.action, null);
    assert.equal(cat.sitBlend, 1);
    assert.deepEqual(torsoMesh.morphTargetInfluences, [0, 0]);
    cat.update(0, pose);
    positions().forEach((point, index) => assert.ok(point.distanceTo(previous[index]) < 1e-8));
  }
});

test('licking selects the camera-side paw and holds its dorsal surface just below the mouth', () => {
  const cat = createBothRigs();
  const still = new THREE.Vector3();
  for (const style of ['realistic', 'cute']) {
    cat.setStyle(style);
    const {root, legs, cfg, muzzleGroup} = cat.rigs[style];
    for (const heading of [Math.PI * 0.75, -Math.PI * 0.75]) {
      cat.sitBlend = 1;
      const pose = {position: still, velocity: still, size: 0.5, heading, idle: true};
      cat.update(0, pose);
      assert.equal(cat.startAction('lick'), true);
      const [left, right] = legs;
      const cameraSide = left.hipPivot.getWorldPosition(new THREE.Vector3()).z > right.hipPivot.getWorldPosition(new THREE.Vector3()).z ? left : right;
      assert.equal(cat.action.side, cameraSide.side);
      const support = cameraSide === left ? right : left;
      const [pawWidth, pawHeight, pawLength] = cfg.pawScale;
      const scale = 0.5 * cfg.scaleBoost;
      for (let frame = 0; frame < 48; frame++) {
        cat.update(1 / 24, pose);
        if (cat.action?.phase !== 'hold') continue;
        const lip = muzzleGroup.localToWorld(new THREE.Vector3(2.1 * cameraSide.side, -3.5, -3.55));
        const back = cameraSide.pawPivot.localToWorld(new THREE.Vector3(0, pawHeight * 0.82, -pawLength * 0.82));
        const sole = support.pawPivot.localToWorld(new THREE.Vector3(0, -pawHeight * 0.65, 0));
        assert.ok(Math.abs(sole.y) < 1e-7);
        assert.ok(lip.distanceTo(back) <= pawWidth * 2 * scale * 0.10, `${style} mouth gap ${lip.distanceTo(back)}`);
        assert.ok(root.worldToLocal(back).y < root.worldToLocal(lip).y);
      }
      cat.cancelAction();
    }
  }
});

test('licking makes three tongue strokes, lowers the paw, and finishes in the same seated pose', () => {
  const cat = createBothRigs();
  const still = new THREE.Vector3();
  const pose = {position: still, velocity: still, size: 0.5, heading: 2.35, idle: true};
  for (const style of ['realistic', 'cute']) {
    cat.setStyle(style);
    cat.sitBlend = 1;
    cat.update(0, pose);
    const {legs, tongue} = cat.rigs[style];
    const lifted = legs[0].pawPivot;
    cat.startAction('lick');
    let strokes = 0, visible = false, peakY = -Infinity;
    for (let frame = 0; cat.action && frame < 80; frame++) {
      cat.update(1 / 24, pose);
      if (tongue.visible) {
        assert.equal(cat.action.phase, 'hold');
        peakY = Math.max(peakY, lifted.getWorldPosition(new THREE.Vector3()).y);
        if (!visible) strokes++;
      }
      visible = tongue.visible;
    }
    assert.equal(strokes, 3);
    assert.equal(cat.action, null);
    assert.equal(tongue.visible, false);
    assert.equal(cat.sitBlend, 1);
    const settled = lifted.getWorldPosition(new THREE.Vector3());
    assert.ok(peakY - settled.y > 4);
    cat.update(0, pose);
    assert.ok(lifted.getWorldPosition(new THREE.Vector3()).distanceTo(settled) < 1e-8);
  }
});

test('three idle actions rotate in both styles and the next moving step immediately clears the pose', () => {
  const cat = createBothRigs();
  const still = new THREE.Vector3();
  const pose = {position: still, velocity: still, size: 0.5, heading: 2.35, idle: true, deferMatrixWorld: true};
  const advance = (frames, allowed) => {
    const actions = [];
    for (let index = 0; index < frames; index++) {
      const previous = cat.action;
      cat.update(1 / 24, {...pose, idleActionsAllowed: allowed});
      if (cat.action && cat.action !== previous) actions.push(cat.action.name);
    }
    return actions;
  };
  for (const style of ['realistic', 'cute']) {
    cat.setStyle(style);
    assert.deepEqual(advance(480, false), []);
    assert.deepEqual(advance(1520, true), ['stretch', 'loaf', 'lick']);
    assert.equal(cat.action, null);
    cat.startAction('stretch');
    advance(24, true);
    assert.ok(cat.actionBlend > 0.5);
    assert.deepEqual(advance(1, false), []);
    assert.equal(cat.action, null);
    assert.deepEqual(cat.rigs[style].torsoMesh.morphTargetInfluences, [0, 0]);
    assert.deepEqual(advance(20 * 24, false), []);
    assert.deepEqual(advance(12 * 24, true), []);
  }
});

test('both realistic and cute cat styles produce finite animated geometry and valid viewport bounds', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-640, 640, 360, -360, 0.1, 4000);
  camera.position.set(0, 1180, 1020);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);

  const cat = createCatAppearance(scene);
  assert.equal(cat.root.visible, false);

  const measure = createContentBounds(scene, camera);
  const desktop = {x: 0, y: 0, width: 1280, height: 720};
  const position = new THREE.Vector3(0, 0, 0);
  const velocity = new THREE.Vector3(180, 0, 0);

  for (const style of ['realistic', 'cute']) {
    cat.setStyle(style);
    cat.setActive(true);
    assert.equal(cat.root.visible, true);
    assert.equal(cat.rigs[style].root.visible, true);
    assert.equal(cat.rigs[style === 'cute' ? 'realistic' : 'cute']?.root.visible ?? false, false);

    // Walking frames
    for (let i = 0; i < 20; i++) {
      cat.update(1 / 60, {
        position,
        velocity,
        heading: 0.4,
        angularVelocity: 0.3,
        size: 0.5,
        speed: 1.25,
        sprinting: false,
        gesture: {headYaw: 0.15, headPitch: 0.05},
        motionPose: {pitch: 0.02},
        idle: false,
      });
    }
    const walkBounds = measure(desktop);
    assert(walkBounds.width > 30 && walkBounds.width < 320, `${style} walk width out of range: ${walkBounds.width}`);
    assert(walkBounds.height > 30 && walkBounds.height < 320, `${style} walk height out of range: ${walkBounds.height}`);

    // Sitting / idle transition
    const still = new THREE.Vector3(0, 0, 0);
    for (let i = 0; i < 120; i++) {
      cat.update(1 / 30, {
        position,
        velocity: still,
        heading: 0.4,
        angularVelocity: 0,
        size: 0.5,
        speed: 1.25,
        sprinting: false,
        gesture: {headYaw: -0.2, headPitch: 0.1},
        motionPose: {pitch: 0},
        idle: true,
      });
    }
    assert(cat.sitBlend > 0.7, `${style} cat should settle into sitting pose when idle`);
  }

  cat.setActive(false);
  assert.equal(cat.root.visible, false);
});
