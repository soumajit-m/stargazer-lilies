/* ==========================================================================
   shaders.js — GLSL ES 3.00 Shaders
   ========================================================================== */

(function (global) {
  "use strict";

  const GLSL_UNFOLD_FN = /* glsl */ `
    void unfoldPetal(
      inout vec3 flPos,
      inout vec3 flNorm,
      float petalAngle,
      float unfold,
      vec2 pUV,
      float time,
      float fIdx,
      float curlAmt,
      float ruffleAmt,
      float windStrength
    ) {
      float ca = cos(petalAngle);
      float sa = sin(petalAngle);

      vec3 lp = vec3(flPos.x * ca + flPos.y * sa, -flPos.x * sa + flPos.y * ca, flPos.z);
      vec3 ln = vec3(flNorm.x * ca + flNorm.y * sa, -flNorm.x * sa + flNorm.y * ca, flNorm.z);

      float v = clamp(pUV.y, 0.0, 1.0);
      float u = pUV.x;

      lp.z -= (curlAmt - 1.0) * 0.65 * pow(v, 2.05);
      float edgeMask = pow(abs(u), 1.8) * pow(sin(3.14159 * v), 1.1) * (0.35 + 0.65 * v);
      lp.z += (ruffleAmt - 1.0) * 0.055 * edgeMask * sin(v * 16.0 + fIdx * 3.1);

      float closeFactor = clamp(1.0 - unfold, 0.0, 1.0);
      lp.x *= mix(0.34, 1.0, clamp(unfold, 0.0, 1.15));
      lp.y *= mix(0.24, 1.0, clamp(unfold, 0.0, 1.0));
      lp.z += closeFactor * (0.95 * v - 0.18 * pow(v, 2.2));

      float pitch = closeFactor * 0.42;
      float cp = cos(pitch), sp = sin(pitch);
      lp = vec3(lp.x, lp.y * cp - lp.z * sp, lp.y * sp + lp.z * cp);
      ln = vec3(ln.x, ln.y * cp - ln.z * sp, ln.y * sp + ln.z * cp);

      float flutter = sin(time * 1.5 + fIdx * 2.1 + petalAngle * 1.7 + v * 2.8) * 0.028 * v * v * clamp(unfold, 0.0, 1.0) * windStrength;
      lp.z += flutter;

      flPos = vec3(lp.x * ca - lp.y * sa, lp.x * sa + lp.y * ca, lp.z);
      flNorm = normalize(vec3(ln.x * ca - ln.y * sa, ln.x * sa + ln.y * ca, ln.z));
    }
  `;

  // --------------------------------------------------------------------------
  // 0. Shadow Map Shaders (Key Light Depth Pass)
  // --------------------------------------------------------------------------
  const SHADOW_PETAL_VERT = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec2 aPetalUV;
    layout(location = 3) in vec4 aMeta;

    uniform mat4 uLightViewProj;
    uniform mat4 uFlowerMatrices[5];
    uniform float uUnfold[5];
    uniform float uStemGrowth;
    uniform float uTime;
    uniform float uCurl;
    uniform float uRuffle;
    uniform float uWindStrength;

    ${GLSL_UNFOLD_FN}

    void main() {
      int fIdx = int(aMeta.x + 0.5);
      vec3 flPos = aPos, flNorm = aNormal;
      unfoldPetal(flPos, flNorm, aMeta.y, uUnfold[fIdx], aPetalUV, uTime, aMeta.x, uCurl, uRuffle, uWindStrength);
      vec4 worldPos = uFlowerMatrices[fIdx] * vec4(flPos, 1.0);
      worldPos.y += (1.0 - uStemGrowth) * -2.6;
      float sway = sin(uTime * 0.9 + worldPos.y * 0.4 + aMeta.x * 1.4) * 0.042 * clamp((worldPos.y + 3.0) * 0.25, 0.0, 1.0) * uWindStrength;
      worldPos.x += sway;
      gl_Position = uLightViewProj * worldPos;
    }
  `;

  const SHADOW_BOT_VERT = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 3) in vec4 aMeta;

    uniform mat4 uLightViewProj;
    uniform float uStemGrowth;
    uniform float uStamenGrowth;
    uniform float uTime;
    uniform float uWindStrength;

    void main() {
      vec3 pos = aPos;
      pos.y += (1.0 - uStemGrowth) * -2.6;
      if (aMeta.x > 0.8) pos.z -= (1.0 - uStamenGrowth) * 0.32;
      if (aMeta.x > 1.5 && aMeta.x < 2.5) {
        float rock = sin(uTime * 2.2 + aMeta.y * 2.0 + pos.x * 4.0) * 0.022 * uWindStrength;
        pos.x += rock; pos.y += rock * 0.5;
      }
      float sway = sin(uTime * 0.9 + pos.y * 0.4 + max(0.0, aMeta.y) * 1.4) * 0.042 * clamp((pos.y + 3.0) * 0.25, 0.0, 1.0) * uWindStrength;
      pos.x += sway;
      gl_Position = uLightViewProj * vec4(pos, 1.0);
    }
  `;

  const SHADOW_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    void main() {}
  `;

  // --------------------------------------------------------------------------
  // 1. PBR Petal Shaders (MRT: HDR Linear Color + View Normal/Depth)
  // --------------------------------------------------------------------------
  const PETAL_VERT = /* glsl */ `#version 300 es
    precision highp float;

    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec2 aPetalUV;
    layout(location = 3) in vec4 aMeta;
    layout(location = 4) in float aCurvature;
    layout(location = 5) in vec3 aVar; // x: brightVar, y: hueVar, z: thickness

    uniform mat4 uViewProj;
    uniform mat4 uView;
    uniform mat4 uLightViewProj;
    uniform mat4 uFlowerMatrices[5];
    uniform float uUnfold[5];
    uniform float uStemGrowth;
    uniform float uTime;
    uniform float uCurl;
    uniform float uRuffle;
    uniform float uWindStrength;

    out vec3 vWorldPos;
    out vec3 vNormal;
    out vec2 vPetalUV;
    out float vIsInner;
    out float vBudType;
    out float vFlowerIdx;
    out float vCurvature;
    out vec3 vVar;
    out vec4 vShadowCoord;
    out vec3 vViewNormal;
    out float vViewDepth;

    ${GLSL_UNFOLD_FN}

    void main() {
      int fIdx = int(aMeta.x + 0.5);
      vec3 flPos = aPos, flNorm = aNormal;
      unfoldPetal(flPos, flNorm, aMeta.y, uUnfold[fIdx], aPetalUV, uTime, aMeta.x, uCurl, uRuffle, uWindStrength);

      mat4 fMat = uFlowerMatrices[fIdx];
      vec4 worldPos = fMat * vec4(flPos, 1.0);
      worldPos.y += (1.0 - uStemGrowth) * -2.6;

      float sway = sin(uTime * 0.9 + worldPos.y * 0.4 + aMeta.x * 1.4) * 0.042 * clamp((worldPos.y + 3.0) * 0.25, 0.0, 1.0) * uWindStrength;
      worldPos.x += sway;

      vec3 worldNorm = normalize((fMat * vec4(flNorm, 0.0)).xyz);

      vWorldPos = worldPos.xyz;
      vNormal = worldNorm;
      vPetalUV = aPetalUV;
      vIsInner = aMeta.z;
      vBudType = aMeta.w;
      vFlowerIdx = aMeta.x;
      vCurvature = aCurvature;
      vVar = aVar;
      vShadowCoord = uLightViewProj * worldPos;
      vViewNormal = normalize((uView * vec4(worldNorm, 0.0)).xyz);
      vViewDepth = -(uView * worldPos).z;

      gl_Position = uViewProj * worldPos;
    }
  `;

  const PETAL_FRAG = /* glsl */ `#version 300 es
    precision highp float;

    in vec3 vWorldPos;
    in vec3 vNormal;
    in vec2 vPetalUV;
    in float vIsInner;
    in float vBudType;
    in float vFlowerIdx;
    in float vCurvature;
    in vec3 vVar;
    in vec4 vShadowCoord;
    in vec3 vViewNormal;
    in float vViewDepth;

    uniform vec3 uCamPos;
    uniform sampler2D uShadowMap;
    uniform float uSpeckleDensity;
    uniform float uSpeckleSize;
    uniform float uPetalAlpha;

    uniform vec3 uColorThroat;
    uniform vec3 uColorMid;
    uniform vec3 uColorEdge;
    uniform vec3 uColorStripe;
    uniform vec3 uColorSpeckle;
    uniform float uGradLength;
    uniform float uGradSoftness;
    uniform float uGreenThroatAmt;
    uniform float uYellowStripeAmt;
    uniform float uStripeLen;
    uniform float uHueShiftRad;
    uniform float uWarmth;

    layout(location = 0) out vec4 fragColor;
    layout(location = 1) out vec4 fragNormalDepth;

    vec3 srgbToLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
    vec3 linearToSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

    vec3 linearSrgbToOklab(vec3 c) {
      float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
      float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
      float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
      float l_ = pow(max(l, 0.0), 1.0/3.0), m_ = pow(max(m, 0.0), 1.0/3.0), s_ = pow(max(s, 0.0), 1.0/3.0);
      return vec3(
        0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
        1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
        0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
      );
    }
    vec3 oklabToLinearSrgb(vec3 c) {
      float l_ = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
      float m_ = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
      float s_ = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
      float l = l_*l_*l_, m = m_*m_*m_, s = s_*s_*s_;
      return vec3(
        +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
      );
    }

    vec3 shiftColorLinear(vec3 srgbCol, float hueRad, float warmth) {
      vec3 lab = linearSrgbToOklab(srgbToLinear(srgbCol));
      float ch = cos(hueRad), sh = sin(hueRad);
      float a = lab.y * ch - lab.z * sh;
      float b = lab.y * sh + lab.z * ch;
      a += warmth * 0.055;
      b += warmth * 0.065;
      return max(oklabToLinearSrgb(vec3(lab.x, a, b)), vec3(0.0));
    }

    float hash21(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 34.56);
      return fract(p.x * p.y);
    }
    vec2 hash22(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.xx + p3.yz) * p3.zy);
    }
    float valueNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    // Worley speckles returning (dotMask, heightGradientX, heightGradientY) for raised papillae bump
    vec3 worleyPapillae(vec2 uv, float scale, float seedOff, float sizeScale) {
      vec2 p = vec2(uv.x * scale * 0.72, uv.y * scale * 1.15) + seedOff;
      vec2 cell = floor(p), f = fract(p);
      float minDist = 10.0, cellRnd = 0.0, dotRad = 0.22;
      vec2 bestVec = vec2(0.0);

      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          vec2 nb = vec2(float(x), float(y));
          vec2 rnd2 = hash22(cell + nb);
          vec2 pt = nb + 0.18 + 0.64 * rnd2;
          vec2 diff = f - pt;
          float d = length(diff);
          if (d < minDist) {
            minDist = d;
            bestVec = diff;
            cellRnd = rnd2.x;
            dotRad = (0.12 + 0.18 * rnd2.y) * sizeScale;
          }
        }
      }
      float present = step(0.24, cellRnd);
      float dotMask = smoothstep(dotRad, dotRad * 0.30, minDist) * present;
      vec2 bump = (minDist < dotRad && present > 0.5) ? (bestVec / max(0.001, dotRad)) : vec2(0.0);
      return vec3(dotMask, bump);
    }

    // 9-tap PCF soft shadow
    float sampleShadowPCF(vec4 sc, vec3 N, vec3 L) {
      vec3 proj = sc.xyz / sc.w;
      proj = proj * 0.5 + 0.5;
      if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
      float bias = max(0.0035 * (1.0 - abs(dot(N, L))), 0.0012);
      vec2 texelSize = 1.0 / vec2(textureSize(uShadowMap, 0));
      float shadow = 0.0;
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          float depth = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texelSize * 1.4).r;
          shadow += (proj.z - bias <= depth) ? 1.0 : 0.0;
        }
      }
      return shadow / 9.0;
    }

    // Procedural dark studio sky IBL
    vec3 evalStudioEnv(vec3 dir) {
      vec3 keyDir  = normalize(vec3(-0.62, 0.72, 0.68));
      vec3 fillDir = normalize(vec3(0.85, 0.15, 0.35));
      vec3 rimDir  = normalize(vec3(0.15, 0.65, -0.85));
      float k = pow(max(0.0, dot(dir, keyDir)), 3.0);
      float f = pow(max(0.0, dot(dir, fillDir)), 2.0);
      float r = pow(max(0.0, dot(dir, rimDir)), 4.0);
      return vec3(0.015, 0.012, 0.018)
           + vec3(0.85, 0.78, 0.76) * k * 0.65
           + vec3(0.16, 0.22, 0.36) * f * 0.25
           + vec3(0.65, 0.28, 0.42) * r * 0.45;
    }

    void main() {
      float u = vPetalUV.x, v = vPetalUV.y, absU = abs(u);

      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 N = normalize(vNormal);
      if (dot(N, V) < 0.0) N = -N;

      // Tangent frame for procedural bump mapping
      vec3 dPdx = dFdx(vWorldPos), dPdy = dFdy(vWorldPos);
      vec2 dUdx = dFdx(vPetalUV),  dUdy = dFdy(vPetalUV);
      float det = dUdx.x * dUdy.y - dUdx.y * dUdy.x;
      vec3 T = normalize(abs(det) > 1e-6 ? (dPdx * dUdy.y - dPdy * dUdx.y) / det : vec3(1.0, 0.0, 0.0));
      vec3 B = normalize(cross(N, T));

      // Per-petal variation
      float pBright = vVar.x;
      float pHueOff = vVar.y;
      float thickness = vVar.z;

      float totalHue = uHueShiftRad + pHueOff;
      vec3 cThroat = shiftColorLinear(uColorThroat, totalHue, uWarmth);
      vec3 cMid    = shiftColorLinear(uColorMid,    totalHue, uWarmth);
      vec3 cEdge   = shiftColorLinear(uColorEdge,   totalHue, uWarmth);
      vec3 cStripe = shiftColorLinear(uColorStripe, totalHue * 0.35, uWarmth * 0.4);
      vec3 cSpeck  = shiftColorLinear(uColorSpeckle, totalHue * 0.5, uWarmth * 0.3);

      // 1. Multi-stop Linear Albedo Gradient
      float pVar = valueNoise(vec2(u * 2.5, v * 3.0) + vFlowerIdx * 7.3 + vIsInner * 3.1) - 0.5;
      float vGrad = clamp(v + pVar * 0.06, 0.0, 1.0);
      vec3 deepBase = cThroat * 0.14;
      float t1 = smoothstep(0.02, max(0.08, uGradLength), vGrad);
      float t2 = smoothstep(max(0.10, uGradLength * 0.85), min(0.95, uGradLength + uGradSoftness), vGrad);
      float tEdge = smoothstep(0.42, 0.96, absU) * 0.72 + smoothstep(0.68, 1.0, vGrad) * 0.28;

      vec3 albedo = mix(deepBase, cThroat, t1);
      albedo = mix(albedo, cMid, t2);
      albedo = mix(albedo, cEdge, clamp(tEdge, 0.0, 1.0)) * pBright;

      // Longitudinal vascular veins + micro-wrinkle bump
      float veinNoise = valueNoise(vec2(u * 48.0, v * 5.5) + vFlowerIdx * 3.1);
      float veins = sin(u * 62.0 + veinNoise * 4.5);
      albedo *= 0.90 + 0.14 * (veins * 0.5 + 0.5);

      // Cellular micro-papillae bump across entire petal
      float microCell = valueNoise(vec2(u * 140.0, v * 210.0)) - 0.5;
      vec2 bumpGrad = vec2(veins * 0.18 + microCell * 0.35, microCell * 0.35);

      // Fibrous yellow-green stripe + green-yellow throat star
      float fibrousNoise = valueNoise(vec2(u * 38.0, v * 6.5) + vFlowerIdx * 9.2);
      float stripeWidth = mix(0.16, 0.022, smoothstep(0.0, max(0.15, uStripeLen), v));
      float stripeMask = exp(-(u * u) / (stripeWidth * stripeWidth)) * smoothstep(uStripeLen + 0.08, 0.06, v) * (0.50 + 0.70 * fibrousNoise);
      vec3 limeEnd = mix(cStripe, srgbToLinear(vec3(0.42, 0.72, 0.14)), 0.55);
      vec3 stripeCol = mix(cStripe, limeEnd, smoothstep(0.05, max(0.15, uStripeLen), v));
      albedo = mix(albedo, stripeCol, clamp(stripeMask * uYellowStripeAmt, 0.0, 0.94));

      float starGlow = smoothstep(0.16, 0.01, v) * exp(-u * u * 9.0);
      albedo += mix(srgbToLinear(vec3(0.45, 0.75, 0.16)), cStripe, 0.45) * starGlow * 0.42 * uGreenThroatAmt;

      // Orange-brown flanking throat streaks
      float flankMask = exp(-pow((absU - 0.13) / 0.055, 2.0)) * smoothstep(0.34, 0.06, v);
      float flankDots = smoothstep(0.38, 0.65, valueNoise(vec2(u * 55.0, v * 45.0)));
      albedo = mix(albedo, srgbToLinear(vec3(0.72, 0.30, 0.06)), flankMask * flankDots * 0.68 * uYellowStripeAmt);

      // Buds
      if (vBudType > 1.5) {
        vec3 wiltedGreen = mix(srgbToLinear(vec3(0.48, 0.58, 0.22)), cStripe * 0.85, 0.55);
        albedo = mix(albedo * 0.48, wiltedGreen, 0.68);
      } else if (vBudType > 0.5) {
        vec3 budGreen = mix(srgbToLinear(vec3(0.34, 0.58, 0.16)), cStripe * 0.85, 0.45);
        float keel = smoothstep(0.85, 0.10, v) * 0.72 + exp(-u * u * 5.0) * 0.35;
        albedo = mix(albedo, budGreen, clamp(keel, 0.0, 0.88));
      }

      // Raised Papillae Speckles (with physical bump normal + shadow side + micro-highlight)
      if (vBudType < 1.5) {
        float clusterZone = smoothstep(0.06, 0.20, v) * smoothstep(0.86, 0.40, v) * smoothstep(0.86, 0.15, absU);
        vec3 sp1 = worleyPapillae(vPetalUV, 32.0, vFlowerIdx * 11.3 + vIsInner * 4.7, uSpeckleSize);
        vec3 sp2 = worleyPapillae(vPetalUV, 54.0, vFlowerIdx * 23.1 + vIsInner * 8.9, uSpeckleSize * 0.85);
        float spotMask = clamp((sp1.x + sp2.x * 0.80) * clusterZone * uSpeckleDensity, 0.0, 1.0);
        vec2 spotBump = (sp1.yz + sp2.yz * 0.7) * clusterZone * min(1.5, uSpeckleDensity);
        bumpGrad += spotBump * 0.75;

        float blotchNoise = valueNoise(vec2(u * 12.0, v * 16.0) + vFlowerIdx * 5.7);
        float blotch = smoothstep(0.68, 0.88, blotchNoise) * smoothstep(0.28, 0.06, v) * smoothstep(0.60, 0.1, absU);
        albedo = mix(albedo, cSpeck, clamp(spotMask * 0.94 + blotch * 0.36, 0.0, 0.96));
      }

      // Perturbed PBR Normal
      vec3 Np = normalize(N + T * bumpGrad.x * 0.28 + B * bumpGrad.y * 0.28);

      // 2. Physically Based Lighting (Key + Shadow + Studio IBL + Velvet Sheen + Translucency)
      vec3 L_key = normalize(vec3(-0.62, 0.75, 0.72));
      float shadow = sampleShadowPCF(vShadowCoord, N, L_key);

      // Wrapped diffuse + soft key
      float NdotL = dot(Np, L_key);
      float wrapDiff = max(0.0, (NdotL + 0.35) / 1.35);
      float directDiff = wrapDiff * (0.25 + 0.75 * shadow);

      // Thin-petal translucency / subsurface transmission (brighter pink-orange when backlit)
      float backNdotL = max(0.0, dot(-Np, L_key));
      float viewBack = pow(max(0.0, dot(V, -L_key)), 2.2);
      float transTerm = (backNdotL * 0.45 + viewBack * 0.55) * (1.0 - thickness * 0.78);
      vec3 transTint = mix(cEdge, srgbToLinear(vec3(1.0, 0.58, 0.20)), 0.42);
      vec3 translucency = transTint * transTerm * (0.35 + 0.65 * shadow);

      // Velvet / micro-papillae retro-reflective sheen (no plastic specular)
      float NdotV = max(0.0, dot(Np, V));
      float velvetSheen = pow(1.0 - NdotV, 2.2) * pow(1.0 - max(0.0, NdotL), 1.4);
      vec3 sheenCol = mix(cEdge, vec3(0.95, 0.78, 0.88), 0.30) * velvetSheen * 0.55;

      // Subtle anisotropic highlight along longitudinal veins, very low specular
      vec3 H = normalize(L_key + V);
      float TdotH = dot(T, H);
      float aniso = pow(max(0.0, 1.0 - TdotH * TdotH), 16.0) * max(0.0, dot(Np, H)) * 0.08 * shadow;

      // Procedural Studio IBL diffuse + soft glossy reflection
      vec3 envDiff = evalStudioEnv(Np) * 0.42;
      vec3 envSpec = evalStudioEnv(reflect(-V, Np)) * 0.05 * pow(1.0 - NdotV, 3.0);

      // Warm cup bounce light inside the deep throat
      float cupBounce = (1.0 - smoothstep(0.0, 0.35, v)) * 0.14;
      vec3 bounceCol = cThroat * cupBounce * 1.4;

      // Crease / overlap AO (tinted rich crimson so shadows never look muddy brown)
      float creaseAO = 1.0 - clamp(vCurvature * 0.36, 0.0, 0.52);
      vec3 aoTint = mix(cThroat * 1.15, vec3(1.0), creaseAO);

      vec3 lit = albedo * (directDiff * 1.15 + envDiff) * aoTint
               + translucency
               + sheenCol
               + aniso * cEdge
               + envSpec
               + bounceCol;

      if (vBudType > 1.5) lit *= 0.65;

      fragColor = vec4(lit * uPetalAlpha, 1.0);
      fragNormalDepth = vec4(normalize(vViewNormal) * 0.5 + 0.5, vViewDepth);
    }
  `;

  // --------------------------------------------------------------------------
  // 2. Botanical Shaders (Stem, Waxy Leaves, Stamens, Fuzzy Anthers, Pistil)
  // --------------------------------------------------------------------------
  const BOTANICAL_VERT = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec2 aUV;
    layout(location = 3) in vec4 aMeta;

    uniform mat4 uViewProj;
    uniform mat4 uView;
    uniform mat4 uLightViewProj;
    uniform float uStemGrowth;
    uniform float uStamenGrowth;
    uniform float uTime;
    uniform float uWindStrength;

    out vec3 vWorldPos;
    out vec3 vNormal;
    out vec2 vUV;
    out float vType;
    out float vGrowthCoord;
    out vec4 vShadowCoord;
    out vec3 vViewNormal;
    out float vViewDepth;

    void main() {
      vec3 pos = aPos;
      pos.y += (1.0 - uStemGrowth) * -2.6;
      if (aMeta.x > 0.8) pos.z -= (1.0 - uStamenGrowth) * 0.32;
      if (aMeta.x > 1.5 && aMeta.x < 2.5) {
        float rock = sin(uTime * 2.2 + aMeta.y * 2.0 + pos.x * 4.0) * 0.022 * uWindStrength;
        pos.x += rock; pos.y += rock * 0.5;
      }
      float sway = sin(uTime * 0.9 + pos.y * 0.4 + max(0.0, aMeta.y) * 1.4) * 0.042 * clamp((pos.y + 3.0) * 0.25, 0.0, 1.0) * uWindStrength;
      pos.x += sway;

      vWorldPos = pos;
      vNormal = normalize(aNormal);
      vUV = aUV;
      vType = aMeta.x;
      vGrowthCoord = aMeta.z;
      vShadowCoord = uLightViewProj * vec4(pos, 1.0);
      vViewNormal = normalize((uView * vec4(vNormal, 0.0)).xyz);
      vViewDepth = -(uView * vec4(pos, 1.0)).z;

      gl_Position = uViewProj * vec4(pos, 1.0);
    }
  `;

  const BOTANICAL_FRAG = /* glsl */ `#version 300 es
    precision highp float;

    in vec3 vWorldPos;
    in vec3 vNormal;
    in vec2 vUV;
    in float vType;
    in float vGrowthCoord;
    in vec4 vShadowCoord;
    in vec3 vViewNormal;
    in float vViewDepth;

    uniform vec3 uCamPos;
    uniform sampler2D uShadowMap;
    uniform float uStemLineProgress;
    uniform float uStamenGrowth;
    uniform vec3 uColorAnther;

    layout(location = 0) out vec4 fragColor;
    layout(location = 1) out vec4 fragNormalDepth;

    vec3 srgbToLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }

    float hash21(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }

    float sampleShadowPCF(vec4 sc, vec3 N, vec3 L) {
      vec3 proj = sc.xyz / sc.w * 0.5 + 0.5;
      if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
      float bias = max(0.0035 * (1.0 - abs(dot(N, L))), 0.0012);
      vec2 ts = 1.0 / vec2(textureSize(uShadowMap, 0));
      float s = 0.0;
      for (int y = -1; y <= 1; y++)
        for (int x = -1; x <= 1; x++)
          s += (proj.z - bias <= texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * ts * 1.4).r) ? 1.0 : 0.0;
      return s / 9.0;
    }

    void main() {
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 N = normalize(vNormal);
      if (dot(N, V) < 0.0) N = -N;

      vec3 L_key = normalize(vec3(-0.62, 0.75, 0.72));
      float shadow = sampleShadowPCF(vShadowCoord, N, L_key);
      float diff = max(0.0, (dot(N, L_key) + 0.35) / 1.35) * (0.25 + 0.75 * shadow);
      float NdotV = max(0.0, dot(N, V));
      float fresnel = pow(1.0 - NdotV, 2.5);
      float backTrans = pow(max(0.0, dot(-N, L_key)), 1.6) * (0.3 + 0.7 * shadow);

      vec3 col = vec3(0.05);
      float alpha = 1.0;

      if (vType < 0.75) {
        float edgeDist = abs(vUV.x - 0.5) * 2.0;
        vec3 darkGreen = srgbToLinear(vec3(0.04, 0.16, 0.05));
        vec3 yellowGreen = srgbToLinear(vec3(0.34, 0.62, 0.14));
        vec3 base = mix(darkGreen, yellowGreen, clamp(vUV.y * 0.72 + edgeDist * 0.28, 0.0, 1.0));

        if (vType > 0.25) {
          float uC = (vUV.x - 0.5) * 2.0;
          float midrib = exp(-uC * uC * 40.0) * 0.22;
          float veins = (sin(uC * 38.0) * 0.5 + 0.5) * 0.08;
          base = mix(base, srgbToLinear(vec3(0.42, 0.72, 0.22)), midrib + veins);
          vec3 H = normalize(L_key + V);
          float waxySpec = pow(max(0.0, dot(N, H)), 36.0) * 0.18 * shadow;
          col = base * (0.14 + diff) + waxySpec * vec3(0.85, 1.0, 0.80) + base * backTrans * 0.38 + srgbToLinear(vec3(0.26, 0.60, 0.18)) * fresnel * 0.30;
        } else {
          vec3 H = normalize(L_key + V);
          float waxySpec = pow(max(0.0, dot(N, H)), 28.0) * 0.12 * shadow;
          col = base * (0.14 + diff) + waxySpec * vec3(0.8, 0.95, 0.75) + srgbToLinear(vec3(0.18, 0.42, 0.14)) * fresnel * 0.22;
        }

        float reveal = smoothstep(vGrowthCoord - 0.08, vGrowthCoord + 0.02, uStemLineProgress);
        float scanEdge = exp(-pow((vGrowthCoord - uStemLineProgress) * 18.0, 2.0)) * step(uStemLineProgress, 0.99);
        col += vec3(0.45, 0.95, 0.35) * scanEdge * 1.2;
        if (reveal < 0.02) discard;
        alpha = reveal;
      } else if (vType < 1.5) {
        vec3 fil = mix(srgbToLinear(vec3(0.38, 0.68, 0.15)), srgbToLinear(vec3(0.82, 0.90, 0.42)), smoothstep(0.15, 0.95, vUV.y));
        col = fil * (0.18 + diff * 1.1) + fil * backTrans * 0.45 + fil * fresnel * 0.28;
        alpha = uStamenGrowth;
      } else if (vType < 2.5) {
        float grain = hash21(floor(vUV * 68.0));
        vec3 baseAnth = srgbToLinear(uColorAnther);
        vec3 deepRedOrange = baseAnth * vec3(0.75, 0.42, 0.25);
        vec3 pollenDust = baseAnth * vec3(1.35, 1.05, 0.55);
        vec3 anthCol = mix(deepRedOrange, pollenDust, 0.30 + 0.70 * grain);
        float fuzzyRim = pow(1.0 - NdotV, 1.8) * 0.45;
        col = anthCol * (0.20 + diff * 1.1) + pollenDust * fuzzyRim;
        alpha = uStamenGrowth;
      } else {
        vec3 stig = srgbToLinear(vec3(0.35, 0.04, 0.18));
        col = stig * (0.18 + diff) + srgbToLinear(vec3(0.75, 0.18, 0.42)) * fresnel * 0.32;
        alpha = uStamenGrowth;
      }

      if (alpha < 0.01) discard;
      fragColor = vec4(col, alpha);
      fragNormalDepth = vec4(normalize(vViewNormal) * 0.5 + 0.5, vViewDepth);
    }
  `;

  // --------------------------------------------------------------------------
  // 3. SSAO & SSAO Apply Shaders
  // --------------------------------------------------------------------------
  const SSAO_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    in vec2 vUV;

    uniform sampler2D uNormalDepthTex;
    uniform mat4 uProj;
    uniform int uSampleCount;

    out vec4 fragColor;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    vec3 reconstructViewPos(vec2 uv, float depth) {
      vec2 ndc = uv * 2.0 - 1.0;
      float fx = uProj[0][0];
      float fy = uProj[1][1];
      return vec3(ndc.x * depth / fx, ndc.y * depth / fy, -depth);
    }

    void main() {
      vec4 nd = texture(uNormalDepthTex, vUV);
      float depth = nd.a;
      if (depth <= 0.001) {
        fragColor = vec4(1.0);
        return;
      }

      vec3 N = normalize(nd.rgb * 2.0 - 1.0);
      vec3 P = reconstructViewPos(vUV, depth);

      float rng = hash12(gl_FragCoord.xy);
      float radius = 0.28;
      float occ = 0.0;

      for (int i = 0; i < 24; i++) {
        if (i >= uSampleCount) break;
        float fi = float(i);
        float angle = (fi / float(uSampleCount)) * 6.283185 + rng * 6.283185;
        float r = (fi + 0.5) / float(uSampleCount);
        r = mix(0.15, 1.0, r * r);

        vec3 sampleDir = normalize(vec3(
          cos(angle) * 0.7,
          sin(angle) * 0.7,
          0.4 + 0.6 * hash12(gl_FragCoord.xy + fi * 13.7)
        ));
        if (dot(sampleDir, N) < 0.0) sampleDir = -sampleDir;

        vec3 samplePos = P + sampleDir * (r * radius);
        vec4 clip = uProj * vec4(samplePos, 1.0);
        vec2 suv = (clip.xy / clip.w) * 0.5 + 0.5;

        if (suv.x >= 0.0 && suv.x <= 1.0 && suv.y >= 0.0 && suv.y <= 1.0) {
          float sDepth = texture(uNormalDepthTex, suv).a;
          if (sDepth > 0.001) {
            float sampleZ = -samplePos.z;
            float rangeCheck = smoothstep(0.0, 1.0, radius / max(0.001, abs(depth - sDepth)));
            occ += (sDepth < sampleZ - 0.018 ? 1.0 : 0.0) * rangeCheck;
          }
        }
      }

      float ao = 1.0 - (occ / float(max(1, uSampleCount))) * 0.85;
      fragColor = vec4(vec3(clamp(ao, 0.15, 1.0)), 1.0);
    }
  `;

  const SSAO_APPLY_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uColorTex;
    uniform sampler2D uSSAOTex;
    out vec4 fragColor;

    void main() {
      vec3 col = texture(uColorTex, vUV).rgb;
      float ao = texture(uSSAOTex, vUV).r;
      fragColor = vec4(col * mix(1.0, ao, 0.65), 1.0);
    }
  `;

  // --------------------------------------------------------------------------
  // 4. Ranked Instanced Hairs (Even Density Across Every Petal)
  // --------------------------------------------------------------------------
  const HAIR_VERT = /* glsl */ `#version 300 es
    precision highp float;

    layout(location = 0) in float aSegT;
    layout(location = 1) in vec3 iRootPos;
    layout(location = 2) in vec3 iOutDir;
    layout(location = 3) in vec2 iPetalUV;
    layout(location = 4) in vec4 iMeta;
    layout(location = 5) in float iRank; // Uniform rank [0, 1] per petal

    uniform mat4 uViewProj;
    uniform mat4 uFlowerMatrices[5];
    uniform float uUnfold[5];
    uniform float uStemGrowth;
    uniform float uTime;
    uniform float uCurl;
    uniform float uRuffle;
    uniform float uHairLength;
    uniform float uHairGrowth;
    uniform float uWindStrength;
    uniform float uHairCountNorm; // 0.0 .. 1.0

    out float vSegT;
    out float vRand;
    out float vIsPeach;

    ${GLSL_UNFOLD_FN}

    void main() {
      if (iRank > uHairCountNorm) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      int fIdx = int(iMeta.x + 0.5);
      vec3 flPos = iRootPos, flNorm = iOutDir;
      unfoldPetal(flPos, flNorm, iMeta.y, uUnfold[fIdx], iPetalUV, uTime, iMeta.x, uCurl, uRuffle, uWindStrength);

      float isPeach = floor(iMeta.w);
      float rnd = fract(iMeta.w);
      float len = iMeta.z * uHairLength * uHairGrowth;
      vec3 dir = normalize(flNorm);

      vec3 perp = normalize(cross(dir, vec3(0.01, 0.02, 1.0)));
      float bend = sin(aSegT * 3.14159) * 0.22 * (rnd - 0.45);
      float flutter = sin(uTime * 4.5 + rnd * 62.0 + iPetalUV.y * 14.0) * 0.014 * aSegT * (0.4 + 0.6 * uWindStrength);
      flPos += dir * (len * aSegT) + perp * (len * bend + flutter);

      vec4 worldPos = uFlowerMatrices[fIdx] * vec4(flPos, 1.0);
      worldPos.y += (1.0 - uStemGrowth) * -2.6;
      float sway = sin(uTime * 0.9 + worldPos.y * 0.4 + iMeta.x * 1.4) * 0.042 * clamp((worldPos.y + 3.0) * 0.25, 0.0, 1.0) * uWindStrength;
      worldPos.x += sway;

      vSegT = aSegT;
      vRand = rnd;
      vIsPeach = isPeach;
      gl_Position = uViewProj * worldPos;
    }
  `;

  const HAIR_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    in float vSegT;
    in float vRand;
    in float vIsPeach;
    uniform float uTime;
    uniform float uHairAlpha;
    out vec4 fragColor;

    void main() {
      float shimmer = 0.65 + 0.35 * sin(uTime * 3.4 + vRand * 54.0);
      float perHairAlpha = 0.35 + 0.65 * vRand;
      vec3 lilac = vec3(0.90, 0.80, 1.00); // linear white-lilac
      float tipFade = pow(1.0 - vSegT, 1.55);
      float baseAlpha = vIsPeach > 0.5 ? 0.14 : 0.52;
      float alpha = tipFade * shimmer * perHairAlpha * baseAlpha * uHairAlpha;
      fragColor = vec4(lilac * 1.12, alpha);
    }
  `;

  // --------------------------------------------------------------------------
  // 5. Pollen & Particle-to-Mesh Intro
  // --------------------------------------------------------------------------
  const POLLEN_VERT = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec4 aMeta;
    uniform mat4 uViewProj;
    uniform float uTime;
    uniform float uWindStrength;
    uniform float uStamenGrowth;
    out float vAlpha;
    void main() {
      vec3 p = aPos;
      p.x += sin(uTime * aMeta.z + aMeta.y) * 0.14 * (0.3 + uWindStrength);
      p.y += cos(uTime * aMeta.z * 0.8 + aMeta.y * 1.3) * 0.12 + mod(uTime * 0.06 * aMeta.z, 0.25) - 0.12;
      p.z += sin(uTime * 0.7 + aMeta.y * 2.1) * 0.08;
      vAlpha = uStamenGrowth * (0.45 + 0.55 * sin(uTime * 3.0 + aMeta.y));
      gl_PointSize = 2.0 + 2.5 * aMeta.w;
      gl_Position = uViewProj * vec4(p, 1.0);
    }
  `;

  const POLLEN_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    in float vAlpha;
    out vec4 fragColor;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      fragColor = vec4(1.0, 0.45, 0.08, smoothstep(0.5, 0.1, d) * vAlpha * 0.85);
    }
  `;

  const PARTICLE_VERT = /* glsl */ `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec2 aPetalUV;
    layout(location = 3) in vec4 aMeta;
    layout(location = 4) in vec4 aScatter;
    uniform mat4 uViewProj;
    uniform mat4 uFlowerMatrices[5];
    uniform float uUnfold[5];
    uniform float uStemGrowth;
    uniform float uTime;
    uniform float uCurl;
    uniform float uRuffle;
    uniform float uWindStrength;
    uniform float uGather;
    out float vRand;
    ${GLSL_UNFOLD_FN}
    void main() {
      int fIdx = int(aMeta.x + 0.5);
      vec3 flPos = aPos, flNorm = aNormal;
      unfoldPetal(flPos, flNorm, aMeta.y, uUnfold[fIdx], aPetalUV, uTime, aMeta.x, uCurl, uRuffle, uWindStrength);
      vec4 targetWorld = uFlowerMatrices[fIdx] * vec4(flPos, 1.0);
      targetWorld.y += (1.0 - uStemGrowth) * -2.6;
      float inv = 1.0 - uGather;
      float swirlAng = inv * 4.5 + aScatter.w * 6.28;
      vec3 swirl = vec3(aScatter.x * cos(swirlAng) - aScatter.z * sin(swirlAng), aScatter.y, aScatter.x * sin(swirlAng) + aScatter.z * cos(swirlAng));
      vRand = aScatter.w;
      gl_PointSize = mix(3.2, 1.6, uGather);
      gl_Position = uViewProj * vec4(targetWorld.xyz + swirl * inv * inv, 1.0);
    }
  `;

  const PARTICLE_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    in float vRand;
    uniform float uParticleAlpha;
    out vec4 fragColor;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      vec3 col = mix(vec3(0.85, 0.08, 0.35), vec3(0.90, 0.75, 1.0), vRand * 0.45);
      fragColor = vec4(col * 1.1, smoothstep(0.5, 0.1, d) * uParticleAlpha);
    }
  `;

  // --------------------------------------------------------------------------
  // 6. Flower-Emanating Screen-Space Horizontal Streaks (Post-Process)
  // --------------------------------------------------------------------------
  const STREAK_POST_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    in vec2 vUV;

    uniform sampler2D uShadedTex;
    uniform sampler2D uNormalDepthTex;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uStreakIntensity;
    uniform float uStreakLength;      // max length in px (e.g. 260)
    uniform float uStreakRowHeight;   // 1..4 px
    uniform float uGlitchAmount;
    uniform float uStreakSweep;
    uniform int uStreakSamples;       // per-side trace samples (12..40)

    out vec4 fragColor;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec3 centerCol = texture(uShadedTex, vUV).rgb;
      float centerDepth = texture(uNormalDepthTex, vUV).a;

      if (uStreakIntensity <= 0.001 || uStreakSweep <= 0.001 || centerDepth > 0.001) {
        fragColor = vec4(centerCol, 1.0);
        return;
      }

      // Quantize Y into thin horizontal scan bands (1 to 4 px)
      float pxY = gl_FragCoord.y;
      float rowId = floor(pxY / max(1.0, uStreakRowHeight));

      float r1 = hash12(vec2(rowId, 17.3));
      float r2 = hash12(vec2(rowId, 53.9));
      float r3 = hash12(vec2(rowId, 91.1));

      // Per-row randomized length, strength, animated jitter & glitch offset
      float rowLenPx = uStreakLength * (0.20 + 0.80 * pow(r1, 0.75));
      float rowStrength = 0.25 + 0.75 * r2;
      float flicker = 0.75 + 0.25 * sin(uTime * (4.0 + r3 * 10.0) + r1 * 50.0);

      float glitchStep = floor(uTime * 7.5);
      float glitchTrig = step(0.92 - uGlitchAmount * 0.12, hash12(vec2(rowId, glitchStep)));
      float glitchShiftPx = glitchTrig * (hash12(vec2(rowId + 7.1, glitchStep)) - 0.5) * 65.0 * uGlitchAmount;
      float slowJitterPx = sin(uTime * 1.4 + r1 * 40.0) * 8.0 * uGlitchAmount;

      vec3 accum = vec3(0.0);
      float weightSum = 0.0;
      float invResX = 1.0 / max(1.0, uResolution.x);
      float stepPx = rowLenPx / float(max(1, uStreakSamples));

      // Trace left & right along the same horizontal row with stochastic sub-step jitter (eliminates dotted aliasing)
      for (int i = 1; i <= 40; i++) {
        if (i > uStreakSamples) break;
        float jitter = (hash12(vec2(gl_FragCoord.x + float(i) * 13.7, rowId)) - 0.5) * stepPx * 0.85;
        float distPx = max(1.0, float(i) * stepPx + jitter);
        float falloff = exp(-distPx / max(12.0, rowLenPx * 0.42));

        float offL = (-distPx + glitchShiftPx + slowJitterPx) * invResX;
        float offR = ( distPx + glitchShiftPx + slowJitterPx) * invResX;

        vec3 sL = (vUV.x + offL >= 0.0) ? texture(uShadedTex, vec2(vUV.x + offL, vUV.y)).rgb : vec3(0.0);
        vec3 sR = (vUV.x + offR <= 1.0) ? texture(uShadedTex, vec2(vUV.x + offR, vUV.y)).rgb : vec3(0.0);

        float desat = clamp(distPx / 95.0, 0.35, 0.94);
        float lumL = dot(sL, vec3(0.2126, 0.7152, 0.0722));
        float lumR = dot(sR, vec3(0.2126, 0.7152, 0.0722));

        accum += (mix(sL, vec3(lumL), desat) + mix(sR, vec3(lumR), desat)) * falloff;
        weightSum += 2.0 * falloff;
      }

      vec3 streakCol = (accum / max(0.001, weightSum)) * rowStrength * flicker * uStreakIntensity * uStreakSweep * 1.18;
      fragColor = vec4(centerCol + streakCol, 1.0);
    }
  `;

  // --------------------------------------------------------------------------
  // 7. Post-Processing: Bloom, Chromatic Aberration, Vignette, ACES, Film Grain
  // --------------------------------------------------------------------------
  const QUAD_VERT = /* glsl */ `#version 300 es
    precision highp float;
    out vec2 vUV;
    void main() {
      vec2 pos = vec2(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0);
      vUV = pos * 0.5 + 0.5;
      gl_Position = vec4(pos, 0.0, 1.0);
    }
  `;

  const BRIGHT_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uSceneTex;
    out vec4 fragColor;
    void main() {
      vec3 col = texture(uSceneTex, vUV).rgb;
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float threshold = 0.65, knee = 0.22;
      float soft = clamp(lum - threshold + knee, 0.0, 2.0 * knee);
      soft = (soft * soft) / (4.0 * knee + 1e-5);
      float contrib = max(soft, lum - threshold) / max(lum, 1e-5);
      fragColor = vec4(col * clamp(contrib, 0.0, 1.6), 1.0);
    }
  `;

  const BLUR_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform vec2 uDirection;
    out vec4 fragColor;
    void main() {
      float weights[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
      vec3 result = texture(uTex, vUV).rgb * weights[0];
      for (int i = 1; i < 5; i++) {
        vec2 off = uDirection * float(i) * 1.4;
        result += texture(uTex, vUV + off).rgb * weights[i];
        result += texture(uTex, vUV - off).rgb * weights[i];
      }
      fragColor = vec4(result, 1.0);
    }
  `;

  const COMPOSITE_FRAG = /* glsl */ `#version 300 es
    precision highp float;
    in vec2 vUV;

    uniform sampler2D uSceneTex;
    uniform sampler2D uBloomMip0;
    uniform sampler2D uBloomMip1;
    uniform sampler2D uBloomMip2;
    uniform float uBloomStrength;
    uniform float uSaturation;
    uniform float uBrightness;
    uniform float uContrast;
    uniform float uTime;

    out vec4 fragColor;

    vec3 acesToneMap(vec3 x) {
      const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUV - 0.5;
      float r2 = dot(centered, centered);

      vec2 caOff = centered * r2 * 0.004;
      float r = texture(uSceneTex, vUV + caOff).r;
      float g = texture(uSceneTex, vUV).g;
      float b = texture(uSceneTex, vUV - caOff).b;
      vec3 scene = vec3(r, g, b);

      vec3 bloom = texture(uBloomMip0, vUV).rgb * 0.45
                 + texture(uBloomMip1, vUV).rgb * 0.35
                 + texture(uBloomMip2, vUV).rgb * 0.25;

      vec3 combined = scene * uBrightness + bloom * uBloomStrength;
      combined *= clamp(1.0 - r2 * 0.42, 0.0, 1.0);

      // ACES tone mapping (linear -> display)
      vec3 mapped = acesToneMap(combined);
      mapped = pow(mapped, vec3(1.0 / 2.2));

      float lum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
      mapped = mix(vec3(lum), mapped, uSaturation);
      mapped = clamp((mapped - 0.5) * uContrast + 0.5, 0.0, 1.0);

      float grain = (hash12(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0) - 0.5) * 0.020;
      fragColor = vec4(clamp(mapped + grain, 0.0, 1.0), 1.0);
    }
  `;

  global.LilyShaders = {
    SHADOW_PETAL_VERT,
    SHADOW_BOT_VERT,
    SHADOW_FRAG,
    PETAL_VERT,
    PETAL_FRAG,
    BOTANICAL_VERT,
    BOTANICAL_FRAG,
    SSAO_FRAG,
    SSAO_APPLY_FRAG,
    HAIR_VERT,
    HAIR_FRAG,
    POLLEN_VERT,
    POLLEN_FRAG,
    PARTICLE_VERT,
    PARTICLE_FRAG,
    STREAK_POST_FRAG,
    QUAD_VERT,
    BRIGHT_FRAG,
    BLUR_FRAG,
    COMPOSITE_FRAG
  };
})(window);
