/* ==========================================================================
   geometry.js — 128x192 Organic Lilies, Per-Petal Variation & Ranked Hairs
   ========================================================================== */

(function (global) {
  "use strict";

  const QUALITY_PRESETS = {
    low:       { uSegs: 32,  vSegs: 48,  totalHairs: 25000,  dprMax: 1.0,  shadowSize: 512,  ssaoSamples: 6,  streakSamples: 12, bloomMips: 2, particleCount: 9000 },
    medium:    { uSegs: 64,  vSegs: 96,  totalHairs: 55000,  dprMax: 1.25, shadowSize: 1024, ssaoSamples: 10, streakSamples: 20, bloomMips: 3, particleCount: 14000 },
    high:      { uSegs: 96,  vSegs: 144, totalHairs: 90000,  dprMax: 1.5,  shadowSize: 1536, ssaoSamples: 14, streakSamples: 28, bloomMips: 3, particleCount: 20000 },
    cinematic: { uSegs: 128, vSegs: 192, totalHairs: 120000, dprMax: 2.0,  shadowSize: 2048, ssaoSamples: 20, streakSamples: 40, bloomMips: 3, particleCount: 28000 }
  };

  // --------------------------------------------------------------------------
  // 1. Seeded PRNG & Multi-Octave 2D Simplex Noise
  // --------------------------------------------------------------------------
  function createRNG(seed) {
    let s = (seed >>> 0) || 1;
    return function next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
  const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;
  const GRAD2 = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1]
  ];

  function createSimplex2D(seed) {
    const rng = createRNG(seed);
    const perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = p[i]; p[i] = p[j]; p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

    return function noise2D(xin, yin) {
      let n0 = 0, n1 = 0, n2 = 0;
      const s = (xin + yin) * F2;
      const i = Math.floor(xin + s), j = Math.floor(yin + s);
      const t = (i + j) * G2;
      const x0 = xin - (i - t), y0 = yin - (j - t);
      const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
      const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
      const x2 = x0 - 1.0 + 2.0 * G2, y2 = y0 - 1.0 + 2.0 * G2;
      const ii = i & 255, jj = j & 255;
      const gi0 = perm[ii + perm[jj]] % 8;
      const gi1 = perm[ii + i1 + perm[jj + j1]] % 8;
      const gi2 = perm[ii + 1 + perm[jj + 1]] % 8;

      let t0 = 0.5 - x0 * x0 - y0 * y0;
      if (t0 >= 0) { t0 *= t0; n0 = t0 * t0 * (GRAD2[gi0][0] * x0 + GRAD2[gi0][1] * y0); }
      let t1 = 0.5 - x1 * x1 - y1 * y1;
      if (t1 >= 0) { t1 *= t1; n1 = t1 * t1 * (GRAD2[gi1][0] * x1 + GRAD2[gi1][1] * y1); }
      let t2 = 0.5 - x2 * x2 - y2 * y2;
      if (t2 >= 0) { t2 *= t2; n2 = t2 * t2 * (GRAD2[gi2][0] * x2 + GRAD2[gi2][1] * y2); }
      return 70.0 * (n0 + n1 + n2);
    };
  }

  function fbm2D(noise2D, x, y) {
    return (
      0.58 * noise2D(x, y) +
      0.28 * noise2D(x * 2.13 + 11.7, y * 2.13 - 5.3) +
      0.14 * noise2D(x * 4.41 - 3.1, y * 4.41 + 19.4)
    );
  }

  // --------------------------------------------------------------------------
  // 2. Vec3 & Mat4 Math
  // --------------------------------------------------------------------------
  const Vec3 = {
    sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
    scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross(a, b) {
      return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    },
    normalize(a) {
      const len = Math.hypot(a[0], a[1], a[2]) || 1.0;
      return [a[0] / len, a[1] / len, a[2] / len];
    }
  };

  const Mat4 = {
    multiply(a, b) {
      const out = new Float32Array(16);
      for (let col = 0; col < 4; col++) {
        const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
        out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return out;
    },
    perspective(fovyRad, aspect, near, far) {
      const f = 1.0 / Math.tan(fovyRad * 0.5);
      const nf = 1.0 / (near - far);
      const out = new Float32Array(16);
      out[0] = f / aspect; out[5] = f; out[10] = (far + near) * nf; out[11] = -1; out[14] = 2 * far * near * nf;
      return out;
    },
    ortho(left, right, bottom, top, near, far) {
      const out = new Float32Array(16);
      const lr = 1 / (left - right), bt = 1 / (bottom - top), nf = 1 / (near - far);
      out[0] = -2 * lr; out[5] = -2 * bt; out[10] = 2 * nf;
      out[12] = (left + right) * lr; out[13] = (top + bottom) * bt; out[14] = (far + near) * nf; out[15] = 1;
      return out;
    },
    lookAt(eye, target, up) {
      const z = Vec3.normalize(Vec3.sub(eye, target));
      const x = Vec3.normalize(Vec3.cross(up, z));
      const y = Vec3.cross(z, x);
      const out = new Float32Array(16);
      out[0] = x[0]; out[4] = x[1]; out[8] = x[2]; out[12] = -Vec3.dot(x, eye);
      out[1] = y[0]; out[5] = y[1]; out[9] = y[2]; out[13] = -Vec3.dot(y, eye);
      out[2] = z[0]; out[6] = z[1]; out[10] = z[2]; out[14] = -Vec3.dot(z, eye);
      out[15] = 1;
      return out;
    },
    fromBasis(origin, forward, upHint, scale = 1, roll = 0) {
      const f = Vec3.normalize(forward);
      let r = Vec3.cross(upHint, f);
      if (Math.hypot(r[0], r[1], r[2]) < 1e-4) r = Vec3.cross([1, 0, 0], f);
      r = Vec3.normalize(r);
      const u = Vec3.cross(f, r);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const rx = Vec3.add(Vec3.scale(r, cr), Vec3.scale(u, sr));
      const uy = Vec3.add(Vec3.scale(u, cr), Vec3.scale(r, -sr));
      const m = new Float32Array(16);
      m[0] = rx[0] * scale; m[1] = rx[1] * scale; m[2] = rx[2] * scale;
      m[4] = uy[0] * scale; m[5] = uy[1] * scale; m[6] = uy[2] * scale;
      m[8] = f[0] * scale;  m[9] = f[1] * scale;  m[10] = f[2] * scale;
      m[12] = origin[0];    m[13] = origin[1];    m[14] = origin[2];
      m[15] = 1;
      return m;
    },
    transformPoint(m, p) {
      return [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
      ];
    },
    transformDir(m, d) {
      return Vec3.normalize([
        m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
        m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
        m[2] * d[0] + m[6] * d[1] + m[10] * d[2]
      ]);
    }
  };

  // --------------------------------------------------------------------------
  // 3. Bezier & Botanical Mesh Builders
  // --------------------------------------------------------------------------
  function evalBezier(p0, p1, p2, p3, t) {
    const u = 1 - t, tt = t * t, uu = u * u, uuu = uu * u, ttt = tt * t;
    return [
      uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
      uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
      uuu * p0[2] + 3 * uu * t * p1[2] + 3 * u * tt * p2[2] + ttt * p3[2]
    ];
  }

  function evalBezierTangent(p0, p1, p2, p3, t) {
    const u = 1 - t, d0 = 3 * u * u, d1 = 6 * u * t, d2 = 3 * t * t;
    return Vec3.normalize([
      d0 * (p1[0] - p0[0]) + d1 * (p2[0] - p1[0]) + d2 * (p3[0] - p2[0]),
      d0 * (p1[1] - p0[1]) + d1 * (p2[1] - p1[1]) + d2 * (p3[1] - p2[1]),
      d0 * (p1[2] - p0[2]) + d1 * (p2[2] - p1[2]) + d2 * (p3[2] - p2[2])
    ]);
  }

  function appendTube(builder, p0, p1, p2, p3, rStart, rEnd, segs, radialSegs, colorType, flowerIdx = -1, growthT = 0) {
    const baseVertex = builder.positions.length / 3;
    let prevNormal = null;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const center = evalBezier(p0, p1, p2, p3, t);
      const tangent = evalBezierTangent(p0, p1, p2, p3, t);
      const radius = rStart + (rEnd - rStart) * t;

      let normal;
      if (!prevNormal) {
        const up = Math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        normal = Vec3.normalize(Vec3.cross(up, tangent));
      } else {
        const proj = Vec3.dot(prevNormal, tangent);
        normal = Vec3.normalize(Vec3.sub(prevNormal, Vec3.scale(tangent, proj)));
      }
      prevNormal = normal;
      const binormal = Vec3.cross(tangent, normal);

      for (let j = 0; j <= radialSegs; j++) {
        const phi = (j / radialSegs) * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        const nx = normal[0] * cp + binormal[0] * sp;
        const ny = normal[1] * cp + binormal[1] * sp;
        const nz = normal[2] * cp + binormal[2] * sp;

        builder.positions.push(center[0] + nx * radius, center[1] + ny * radius, center[2] + nz * radius);
        builder.normals.push(nx, ny, nz);
        builder.uvs.push(j / radialSegs, t);
        builder.meta.push(colorType, flowerIdx, growthT > 0 ? growthT : (center[1] + 3.5) / 5.5, t);
      }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = baseVertex + i * stride + j, b = a + stride, c = b + 1, d = a + 1;
        builder.indices.push(a, b, d, b, c, d);
      }
    }
  }

  function appendEllipsoid(builder, center, dir, rx, ry, rz, latSegs, lonSegs, colorType, flowerIdx = -1) {
    const baseVertex = builder.positions.length / 3;
    const f = Vec3.normalize(dir);
    const up = Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const r = Vec3.normalize(Vec3.cross(up, f));
    const u = Vec3.cross(f, r);

    for (let i = 0; i <= latSegs; i++) {
      const theta = (i / latSegs) * Math.PI;
      const st = Math.sin(theta), ct = Math.cos(theta);
      for (let j = 0; j <= lonSegs; j++) {
        const phi = (j / lonSegs) * Math.PI * 2;
        const sp = Math.sin(phi), cp = Math.cos(phi);
        const lx = st * cp, ly = st * sp, lz = ct;
        const px = lx * rx, py = ly * ry, pz = lz * rz;

        const wx = center[0] + r[0] * px + u[0] * py + f[0] * pz;
        const wy = center[1] + r[1] * px + u[1] * py + f[1] * pz;
        const wz = center[2] + r[2] * px + u[2] * py + f[2] * pz;

        const nLocal = Vec3.normalize([lx / rx, ly / ry, lz / rz]);
        const nWorld = Vec3.normalize([
          r[0] * nLocal[0] + u[0] * nLocal[1] + f[0] * nLocal[2],
          r[1] * nLocal[0] + u[1] * nLocal[1] + f[1] * nLocal[2],
          r[2] * nLocal[0] + u[2] * nLocal[1] + f[2] * nLocal[2]
        ]);

        builder.positions.push(wx, wy, wz);
        builder.normals.push(nWorld[0], nWorld[1], nWorld[2]);
        builder.uvs.push(j / lonSegs, i / latSegs);
        builder.meta.push(colorType, flowerIdx, 1.0, 1.0);
      }
    }

    const stride = lonSegs + 1;
    for (let i = 0; i < latSegs; i++) {
      for (let j = 0; j < lonSegs; j++) {
        const a = baseVertex + i * stride + j, b = a + stride, c = b + 1, d = a + 1;
        builder.indices.push(a, b, d, b, c, d);
      }
    }
  }

  function appendLeaf(builder, origin, dir, upHint, length, width, droop, twistAmt, noise2D, seed) {
    const baseVertex = builder.positions.length / 3;
    const f = Vec3.normalize(dir);
    let r = Vec3.cross(upHint, f);
    if (Math.hypot(r[0], r[1], r[2]) < 1e-4) r = Vec3.cross([1, 0, 0], f);
    r = Vec3.normalize(r);
    const u = Vec3.cross(f, r);

    const rows = 28, cols = 12;
    const pts = [];

    for (let i = 0; i <= rows; i++) {
      const v = i / rows;
      const w = width * Math.sin(Math.PI * Math.pow(Math.max(0.0001, v), 0.65)) * (1.0 - 0.15 * v);
      const arch = Math.sin(Math.PI * v) * 0.18 - Math.pow(v, 1.9) * droop;
      const reach = length * v;

      for (let j = 0; j <= cols; j++) {
        const un = (j / cols) * 2 - 1;
        const midrib = -0.032 * Math.sqrt(un * un + 0.015) * Math.sin(Math.PI * v);
        const tw = twistAmt * v * un;
        const n = fbm2D(noise2D, un * 1.8 + seed, v * 2.5 + seed) * 0.025 * Math.sin(Math.PI * v);

        const lx = un * w;
        const ly = arch + midrib + tw + n;
        const lz = reach;

        const wx = origin[0] + r[0] * lx + u[0] * ly + f[0] * lz;
        const wy = origin[1] + r[1] * lx + u[1] * ly + f[1] * lz;
        const wz = origin[2] + r[2] * lx + u[2] * ly + f[2] * lz;
        pts.push([wx, wy, wz]);

        builder.positions.push(wx, wy, wz);
        builder.normals.push(0, 1, 0);
        builder.uvs.push(un * 0.5 + 0.5, v);
        builder.meta.push(0.5, -1, (origin[1] + 3.5) / 5.5, v);
      }
    }

    const stride = cols + 1;
    const norms = new Array((rows + 1) * stride).fill(null).map(() => [0, 0, 0]);
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * stride + j, b = a + stride, c = b + 1, d = a + 1;
        builder.indices.push(baseVertex + a, baseVertex + b, baseVertex + d);
        builder.indices.push(baseVertex + b, baseVertex + c, baseVertex + d);
        const e1 = Vec3.sub(pts[b], pts[a]), e2 = Vec3.sub(pts[d], pts[a]);
        const fn = Vec3.cross(e1, e2);
        for (const idx of [a, b, c, d]) { norms[idx][0] += fn[0]; norms[idx][1] += fn[1]; norms[idx][2] += fn[2]; }
      }
    }
    for (let k = 0; k < norms.length; k++) {
      const n = Vec3.normalize(norms[k]);
      const ni = (baseVertex + k) * 3;
      builder.normals[ni] = n[0]; builder.normals[ni + 1] = n[1]; builder.normals[ni + 2] = n[2];
    }
  }

  // --------------------------------------------------------------------------
  // 4. Organic Asymmetric Tepal Evaluator (Low-freq shape + High-freq wrinkles)
  // --------------------------------------------------------------------------
  function evaluatePetalLocal(u, v, params, noise2D) {
    const { length, maxWidth, flare, recurve, droop, ruffleAmp, ruffleFreq, twist, seed, isInner } = params;

    // Slightly uneven organic outline per tepal
    const sinEnv = Math.sin(Math.PI * Math.pow(Math.max(0.0001, v), 0.72));
    const outlineVar = 1.0 + 0.055 * fbm2D(noise2D, u * 1.4 + seed * 3.7, v * 2.4 + seed * 1.9);
    const width = maxWidth * (0.24 * (1.0 - v) * (1.0 - v) + 1.02 * sinEnv * (1.0 - 0.14 * v)) * outlineVar;
    const x = u * width;

    // Longitudinal radial reach (Y) & asymmetric recurve + droop (Z)
    const y = -0.03 + length * (flare * v + 0.14 * Math.sin(Math.PI * v));
    const forwardArch = (isInner ? 0.36 : 0.42) * Math.sin(Math.PI * 0.84 * v);
    const backwardCurl = recurve * Math.pow(v, 2.15) + droop * Math.pow(v, 1.5);

    // Central nectary furrow / V-fold
    const vFold = -0.095 * Math.sqrt(u * u + 0.016) * Math.sin(Math.PI * Math.pow(v, 0.65));
    const nectaryFurrow = -0.025 * Math.exp(-u * u * 24.0) * (1.0 - v * 0.45);

    // Soft sinusoidal edge ruffles
    const edgeMask = Math.pow(Math.abs(u), 1.8) * Math.pow(Math.sin(Math.PI * v), 1.1) * (0.35 + 0.65 * v);
    const ruffle = ruffleAmp * edgeMask * (
      Math.sin(v * ruffleFreq + seed * 6.28) +
      0.40 * Math.sin(v * ruffleFreq * 1.65 - seed * 4.1)
    );

    // Low-frequency organic warp + high-frequency fine wrinkles
    const tw = twist * v * u * (0.4 + 0.6 * v);
    const lowFreqBend = 0.048 * fbm2D(noise2D, u * 1.2 + seed * 7.3, v * 1.6 + seed * 5.1) * Math.sin(Math.PI * v);
    const highFreqWrinkle = 0.008 * noise2D(u * 9.5 + seed * 13.1, v * 12.0 - seed * 8.4) * Math.sin(Math.PI * v);

    const z = length * (forwardArch - backwardCurl) + vFold + nectaryFurrow + ruffle + tw + lowFreqBend + highFreqWrinkle;

    // Thickness (thicker at midrib, thinner at edges/tips) + Crease AO
    const thickness = Math.max(0.12, (1.0 - Math.abs(u) * 0.68) * (1.0 - v * 0.45));
    const valleyAO = Math.exp(-u * u * 15.0) * 0.65;
    const baseOverlapAO = Math.max(0, 1.0 - v * 2.6) * 0.80 + (isInner ? 0.14 : 0.0);
    const curvatureAO = Math.min(1.0, valleyAO + baseOverlapAO + Math.abs(ruffle) * 2.5);

    return { pos: [x, y, z], curvatureAO, thickness };
  }

  // --------------------------------------------------------------------------
  // 5. Full Scene Procedural Generator
  // --------------------------------------------------------------------------
  function generateScene(seed, quality) {
    const cfg = QUALITY_PRESETS[quality] || QUALITY_PRESETS.cinematic;
    const rng = createRNG(seed);
    const noise2D = createSimplex2D(seed ^ 0x9e3779b9);

    const flowers = [
      {
        // 0: Upper-left facing viewer & slightly up
        pos: [-1.05 + (rng() - 0.5) * 0.14, 0.95 + (rng() - 0.5) * 0.12, 0.42],
        dir: Vec3.normalize([-0.14 + (rng() - 0.5) * 0.08, 0.28 + (rng() - 0.5) * 0.08, 0.95]),
        scale: 1.06 + (rng() - 0.5) * 0.06,
        roll: (rng() - 0.5) * 0.5,
        budType: 0.0, bloomMax: 1.0, phase: 0.0, wilt: 0.0
      },
      {
        // 1: Right turned sideways in three-quarter view
        pos: [1.22 + (rng() - 0.5) * 0.14, 0.28 + (rng() - 0.5) * 0.12, 0.18],
        dir: Vec3.normalize([0.66 + (rng() - 0.5) * 0.08, 0.14 + (rng() - 0.5) * 0.08, 0.74]),
        scale: 1.14 + (rng() - 0.5) * 0.06,
        roll: 0.35 + (rng() - 0.5) * 0.4,
        budType: 0.0, bloomMax: 1.0, phase: 0.25, wilt: 0.05
      },
      {
        // 2: Lower-left tilted downward with gentle older-flower wilting
        pos: [-0.84 + (rng() - 0.5) * 0.14, -1.02 + (rng() - 0.5) * 0.12, 0.28],
        dir: Vec3.normalize([-0.34 + (rng() - 0.5) * 0.08, -0.56 + (rng() - 0.5) * 0.08, 0.75]),
        scale: 0.96 + (rng() - 0.5) * 0.06,
        roll: -0.3 + (rng() - 0.5) * 0.4,
        budType: 0.0, bloomMax: 1.0, phase: 0.45, wilt: 0.18
      },
      {
        // 3: Closed green-pink bud at top
        pos: [0.16 + (rng() - 0.5) * 0.10, 1.98 + (rng() - 0.5) * 0.08, -0.25],
        dir: Vec3.normalize([0.12, 0.74, 0.66]),
        scale: 0.60,
        roll: rng() * Math.PI,
        budType: 1.0, bloomMax: 0.05, phase: 0.35, wilt: 0.0
      },
      {
        // 4: Faint secondary half-open wilted bud at lower right
        pos: [1.58 + (rng() - 0.5) * 0.12, -1.16 + (rng() - 0.5) * 0.10, -0.18],
        dir: Vec3.normalize([0.52, -0.34, 0.78]),
        scale: 0.56,
        roll: rng() * Math.PI,
        budType: 2.0, bloomMax: 0.28, phase: 0.55, wilt: 0.22
      }
    ];

    for (const f of flowers) {
      f.matrix = Mat4.fromBasis(f.pos, f.dir, [0, 1, 0], f.scale, f.roll);
    }

    const petalData = { positions: [], normals: [], uvs: [], meta: [], curvatures: [], vars: [], indices: [] };
    const botData = { positions: [], normals: [], uvs: [], meta: [], indices: [] };
    const hairData = { rootPos: [], outDir: [], uvs: [], meta: [], ranks: [] };
    const pollenData = { positions: [], meta: [] };
    const particleData = { positions: [], normals: [], uvs: [], meta: [], scatter: [] };

    // Collect open petals first so hair budget is proportional to each petal's edge length
    const openPetalSpecs = [];

    flowers.forEach((flower, fIdx) => {
      const m = flower.matrix;
      const petals = [];
      for (let i = 0; i < 3; i++) petals.push({ angle: (i / 3) * Math.PI * 2 + (rng() - 0.5) * 0.08, isInner: 0.0 });
      for (let i = 0; i < 3; i++) petals.push({ angle: ((i + 0.5) / 3) * Math.PI * 2 + (rng() - 0.5) * 0.08, isInner: 1.0 });

      petals.forEach((pInfo, pIdx) => {
        const isInner = pInfo.isInner > 0.5;
        // Break symmetry: unique per-petal shape & color variation
        const pParams = {
          length: (isInner ? 1.42 : 1.50) * (0.91 + rng() * 0.18),
          maxWidth: (isInner ? 0.43 : 0.50) * (0.90 + rng() * 0.20),
          flare: (isInner ? 0.85 : 0.94) + (rng() - 0.5) * 0.08,
          recurve: (isInner ? 0.54 : 0.62) * (0.82 + rng() * 0.36),
          droop: flower.wilt * (0.5 + rng() * 0.8) + (rng() - 0.5) * 0.08,
          ruffleAmp: 0.036 + rng() * 0.026,
          ruffleFreq: 12.5 + rng() * 6.0,
          twist: (rng() - 0.5) * 0.18,
          seed: rng() * 100.0 + pIdx * 17.3,
          isInner
        };

        const brightVar = 0.88 + rng() * 0.24;
        const hueVar = (rng() - 0.5) * 0.16;

        const ca = Math.cos(pInfo.angle), sa = Math.sin(pInfo.angle);
        const zOffset = isInner ? 0.045 : 0.0;
        const toFlowerLocal = (lp) => [lp[0] * ca - lp[1] * sa, lp[0] * sa + lp[1] * ca, lp[2] + zOffset];

        const baseVertex = petalData.positions.length / 3;
        const localPts = [];

        for (let iv = 0; iv <= cfg.vSegs; iv++) {
          const v = iv / cfg.vSegs;
          for (let iu = 0; iu <= cfg.uSegs; iu++) {
            const u = (iu / cfg.uSegs) * 2 - 1;
            const ev = evaluatePetalLocal(u, v, pParams, noise2D);
            const fl = toFlowerLocal(ev.pos);
            localPts.push(fl);

            petalData.positions.push(fl[0], fl[1], fl[2]);
            petalData.normals.push(0, 0, 1);
            petalData.uvs.push(u, v);
            petalData.meta.push(fIdx, pInfo.angle, pInfo.isInner, flower.budType);
            petalData.curvatures.push(ev.curvatureAO);
            petalData.vars.push(brightVar, hueVar, ev.thickness);
          }
        }

        const stride = cfg.uSegs + 1;
        const norms = new Array((cfg.vSegs + 1) * stride).fill(null).map(() => [0, 0, 0]);
        for (let iv = 0; iv < cfg.vSegs; iv++) {
          for (let iu = 0; iu < cfg.uSegs; iu++) {
            const a = iv * stride + iu, b = a + stride, c = b + 1, d = a + 1;
            petalData.indices.push(baseVertex + a, baseVertex + b, baseVertex + d);
            petalData.indices.push(baseVertex + b, baseVertex + c, baseVertex + d);
            const e1 = Vec3.sub(localPts[b], localPts[a]), e2 = Vec3.sub(localPts[d], localPts[a]);
            const fn = Vec3.cross(e1, e2);
            for (const idx of [a, b, c, d]) { norms[idx][0] += fn[0]; norms[idx][1] += fn[1]; norms[idx][2] += fn[2]; }
          }
        }
        for (let k = 0; k < norms.length; k++) {
          const n = Vec3.normalize(norms[k]);
          const ni = (baseVertex + k) * 3;
          petalData.normals[ni] = n[0]; petalData.normals[ni + 1] = n[1]; petalData.normals[ni + 2] = n[2];
        }

        if (flower.budType < 0.5) {
          openPetalSpecs.push({ fIdx, pInfo, pParams, ca, sa, toFlowerLocal, edgeWeight: pParams.length * flower.scale });
        }
      });

      // Stamens, Anthers, Pollen & 3-Lobed Pistil
      if (flower.budType < 0.5) {
        for (let s = 0; s < 6; s++) {
          const ang = (s / 6) * Math.PI * 2 + 0.25 + (rng() - 0.5) * 0.16;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const reach = 0.42 + rng() * 0.12;
          const len = 1.14 + rng() * 0.14;

          const p0 = Mat4.transformPoint(m, [0, 0, 0.03]);
          const p1 = Mat4.transformPoint(m, [ca * reach * 0.22, sa * reach * 0.22, len * 0.40]);
          const p2 = Mat4.transformPoint(m, [ca * reach * 0.72, sa * reach * 0.72, len * 0.84]);
          const p3 = Mat4.transformPoint(m, [ca * reach, sa * reach, len]);

          appendTube(botData, p0, p1, p2, p3, 0.017 * flower.scale, 0.010 * flower.scale, 14, 7, 1.0, fIdx);

          const antherDir = Mat4.transformDir(m, [-sa * 0.85 + ca * 0.15, ca * 0.85 + sa * 0.15, 0.30]);
          appendEllipsoid(botData, p3, antherDir, 0.032 * flower.scale, 0.026 * flower.scale, 0.095 * flower.scale, 8, 10, 2.0, fIdx);

          for (let pk = 0; pk < 14; pk++) {
            pollenData.positions.push(p3[0] + (rng() - 0.5) * 0.28, p3[1] + (rng() - 0.5) * 0.28, p3[2] + (rng() - 0.5) * 0.28);
            pollenData.meta.push(fIdx, rng() * 100.0, 0.4 + rng() * 0.8, rng());
          }
        }

        const pAng = rng() * Math.PI * 2;
        const pDrift = 0.12;
        const p0 = Mat4.transformPoint(m, [0, 0, 0.02]);
        const p1 = Mat4.transformPoint(m, [Math.cos(pAng) * pDrift * 0.3, Math.sin(pAng) * pDrift * 0.3, 0.48]);
        const p2 = Mat4.transformPoint(m, [Math.cos(pAng) * pDrift * 0.7, Math.sin(pAng) * pDrift * 0.7, 0.96]);
        const p3 = Mat4.transformPoint(m, [Math.cos(pAng) * pDrift, Math.sin(pAng) * pDrift, 1.34]);
        appendTube(botData, p0, p1, p2, p3, 0.024 * flower.scale, 0.016 * flower.scale, 16, 8, 1.0, fIdx);

        const p3Local = [Math.cos(pAng) * pDrift, Math.sin(pAng) * pDrift, 1.34];
        for (let lobe = 0; lobe < 3; lobe++) {
          const la = (lobe / 3) * Math.PI * 2 + pAng;
          const lobeCenter = Mat4.transformPoint(m, [p3Local[0] + Math.cos(la) * 0.022, p3Local[1] + Math.sin(la) * 0.022, p3Local[2] + 0.012]);
          const lobeDir = Mat4.transformDir(m, [Math.cos(la) * 0.55, Math.sin(la) * 0.55, 0.75]);
          appendEllipsoid(botData, lobeCenter, lobeDir, 0.024 * flower.scale, 0.022 * flower.scale, 0.028 * flower.scale, 6, 8, 3.0, fIdx);
        }
      }
    });

    // Proportional Per-Petal Hair Generation with Uniform Random Rank in [0, 1]
    const totalWeight = openPetalSpecs.reduce((acc, s) => acc + s.edgeWeight, 0);
    openPetalSpecs.forEach((spec) => {
      const count = Math.max(100, Math.round((spec.edgeWeight / totalWeight) * cfg.totalHairs));
      const { fIdx, pInfo, pParams, ca, sa, toFlowerLocal } = spec;

      for (let h = 0; h < count; h++) {
        // Uniform rank in [0, 1] within each petal so Hair Count slider reduces every petal evenly
        const rank = (h + rng()) / count;
        const isPeachFuzz = rng() < 0.16;
        let u, v, hairLen, isPeachFlag;

        if (isPeachFuzz) {
          u = (rng() * 2 - 1) * 0.78;
          v = 0.18 + rng() * 0.76;
          hairLen = 0.014 + rng() * 0.020;
          isPeachFlag = 1.0;
        } else {
          const side = rng() < 0.5 ? -1 : 1;
          const edgeBias = Math.pow(rng(), 3.2);
          u = side * (1.0 - edgeBias * 0.10);
          v = 0.16 + Math.pow(rng(), 0.92) * 0.83;
          const tipBoost = 0.65 + 0.85 * Math.pow(v, 1.4);
          hairLen = (0.028 + Math.pow(rng(), 1.1) * 0.095) * tipBoost;
          isPeachFlag = 0.0;
        }

        const ev = evaluatePetalLocal(u, v, pParams, noise2D);
        const rootFL = toFlowerLocal(ev.pos);

        const sideSign = u >= 0 ? 1 : -1;
        const jitterAng = (rng() - 0.5) * 1.22; // +-35 deg
        const caJ = Math.cos(jitterAng), saJ = Math.sin(jitterAng);
        let ox, oy, oz;
        if (isPeachFuzz) {
          ox = (rng() - 0.5) * 0.6; oy = (rng() - 0.3) * 0.6; oz = 0.85 + rng() * 0.4;
        } else {
          ox = sideSign * (0.85 * caJ - 0.15 * saJ);
          oy = 0.35 * saJ + (rng() - 0.2) * 0.35;
          oz = (rng() - 0.45) * 0.65;
        }
        const outLP = Vec3.normalize([ox, oy, oz]);
        const outFL = [outLP[0] * ca - outLP[1] * sa, outLP[0] * sa + outLP[1] * ca, outLP[2]];

        hairData.rootPos.push(rootFL[0], rootFL[1], rootFL[2]);
        hairData.outDir.push(outFL[0], outFL[1], outFL[2]);
        hairData.uvs.push(u, v);
        hairData.meta.push(fIdx, pInfo.angle, hairLen, isPeachFlag + rng() * 0.95);
        hairData.ranks.push(rank);
      }
    });

    // Stem, Pedicels & Waxy Leaves
    const stemBase = [0.05, -3.7, -0.90];
    const stemMid1 = [0.22, -1.7, -0.82];
    const stemMid2 = [0.08, 0.30, -0.64];
    const stemTop  = [0.16, 1.55, -0.45];
    appendTube(botData, stemBase, stemMid1, stemMid2, stemTop, 0.072, 0.042, 26, 10, 0.0);

    const attachTs = [0.76, 0.56, 0.30, 0.98, 0.24];
    flowers.forEach((flower, idx) => {
      const attachPt = evalBezier(stemBase, stemMid1, stemMid2, stemTop, attachTs[idx]);
      const fb = flower.pos;
      const mid1 = [attachPt[0] + (fb[0] - attachPt[0]) * 0.35, attachPt[1] + 0.24, attachPt[2] + (fb[2] - attachPt[2]) * 0.35];
      const mid2 = [fb[0] - flower.dir[0] * 0.35, fb[1] - flower.dir[1] * 0.35, fb[2] - flower.dir[2] * 0.35];
      appendTube(botData, attachPt, mid1, mid2, fb, 0.036, 0.025, 14, 8, 0.0, -1, (attachPt[1] + 3.5) / 5.5);
    });

    const leafSpecs = [
      { t: 0.16, dir: [-0.88, 0.22, 0.22],  len: 1.65, wid: 0.23, droop: 0.42 },
      { t: 0.22, dir: [0.90, 0.18, 0.18],   len: 1.70, wid: 0.24, droop: 0.44 },
      { t: 0.36, dir: [-0.78, 0.36, -0.25], len: 1.50, wid: 0.21, droop: 0.36 },
      { t: 0.44, dir: [0.82, 0.42, -0.22],  len: 1.55, wid: 0.22, droop: 0.34 },
      { t: 0.58, dir: [-0.58, 0.56, -0.35], len: 1.32, wid: 0.19, droop: 0.30 },
      { t: 0.68, dir: [0.66, 0.50, -0.30],  len: 1.35, wid: 0.20, droop: 0.28 },
      { t: 0.84, dir: [-0.46, 0.68, -0.20], len: 1.10, wid: 0.17, droop: 0.24 }
    ];
    leafSpecs.forEach((ls, idx) => {
      const origin = evalBezier(stemBase, stemMid1, stemMid2, stemTop, ls.t);
      const jitterDir = Vec3.normalize([ls.dir[0] + (rng() - 0.5) * 0.18, ls.dir[1] + (rng() - 0.5) * 0.14, ls.dir[2] + (rng() - 0.5) * 0.18]);
      appendLeaf(botData, origin, jitterDir, [0, 1, 0], ls.len, ls.wid, ls.droop, (rng() - 0.5) * 0.16, noise2D, idx * 7.1 + seed);
    });

    // Particle-to-Mesh Intro Cloud
    const totalPetalVerts = petalData.positions.length / 3;
    const step = Math.max(1, Math.floor(totalPetalVerts / cfg.particleCount));
    for (let i = 0; i < totalPetalVerts; i += step) {
      particleData.positions.push(petalData.positions[i * 3], petalData.positions[i * 3 + 1], petalData.positions[i * 3 + 2]);
      particleData.normals.push(petalData.normals[i * 3], petalData.normals[i * 3 + 1], petalData.normals[i * 3 + 2]);
      particleData.uvs.push(petalData.uvs[i * 2], petalData.uvs[i * 2 + 1]);
      particleData.meta.push(petalData.meta[i * 4], petalData.meta[i * 4 + 1], petalData.meta[i * 4 + 2], petalData.meta[i * 4 + 3]);
      particleData.scatter.push((rng() - 0.5) * 3.6, (rng() - 0.5) * 3.6, (rng() - 0.5) * 2.8, rng());
    }

    return { cfg, flowers, petalData, botData, hairData, pollenData, particleData };
  }

  global.LilyGeo = { QUALITY_PRESETS, Vec3, Mat4, generateScene };
})(window);
