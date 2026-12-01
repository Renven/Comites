import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/assets/three.module.js';
import {createCatAppearance} from '../dist/cat.js';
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

test('whiskers are batched per side under their original head or muzzle joint', () => {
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
    assert.equal(groups.size, 2);
    assert.deepEqual(groups.get(headPivot), [[-1, 2 * cylinderIndices], [1, 2 * cylinderIndices]]);
    const muzzle = [...groups.keys()].find(group => group !== headPivot);
    assert.equal(muzzle.parent, headPivot);
    assert.deepEqual(groups.get(muzzle), [[-1, 6 * cylinderIndices], [1, 6 * cylinderIndices]]);
  }
});

test('toe batches keep each paw joint, its fur attributes, and the original shadow caster', () => {
  const cat = createBothRigs();
  for (const {legs} of Object.values(cat.rigs)) {
    const toeGeometries = new Set();
    for (const {pawPivot} of legs) {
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

test('the chest ruff shares two material batches under the mane pivot', () => {
  const cat = createBothRigs();
  for (const [style, {maneGroup}] of Object.entries(cat.rigs)) {
    const [chest, ...fur] = maneGroup.children;
    const ruff = fur.filter(mesh => !mesh.material.vertexColors);
    assert.equal(chest.castShadow, true);
    assert.equal(ruff.length, 2);
    assert.ok(ruff.every(mesh => !mesh.castShadow));
    assert.notEqual(ruff[0].material, ruff[1].material);
    assert.equal(ruff.reduce((total, mesh) => total + mesh.geometry.index.count, 0), 8 * cat.shared.puffGeo.index.count);
    const clumps = fur.filter(mesh => mesh.material.vertexColors);
    assert.equal(clumps.length, style === 'realistic' ? 1 : 0);
    for (const mesh of clumps) {
      assert.equal(mesh.material.transparent, false);
      assert.equal(mesh.material.depthWrite, true);
      assert.equal(mesh.castShadow, false);
      assert.equal(mesh.receiveShadow, true);
      assert.equal(mesh.geometry.index.count, 16 * 6 * 3);
    }
  }
});

test('the flank fur has one static batch per side of the body', () => {
  const cat = createBothRigs();
  const flankIndices = 2 * cat.shared.sphereGeo.index.count;
  for (const {bodyPivot} of Object.values(cat.rigs)) {
    const batches = bodyPivot.children.filter(mesh => mesh.geometry?.index?.count === flankIndices);
    assert.equal(batches.length, 2);
    for (const [i, mesh] of batches.entries()) {
      assert.equal(mesh.castShadow, false);
      mesh.geometry.computeBoundingBox();
      assert.ok(i === 0 ? mesh.geometry.boundingBox.max.x < 0 : mesh.geometry.boundingBox.min.x > 0);
    }
  }
});

test('the tail tip batches its white fur without joining animated segments', () => {
  const cat = createBothRigs();
  const batchIndices = 2 * cat.shared.sphereGeo.index.count;
  for (const {tailSegments} of Object.values(cat.rigs)) {
    for (const [i, segment] of tailSegments.entries()) {
      if (i > 0) assert.equal(segment.parent, tailSegments[i - 1]);
      const batches = segment.children.filter(mesh => mesh.geometry?.index?.count === batchIndices);
      assert.equal(batches.length, i === tailSegments.length - 1 ? 1 : 0);
      assert.ok(batches.every(mesh => !mesh.castShadow));
    }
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
