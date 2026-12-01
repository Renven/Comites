import * as THREE from './assets/three.module.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;
const UP = V(0, 1, 0);

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function fbm2(x, y) {
  return valueNoise2(x, y) * 0.56
    + valueNoise2(x * 2.03 + 11.7, y * 2.07 - 5.3) * 0.28
    + valueNoise2(x * 4.11 - 3.9, y * 4.05 + 17.1) * 0.16;
}

function makeDataTexture(data, width, height, isColor = true) {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Exact Three.js r170 SphereGeometry UV -> unit sphere (nx, ny, nz):
// u=0.75,v=0.5 -> (0,0,-1) front; u=0.25,v=0.5 -> (0,0,+1) back; v=1 -> (0,+1,0) top.
function sphereDirFromUV(u, v) {
  const phi = u * TAU;
  const theta = (1 - v) * Math.PI;
  const st = Math.sin(theta);
  return {
    nx: -Math.cos(phi) * st,
    ny: Math.cos(theta),
    nz: Math.sin(phi) * st,
  };
}

// Deep, velvety dark brown-black tabby coat (calibrated for Comites's bright studio lighting!).
// Matches the rich charcoal-black dorsal saddle & warm dark-umber flank tabby in photos 160533 & 160438.
function sampleTabbyColor(nx, ny, nz, fineStrand, warmBoost = 0) {
  const warp = fbm2(nx * 4.2 + 3.2, nz * 4.2 - 2.1) * 0.85;
  const bandCoord = nz * 10.5 + Math.abs(nx) * 3.8 + warp * 3.8;
  const rib = Math.sin(bandCoord * Math.PI);
  const dorsal = smoothstep(0.50, 0.0, Math.abs(nx)) * smoothstep(-0.08, 0.65, ny);
  const stripe = clamp(smoothstep(-0.22, 0.45, rib) * 0.65 + dorsal * 0.52, 0, 1);

  // Rich dark espresso-umber agouti base with deep charcoal-black tabby bands
  const baseR = lerp(66 + warmBoost * 24, 15, stripe);
  const baseG = lerp(52 + warmBoost * 17, 13, stripe);
  const baseB = lerp(37 + warmBoost * 9, 11, stripe);

  const tick = 0.84 + fineStrand * 0.34;
  return [
    clamp(baseR * tick, 8, 220),
    clamp(baseG * tick, 7, 215),
    clamp(baseB * tick, 6, 210),
  ];
}

function sampleWhiteFur(ny, fineStrand) {
  const shade = 0.94 + smoothstep(-0.9, 0.5, ny) * 0.05 + (fineStrand - 0.5) * 0.06;
  return [
    clamp(246 * shade, 205, 255),
    clamp(244 * shade, 202, 255),
    clamp(239 * shade, 196, 252),
  ];
}

// Soft anisotropic fur normal & matte roughness maps.
function makeFurDetailMaps() {
  const w = 256, h = 256;
  const normal = new Uint8Array(w * h * 4);
  const rough = new Uint8Array(w * h * 4);
  const heights = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const strand = valueNoise2(x * 0.85, y * 0.16) * 0.65
        + valueNoise2(x * 2.1 + 19, y * 0.36 - 7) * 0.35;
      heights[y * w + x] = strand;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x, p = idx * 4;
      const dx = (heights[y * w + ((x + 1) % w)] - heights[y * w + ((x + w - 1) % w)]) * 0.85;
      const dy = (heights[((y + 1) % h) * w + x] - heights[((y + h - 1) % h) * w + x]) * 0.55;
      const inv = 1 / Math.hypot(dx, dy, 1);
      normal[p] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      normal[p + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      normal[p + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normal[p + 3] = 255;

      const r = Math.round(224 + heights[idx] * 26);
      rough[p] = rough[p + 1] = rough[p + 2] = clamp(r, 200, 252);
      rough[p + 3] = 255;
    }
  }
  const normalMap = makeDataTexture(normal, w, h, false);
  const roughnessMap = makeDataTexture(rough, w, h, false);
  normalMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  return {normalMap, roughnessMap};
}

// Painted head texture: crisp symmetrical inverted-V snowy-white face blaze,
// dark brown-black tabby crown & M forehead stripes, warm tabby cheeks, white throat.
function makeHeadAlbedoTexture(isCute) {
  const w = 512, h = 256;
  const data = new Uint8Array(w * h * 4);
  for (let iy = 0; iy < h; iy++) {
    const v = (iy + 0.5) / h;
    for (let ix = 0; ix < w; ix++) {
      const u = (ix + 0.5) / w;
      const {nx, ny, nz} = sphereDirFromUV(u, v);
      const ax = Math.abs(nx);

      const furGrain = isCute
        ? valueNoise2(u * 160 + ny * 6, v * 40 + ax * 8) * 0.65 + valueNoise2(u * 320, v * 84) * 0.35
        : valueNoise2(nx * 95 + nz * 21, ny * 20 + nz * 5) * 0.65 + valueNoise2(nx * 163, ny * 36 + nz * 14) * 0.35;
      const edgeJitter = (fbm2(nx * 14 + 5.1, ny * 14 - 3.3) - 0.5) * 0.065
        + (furGrain - 0.5) * 0.035;

      // Iconic inverted-V white face blaze (photos 160503 & 160539)
      const frontFactor = smoothstep(0.10, -0.30, nz);
      let blazeHalfWidth = 0;
      if (ny > 0.06) {
        // Sharp crisp white peak rising between the eyes up to forehead center
        const t = clamp((0.52 - ny) / 0.46, 0, 1);
        blazeHalfWidth = isCute ? Math.pow(t, 1.55) * 0.25 : Math.pow(t, 0.82) * 0.22;
      } else {
        // Flare gracefully below the eyes across nose bridge, whisker pads & cheeks
        const t = clamp((0.06 - ny) / 0.44, 0, 1);
        blazeHalfWidth = (isCute ? 0.25 : 0.22) + Math.pow(t, 0.72) * 0.68;
      }
      const blazeAxis = isCute ? ax : Math.abs(nx - 0.042 * smoothstep(0.12, 0.48, ny));
      const blazeTip = isCute ? 1 : smoothstep(0.54, 0.43, ny + edgeJitter * 0.8);
      const inBlaze = smoothstep(blazeHalfWidth + 0.048, blazeHalfWidth - 0.040, blazeAxis + edgeJitter) * frontFactor * blazeTip;
      const inThroat = smoothstep(-0.24, -0.48, ny + edgeJitter * 0.6) * smoothstep(0.55, -0.05, nz);
      const whiteMask = clamp(Math.max(inBlaze, inThroat), 0, 1);

      // Dark brown-black tabby crown, forehead M-stripes, warm tabby cheek framing
      const mFreq = Math.cos(ax * 28 + Math.sin(ny * 7) * 0.85);
      const foreheadStripes = smoothstep(0.22, 0.85, mFreq) * smoothstep(0.08, 0.44, ny) * smoothstep(0.22, -0.55, nz);
      const cheekWarm = smoothstep(0.18, 0.68, ax) * smoothstep(-0.30, 0.32, ny) * smoothstep(0.45, -0.45, nz);
      const mascara = Math.exp(-Math.pow((ny + 0.05 - ax * 0.14) * 11, 2)) * smoothstep(0.26, 0.58, ax) * frontFactor;

      let [tr, tg, tb] = sampleTabbyColor(nx, ny, nz, furGrain, cheekWarm * 0.85);
      const darkCap = clamp(foreheadStripes * 0.55 + mascara * 0.48 + smoothstep(0.44, 0.85, ny) * 0.38, 0, 0.76);
      tr = lerp(tr, 13, darkCap);
      tg = lerp(tg, 11, darkCap);
      tb = lerp(tb, 10, darkCap);
      if (!isCute) {
        const band = ax - ny * 0.16 - (furGrain - 0.5) * 0.035;
        const innerBrow = Math.exp(-Math.pow((band - 0.085) * 21, 2));
        const outerBrow = Math.exp(-Math.pow((band - 0.235) * 15, 2));
        const stripes = Math.max(innerBrow, outerBrow);
        const browMask = frontFactor * smoothstep(0.23, 0.43, ny) * smoothstep(0.85, 0.64, ny) * smoothstep(0.53, 0.36, ax);
        tr = lerp(tr, lerp(112, 14, stripes), browMask * 0.76);
        tg = lerp(tg, lerp(94, 12, stripes), browMask * 0.76);
        tb = lerp(tb, lerp(70, 10, stripes), browMask * 0.76);
      }

      // Soft warm cream-tan eyebrow highlight right above each eye (photo 160539)
      const brow = Math.exp(-(Math.pow((ax - 0.32) * 7.5, 2) + Math.pow((ny - 0.29) * 10, 2))) * frontFactor;
      tr = lerp(tr, 132, brow * 0.40);
      tg = lerp(tg, 114, brow * 0.40);
      tb = lerp(tb, 88, brow * 0.38);

      const [wr, wg, wb] = sampleWhiteFur(ny, furGrain);
      let r = lerp(tr, wr, whiteMask);
      let g = lerp(tg, wg, whiteMask);
      let b = lerp(tb, wb, whiteMask);

      if (isCute) {
        const blush = Math.exp(-(Math.pow((ax - 0.42) * 6.8, 2) + Math.pow((ny + 0.16) * 8.5, 2))) * frontFactor * whiteMask;
        r = lerp(r, 248, blush * 0.22);
        g = lerp(g, 178, blush * 0.22);
        b = lerp(b, 186, blush * 0.22);
      } else {
        const underChin = smoothstep(-0.36, -0.76, ny) * smoothstep(0.52, -0.18, nz);
        const earRoot = Math.exp(-Math.pow((ax - 0.53) * 8, 2) - Math.pow((ny - 0.71) * 9, 2) - Math.pow(nz * 3.0, 2));
        const contact = 1 - underChin * 0.09 - earRoot * 0.13;
        r *= contact;
        g *= contact;
        b *= contact;
      }

      const p = (iy * w + ix) * 4;
      data[p] = clamp(Math.round(r), 0, 255);
      data[p + 1] = clamp(Math.round(g), 0, 255);
      data[p + 2] = clamp(Math.round(b), 0, 255);
      data[p + 3] = 255;
    }
  }
  return makeDataTexture(data, w, h, true);
}

// Painted torso texture: rich dark charcoal-brown tabby dorsal blanket with warm flank ticking,
// pure snowy-white chest bib, white belly, and the signature white flank bay (160438, 160515, 160533).
function makeTorsoAlbedoTexture() {
  const w = 512, h = 256;
  const data = new Uint8Array(w * h * 4);
  for (let iy = 0; iy < h; iy++) {
    const v = (iy + 0.5) / h;
    for (let ix = 0; ix < w; ix++) {
      const u = (ix + 0.5) / w;
      const {nx, ny, nz} = sphereDirFromUV(u, v);
      const ax = Math.abs(nx);

      const furGrain = valueNoise2(nx * 75 + ny * 46, nz * 23 + ny * 3) * 0.65
        + valueNoise2(nx * 152 - ny * 39, nz * 46) * 0.35;
      const edgeJitter = (fbm2(nx * 9.0 + 2.3, nz * 9.0 - 4.7) - 0.5) * 0.14
        + (furGrain - 0.5) * 0.05;

      // Snow-white lower flanks + iconic mid-flank white bay rising into dark tabby saddle
      const baseWhiteHeight = -0.10;
      const flankBay = Math.exp(-Math.pow((nz + 0.04) * 3.0, 2)) * smoothstep(0.26, 0.82, ax) * 0.36;
      const rearWhite = Math.exp(-Math.pow((nz - 0.54) * 3.4, 2)) * smoothstep(0.30, 0.82, ax) * 0.18;
      const chestWhite = smoothstep(-0.30, -0.68, nz + edgeJitter * 0.5) * smoothstep(0.55, -0.05, ny);

      const sideCutoff = baseWhiteHeight + flankBay + rearWhite;
      const sideWhite = smoothstep(sideCutoff + 0.075, sideCutoff - 0.075, ny + edgeJitter);
      const whiteMask = clamp(Math.max(sideWhite, chestWhite), 0, 1);

      const warmEdge = smoothstep(0.28, 0.80, ax) * smoothstep(-0.15, 0.55, ny);
      const [tr, tg, tb] = sampleTabbyColor(nx, ny, nz, furGrain, warmEdge * 0.90);
      const [wr, wg, wb] = sampleWhiteFur(ny, furGrain);
      const contact = 1 - smoothstep(-0.35, -0.93, ny) * 0.10;

      const p = (iy * w + ix) * 4;
      data[p] = clamp(Math.round(lerp(tr, wr, whiteMask) * contact), 0, 255);
      data[p + 1] = clamp(Math.round(lerp(tg, wg, whiteMask) * contact), 0, 255);
      data[p + 2] = clamp(Math.round(lerp(tb, wb, whiteMask) * contact), 0, 255);
      data[p + 3] = 255;
    }
  }
  return makeDataTexture(data, w, h, true);
}

// Luminous olive/sage-green cat iris texture (matching close-up photo 160539!).
function makeCatEyeTexture(isCute) {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let iy = 0; iy < n; iy++) {
    const y = ((iy + 0.5) / n) * 2 - 1;
    for (let ix = 0; ix < n; ix++) {
      const x = ((ix + 0.5) / n) * 2 - 1;
      const r = Math.hypot(x, y);
      const angle = Math.atan2(y, x);

      let cr, cg, cb;
      if (r < 0.89) {
        const fiber = Math.sin(angle * 30 + valueNoise2(x * 8, y * 8) * 3.2) * 0.5 + 0.5;
        const innerGlow = smoothstep(0.68, 0.22, r);
        const outerLimbus = smoothstep(0.70, 0.89, r);
        const topShadow = smoothstep(0.28, 0.92, y) * 0.22;

        // Luminous warm sage-olive green (vivid and clear even at desktop scale!)
        cr = lerp(isCute ? 164 : 126, isCute ? 212 : 164, innerGlow) + (fiber - 0.5) * 26;
        cg = lerp(isCute ? 186 : 138, isCute ? 224 : 179, innerGlow) + (fiber - 0.5) * 24;
        cb = lerp(isCute ? 104 : 81, isCute ? 134 : 112, innerGlow) + (fiber - 0.5) * 16;

        // Subtle forest-green limbal ring
        cr = lerp(cr, 56, outerLimbus * 0.68);
        cg = lerp(cg, 68, outerLimbus * 0.68);
        cb = lerp(cb, 42, outerLimbus * 0.68);

        cr *= 1 - topShadow;
        cg *= 1 - topShadow;
        cb *= 1 - topShadow;

      } else {
        // Sleek dark eyeliner border
        cr = 15; cg = 13; cb = 12;
      }

      const primary = 1 - smoothstep(0.55, 1, Math.hypot(x + 0.24, y - 0.21) / (isCute ? 0.15 : 0.105));
      const secondary = 0.64 * (1 - smoothstep(0.40, 1, Math.hypot(x - 0.25, y + 0.23) / 0.055));
      const glint = Math.max(primary, secondary);
      const p = (iy * n + ix) * 4;
      data[p] = clamp(Math.round(lerp(cr, 255, glint)), 0, 255);
      data[p + 1] = clamp(Math.round(lerp(cg, 255, glint)), 0, 255);
      data[p + 2] = clamp(Math.round(lerp(cb, 248, glint)), 0, 255);
      // The eye is opaque. Alpha marks the painted highlights that can cross the pupil.
      data[p + 3] = Math.round(glint * 255);
    }
  }
  return makeDataTexture(data, n, n, true);
}

// Soft rounded plush fur puff (smooth teardrop pillow — NEVER spiky!).
function makePlushPuffGeometry() {
  const geo = new THREE.SphereGeometry(1, 14, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Gently taper toward +Y tip while staying softly rounded and cloud-like
    const t = (y + 1) * 0.5; // 0..1
    const taper = lerp(1.06, 0.58, Math.pow(t, 1.4));
    pos.setXYZ(i, x * taper, y * 1.15, z * taper * 0.78);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

// Delicate soft translucent longhair wisps (same technique as organic.js setae, tuned for silky cat fur!).
function addSilkyFurWisps(parent, specs, seed, opacity = 0.52) {
  const rng = randomSource(seed);
  const vertices = [];
  const colors = [];
  const color = new THREE.Color();
  const dir = V(), side = V(), tip = V(), a = V(), b = V();

  for (const spec of specs) {
    const {count, center, radii, flow, lengthRange, width, colorA, colorB, maskFn, skip} = spec;
    const cA = new THREE.Color(colorA), cB = new THREE.Color(colorB || colorA);
    for (let i = 0; i < count; i++) {
      const z = rng() * 2 - 1;
      const az = rng() * TAU;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      const ux = Math.cos(az) * r, uy = Math.sin(az) * r, uz = z;
      if (maskFn && !maskFn(ux, uy, uz)) continue;
      const lengthNoise = rng(), widthNoise = rng(), colorNoise = rng();
      if (skip) continue; // Preserve the coat pattern of the remaining wisps.

      const root = V(center[0] + ux * radii[0], center[1] + uy * radii[1], center[2] + uz * radii[2]);
      const normal = V(ux / radii[0], uy / radii[1], uz / radii[2]).normalize();
      dir.set(flow[0], flow[1], flow[2]).addScaledVector(normal, 0.42).normalize();
      const len = lerp(lengthRange[0], lengthRange[1], lengthNoise);
      side.crossVectors(dir, normal);
      if (side.lengthSq() < 0.01) side.set(1, 0, 0);
      side.normalize().multiplyScalar(width * (0.75 + widthNoise * 0.5));

      a.copy(root).add(side);
      b.copy(root).sub(side);
      tip.copy(root).addScaledVector(dir, len);
      vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, tip.x, tip.y, tip.z);

      color.copy(cA).lerp(cB, colorNoise);
      // Root matches coat, tip softly lightens like backlit long cat fur!
      colors.push(
        color.r, color.g, color.b,
        color.r, color.g, color.b,
        Math.min(1, color.r * 1.15), Math.min(1, color.g * 1.15), Math.min(1, color.b * 1.15),
      );
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

// Sculpted plush triangular feline ear (broad natural base, soft cupped front, gentle rounded tip).
function makeEarGeometry(isCute) {
  const geo = new THREE.ConeGeometry(1, 1.9, 18, 8);
  geo.translate(0, 0.95, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = clamp(y / 1.9, 0, 1);
    // Broad plush feline base tapering gently to soft rounded tip
    const baseBroad = 1.18 - 0.14 * t;
    const tipSoft = Math.pow(t, 2.4) * (isCute ? 0.34 : 0.16);
    x *= baseBroad * (isCute ? 1.12 : 1.0) + tipSoft * Math.sign(x);
    z *= 0.62;
    if (z < 0) z *= 0.48; // Gentle concave front opening
    // Softly round off the apex so it never looks needle-sharp
    if (t > 0.80) {
      const over = (t - 0.80) / 0.20;
      y = 1.9 * (0.80 + over * (isCute ? 0.11 : 0.15));
    }
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function makeDeformedSphere(segW, segH, deform) {
  const geo = new THREE.SphereGeometry(1, segW, segH);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const p = deform(pos.getX(i), pos.getY(i), pos.getZ(i));
    pos.setXYZ(i, p[0], p[1], p[2]);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

// Front-facing (-Z) eyeball geometry with distortion-free planar iris UVs.
function makeEyeBallGeometry() {
  const geo = new THREE.SphereGeometry(1, 24, 18);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (z <= 0.18) {
      uv.setXY(i, clamp(x * 0.50 + 0.5, 0.01, 0.99), clamp(y * 0.50 + 0.5, 0.01, 0.99));
    } else {
      uv.setXY(i, 0.02, 0.02);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function makeCapsuleLimbGeometry(rTop, rBot, length) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, length, 16, 4);
  geo.translate(0, -length * 0.5, 0);
  return geo;
}

// Two initial styles of the user's long-haired tabby & white cat, scaled ~1.22x for great presence at default 0.50x!
const STYLE_CONFIG = {
  realistic: {
    scaleBoost: 1.24,
    torsoScale: [24.5, 22.0, 42.5],
    torsoY: 42,
    headOrigin: [0, 18.5, -35.5],
    headScale: [19.8, 17.8, 19.6],
    muzzleZ: -16.8,
    muzzleScale: [7.6, 5.6, 6.8],
    eyePos: [7.4, 3.8, -16.4],
    eyeRadius: 5.0,
    eyeScaleY: 0.94,
    earPos: [10.4, 12.2, -1.0],
    earScale: [7.8, 9.6, 6.2],
    earTiltZ: 0.24,
    legUpperLen: 21,
    legLowerLen: 20,
    frontHip: [12.5, -7, -23],
    rearHip: [13.8, -5, 24],
    legRadiusTop: 7.8,
    legRadiusMid: 5.8,
    legRadiusBot: 4.7,
    pawScale: [5.8, 3.6, 7.4],
    tailBase: [0, 10, 36],
    tailSegLen: 11.2,
    tailPlumeRadius: [10.5, 14.5, 17.0, 18.0, 17.4, 15.2, 11.8],
    tailRestLift: 0.44,
    tailWalkLift: 0.54,
    sitDropY: 14.5,
    sitPitch: 0.40,
    bounceAmp: 2.2,
    strideScale: 1.0,
    isCute: false,
  },
  cute: {
    scaleBoost: 1.26,
    torsoScale: [28.0, 25.0, 34.0],
    torsoY: 36,
    headOrigin: [0, 17.0, -26.5],
    headScale: [25.6, 23.0, 22.4],
    muzzleZ: -18.5,
    muzzleScale: [7.8, 5.4, 5.2],
    eyePos: [9.4, 3.2, -19.0],
    eyeRadius: 6.6,
    eyeScaleY: 1.0,
    earPos: [13.2, 15.4, -0.8],
    earScale: [9.2, 9.4, 6.8],
    earTiltZ: 0.34,
    legUpperLen: 16.5,
    legLowerLen: 15.5,
    frontHip: [14.2, -9, -17.5],
    rearHip: [15.0, -8, 17.5],
    legRadiusTop: 9.0,
    legRadiusMid: 7.4,
    legRadiusBot: 6.4,
    pawScale: [7.2, 4.4, 7.8],
    tailBase: [0, 9, 28],
    tailSegLen: 10.6,
    tailPlumeRadius: [11.8, 16.2, 19.0, 20.0, 19.2, 16.4, 12.6],
    tailRestLift: 0.50,
    tailWalkLift: 0.60,
    sitDropY: 11.5,
    sitPitch: 0.34,
    bounceAmp: 3.6,
    strideScale: 0.85,
    isCute: true,
  },
};

function mergeGeometryCopies(geometry, transforms, keepSurface = false) {
  const {position: basePositions, normal: baseNormals, uv: baseUvs} = geometry.attributes;
  const baseIndices = geometry.index.array;
  const vertexCount = transforms.length * basePositions.count;
  const positions = new Float32Array(vertexCount * 3);
  const indices = new Uint16Array(transforms.length * baseIndices.length);
  const normals = keepSurface ? new Float32Array(vertexCount * 3) : null;
  const uvs = keepSurface ? new Float32Array(vertexCount * 2) : null;
  const normalMatrix = keepSurface ? new THREE.Matrix3() : null;
  const vertex = V();

  for (const [copy, transform] of transforms.entries()) {
    const vertexOffset = copy * basePositions.count;
    const indexOffset = copy * baseIndices.length;
    if (keepSurface) {
      normalMatrix.getNormalMatrix(transform);
      uvs.set(baseUvs.array, vertexOffset * 2);
    }
    for (let i = 0; i < basePositions.count; i++) {
      const offset = (vertexOffset + i) * 3;
      vertex.fromBufferAttribute(basePositions, i).applyMatrix4(transform).toArray(positions, offset);
      if (keepSurface) vertex.fromBufferAttribute(baseNormals, i).applyNormalMatrix(normalMatrix).toArray(normals, offset);
    }
    for (let i = 0; i < baseIndices.length; i++) indices[indexOffset + i] = vertexOffset + baseIndices[i];
  }

  const batch = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(positions, 3))
    .setIndex(new THREE.BufferAttribute(indices, 1));
  if (keepSurface) {
    batch.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    batch.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  return batch;
}

function softenRuffNormals(geometry, chest) {
  const {position, normal} = geometry.attributes;
  const local = V(), envelope = V();
  const {x, y, z} = chest.position;
  const sx = chest.scale.x ** 2, sy = chest.scale.y ** 2, sz = chest.scale.z ** 2;
  for (let i = 0; i < normal.count; i++) {
    envelope.set((position.getX(i) - x) / sx, (position.getY(i) - y) / sy, (position.getZ(i) - z) / sz).normalize();
    local.fromBufferAttribute(normal, i).lerp(envelope, 0.72).normalize();
    normal.setXYZ(i, local.x, local.y, local.z);
  }
}

function makeChestClumpGeometry(chest) {
  const positions = [], normals = [], colors = [], indices = [];
  const cream = new THREE.Color('#f5f3ee');
  const rng = randomSource(91827);
  const normal = V();
  const shade = [0.86, 0.93, 0.96, 0.93, 1];
  for (const drop of [0.43, 0.69]) {
    for (let i = 0; i < 8; i++) {
      const angle = lerp(-1.28, 1.28, (i + (drop < 0.5 ? 0 : 0.5)) / 7.5) + (rng() - 0.5) * 0.22;
      const x = Math.sin(angle), z = -Math.cos(angle);
      const envelope = V(x, -drop * 0.65, z).normalize();
      const side = V(-z, 0, x);
      const surface = Math.sqrt(1 - drop * drop) * 0.96;
      const root = chest.position.clone().add(V(x * chest.scale.x * surface, -drop * chest.scale.y, z * chest.scale.z * surface));
      const tip = root.clone().add(V(-x * 3.1 + (rng() - 0.5) * 2, -lerp(5, 11, rng()), 1.8));
      const mid = root.clone().lerp(tip, 0.37).addScaledVector(envelope, lerp(1.4, 2.3, rng()));
      const width = lerp(1.3, 2.6, rng());
      const points = [root, mid.clone().addScaledVector(side, -width), mid.clone().addScaledVector(envelope, width * 0.55),
        mid.clone().addScaledVector(side, width), tip];
      const offset = positions.length / 3;
      for (const [j, point] of points.entries()) {
        point.toArray(positions, positions.length);
        normal.copy(point).sub(chest.position).divide(chest.scale).divide(chest.scale).normalize();
        normal.addScaledVector(side, j === 1 ? -0.16 : j === 3 ? 0.16 : 0).normalize().toArray(normals, normals.length);
        colors.push(cream.r * shade[j], cream.g * shade[j], cream.b * shade[j]);
      }
      for (const [a, b] of [[1, 2], [2, 3], [3, 1]]) indices.push(offset, offset + b, offset + a, offset + 4, offset + a, offset + b);
    }
  }
  return new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
    .setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    .setIndex(indices);
}

function makeWhiskerGeometry(cylinder, whiskers) {
  const center = V(), scale = V();
  const rotation = new THREE.Quaternion();
  const transforms = whiskers.map(({start, direction, radius, length}) => {
    center.copy(start).addScaledVector(direction, length * 0.5);
    rotation.setFromUnitVectors(UP, direction);
    return new THREE.Matrix4().compose(center, rotation, scale.set(radius, length, radius));
  });
  return mergeGeometryCopies(cylinder, transforms);
}

function createCatRig(styleName, shared) {
  const cfg = STYLE_CONFIG[styleName];
  const rng = randomSource(styleName === 'cute' ? 739211 : 481927);
  const rigRoot = new THREE.Group();
  rigRoot.name = `cat-rig-${styleName}`;
  rigRoot.scale.setScalar(cfg.scaleBoost);

  const addMesh = (parent, geo, mat, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Soft velvety matte fur materials calibrated for bright studio lighting
  const furDetail = shared.furDetail;
  const headMat = new THREE.MeshPhysicalMaterial({
    map: makeHeadAlbedoTexture(cfg.isCute),
    normalMap: furDetail.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.20),
    roughnessMap: furDetail.roughnessMap,
    roughness: 0.96,
    metalness: 0,
    sheen: 0.35,
    sheenColor: new THREE.Color('#cfc3b2'),
    sheenRoughness: 0.85,
  });
  const torsoMat = new THREE.MeshPhysicalMaterial({
    map: shared.torsoMap,
    normalMap: furDetail.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.24),
    roughnessMap: furDetail.roughnessMap,
    roughness: 0.96,
    metalness: 0,
    sheen: 0.32,
    sheenColor: new THREE.Color('#c8baa8'),
    sheenRoughness: 0.85,
  });
  const whiteFurMat = new THREE.MeshPhysicalMaterial({
    color: '#f5f3ee',
    normalMap: furDetail.normalMap,
    normalScale: new THREE.Vector2(0.20, 0.18),
    roughness: 0.95,
    metalness: 0,
    sheen: 0.45,
    sheenColor: new THREE.Color('#ffffff'),
    sheenRoughness: 0.80,
  });
  const creamFurMat = new THREE.MeshPhysicalMaterial({
    color: '#eae4d9',
    normalMap: furDetail.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.16),
    roughness: 0.95,
    metalness: 0,
    sheen: 0.40,
    sheenColor: new THREE.Color('#fff8ee'),
    sheenRoughness: 0.82,
  });
  const darkTabbyMat = new THREE.MeshPhysicalMaterial({
    color: '#1b1612',
    normalMap: furDetail.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.20),
    roughness: 0.96,
    metalness: 0,
    sheen: 0.26,
    sheenColor: new THREE.Color('#5c4b39'),
    sheenRoughness: 0.86,
  });
  const warmTabbyMat = new THREE.MeshPhysicalMaterial({
    color: '#3e3124',
    normalMap: furDetail.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.20),
    roughness: 0.96,
    metalness: 0,
    sheen: 0.28,
    sheenColor: new THREE.Color('#78634a'),
    sheenRoughness: 0.84,
  });
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: '#b89484',
    roughness: 0.92,
    metalness: 0,
  });
  const noseMat = new THREE.MeshPhysicalMaterial({
    color: '#eb9ea6',
    roughness: 0.38,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.30,
  });
  const noseLineMat = new THREE.MeshStandardMaterial({
    color: '#9e666e',
    roughness: 0.68,
  });
  const pawPadMat = new THREE.MeshStandardMaterial({
    color: '#e09fa8',
    roughness: 0.64,
  });
  const eyelinerMat = new THREE.MeshStandardMaterial({
    color: '#12100e',
    roughness: 0.55,
  });
  const eyeTex = makeCatEyeTexture(cfg.isCute);
  const restingPupil = new THREE.Vector2(cfg.isCute ? 0.34 : 0.21, cfg.isCute ? 0.44 : 0.49);
  const pupilAxes = {value: restingPupil.clone()};
  const eyeMat = new THREE.MeshPhysicalMaterial({
    map: eyeTex,
    emissiveMap: eyeTex,
    emissive: new THREE.Color('#5a6636'),
    emissiveIntensity: 0.38,
    roughness: 0.08,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.48,
  });
  eyeMat.onBeforeCompile = shader => {
    shader.uniforms.catPupilAxes = pupilAxes;
    shader.fragmentShader = `uniform vec2 catPupilAxes;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 catEyePoint = (vMapUv * 2.0 - 1.0) / catPupilAxes;
        float catIris = max(smoothstep(0.9025, 1.1449, dot(catEyePoint, catEyePoint)), sampledDiffuseColor.a);
        diffuseColor.rgb = mix(vec3(0.0024, 0.0027, 0.0030), diffuseColor.rgb, catIris);
        diffuseColor.a = 1.0;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance *= catIris;');
  };
  const whiskerMat = new THREE.MeshBasicMaterial({
    color: '#fbf9f5',
    transparent: true,
    opacity: 0.85,
  });

  // ── Body Pivot ──
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, cfg.torsoY, 0);
  rigRoot.add(bodyPivot);

  // Sculpted plush feline torso
  const torsoGeo = makeDeformedSphere(52, 38, (x, y, z) => {
    const chestFull = smoothstep(0.1, -0.8, z) * (cfg.isCute ? 0.12 : 0.08);
    const rumpFull = smoothstep(0.0, 0.85, z) * (cfg.isCute ? 0.15 : 0.11);
    const waist = 1 - Math.exp(-Math.pow((z + 0.05) * 2.4, 2)) * (cfg.isCute ? 0.02 : 0.06);
    const flatBelly = y < 0 ? 0.90 : 1.0;
    const spineArch = Math.max(0, y) * Math.exp(-Math.pow((z - 0.12) * 2.0, 2)) * 0.05;
    return [
      x * (1 + chestFull + rumpFull) * waist,
      y * flatBelly + spineArch,
      z,
    ];
  });
  const torsoMesh = addMesh(bodyPivot, torsoGeo, torsoMat);
  torsoMesh.scale.set(...cfg.torsoScale);

  // ── Soft Cloud-Like Snow-White Lion's Mane / Chest Ruff (NO spiky cones!) ──
  const maneGroup = new THREE.Group();
  bodyPivot.add(maneGroup);

  // Layered overlapping plush white chest pillows creating that iconic luxurious bib (photo 160503!)
  const chestCore = addMesh(maneGroup, shared.sphereGeo, whiteFurMat);
  chestCore.position.set(0, cfg.isCute ? -2.5 : -1.5, cfg.isCute ? -22 : -30);
  chestCore.scale.set(cfg.isCute ? 24 : 20, cfg.isCute ? 20 : 18.5, cfg.isCute ? 17 : 17);

  // Soft billowing mane ruff scallops hugging the neck & cascading down the chest
  const ruffPuffs = [
    [0, -10, -cfg.torsoScale[2] * 0.82, 15.5, 13.5, 11.5],
    [-11, -5, -cfg.torsoScale[2] * 0.72, 13.5, 13.0, 11.5],
    [11, -5, -cfg.torsoScale[2] * 0.72, 13.5, 13.0, 11.5],
    [-16, 1, -cfg.torsoScale[2] * 0.56, 11.5, 11.0, 10.5],
    [16, 1, -cfg.torsoScale[2] * 0.56, 11.5, 11.0, 10.5],
    [0, -15, -cfg.torsoScale[2] * 0.76, 12.5, 10.5, 9.5],
    [-9, -13, -cfg.torsoScale[2] * 0.68, 10.5, 10.0, 9.0],
    [9, -13, -cfg.torsoScale[2] * 0.68, 10.5, 10.0, 9.0],
  ];
  const whitePuffs = [], creamPuffs = [];
  const puffScale = (cfg.isCute ? 1.12 : 1.0) * 0.82;
  for (const [i, [px, py, pz, sx, sy, sz]] of ruffPuffs.entries()) {
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI * 0.85, px * 0.03, -px * 0.02));
    const batch = i % 3 === 0 ? creamPuffs : whitePuffs;
    batch.push(new THREE.Matrix4().compose(V(px, py, pz), rotation, V(sx * puffScale, sy * puffScale, sz * puffScale)));
  }
  for (const [puffs, material] of [[creamPuffs, creamFurMat], [whitePuffs, whiteFurMat]]) {
    const geometry = mergeGeometryCopies(shared.puffGeo, puffs, true);
    if (!cfg.isCute) softenRuffNormals(geometry, chestCore);
    addMesh(maneGroup, geometry, material, false);
  }
  if (!cfg.isCute) {
    const material = new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.95, envMapIntensity: 0});
    addMesh(maneGroup, makeChestClumpGeometry(chestCore), material, false);
  }

  // Soft plush white lower-flank cloud skirt so the cat looks genuinely fluffy from overhead (photo 160533!)
  for (const side of [-1, 1]) {
    const flankTransforms = [
      new THREE.Matrix4().makeScale(11.5, 10.5, 18.0).setPosition(side * (cfg.torsoScale[0] * 0.74), -7, -4),
      new THREE.Matrix4().makeScale(12.5, 11.5, 16.5).setPosition(side * (cfg.torsoScale[0] * 0.72), -6, 18),
    ];
    addMesh(bodyPivot, mergeGeometryCopies(shared.sphereGeo, flankTransforms, true), whiteFurMat, false);
  }

  // Delicate silky hair wisps along torso, mane & flanks (soft translucent longhair halo!)
  addSilkyFurWisps(bodyPivot, [
    {
      count: 240,
      skip: !cfg.isCute,
      center: [0, -5, -cfg.torsoScale[2] * 0.72],
      radii: [cfg.torsoScale[0] * 0.82, 16, 15],
      flow: [0, -0.78, -0.35],
      lengthRange: [5.5, 11.0],
      width: 1.5,
      colorA: '#faf8f4',
      colorB: '#e8e2d8',
      maskFn: (ux, uy, uz) => uz < 0.3 && uy < 0.65,
    },
    {
      count: 260,
      center: [0, 2, 4],
      radii: [cfg.torsoScale[0] * 0.96, cfg.torsoScale[1] * 0.94, cfg.torsoScale[2] * 0.92],
      flow: [0, -0.18, 0.92],
      lengthRange: [4.5, 9.5],
      width: 1.35,
      colorA: '#221c16',
      colorB: '#524231',
      maskFn: (ux, uy, uz) => uy > -0.05 && uz > -0.55,
    },
    {
      count: 160,
      center: [0, -6, 6],
      radii: [cfg.torsoScale[0] * 0.98, cfg.torsoScale[1] * 0.78, cfg.torsoScale[2] * 0.85],
      flow: [0, -0.45, 0.78],
      lengthRange: [5.0, 10.0],
      width: 1.45,
      colorA: '#f7f5f0',
      colorB: '#e6e0d6',
      maskFn: (ux, uy) => uy < 0.05 && Math.abs(ux) > 0.35,
    },
  ], styleName === 'cute' ? 19283 : 91827, 0.56);

  // Soft white neck fluff connecting torso and head
  const neckBridge = addMesh(bodyPivot, shared.sphereGeo, whiteFurMat);
  neckBridge.position.set(0, cfg.headOrigin[1] * 0.52, cfg.headOrigin[2] * 0.74);
  neckBridge.scale.set(
    cfg.isCute ? 19.5 : 15.5,
    cfg.isCute ? 16.5 : 15.0,
    cfg.isCute ? 15.0 : 14.0,
  );

  // ── Head Group ──
  const headPivot = new THREE.Group();
  headPivot.position.set(...cfg.headOrigin);
  bodyPivot.add(headPivot);

  // Sculpted feline skull (wider fluffy cheeks, gentle brow, tapered muzzle)
  const headGeo = makeDeformedSphere(52, 38, (x, y, z) => {
    const cheeks = smoothstep(0.32, -0.35, y) * smoothstep(0.35, -0.60, z) * (cfg.isCute ? 0.16 : 0.12);
    const crownTaper = smoothstep(0.25, 0.95, y) * (cfg.isCute ? 0.04 : 0.08);
    const snoutPush = smoothstep(-0.28, -0.95, z) * smoothstep(0.32, -0.36, y) * (cfg.isCute ? 0.05 : 0.12);
    return [
      x * (1 + cheeks - crownTaper),
      y * (y < 0 ? 0.92 : 1.0),
      z * (1 + snoutPush),
    ];
  });
  const headMesh = addMesh(headPivot, headGeo, headMat);
  headMesh.scale.set(...cfg.headScale);

  // Soft rounded plush cheek ruffs framing the face (NO sharp cones!)
  for (const side of [-1, 1]) {
    const cheekFluff = addMesh(headPivot, shared.sphereGeo, whiteFurMat, false);
    cheekFluff.position.set(
      side * cfg.headScale[0] * 0.78,
      -cfg.headScale[1] * 0.30,
      -cfg.headScale[2] * 0.08,
    );
    cheekFluff.scale.set(
      cfg.isCute ? 10.5 : 8.5,
      cfg.isCute ? 8.8 : 7.4,
      cfg.isCute ? 9.2 : 8.0,
    );
  }
  addSilkyFurWisps(headPivot, [
    {
      count: 110,
      center: [0, -2, 0],
      radii: [cfg.headScale[0] * 0.96, cfg.headScale[1] * 0.88, cfg.headScale[2] * 0.88],
      flow: [0, -0.35, 0.72],
      lengthRange: [3.8, 7.5],
      width: 1.15,
      colorA: '#f6f4ef',
      colorB: '#e3ddd2',
      maskFn: (ux, uy, uz) => Math.abs(ux) > 0.58 && uy < 0.12 && uz < 0.35,
    },
  ], 44819, 0.54);

  // ── Muzzle, Plump Whisker Pads, Cute Pink Nose & Whiskers ──
  const muzzleGroup = new THREE.Group();
  muzzleGroup.position.set(0, cfg.isCute ? -4.2 : -3.8, cfg.muzzleZ);
  headPivot.add(muzzleGroup);

  const bridge = addMesh(muzzleGroup, shared.sphereGeo, whiteFurMat, false);
  bridge.position.set(0, 2.0, 1.4);
  bridge.scale.set(cfg.muzzleScale[0] * 0.52, cfg.muzzleScale[1] * 0.65, cfg.muzzleScale[2] * 0.82);

  for (const side of [-1, 1]) {
    const pad = addMesh(muzzleGroup, shared.sphereGeo, whiteFurMat, false);
    pad.position.set(side * (cfg.isCute ? 3.6 : 3.2), -1.0, -0.5);
    pad.scale.set(cfg.isCute ? 4.6 : 4.0, cfg.isCute ? 3.5 : 3.1, cfg.isCute ? 3.6 : 3.8);
  }
  const chin = addMesh(muzzleGroup, shared.sphereGeo, whiteFurMat, false);
  chin.position.set(0, -3.5, 0.2);
  chin.scale.set(cfg.isCute ? 4.4 : 3.8, 2.4, 3.2);

  // Adorable baby-pink triangular cat nose (photo 160539!)
  const noseGeo = new THREE.SphereGeometry(1, 18, 14);
  const nPos = noseGeo.attributes.position;
  for (let i = 0; i < nPos.count; i++) {
    const x = nPos.getX(i), y = nPos.getY(i), z = nPos.getZ(i);
    const taper = y < 0 ? 1 + y * 0.55 : 1.06;
    nPos.setXYZ(i, x * taper, y * 0.78, z * 0.66);
  }
  nPos.needsUpdate = true;
  noseGeo.computeVertexNormals();
  const nose = addMesh(muzzleGroup, noseGeo, noseMat, false);
  nose.position.set(0, 0.9, -cfg.muzzleScale[2] * (cfg.isCute ? 0.44 : 0.70));
  nose.scale.set(cfg.isCute ? 2.75 : 2.45, cfg.isCute ? 2.1 : 1.9, 2.1);

  const philtrum = addMesh(muzzleGroup, shared.cylGeo, noseLineMat, false);
  philtrum.position.set(0, -1.1, -cfg.muzzleScale[2] * (cfg.isCute ? 0.40 : 0.58));
  philtrum.scale.set(0.28, 1.8, 0.28);

  // Fine snowy-white whiskers (6 per side + 2 eyebrow whiskers per side)
  for (const side of [-1, 1]) {
    const muzzleWhiskers = [];
    for (let i = 0; i < 6; i++) {
      const row = i < 3 ? 0 : 1;
      const col = i % 3;
      const len = (cfg.isCute ? 18 : 20) + col * 2.4 - row * 1.5;
      const start = V(side * (3.6 + row * 0.8), -0.4 - col * 0.9, -1.4 + row * 1.1);
      const dir = V(side * 0.96, -0.07 - col * 0.10 + (row ? 0.04 : 0), -0.14 + col * 0.14).normalize();
      muzzleWhiskers.push({start, direction: dir, radius: 0.18, length: len});
    }
    addMesh(muzzleGroup, makeWhiskerGeometry(shared.cylGeo, muzzleWhiskers), whiskerMat, false);
    const browWhiskers = [];
    for (let i = 0; i < 2; i++) {
      const len = 10.5 + i * 2.5;
      const start = V(side * (cfg.eyePos[0] * 0.85), cfg.eyePos[1] + cfg.eyeRadius * 1.02, cfg.eyePos[2] + 1.5);
      const dir = V(side * 0.55, 0.72 + i * 0.12, -0.35).normalize();
      browWhiskers.push({start, direction: dir, radius: 0.15, length: len});
    }
    addMesh(headPivot, makeWhiskerGeometry(shared.cylGeo, browWhiskers), whiskerMat, false);
  }

  // ── Expressive Luminous Olive-Green Eyes with Sleek Eyeliner & Blinking Eyelids ──
  const eyeballs = [], eyelids = [];
  for (const side of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * cfg.eyePos[0], cfg.eyePos[1], cfg.eyePos[2]);
    eyeGroup.rotation.set(0.05, -side * (cfg.isCute ? 0.22 : 0.28), 0, 'YXZ');
    headPivot.add(eyeGroup);

    // Sleek delicate black eyeliner rim (matching 160539 without looking bulky)
    const rimGeometry = new THREE.TorusGeometry(cfg.eyeRadius * 0.96, cfg.eyeRadius * 0.068, 10, 28);
    if (!cfg.isCute) {
      const rimPositions = rimGeometry.attributes.position;
      for (let i = 0; i < rimPositions.count; i++) {
        const inner = smoothstep(0.42, 0.99, -side * rimPositions.getX(i) / cfg.eyeRadius);
        rimPositions.setY(i, rimPositions.getY(i) - cfg.eyeRadius * 0.23 * inner * inner);
      }
      rimGeometry.computeVertexNormals();
    }
    const rim = addMesh(eyeGroup, rimGeometry, eyelinerMat, false);
    rim.position.z = -cfg.eyeRadius * 0.16;
    rim.scale.set(1.03, cfg.eyeScaleY * 1.02, 0.78);

    // Eyeball sphere with distortion-free planar front iris UVs
    const eyeball = addMesh(eyeGroup, shared.eyeSphereGeo, eyeMat, false);
    eyeball.scale.set(cfg.eyeRadius, cfg.eyeRadius * cfg.eyeScaleY, cfg.eyeRadius * 0.68);
    eyeballs.push(eyeball);

    // Upper furry eyelid for natural blinks (+0.62 open tucked cleanly above brow, -1.48 closed)
    const lidGeo = new THREE.SphereGeometry(cfg.eyeRadius * 1.06, 16, 10, 0, TAU, 0, Math.PI * 0.54);
    const lid = addMesh(eyeGroup, lidGeo, darkTabbyMat, false);
    lid.scale.set(1.04, cfg.eyeScaleY * 1.03, 0.78);
    lid.rotation.x = 0.62;
    eyelids.push(lid);
  }

  // ── Sculpted Plush Triangular Cat Ears with Wispy White Ear Furnishings ──
  const earGeo = makeEarGeometry(cfg.isCute);
  const ears = [];
  for (const side of [-1, 1]) {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * cfg.earPos[0], cfg.earPos[1], cfg.earPos[2]);
    const baseRot = new THREE.Euler(0.14, -side * 0.30, -side * cfg.earTiltZ, 'YXZ');
    earPivot.rotation.copy(baseRot);
    headPivot.add(earPivot);

    const outer = addMesh(earPivot, earGeo, darkTabbyMat);
    outer.scale.set(...cfg.earScale);

    const inner = addMesh(earPivot, earGeo, earInnerMat, false);
    inner.position.set(0, 1.0, -cfg.earScale[2] * 0.28);
    inner.scale.set(cfg.earScale[0] * 0.56, cfg.earScale[1] * 0.62, cfg.earScale[2] * 0.38);

    // Delicate wispy cream-white inner ear furnishings (silky strands, not spikes!)
    addSilkyFurWisps(earPivot, [
      {
        count: 18,
        center: [-side * 1.2, 4.5, -cfg.earScale[2] * 0.36],
        radii: [2.2, 3.6, 1.0],
        flow: [side * 0.78, 0.42, -0.35],
        lengthRange: [3.2, 6.2],
        width: 0.75,
        colorA: '#faf6ee',
        colorB: '#e4d8c8',
      },
    ], 5512 + side * 77, 0.72);

    ears.push({pivot: earPivot, baseRot, side});
  }

  // ── Four Pure Snow-White Fluffy Legs + Plush Hind Britches ("毛裤") ──
  const legs = [];
  const toeTransforms = [-0.52, 0, 0.52].map(tx => new THREE.Matrix4()
    .makeScale(cfg.pawScale[0] * 0.35, cfg.pawScale[1] * 0.56, cfg.pawScale[2] * 0.38)
    .setPosition(tx * cfg.pawScale[0] * 0.82, cfg.pawScale[1] * 0.26, -cfg.pawScale[2] * 0.82));
  const toesGeometry = mergeGeometryCopies(shared.lowSphereGeo, toeTransforms, true);
  const legDefs = [
    {name: 'FL', side: -1, front: true, hip: cfg.frontHip},
    {name: 'FR', side: 1, front: true, hip: cfg.frontHip},
    {name: 'RL', side: -1, front: false, hip: cfg.rearHip},
    {name: 'RR', side: 1, front: false, hip: cfg.rearHip},
  ];
  for (const def of legDefs) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(def.side * def.hip[0], def.hip[1], def.hip[2]);
    bodyPivot.add(hipPivot);

    const shoulder = addMesh(hipPivot, shared.sphereGeo, whiteFurMat);
    const thighScale = def.front ? 1.04 : 1.32;
    shoulder.scale.set(
      cfg.legRadiusTop * thighScale,
      cfg.legRadiusTop * (def.front ? 1.18 : 1.42),
      cfg.legRadiusTop * (def.front ? 1.16 : 1.56),
    );

    // Plush white hind-leg britches cushion (soft rounded pillow + silky wisps, photo 160438!)
    if (!def.front) {
      const britch = addMesh(hipPivot, shared.sphereGeo, whiteFurMat, false);
      britch.position.set(def.side * 1.5, -8, 6.5);
      britch.scale.set(cfg.legRadiusTop * 0.92, cfg.legUpperLen * 0.62, cfg.legRadiusTop * 1.15);
      addSilkyFurWisps(hipPivot, [
        {
          count: 38,
          center: [def.side * 1.5, -8, 6.5],
          radii: [cfg.legRadiusTop * 0.85, cfg.legUpperLen * 0.55, cfg.legRadiusTop * 0.95],
          flow: [def.side * 0.2, -0.52, 0.82],
          lengthRange: [4.5, 9.0],
          width: 1.25,
          colorA: '#faf8f4',
          colorB: '#eae4db',
          maskFn: (ux, uy, uz) => uz > 0.1,
        },
      ], 7810 + def.side * 33, 0.58);
    }

    const upperGeo = makeCapsuleLimbGeometry(
      cfg.legRadiusTop * (def.front ? 0.96 : 1.08),
      cfg.legRadiusMid,
      cfg.legUpperLen,
    );
    addMesh(hipPivot, upperGeo, whiteFurMat);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -cfg.legUpperLen, 0);
    hipPivot.add(kneePivot);

    const kneeBall = addMesh(kneePivot, shared.lowSphereGeo, whiteFurMat, false);
    kneeBall.scale.setScalar(cfg.legRadiusMid * 0.98);

    const lowerGeo = makeCapsuleLimbGeometry(cfg.legRadiusMid * 0.96, cfg.legRadiusBot, cfg.legLowerLen);
    addMesh(kneePivot, lowerGeo, whiteFurMat);

    const pawPivot = new THREE.Group();
    pawPivot.position.set(0, -cfg.legLowerLen, 0);
    kneePivot.add(pawPivot);

    const pawMain = addMesh(pawPivot, shared.lowSphereGeo, whiteFurMat);
    pawMain.position.set(0, cfg.pawScale[1] * 0.35, -cfg.pawScale[2] * 0.28);
    pawMain.scale.set(...cfg.pawScale);

    addMesh(pawPivot, toesGeometry, whiteFurMat, false);
    const pad = addMesh(pawPivot, shared.lowSphereGeo, pawPadMat, false);
    pad.position.set(0, 0.1, -cfg.pawScale[2] * 0.22);
    pad.scale.set(cfg.pawScale[0] * 0.55, 0.8, cfg.pawScale[2] * 0.48);

    legs.push({
      ...def,
      hipPivot,
      kneePivot,
      pawPivot,
      baseHipY: def.hip[1],
      baseHipZ: def.hip[2],
    });
  }

  // ── Luxurious Smooth-Flowing Articulated Bottle-Brush Plume Tail ──
  // Seamless overlapping velvety plume segments + rich dark-tabby & snowy-white underside silky wisps!
  const tailSegments = [];
  let tailParent = bodyPivot;
  for (let i = 0; i < cfg.tailPlumeRadius.length; i++) {
    const seg = new THREE.Group();
    if (i === 0) seg.position.set(...cfg.tailBase);
    else seg.position.set(0, 0, cfg.tailSegLen);
    tailParent.add(seg);

    const r = cfg.tailPlumeRadius[i];
    const isTip = i === cfg.tailPlumeRadius.length - 1;
    // Unified dark tabby plume core with generous overlap so segments blend smoothly without pinching!
    const core = addMesh(seg, shared.sphereGeo, darkTabbyMat);
    core.position.set(0, 0, cfg.tailSegLen * 0.50);
    core.scale.set(r * 0.76, r * 0.78, cfg.tailSegLen * 1.18);

    // Signature snowy-white underside / inner-curl frosting near the tail tip (photos 160438 & 160522!)
    if (isTip) {
      const whiteTipTransforms = [
        new THREE.Matrix4().makeScale(r * 0.56, r * 0.44, cfg.tailSegLen * 1.05)
          .setPosition(0, -r * 0.34, cfg.tailSegLen * 0.58),
        new THREE.Matrix4().makeScale(r * 0.66, r * 0.56, r * 0.86)
          .setPosition(0, -r * 0.22, cfg.tailSegLen * 0.92),
      ];
      addMesh(seg, mergeGeometryCopies(shared.sphereGeo, whiteTipTransforms, true), whiteFurMat, false);
    } else if (i >= 4) {
      const whiteUnder = addMesh(seg, shared.sphereGeo, i >= 5 ? whiteFurMat : creamFurMat, false);
      whiteUnder.position.set(0, -r * 0.34, cfg.tailSegLen * 0.58);
      whiteUnder.scale.set(r * 0.56, r * 0.44, cfg.tailSegLen * 1.05);
    }

    // Silky feathering fur wisps streaming smoothly along the plume tail!
    addSilkyFurWisps(seg, [
      {
        count: 68,
        center: [0, 0, cfg.tailSegLen * 0.50],
        radii: [r * 0.74, r * 0.76, cfg.tailSegLen * 0.85],
        flow: [0, 0.08, 0.98],
        lengthRange: [r * 0.50, r * 0.95],
        width: 1.55,
        colorA: '#1c1713',
        colorB: '#4a3b2c',
        maskFn: (ux, uy) => i < 4 || uy > -0.22,
      },
      ...(i >= 4 ? [{
        count: 42,
        center: [0, -r * 0.32, cfg.tailSegLen * 0.56],
        radii: [r * 0.54, r * 0.42, cfg.tailSegLen * 0.78],
        flow: [0, -0.32, 0.90],
        lengthRange: [r * 0.45, r * 0.88],
        width: 1.5,
        colorA: '#faf8f4',
        colorB: '#e6dfd5',
        maskFn: (ux, uy) => uy < 0.18,
      }] : []),
    ], 31900 + i * 211, 0.58);

    // Lush rounded plume tip cap
    if (isTip) {
      const tipDark = addMesh(seg, shared.sphereGeo, darkTabbyMat, false);
      tipDark.position.set(0, r * 0.22, cfg.tailSegLen * 1.02);
      tipDark.scale.set(r * 0.70, r * 0.60, r * 0.90);
    }

    tailSegments.push(seg);
    tailParent = seg;
  }

  return {
    styleName,
    cfg,
    root: rigRoot,
    bodyPivot,
    headPivot,
    maneGroup,
    legs,
    ears,
    eyeballs,
    eyelids,
    restingPupil,
    pupilAxes,
    tailSegments,
  };
}

export class CatAppearance {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'cat-companion-root';
    this.root.visible = false;
    scene.add(this.root);

    this.shared = {
      sphereGeo: new THREE.SphereGeometry(1, 24, 18),
      lowSphereGeo: new THREE.SphereGeometry(1, 14, 10),
      eyeSphereGeo: makeEyeBallGeometry(),
      cylGeo: new THREE.CylinderGeometry(1, 1, 1, 8),
      puffGeo: makePlushPuffGeometry(),
      furDetail: makeFurDetailMaps(),
      torsoMap: makeTorsoAlbedoTexture(),
    };

    this.rigs = {};

    this.style = 'realistic';
    this.active = false;
    this.clock = 0;
    this.walkPhase = 0;
    this.idleSeconds = 0;
    this.sitBlend = 0;
    this.speedBlend = 0;
    this.sprintBlend = 0;
    this.turnSmooth = 0;
    this.headYaw = 0;
    this.gazeYaw = 0;
    this.blinkTimer = 2.6;
    this.blinkProgress = 0;
    this.earTwitchTimer = 3.4;
    this.earTwitchSide = 1;
    this.earTwitchProgress = 0;
    this.size = 0.5;
    this.heading = 0;

    this.syncVisibility();
  }

  setStyle(styleName) {
    this.style = styleName === 'cute' ? 'cute' : 'realistic';
    this.syncVisibility();
  }

  setActive(active) {
    this.active = Boolean(active);
    this.syncVisibility();
  }

  syncVisibility() {
    if (this.active && !this.rigs[this.style]) {
      const rig = createCatRig(this.style, this.shared);
      this.rigs[this.style] = rig;
      this.root.add(rig.root);
    }
    this.root.visible = this.active;
    for (const [style, rig] of Object.entries(this.rigs)) {
      rig.root.visible = this.active && this.style === style;
    }
  }

  update(dt, {position, velocity, heading, angularVelocity = 0, size, speed = 1.25, sprinting = false, gesture = {}, motionPose = {}, idle = false, deferMatrixWorld = false}) {
    this.size = size;
    this.heading = heading;
    if (!this.active) return;

    const rig = this.rigs[this.style];
    const cfg = rig.cfg;
    const stepDt = Math.min(Math.max(dt, 0), 0.1);
    this.clock += stepDt;

    this.root.position.set(position.x, 0, position.z);
    this.root.scale.setScalar(size);
    this.root.rotation.set(0, heading + (gesture.bodyYaw || 0) * 0.7, 0, 'YXZ');

    const groundSpeed = velocity.length() / Math.max(0.25, size);
    const moving = groundSpeed > 8;
    const targetSpeedBlend = clamp(groundSpeed / 260, 0, 1);
    const targetSprintBlend = sprinting ? clamp(groundSpeed / 420, 0.35, 1) : 0;
    const k = 1 - Math.exp(-stepDt * 10);
    this.speedBlend = lerp(this.speedBlend, targetSpeedBlend, k);
    this.sprintBlend = lerp(this.sprintBlend, targetSprintBlend, k);
    this.turnSmooth = lerp(this.turnSmooth, clamp(angularVelocity, -5, 5), 1 - Math.exp(-stepDt * 8));

    if (moving) {
      const freq = lerp(1.55, 3.15, this.sprintBlend) * (0.75 + 0.35 * Math.sqrt(Math.max(0.35, speed)));
      this.walkPhase = (this.walkPhase + stepDt * (groundSpeed / 120) * freq * TAU) % TAU;
      this.idleSeconds = 0;
    } else {
      this.idleSeconds += stepDt;
    }

    const wantsSit = !moving && (idle || this.idleSeconds > 1.65);
    this.sitBlend = lerp(this.sitBlend, wantsSit ? 1 : 0, 1 - Math.exp(-stepDt * (wantsSit ? 2.4 : 9.0)));

    // ── Body Bounce, Lean, Spine Flex & Breathing ──
    const breath = Math.sin(this.clock * 2.3) * 0.85;
    const walkBob = Math.abs(Math.sin(this.walkPhase)) * cfg.bounceAmp * this.speedBlend;
    const gallopArc = Math.sin(this.walkPhase) * 3.8 * this.sprintBlend;
    const sitDrop = this.sitBlend * cfg.sitDropY;

    rig.bodyPivot.position.set(
      (gesture.leanX || 0) * 0.45,
      cfg.torsoY + walkBob + gallopArc + breath - sitDrop + (gesture.height || 0) * 0.8,
      (gesture.leanZ || 0) * 0.4,
    );

    const walkPitch = Math.cos(this.walkPhase) * (0.04 * this.speedBlend + 0.14 * this.sprintBlend);
    const sitPitch = this.sitBlend * cfg.sitPitch;
    const motionPitch = clamp(motionPose.pitch || 0, -0.25, 0.25) * 0.55;
    const turnRoll = clamp(-this.turnSmooth * 0.08 * this.speedBlend, -0.22, 0.22);
    const walkRoll = Math.sin(this.walkPhase) * 0.045 * this.speedBlend * (1 - this.sprintBlend * 0.6);

    rig.bodyPivot.rotation.set(
      walkPitch + sitPitch + motionPitch + (gesture.bodyPitch || 0) * 0.65,
      0,
      turnRoll + walkRoll + (gesture.bodyRoll || 0) * 0.5,
      'YXZ',
    );

    // ── Expressive Head Stabilization, Curiosity Looks & Turn Lead ──
    const targetHeadYaw = clamp((gesture.headYaw || 0) * 1.35 + this.turnSmooth * 0.12, -0.78, 0.78);
    this.headYaw = lerp(this.headYaw, targetHeadYaw, 1 - Math.exp(-stepDt * 11));
    this.gazeYaw = lerp(this.gazeYaw, targetHeadYaw, 1 - Math.exp(-stepDt * 28));
    const headYaw = this.headYaw;
    const idleScan = Math.sin(this.clock * 2.1) * 0.035 * (1 - this.speedBlend) * clamp(1 - Math.abs(targetHeadYaw) / 0.16, 0, 1);
    const eyeYaw = clamp(this.gazeYaw - headYaw + idleScan, -0.12, 0.12);
    for (const eye of rig.eyeballs) eye.rotation.y = eyeYaw;
    const attention = Math.max(this.sprintBlend, Math.min(0.6, Math.abs(this.gazeYaw) * 0.8));
    rig.pupilAxes.value.set(lerp(rig.restingPupil.x, cfg.isCute ? 0.54 : 0.46, attention),
      lerp(rig.restingPupil.y, 0.55, attention));
    const headPitch = clamp((gesture.headPitch || 0) * 1.15 - sitPitch * 0.78 + Math.sin(this.clock * 1.4) * 0.025, -0.45, 0.42);
    const headRoll = clamp((gesture.headYaw || 0) * 0.28 + Math.sin(this.clock * 0.9) * 0.03 * this.sitBlend, -0.22, 0.22);
    rig.headPivot.position.set(
      cfg.headOrigin[0],
      cfg.headOrigin[1] + (gesture.headLift || 0) * 0.9 + this.sitBlend * 4.5,
      cfg.headOrigin[2] + this.sitBlend * 5.0,
    );
    rig.headPivot.rotation.set(headPitch, headYaw, headRoll, 'YXZ');

    // ── Natural Blinking & Slow Cat-Blink ──
    this.blinkTimer -= stepDt;
    if (this.blinkTimer <= 0 && this.blinkProgress === 0) {
      this.blinkProgress = 0.001;
    }
    let blinkClose = 0;
    if (this.blinkProgress > 0) {
      const blinkDur = this.sitBlend > 0.6 ? 0.36 : 0.20;
      this.blinkProgress += stepDt / blinkDur;
      if (this.blinkProgress >= 1) {
        this.blinkProgress = 0;
        this.blinkTimer = 2.4 + Math.abs(Math.sin(this.clock * 17.3)) * 3.8;
      } else {
        blinkClose = Math.sin(this.blinkProgress * Math.PI);
      }
    }
    const lidAngle = lerp(0.62, -1.48, clamp(blinkClose + this.sitBlend * 0.06, 0, 1));
    for (const lid of rig.eyelids) lid.rotation.x = lidAngle;

    // ── Articulated Ear Twitches & Sprint Pin-Back ──
    this.earTwitchTimer -= stepDt;
    if (this.earTwitchTimer <= 0 && this.earTwitchProgress === 0) {
      this.earTwitchProgress = 0.001;
      this.earTwitchSide = Math.sin(this.clock * 13.7) >= 0 ? 1 : -1;
    }
    let twitch = 0;
    if (this.earTwitchProgress > 0) {
      this.earTwitchProgress += stepDt / 0.24;
      if (this.earTwitchProgress >= 1) {
        this.earTwitchProgress = 0;
        this.earTwitchTimer = 2.8 + Math.abs(Math.cos(this.clock * 9.1)) * 4.5;
      } else {
        twitch = Math.sin(this.earTwitchProgress * Math.PI * 2) * 0.22;
      }
    }
    for (const ear of rig.ears) {
      const earKick = ear.side === this.earTwitchSide ? twitch : 0;
      const sprintPin = this.sprintBlend * 0.22;
      const curiousSwivel = headYaw * 0.16;
      ear.pivot.rotation.set(
        ear.baseRot.x - sprintPin * 0.6 + earKick * 0.4,
        ear.baseRot.y + curiousSwivel,
        ear.baseRot.z - ear.side * (sprintPin + earKick),
        'YXZ',
      );
    }

    // ── Four-Legged Feline Locomotion & Sitting Poses ──
    for (const leg of rig.legs) {
      const trotOffset = (leg.front ? (leg.side < 0 ? 0 : Math.PI) : (leg.side < 0 ? Math.PI : 0));
      const gallopOffset = leg.front
        ? (leg.side < 0 ? 0 : 0.45)
        : (leg.side < 0 ? Math.PI : Math.PI + 0.45);
      const offset = lerp(trotOffset, gallopOffset, this.sprintBlend);
      const p = this.walkPhase + offset;

      const strideAmp = lerp(0.50, 0.88, this.sprintBlend) * cfg.strideScale * this.speedBlend;
      const swing = Math.sin(p) * strideAmp;
      const lift = Math.max(0, Math.cos(p)) * this.speedBlend;

      if (leg.front) {
        const sitHipPitch = -sitPitch * 0.92 + 0.08 * this.sitBlend;
        const hipPitch = lerp(swing, sitHipPitch, this.sitBlend);
        const kneePitch = lerp(-lift * (0.68 + 0.35 * this.sprintBlend) - 0.08, -0.06, this.sitBlend);
        const pawPitch = -(hipPitch + kneePitch + sitPitch * (1 - this.sitBlend * 0.05)) * 0.72;

        leg.hipPivot.position.set(
          leg.side * (cfg.frontHip[0] - this.sitBlend * 2.4),
          leg.baseHipY + this.sitBlend * 2.0,
          leg.baseHipZ - this.sitBlend * 3.0,
        );
        leg.hipPivot.rotation.set(hipPitch, 0, 0);
        leg.kneePivot.rotation.set(kneePitch, 0, 0);
        leg.pawPivot.rotation.set(pawPitch, 0, 0);
      } else {
        const walkHip = swing * 1.05 + 0.14;
        const walkKnee = -0.26 - lift * (0.62 + 0.32 * this.sprintBlend);
        const sitHip = 1.18;
        const sitKnee = -1.12;

        const hipPitch = lerp(walkHip, sitHip, this.sitBlend);
        const kneePitch = lerp(walkKnee, sitKnee, this.sitBlend);
        const pawPitch = lerp(-(hipPitch + kneePitch) * 0.65, 0.18, this.sitBlend);

        leg.hipPivot.position.set(
          leg.side * (cfg.rearHip[0] + this.sitBlend * 2.2),
          leg.baseHipY - this.sitBlend * 2.0,
          leg.baseHipZ - this.sitBlend * 4.5,
        );
        leg.hipPivot.rotation.set(hipPitch, 0, leg.side * this.sitBlend * 0.12);
        leg.kneePivot.rotation.set(kneePitch, 0, 0);
        leg.pawPivot.rotation.set(pawPitch, 0, 0);
      }
    }

    // ── Majestic Articulated Plume Tail (Sickle / Question-Mark Curl from Photo 160438!) ──
    const segCount = rig.tailSegments.length;
    const baseLift = lerp(
      lerp(cfg.tailRestLift, cfg.tailWalkLift, this.speedBlend),
      0.16,
      this.sprintBlend,
    ) * (1 - this.sitBlend * 0.65);
    const swayRate = lerp(1.6, 3.6, this.speedBlend);
    const swayAmp = lerp(0.11, 0.18, this.sitBlend) + this.speedBlend * 0.06;

    for (let i = 0; i < segCount; i++) {
      const seg = rig.tailSegments[i];
      const frac = i / (segCount - 1);
      let liftPitch;
      if (i === 0) {
        liftPitch = -(baseLift * 1.65) - sitPitch * 0.72;
      } else if (i < 4) {
        liftPitch = -lerp(0.24, 0.14, frac) * (1 - this.sprintBlend * 0.65) * (1 - this.sitBlend * 0.55);
      } else {
        liftPitch = -lerp(0.14, 0.34, (i - 3) / (segCount - 4)) * (1 - this.sprintBlend * 0.75) * (1 - this.sitBlend * 0.45);
      }
      const wave = Math.sin(this.clock * swayRate - i * 0.58) * swayAmp * (0.45 + frac * 0.95);
      const sitCurl = this.sitBlend * (0.14 + frac * 0.24);
      const turnLag = -this.turnSmooth * 0.075 * (0.4 + frac);
      seg.rotation.set(liftPitch, wave + sitCurl + turnLag, 0, 'YXZ');
    }

    if (!deferMatrixWorld) this.root.updateMatrixWorld(true);
  }

  // Clean 2D Canvas fallback renderer when WebGL is unavailable.
  draw(ctx, dpr, width, height, camera, state, root) {
    if (!this.active) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const size = state.size * 1.24;
    const isCute = this.style === 'cute';
    const project = v => {
      const p = v.clone().project(camera);
      return {x: (p.x + 1) * width / 2, y: (1 - p.y) * height / 2};
    };
    const center = project(root);
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(-this.heading);
    ctx.scale(size, size);

    ctx.fillStyle = 'rgba(18,16,14,0.18)';
    ctx.beginPath();
    ctx.ellipse(3, 8, isCute ? 30 : 26, isCute ? 38 : 46, 0, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#1d1713';
    ctx.lineCap = 'round';
    ctx.lineWidth = isCute ? 18 : 15;
    ctx.beginPath();
    ctx.moveTo(0, 32);
    ctx.quadraticCurveTo(16, 62, 6, 86);
    ctx.stroke();
    ctx.fillStyle = '#f3f1eb';
    ctx.beginPath();
    ctx.arc(4, 83, 6, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#f5f3ed';
    for (const [px, py] of [[-16, -24], [16, -24], [-18, 22], [18, 22]]) {
      ctx.beginPath();
      ctx.ellipse(px, py, 7, 9, 0, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = '#f5f3ed';
    ctx.beginPath();
    ctx.ellipse(0, -24, isCute ? 26 : 22, 18, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#201a15';
    ctx.beginPath();
    ctx.ellipse(0, 4, isCute ? 27 : 23, isCute ? 32 : 39, 0, 0, TAU);
    ctx.fill();

    const hr = isCute ? 23 : 19;
    ctx.fillStyle = '#1d1713';
    ctx.beginPath();
    ctx.arc(0, -34, hr, 0, TAU);
    ctx.fill();

    const {eyeballs, pupilAxes, restingPupil} = this.rigs[this.style];
    const pupilOffset = -eyeballs[0].rotation.y * 4;
    const pupilWidth = (isCute ? 1.8 : 1.1) * pupilAxes.value.x / restingPupil.x;
    const pupilHeight = (isCute ? 2.4 : 2.2) * pupilAxes.value.y / restingPupil.y;
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#1a1511';
      ctx.beginPath();
      ctx.moveTo(side * (hr * 0.35), -34 - hr * 0.55);
      ctx.lineTo(side * (hr * 0.95), -34 - hr * 1.15);
      ctx.lineTo(side * (hr * 0.95), -34 - hr * 0.15);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#f5f3ed';
    ctx.beginPath();
    ctx.moveTo(0, -34 - hr * 0.35);
    ctx.lineTo(-hr * 0.72, -34 + hr * 0.55);
    ctx.lineTo(hr * 0.72, -34 + hr * 0.55);
    ctx.closePath();
    ctx.fill();

    for (const side of [-1, 1]) {
      ctx.fillStyle = '#141210';
      ctx.beginPath();
      ctx.arc(side * hr * 0.38, -34 - hr * 0.12, isCute ? 5.2 : 4.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#a4b868';
      ctx.beginPath();
      ctx.arc(side * hr * 0.38, -34 - hr * 0.12, isCute ? 4.3 : 3.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#101010';
      ctx.beginPath();
      ctx.ellipse(side * hr * 0.38 + pupilOffset, -34 - hr * 0.12, pupilWidth, pupilHeight, 0, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = '#eb9ea6';
    ctx.beginPath();
    ctx.arc(0, -34 + hr * 0.25, 2.6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

export function createCatAppearance(scene) {
  return new CatAppearance(scene);
}
