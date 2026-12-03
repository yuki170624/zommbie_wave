// ============================================================
// VOXEL BARRACK DEFENSE - Custom WebGL Post-Processing Pipeline
// HDR Bloom (Multi-scale Soft-Knee Glow) + Depth-of-Field (Bokeh DoF) + ACES Filmic ToneMapping
// Works 100% offline with Three.js r147 without external addons
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  const FULLSCREEN_VERT = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `;

  // 1) Bloom Bright-Pass with Soft Knee
  const BLOOM_EXTRACT_FRAG = `
    uniform sampler2D tDiffuse;
    uniform float uThreshold;
    uniform float uSoftKnee;
    varying vec2 vUv;

    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      float brightness = max(col.r, max(col.g, col.b));
      float knee = uThreshold * uSoftKnee + 0.0001;
      float soft = brightness - uThreshold + knee;
      soft = clamp(soft, 0.0, 2.0 * knee);
      soft = soft * soft / (4.0 * knee + 0.00001);
      float contrib = max(soft, brightness - uThreshold) / max(brightness, 0.0001);
      gl_FragColor = vec4(col * max(contrib, 0.0), 1.0);
    }
  `;

  // 2) 9-Tap Separable Gaussian Blur
  const BLUR_FRAG = `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    uniform vec2 uDirection;
    varying vec2 vUv;

    void main() {
      vec2 off1 = vec2(1.3846153846) * uDirection * uTexelSize;
      vec2 off2 = vec2(3.2307692308) * uDirection * uTexelSize;
      vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
      sum += texture2D(tDiffuse, vUv + off1).rgb * 0.3162162162;
      sum += texture2D(tDiffuse, vUv - off1).rgb * 0.3162162162;
      sum += texture2D(tDiffuse, vUv + off2).rgb * 0.0702702703;
      sum += texture2D(tDiffuse, vUv - off2).rgb * 0.0702702703;
      gl_FragColor = vec4(sum, 1.0);
    }
  `;

  // 3) Final Composite: Depth of Field (Poisson Disk Bokeh) + Multi-scale Bloom + ACES Filmic ToneMapping + sRGB
  const COMPOSITE_FRAG = `
    uniform sampler2D tColor;
    uniform sampler2D tDepth;
    uniform sampler2D tBloom1;
    uniform sampler2D tBloom2;
    uniform vec2 uResolution;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocusDist;
    uniform float uFocusRange;
    uniform float uMaxBlur;
    uniform float uBloomStrength;
    uniform float uExposure;
    uniform float uVignette;
    uniform float uUseDepth;
    uniform mat4 uInvViewProj;
    uniform vec3 uPlayerPos;
    uniform vec2 uPlayerDir;
    uniform float uVisionRange;
    uniform float uVisionCosHalf;
    uniform float uNearRadius;
    uniform float uNightMask;
    uniform vec2 uHouseHalf;
    uniform float uInsideHouse;
    varying vec2 vUv;

    float linearizeDepth(float depthSample) {
      float z = depthSample * 2.0 - 1.0;
      return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
    }

    vec3 reconstructWorldPos(vec2 uv, float depthSample) {
      vec4 clip = vec4(uv * 2.0 - 1.0, depthSample * 2.0 - 1.0, 1.0);
      vec4 world = uInvViewProj * clip;
      return world.xyz / max(world.w, 0.00001);
    }

    float computeNightVisionVisibility(vec2 uv) {
      if (uNightMask <= 0.001) return 1.0;

      if (uUseDepth < 0.5) {
        // Fallback radial visibility around screen center
        float dScreen = length((uv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0));
        float vis = 1.0 - smoothstep(0.18, 0.42, dScreen);
        return mix(1.0, mix(0.015, 1.0, vis), uNightMask);
      }

      float rawD = texture2D(tDepth, uv).x;
      if (rawD >= 0.9999) {
        return mix(1.0, 0.015, uNightMask);
      }
      vec3 wp = reconstructWorldPos(uv, rawD);
      vec2 toP = vec2(wp.x - uPlayerPos.x, wp.z - uPlayerPos.z);
      float dist = length(toP);

      // 1) Close 360-degree personal awareness circle around player
      float nearVis = 1.0 - smoothstep(uNearRadius * 0.62, uNearRadius, dist);

      // 2) Forward directional vision cone (flashlight / line of sight)
      vec2 dirNorm = dist > 0.001 ? (toP / dist) : uPlayerDir;
      float cosAng = dot(dirNorm, uPlayerDir);
      float angFade = smoothstep(uVisionCosHalf - 0.14, uVisionCosHalf + 0.06, cosAng);
      float distFade = 1.0 - smoothstep(uVisionRange * 0.68, uVisionRange, dist);
      float coneVis = angFade * distFade;

      // 3) Warm house interior visibility when player is inside the house
      float interiorVis = 0.0;
      if (uInsideHouse > 0.5) {
        float dx = abs(wp.x) - (uHouseHalf.x + 0.35);
        float dz = abs(wp.z) - (uHouseHalf.y + 0.35);
        float boxDist = max(dx, dz);
        interiorVis = 1.0 - smoothstep(-0.3, 0.85, boxDist);
      }

      float totalVis = clamp(max(max(nearVis, coneVis), interiorVis), 0.0, 1.0);
      // Outside vision becomes deep pitch-black darkness during night!
      return mix(1.0, mix(0.012, 1.0, totalVis), uNightMask);
    }

    vec3 acesFilm(vec3 x) {
      float a = 2.51;
      float b = 0.03;
      float c = 2.43;
      float d = 0.59;
      float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    float computeCoC(vec2 uv) {
      if (uUseDepth < 0.5) {
        // Subtle vertical tilt-shift fallback if DepthTexture unavailable
        float distY = abs(uv.y - 0.52);
        return smoothstep(0.26, 0.55, distY) * uMaxBlur * 0.55;
      }
      float d = linearizeDepth(texture2D(tDepth, uv).x);
      float diff = abs(d - uFocusDist);
      // Wide razor-sharp in-focus play area; gentle cinematic bokeh only at far background & extreme near edges
      float coc = smoothstep(uFocusRange * 0.65, uFocusRange * 1.95, diff);
      return coc * uMaxBlur;
    }

    // Fast high-quality FXAA anti-aliasing for silky smooth voxel edges on offscreen render target
    vec3 sampleFXAA(vec2 uv, vec2 texel) {
      vec3 rgbM  = texture2D(tColor, uv).rgb;
      vec3 rgbNW = texture2D(tColor, uv + vec2(-1.0, -1.0) * texel).rgb;
      vec3 rgbNE = texture2D(tColor, uv + vec2( 1.0, -1.0) * texel).rgb;
      vec3 rgbSW = texture2D(tColor, uv + vec2(-1.0,  1.0) * texel).rgb;
      vec3 rgbSE = texture2D(tColor, uv + vec2( 1.0,  1.0) * texel).rgb;

      vec3 luma = vec3(0.299, 0.587, 0.114);
      float lumaM  = dot(rgbM, luma);
      float lumaNW = dot(rgbNW, luma);
      float lumaNE = dot(rgbNE, luma);
      float lumaSW = dot(rgbSW, luma);
      float lumaSE = dot(rgbSE, luma);

      float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
      float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
      if (lumaMax - lumaMin < max(0.05, lumaMax * 0.12)) {
        return rgbM;
      }

      vec2 dir;
      dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
      dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));
      float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 0.0078125);
      float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
      dir = clamp(dir * rcpDirMin, vec2(-6.0), vec2(6.0)) * texel;

      vec3 rgbA = 0.5 * (
        texture2D(tColor, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
        texture2D(tColor, uv + dir * (2.0 / 3.0 - 0.5)).rgb
      );
      vec3 rgbB = rgbA * 0.5 + 0.25 * (
        texture2D(tColor, uv + dir * -0.5).rgb +
        texture2D(tColor, uv + dir *  0.5).rgb
      );
      float lumaB = dot(rgbB, luma);
      return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
    }

    void main() {
      vec2 texel = 1.0 / uResolution;
      float centerCoC = computeCoC(vUv);

      // Start with razor-sharp FXAA-smoothed scene pixel
      vec3 col = sampleFXAA(vUv, texel);

      // 12-tap Poisson Disk Bokeh DoF only where truly out of focus
      if (centerCoC > 0.22) {
        vec2 poisson[12];
        poisson[0]  = vec2(-0.326, -0.406);
        poisson[1]  = vec2(-0.840, -0.074);
        poisson[2]  = vec2(-0.696,  0.457);
        poisson[3]  = vec2(-0.203,  0.621);
        poisson[4]  = vec2( 0.962, -0.195);
        poisson[5]  = vec2( 0.473, -0.480);
        poisson[6]  = vec2( 0.519,  0.767);
        poisson[7]  = vec2( 0.185, -0.893);
        poisson[8]  = vec2( 0.507,  0.064);
        poisson[9]  = vec2( 0.896,  0.412);
        poisson[10] = vec2(-0.322, -0.933);
        poisson[11] = vec2(-0.792, -0.598);

        vec3 acc = col;
        float totalW = 1.0;
        for (int i = 0; i < 12; i++) {
          vec2 sampleUv = clamp(vUv + poisson[i] * texel * centerCoC, vec2(0.001), vec2(0.999));
          float sampleCoC = computeCoC(sampleUv);
          // Prevent sharp foreground from bleeding wildly into blurred background, while keeping natural bokeh
          float w = clamp(sampleCoC / max(centerCoC, 0.001), 0.25, 1.0);
          vec3 sCol = texture2D(tColor, sampleUv).rgb;
          // Slight bokeh highlight boost for bright lights in out-of-focus regions
          float luma = dot(sCol, vec3(0.2126, 0.7152, 0.0722));
          float highlightW = 1.0 + smoothstep(0.95, 2.2, luma) * 0.55;
          acc += sCol * (w * highlightW);
          totalW += w * highlightW;
        }
        col = acc / totalW;
      }

      // Add dual-scale Bloom (tight core glow + wide soft halo)
      vec3 bloom1 = texture2D(tBloom1, vUv).rgb;
      vec3 bloom2 = texture2D(tBloom2, vUv).rgb;
      vec3 bloom = (bloom1 * 0.55 + bloom2 * 0.75) * uBloomStrength;

      // Apply Night Vision Cone mask (outside player's FOV becomes pitch dark at night!)
      float nightVis = computeNightVisionVisibility(vUv);
      col *= nightVis;
      bloom *= smoothstep(0.02, 0.35, nightVis);

      // Convert scene & bloom through consistent filmic curve (prevents double-gamma washout in Three r147)
      vec3 linCol = pow(max(col, vec3(0.0)), vec3(1.55));
      vec3 linBloom = pow(max(bloom, vec3(0.0)), vec3(1.25));
      vec3 combined = linCol + linBloom * 0.82;

      // Subtle atmospheric vignette for diorama depth
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette;
      combined *= clamp(vig, 0.58, 1.0);

      // Exposure + ACES Filmic Tone Mapping
      combined *= uExposure;
      combined = acesFilm(combined);

      // Restore display gamma cleanly
      vec3 outCol = pow(max(combined, vec3(0.0)), vec3(1.0 / 1.55));

      gl_FragColor = vec4(outCol, 1.0);
    }
  `;

  class PostProcessor {
    constructor(renderer) {
      this.renderer = renderer;
      this.enabled = true;
      this.width = 1;
      this.height = 1;

      const gl = renderer.getContext();
      const isWebGL2 = renderer.capabilities && renderer.capabilities.isWebGL2;
      const hasDepthExt = isWebGL2 || !!gl.getExtension('WEBGL_depth_texture');
      const hasHalfFloat =
        isWebGL2 ||
        (!!gl.getExtension('OES_texture_half_float') &&
          !!gl.getExtension('OES_texture_half_float_linear'));

      this.useDepth = hasDepthExt;
      this.texType = hasHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

      // Fullscreen triangle/quad scene
      this.quadScene = new THREE.Scene();
      this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const quadGeo = new THREE.PlaneGeometry(2, 2);
      this.quadMesh = new THREE.Mesh(quadGeo, null);
      this.quadMesh.frustumCulled = false;
      this.quadScene.add(this.quadMesh);

      // Materials
      this.extractMat = new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: BLOOM_EXTRACT_FRAG,
        uniforms: {
          tDiffuse: { value: null },
          uThreshold: { value: 1.25 },
          uSoftKnee: { value: 0.35 },
        },
        depthTest: false,
        depthWrite: false,
      });

      this.blurMat = new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: BLUR_FRAG,
        uniforms: {
          tDiffuse: { value: null },
          uTexelSize: { value: new THREE.Vector2(1 / 512, 1 / 512) },
          uDirection: { value: new THREE.Vector2(1, 0) },
        },
        depthTest: false,
        depthWrite: false,
      });

      this.compositeMat = new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: COMPOSITE_FRAG,
        uniforms: {
          tColor: { value: null },
          tDepth: { value: null },
          tBloom1: { value: null },
          tBloom2: { value: null },
          uResolution: { value: new THREE.Vector2(1280, 720) },
          uNear: { value: 0.5 },
          uFar: { value: 140.0 },
          uFocusDist: { value: 26.2 },
          uFocusRange: { value: 11.5 },
          uMaxBlur: { value: 4.8 },
          uBloomStrength: { value: 0.72 },
          uExposure: { value: 1.08 },
          uVignette: { value: 0.42 },
          uUseDepth: { value: this.useDepth ? 1.0 : 0.0 },
          uInvViewProj: { value: new THREE.Matrix4() },
          uPlayerPos: { value: new THREE.Vector3(0, 0, 0) },
          uPlayerDir: { value: new THREE.Vector2(0, 1) },
          uVisionRange: { value: 16.5 },
          uVisionCosHalf: { value: Math.cos(Math.PI * 0.24) },
          uNearRadius: { value: 3.8 },
          uNightMask: { value: 0.0 },
          uHouseHalf: { value: new THREE.Vector2(3.2, 2.7) },
          uInsideHouse: { value: 0.0 },
        },
        depthTest: false,
        depthWrite: false,
      });

      // Render targets (created on resize)
      this.sceneRT = null;
      this.bloomRT1A = null;
      this.bloomRT1B = null;
      this.bloomRT2A = null;
      this.bloomRT2B = null;

      const dpr = renderer.getPixelRatio();
      this.setSize(
        Math.floor(window.innerWidth * dpr),
        Math.floor(window.innerHeight * dpr)
      );
    }

    createTarget(w, h, withDepth) {
      const opts = {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: this.texType,
        depthBuffer: !!withDepth,
        stencilBuffer: false,
      };
      const rt = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), opts);
      rt.texture.generateMipmaps = false;
      if (withDepth && this.useDepth) {
        rt.depthTexture = new THREE.DepthTexture(Math.max(1, w), Math.max(1, h));
        rt.depthTexture.type = THREE.UnsignedIntType;
        rt.depthTexture.minFilter = THREE.NearestFilter;
        rt.depthTexture.magFilter = THREE.NearestFilter;
      }
      return rt;
    }

    setSize(pixelW, pixelH) {
      this.width = Math.max(2, pixelW);
      this.height = Math.max(2, pixelH);

      if (this.sceneRT) this.sceneRT.dispose();
      if (this.bloomRT1A) this.bloomRT1A.dispose();
      if (this.bloomRT1B) this.bloomRT1B.dispose();
      if (this.bloomRT2A) this.bloomRT2A.dispose();
      if (this.bloomRT2B) this.bloomRT2B.dispose();

      this.sceneRT = this.createTarget(this.width, this.height, true);
      const halfW = Math.max(2, Math.floor(this.width / 2));
      const halfH = Math.max(2, Math.floor(this.height / 2));
      const quarterW = Math.max(2, Math.floor(this.width / 4));
      const quarterH = Math.max(2, Math.floor(this.height / 4));

      this.bloomRT1A = this.createTarget(halfW, halfH, false);
      this.bloomRT1B = this.createTarget(halfW, halfH, false);
      this.bloomRT2A = this.createTarget(quarterW, quarterH, false);
      this.bloomRT2B = this.createTarget(quarterW, quarterH, false);

      this.compositeMat.uniforms.uResolution.value.set(this.width, this.height);
    }

    setParams(params) {
      if (!params) return;
      if (params.focusDist !== undefined) this.compositeMat.uniforms.uFocusDist.value = params.focusDist;
      if (params.focusRange !== undefined) this.compositeMat.uniforms.uFocusRange.value = params.focusRange;
      if (params.maxBlur !== undefined) this.compositeMat.uniforms.uMaxBlur.value = params.maxBlur;
      if (params.bloomStrength !== undefined) this.compositeMat.uniforms.uBloomStrength.value = params.bloomStrength;
      if (params.bloomThreshold !== undefined) this.extractMat.uniforms.uThreshold.value = params.bloomThreshold;
      if (params.exposure !== undefined) this.compositeMat.uniforms.uExposure.value = params.exposure;
      if (params.vignette !== undefined) this.compositeMat.uniforms.uVignette.value = params.vignette;
      if (params.invViewProj !== undefined) this.compositeMat.uniforms.uInvViewProj.value.copy(params.invViewProj);
      if (params.playerPos !== undefined) this.compositeMat.uniforms.uPlayerPos.value.set(params.playerPos.x, 0, params.playerPos.z);
      if (params.playerDir !== undefined) this.compositeMat.uniforms.uPlayerDir.value.set(params.playerDir.x, params.playerDir.z);
      if (params.visionRange !== undefined) this.compositeMat.uniforms.uVisionRange.value = params.visionRange;
      if (params.visionCosHalf !== undefined) this.compositeMat.uniforms.uVisionCosHalf.value = params.visionCosHalf;
      if (params.nearRadius !== undefined) this.compositeMat.uniforms.uNearRadius.value = params.nearRadius;
      if (params.nightMask !== undefined) this.compositeMat.uniforms.uNightMask.value = params.nightMask;
      if (params.houseHalf !== undefined) this.compositeMat.uniforms.uHouseHalf.value.set(params.houseHalf.hw, params.houseHalf.hd);
      if (params.insideHouse !== undefined) this.compositeMat.uniforms.uInsideHouse.value = params.insideHouse ? 1.0 : 0.0;
    }

    render(scene, camera) {
      if (!this.enabled || !this.sceneRT) {
        this.renderer.render(scene, camera);
        return;
      }

      const r = this.renderer;
      // Save renderer tone mapping & output encoding so sceneRT stays linear HDR
      const prevToneMapping = r.toneMapping;
      const prevEncoding = r.outputEncoding;
      r.toneMapping = THREE.NoToneMapping;
      r.outputEncoding = THREE.LinearEncoding;

      // 1) Render 3D scene into linear HDR target + depth texture
      r.setRenderTarget(this.sceneRT);
      r.clear(true, true, false);
      r.render(scene, camera);

      // 2) Bloom extract (Full -> Half A)
      this.quadMesh.material = this.extractMat;
      this.extractMat.uniforms.tDiffuse.value = this.sceneRT.texture;
      r.setRenderTarget(this.bloomRT1A);
      r.render(this.quadScene, this.quadCamera);

      // 3) Blur Pass 1 (Half resolution tight glow)
      this.quadMesh.material = this.blurMat;
      this.blurMat.uniforms.uTexelSize.value.set(
        1.0 / this.bloomRT1A.width,
        1.0 / this.bloomRT1A.height
      );
      this.blurMat.uniforms.tDiffuse.value = this.bloomRT1A.texture;
      this.blurMat.uniforms.uDirection.value.set(1.25, 0.0);
      r.setRenderTarget(this.bloomRT1B);
      r.render(this.quadScene, this.quadCamera);

      this.blurMat.uniforms.tDiffuse.value = this.bloomRT1B.texture;
      this.blurMat.uniforms.uDirection.value.set(0.0, 1.25);
      r.setRenderTarget(this.bloomRT1A);
      r.render(this.quadScene, this.quadCamera);

      // 4) Blur Pass 2 (Quarter resolution wide atmospheric halo)
      this.blurMat.uniforms.uTexelSize.value.set(
        1.0 / this.bloomRT2A.width,
        1.0 / this.bloomRT2A.height
      );
      this.blurMat.uniforms.tDiffuse.value = this.bloomRT1A.texture;
      this.blurMat.uniforms.uDirection.value.set(1.6, 0.0);
      r.setRenderTarget(this.bloomRT2B);
      r.render(this.quadScene, this.quadCamera);

      this.blurMat.uniforms.tDiffuse.value = this.bloomRT2B.texture;
      this.blurMat.uniforms.uDirection.value.set(0.0, 1.6);
      r.setRenderTarget(this.bloomRT2A);
      r.render(this.quadScene, this.quadCamera);

      // One extra wide pass for silky smooth bloom
      this.blurMat.uniforms.tDiffuse.value = this.bloomRT2A.texture;
      this.blurMat.uniforms.uDirection.value.set(2.2, 0.0);
      r.setRenderTarget(this.bloomRT2B);
      r.render(this.quadScene, this.quadCamera);

      this.blurMat.uniforms.tDiffuse.value = this.bloomRT2B.texture;
      this.blurMat.uniforms.uDirection.value.set(0.0, 2.2);
      r.setRenderTarget(this.bloomRT2A);
      r.render(this.quadScene, this.quadCamera);

      // 5) Final Composite to Screen (DoF + Multi-scale Bloom + ACES + sRGB)
      this.quadMesh.material = this.compositeMat;
      const u = this.compositeMat.uniforms;
      u.tColor.value = this.sceneRT.texture;
      u.tDepth.value = this.sceneRT.depthTexture;
      u.tBloom1.value = this.bloomRT1A.texture;
      u.tBloom2.value = this.bloomRT2A.texture;
      u.uNear.value = camera.near;
      u.uFar.value = camera.far;

      r.setRenderTarget(null);
      r.render(this.quadScene, this.quadCamera);

      r.toneMapping = prevToneMapping;
      r.outputEncoding = prevEncoding;
    }
  }

  G.PostProcessor = PostProcessor;
})(window.Game);
