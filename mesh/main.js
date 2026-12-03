/* ==========================================================================
   main.js — PBR Shadow Map, MRT SSAO, Flower-Emanating Streaks & Ranked Hairs
   ========================================================================== */

(function () {
  "use strict";

  const { QUALITY_PRESETS, Mat4, generateScene } = window.LilyGeo;
  const S = window.LilyShaders;

  const PRESETS = {
    stargazer: {
      throat: "#8a0a3c", mid: "#c8156a", edge: "#e8509a",
      stripe: "#c9d84a", speckle: "#24020d", anther: "#d66c1a",
      greenThroat: 0.85, yellowStripe: 0.88, stripeLen: 0.60,
      gradLen: 0.32, gradSoft: 0.35, hue: 0, warmth: 0.0, sat: 1.0
    },
    crimson: {
      throat: "#4a0312", mid: "#9e0b22", edge: "#d42038",
      stripe: "#b8c938", speckle: "#180105", anther: "#cc5214",
      greenThroat: 0.70, yellowStripe: 0.65, stripeLen: 0.50,
      gradLen: 0.38, gradSoft: 0.35, hue: 0, warmth: 0.25, sat: 1.05
    },
    sunset: {
      throat: "#7a1408", mid: "#d84a16", edge: "#f28e2b",
      stripe: "#e8d64a", speckle: "#3b0a02", anther: "#b83c0c",
      greenThroat: 0.45, yellowStripe: 0.80, stripeLen: 0.58,
      gradLen: 0.30, gradSoft: 0.38, hue: 0, warmth: 0.2, sat: 1.02
    },
    white: {
      throat: "#6e7c54", mid: "#d4d8cf", edge: "#e8eae4",
      stripe: "#b8cc4a", speckle: "#6b5a4e", anther: "#d47c1a",
      greenThroat: 0.95, yellowStripe: 0.78, stripeLen: 0.55,
      gradLen: 0.22, gradSoft: 0.30, hue: 0, warmth: 0.0, sat: 0.85
    },
    purple: {
      throat: "#2a0648", mid: "#6e1ca6", edge: "#b44ee0",
      stripe: "#a6cf4c", speckle: "#120124", anther: "#d97a1e",
      greenThroat: 0.75, yellowStripe: 0.75, stripeLen: 0.54,
      gradLen: 0.34, gradSoft: 0.36, hue: 0, warmth: -0.2, sat: 1.02
    },
    yellow: {
      throat: "#6e4e08", mid: "#d4a418", edge: "#f0d23c",
      stripe: "#88b824", speckle: "#3d1804", anther: "#b84410",
      greenThroat: 0.60, yellowStripe: 0.55, stripeLen: 0.48,
      gradLen: 0.26, gradSoft: 0.32, hue: 0, warmth: 0.1, sat: 1.0
    }
  };

  function hexToRgb01(hex) {
    const v = parseInt(hex.slice(1), 16);
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
  }

  const isPhone = window.innerWidth < 768;
  const isTouch = window.matchMedia("(pointer: coarse)").matches || ("ontouchstart" in window);
  const isTablet = isTouch && !isPhone && window.innerWidth < 1024;

  // --------------------------------------------------------------------------
  // 1. State
  // --------------------------------------------------------------------------
  const state = {
    seed: Math.floor(Math.random() * 1e9),
    speckleDensity: 1.20,
    speckleSize: 1.05,
    hairCountNorm: 1.0,
    hairLength: 1.05,
    streakIntensity: 1.0,
    streakLength: 260,
    streakRowHeight: 1.5,
    glitchAmount: 0.45,
    bloomStrength: 0.45,
    curl: 1.0,
    ruffle: 0.75,
    windStrength: 1.0,
    quality: isPhone ? "low" : isTablet ? "medium" : "cinematic",

    hueShiftDeg: 0,
    warmth: 0.0,
    saturation: 1.0,
    brightness: 1.0,
    contrast: 1.08,
    colorThroat: hexToRgb01("#8a0a3c"),
    colorMid: hexToRgb01("#c8156a"),
    colorEdge: hexToRgb01("#e8509a"),
    colorStripe: hexToRgb01("#c9d84a"),
    colorSpeckle: hexToRgb01("#24020d"),
    colorAnther: hexToRgb01("#d66c1a"),
    gradLength: 0.32,
    gradSoftness: 0.35,
    greenThroat: 0.85,
    yellowStripe: 0.88,
    stripeLen: 0.60,

    time: 0,
    introTime: 0,

    yaw: 0.0,
    pitch: 0.05,
    targetYaw: 0.0,
    targetPitch: 0.05,
    velYaw: 0.0,
    velPitch: 0.0,
    distance: 6.95,
    targetDistance: 6.95,
    parallaxX: 0,
    parallaxY: 0,
    targetParallaxX: 0,
    targetParallaxY: 0
  };

  // --------------------------------------------------------------------------
  // 2. WebGL2 Initialization
  // --------------------------------------------------------------------------
  const canvas = document.getElementById("gl-canvas");
  const gl = canvas.getContext("webgl2", {
    antialias: true,
    alpha: false,
    powerPreference: "high-performance"
  });

  if (!gl) {
    document.getElementById("webgl-fallback").classList.remove("hidden");
    document.getElementById("control-panel").style.display = "none";
    document.getElementById("hud-hint").style.display = "none";
    return;
  }

  const hasFloatFBO = !!gl.getExtension("EXT_color_buffer_float");

  // --------------------------------------------------------------------------
  // 3. Shader Compilation
  // --------------------------------------------------------------------------
  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error("Shader compile error:\n" + log);
    }
    return sh;
  }

  function createProgram(vsSrc, fsSrc) {
    const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error("Program link error:\n" + log);
    }
    return prog;
  }

  const programs = {
    shadowPetal: createProgram(S.SHADOW_PETAL_VERT, S.SHADOW_FRAG),
    shadowBot: createProgram(S.SHADOW_BOT_VERT, S.SHADOW_FRAG),
    petal: createProgram(S.PETAL_VERT, S.PETAL_FRAG),
    botanical: createProgram(S.BOTANICAL_VERT, S.BOTANICAL_FRAG),
    ssao: createProgram(S.QUAD_VERT, S.SSAO_FRAG),
    ssaoApply: createProgram(S.QUAD_VERT, S.SSAO_APPLY_FRAG),
    hair: createProgram(S.HAIR_VERT, S.HAIR_FRAG),
    pollen: createProgram(S.POLLEN_VERT, S.POLLEN_FRAG),
    particle: createProgram(S.PARTICLE_VERT, S.PARTICLE_FRAG),
    streakPost: createProgram(S.QUAD_VERT, S.STREAK_POST_FRAG),
    bright: createProgram(S.QUAD_VERT, S.BRIGHT_FRAG),
    blur: createProgram(S.QUAD_VERT, S.BLUR_FRAG),
    composite: createProgram(S.QUAD_VERT, S.COMPOSITE_FRAG)
  };

  function cacheUniforms(prog, names) {
    const map = {};
    for (const n of names) map[n] = gl.getUniformLocation(prog, n);
    return map;
  }

  const U = {
    shadowPetal: cacheUniforms(programs.shadowPetal, [
      "uLightViewProj", "uFlowerMatrices[0]", "uUnfold[0]", "uStemGrowth",
      "uTime", "uCurl", "uRuffle", "uWindStrength"
    ]),
    shadowBot: cacheUniforms(programs.shadowBot, [
      "uLightViewProj", "uStemGrowth", "uStamenGrowth", "uTime", "uWindStrength"
    ]),
    petal: cacheUniforms(programs.petal, [
      "uViewProj", "uView", "uLightViewProj", "uFlowerMatrices[0]", "uUnfold[0]", "uStemGrowth",
      "uTime", "uCurl", "uRuffle", "uWindStrength", "uCamPos", "uShadowMap",
      "uSpeckleDensity", "uSpeckleSize", "uPetalAlpha",
      "uColorThroat", "uColorMid", "uColorEdge", "uColorStripe", "uColorSpeckle",
      "uGradLength", "uGradSoftness", "uGreenThroatAmt", "uYellowStripeAmt",
      "uStripeLen", "uHueShiftRad", "uWarmth"
    ]),
    botanical: cacheUniforms(programs.botanical, [
      "uViewProj", "uView", "uLightViewProj", "uStemGrowth", "uStamenGrowth", "uTime",
      "uWindStrength", "uCamPos", "uShadowMap", "uStemLineProgress", "uColorAnther"
    ]),
    ssao: cacheUniforms(programs.ssao, ["uNormalDepthTex", "uProj", "uSampleCount"]),
    ssaoApply: cacheUniforms(programs.ssaoApply, ["uColorTex", "uSSAOTex"]),
    hair: cacheUniforms(programs.hair, [
      "uViewProj", "uFlowerMatrices[0]", "uUnfold[0]", "uStemGrowth", "uTime",
      "uCurl", "uRuffle", "uHairLength", "uHairGrowth", "uWindStrength", "uHairCountNorm", "uHairAlpha"
    ]),
    pollen: cacheUniforms(programs.pollen, ["uViewProj", "uTime", "uWindStrength", "uStamenGrowth"]),
    particle: cacheUniforms(programs.particle, [
      "uViewProj", "uFlowerMatrices[0]", "uUnfold[0]", "uStemGrowth", "uTime",
      "uCurl", "uRuffle", "uWindStrength", "uGather", "uParticleAlpha"
    ]),
    streakPost: cacheUniforms(programs.streakPost, [
      "uShadedTex", "uNormalDepthTex", "uResolution", "uTime", "uStreakIntensity", "uStreakLength",
      "uStreakRowHeight", "uGlitchAmount", "uStreakSweep", "uStreakSamples"
    ]),
    bright: cacheUniforms(programs.bright, ["uSceneTex"]),
    blur: cacheUniforms(programs.blur, ["uTex", "uDirection"]),
    composite: cacheUniforms(programs.composite, [
      "uSceneTex", "uBloomMip0", "uBloomMip1", "uBloomMip2",
      "uBloomStrength", "uSaturation", "uBrightness", "uContrast", "uTime"
    ])
  };

  // --------------------------------------------------------------------------
  // 4. GPU Buffers & Instanced VAOs
  // --------------------------------------------------------------------------
  let gpuScene = null;
  const emptyVAO = gl.createVertexArray();

  function createAttribBuffer(data, loc, size, divisor = 0) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    if (divisor > 0) gl.vertexAttribDivisor(loc, divisor);
    return buf;
  }

  function disposeScene() {
    if (!gpuScene) return;
    for (const b of gpuScene.buffers) gl.deleteBuffer(b);
    for (const v of gpuScene.vaos) gl.deleteVertexArray(v);
    gpuScene = null;
  }

  function rebuildScene() {
    disposeScene();
    const scene = generateScene(state.seed, state.quality);
    const buffers = [], vaos = [];

    // 1. Petals VAO
    const petalVAO = gl.createVertexArray();
    gl.bindVertexArray(petalVAO);
    buffers.push(createAttribBuffer(scene.petalData.positions, 0, 3));
    buffers.push(createAttribBuffer(scene.petalData.normals, 1, 3));
    buffers.push(createAttribBuffer(scene.petalData.uvs, 2, 2));
    buffers.push(createAttribBuffer(scene.petalData.meta, 3, 4));
    buffers.push(createAttribBuffer(scene.petalData.curvatures, 4, 1));
    buffers.push(createAttribBuffer(scene.petalData.vars, 5, 3));
    const petalIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, petalIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(scene.petalData.indices), gl.STATIC_DRAW);
    buffers.push(petalIBO);
    vaos.push(petalVAO);

    // 2. Ranked Instanced Hairs VAO
    const hairVAO = gl.createVertexArray();
    gl.bindVertexArray(hairVAO);
    buffers.push(createAttribBuffer([0.0, 0.25, 0.5, 0.75, 1.0], 0, 1, 0));
    buffers.push(createAttribBuffer(scene.hairData.rootPos, 1, 3, 1));
    buffers.push(createAttribBuffer(scene.hairData.outDir, 2, 3, 1));
    buffers.push(createAttribBuffer(scene.hairData.uvs, 3, 2, 1));
    buffers.push(createAttribBuffer(scene.hairData.meta, 4, 4, 1));
    buffers.push(createAttribBuffer(scene.hairData.ranks, 5, 1, 1));
    vaos.push(hairVAO);

    // 3. Botanical VAO
    const botVAO = gl.createVertexArray();
    gl.bindVertexArray(botVAO);
    buffers.push(createAttribBuffer(scene.botData.positions, 0, 3));
    buffers.push(createAttribBuffer(scene.botData.normals, 1, 3));
    buffers.push(createAttribBuffer(scene.botData.uvs, 2, 2));
    buffers.push(createAttribBuffer(scene.botData.meta, 3, 4));
    const botIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, botIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(scene.botData.indices), gl.STATIC_DRAW);
    buffers.push(botIBO);
    vaos.push(botVAO);

    // 4. Pollen VAO
    const pollenVAO = gl.createVertexArray();
    gl.bindVertexArray(pollenVAO);
    buffers.push(createAttribBuffer(scene.pollenData.positions, 0, 3));
    buffers.push(createAttribBuffer(scene.pollenData.meta, 1, 4));
    vaos.push(pollenVAO);

    // 5. Particle-to-Mesh VAO
    const particleVAO = gl.createVertexArray();
    gl.bindVertexArray(particleVAO);
    buffers.push(createAttribBuffer(scene.particleData.positions, 0, 3));
    buffers.push(createAttribBuffer(scene.particleData.normals, 1, 3));
    buffers.push(createAttribBuffer(scene.particleData.uvs, 2, 2));
    buffers.push(createAttribBuffer(scene.particleData.meta, 3, 4));
    buffers.push(createAttribBuffer(scene.particleData.scatter, 4, 4));
    vaos.push(particleVAO);

    gl.bindVertexArray(null);

    const flowerMatricesFlat = new Float32Array(5 * 16);
    for (let i = 0; i < 5; i++) flowerMatricesFlat.set(scene.flowers[i].matrix, i * 16);

    gpuScene = {
      cfg: scene.cfg,
      flowers: scene.flowers,
      flowerMatricesFlat,
      petalVAO,
      petalIndexCount: scene.petalData.indices.length,
      hairVAO,
      hairCount: scene.hairData.ranks.length,
      botVAO,
      botIndexCount: scene.botData.indices.length,
      pollenVAO,
      pollenCount: scene.pollenData.positions.length / 3,
      particleVAO,
      particleCount: scene.particleData.positions.length / 3,
      buffers,
      vaos
    };
  }

  // --------------------------------------------------------------------------
  // 5. Shadow, MRT, SSAO, Shaded, Streak & 3-Mip Bloom Framebuffers
  // --------------------------------------------------------------------------
  let fboRes = null;

  function createColorTex(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const internalFmt = hasFloatFBO ? gl.RGBA16F : gl.RGBA8;
    const type = hasFloatFBO ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function createSimpleFBO(w, h) {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const tex = createColorTex(w, h);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, w, h };
  }

  function disposeFBOs() {
    if (!fboRes) return;
    gl.deleteFramebuffer(fboRes.shadow.fbo);
    gl.deleteTexture(fboRes.shadow.tex);

    gl.deleteFramebuffer(fboRes.mrt.fbo);
    gl.deleteTexture(fboRes.mrt.colorTex);
    gl.deleteTexture(fboRes.mrt.normalDepthTex);
    gl.deleteRenderbuffer(fboRes.mrt.depthRbo);

    gl.deleteFramebuffer(fboRes.ssao.fbo);
    gl.deleteTexture(fboRes.ssao.tex);

    gl.deleteFramebuffer(fboRes.shaded.fbo);
    gl.deleteTexture(fboRes.shaded.tex);

    gl.deleteFramebuffer(fboRes.streaked.fbo);
    gl.deleteTexture(fboRes.streaked.tex);

    for (const m of fboRes.mips) {
      gl.deleteFramebuffer(m.a.fbo); gl.deleteTexture(m.a.tex);
      gl.deleteFramebuffer(m.b.fbo); gl.deleteTexture(m.b.tex);
    }
    fboRes = null;
  }

  function resize() {
    const preset = QUALITY_PRESETS[state.quality] || QUALITY_PRESETS.cinematic;
    const dpr = Math.min(window.devicePixelRatio || 1, isPhone || isTablet ? Math.min(1.5, preset.dprMax) : Math.min(2.0, preset.dprMax));
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));

    if (canvas.width === w && canvas.height === h && fboResourcesCheck(preset)) return;
    canvas.width = w;
    canvas.height = h;
    disposeFBOs();

    // 1. Shadow Map FBO
    const sSize = preset.shadowSize;
    const shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    const shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, sSize, sSize, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);

    // 2. MRT Scene FBO (HDR color + Normal/Depth + Depth RBO)
    const mrtFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, mrtFBO);
    const colorTex = createColorTex(w, h);
    const normalDepthTex = createColorTex(w, h);
    const depthRbo = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRbo);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, normalDepthTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRbo);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);

    // 3. Shaded FBO (shares depthRbo so hairs/pollen depth-test against opaque flowers!)
    const shadedFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadedFBO);
    const shadedTex = createColorTex(w, h);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadedTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRbo);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // 4. SSAO, Streaked & 3-Mip Bloom FBOs
    const ssao = createSimpleFBO(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    const streaked = createSimpleFBO(w, h);
    const mips = [];
    for (let i = 0; i < 3; i++) {
      const div = 2 << i;
      mips.push({
        a: createSimpleFBO(Math.max(1, Math.floor(w / div)), Math.max(1, Math.floor(h / div))),
        b: createSimpleFBO(Math.max(1, Math.floor(w / div)), Math.max(1, Math.floor(h / div)))
      });
    }

    fboRes = {
      shadow: { fbo: shadowFBO, tex: shadowTex, size: sSize },
      mrt: { fbo: mrtFBO, colorTex, normalDepthTex, depthRbo, w, h },
      ssao,
      shaded: { fbo: shadedFBO, tex: shadedTex, w, h },
      streaked,
      mips
    };
  }

  function fboResourcesCheck(preset) {
    return fboRes && fboRes.shadow.size === preset.shadowSize;
  }

  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => { resize(); setTimeout(resize, 120); });

  // --------------------------------------------------------------------------
  // 6. Interaction (1-finger orbit, 2-finger pinch zoom, double-tap reset)
  // --------------------------------------------------------------------------
  const activePtrs = new Map();
  let prevPinch = 0, lastX = 0, lastY = 0, dragMoved = 0;
  let lastTapTime = 0, lastTapX = 0, lastTapY = 0;

  if (isTouch) {
    const hint = document.getElementById("hud-hint");
    if (hint) {
      hint.innerHTML = '<span>Drag to orbit</span><span class="dot">•</span><span>Pinch to zoom</span><span class="dot">•</span><span>Double-tap to reset</span>';
    }
  }

  canvas.addEventListener("pointerdown", (e) => {
    activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (activePtrs.size === 1) {
      lastX = e.clientX; lastY = e.clientY; dragMoved = 0;
      state.velYaw = 0; state.velPitch = 0;
      const nowT = performance.now();
      if (nowT - lastTapTime < 320 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 28) {
        state.targetYaw = 0.0;
        state.targetPitch = 0.05;
        state.targetDistance = 6.95;
        lastTapTime = 0;
      } else {
        lastTapTime = nowT; lastTapX = e.clientX; lastTapY = e.clientY;
      }
    } else if (activePtrs.size === 2) {
      const [a, b] = [...activePtrs.values()];
      prevPinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = (e.clientY / window.innerHeight) * 2 - 1;
    state.targetParallaxX = nx * 0.14;
    state.targetParallaxY = -ny * 0.09;
    if (!activePtrs.has(e.pointerId)) return;
    activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePtrs.size === 1) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      dragMoved += Math.hypot(dx, dy);
      state.velYaw = dx * 0.0065;
      state.velPitch = dy * 0.0055;
      state.targetYaw += state.velYaw;
      state.targetPitch = Math.max(-0.55, Math.min(0.65, state.targetPitch + state.velPitch));
    } else if (activePtrs.size === 2) {
      const [a, b] = [...activePtrs.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (prevPinch > 0) {
        state.targetDistance = Math.max(3.4, Math.min(11.0, state.targetDistance - (dist - prevPinch) * 0.015));
      }
      prevPinch = dist;
    }
  });

  function onPtrUp(e) {
    if (activePtrs.size === 1 && dragMoved < 6 && !isTouch) {
      state.seed = Math.floor(Math.random() * 1e9);
      state.introTime = 0;
      rebuildScene();
    }
    activePtrs.delete(e.pointerId);
    if (activePtrs.size < 2) prevPinch = 0;
    try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
  }
  canvas.addEventListener("pointerup", onPtrUp);
  canvas.addEventListener("pointercancel", onPtrUp);

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    state.targetDistance = Math.max(3.4, Math.min(11.0, state.targetDistance + e.deltaY * 0.004));
  }, { passive: false });

  // --------------------------------------------------------------------------
  // 7. Control Panel Wiring
  // --------------------------------------------------------------------------
  const panel = document.getElementById("control-panel");
  const panelHeader = panel.querySelector(".panel-header");
  const toggleBtn = document.getElementById("toggle-panel");
  if (isPhone) {
    panel.classList.add("collapsed");
    toggleBtn.setAttribute("aria-expanded", "false");
  }
  panelHeader.addEventListener("click", () => {
    const collapsed = panel.classList.toggle("collapsed");
    toggleBtn.setAttribute("aria-expanded", String(!collapsed));
  });

  function bindSlider(id, outId, decimals, onChange, suffix = "", scaleDisplay = 1) {
    const input = document.getElementById(id);
    const out = document.getElementById(outId);
    input.addEventListener("input", () => {
      const val = parseFloat(input.value);
      const disp = val * scaleDisplay;
      out.textContent = (decimals === 0 ? String(Math.round(disp)) : disp.toFixed(decimals)) + suffix;
      onChange(val);
    });
  }

  function setSliderUI(id, outId, val, decimals, suffix = "") {
    document.getElementById(id).value = val;
    document.getElementById(outId).textContent = (decimals === 0 ? String(Math.round(val)) : val.toFixed(decimals)) + suffix;
  }

  bindSlider("ctrl-hue", "val-hue", 0, (v) => { state.hueShiftDeg = v; }, "°");
  bindSlider("ctrl-warmth", "val-warmth", 2, (v) => { state.warmth = v; });
  bindSlider("ctrl-sat", "val-sat", 2, (v) => { state.saturation = v; });
  bindSlider("ctrl-bright", "val-bright", 2, (v) => { state.brightness = v; });
  bindSlider("ctrl-contrast", "val-contrast", 2, (v) => { state.contrast = v; });
  bindSlider("ctrl-grad-len", "val-grad-len", 2, (v) => { state.gradLength = v; });
  bindSlider("ctrl-grad-soft", "val-grad-soft", 2, (v) => { state.gradSoftness = v; });
  bindSlider("ctrl-green-throat", "val-green-throat", 2, (v) => { state.greenThroat = v; });
  bindSlider("ctrl-yellow-stripe", "val-yellow-stripe", 2, (v) => { state.yellowStripe = v; });
  bindSlider("ctrl-stripe-len", "val-stripe-len", 2, (v) => { state.stripeLen = v; });

  function bindColor(id, key) {
    const el = document.getElementById(id);
    el.addEventListener("input", () => { state[key] = hexToRgb01(el.value); });
  }
  bindColor("col-throat", "colorThroat");
  bindColor("col-mid", "colorMid");
  bindColor("col-edge", "colorEdge");
  bindColor("col-stripe", "colorStripe");
  bindColor("col-speckle", "colorSpeckle");
  bindColor("col-anther", "colorAnther");

  document.getElementById("ctrl-preset").addEventListener("change", (e) => {
    const p = PRESETS[e.target.value];
    if (!p) return;
    state.colorThroat = hexToRgb01(p.throat); document.getElementById("col-throat").value = p.throat;
    state.colorMid = hexToRgb01(p.mid); document.getElementById("col-mid").value = p.mid;
    state.colorEdge = hexToRgb01(p.edge); document.getElementById("col-edge").value = p.edge;
    state.colorStripe = hexToRgb01(p.stripe); document.getElementById("col-stripe").value = p.stripe;
    state.colorSpeckle = hexToRgb01(p.speckle); document.getElementById("col-speckle").value = p.speckle;
    state.colorAnther = hexToRgb01(p.anther); document.getElementById("col-anther").value = p.anther;

    state.greenThroat = p.greenThroat; setSliderUI("ctrl-green-throat", "val-green-throat", p.greenThroat, 2);
    state.yellowStripe = p.yellowStripe; setSliderUI("ctrl-yellow-stripe", "val-yellow-stripe", p.yellowStripe, 2);
    state.stripeLen = p.stripeLen; setSliderUI("ctrl-stripe-len", "val-stripe-len", p.stripeLen, 2);
    state.gradLength = p.gradLen; setSliderUI("ctrl-grad-len", "val-grad-len", p.gradLen, 2);
    state.gradSoftness = p.gradSoft; setSliderUI("ctrl-grad-soft", "val-grad-soft", p.gradSoft, 2);
    state.hueShiftDeg = p.hue; setSliderUI("ctrl-hue", "val-hue", p.hue, 0, "°");
    state.warmth = p.warmth; setSliderUI("ctrl-warmth", "val-warmth", p.warmth, 2);
    state.saturation = p.sat; setSliderUI("ctrl-sat", "val-sat", p.sat, 2);
  });

  bindSlider("ctrl-speckles", "val-speckles", 2, (v) => { state.speckleDensity = v; });
  bindSlider("ctrl-speckle-size", "val-speckle-size", 2, (v) => { state.speckleSize = v; });
  bindSlider("ctrl-hair-count", "val-hair-count", 0, (v) => { state.hairCountNorm = v; }, "%", 100);
  bindSlider("ctrl-hair-len", "val-hair-len", 2, (v) => { state.hairLength = v; });
  bindSlider("ctrl-streaks", "val-streaks", 2, (v) => { state.streakIntensity = v; });
  bindSlider("ctrl-streak-len", "val-streak-len", 0, (v) => { state.streakLength = v; }, " px");
  bindSlider("ctrl-streak-thick", "val-streak-thick", 2, (v) => { state.streakRowHeight = v; }, " px");
  bindSlider("ctrl-glitch", "val-glitch", 2, (v) => { state.glitchAmount = v; });
  bindSlider("ctrl-bloom", "val-bloom", 2, (v) => { state.bloomStrength = v; });
  bindSlider("ctrl-curl", "val-curl", 2, (v) => { state.curl = v; });
  bindSlider("ctrl-ruffle", "val-ruffle", 2, (v) => { state.ruffle = v; });
  bindSlider("ctrl-wind", "val-wind", 2, (v) => { state.windStrength = v; });

  const qualBtns = {
    low: document.getElementById("qual-low"),
    medium: document.getElementById("qual-med"),
    high: document.getElementById("qual-high"),
    cinematic: document.getElementById("qual-cinematic")
  };

  function setQuality(q) {
    state.quality = q;
    for (const k of Object.keys(qualBtns)) qualBtns[k].classList.toggle("active", k === q);
    resize();
    rebuildScene();
  }

  for (const k of Object.keys(qualBtns)) qualBtns[k].classList.toggle("active", k === state.quality);
  qualBtns.low.addEventListener("click", () => setQuality("low"));
  qualBtns.medium.addEventListener("click", () => setQuality("medium"));
  qualBtns.high.addEventListener("click", () => setQuality("high"));
  qualBtns.cinematic.addEventListener("click", () => setQuality("cinematic"));

  document.getElementById("btn-replay").addEventListener("click", () => { state.introTime = 0; });
  document.getElementById("btn-seed").addEventListener("click", () => {
    state.seed = Math.floor(Math.random() * 1e9);
    state.introTime = 0;
    rebuildScene();
  });

  // --------------------------------------------------------------------------
  // 8. Render Loop
  // --------------------------------------------------------------------------
  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }
  function springEase(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return Math.pow(2, -9 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3.2)) + 1;
  }

  rebuildScene();
  resize();

  const lightProj = Mat4.ortho(-3.6, 3.6, -3.6, 3.6, 0.5, 16.0);
  const lightView = Mat4.lookAt([-4.2, 5.0, 4.8], [0.05, 0.2, 0.0], [0, 1, 0]);
  const lightViewProj = Mat4.multiply(lightProj, lightView);

  let lastTime = performance.now();
  let tabHidden = document.hidden;
  document.addEventListener("visibilitychange", () => {
    tabHidden = document.hidden;
    if (!tabHidden) lastTime = performance.now();
  });

  function frame(now) {
    requestAnimationFrame(frame);
    if (tabHidden) return;
    const dt = Math.min(0.05, (now - lastTime) * 0.001);
    lastTime = now;
    state.time += dt;
    state.introTime += dt;

    if (activePtrs.size === 0) {
      state.targetYaw += state.velYaw;
      state.targetPitch = Math.max(-0.55, Math.min(0.65, state.targetPitch + state.velPitch));
      const friction = Math.exp(-5.0 * dt);
      state.velYaw *= friction; state.velPitch *= friction;
    }

    const damp = 1.0 - Math.exp(-9.0 * dt);
    state.yaw += (state.targetYaw - state.yaw) * damp;
    state.pitch += (state.targetPitch - state.pitch) * damp;
    state.distance += (state.targetDistance - state.distance) * damp;
    state.parallaxX += (state.targetParallaxX - state.parallaxX) * damp;
    state.parallaxY += (state.targetParallaxY - state.parallaxY) * damp;

    const it = state.introTime;
    const streakSweep = smoothstep(0.0, 1.4, it);
    const stemGrowth = smoothstep(0.7, 2.7, it);
    const stemLineProgress = smoothstep(0.8, 2.9, it);
    const gather = smoothstep(2.0, 4.8, it);
    const petalAlpha = smoothstep(3.1, 4.9, it);
    const particleAlpha = smoothstep(1.9, 2.7, it) * (1.0 - smoothstep(4.2, 5.5, it));
    const hairGrowth = smoothstep(4.6, 6.7, it);
    const stamenGrowth = smoothstep(4.8, 6.8, it);
    const bloomRamp = smoothstep(5.5, 7.9, it);
    const bloomBreath = 1.0 + 0.07 * Math.sin(state.time * 0.75);

    const unfoldArr = new Float32Array(5);
    for (let i = 0; i < 5; i++) {
      const f = gpuScene.flowers[i];
      const rawT = Math.max(0, Math.min(1, (it - (2.4 + f.phase)) / 2.8));
      unfoldArr[i] = springEase(rawT) * f.bloomMax;
    }

    const totalYaw = state.yaw + state.parallaxX;
    const totalPitch = state.pitch + state.parallaxY;
    const target = [0.05, 0.22, 0.0];
    const camPos = [
      target[0] + state.distance * Math.sin(totalYaw) * Math.cos(totalPitch),
      target[1] + state.distance * Math.sin(totalPitch),
      target[2] + state.distance * Math.cos(totalYaw) * Math.cos(totalPitch)
    ];

    const aspect = canvas.width / canvas.height;
    const proj = Mat4.perspective((42 * Math.PI) / 180, aspect, 0.1, 40.0);
    const view = Mat4.lookAt(camPos, target, [0, 1, 0]);
    const viewProj = Mat4.multiply(proj, view);

    // ------------------------------------------------------------------------
    // PASS 1: Key Light Shadow Map
    // ------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboRes.shadow.fbo);
    gl.viewport(0, 0, fboRes.shadow.size, fboRes.shadow.size);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    if (petalAlpha > 0.01) {
      gl.useProgram(programs.shadowPetal);
      gl.uniformMatrix4fv(U.shadowPetal["uLightViewProj"], false, lightViewProj);
      gl.uniformMatrix4fv(U.shadowPetal["uFlowerMatrices[0]"], false, gpuScene.flowerMatricesFlat);
      gl.uniform1fv(U.shadowPetal["uUnfold[0]"], unfoldArr);
      gl.uniform1f(U.shadowPetal["uStemGrowth"], stemGrowth);
      gl.uniform1f(U.shadowPetal["uTime"], state.time);
      gl.uniform1f(U.shadowPetal["uCurl"], state.curl);
      gl.uniform1f(U.shadowPetal["uRuffle"], state.ruffle);
      gl.uniform1f(U.shadowPetal["uWindStrength"], state.windStrength);
      gl.bindVertexArray(gpuScene.petalVAO);
      gl.drawElements(gl.TRIANGLES, gpuScene.petalIndexCount, gl.UNSIGNED_INT, 0);
    }

    if (stemLineProgress > 0.005) {
      gl.useProgram(programs.shadowBot);
      gl.uniformMatrix4fv(U.shadowBot["uLightViewProj"], false, lightViewProj);
      gl.uniform1f(U.shadowBot["uStemGrowth"], stemGrowth);
      gl.uniform1f(U.shadowBot["uStamenGrowth"], stamenGrowth);
      gl.uniform1f(U.shadowBot["uTime"], state.time);
      gl.uniform1f(U.shadowBot["uWindStrength"], state.windStrength);
      gl.bindVertexArray(gpuScene.botVAO);
      gl.drawElements(gl.TRIANGLES, gpuScene.botIndexCount, gl.UNSIGNED_INT, 0);
    }

    // ------------------------------------------------------------------------
    // PASS 2: MRT Scene Pass (HDR Color + View Normal/Depth)
    // ------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboRes.mrt.fbo);
    gl.viewport(0, 0, fboRes.mrt.w, fboRes.mrt.h);
    gl.clearColor(0.0, 0.0, 0.0, 0.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.shadow.tex);

    if (stemLineProgress > 0.005) {
      if (stamenGrowth < 0.99 || stemLineProgress < 0.99) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.disable(gl.BLEND);
      }
      gl.useProgram(programs.botanical);
      gl.uniformMatrix4fv(U.botanical["uViewProj"], false, viewProj);
      gl.uniformMatrix4fv(U.botanical["uView"], false, view);
      gl.uniformMatrix4fv(U.botanical["uLightViewProj"], false, lightViewProj);
      gl.uniform1f(U.botanical["uStemGrowth"], stemGrowth);
      gl.uniform1f(U.botanical["uStamenGrowth"], stamenGrowth);
      gl.uniform1f(U.botanical["uTime"], state.time);
      gl.uniform1f(U.botanical["uWindStrength"], state.windStrength);
      gl.uniform3fv(U.botanical["uCamPos"], camPos);
      gl.uniform1i(U.botanical["uShadowMap"], 0);
      gl.uniform1f(U.botanical["uStemLineProgress"], stemLineProgress);
      gl.uniform3fv(U.botanical["uColorAnther"], state.colorAnther);
      gl.bindVertexArray(gpuScene.botVAO);
      gl.drawElements(gl.TRIANGLES, gpuScene.botIndexCount, gl.UNSIGNED_INT, 0);
    }

    if (petalAlpha > 0.01) {
      gl.disable(gl.BLEND);
      gl.useProgram(programs.petal);
      gl.uniformMatrix4fv(U.petal["uViewProj"], false, viewProj);
      gl.uniformMatrix4fv(U.petal["uView"], false, view);
      gl.uniformMatrix4fv(U.petal["uLightViewProj"], false, lightViewProj);
      gl.uniformMatrix4fv(U.petal["uFlowerMatrices[0]"], false, gpuScene.flowerMatricesFlat);
      gl.uniform1fv(U.petal["uUnfold[0]"], unfoldArr);
      gl.uniform1f(U.petal["uStemGrowth"], stemGrowth);
      gl.uniform1f(U.petal["uTime"], state.time);
      gl.uniform1f(U.petal["uCurl"], state.curl);
      gl.uniform1f(U.petal["uRuffle"], state.ruffle);
      gl.uniform1f(U.petal["uWindStrength"], state.windStrength);
      gl.uniform3fv(U.petal["uCamPos"], camPos);
      gl.uniform1i(U.petal["uShadowMap"], 0);
      gl.uniform1f(U.petal["uSpeckleDensity"], state.speckleDensity);
      gl.uniform1f(U.petal["uSpeckleSize"], state.speckleSize);
      gl.uniform1f(U.petal["uPetalAlpha"], petalAlpha);
      gl.uniform3fv(U.petal["uColorThroat"], state.colorThroat);
      gl.uniform3fv(U.petal["uColorMid"], state.colorMid);
      gl.uniform3fv(U.petal["uColorEdge"], state.colorEdge);
      gl.uniform3fv(U.petal["uColorStripe"], state.colorStripe);
      gl.uniform3fv(U.petal["uColorSpeckle"], state.colorSpeckle);
      gl.uniform1f(U.petal["uGradLength"], state.gradLength);
      gl.uniform1f(U.petal["uGradSoftness"], state.gradSoftness);
      gl.uniform1f(U.petal["uGreenThroatAmt"], state.greenThroat);
      gl.uniform1f(U.petal["uYellowStripeAmt"], state.yellowStripe);
      gl.uniform1f(U.petal["uStripeLen"], state.stripeLen);
      gl.uniform1f(U.petal["uHueShiftRad"], (state.hueShiftDeg * Math.PI) / 180.0);
      gl.uniform1f(U.petal["uWarmth"], state.warmth);
      gl.bindVertexArray(gpuScene.petalVAO);
      gl.drawElements(gl.TRIANGLES, gpuScene.petalIndexCount, gl.UNSIGNED_INT, 0);
    }

    // ------------------------------------------------------------------------
    // PASS 3: SSAO Computation
    // ------------------------------------------------------------------------
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVAO);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fboRes.ssao.fbo);
    gl.viewport(0, 0, fboRes.ssao.w, fboRes.ssao.h);
    gl.useProgram(programs.ssao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.mrt.normalDepthTex);
    gl.uniform1i(U.ssao["uNormalDepthTex"], 0);
    gl.uniformMatrix4fv(U.ssao["uProj"], false, proj);
    gl.uniform1i(U.ssao["uSampleCount"], gpuScene.cfg.ssaoSamples);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ------------------------------------------------------------------------
    // PASS 4: Shaded FBO (Apply SSAO + Render Ranked Hairs, Pollen, Particles)
    // ------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboRes.shaded.fbo);
    gl.viewport(0, 0, fboRes.shaded.w, fboRes.shaded.h);
    gl.useProgram(programs.ssaoApply);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.mrt.colorTex);
    gl.uniform1i(U.ssaoApply["uColorTex"], 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.ssao.tex);
    gl.uniform1i(U.ssaoApply["uSSAOTex"], 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Render depth-tested hairs, particles & pollen into shaded.fbo (shares depthRbo)
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    if (particleAlpha > 0.01) {
      gl.useProgram(programs.particle);
      gl.uniformMatrix4fv(U.particle["uViewProj"], false, viewProj);
      gl.uniformMatrix4fv(U.particle["uFlowerMatrices[0]"], false, gpuScene.flowerMatricesFlat);
      gl.uniform1fv(U.particle["uUnfold[0]"], unfoldArr);
      gl.uniform1f(U.particle["uStemGrowth"], stemGrowth);
      gl.uniform1f(U.particle["uTime"], state.time);
      gl.uniform1f(U.particle["uCurl"], state.curl);
      gl.uniform1f(U.particle["uRuffle"], state.ruffle);
      gl.uniform1f(U.particle["uWindStrength"], state.windStrength);
      gl.uniform1f(U.particle["uGather"], gather);
      gl.uniform1f(U.particle["uParticleAlpha"], particleAlpha);
      gl.bindVertexArray(gpuScene.particleVAO);
      gl.drawArrays(gl.POINTS, 0, gpuScene.particleCount);
    }

    if (hairGrowth > 0.01 && state.hairCountNorm > 0.001 && gpuScene.hairCount > 0) {
      gl.useProgram(programs.hair);
      gl.uniformMatrix4fv(U.hair["uViewProj"], false, viewProj);
      gl.uniformMatrix4fv(U.hair["uFlowerMatrices[0]"], false, gpuScene.flowerMatricesFlat);
      gl.uniform1fv(U.hair["uUnfold[0]"], unfoldArr);
      gl.uniform1f(U.hair["uStemGrowth"], stemGrowth);
      gl.uniform1f(U.hair["uTime"], state.time);
      gl.uniform1f(U.hair["uCurl"], state.curl);
      gl.uniform1f(U.hair["uRuffle"], state.ruffle);
      gl.uniform1f(U.hair["uHairLength"], state.hairLength);
      gl.uniform1f(U.hair["uHairGrowth"], hairGrowth);
      gl.uniform1f(U.hair["uWindStrength"], state.windStrength);
      gl.uniform1f(U.hair["uHairCountNorm"], state.hairCountNorm);
      gl.uniform1f(U.hair["uHairAlpha"], hairGrowth);
      gl.bindVertexArray(gpuScene.hairVAO);
      gl.drawArraysInstanced(gl.LINE_STRIP, 0, 5, gpuScene.hairCount);
    }

    if (stamenGrowth > 0.01) {
      gl.useProgram(programs.pollen);
      gl.uniformMatrix4fv(U.pollen["uViewProj"], false, viewProj);
      gl.uniform1f(U.pollen["uTime"], state.time);
      gl.uniform1f(U.pollen["uWindStrength"], state.windStrength);
      gl.uniform1f(U.pollen["uStamenGrowth"], stamenGrowth);
      gl.bindVertexArray(gpuScene.pollenVAO);
      gl.drawArrays(gl.POINTS, 0, gpuScene.pollenCount);
    }

    gl.depthMask(true);

    // ------------------------------------------------------------------------
    // PASS 5: Flower-Emanating Screen-Space Horizontal Streaks
    // ------------------------------------------------------------------------
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVAO);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fboRes.streaked.fbo);
    gl.viewport(0, 0, fboRes.streaked.w, fboRes.streaked.h);
    gl.useProgram(programs.streakPost);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.shaded.tex);
    gl.uniform1i(U.streakPost["uShadedTex"], 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.mrt.normalDepthTex);
    gl.uniform1i(U.streakPost["uNormalDepthTex"], 1);
    gl.uniform2f(U.streakPost["uResolution"], fboRes.streaked.w, fboRes.streaked.h);
    gl.uniform1f(U.streakPost["uTime"], state.time);
    gl.uniform1f(U.streakPost["uStreakIntensity"], state.streakIntensity);
    gl.uniform1f(U.streakPost["uStreakLength"], state.streakLength);
    gl.uniform1f(U.streakPost["uStreakRowHeight"], state.streakRowHeight);
    gl.uniform1f(U.streakPost["uGlitchAmount"], state.glitchAmount);
    gl.uniform1f(U.streakPost["uStreakSweep"], streakSweep);
    gl.uniform1i(U.streakPost["uStreakSamples"], gpuScene.cfg.streakSamples);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ------------------------------------------------------------------------
    // PASS 6: 3-Mip Bloom + Composite
    // ------------------------------------------------------------------------
    const mip0 = fboRes.mips[0];
    gl.bindFramebuffer(gl.FRAMEBUFFER, mip0.a.fbo);
    gl.viewport(0, 0, mip0.a.w, mip0.a.h);
    gl.useProgram(programs.bright);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.streaked.tex);
    gl.uniform1i(U.bright["uSceneTex"], 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(programs.blur);
    gl.uniform1i(U.blur["uTex"], 0);
    const activeMips = gpuScene.cfg.bloomMips;
    for (let m = 0; m < 3; m++) {
      const mip = fboRes.mips[m];
      gl.viewport(0, 0, mip.a.w, mip.a.h);
      if (m > 0) {
        const prev = fboRes.mips[m - 1].a;
        gl.bindFramebuffer(gl.FRAMEBUFFER, mip.a.fbo);
        gl.bindTexture(gl.TEXTURE_2D, prev.tex);
        gl.uniform2f(U.blur["uDirection"], 1.0 / prev.w, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (m < activeMips) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, mip.b.fbo);
        gl.bindTexture(gl.TEXTURE_2D, mip.a.tex);
        gl.uniform2f(U.blur["uDirection"], 1.0 / mip.a.w, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, mip.a.fbo);
        gl.bindTexture(gl.TEXTURE_2D, mip.b.tex);
        gl.uniform2f(U.blur["uDirection"], 0.0, 1.0 / mip.a.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(programs.composite);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.streaked.tex);
    gl.uniform1i(U.composite["uSceneTex"], 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.mips[0].a.tex);
    gl.uniform1i(U.composite["uBloomMip0"], 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.mips[1].a.tex);
    gl.uniform1i(U.composite["uBloomMip1"], 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, fboRes.mips[2].a.tex);
    gl.uniform1i(U.composite["uBloomMip2"], 3);

    gl.uniform1f(U.composite["uBloomStrength"], state.bloomStrength * bloomRamp * bloomBreath);
    gl.uniform1f(U.composite["uSaturation"], state.saturation);
    gl.uniform1f(U.composite["uBrightness"], state.brightness);
    gl.uniform1f(U.composite["uContrast"], state.contrast);
    gl.uniform1f(U.composite["uTime"], state.time);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  requestAnimationFrame(frame);
})();
