// ============================================================
// VOXEL BARRACK DEFENSE - 3D Voxel Mesh Builders (Three.js PBR)
// Crisp blocky voxel silhouettes enhanced with PBR roughness/metalness,
// metallic reflections, HDR emissive glow (for Bloom), and house fade support
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  const MAT_PRESETS = {
    matte: { roughness: 0.84, metalness: 0.04, envMapIntensity: 0.35 },
    wood: { roughness: 0.86, metalness: 0.04, envMapIntensity: 0.32 },
    stone: { roughness: 0.78, metalness: 0.08, envMapIntensity: 0.42 },
    foliage: { roughness: 0.88, metalness: 0.02, envMapIntensity: 0.28 },
    fabric: { roughness: 0.88, metalness: 0.02, envMapIntensity: 0.32 },
    skin: { roughness: 0.76, metalness: 0.02, envMapIntensity: 0.36 },
    metal: { roughness: 0.22, metalness: 0.88, envMapIntensity: 1.65 },
    darkMetal: { roughness: 0.28, metalness: 0.84, envMapIntensity: 1.45 },
    paintedMetal: { roughness: 0.36, metalness: 0.60, envMapIntensity: 1.15 },
    gold: { roughness: 0.18, metalness: 0.94, envMapIntensity: 1.85 },
    glass: { roughness: 0.08, metalness: 0.92, envMapIntensity: 1.95 },
    glow: { roughness: 0.2, metalness: 0.05, envMapIntensity: 0.5 },
  };

  const matCache = {};
  function getMat(color, opts) {
    const o = opts || {};
    const presetName = o.preset || 'matte';
    const preset = MAT_PRESETS[presetName] || MAT_PRESETS.matte;
    const unique = !!o.unique;

    const params = Object.assign({ color: color }, preset);
    if (presetName === 'glow') {
      params.emissive = new THREE.Color(o.emissive !== undefined ? o.emissive : color);
      params.emissiveIntensity = o.emissiveIntensity !== undefined ? o.emissiveIntensity : 2.1;
    }
    if (o.roughness !== undefined) params.roughness = o.roughness;
    if (o.metalness !== undefined) params.metalness = o.metalness;
    if (o.envMapIntensity !== undefined) params.envMapIntensity = o.envMapIntensity;
    if (o.emissive !== undefined) params.emissive = new THREE.Color(o.emissive);
    if (o.emissiveIntensity !== undefined) params.emissiveIntensity = o.emissiveIntensity;
    if (o.transparent !== undefined) params.transparent = o.transparent;
    if (o.opacity !== undefined) params.opacity = o.opacity;

    if (unique) {
      return new THREE.MeshStandardMaterial(params);
    }

    const key =
      color +
      '_' +
      presetName +
      '_' +
      (o.roughness ?? '') +
      '_' +
      (o.metalness ?? '') +
      '_' +
      (o.emissive ?? '') +
      '_' +
      (o.emissiveIntensity ?? '') +
      '_' +
      (o.transparent ? 't' : 'o') +
      '_' +
      (o.opacity ?? '');

    if (matCache[key]) return matCache[key];
    const m = new THREE.MeshStandardMaterial(params);
    matCache[key] = m;
    return m;
  }

  function makeBox(w, h, d, color, x, y, z, castShadow, opts) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, getMat(color, opts));
    mesh.position.set(x || 0, y || 0, z || 0);
    if (castShadow !== false) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    } else {
      mesh.receiveShadow = true;
    }
    return mesh;
  }

  // --- AAA Multi-Texture Height-Blended PBR Terrain (Seamless 512px Soil & Grass Tiled x26 + Normal Maps + World Splat) ---
  // Effective ~13K resolution detail with physical normal-mapped lighting & shadows so ground blends seamlessly with realistic lighting!
  function createGroundMesh(worldSize) {
    function hash2(ix, iy) {
      let n = (ix * 374761393 + iy * 668265263) ^ 4242;
      n = (n ^ (n >> 13)) * 1274126177;
      return ((n ^ (n >> 16)) >>> 0) / 4294967295;
    }

    function wrapNoise(x, y, period) {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = x - ix;
      const fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx);
      const uy = fy * fy * (3 - 2 * fy);
      const x0 = ((ix % period) + period) % period;
      const y0 = ((iy % period) + period) % period;
      const x1 = (x0 + 1) % period;
      const y1 = (y0 + 1) % period;
      const a = hash2(x0, y0);
      const b = hash2(x1, y0);
      const c = hash2(x0, y1);
      const d = hash2(x1, y1);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    }

    function wrapFbm(u, v, basePeriod, octaves) {
      let val = 0;
      let amp = 0.5;
      let p = basePeriod;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        val += wrapNoise(u * p, v * p, p) * amp;
        norm += amp;
        amp *= 0.5;
        p *= 2;
      }
      return val / norm;
    }

    function valueNoise(x, y) {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = x - ix;
      const fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx);
      const uy = fy * fy * (3 - 2 * fy);
      const a = hash2(ix, iy);
      const b = hash2(ix + 1, iy);
      const c = hash2(ix, iy + 1);
      const d = hash2(ix + 1, iy + 1);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    }

    function fbm(x, y, octaves) {
      let val = 0;
      let amp = 0.5;
      let freq = 1.0;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        val += valueNoise(x * freq, y * freq) * amp;
        norm += amp;
        amp *= 0.5;
        freq *= 2.02;
      }
      return val / norm;
    }

    function smoothstep(edge0, edge1, x) {
      const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
      return t * t * (3 - 2 * t);
    }

    function buildNormalFromHeight(heightArr, size, strength) {
      const nCanvas = document.createElement('canvas');
      nCanvas.width = size;
      nCanvas.height = size;
      const nCtx = nCanvas.getContext('2d');
      const nImg = nCtx.createImageData(size, size);
      const nd = nImg.data;
      const mask = size - 1;

      for (let y = 0; y < size; y++) {
        const ym = (y - 1) & mask;
        const yp = (y + 1) & mask;
        for (let x = 0; x < size; x++) {
          const xm = (x - 1) & mask;
          const xp = (x + 1) & mask;
          const tl = heightArr[ym * size + xm];
          const t = heightArr[ym * size + x];
          const tr = heightArr[ym * size + xp];
          const l = heightArr[y * size + xm];
          const r = heightArr[y * size + xp];
          const bl = heightArr[yp * size + xm];
          const b = heightArr[yp * size + x];
          const br = heightArr[yp * size + xp];

          const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
          const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
          const invLen = 1.0 / Math.hypot(dX, dY, 1.0);
          const nx = -dX * invLen;
          const ny = -dY * invLen;
          const nz = invLen;

          const idx = (y * size + x) * 4;
          nd[idx] = Math.max(0, Math.min(255, ((nx * 0.5 + 0.5) * 255) | 0));
          nd[idx + 1] = Math.max(0, Math.min(255, ((ny * 0.5 + 0.5) * 255) | 0));
          nd[idx + 2] = Math.max(0, Math.min(255, ((nz * 0.5 + 0.5) * 255) | 0));
          nd[idx + 3] = 255;
        }
      }
      nCtx.putImageData(nImg, 0, 0);
      const tex = new THREE.CanvasTexture(nCanvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 16;
      return tex;
    }

    // ------------------------------------------------------------
    // 1) Seamless 512x512 Realistic Soil & Gravel Albedo + Height + Normal
    // ------------------------------------------------------------
    const TSIZE = 512;
    const dirtCanvas = document.createElement('canvas');
    dirtCanvas.width = TSIZE;
    dirtCanvas.height = TSIZE;
    const dirtCtx = dirtCanvas.getContext('2d');
    const dirtImg = dirtCtx.createImageData(TSIZE, TSIZE);
    const dd = dirtImg.data;
    const dirtH = new Float32Array(TSIZE * TSIZE);

    for (let y = 0; y < TSIZE; y++) {
      const v = y / TSIZE;
      for (let x = 0; x < TSIZE; x++) {
        const u = x / TSIZE;
        const n1 = wrapFbm(u, v, 8, 4);
        const n2 = wrapFbm(u + 0.37, v + 0.71, 32, 3);
        const fine = hash2(x, y) - 0.5;

        const h = n1 * 0.55 + n2 * 0.35 + (fine + 0.5) * 0.1;
        dirtH[y * TSIZE + x] = h;

        const r = 74 + n1 * 42 + (n2 - 0.5) * 24 + fine * 10;
        const g = 55 + n1 * 32 + (n2 - 0.5) * 18 + fine * 8;
        const b = 38 + n1 * 21 + (n2 - 0.5) * 13 + fine * 6;

        const idx = (y * TSIZE + x) * 4;
        dd[idx] = Math.max(0, Math.min(255, r | 0));
        dd[idx + 1] = Math.max(0, Math.min(255, g | 0));
        dd[idx + 2] = Math.max(0, Math.min(255, b | 0));
        dd[idx + 3] = Math.max(0, Math.min(255, (h * 255) | 0)); // Alpha stores height for height-blending!
      }
    }
    dirtCtx.putImageData(dirtImg, 0, 0);

    // Draw subtle wrapped organic soil pebbles & clumps directly onto dirt & height
    let pSeed = 918273;
    const pRand = () => {
      pSeed = (pSeed * 16807) % 2147483647;
      return (pSeed - 1) / 2147483646;
    };
    for (let i = 0; i < 240; i++) {
      const cx = pRand() * TSIZE;
      const cy = pRand() * TSIZE;
      const rx = 1.6 + pRand() * 3.8;
      const ry = 1.2 + pRand() * 2.8;
      const ang = pRand() * Math.PI;
      const shade = Math.floor(82 + pRand() * 44);
      const isWarm = pRand() < 0.65;
      const col = isWarm
        ? `rgba(${shade + 12}, ${shade - 4}, ${shade - 18}, 0.55)`
        : `rgba(${shade}, ${shade + 2}, ${shade + 4}, 0.45)`;

      // Wrap across tile edges for 100% seamless tiling
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const px = cx + ox * TSIZE;
          const py = cy + oy * TSIZE;
          if (px < -10 || px > TSIZE + 10 || py < -10 || py > TSIZE + 10) continue;
          dirtCtx.save();
          dirtCtx.translate(px, py);
          dirtCtx.rotate(ang);
          dirtCtx.fillStyle = col;
          dirtCtx.beginPath();
          dirtCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          dirtCtx.fill();
          dirtCtx.restore();
        }
      }
      // Stamp pebble elevation into dirtH
      const ir = Math.ceil(Math.max(rx, ry));
      for (let dy = -ir; dy <= ir; dy++) {
        for (let dx = -ir; dx <= ir; dx++) {
          const dist = Math.hypot(dx / rx, dy / ry);
          if (dist < 1.0) {
            const wx = ((Math.floor(cx + dx) % TSIZE) + TSIZE) % TSIZE;
            const wy = ((Math.floor(cy + dy) % TSIZE) + TSIZE) % TSIZE;
            dirtH[wy * TSIZE + wx] = Math.min(1.0, dirtH[wy * TSIZE + wx] + (1 - dist * dist) * 0.28);
          }
        }
      }
    }

    const dirtColTex = new THREE.CanvasTexture(dirtCanvas);
    dirtColTex.wrapS = THREE.RepeatWrapping;
    dirtColTex.wrapT = THREE.RepeatWrapping;
    dirtColTex.anisotropy = 16;
    const dirtNormTex = buildNormalFromHeight(dirtH, TSIZE, 2.8);

    // ------------------------------------------------------------
    // 2) Seamless 512x512 Realistic Grass Turf (Layered Blades + Height + Normal)
    // ------------------------------------------------------------
    const grassCanvas = document.createElement('canvas');
    grassCanvas.width = TSIZE;
    grassCanvas.height = TSIZE;
    const grassCtx = grassCanvas.getContext('2d');
    const grassImg = grassCtx.createImageData(TSIZE, TSIZE);
    const gd = grassImg.data;
    const grassH = new Float32Array(TSIZE * TSIZE);

    // Dark rich mossy soil base beneath grass blades
    for (let y = 0; y < TSIZE; y++) {
      const v = y / TSIZE;
      for (let x = 0; x < TSIZE; x++) {
        const u = x / TSIZE;
        const n1 = wrapFbm(u + 0.19, v + 0.43, 8, 4);
        const n2 = wrapFbm(u + 0.61, v + 0.13, 24, 3);
        grassH[y * TSIZE + x] = 0.28 + n1 * 0.25 + n2 * 0.14;

        const idx = (y * TSIZE + x) * 4;
        gd[idx] = Math.max(0, Math.min(255, (28 + n1 * 22 + (n2 - 0.5) * 14) | 0));
        gd[idx + 1] = Math.max(0, Math.min(255, (48 + n1 * 32 + (n2 - 0.5) * 18) | 0));
        gd[idx + 2] = Math.max(0, Math.min(255, (22 + n1 * 14 + (n2 - 0.5) * 10) | 0));
        gd[idx + 3] = 255;
      }
    }
    grassCtx.putImageData(grassImg, 0, 0);

    // Paint thousands of wrapped micro grass blades (layered dark -> mid -> sunlit tips)
    const grassHCanvas = document.createElement('canvas');
    grassHCanvas.width = TSIZE;
    grassHCanvas.height = TSIZE;
    const ghCtx = grassHCanvas.getContext('2d');
    ghCtx.fillStyle = '#5a5a5a';
    ghCtx.fillRect(0, 0, TSIZE, TSIZE);

    const bladePalette = [
      'rgba(30, 56, 26, 0.85)',
      'rgba(38, 68, 30, 0.85)',
      'rgba(48, 82, 35, 0.82)',
      'rgba(60, 94, 40, 0.78)',
      'rgba(78, 92, 42, 0.65)', // dry olive tip
    ];

    for (let i = 0; i < 4200; i++) {
      const cx = pRand() * TSIZE;
      const cy = pRand() * TSIZE;
      const len = 4.5 + pRand() * 9.5;
      const ang = pRand() * Math.PI * 2;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      const w = 1.0 + pRand() * 1.4;
      const tier = Math.floor(Math.pow(pRand(), 0.85) * bladePalette.length);
      const col = bladePalette[Math.min(bladePalette.length - 1, tier)];
      const hShade = Math.floor(110 + tier * 32);
      const hCol = `rgba(${hShade},${hShade},${hShade},0.75)`;

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const px = cx + ox * TSIZE;
          const py = cy + oy * TSIZE;
          if (px < -14 || px > TSIZE + 14 || py < -14 || py > TSIZE + 14) continue;
          grassCtx.strokeStyle = col;
          grassCtx.lineWidth = w;
          grassCtx.beginPath();
          grassCtx.moveTo(px, py);
          grassCtx.lineTo(px + dx, py + dy);
          grassCtx.stroke();

          ghCtx.strokeStyle = hCol;
          ghCtx.lineWidth = w;
          ghCtx.beginPath();
          ghCtx.moveTo(px, py);
          ghCtx.lineTo(px + dx, py + dy);
          ghCtx.stroke();
        }
      }
    }

    // Merge blade heights into grassH & pack into grassCanvas alpha for crisp height-blending!
    const ghData = ghCtx.getImageData(0, 0, TSIZE, TSIZE).data;
    const finalGrassImg = grassCtx.getImageData(0, 0, TSIZE, TSIZE);
    const fgd = finalGrassImg.data;
    for (let i = 0; i < TSIZE * TSIZE; i++) {
      const hVal = Math.min(1.0, grassH[i] * 0.42 + (ghData[i * 4] / 255) * 0.58);
      grassH[i] = hVal;
      fgd[i * 4 + 3] = Math.max(0, Math.min(255, (hVal * 255) | 0));
    }
    grassCtx.putImageData(finalGrassImg, 0, 0);

    const grassColTex = new THREE.CanvasTexture(grassCanvas);
    grassColTex.wrapS = THREE.RepeatWrapping;
    grassColTex.wrapT = THREE.RepeatWrapping;
    grassColTex.anisotropy = 16;
    const grassNormTex = buildNormalFromHeight(grassH, TSIZE, 3.2);

    // ------------------------------------------------------------
    // 3) World-Scale 512x512 Splat Mask (R=Dirt Mask, G=Moisture/Ruts/Macro Shade, B=Biome Tint)
    // ------------------------------------------------------------
    const SSIZE = 512;
    const splatCanvas = document.createElement('canvas');
    splatCanvas.width = SSIZE;
    splatCanvas.height = SSIZE;
    const splatCtx = splatCanvas.getContext('2d');
    const splatImg = splatCtx.createImageData(SSIZE, SSIZE);
    const sd = splatImg.data;

    for (let py = 0; py < SSIZE; py++) {
      const wz = ((py + 0.5) / SSIZE - 0.5) * worldSize;
      for (let px = 0; px < SSIZE; px++) {
        const wx = ((px + 0.5) / SSIZE - 0.5) * worldSize;
        const macro = fbm(wx * 0.075 + 11.3, wz * 0.075 - 7.1, 3);
        const mid = fbm(wx * 0.24 - 4.7, wz * 0.24 + 19.2, 3);
        const biome = fbm(wx * 0.055 + 42.1, wz * 0.055 - 23.8, 3);

        const warp = (macro - 0.5) * 4.4 + (mid - 0.5) * 1.5;
        const distCenter = Math.hypot(wx, wz);
        const yardMask = 1.0 - smoothstep(8.8, 13.6, distCenter + warp);

        const rWarpX = (macro - 0.5) * 2.2 + (mid - 0.5) * 0.8;
        const rWarpZ = (fbm(wx * 0.08 - 22.1, wz * 0.08 + 5.4, 3) - 0.5) * 2.2 + (mid - 0.5) * 0.8;
        const roadX = 1.0 - smoothstep(1.85, 3.9, Math.abs(wz + rWarpX));
        const roadZ = 1.0 - smoothstep(1.85, 3.9, Math.abs(wx + rWarpZ));
        const wildDirt = smoothstep(0.68, 0.84, macro * 0.72 + mid * 0.28) * 0.58;

        let dirtMask = Math.max(yardMask, roadX, roadZ, wildDirt);
        dirtMask = smoothstep(0.12, 0.88, dirtMask + (mid - 0.5) * 0.24);

        // Tire tracks / compacted darker moisture along paths + natural ground shading variation
        const rut =
          (roadX * (1.0 - smoothstep(0.35, 1.25, Math.abs(Math.abs(wz + rWarpX) - 0.88))) +
            roadZ * (1.0 - smoothstep(0.35, 1.25, Math.abs(Math.abs(wx + rWarpZ) - 0.88)))) *
          0.35;
        const macroShade = Math.max(0, Math.min(1, 0.35 + macro * 0.45 + rut));

        const idx = (py * SSIZE + px) * 4;
        sd[idx] = (dirtMask * 255) | 0;
        sd[idx + 1] = (macroShade * 255) | 0;
        sd[idx + 2] = (biome * 255) | 0;
        sd[idx + 3] = 255;
      }
    }
    splatCtx.putImageData(splatImg, 0, 0);

    const splatTex = new THREE.CanvasTexture(splatCanvas);
    splatTex.minFilter = THREE.LinearFilter;
    splatTex.magFilter = THREE.LinearFilter;

    // ------------------------------------------------------------
    // 4) Custom PBR Terrain Material (Height-Blended Dual-Layer Normal/Albedo/Roughness)
    // ------------------------------------------------------------
    const geo = new THREE.PlaneGeometry(worldSize, worldSize);
    const mat = new THREE.MeshStandardMaterial({
      map: splatTex,
      normalMap: dirtNormTex,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.32,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.tSplat = { value: splatTex };
      shader.uniforms.tDirtCol = { value: dirtColTex };
      shader.uniforms.tDirtNorm = { value: dirtNormTex };
      shader.uniforms.tGrassCol = { value: grassColTex };
      shader.uniforms.tGrassNorm = { value: grassNormTex };
      shader.uniforms.uTileRepeat = { value: Math.max(26.0, worldSize * 0.24) };

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D tSplat;
        uniform sampler2D tDirtCol;
        uniform sampler2D tDirtNorm;
        uniform sampler2D tGrassCol;
        uniform sampler2D tGrassNorm;
        uniform float uTileRepeat;
        `
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec4 splatVal = texture2D(tSplat, vUv);
        vec2 tuv1 = vUv * uTileRepeat;
        // Rotated secondary tile scale breaks up any visible repeating pattern across the 110m map!
        vec2 tuv2 = mat2(0.866, -0.5, 0.5, 0.866) * (vUv * (uTileRepeat * 0.43)) + vec2(0.31, 0.17);
        float antiTile = smoothstep(0.25, 0.75, splatVal.b);

        vec4 dS1 = texture2D(tDirtCol, tuv1);
        vec4 dS2 = texture2D(tDirtCol, tuv2);
        vec4 dirtCol = mix(dS1, dS2, antiTile * 0.42);

        vec4 gS1 = texture2D(tGrassCol, tuv1);
        vec4 gS2 = texture2D(tGrassCol, tuv2);
        vec4 grassCol = mix(gS1, gS2, antiTile * 0.45);

        // Height-based blending: grass blades organically overlap dirt edges instead of a blurry fade!
        float dirtW = splatVal.r;
        float grassH = grassCol.a + (1.0 - dirtW) * 1.15;
        float dirtH  = dirtCol.a  + dirtW * 1.15;
        float terrainBlend = smoothstep(-0.18, 0.18, dirtH - grassH);

        // Macro moisture / shade & dry meadow biome variation
        float macroLight = mix(0.82, 1.14, splatVal.g);
        vec3 grassTinted = mix(grassCol.rgb, grassCol.rgb * vec3(1.12, 1.04, 0.84), smoothstep(0.55, 0.9, splatVal.b) * 0.55);
        vec3 dirtTinted = dirtCol.rgb * mix(1.06, 0.84, smoothstep(0.58, 0.92, splatVal.g));

        // Subtle moist dark loam right at the grass/dirt transition seam
        float borderLoam = 4.0 * terrainBlend * (1.0 - terrainBlend);
        vec3 finalTerrainCol = mix(grassTinted, dirtTinted, terrainBlend) * macroLight * (1.0 - borderLoam * 0.14);
        diffuseColor.rgb *= finalTerrainCol;
        `
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
        float grassRough = mix(0.95, 0.84, grassCol.a);
        float dirtRough  = mix(0.90, 0.64, smoothstep(0.52, 0.90, splatVal.g));
        float roughnessFactor = mix(grassRough, dirtRough, terrainBlend);
        `
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
        vec3 dN1 = texture2D(tDirtNorm, tuv1).xyz * 2.0 - 1.0;
        vec3 dN2 = texture2D(tDirtNorm, tuv2).xyz * 2.0 - 1.0;
        vec3 gN1 = texture2D(tGrassNorm, tuv1).xyz * 2.0 - 1.0;
        vec3 gN2 = texture2D(tGrassNorm, tuv2).xyz * 2.0 - 1.0;
        vec3 mapN = normalize(mix(mix(gN1, gN2, antiTile * 0.35), mix(dN1, dN2, antiTile * 0.35), terrainBlend));
        mapN.xy *= normalScale;
        normal = perturbNormal2Arb( - vViewPosition, normal, mapN, faceDirection );
        `
      );
    };

    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    return mesh;
  }

  // --- Player Voxel Soldier (Green for local player, Blue for online co-op allies) ---
  function createPlayerMesh(isAlly) {
    const root = new THREE.Group();
    const legCol = isAlly ? 0x264363 : 0x3b4d31;
    const torsoCol = isAlly ? 0x35699e : 0x556b3c;
    const capCol = isAlly ? 0x2a5480 : 0x4c5e38;
    const brimCol = isAlly ? 0x1e3c5c : 0x3a4a2b;

    // Legs + metallic boot toe accent
    const legL = makeBox(0.28, 0.62, 0.28, legCol, -0.17, 0.31, 0, true, { preset: 'fabric' });
    const legR = makeBox(0.28, 0.62, 0.28, legCol, 0.17, 0.31, 0, true, { preset: 'fabric' });
    root.add(legL, legR);

    // Torso + metallic belt buckle
    const torso = makeBox(0.68, 0.72, 0.38, torsoCol, 0, 0.98, 0, true, { preset: 'fabric' });
    const belt = makeBox(0.7, 0.1, 0.4, 0x2a2f33, 0, 0.68, 0, true, { preset: 'matte' });
    const buckle = makeBox(0.16, 0.09, 0.06, 0xc8d2dc, 0, 0.68, 0.21, false, { preset: 'metal' });
    root.add(torso, belt, buckle);

    // Vest visual (toggled by equip.body) - Metallic armor plates!
    const vestGroup = new THREE.Group();
    vestGroup.add(makeBox(0.76, 0.58, 0.46, 0x3c4752, 0, 1.0, 0, true, { preset: 'paintedMetal' }));
    vestGroup.add(makeBox(0.56, 0.38, 0.08, 0x677582, 0, 1.04, 0.23, false, { preset: 'metal' }));
    vestGroup.add(makeBox(0.56, 0.38, 0.08, 0x677582, 0, 1.04, -0.23, false, { preset: 'metal' }));
    vestGroup.visible = false;
    root.add(vestGroup);

    // Head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.62, 0);
    const head = makeBox(0.52, 0.52, 0.52, 0xd8b48a, 0, 0, 0, true, { preset: 'skin' });
    const eyeL = makeBox(0.08, 0.08, 0.05, 0x1a1d20, -0.11, 0.04, 0.26, false, { preset: 'glass' });
    const eyeR = makeBox(0.08, 0.08, 0.05, 0x1a1d20, 0.11, 0.04, 0.26, false, { preset: 'glass' });
    const cap = makeBox(0.56, 0.18, 0.56, capCol, 0, 0.22, 0, true, { preset: 'fabric' });
    const brim = makeBox(0.54, 0.07, 0.2, brimCol, 0, 0.16, 0.32, true, { preset: 'fabric' });
    headGroup.add(head, eyeL, eyeR, cap, brim);

    // Helmet visual (toggled by equip.head) - Painted Steel Helmet + HDR Headlamp!
    const helmetGroup = new THREE.Group();
    helmetGroup.add(makeBox(0.62, 0.28, 0.62, 0x4c6140, 0, 0.22, 0, true, { preset: 'paintedMetal' }));
    helmetGroup.add(makeBox(0.66, 0.1, 0.66, 0x3b4d31, 0, 0.1, 0, true, { preset: 'paintedMetal' }));
    const headlampHousing = makeBox(0.28, 0.18, 0.14, 0x333b42, 0, 0.24, 0.31, true, { preset: 'metal' });
    const headlampBulb = makeBox(0.22, 0.12, 0.08, 0xfff5b0, 0, 0.24, 0.38, false, {
      preset: 'glow',
      emissive: 0xfff0a0,
      emissiveIntensity: 3.0,
    });
    const headlamp = new THREE.Group();
    headlamp.add(headlampHousing, headlampBulb);
    headlamp.visible = false;
    helmetGroup.add(headlamp);
    helmetGroup.visible = false;
    headGroup.add(helmetGroup);
    root.add(headGroup);

    // Arms + Weapon mount
    const armL = makeBox(0.24, 0.62, 0.24, torsoCol, -0.46, 1.0, 0.14, true, { preset: 'fabric' });
    armL.rotation.x = -0.7;
    const armR = new THREE.Group();
    armR.position.set(0.42, 1.15, 0.05);
    const armRMesh = makeBox(0.24, 0.6, 0.24, torsoCol, 0, -0.18, 0.2, true, { preset: 'fabric' });
    armRMesh.rotation.x = -1.1;
    armR.add(armRMesh);

    const weaponHolder = new THREE.Group();
    weaponHolder.position.set(-0.08, -0.16, 0.55);
    armR.add(weaponHolder);
    root.add(armL, armR);

    // Multi-layered Starburst HDR Muzzle Flash (blooms vividly & rotates on every shot!)
    const muzzleFlash = new THREE.Group();
    const flashCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffe484,
      emissiveIntensity: 5.2,
      roughness: 0.1,
    });
    const flashSpikeMat = new THREE.MeshStandardMaterial({
      color: 0xffc855,
      emissive: 0xff8c29,
      emissiveIntensity: 4.2,
      transparent: true,
      opacity: 0.92,
      roughness: 0.2,
    });
    muzzleFlash.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.52), flashCoreMat));
    muzzleFlash.add(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.2), flashSpikeMat));
    muzzleFlash.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.68, 0.2), flashSpikeMat));
    muzzleFlash.position.set(0.32, 1.02, 1.44);
    muzzleFlash.visible = false;
    root.add(muzzleFlash);

    root.userData = {
      legL,
      legR,
      armL,
      armR,
      armRMesh,
      head,
      eyeL,
      eyeR,
      origHeadMat: head.material,
      origEyeMat: eyeL.material,
      vestMesh: vestGroup,
      helmetGroup,
      headlamp,
      cap,
      brim,
      weaponHolder,
      muzzleFlash,
      _infectedVisual: false,
    };
    return root;
  }

  // Shared materials for infected (zombified) players!
  const PLAYER_ZOMBIE_SKIN_MAT = new THREE.MeshStandardMaterial({
    color: 0x678a52,
    roughness: 0.85,
    metalness: 0.0,
    emissive: 0x1a3812,
    emissiveIntensity: 0.45,
  });
  const PLAYER_ZOMBIE_EYE_MAT = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: 0xff281c,
    emissiveIntensity: 3.2,
    roughness: 0.15,
  });

  function setPlayerInfectedVisual(playerMesh, infected) {
    if (!playerMesh || !playerMesh.userData) return;
    const ud = playerMesh.userData;
    const flag = !!infected;
    if (ud._infectedVisual === flag) return;
    ud._infectedVisual = flag;
    if (ud.head) ud.head.material = flag ? PLAYER_ZOMBIE_SKIN_MAT : ud.origHeadMat;
    if (ud.eyeL) ud.eyeL.material = flag ? PLAYER_ZOMBIE_EYE_MAT : ud.origEyeMat;
    if (ud.eyeR) ud.eyeR.material = flag ? PLAYER_ZOMBIE_EYE_MAT : ud.origEyeMat;
    if (ud.weaponHolder) ud.weaponHolder.visible = !flag;
    if (ud.muzzleFlash && flag) ud.muzzleFlash.visible = false;
    if (ud.armL) {
      ud.armL.rotation.x = flag ? -1.48 : -0.7;
      ud.armL.position.set(-0.46, flag ? 1.12 : 1.0, flag ? 0.28 : 0.14);
    }
    if (ud.armRMesh) {
      ud.armRMesh.rotation.x = flag ? -1.48 : -1.1;
      ud.armRMesh.position.set(0, flag ? -0.05 : -0.18, flag ? 0.28 : 0.2);
    }
  }

  // Update held item 3D voxel model on player hand (with crisp metallic reflections!)
  function updatePlayerHeldMesh(playerMesh, itemInst) {
    const holder = playerMesh.userData.weaponHolder;
    while (holder.children.length > 0) {
      holder.remove(holder.children[0]);
    }
    if (!itemInst) return;
    const id = itemInst.id;
    const def = G.ITEMS[id];
    if (!def) return;

    if (def.weaponType === 'gun') {
      const g = new THREE.Group();
      if (id === 'handgun') {
        g.add(makeBox(0.14, 0.16, 0.46, 0x8b96a3, 0, 0.06, 0.15, true, { preset: 'metal' }));
        g.add(makeBox(0.12, 0.22, 0.14, 0x2c3238, 0, -0.08, 0.02, true, { preset: 'darkMetal' }));
      } else if (id === 'smg') {
        g.add(makeBox(0.16, 0.18, 0.72, 0x5c6773, 0, 0.06, 0.26, true, { preset: 'metal' }));
        g.add(makeBox(0.1, 0.32, 0.12, 0x2d343b, 0, -0.12, 0.34, true, { preset: 'darkMetal' }));
        g.add(makeBox(0.08, 0.08, 0.22, 0xb0bac4, 0, 0.06, 0.68, true, { preset: 'metal' }));
      } else if (id === 'shotgun') {
        g.add(makeBox(0.16, 0.16, 0.98, 0x798591, 0, 0.08, 0.34, true, { preset: 'metal' }));
        g.add(makeBox(0.17, 0.18, 0.4, 0x7d4f28, 0, 0.02, -0.06, true, { preset: 'wood' }));
      } else if (id === 'marksman') {
        g.add(makeBox(0.15, 0.16, 1.28, 0x62705e, 0, 0.07, 0.45, true, { preset: 'paintedMetal' }));
        g.add(makeBox(0.11, 0.11, 0.36, 0xa8b5c2, 0, 0.07, 1.15, true, { preset: 'metal' }));
        g.add(makeBox(0.12, 0.12, 0.36, 0x2a3138, 0, 0.21, 0.3, true, { preset: 'darkMetal' }));
        g.add(makeBox(0.1, 0.1, 0.05, 0x4cc9ff, 0, 0.21, 0.49, false, { preset: 'glass' }));
      } else if (id === 'crossbow') {
        g.add(makeBox(0.14, 0.14, 0.92, 0x8f6239, 0, 0.06, 0.32, true, { preset: 'wood' }));
        g.add(makeBox(0.95, 0.08, 0.12, 0xb8c5d2, 0, 0.08, 0.65, true, { preset: 'metal' }));
        g.add(makeBox(0.05, 0.05, 0.85, 0xe4edf5, 0, 0.14, 0.45, false, { preset: 'metal' }));
      } else if (id === 'lmg') {
        g.add(makeBox(0.2, 0.22, 1.12, 0x4c5864, 0, 0.08, 0.4, true, { preset: 'paintedMetal' }));
        g.add(makeBox(0.12, 0.12, 0.4, 0xa8b5c2, 0, 0.08, 1.06, true, { preset: 'metal' }));
        g.add(makeBox(0.28, 0.28, 0.26, 0x4b6340, 0, -0.14, 0.38, true, { preset: 'paintedMetal' }));
      } else if (id === 'flamethrower') {
        // Pressurized red napalm tank + brass nozzle + glowing pilot flame!
        g.add(makeBox(0.24, 0.24, 0.65, 0xc93628, 0, 0.06, 0.16, true, { preset: 'paintedMetal' }));
        g.add(makeBox(0.16, 0.16, 0.72, 0x7d8a96, 0, 0.08, 0.72, true, { preset: 'metal' }));
        g.add(makeBox(0.2, 0.2, 0.14, 0xe8b848, 0, 0.08, 1.08, true, { preset: 'gold' }));
        g.add(makeBox(0.1, 0.14, 0.12, 0xff9d2e, 0, 0.02, 1.18, false, {
          preset: 'glow',
          emissive: 0xff6e1a,
          emissiveIntensity: 3.4,
        }));
      } else if (id === 'grenade_launcher') {
        // Heavy rotary drum grenade launcher
        g.add(makeBox(0.18, 0.18, 0.96, 0x526346, 0, 0.08, 0.35, true, { preset: 'paintedMetal' }));
        g.add(makeBox(0.32, 0.32, 0.32, 0x3a424a, 0, 0.04, 0.28, true, { preset: 'darkMetal' }));
        g.add(makeBox(0.22, 0.22, 0.42, 0x8d9aa6, 0, 0.09, 0.85, true, { preset: 'metal' }));
      } else if (id === 'rpg') {
        // Iconic shoulder-mounted olive tube + red warhead nose cone!
        g.add(makeBox(0.24, 0.24, 1.32, 0x4a5e40, 0, 0.14, 0.28, true, { preset: 'paintedMetal' }));
        g.add(makeBox(0.3, 0.3, 0.2, 0x2c333a, 0, 0.14, -0.38, true, { preset: 'darkMetal' }));
        g.add(makeBox(0.32, 0.32, 0.38, 0xd43b2c, 0, 0.14, 1.08, true, { preset: 'paintedMetal' }));
        g.add(makeBox(0.2, 0.2, 0.18, 0xf2c249, 0, 0.14, 1.32, true, { preset: 'gold' }));
      } else if (id === 'railgun') {
        // Twin steel magnetic rails + intense cyan glowing plasma core!
        g.add(makeBox(0.22, 0.22, 0.52, 0x38434f, 0, 0.08, 0.12, true, { preset: 'darkMetal' }));
        g.add(makeBox(0.1, 0.08, 1.05, 0xd4e0ec, -0.09, 0.12, 0.72, true, { preset: 'metal' }));
        g.add(makeBox(0.1, 0.08, 1.05, 0xd4e0ec, 0.09, 0.12, 0.72, true, { preset: 'metal' }));
        g.add(makeBox(0.12, 0.12, 0.96, 0x4cc9ff, 0, 0.1, 0.68, false, {
          preset: 'glow',
          emissive: 0x38c2ff,
          emissiveIntensity: 3.6,
        }));
      } else {
        // assault rifle
        g.add(makeBox(0.16, 0.18, 1.06, 0x536156, 0, 0.07, 0.38, true, { preset: 'paintedMetal' }));
        g.add(makeBox(0.1, 0.1, 0.26, 0x9aa6b2, 0, 0.07, 0.96, true, { preset: 'metal' }));
        g.add(makeBox(0.11, 0.28, 0.14, 0x2b312d, 0, -0.1, 0.35, true, { preset: 'darkMetal' }));
      }

      // Attachment visual blocks (Metallic & Glowing)
      const att = itemInst.attachments || {};
      if (att.optic) {
        g.add(makeBox(0.12, 0.12, 0.18, 0x3a434d, 0, 0.2, 0.22, true, { preset: 'metal' }));
        g.add(makeBox(0.06, 0.06, 0.05, 0x45ff7a, 0, 0.2, 0.32, false, {
          preset: 'glow',
          emissive: 0x3dff72,
          emissiveIntensity: 2.8,
        }));
      }
      if (att.light) {
        g.add(makeBox(0.1, 0.1, 0.22, 0x7d8a96, 0.12, 0.04, 0.48, true, { preset: 'metal' }));
        g.add(makeBox(0.08, 0.08, 0.05, 0xfff6a8, 0.12, 0.04, 0.61, false, {
          preset: 'glow',
          emissive: 0xfff099,
          emissiveIntensity: 3.2,
        }));
      }
      if (att.mag) {
        g.add(makeBox(0.13, 0.36, 0.16, 0xe0a542, 0, -0.16, 0.32, true, { preset: 'gold' }));
      }
      if (att.muzzle) {
        if (att.muzzle === 'att_suppressor') {
          // Matte tactical suppressor cylinder/box
          g.add(makeBox(0.11, 0.11, 0.44, 0x262d34, 0, 0.07, 0.96, true, { preset: 'darkMetal' }));
          g.add(makeBox(0.12, 0.03, 0.14, 0x45e675, 0, 0.12, 0.92, false, { preset: 'glow', emissive: 0x35d665, emissiveIntensity: 1.4 }));
        } else {
          g.add(makeBox(0.13, 0.13, 0.28, 0xc96248, 0, 0.07, 0.88, true, { preset: 'metal' }));
        }
      }
      // High-level weapon visual evolution (Lv.20+ gold rail, Lv.50+ cyan plasma core, Lv.80+ legendary trim)
      const upLv = itemInst.upgradeLv || 1;
      if (upLv >= 20) {
        g.add(makeBox(0.18, 0.04, 0.42, 0xf2c249, 0, 0.16, 0.28, false, { preset: 'gold' }));
      }
      if (upLv >= 50) {
        g.add(makeBox(0.19, 0.05, 0.34, 0x4cc9ff, 0, 0.07, 0.42, false, {
          preset: 'glow',
          emissive: 0x38b6ff,
          emissiveIntensity: 2.5,
        }));
      }
      if (upLv >= 80) {
        g.add(makeBox(0.18, 0.04, 0.3, 0xffd54f, 0, -0.02, 0.62, false, { preset: 'gold' }));
      }
      holder.add(g);
    } else if (id === 'axe') {
      const g = new THREE.Group();
      g.add(makeBox(0.1, 0.1, 0.85, 0x8a5a30, 0, 0, 0.25, true, { preset: 'wood' }));
      g.add(makeBox(0.34, 0.09, 0.3, 0xd8e2ec, 0.12, 0, 0.58, true, { preset: 'metal' }));
      holder.add(g);
    } else if (id === 'pickaxe') {
      const g = new THREE.Group();
      g.add(makeBox(0.1, 0.1, 0.88, 0x8a5a30, 0, 0, 0.25, true, { preset: 'wood' }));
      g.add(makeBox(0.7, 0.11, 0.16, 0xb8c8d8, 0, 0, 0.62, true, { preset: 'metal' }));
      holder.add(g);
    } else if (id === 'knife') {
      const g = new THREE.Group();
      g.add(makeBox(0.08, 0.08, 0.24, 0x59422e, 0, 0, 0.06, true, { preset: 'wood' }));
      g.add(makeBox(0.06, 0.1, 0.38, 0xe4edf5, 0, 0, 0.34, true, { preset: 'metal' }));
      holder.add(g);
    } else if (def.category === 'buildable') {
      holder.add(makeBox(0.34, 0.34, 0.34, parseInt(def.color.replace('#', '0x'), 16), 0, 0.05, 0.2, true, { preset: 'wood' }));
    } else if (id === 'medkit') {
      holder.add(makeBox(0.34, 0.24, 0.28, 0xeef2f5, 0, 0.02, 0.2, true, { preset: 'paintedMetal' }));
      holder.add(makeBox(0.14, 0.26, 0.1, 0x46e064, 0, 0.02, 0.2, false, {
        preset: 'glow',
        emissive: 0x3ad658,
        emissiveIntensity: 1.3,
      }));
    }
  }

  // Shared high-intensity hit flash material for zero-overhead per-zombie impact flash!
  const ZOMBIE_HIT_FLASH_MAT = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xff8c7a,
    emissiveIntensity: 2.6,
    roughness: 0.3,
  });

  function setZombieHitFlash(zombieMesh, flashing) {
    if (!zombieMesh || zombieMesh.userData._flashing === flashing) return;
    zombieMesh.userData._flashing = flashing;
    const parts = zombieMesh.userData.flashParts;
    if (!parts) return;
    for (let i = 0; i < parts.length; i++) {
      const m = parts[i];
      m.material = flashing ? ZOMBIE_HIT_FLASH_MAT : m.userData.origMat;
    }
  }

  // Deterministic gait selector from zombie type + ID (syncs identically across Host & Guest with zero bandwidth!)
  function hashZombieId(idStr) {
    const s = String(idStr || 'z1');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function pickZombieGait(typeId, idStr) {
    if (typeId === 'dog') return 'hound_gallop';
    if (typeId === 'crawler') return 'crawler';
    if (typeId === 'fast') return 'frantic_sprint';
    if (typeId === 'berserker') return 'berserk_stalk';
    if (typeId === 'brute') return 'power_stomper';
    if (typeId === 'boss') return 'titan_march';
    // Diverse walking motions for standard zombies!
    const h = hashZombieId(idStr) % 100;
    if (h < 38) return 'limp_reach'; // Arms outstretched + dragging one leg!
    if (h < 68) return 'shamble_reach'; // Classic arms-forward swaying shambler
    if (h < 86) return 'one_arm_drag'; // One arm reaching, one arm dangling limp + dragging foot
    return 'hunch_stalk'; // Low hunched stalker with creeping arms
  }

  // --- Articulated Zombie Voxel Meshes (Outstretched Limpers, Ground Crawlers, Muscular Hulks & Dogs!) ---
  function createZombieMesh(typeDef, idStr) {
    const root = new THREE.Group();
    const s = typeDef.scale || 1.0;
    const gait = pickZombieGait(typeDef.id, idStr);

    if (typeDef.isDog) {
      const bodyRig = new THREE.Group();
      bodyRig.position.set(0, 0.56, 0);
      const body = makeBox(0.5, 0.44, 1.05, typeDef.skinColor, 0, 0, 0, true, { preset: 'skin' });
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.16, 0.58);
      headGroup.add(makeBox(0.42, 0.38, 0.46, 0x2f3236, 0, 0, 0.04, true, { preset: 'skin' }));
      headGroup.add(makeBox(0.28, 0.22, 0.26, 0x4b4f54, 0, -0.08, 0.34, true, { preset: 'skin' }));
      const eyeColor = typeDef.eyeColor || 0x9bff3b;
      headGroup.add(makeBox(0.1, 0.1, 0.06, eyeColor, -0.12, 0.06, 0.28, false, {
        preset: 'glow',
        emissive: eyeColor,
        emissiveIntensity: 3.2,
      }));
      headGroup.add(makeBox(0.1, 0.1, 0.06, eyeColor, 0.12, 0.06, 0.28, false, {
        preset: 'glow',
        emissive: eyeColor,
        emissiveIntensity: 3.2,
      }));
      bodyRig.add(body, headGroup);

      const makeDogLeg = (lx, lz) => {
        const piv = new THREE.Group();
        piv.position.set(lx, 0.42, lz);
        piv.add(makeBox(0.16, 0.44, 0.16, 0x26292c, 0, -0.22, 0, true, { preset: 'skin' }));
        return piv;
      };
      const legFL = makeDogLeg(-0.17, 0.34);
      const legFR = makeDogLeg(0.17, 0.34);
      const legBL = makeDogLeg(-0.17, -0.34);
      const legBR = makeDogLeg(0.17, -0.34);
      root.add(bodyRig, legFL, legFR, legBL, legBR);
      root.userData = { bodyRig, headGroup, legL: legFL, legR: legFR, legBL, legBR, isDog: true, gait };
    } else if (typeDef.isCrawler) {
      // --- Prone Ground-Crawling Zombie! ---
      const bodyRig = new THREE.Group();
      bodyRig.position.set(0, 0.23, 0);

      // Horizontal torso flat near the ground
      const torso = makeBox(0.66, 0.34, 0.82, typeDef.shirtColor, 0, 0, -0.04, true, { preset: 'fabric' });
      // Torn bloody lower back detail
      const wound = makeBox(0.46, 0.12, 0.26, 0x7d1919, 0, 0.14, -0.4, false, { preset: 'matte' });
      bodyRig.add(torso, wound);

      // Raised head craning forward to glare at the player!
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.16, 0.46);
      headGroup.add(makeBox(0.5, 0.48, 0.5, typeDef.skinColor, 0, 0.08, 0.1, true, { preset: 'skin' }));
      const eyeCol = 0xff4234;
      headGroup.add(makeBox(0.1, 0.08, 0.05, eyeCol, -0.12, 0.1, 0.36, false, {
        preset: 'glow',
        emissive: eyeCol,
        emissiveIntensity: 2.8,
      }));
      headGroup.add(makeBox(0.1, 0.08, 0.05, eyeCol, 0.12, 0.1, 0.36, false, {
        preset: 'glow',
        emissive: eyeCol,
        emissiveIntensity: 2.8,
      }));
      bodyRig.add(headGroup);

      // Crawling arms reaching forward along the ground (shoulder pivots)
      const armL = new THREE.Group();
      armL.position.set(-0.42, 0.02, 0.28);
      armL.add(makeBox(0.22, 0.22, 0.68, typeDef.skinColor, 0, -0.04, 0.3, true, { preset: 'skin' }));
      armL.add(makeBox(0.24, 0.12, 0.16, 0x4f5e46, 0, -0.09, 0.62, false, { preset: 'skin' }));

      const armR = new THREE.Group();
      armR.position.set(0.42, 0.02, 0.28);
      armR.add(makeBox(0.22, 0.22, 0.68, typeDef.skinColor, 0, -0.04, 0.3, true, { preset: 'skin' }));
      armR.add(makeBox(0.24, 0.12, 0.16, 0x4f5e46, 0, -0.09, 0.62, false, { preset: 'skin' }));
      bodyRig.add(armL, armR);

      // Trailing / maimed legs dragging behind on the dirt
      const legL = new THREE.Group();
      legL.position.set(-0.18, -0.04, -0.44);
      legL.add(makeBox(0.25, 0.22, 0.56, typeDef.pantsColor, 0, 0, -0.26, true, { preset: 'fabric' }));

      const legR = new THREE.Group();
      legR.position.set(0.18, -0.04, -0.44);
      // Asymmetric shorter torn leg + bloody stump accent
      legR.add(makeBox(0.25, 0.22, 0.36, typeDef.pantsColor, 0, 0, -0.16, true, { preset: 'fabric' }));
      legR.add(makeBox(0.2, 0.18, 0.12, 0x851b1b, 0, 0, -0.36, false, { preset: 'matte' }));
      bodyRig.add(legL, legR);

      root.add(bodyRig);
      root.userData = { bodyRig, headGroup, armL, armR, legL, legR, isCrawler: true, gait };
    } else {
      // --- Upright Articulated Zombies (Limpers, Shamblers, Runners, Muscular Berserkers, Brutes & Boss!) ---
      const isMuscular = !!typeDef.isMuscular || !!typeDef.isBoss;
      const isBerserker = typeDef.id === 'berserker';

      const bodyRig = new THREE.Group();
      bodyRig.position.set(0, 0.62, 0);

      // Hip-pivoted legs (pivot at hip y = 0.62)
      const legW = isMuscular ? 0.32 : 0.28;
      const legSpread = isMuscular ? 0.21 : 0.17;
      const legL = new THREE.Group();
      legL.position.set(-legSpread, 0.62, 0);
      legL.add(makeBox(legW, 0.62, legW, typeDef.pantsColor, 0, -0.31, 0, true, { preset: 'fabric' }));

      const legR = new THREE.Group();
      legR.position.set(legSpread, 0.62, 0);
      legR.add(makeBox(legW, 0.62, legW, typeDef.pantsColor, 0, -0.31, 0, true, { preset: 'fabric' }));

      // Torso group pivoted at waist (0, 0.62, 0) so zombie can lean, hunch, sway & swagger!
      const torsoGroup = new THREE.Group();
      if (isMuscular) {
        // V-tapered broad chest + narrower waist for intimidating strong silhouette!
        torsoGroup.add(makeBox(0.68, 0.34, 0.4, typeDef.shirtColor, 0, 0.17, 0, true, { preset: 'fabric' }));
        torsoGroup.add(makeBox(0.88, 0.48, 0.48, typeDef.skinColor, 0, 0.56, 0.02, true, { preset: 'skin' }));
        // Torn chest strap / armor harness
        const harnessCol = isBerserker ? 0x6e1e1a : 0x45505c;
        torsoGroup.add(makeBox(0.9, 0.16, 0.5, harnessCol, 0, 0.46, 0.02, true, { preset: 'paintedMetal' }));
      } else {
        torsoGroup.add(makeBox(0.7, 0.76, 0.4, typeDef.shirtColor, 0, 0.38, 0, true, { preset: 'fabric' }));
      }

      // Neck-pivoted Head
      const headGroup = new THREE.Group();
      headGroup.position.set(0, isMuscular ? 0.82 : 0.76, 0.04);
      headGroup.add(makeBox(0.52, 0.52, 0.52, typeDef.skinColor, 0, 0.26, 0, true, { preset: 'skin' }));
      const eyeCol = typeDef.eyeColor || (typeDef.isBoss ? 0xff4538 : 0xe0483a);
      const eyeInt = typeDef.isBoss ? 3.5 : isMuscular ? 3.0 : 2.2;
      headGroup.add(makeBox(0.11, 0.08, 0.05, eyeCol, -0.12, 0.3, 0.27, false, {
        preset: 'glow',
        emissive: eyeCol,
        emissiveIntensity: eyeInt,
      }));
      headGroup.add(makeBox(0.11, 0.08, 0.05, eyeCol, 0.12, 0.3, 0.27, false, {
        preset: 'glow',
        emissive: eyeCol,
        emissiveIntensity: eyeInt,
      }));
      if (isBerserker) {
        // Menacing dark iron jawplate / brow ridge on Berserker
        headGroup.add(makeBox(0.56, 0.14, 0.56, 0x2c3138, 0, 0.08, 0.02, true, { preset: 'darkMetal' }));
      }
      torsoGroup.add(headGroup);

      // Shoulder-pivoted Arms (hang downward along -Y in rest pose; rotation.x = -1.5 raises them straight forward!)
      const shoulderX = isMuscular ? 0.56 : 0.47;
      const shoulderY = isMuscular ? 0.72 : 0.66;
      const armThick = isMuscular ? 0.3 : 0.24;
      const armLen = isMuscular ? 0.74 : 0.66;

      const armL = new THREE.Group();
      armL.position.set(-shoulderX, shoulderY, 0.02);
      armL.add(makeBox(armThick, armLen, armThick, typeDef.skinColor, 0, -armLen * 0.45, 0, true, { preset: 'skin' }));
      if (isMuscular) {
        // Heavy forearm bracer / oversized fist!
        armL.add(makeBox(armThick + 0.06, 0.24, armThick + 0.06, 0x383f47, 0, -armLen * 0.82, 0, true, { preset: 'darkMetal' }));
      }

      const armR = new THREE.Group();
      armR.position.set(shoulderX, shoulderY, 0.02);
      armR.add(makeBox(armThick, armLen, armThick, typeDef.skinColor, 0, -armLen * 0.45, 0, true, { preset: 'skin' }));
      if (isMuscular) {
        armR.add(makeBox(armThick + 0.06, 0.24, armThick + 0.06, 0x383f47, 0, -armLen * 0.82, 0, true, { preset: 'darkMetal' }));
      }

      if (typeDef.isBoss) {
        // Metallic bolted armor pauldrons on Boss!
        torsoGroup.add(makeBox(0.42, 0.36, 0.52, 0x5c6670, -0.6, 0.74, 0, true, { preset: 'paintedMetal' }));
        torsoGroup.add(makeBox(0.42, 0.36, 0.52, 0x5c6670, 0.6, 0.74, 0, true, { preset: 'paintedMetal' }));
        torsoGroup.add(makeBox(0.14, 0.22, 0.14, 0xd0dce8, -0.72, 0.94, 0.1, false, { preset: 'metal' }));
        torsoGroup.add(makeBox(0.14, 0.22, 0.14, 0xd0dce8, 0.72, 0.94, 0.1, false, { preset: 'metal' }));
      } else if (typeDef.id === 'brute') {
        // Heavy tactical riot shoulder pads on Brute
        torsoGroup.add(makeBox(0.34, 0.26, 0.46, 0x4b5866, -0.54, 0.74, 0, true, { preset: 'paintedMetal' }));
        torsoGroup.add(makeBox(0.34, 0.26, 0.46, 0x4b5866, 0.54, 0.74, 0, true, { preset: 'paintedMetal' }));
      } else if (isBerserker) {
        // Jagged iron spikes protruding from Berserker's shoulders!
        torsoGroup.add(makeBox(0.32, 0.22, 0.42, 0x592320, -0.52, 0.74, 0, true, { preset: 'paintedMetal' }));
        torsoGroup.add(makeBox(0.32, 0.22, 0.42, 0x592320, 0.52, 0.74, 0, true, { preset: 'paintedMetal' }));
        torsoGroup.add(makeBox(0.1, 0.28, 0.1, 0xc8d2dc, -0.58, 0.92, 0, false, { preset: 'metal' }));
        torsoGroup.add(makeBox(0.1, 0.28, 0.1, 0xc8d2dc, 0.58, 0.92, 0, false, { preset: 'metal' }));
      }

      torsoGroup.add(armL, armR);
      bodyRig.add(torsoGroup);
      root.add(bodyRig, legL, legR);
      root.userData = { bodyRig, torsoGroup, headGroup, legL, legR, armL, armR, gait, isMuscular };
    }

    root.scale.set(s, s, s);
    const flashParts = [];
    root.traverse((ch) => {
      if (ch.isMesh && ch.material) {
        ch.userData.origMat = ch.material;
        flashParts.push(ch);
      }
    });
    root.userData.flashParts = flashParts;
    root.userData._flashing = false;
    root.userData.baseScale = s;
    // Initialize pose cleanly at phase 0
    animateZombieMesh(root, gait, 0, 0, 0, 0);
    return root;
  }

  // --- Rich Procedural Zombie Gait & Attack Animator (7 Distinct Motions!) ---
  function animateZombieMesh(mesh, gait, phase, moveAmt, attackTimer, flinchTimer) {
    if (!mesh || !mesh.userData) return;
    const ud = mesh.userData;
    const g = gait || ud.gait || 'shamble_reach';
    const mv = Math.max(0, Math.min(1.3, moveAmt));
    const atk = attackTimer > 0 ? Math.sin((attackTimer / 0.34) * Math.PI) : 0;

    // 1) Zombie Dog Quadruped Gallop
    if (ud.isDog) {
      const s1 = Math.sin(phase * 1.35) * 0.72 * mv;
      const s2 = Math.sin(phase * 1.35 + 2.4) * 0.72 * mv;
      ud.legL.rotation.x = -s1;
      ud.legR.rotation.x = -s1 * 0.85;
      ud.legBL.rotation.x = -s2;
      ud.legBR.rotation.x = -s2 * 0.85;
      if (ud.bodyRig) {
        ud.bodyRig.position.y = 0.56 + Math.abs(Math.cos(phase * 1.35)) * 0.08 * mv;
        ud.bodyRig.rotation.x = Math.sin(phase * 1.35) * 0.14 * mv - atk * 0.25;
      }
      if (ud.headGroup) {
        ud.headGroup.rotation.x = -0.1 + atk * 0.45;
      }
      return;
    }

    // 2) Prone Ground Crawler (hand-over-hand pulling along the dirt + dragging maimed legs!)
    if (ud.isCrawler) {
      const cyc = phase * 1.1;
      const reachL = Math.sin(cyc);
      const reachR = Math.sin(cyc + Math.PI);
      if (ud.bodyRig) {
        ud.bodyRig.position.y = 0.22 + Math.abs(Math.sin(cyc)) * 0.04 * mv + atk * 0.12;
        ud.bodyRig.rotation.z = Math.sin(cyc) * 0.14 * mv;
        ud.bodyRig.rotation.y = Math.cos(cyc) * 0.12 * mv;
        ud.bodyRig.rotation.x = -atk * 0.22;
      }
      if (ud.headGroup) {
        // Crane neck upward to stare ahead while swaying side-to-side
        ud.headGroup.rotation.x = -0.26 + Math.sin(cyc * 2) * 0.06 * mv + atk * 0.35;
        ud.headGroup.rotation.y = -Math.cos(cyc) * 0.18 * mv;
      }
      if (ud.armL && ud.armR) {
        ud.armL.position.z = 0.26 + reachL * 0.22 * mv + atk * 0.18;
        ud.armL.rotation.x = -0.12 + Math.max(0, reachL) * -0.28 * mv - atk * 0.35;
        ud.armL.rotation.y = 0.12 - reachL * 0.18 * mv;

        ud.armR.position.z = 0.26 + reachR * 0.22 * mv + atk * 0.18;
        ud.armR.rotation.x = -0.12 + Math.max(0, reachR) * -0.28 * mv - atk * 0.35;
        ud.armR.rotation.y = -0.12 + reachR * 0.18 * mv;
      }
      if (ud.legL && ud.legR) {
        ud.legL.rotation.y = Math.sin(cyc) * 0.18 * mv;
        ud.legR.rotation.y = -Math.sin(cyc) * 0.14 * mv;
      }
      return;
    }

    // 3) Upright Articulated Zombies
    const torso = ud.torsoGroup;
    const head = ud.headGroup;
    const armL = ud.armL;
    const armR = ud.armR;
    const legL = ud.legL;
    const legR = ud.legR;
    const bodyRig = ud.bodyRig;
    if (!torso || !armL || !armR || !legL || !legR) return;

    let hipY = 0.62;
    let torsoPitch = 0.15;
    let torsoRoll = 0;
    let torsoYaw = 0;
    let headPitch = 0;
    let headRoll = 0;
    let headYaw = 0;
    let armLPitch = -1.45;
    let armRPitch = -1.45;
    let armLRoll = 0;
    let armRRoll = 0;
    let legLPitch = 0;
    let legRPitch = 0;

    if (g === 'limp_reach') {
      // ★ Outstretched hands reaching forward + Asymmetric foot-dragging limp!
      const s = Math.sin(phase);
      const stepL = Math.max(0, s); // Left leg steps forward actively
      const dragR = Math.max(0, -s); // Right leg stays behind and drags stiffly!
      legLPitch = (-stepL * 0.72 + dragR * 0.22) * mv;
      legRPitch = (0.38 + stepL * 0.24 - dragR * 0.18) * mv + (1 - mv) * 0.18;

      // Body dips sharply toward the dragging right leg on every hitch!
      hipY = 0.60 - stepL * 0.07 * mv;
      torsoPitch = 0.26 + stepL * 0.12 * mv;
      torsoRoll = -0.16 - stepL * 0.16 * mv; // Tilts toward injured right side
      torsoYaw = s * 0.14 * mv;

      // Head lolls creepily to one side while staring forward
      headPitch = -0.16 + Math.sin(phase * 2) * 0.06 * mv;
      headRoll = 0.28 + s * 0.1 * mv;

      // Both arms stretched straight ahead (-1.52 rad), clawing & bobbing asymmetrically!
      armLPitch = -1.55 + Math.sin(phase + 0.4) * 0.18 * mv;
      armRPitch = -1.42 + Math.cos(phase) * 0.22 * mv;
      armLRoll = -0.08 - Math.max(0, s) * 0.08;
      armRRoll = 0.08 + Math.max(0, -s) * 0.1;
    } else if (g === 'one_arm_drag') {
      // One hand reaching forward, other arm broken/dangling limp + dragging left foot!
      const s = Math.sin(phase);
      const stepR = Math.max(0, s);
      const dragL = Math.max(0, -s);
      legRPitch = (-stepR * 0.68 + dragL * 0.2) * mv;
      legLPitch = (0.4 + stepR * 0.22 - dragL * 0.15) * mv + (1 - mv) * 0.16;

      hipY = 0.60 - stepR * 0.06 * mv;
      torsoPitch = 0.24 + stepR * 0.1 * mv;
      torsoRoll = 0.18 + stepR * 0.14 * mv;
      torsoYaw = -s * 0.15 * mv;

      headPitch = -0.12;
      headRoll = -0.32 - s * 0.08 * mv;

      // Right arm reaches out to grab; Left arm dangles loosely swinging like a pendulum!
      armRPitch = -1.56 + Math.sin(phase) * 0.2 * mv;
      armRRoll = 0.06;
      armLPitch = -0.12 + Math.sin(phase - 0.6) * 0.35 * mv;
      armLRoll = -0.12;
    } else if (g === 'shamble_reach') {
      // Classic zombie shambler: both arms outstretched, drunken side-to-side sway
      const s = Math.sin(phase * 0.92);
      const c = Math.cos(phase * 0.92);
      legLPitch = -s * 0.52 * mv;
      legRPitch = s * 0.52 * mv;
      hipY = 0.61 - Math.abs(s) * 0.045 * mv;
      torsoPitch = 0.22 + Math.abs(c) * 0.06 * mv;
      torsoRoll = s * 0.18 * mv;
      torsoYaw = -s * 0.12 * mv;
      headPitch = -0.14;
      headRoll = -s * 0.22 * mv;
      armLPitch = -1.5 + c * 0.16 * mv;
      armRPitch = -1.46 - c * 0.16 * mv;
      armLRoll = -0.07;
      armRRoll = 0.07;
    } else if (g === 'hunch_stalk') {
      // Deeply hunched creepy stalker with wide-clawing low arms
      const s = Math.sin(phase * 1.05);
      legLPitch = -s * 0.58 * mv;
      legRPitch = s * 0.58 * mv;
      hipY = 0.57 - Math.abs(Math.cos(phase * 1.05)) * 0.04 * mv;
      torsoPitch = 0.44;
      torsoYaw = s * 0.16 * mv;
      headPitch = -0.34;
      headYaw = -s * 0.14 * mv;
      armLPitch = -1.25 + s * 0.28 * mv;
      armRPitch = -1.25 - s * 0.28 * mv;
      armLRoll = -0.22;
      armRRoll = 0.22;
    } else if (g === 'frantic_sprint') {
      // Fast Runner: aggressive forward lean, rapid flailing clawing arms & high-knee sprint!
      const s = Math.sin(phase * 1.35);
      const c = Math.cos(phase * 1.35);
      legLPitch = -s * 0.88 * mv;
      legRPitch = s * 0.88 * mv;
      hipY = 0.62 + Math.abs(s) * 0.06 * mv;
      torsoPitch = 0.42 + Math.abs(c) * 0.08 * mv;
      torsoYaw = s * 0.22 * mv;
      torsoRoll = s * 0.1 * mv;
      headPitch = -0.28 + c * 0.1 * mv;
      armLPitch = -1.35 + s * 0.58 * mv;
      armRPitch = -1.35 - s * 0.58 * mv;
      armLRoll = -0.16;
      armRRoll = 0.16;
    } else if (g === 'berserk_stalk') {
      // ★ Intimidating Strong Berserker: chest puffed, wide flared muscular arms, aggressive power stride!
      const s = Math.sin(phase * 0.95);
      const stomp = Math.abs(Math.cos(phase * 0.95));
      legLPitch = -s * 0.68 * mv;
      legRPitch = s * 0.68 * mv;
      hipY = 0.62 - stomp * 0.075 * mv;
      torsoPitch = 0.1 + stomp * 0.08 * mv;
      torsoRoll = s * 0.16 * mv;
      torsoYaw = -s * 0.24 * mv; // Powerful shoulder-driving twist!
      headPitch = 0.06;
      headYaw = s * 0.14 * mv;
      // Wide-flared intimidating brawler arms pumping forcefully
      armLPitch = -0.78 + s * 0.52 * mv;
      armRPitch = -0.78 - s * 0.52 * mv;
      armLRoll = -0.34 - stomp * 0.06;
      armRRoll = 0.34 + stomp * 0.06;
    } else if (g === 'power_stomper' || g === 'titan_march') {
      // ★ Heavy Brute & Giant Boss: Upright imposing swagger, heavy ground-shaking stomp, wide gorilla/titan arms!
      const isTitan = g === 'titan_march';
      const freq = isTitan ? 0.76 : 0.85;
      const s = Math.sin(phase * freq);
      const stomp = Math.pow(Math.abs(Math.sin(phase * freq)), 1.6);
      legLPitch = -s * 0.56 * mv;
      legRPitch = s * 0.56 * mv;
      hipY = 0.62 - (1 - stomp) * (isTitan ? 0.09 : 0.07) * mv;
      torsoPitch = -0.06 + (1 - stomp) * 0.1 * mv; // Proudly puffed-out chest!
      torsoRoll = s * (isTitan ? 0.2 : 0.15) * mv; // Heavy side-to-side shoulder swagger
      torsoYaw = -s * 0.2 * mv;
      headPitch = 0.1;
      headYaw = s * 0.12 * mv;
      // Wide muscular arms held out to the sides like an unstoppable juggernaut!
      armLPitch = -0.62 + s * 0.44 * mv;
      armRPitch = -0.62 - s * 0.44 * mv;
      armLRoll = isTitan ? -0.44 : -0.38;
      armRRoll = isTitan ? 0.44 : 0.38;
    }

    // Overhead smash / claw lunge during attack!
    if (atk > 0) {
      torsoPitch += atk * 0.28;
      armLPitch -= atk * 0.85;
      armRPitch -= atk * 0.85;
    }

    bodyRig.position.y = hipY;
    legL.position.y = hipY;
    legR.position.y = hipY;

    torso.rotation.set(torsoPitch, torsoYaw, torsoRoll);
    if (head) head.rotation.set(headPitch, headYaw, headRoll);
    armL.rotation.set(armLPitch, 0, armLRoll);
    armR.rotation.set(armRPitch, 0, armRRoll);
    legL.rotation.x = legLPitch;
    legR.rotation.x = legRPitch;

    // Hit-flinch recoil overlay
    const baseS = ud.baseScale || 1;
    if (flinchTimer > 0) {
      const ft = Math.min(1, flinchTimer / 0.16);
      mesh.rotation.x = -Math.sin(ft * Math.PI) * 0.3;
      const squash = 1 + Math.sin(ft * Math.PI) * 0.09;
      mesh.scale.set(baseS * squash, baseS * (2 - squash), baseS * squash);
    } else if (mesh.rotation.x !== 0) {
      mesh.rotation.x = 0;
      mesh.scale.set(baseS, baseS, baseS);
    }
  }

  // --- Harvestable Voxel Pine Tree ---
  function createTreeMesh(scale) {
    const g = new THREE.Group();
    const s = scale || 1.0;
    g.add(makeBox(0.65, 1.4, 0.65, 0x543824, 0, 0.7, 0, true, { preset: 'wood' }));
    g.add(makeBox(2.5, 0.75, 2.5, 0x174029, 0, 1.65, 0, true, { preset: 'foliage' }));
    g.add(makeBox(2.0, 0.75, 2.0, 0x1c4e32, 0, 2.35, 0, true, { preset: 'foliage' }));
    g.add(makeBox(1.4, 0.75, 1.4, 0x225c3c, 0, 3.05, 0, true, { preset: 'foliage' }));
    g.add(makeBox(0.8, 0.75, 0.8, 0x286b46, 0, 3.7, 0, true, { preset: 'foliage' }));
    g.scale.set(s, s, s);
    return g;
  }

  // --- Harvestable Voxel Rock / Distinct Ore Nodes (Stone, Iron, Sulfur/Gunpowder, Electronic Crystal!) ---
  function createRockMesh(oreKind) {
    const g = new THREE.Group();
    const kind =
      oreKind === true ? 'iron' : typeof oreKind === 'string' ? oreKind : 'none';

    const baseCol =
      kind === 'sulfur' ? 0x4b4648 : kind === 'crystal' ? 0x434f57 : kind === 'iron' ? 0x626b75 : 0x727b85;
    const topCol =
      kind === 'sulfur' ? 0x5f5756 : kind === 'crystal' ? 0x55646e : kind === 'iron' ? 0x7a8591 : 0x8b959e;
    const sideCol =
      kind === 'sulfur' ? 0x3b3638 : kind === 'crystal' ? 0x37424a : 0x5e666e;

    g.add(makeBox(1.85, 1.05, 1.75, baseCol, 0, 0.52, 0, true, { preset: 'stone' }));
    g.add(makeBox(1.3, 0.7, 1.25, topCol, 0.15, 1.25, -0.1, true, { preset: 'stone' }));
    g.add(makeBox(0.85, 0.55, 0.9, sideCol, -0.55, 0.3, 0.45, true, { preset: 'stone' }));

    if (kind === 'iron') {
      // Glinting metallic iron & copper-steel ore chunks!
      g.add(makeBox(0.42, 0.38, 0.38, 0xc8d4e0, 0.68, 0.95, 0.45, true, { preset: 'metal' }));
      g.add(makeBox(0.36, 0.34, 0.36, 0xd9a85c, -0.45, 1.18, 0.38, true, { preset: 'gold' }));
      g.add(makeBox(0.32, 0.32, 0.32, 0xb8c8d8, 0.2, 1.56, -0.15, true, { preset: 'metal' }));
      g.add(makeBox(0.28, 0.28, 0.28, 0xe0b668, -0.72, 0.62, -0.35, true, { preset: 'gold' }));
    } else if (kind === 'sulfur') {
      // Bright orange-amber volcanic sulfur / gunpowder crystals!
      g.add(makeBox(0.34, 0.52, 0.34, 0xff8c2b, 0.58, 1.05, 0.42, true, {
        preset: 'glow',
        emissive: 0xd9561a,
        emissiveIntensity: 1.05,
      }));
      g.add(makeBox(0.3, 0.46, 0.3, 0xffb838, -0.42, 1.22, 0.28, true, {
        preset: 'glow',
        emissive: 0xd97a1a,
        emissiveIntensity: 0.95,
      }));
      g.add(makeBox(0.28, 0.55, 0.28, 0xe86425, 0.16, 1.66, -0.18, true, {
        preset: 'glow',
        emissive: 0xc94218,
        emissiveIntensity: 1.1,
      }));
    } else if (kind === 'crystal') {
      // Glowing emerald-cyan electronic crystal clusters!
      g.add(makeBox(0.28, 0.68, 0.28, 0x4ef2b8, 0.2, 1.72, -0.16, false, {
        preset: 'glow',
        emissive: 0x22c88e,
        emissiveIntensity: 1.45,
      }));
      g.add(makeBox(0.24, 0.52, 0.24, 0x5ce8ff, 0.62, 1.08, 0.38, false, {
        preset: 'glow',
        emissive: 0x28a8d8,
        emissiveIntensity: 1.35,
      }));
      g.add(makeBox(0.24, 0.48, 0.24, 0x3ee0a2, -0.45, 1.18, 0.32, false, {
        preset: 'glow',
        emissive: 0x1fb880,
        emissiveIntensity: 1.35,
      }));
    }
    return g;
  }

  // --- Decorative Military Props (Painted Metal Barrels, Glass-Cab Trucks, Crates) ---
  function createPropMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'red_barrel') {
      g.add(makeBox(0.75, 1.15, 0.75, 0xc42c24, 0, 0.58, 0, true, { preset: 'paintedMetal' }));
      g.add(makeBox(0.82, 0.12, 0.82, 0xa8b4c0, 0, 0.88, 0, true, { preset: 'metal' }));
      g.add(makeBox(0.82, 0.12, 0.82, 0xa8b4c0, 0, 0.3, 0, true, { preset: 'metal' }));
    } else if (kind === 'blue_barrel') {
      g.add(makeBox(0.75, 1.15, 0.75, 0x2665ab, 0, 0.58, 0, true, { preset: 'paintedMetal' }));
      g.add(makeBox(0.82, 0.12, 0.82, 0xa8b4c0, 0, 0.88, 0, true, { preset: 'metal' }));
      g.add(makeBox(0.82, 0.12, 0.82, 0xa8b4c0, 0, 0.3, 0, true, { preset: 'metal' }));
    } else if (kind === 'crate') {
      g.add(makeBox(1.15, 1.1, 1.15, 0x8a5629, 0, 0.55, 0, true, { preset: 'wood' }));
      g.add(makeBox(1.22, 0.16, 1.22, 0x6b411d, 0, 0.95, 0, true, { preset: 'wood' }));
      g.add(makeBox(1.22, 0.16, 1.22, 0x6b411d, 0, 0.16, 0, true, { preset: 'wood' }));
      // Metallic corner latches
      g.add(makeBox(0.2, 0.24, 0.08, 0xa5b0ba, 0, 0.75, 0.6, false, { preset: 'metal' }));
    } else if (kind === 'concrete') {
      g.add(makeBox(1.5, 0.9, 1.5, 0x7e858c, 0, 0.45, 0, true, { preset: 'stone' }));
      g.add(makeBox(1.1, 0.45, 1.1, 0x60676e, 0, 1.05, 0, true, { preset: 'stone' }));
    } else if (kind === 'truck') {
      // Military truck with metallic cab, chrome bumper, reflective glass, glowing dim headlights
      g.add(makeBox(2.2, 1.45, 3.6, 0x7a796b, 0, 1.15, -0.5, true, { preset: 'paintedMetal' }));
      g.add(makeBox(2.1, 1.2, 1.5, 0x666559, 0, 1.0, 1.9, true, { preset: 'paintedMetal' }));
      g.add(makeBox(1.9, 0.55, 0.1, 0x3b546b, 0, 1.2, 2.66, false, { preset: 'glass' }));
      // Metallic bumper & headlights
      g.add(makeBox(2.22, 0.22, 0.2, 0x9aa6b2, 0, 0.55, 2.7, true, { preset: 'metal' }));
      g.add(makeBox(0.28, 0.18, 0.08, 0xffe49c, -0.72, 0.85, 2.68, false, {
        preset: 'glow',
        emissive: 0xffd270,
        emissiveIntensity: 1.4,
      }));
      g.add(makeBox(0.28, 0.18, 0.08, 0xffe49c, 0.72, 0.85, 2.68, false, {
        preset: 'glow',
        emissive: 0xffd270,
        emissiveIntensity: 1.4,
      }));
      // Wheels + hubcaps
      [[-1.1, 1.5], [1.1, 1.5], [-1.1, -1.4], [1.1, -1.4]].forEach(([wx, wz]) => {
        g.add(makeBox(0.4, 0.7, 0.7, 0x222529, wx, 0.35, wz, true, { preset: 'matte' }));
        g.add(makeBox(0.44, 0.28, 0.28, 0x9aa6b2, wx, 0.35, wz, false, { preset: 'metal' }));
      });
    }
    return g;
  }

  // --- Upgradeable Central House / Barrack ---
  // Supports smooth semi-transparency when player walks behind house (+ auto-hide roof inside)
  function createHouseMesh(levelDef) {
    const root = new THREE.Group();
    const W = levelDef.width;
    const D = levelDef.depth;
    const H = levelDef.wallHeight;
    const hw = W / 2;
    const hd = D / 2;
    const wallT = 0.45;
    const doorW = 2.0;

    // Track per-instance materials for smooth see-through behind house!
    const shellMaterials = [];
    const roofMaterials = [];
    const occluderMeshes = [];

    function addShellBox(w, h, d, color, x, y, z, castShadow, opts) {
      const mOpts = Object.assign({ unique: true }, opts || {});
      const mesh = makeBox(w, h, d, color, x, y, z, castShadow, mOpts);
      shellMaterials.push(mesh.material);
      occluderMeshes.push(mesh);
      shellGroup.add(mesh);
      return mesh;
    }

    function addRoofBox(w, h, d, color, x, y, z, castShadow, opts) {
      const mOpts = Object.assign({ unique: true }, opts || {});
      const mesh = makeBox(w, h, d, color, x, y, z, castShadow, mOpts);
      roofMaterials.push(mesh.material);
      occluderMeshes.push(mesh);
      roofGroup.add(mesh);
      return mesh;
    }

    // 1) Perimeter foundation / stone courtyard apron (evolves from sandbags to castle courtyard stone!)
    const tier = levelDef.tier !== undefined ? levelDef.tier : Math.min(9, Math.floor((levelDef.level - 1) / 10));
    const padColor = tier >= 8 ? 0xe6d49c : tier >= 5 ? 0x9aa2ab : 0xb59c72;
    const padPreset = tier >= 5 ? 'stone' : 'matte';
    const padW = W + 2.4;
    const padD = D + 2.4;
    const padT = 0.38;
    const yardCol = tier >= 6 ? 0x7b828a : tier >= 4 ? 0x62666b : 0x5c4b37;
    root.add(makeBox(padW - 0.3, 0.08, padD - 0.3, yardCol, 0, 0.04, 0, false, { preset: 'stone' }));
    root.add(makeBox(padW, 0.55, padT, padColor, 0, 0.28, -padD / 2, true, { preset: padPreset }));
    root.add(makeBox(padT, 0.55, padD, padColor, -padW / 2, 0.28, 0, true, { preset: padPreset }));
    root.add(makeBox(padT, 0.55, padD, padColor, padW / 2, 0.28, 0, true, { preset: padPreset }));
    const frontSeg = (padW - 2.8) / 2;
    root.add(makeBox(frontSeg, 0.55, padT, padColor, -(padW / 2 - frontSeg / 2), 0.28, padD / 2, true, { preset: padPreset }));
    root.add(makeBox(frontSeg, 0.55, padT, padColor, padW / 2 - frontSeg / 2, 0.28, padD / 2, true, { preset: padPreset }));

    // Entrance carpet / royal runner mat!
    const matCol = tier >= 6 ? 0x9e242c : tier >= 4 ? 0x3b638a : 0x4d7343;
    root.add(makeBox(2.2, 0.07, 1.45, matCol, 0, 0.06, hd + 0.78, false, { preset: 'fabric' }));
    if (tier >= 6) {
      root.add(makeBox(2.36, 0.05, 1.52, 0xe8bc4c, 0, 0.05, hd + 0.78, false, { preset: 'gold' }));
    }

    // 2) Interior floor (wood planks -> castle stone -> royal marble carpet)
    const floorCol = tier >= 6 ? 0x9ea5ad : tier >= 3 ? 0x6c6e70 : 0x7d6447;
    root.add(makeBox(W - 0.2, 0.14, D - 0.2, floorCol, 0, 0.09, 0, false, { preset: tier >= 3 ? 'stone' : 'wood' }));
    if (tier >= 6) {
      root.add(makeBox(2.2, 0.16, D - 1.2, 0x8f2228, 0, 0.095, 0.4, false, { preset: 'fabric' }));
    }

    // 3) Walls Shell Group (North, West, East, South with Doorway + Castle Gatehouse & Corner Towers!)
    const shellGroup = new THREE.Group();
    const wc = levelDef.wallColor;
    const tc = levelDef.trimColor || 0x737d87;
    const wallPreset = tier === 3 || tier === 7 ? 'paintedMetal' : tier >= 2 ? 'stone' : 'wood';
    const trimPreset = tier >= 6 ? 'gold' : 'metal';

    addShellBox(W, H, wallT, wc, 0, H / 2, -hd + wallT / 2, true, { preset: wallPreset });
    addShellBox(wallT, H, D, wc, -hw + wallT / 2, H / 2, 0, true, { preset: wallPreset });
    addShellBox(wallT, H, D, wc, hw - wallT / 2, H / 2, 0, true, { preset: wallPreset });

    const sideWallW = (W - doorW) / 2;
    addShellBox(sideWallW, H, wallT, wc, -(hw - sideWallW / 2), H / 2, hd - wallT / 2, true, { preset: wallPreset });
    addShellBox(sideWallW, H, wallT, wc, hw - sideWallW / 2, H / 2, hd - wallT / 2, true, { preset: wallPreset });

    // Door lintel / Castle Gatehouse Arch
    addShellBox(doorW, 0.6, wallT + 0.1, tier >= 5 ? tc : 0x3f362d, 0, H - 0.3, hd - wallT / 2, true, { preset: tier >= 5 ? trimPreset : 'wood' });
    addShellBox(doorW + 0.25, 0.14, wallT + 0.18, tc, 0, H - 0.62, hd - wallT / 2, false, { preset: trimPreset });

    // Castle Gatehouse twin pillars & portcullis arch (Tier 5+: Lv.50+)
    if (tier >= 5) {
      const gateH = H + 1.1;
      addShellBox(0.75, gateH, 0.85, wc, -doorW / 2 - 0.38, gateH / 2, hd + 0.12, true, { preset: wallPreset });
      addShellBox(0.75, gateH, 0.85, wc, doorW / 2 + 0.38, gateH / 2, hd + 0.12, true, { preset: wallPreset });
      addShellBox(doorW + 1.6, 0.55, 0.92, tc, 0, gateH + 0.15, hd + 0.12, true, { preset: trimPreset });
      // Twin glowing castle gate braziers / lanterns!
      [-doorW / 2 - 0.38, doorW / 2 + 0.38].forEach((gx) => {
        addShellBox(0.32, 0.34, 0.32, tier >= 9 ? 0x4cc9ff : 0xffbe4f, gx, gateH + 0.45, hd + 0.12, false, {
          preset: 'glow',
          emissive: tier >= 9 ? 0x38b6ff : 0xff9d2e,
          emissiveIntensity: 2.5,
        });
      });
    }

    // Horizontal decorative gold/metal band around castle walls (Tier 6+: Lv.60+)
    if (tier >= 6) {
      addShellBox(W + 0.12, 0.22, wallT + 0.12, tc, 0, H - 0.15, -hd + wallT / 2, false, { preset: trimPreset });
      addShellBox(wallT + 0.12, 0.22, D + 0.12, tc, -hw + wallT / 2, H - 0.15, 0, false, { preset: trimPreset });
      addShellBox(wallT + 0.12, 0.22, D + 0.12, tc, hw - wallT / 2, H - 0.15, 0, false, { preset: trimPreset });
    }

    // Corner Pillars (Lv.10+) -> Tall Castle Watchtowers (Tier 4+: Lv.40+)!
    if (levelDef.level >= 10 && tier < 4) {
      const pc = tier >= 3 ? 0x5c6875 : 0x737d87;
      [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]].forEach(([cx, cz]) => {
        addShellBox(0.74, H + 0.25, 0.74, pc, cx, (H + 0.25) / 2, cz, true, { preset: 'metal' });
      });
    } else if (tier >= 4) {
      const towerW = tier >= 7 ? 1.85 : tier >= 5 ? 1.55 : 1.25;
      const towerH = H + 1.4 + (tier - 4) * 0.55;
      [[-hw - 0.15, -hd - 0.15], [hw + 0.15, -hd - 0.15], [-hw - 0.15, hd + 0.15], [hw + 0.15, hd + 0.15]].forEach(([cx, cz]) => {
        addShellBox(towerW, towerH, towerW, wc, cx, towerH / 2, cz, true, { preset: wallPreset });
        // Tower upper collar / battlements
        addShellBox(towerW + 0.28, 0.36, towerW + 0.28, tc, cx, towerH + 0.12, cz, true, { preset: trimPreset });
        if (tier >= 6) {
          addShellBox(towerW + 0.14, 0.22, towerW + 0.14, tc, cx, towerH * 0.55, cz, false, { preset: trimPreset });
        }
      });
    }

    // Castle Wall Crenellations / Battlements along all four walls (Tier 4+: Lv.40+)
    if (tier >= 4) {
      const merlonSpacing = 1.35;
      const countX = Math.max(4, Math.floor((W - 1.6) / merlonSpacing));
      for (let i = 0; i <= countX; i++) {
        const mx = -(W / 2 - 0.9) + (i / countX) * (W - 1.8);
        addShellBox(0.62, 0.52, 0.54, wc, mx, H + 0.26, -hd + wallT / 2, true, { preset: wallPreset });
        if (Math.abs(mx) > doorW / 2 + 0.7) {
          addShellBox(0.62, 0.52, 0.54, wc, mx, H + 0.26, hd - wallT / 2, true, { preset: wallPreset });
        }
      }
      const countZ = Math.max(3, Math.floor((D - 1.6) / merlonSpacing));
      for (let i = 0; i <= countZ; i++) {
        const mz = -(D / 2 - 0.9) + (i / countZ) * (D - 1.8);
        addShellBox(0.54, 0.52, 0.62, wc, -hw + wallT / 2, H + 0.26, mz, true, { preset: wallPreset });
        addShellBox(0.54, 0.52, 0.62, wc, hw - wallT / 2, H + 0.26, mz, true, { preset: wallPreset });
      }
    }
    root.add(shellGroup);

    // 4) Interior Furniture: Storage Chest (Left) & Crafting Workbench (Right) + Floor Highlights
    const chestPos = new THREE.Vector3(-hw + 1.55, 0, -hd + 1.35);
    const chestGroup = new THREE.Group();
    chestGroup.position.copy(chestPos);
    chestGroup.add(makeBox(1.5, 0.85, 0.95, 0x8a572c, 0, 0.52, 0, true, { preset: 'wood' }));
    chestGroup.add(makeBox(1.56, 0.16, 1.0, 0x5c391c, 0, 0.92, 0, true, { preset: 'wood' }));
    // Metallic bands & golden clasp on chest
    chestGroup.add(makeBox(0.14, 0.88, 1.02, 0x8894a0, -0.52, 0.54, 0, false, { preset: 'metal' }));
    chestGroup.add(makeBox(0.14, 0.88, 1.02, 0x8894a0, 0.52, 0.54, 0, false, { preset: 'metal' }));
    chestGroup.add(makeBox(0.28, 0.26, 0.12, 0xf2c552, 0, 0.72, 0.5, false, { preset: 'gold' }));
    if (levelDef.level >= 3) {
      chestGroup.add(makeBox(1.2, 0.78, 0.85, 0x784a24, 1.45, 0.48, 0, true, { preset: 'wood' }));
      chestGroup.add(makeBox(0.24, 0.22, 0.1, 0xf2c552, 1.45, 0.68, 0.45, false, { preset: 'gold' }));
    }
    // Interactive floor highlight marker for chest
    const chestMarkerMat = new THREE.MeshStandardMaterial({
      color: 0xf5c85b,
      emissive: 0xe6a832,
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.45,
      roughness: 0.3,
    });
    const chestMarker = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.03, 1.35), chestMarkerMat);
    chestMarker.position.set(0, 0.18, 0.12);
    chestGroup.add(chestMarker);
    root.add(chestGroup);

    const benchPos = new THREE.Vector3(hw - 1.65, 0, -hd + 1.35);
    const benchGroup = new THREE.Group();
    benchGroup.position.copy(benchPos);
    benchGroup.add(makeBox(1.65, 0.88, 1.0, 0x5c4738, 0, 0.52, 0, true, { preset: 'wood' }));
    benchGroup.add(makeBox(1.72, 0.14, 1.08, 0x7d604b, 0, 0.96, 0, true, { preset: 'wood' }));
    // Glowing cyan blueprint sheet (instantly signals crafting station!)
    benchGroup.add(makeBox(0.72, 0.04, 0.52, 0x4ba3ff, -0.24, 1.05, 0.05, false, {
      preset: 'glow',
      emissive: 0x2b8cff,
      emissiveIntensity: 1.35,
    }));
    // Shiny steel vise & wrench on workbench
    benchGroup.add(makeBox(0.32, 0.22, 0.26, 0xb8c5d2, 0.48, 1.13, -0.1, true, { preset: 'metal' }));
    benchGroup.add(makeBox(0.1, 0.06, 0.42, 0xd4dfe8, 0.48, 1.15, 0.18, false, { preset: 'metal' }));
    // Small glowing desk worklamp on corner of workbench (blooms nicely!)
    benchGroup.add(makeBox(0.08, 0.48, 0.08, 0x404850, 0.68, 1.24, -0.36, false, { preset: 'metal' }));
    benchGroup.add(makeBox(0.24, 0.14, 0.22, 0x5a6570, 0.6, 1.5, -0.32, false, { preset: 'paintedMetal' }));
    benchGroup.add(makeBox(0.18, 0.08, 0.16, 0xffeeb0, 0.6, 1.42, -0.32, false, {
      preset: 'glow',
      emissive: 0xffd878,
      emissiveIntensity: 2.8,
    }));
    // Interactive floor highlight marker for workbench
    const benchMarkerMat = new THREE.MeshStandardMaterial({
      color: 0x52e88a,
      emissive: 0x3ad675,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.5,
      roughness: 0.3,
    });
    const benchMarker = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.03, 1.4), benchMarkerMat);
    benchMarker.position.set(0, 0.18, 0.12);
    benchGroup.add(benchMarker);
    root.add(benchGroup);

    // Interior Bath / Tub (North-Center: washes off player scent so zombies can't smell you!)
    const bathPos = new THREE.Vector3(0, 0, -hd + 1.35);
    const bathGroup = new THREE.Group();
    bathGroup.position.copy(bathPos);
    const tubWallCol = tier >= 4 ? 0xdce4ed : 0x7b5839;
    const tubPreset = tier >= 4 ? 'stone' : 'wood';
    // Outer tub walls (hollow box rim)
    bathGroup.add(makeBox(1.85, 0.72, 0.16, tubWallCol, 0, 0.44, -0.48, true, { preset: tubPreset }));
    bathGroup.add(makeBox(1.85, 0.72, 0.16, tubWallCol, 0, 0.44, 0.48, true, { preset: tubPreset }));
    bathGroup.add(makeBox(0.16, 0.72, 1.12, tubWallCol, -0.85, 0.44, 0, true, { preset: tubPreset }));
    bathGroup.add(makeBox(0.16, 0.72, 1.12, tubWallCol, 0.85, 0.44, 0, true, { preset: tubPreset }));
    // Warm sparkling bath water surface
    bathGroup.add(makeBox(1.56, 0.12, 0.82, 0x4cc9ff, 0, 0.68, 0, false, {
      preset: 'glow',
      emissive: 0x2ba8e0,
      emissiveIntensity: 0.95,
    }));
    // Metallic faucet on back rim
    bathGroup.add(makeBox(0.14, 0.34, 0.14, 0xc8d4e0, 0, 0.92, -0.48, false, { preset: 'metal' }));
    bathGroup.add(makeBox(0.14, 0.1, 0.28, 0xc8d4e0, 0, 1.04, -0.36, false, { preset: 'metal' }));
    // Floor highlight marker for bath
    const bathMarkerMat = new THREE.MeshStandardMaterial({
      color: 0x5cd8ff,
      emissive: 0x35b6eb,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.48,
      roughness: 0.3,
    });
    const bathMarker = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.03, 1.35), bathMarkerMat);
    bathMarker.position.set(0, 0.18, 0.14);
    bathGroup.add(bathMarker);
    root.add(bathGroup);

    // Interior warm light (animated flicker in WorldManager)
    const interiorLight = new THREE.PointLight(0xffd28a, 1.2, W + 5, 1.5);
    interiorLight.position.set(0, H - 0.35, 0);
    root.add(interiorLight);

    // 5) Removable & Fadeable Roof / Castle Keep & Spires Group (auto-hides inside & fades behind!)
    const roofGroup = new THREE.Group();
    const rc = levelDef.roofColor;
    const roofOver = 0.55;
    const rw = W + roofOver * 2;
    const rd = D + roofOver * 2;

    if (tier < 5) {
      // Barrack / Fortress stepped pitched roof (Lv.1 -> Lv.49)
      const steps = 4;
      for (let i = 0; i < steps; i++) {
        const frac = i / steps;
        const layerW = rw * (1 - frac * 0.75);
        const layerH = 0.36;
        const col = i % 2 === 0 ? rc : rc + 0x070905;
        addRoofBox(layerW, layerH, rd, col, 0, H + 0.18 + i * layerH, 0, true, {
          preset: 'paintedMetal',
          roughness: 0.42,
          metalness: 0.52,
        });
      }
      const ribCount = Math.floor(rd / 0.85);
      for (let r = 0; r < ribCount; r++) {
        const rz = -rd / 2 + 0.4 + r * (rd / ribCount);
        addRoofBox(rw * 0.96, 0.08, 0.16, 0x4b583d, 0, H + 0.38, rz, false, { preset: 'metal' });
      }
    } else {
      // Castle Flat Rooftop Terrace + Corner Tower Spires + Multi-Tier Royal Keep (Lv.50 -> Lv.100!)
      addRoofBox(W - 0.1, 0.32, D - 0.1, tier >= 6 ? 0x8a929c : 0x626970, 0, H + 0.08, 0, true, { preset: 'stone' });

      // 4 Corner Tower Pointed Voxel Spires!
      const towerW = tier >= 7 ? 1.85 : 1.55;
      const towerH = H + 1.4 + (tier - 4) * 0.55;
      const spireSteps = tier >= 8 ? 5 : 4;
      [[-hw - 0.15, -hd - 0.15], [hw + 0.15, -hd - 0.15], [-hw - 0.15, hd + 0.15], [hw + 0.15, hd + 0.15]].forEach(([cx, cz]) => {
        for (let s = 0; s < spireSteps; s++) {
          const frac = s / spireSteps;
          const sw = (towerW + 0.36) * (1 - frac * 0.76);
          addRoofBox(sw, 0.48, sw, rc, cx, towerH + 0.48 + s * 0.46, cz, true, {
            preset: tier >= 8 ? 'gold' : 'paintedMetal',
          });
        }
        // Spire finial (Gold ornament or glowing Sapphire Crystal at Tier 9!)
        const tipY = towerH + 0.48 + spireSteps * 0.46;
        addRoofBox(0.24, 0.8, 0.24, 0xffd54f, cx, tipY + 0.25, cz, false, { preset: 'gold' });
        if (tier >= 9) {
          addRoofBox(0.42, 0.42, 0.42, 0x5cd4ff, cx, tipY + 0.75, cz, false, {
            preset: 'glow',
            emissive: 0x38b6ff,
            emissiveIntensity: 3.0,
          });
        }
      });

      // Central Castle Keep (2nd Floor at Tier 6+, 3rd Floor Grand Donjon at Tier 8+!)
      const keepW = W * 0.54;
      const keepD = D * 0.54;
      const keepH = tier >= 8 ? 3.2 : 2.3;
      const keepBaseY = H + 0.24;
      addRoofBox(keepW, keepH, keepD, wc, 0, keepBaseY + keepH / 2, -0.35, true, { preset: wallPreset });
      addRoofBox(keepW + 0.28, 0.32, keepD + 0.28, tc, 0, keepBaseY + keepH + 0.12, -0.35, true, { preset: trimPreset });
      // Keep glowing windows
      [-keepW * 0.26, keepW * 0.26].forEach((wx) => {
        addRoofBox(0.42, 0.72, 0.12, 0xffe49c, wx, keepBaseY + keepH * 0.52, -0.35 + keepD / 2 + 0.04, false, {
          preset: 'glow',
          emissive: 0xffc855,
          emissiveIntensity: 2.0,
        });
      });

      let topBaseY = keepBaseY + keepH + 0.26;
      let topW = keepW;
      let topD = keepD;

      if (tier >= 8) {
        // 3rd Tier Grand Royal Tower (Lv.80 -> Lv.100!)
        const t3W = keepW * 0.62;
        const t3D = keepD * 0.62;
        const t3H = 2.4;
        addRoofBox(t3W, t3H, t3D, wc, 0, topBaseY + t3H / 2, -0.35, true, { preset: wallPreset });
        addRoofBox(t3W + 0.28, 0.3, t3D + 0.28, 0xffd54f, 0, topBaseY + t3H + 0.12, -0.35, true, { preset: 'gold' });
        topBaseY += t3H + 0.24;
        topW = t3W;
        topD = t3D;
      }

      // Grand Central Castle Spire Roof
      const mainSpireSteps = tier >= 8 ? 5 : 4;
      for (let s = 0; s < mainSpireSteps; s++) {
        const frac = s / mainSpireSteps;
        addRoofBox(
          (topW + 0.4) * (1 - frac * 0.78),
          0.52,
          (topD + 0.4) * (1 - frac * 0.78),
          rc,
          0,
          topBaseY + 0.24 + s * 0.5,
          -0.35,
          true,
          { preset: tier === 8 ? 'gold' : 'paintedMetal' }
        );
      }

      // Royal Crown & Beacon Crystal atop the Grand Castle Keep!
      const crownY = topBaseY + 0.24 + mainSpireSteps * 0.5;
      addRoofBox(1.15, 0.34, 1.15, 0xffd54f, 0, crownY + 0.12, -0.35, true, { preset: 'gold' });
      addRoofBox(0.24, 1.35, 0.24, 0xffd54f, 0, crownY + 0.82, -0.35, false, { preset: 'gold' });
      if (tier >= 9) {
        addRoofBox(0.62, 0.62, 0.62, 0x6ee2ff, 0, crownY + 1.62, -0.35, false, {
          preset: 'glow',
          emissive: 0x38c2ff,
          emissiveIntensity: 3.4,
        });
      }
    }
    root.add(roofGroup);

    // 6) Tall Base Spotlight Poles (Metallic poles + HDR glowing bulbs for Bloom!)
    const baseLights = [];
    const baseBulbs = [];
    const poleCoords = [
      [hw + 0.8, hd + 0.7],
      [-hw - 0.8, -hd - 0.7],
      [-hw - 0.8, hd + 0.7],
      [hw + 0.8, -hd - 0.7],
    ];
    for (let i = 0; i < levelDef.lightCount; i++) {
      const [px, pz] = poleCoords[i];
      root.add(makeBox(0.26, 6.2, 0.26, 0x3b424a, px, 3.1, pz, true, { preset: 'metal' }));
      root.add(makeBox(1.1, 0.24, 0.45, 0x4f5861, px, 6.2, pz, true, { preset: 'paintedMetal' }));
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfff0b8,
        emissive: 0xffd770,
        emissiveIntensity: 2.8,
        roughness: 0.2,
      });
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.14, 0.34), bulbMat);
      bulb.position.set(px, 6.06, pz);
      root.add(bulb);
      baseBulbs.push(bulbMat);

      const pt = new THREE.PointLight(0xffdca0, 0.5, 20 + levelDef.level * 2.5, 1.4);
      pt.position.set(px, 5.6, pz);
      root.add(pt);
      baseLights.push(pt);
    }

    // 7) Flag pole on right side (metallic pole)
    const flagX = hw + 0.85;
    const flagZ = -0.5;
    root.add(makeBox(0.14, 4.2, 0.14, 0x8e9ba8, flagX, 2.1, flagZ, true, { preset: 'metal' }));
    root.add(makeBox(0.22, 0.22, 0.22, 0xe8bc4c, flagX, 4.25, flagZ, false, { preset: 'gold' }));
    const flagMesh = makeBox(1.2, 0.65, 0.08, levelDef.level >= 4 ? 0xd99b38 : 0x3a6b48, flagX + 0.6, 3.8, flagZ, true, { preset: 'fabric' });
    root.add(flagMesh);

    root.userData = {
      shellGroup,
      roofGroup,
      shellMaterials,
      roofMaterials,
      occluderMeshes,
      baseLights,
      baseBulbs,
      interiorLight,
      chestPos,
      benchPos,
      bathPos,
      chestMarkerMat,
      benchMarkerMat,
      bathMarkerMat,
      flagMesh,
      width: W,
      depth: D,
      doorW,
    };
    return root;
  }

  // --- Player-Placed Defenses & Traps (Supports Lv.1 -> Lv.100 Evolving Castle Rampart Walls!) ---
  function createStructureMesh(type, wallLevelDef) {
    const g = new THREE.Group();
    if (wallLevelDef && (type === 'wood_wall' || type === 'stone_wall' || type === 'perimeter_wall')) {
      const wTier = wallLevelDef.tier || 0;
      const h = wallLevelDef.height || 1.35;
      const depth = 0.58 + Math.min(0.42, wTier * 0.045);
      const mc = wallLevelDef.mainColor;
      const tc = wallLevelDef.trimColor;
      const ac = wallLevelDef.accentColor;
      const mainPreset = wallLevelDef.preset === 'gold' ? 'stone' : wallLevelDef.preset;
      const trimPreset = wTier >= 6 ? 'gold' : wTier >= 4 ? 'metal' : mainPreset;

      // Main rampart body
      g.add(makeBox(2.26, h, depth, mc, 0, h / 2, 0, true, { preset: mainPreset }));
      // Foundation plinth
      g.add(makeBox(2.34, 0.22, depth + 0.14, tc, 0, 0.11, 0, true, { preset: trimPreset }));

      if (wTier < 2) {
        // Wood fence rails & posts (Lv.1-19)
        g.add(makeBox(2.34, 0.18, depth + 0.1, tc, 0, h * 0.78, 0, true, { preset: 'wood' }));
        g.add(makeBox(0.28, h + 0.2, depth + 0.12, tc, -0.9, (h + 0.2) / 2, 0, true, { preset: 'wood' }));
        g.add(makeBox(0.28, h + 0.2, depth + 0.12, tc, 0.9, (h + 0.2) / 2, 0, true, { preset: 'wood' }));
        if (wTier >= 1) {
          g.add(makeBox(0.34, 0.24, depth + 0.18, ac, -0.9, h * 0.78, 0, false, { preset: 'metal' }));
          g.add(makeBox(0.34, 0.24, depth + 0.18, ac, 0.9, h * 0.78, 0, false, { preset: 'metal' }));
        }
      } else {
        // Stone / Steel / Castle Rampart Crenellations (Lv.20-100!)
        g.add(makeBox(0.68, 0.34, depth + 0.08, mc, -0.72, h + 0.17, 0, true, { preset: mainPreset }));
        g.add(makeBox(0.68, 0.34, depth + 0.08, mc, 0.72, h + 0.17, 0, true, { preset: mainPreset }));
        g.add(makeBox(2.32, 0.18, depth + 0.12, tc, 0, h - 0.06, 0, true, { preset: trimPreset }));
      }

      // Steel Defensive Spikes along front/back (Tier 4+: Lv.40+)
      if (wTier >= 4) {
        [-0.75, 0, 0.75].forEach((sx) => {
          g.add(makeBox(0.14, 0.14, depth + 0.45, ac, sx, h * 0.52, 0, false, { preset: 'metal' }));
        });
      }

      // Castle Crest / Golden Trim (Tier 6+: Lv.60+)
      if (wTier >= 6) {
        g.add(makeBox(0.46, 0.56, depth + 0.14, ac, 0, h * 0.54, 0, false, { preset: wTier >= 8 ? 'gold' : 'paintedMetal' }));
      }

      // Glowing Royal Energy Guard Bar on Legendary Castle Walls (Tier 8+: Lv.80-100!)
      if (wTier >= 8) {
        const glowCol = wTier >= 9 ? 0x4cc9ff : 0xffd25a;
        g.add(makeBox(2.18, 0.12, depth + 0.16, glowCol, 0, h * 0.82, 0, false, {
          preset: 'glow',
          emissive: glowCol,
          emissiveIntensity: 2.4,
        }));
      }
      return g;
    }

    if (type === 'wood_wall') {
      g.add(makeBox(2.2, 1.25, 0.55, 0x8f5d32, 0, 0.62, 0, true, { preset: 'wood' }));
      g.add(makeBox(2.3, 0.18, 0.65, 0x6b4322, 0, 1.0, 0, true, { preset: 'wood' }));
      g.add(makeBox(2.3, 0.18, 0.65, 0x6b4322, 0, 0.35, 0, true, { preset: 'wood' }));
      g.add(makeBox(0.28, 1.45, 0.65, 0x784c27, -0.9, 0.72, 0, true, { preset: 'wood' }));
      g.add(makeBox(0.28, 1.45, 0.65, 0x784c27, 0.9, 0.72, 0, true, { preset: 'wood' }));
      // Iron brace plates
      g.add(makeBox(0.32, 0.22, 0.7, 0x9aa6b2, -0.9, 1.0, 0, false, { preset: 'metal' }));
      g.add(makeBox(0.32, 0.22, 0.7, 0x9aa6b2, 0.9, 1.0, 0, false, { preset: 'metal' }));
    } else if (type === 'stone_wall') {
      g.add(makeBox(2.25, 1.45, 0.75, 0x747d85, 0, 0.72, 0, true, { preset: 'stone' }));
      g.add(makeBox(0.7, 0.25, 0.8, 0x8c969f, -0.7, 1.52, 0, true, { preset: 'stone' }));
      g.add(makeBox(0.7, 0.25, 0.8, 0x8c969f, 0.7, 1.52, 0, true, { preset: 'stone' }));
      g.add(makeBox(2.3, 0.2, 0.82, 0x5a6269, 0, 0.15, 0, true, { preset: 'metal' }));
    } else if (type === 'spike_trap') {
      g.add(makeBox(1.8, 0.14, 1.8, 0x6e4b2b, 0, 0.07, 0, false, { preset: 'wood' }));
      const pts = [-0.55, 0, 0.55];
      for (const sx of pts) {
        for (const sz of pts) {
          g.add(makeBox(0.16, 0.5, 0.16, 0xd8e2ec, sx, 0.32, sz, true, { preset: 'metal' }));
        }
      }
    } else if (type === 'bear_trap') {
      g.add(makeBox(1.1, 0.12, 1.1, 0x6c7782, 0, 0.06, 0, false, { preset: 'metal' }));
      g.add(makeBox(0.45, 0.16, 0.45, 0xd44636, 0, 0.12, 0, false, { preset: 'paintedMetal' }));
      g.add(makeBox(1.0, 0.22, 0.14, 0xd4dfe8, 0, 0.18, -0.45, true, { preset: 'metal' }));
      g.add(makeBox(1.0, 0.22, 0.14, 0xd4dfe8, 0, 0.18, 0.45, true, { preset: 'metal' }));
    } else if (type === 'landmine') {
      g.add(makeBox(0.85, 0.18, 0.85, 0x525e4b, 0, 0.09, 0, false, { preset: 'paintedMetal' }));
      g.add(makeBox(0.24, 0.12, 0.24, 0xff4538, 0, 0.22, 0, false, {
        preset: 'glow',
        emissive: 0xff3020,
        emissiveIntensity: 3.4,
      }));
    } else if (type === 'turret') {
      g.add(makeBox(1.1, 0.28, 1.1, 0x525b63, 0, 0.14, 0, true, { preset: 'metal' }));
      g.add(makeBox(0.45, 0.72, 0.45, 0x808c99, 0, 0.62, 0, true, { preset: 'metal' }));
      const head = new THREE.Group();
      head.position.set(0, 1.15, 0);
      head.add(makeBox(0.68, 0.45, 0.82, 0x3b76b8, 0, 0, 0, true, { preset: 'paintedMetal' }));
      head.add(makeBox(0.16, 0.16, 0.88, 0xd4dfe8, 0, 0.04, 0.66, true, { preset: 'metal' }));
      head.add(makeBox(0.22, 0.12, 0.1, 0x52ff92, 0, 0.16, 0.42, false, {
        preset: 'glow',
        emissive: 0x3aff80,
        emissiveIntensity: 3.2,
      }));
      g.add(head);
      g.userData.turretHead = head;
    } else if (type === 'watchtower') {
      // ★ Two-Story Defensive Watchtower / Bunker!
      // 1F (y=0..3.0): Enclosed bunker with firing windows on all 4 sides + south doorway (player shoots out safely!)
      // Stairs on East interior (+X: 1.1..2.1, Z: +1.8 -> -1.8) leading up to 2F (y=3.0)
      // 2F (y=3.0): Elevated battlements deck for 360° high-ground sniping!
      const W = 4.6;
      const hw = W / 2;
      const wallT = 0.36;
      const f2Y = 3.0;

      // Ground concrete slab
      g.add(makeBox(W + 0.2, 0.14, W + 0.2, 0x5c636b, 0, 0.07, 0, false, { preset: 'stone' }));

      // 4 sturdy corner pillars up to 2F deck
      [[-hw + 0.22, -hw + 0.22], [hw - 0.22, -hw + 0.22], [-hw + 0.22, hw - 0.22], [hw - 0.22, hw - 0.22]].forEach(([px, pz]) => {
        g.add(makeBox(0.46, f2Y, 0.46, 0x616a73, px, f2Y / 2, pz, true, { preset: 'stone' }));
      });

      // 1F Windowed Bunker Walls (Lower parapet y=0..1.05 + Upper beam y=2.15..3.0 -> wide 1.1m firing window!)
      // North wall (with window)
      g.add(makeBox(W - 0.4, 1.05, wallT, 0x7b654d, 0, 0.525, -hw + wallT / 2, true, { preset: 'wood' }));
      g.add(makeBox(W - 0.4, 0.85, wallT, 0x6b5842, 0, 2.575, -hw + wallT / 2, true, { preset: 'wood' }));
      g.add(makeBox(W - 0.6, 0.1, wallT + 0.08, 0x454e57, 0, 1.08, -hw + wallT / 2, false, { preset: 'metal' }));
      // West wall (with window)
      g.add(makeBox(wallT, 1.05, W - 0.4, 0x7b654d, -hw + wallT / 2, 0.525, 0, true, { preset: 'wood' }));
      g.add(makeBox(wallT, 0.85, W - 0.4, 0x6b5842, -hw + wallT / 2, 2.575, 0, true, { preset: 'wood' }));
      g.add(makeBox(wallT + 0.08, 0.1, W - 0.6, 0x454e57, -hw + wallT / 2, 1.08, 0, false, { preset: 'metal' }));
      // East wall (with window)
      g.add(makeBox(wallT, 1.05, W - 0.4, 0x7b654d, hw - wallT / 2, 0.525, 0, true, { preset: 'wood' }));
      g.add(makeBox(wallT, 0.85, W - 0.4, 0x6b5842, hw - wallT / 2, 2.575, 0, true, { preset: 'wood' }));
      g.add(makeBox(wallT + 0.08, 0.1, W - 0.6, 0x454e57, hw - wallT / 2, 1.08, 0, false, { preset: 'metal' }));
      // South wall (central 1.6m doorway open for player!)
      g.add(makeBox(1.3, 1.05, wallT, 0x7b654d, -hw + 0.8, 0.525, hw - wallT / 2, true, { preset: 'wood' }));
      g.add(makeBox(1.3, 1.05, wallT, 0x7b654d, hw - 0.8, 0.525, hw - wallT / 2, true, { preset: 'wood' }));
      g.add(makeBox(W - 0.4, 0.85, wallT, 0x6b5842, 0, 2.575, hw - wallT / 2, true, { preset: 'wood' }));
      // Green welcome threshold pad at south entrance
      g.add(makeBox(1.6, 0.05, 0.8, 0x4d7343, 0, 0.16, hw + 0.3, false, { preset: 'fabric' }));

      // Stairs along East inner side (x = 1.45, z from +1.65 to -1.75, rising y = 0.2 -> 3.0)
      const stairSteps = 8;
      for (let i = 0; i < stairSteps; i++) {
        const frac = (i + 0.5) / stairSteps;
        const sy = frac * f2Y;
        const sz = 1.65 - frac * 3.3;
        g.add(makeBox(1.05, 0.18, 0.44, 0x9c7348, 1.42, sy, sz, true, { preset: 'wood' }));
      }
      // Stair railing
      g.add(makeBox(0.08, 0.14, 3.6, 0x5c6670, 0.9, f2Y * 0.52, -0.05, false, { preset: 'metal' }));

      // 2F Deck + Battlements (grouped so top-down view can fade/hide 2F when player is inside 1F!)
      const floor2Group = new THREE.Group();
      // Left 2F floor plate (solid) + Right stair landing
      floor2Group.add(makeBox(3.15, 0.24, W + 0.2, 0x876a4b, -0.78, f2Y, 0, true, { preset: 'wood' }));
      floor2Group.add(makeBox(1.65, 0.24, 1.15, 0x876a4b, 1.55, f2Y, -1.82, true, { preset: 'wood' }));
      // 2F Protective Battlement Parapets (y = 3.0..3.95, low enough to shoot over!)
      const pH = 0.88;
      const pY = f2Y + pH / 2 + 0.1;
      floor2Group.add(makeBox(W + 0.2, pH, 0.28, 0x737d87, 0, pY, -hw, true, { preset: 'stone' }));
      floor2Group.add(makeBox(W + 0.2, pH, 0.28, 0x737d87, 0, pY, hw, true, { preset: 'stone' }));
      floor2Group.add(makeBox(0.28, pH, W + 0.2, 0x737d87, -hw, pY, 0, true, { preset: 'stone' }));
      floor2Group.add(makeBox(0.28, pH, W + 0.2, 0x737d87, hw, pY, 0, true, { preset: 'stone' }));
      // Corner merlons & lantern on 2F
      [[-hw, -hw], [hw, -hw], [-hw, hw], [hw, hw]].forEach(([cx, cz]) => {
        floor2Group.add(makeBox(0.54, 0.36, 0.54, 0x9aa5b0, cx, f2Y + pH + 0.26, cz, true, { preset: 'stone' }));
      });
      floor2Group.add(makeBox(0.24, 0.24, 0.24, 0xffe494, -hw + 0.35, f2Y + pH + 0.2, -hw + 0.35, false, {
        preset: 'glow',
        emissive: 0xffc855,
        emissiveIntensity: 2.2,
      }));
      g.add(floor2Group);
      g.userData.floor2Group = floor2Group;
    } else if (type === 'window_wall') {
      // Pillbox Wall with Horizontal Firing Slit (Player bullets shoot through freely, blocks zombies!)
      g.add(makeBox(2.3, 0.92, 0.76, 0x6f7a85, 0, 0.46, 0, true, { preset: 'stone' }));
      g.add(makeBox(0.34, 1.85, 0.8, 0x5c6670, -0.98, 0.925, 0, true, { preset: 'stone' }));
      g.add(makeBox(0.34, 1.85, 0.8, 0x5c6670, 0.98, 0.925, 0, true, { preset: 'stone' }));
      g.add(makeBox(2.34, 0.38, 0.86, 0x56606b, 0, 1.72, 0, true, { preset: 'paintedMetal' }));
      g.add(makeBox(1.66, 0.08, 0.84, 0xa8b5c2, 0, 0.94, 0, false, { preset: 'metal' }));
    } else if (type === 'gate') {
      // Passable Player Gate (Blocks zombies, players walk through smoothly!)
      g.add(makeBox(0.36, 1.85, 0.72, 0x6b7580, -1.0, 0.925, 0, true, { preset: 'stone' }));
      g.add(makeBox(0.36, 1.85, 0.72, 0x6b7580, 1.0, 0.925, 0, true, { preset: 'stone' }));
      g.add(makeBox(2.36, 0.24, 0.65, 0x505a63, 0, 1.82, 0, true, { preset: 'paintedMetal' }));
      const doorLeaf = new THREE.Group();
      doorLeaf.add(makeBox(1.64, 1.45, 0.16, 0x7c5e3e, 0, 0.75, 0, true, { preset: 'wood' }));
      doorLeaf.add(makeBox(1.68, 0.14, 0.22, 0x9aa6b2, 0, 1.15, 0, false, { preset: 'metal' }));
      doorLeaf.add(makeBox(1.68, 0.14, 0.22, 0x9aa6b2, 0, 0.42, 0, false, { preset: 'metal' }));
      doorLeaf.add(makeBox(0.24, 0.16, 0.26, 0x4de67b, 0, 0.82, 0, false, {
        preset: 'glow',
        emissive: 0x35d665,
        emissiveIntensity: 1.8,
      }));
      g.add(doorLeaf);
      g.userData.doorLeaf = doorLeaf;
    } else if (type === 'searchlight') {
      // Tall Searchlight Tower revealing zombies outside night vision cone!
      g.add(makeBox(1.15, 0.3, 1.15, 0x454e57, 0, 0.15, 0, true, { preset: 'metal' }));
      g.add(makeBox(0.32, 3.8, 0.32, 0x5a6570, 0, 2.05, 0, true, { preset: 'metal' }));
      g.add(makeBox(0.9, 0.65, 0.82, 0x3a434c, 0, 4.1, 0.1, true, { preset: 'paintedMetal' }));
      g.add(makeBox(0.76, 0.52, 0.12, 0xfff5b8, 0, 4.1, 0.54, false, {
        preset: 'glow',
        emissive: 0xffe478,
        emissiveIntensity: 4.0,
      }));
      // Translucent light cone visual on ground ahead (+Z)
      const coneGeo = new THREE.ConeGeometry(5.5, 22, 16, 1, true);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xfff0a8,
        transparent: true,
        opacity: 0.09,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.rotation.x = -Math.PI / 2 + 0.17;
      cone.position.set(0, 2.1, 11.4);
      g.add(cone);
      g.userData.lightCone = cone;
      // Actual PointLight at midpoint of beam (cheap, zero shadow pass!)
      const beamLight = new THREE.PointLight(0xffeeb0, 1.6, 26, 1.35);
      beamLight.position.set(0, 3.2, 10.0);
      g.add(beamLight);
      g.userData.beamLight = beamLight;
    } else if (type === 'barbed_wire') {
      // Barbed Wire Entanglement (Heavy 65% slow + bleed DPS)
      g.add(makeBox(2.2, 0.12, 1.2, 0x543a24, 0, 0.06, 0, false, { preset: 'wood' }));
      [-0.9, 0, 0.9].forEach((px) => {
        g.add(makeBox(0.16, 0.95, 0.16, 0x6b4a2d, px, 0.48, -0.35, true, { preset: 'wood' }));
        g.add(makeBox(0.16, 0.95, 0.16, 0x6b4a2d, px, 0.48, 0.35, true, { preset: 'wood' }));
      });
      g.add(makeBox(2.2, 0.1, 0.1, 0xc8d4e0, 0, 0.42, -0.25, false, { preset: 'metal' }));
      g.add(makeBox(2.2, 0.1, 0.1, 0xc8d4e0, 0, 0.72, 0.0, false, { preset: 'metal' }));
      g.add(makeBox(2.2, 0.1, 0.1, 0xc8d4e0, 0, 0.48, 0.25, false, { preset: 'metal' }));
      [-0.6, -0.2, 0.2, 0.6].forEach((bx) => {
        g.add(makeBox(0.14, 0.45, 0.55, 0xdce6f0, bx, 0.56, 0, false, { preset: 'metal' }));
      });
    } else if (type === 'shock_trap') {
      // Tesla Shock Coil Trap (AoE electric damage + 1.7s stun!)
      g.add(makeBox(1.3, 0.26, 1.3, 0x424b54, 0, 0.13, 0, true, { preset: 'metal' }));
      g.add(makeBox(0.34, 1.05, 0.34, 0x6b7885, 0, 0.75, 0, true, { preset: 'metal' }));
      g.add(makeBox(0.68, 0.12, 0.68, 0x4cc9ff, 0, 0.6, 0, false, {
        preset: 'glow',
        emissive: 0x30b4ff,
        emissiveIntensity: 2.2,
      }));
      g.add(makeBox(0.68, 0.12, 0.68, 0x4cc9ff, 0, 0.95, 0, false, {
        preset: 'glow',
        emissive: 0x30b4ff,
        emissiveIntensity: 2.2,
      }));
      g.add(makeBox(0.46, 0.46, 0.46, 0xb8f2ff, 0, 1.46, 0, false, {
        preset: 'glow',
        emissive: 0x4cc9ff,
        emissiveIntensity: 3.4,
      }));
    } else if (type === 'flame_trap') {
      // Flame Jet Trap (Ignites nearby zombie crowds!)
      g.add(makeBox(1.4, 0.26, 1.4, 0x4e4340, 0, 0.13, 0, true, { preset: 'paintedMetal' }));
      g.add(makeBox(0.75, 0.52, 0.75, 0xc94230, 0, 0.5, 0, true, { preset: 'paintedMetal' }));
      g.add(makeBox(1.15, 0.18, 0.22, 0x7d8a96, 0, 0.62, 0, false, { preset: 'metal' }));
      g.add(makeBox(0.22, 0.18, 1.15, 0x7d8a96, 0, 0.62, 0, false, { preset: 'metal' }));
      g.add(makeBox(0.28, 0.28, 0.28, 0xffaa38, 0, 0.92, 0, false, {
        preset: 'glow',
        emissive: 0xff6e1a,
        emissiveIntensity: 3.4,
      }));
    } else if (type === 'decoy_trap') {
      // Sonic Decoy Speaker (Lures zombies within 24m with loud sound waves!)
      g.add(makeBox(1.1, 0.22, 1.1, 0x3c434a, 0, 0.11, 0, true, { preset: 'metal' }));
      g.add(makeBox(0.24, 1.25, 0.24, 0x5c6670, 0, 0.8, 0, true, { preset: 'metal' }));
      g.add(makeBox(0.95, 0.56, 0.62, 0xd9a438, 0, 1.56, 0, true, { preset: 'paintedMetal' }));
      g.add(makeBox(0.32, 0.32, 0.68, 0x1e2328, -0.24, 1.56, 0, false, { preset: 'matte' }));
      g.add(makeBox(0.32, 0.32, 0.68, 0x1e2328, 0.24, 1.56, 0, false, { preset: 'matte' }));
      g.add(makeBox(0.22, 0.22, 0.22, 0xffe46b, 0, 1.98, 0, false, {
        preset: 'glow',
        emissive: 0xffb82e,
        emissiveIntensity: 3.0,
      }));
    } else if (type === 'steel_wall') {
      // Heavy Standalone Forged Steel Wall (1,650 HP!)
      g.add(makeBox(2.22, 1.85, 0.78, 0x455361, 0, 0.925, 0, true, { preset: 'paintedMetal' }));
      g.add(makeBox(2.28, 0.24, 0.88, 0x2f3a45, 0, 1.84, 0, true, { preset: 'metal' }));
      g.add(makeBox(2.28, 0.22, 0.86, 0x2f3a45, 0, 0.14, 0, true, { preset: 'metal' }));
      g.add(makeBox(2.05, 0.16, 0.84, 0x708294, 0, 1.0, 0, false, { preset: 'metal' }));
      [-0.85, 0, 0.85].forEach((rx) => {
        g.add(makeBox(0.14, 0.14, 0.86, 0xc2ced9, rx, 1.48, 0, false, { preset: 'metal' }));
        g.add(makeBox(0.14, 0.14, 0.86, 0xc2ced9, rx, 0.52, 0, false, { preset: 'metal' }));
      });
    }
    return g;
  }

  // --- Wild Exploreable House / POI (7DTD Style Enterable Buildings across the 900m World!) ---
  function createWildHouseMesh(variant, w, d, wallH) {
    const g = new THREE.Group();
    const hw = w / 2;
    const hd = d / 2;
    const h = wallH || 3.0;
    const doorW = 2.0;
    const wallT = 0.42;

    const styles = {
      cabin: {
        wall: 0x7c5a3c,
        trim: 0x4f3824,
        floor: 0x5c4630,
        roof: 0x473324,
        preset: 'wood',
        accent: 0xc2935b,
      },
      clinic: {
        wall: 0xcfd6dc,
        trim: 0x3b7a8c,
        floor: 0x9aa6b0,
        roof: 0x3b5866,
        preset: 'stone',
        accent: 0xd94238,
      },
      garage: {
        wall: 0x586470,
        trim: 0x39434d,
        floor: 0x4d5257,
        roof: 0x3a424a,
        preset: 'paintedMetal',
        accent: 0xd99b38,
      },
      shop: {
        wall: 0x9c654d,
        trim: 0x52392e,
        floor: 0x786d60,
        roof: 0x424a52,
        preset: 'stone',
        accent: 0x45a365,
      },
      bunker: {
        wall: 0x4b5748,
        trim: 0x323b30,
        floor: 0x444a45,
        roof: 0x343d32,
        preset: 'stone',
        accent: 0xe6b84c,
      },
    };
    const st = styles[variant] || styles.cabin;

    // Floor slab
    g.add(makeBox(w - 0.1, 0.16, d - 0.1, st.floor, 0, 0.08, 0, false, { preset: 'stone' }));

    // North wall
    g.add(makeBox(w, h, wallT, st.wall, 0, h / 2, -hd + wallT / 2, true, { preset: st.preset }));
    // West & East walls
    g.add(makeBox(wallT, h, d, st.wall, -hw + wallT / 2, h / 2, 0, true, { preset: st.preset }));
    g.add(makeBox(wallT, h, d, st.wall, hw - wallT / 2, h / 2, 0, true, { preset: st.preset }));

    // South wall with central doorway opening
    const sideW = Math.max(0.5, (w - doorW) / 2);
    g.add(makeBox(sideW, h, wallT, st.wall, -(hw - sideW / 2), h / 2, hd - wallT / 2, true, { preset: st.preset }));
    g.add(makeBox(sideW, h, wallT, st.wall, hw - sideW / 2, h / 2, hd - wallT / 2, true, { preset: st.preset }));
    // Door lintel & frame posts
    g.add(makeBox(doorW + 0.3, 0.65, wallT + 0.08, st.trim, 0, h - 0.32, hd - wallT / 2, true, { preset: 'wood' }));
    g.add(makeBox(0.22, h, wallT + 0.12, st.trim, -doorW / 2, h / 2, hd - wallT / 2, false, { preset: 'wood' }));
    g.add(makeBox(0.22, h, wallT + 0.12, st.trim, doorW / 2, h / 2, hd - wallT / 2, false, { preset: 'wood' }));

    // Corner pillars & decorative facade accents
    [
      [-hw + 0.2, -hd + 0.2],
      [hw - 0.2, -hd + 0.2],
      [-hw + 0.2, hd - 0.2],
      [hw - 0.2, hd - 0.2],
    ].forEach(([cx, cz]) => {
      g.add(makeBox(0.5, h + 0.1, 0.5, st.trim, cx, h / 2, cz, true, { preset: st.preset }));
    });

    // Variant-specific signage on south facade so player instantly recognizes what building it is!
    if (variant === 'clinic') {
      g.add(makeBox(0.32, 1.05, 0.16, 0xd94238, 0, h - 0.25, hd + 0.14, false, { preset: 'glow', emissive: 0xd94238, emissiveIntensity: 0.7 }));
      g.add(makeBox(1.05, 0.32, 0.16, 0xd94238, 0, h - 0.25, hd + 0.14, false, { preset: 'glow', emissive: 0xd94238, emissiveIntensity: 0.7 }));
    } else if (variant === 'shop') {
      // Striped store awning above doorway
      g.add(makeBox(w - 0.6, 0.18, 1.05, st.accent, 0, h - 0.38, hd + 0.45, true, { preset: 'fabric' }));
    } else if (variant === 'bunker') {
      g.add(makeBox(w + 0.2, 0.35, 0.35, 0x8a7d5e, 0, 0.18, hd + 0.35, true, { preset: 'fabric' }));
      g.add(makeBox(1.4, 0.24, 0.14, 0xe6b84c, 0, h - 0.26, hd + 0.12, false, { preset: 'paintedMetal' }));
    } else if (variant === 'garage') {
      g.add(makeBox(doorW + 0.8, 0.28, 0.2, 0xd99b38, 0, h - 0.25, hd + 0.12, false, { preset: 'paintedMetal' }));
    }

    // Removable roof group (auto-hides in Top-Down mode when player walks inside!)
    const roofGroup = new THREE.Group();
    if (variant === 'bunker' || variant === 'garage' || variant === 'clinic') {
      roofGroup.add(makeBox(w + 0.35, 0.34, d + 0.35, st.roof, 0, h + 0.16, 0, true, { preset: st.preset }));
      // Low parapet trim
      roofGroup.add(makeBox(w + 0.35, 0.28, 0.28, st.trim, 0, h + 0.42, -hd, false, { preset: st.preset }));
      roofGroup.add(makeBox(w + 0.35, 0.28, 0.28, st.trim, 0, h + 0.42, hd, false, { preset: st.preset }));
    } else {
      // Stepped voxel gable roof
      roofGroup.add(makeBox(w + 0.6, 0.32, d + 0.6, st.roof, 0, h + 0.15, 0, true, { preset: 'wood' }));
      roofGroup.add(makeBox(w - 0.6, 0.36, d - 0.4, st.roof, 0, h + 0.48, 0, true, { preset: 'wood' }));
      roofGroup.add(makeBox(w - 2.0, 0.36, d - 1.2, st.trim, 0, h + 0.82, 0, true, { preset: 'wood' }));
    }
    g.add(roofGroup);

    g.userData = { roofGroup, variant, hw, hd, doorW };
    return g;
  }

  // --- Lootable Furniture Mesh for Wild Houses (Shelf, Chest, Weapon Locker, Med Cabinet, Tool Cabinet!) ---
  function createFurnitureMesh(kind) {
    const g = new THREE.Group();
    const lootedParts = [];

    if (kind === 'shelf') {
      // Wooden bookcase / supply shelf with items on shelves
      g.add(makeBox(1.5, 1.75, 0.62, 0x7a5634, 0, 0.875, 0, true, { preset: 'wood' }));
      g.add(makeBox(1.36, 0.44, 0.56, 0x3b2a1a, 0, 1.38, 0.08, false, { preset: 'wood' }));
      g.add(makeBox(1.36, 0.44, 0.56, 0x3b2a1a, 0, 0.82, 0.08, false, { preset: 'wood' }));
      g.add(makeBox(1.36, 0.4, 0.56, 0x3b2a1a, 0, 0.3, 0.08, false, { preset: 'wood' }));
      // Little cloth bundles & supply boxes sitting on shelves (vanish when looted!)
      const p1 = makeBox(0.36, 0.24, 0.34, 0xd8ccb8, -0.36, 1.32, 0.12, false, { preset: 'fabric' });
      const p2 = makeBox(0.32, 0.28, 0.32, 0xc97b38, 0.32, 1.34, 0.12, false, { preset: 'matte' });
      const p3 = makeBox(0.4, 0.22, 0.34, 0x5ec9e6, -0.1, 0.76, 0.12, false, { preset: 'paintedMetal' });
      g.add(p1, p2, p3);
      lootedParts.push(p1, p2, p3);
    } else if (kind === 'crate_box') {
      // Sturdy wooden/iron loot chest
      g.add(makeBox(1.35, 0.82, 0.88, 0x825c38, 0, 0.41, 0, true, { preset: 'wood' }));
      const lid = makeBox(1.42, 0.18, 0.94, 0x6b4a2b, 0, 0.86, 0, true, { preset: 'wood' });
      const clasp = makeBox(0.24, 0.24, 0.12, 0xe6be5c, 0, 0.76, 0.46, false, { preset: 'gold' });
      g.add(lid, clasp);
      lootedParts.push(clasp);
    } else if (kind === 'weapon_locker') {
      // Tall military green weapon locker
      g.add(makeBox(1.15, 2.0, 0.72, 0x3e5241, 0, 1.0, 0, true, { preset: 'paintedMetal' }));
      g.add(makeBox(1.0, 1.82, 0.08, 0x4d6651, 0, 1.0, 0.35, false, { preset: 'paintedMetal' }));
      const stripe = makeBox(0.88, 0.18, 0.1, 0xf2c549, 0, 1.56, 0.38, false, { preset: 'gold' });
      const handle = makeBox(0.1, 0.28, 0.12, 0xc8d4de, 0.32, 1.02, 0.4, false, { preset: 'metal' });
      g.add(stripe, handle);
      lootedParts.push(stripe);
    } else if (kind === 'med_cabinet') {
      // White medical supply cabinet with red cross
      g.add(makeBox(1.15, 1.68, 0.64, 0xdce4eb, 0, 0.84, 0, true, { preset: 'paintedMetal' }));
      const c1 = makeBox(0.16, 0.56, 0.08, 0xd94238, 0, 1.15, 0.33, false, { preset: 'paintedMetal' });
      const c2 = makeBox(0.56, 0.16, 0.08, 0xd94238, 0, 1.15, 0.33, false, { preset: 'paintedMetal' });
      g.add(c1, c2);
      lootedParts.push(c1, c2);
    } else {
      // Red steel mechanic's tool cabinet
      g.add(makeBox(1.35, 1.25, 0.72, 0xb83c2e, 0, 0.625, 0, true, { preset: 'paintedMetal' }));
      g.add(makeBox(1.4, 0.12, 0.78, 0x3a424a, 0, 1.26, 0, true, { preset: 'metal' }));
      [0.32, 0.64, 0.96].forEach((dy) => {
        const bar = makeBox(1.02, 0.08, 0.08, 0xdce4eb, 0, dy, 0.38, false, { preset: 'metal' });
        g.add(bar);
        lootedParts.push(bar);
      });
    }

    // Subtle floating golden loot indicator diamond above unlooted furniture
    const markerCol =
      kind === 'weapon_locker'
        ? 0xffd54f
        : kind === 'med_cabinet'
          ? 0x55ff88
          : kind === 'tool_cabinet'
            ? 0xff9d3b
            : 0x78dcff;
    const marker = makeBox(0.24, 0.24, 0.24, markerCol, 0, kind === 'weapon_locker' ? 2.38 : 2.05, 0, false, {
      preset: 'glow',
      emissive: markerCol,
      emissiveIntensity: 2.6,
    });
    marker.rotation.set(Math.PI / 4, Math.PI / 4, 0);
    g.add(marker);

    g.userData = { kind, marker, lootedParts };
    return g;
  }

  function setFurnitureLootedVisual(mesh, looted) {
    if (!mesh || !mesh.userData) return;
    if (mesh.userData.marker) {
      mesh.userData.marker.visible = !looted;
    }
    if (mesh.userData.lootedParts) {
      for (let i = 0; i < mesh.userData.lootedParts.length; i++) {
        mesh.userData.lootedParts[i].visible = !looted;
      }
    }
  }

  // --- Military Supply Airdrop Crate (Tall Red Smoke Beacon!) ---
  function createAirdropMesh() {
    const g = new THREE.Group();
    g.add(makeBox(1.85, 1.35, 1.45, 0x3a5234, 0, 0.68, 0, true, { preset: 'paintedMetal' }));
    g.add(makeBox(1.94, 0.22, 1.54, 0x263622, 0, 1.25, 0, true, { preset: 'metal' }));
    g.add(makeBox(1.94, 0.2, 1.54, 0x263622, 0, 0.14, 0, true, { preset: 'metal' }));
    g.add(makeBox(0.56, 0.44, 1.52, 0xe8b948, 0, 0.68, 0, false, { preset: 'gold' }));
    // Glowing red flare & tall sky beacon so players can spot it across the huge 260m map!
    g.add(makeBox(0.28, 0.24, 0.28, 0xff4538, 0.65, 1.48, 0.35, false, {
      preset: 'glow',
      emissive: 0xff2c1f,
      emissiveIntensity: 4.0,
    }));
    const beamGeo = new THREE.CylinderGeometry(0.18, 0.45, 28, 8, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xff4538,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 14.5;
    g.add(beam);
    g.userData = { beam };
    return g;
  }

  // --- Permanent Player Death Loot Bag / Grave Crate (NEVER Despawns!) ---
  function createDeathBagMesh() {
    const g = new THREE.Group();
    g.add(makeBox(1.15, 0.72, 0.85, 0x3e4854, 0, 0.36, 0, true, { preset: 'paintedMetal' }));
    g.add(makeBox(1.22, 0.16, 0.92, 0xd9a438, 0, 0.68, 0, true, { preset: 'gold' }));
    g.add(makeBox(0.32, 0.32, 0.1, 0xffffff, 0, 0.4, 0.44, false, {
      preset: 'glow',
      emissive: 0xffe484,
      emissiveIntensity: 2.4,
    }));
    const ringGeo = new THREE.RingGeometry(0.65, 0.88, 20);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd54f,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    g.add(ring);
    const beamGeo = new THREE.CylinderGeometry(0.14, 0.38, 22, 8, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd54f,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 11;
    g.add(beam);
    g.userData = { ring, beam };
    return g;
  }

  // --- Tactical Co-op Quick Ping 3D Beacon ([Z] Key) ---
  function createPingMesh(colorHex) {
    const col = colorHex || 0x4cc9ff;
    const g = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.45, 0.72, 20);
    const ringMat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.1;
    g.add(ring);
    const beamGeo = new THREE.CylinderGeometry(0.08, 0.22, 16, 8, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 8;
    g.add(beam);
    const diamond = makeBox(0.42, 0.42, 0.42, col, 0, 2.2, 0, false, {
      preset: 'glow',
      emissive: col,
      emissiveIntensity: 3.2,
    });
    diamond.rotation.set(Math.PI / 4, Math.PI / 4, 0);
    g.add(diamond);
    g.userData = { ring, beam, diamond };
    return g;
  }

  // --- Ground Loot Drop Mesh (Rarity-Colored HDR Glowing Ring + Pillar: Green / Blue / Purple / Gold!) ---
  function createLootMesh(itemId) {
    const def = G.ITEMS[itemId];
    const g = new THREE.Group();
    const rarity = def && def.rarity ? def.rarity : 'common';
    const isRare =
      def &&
      (def.category === 'weapon' ||
        def.category === 'tool' ||
        def.category === 'armor' ||
        def.category === 'attachment');

    let ringColor = isRare ? 0x55ff88 : 0x8effa8;
    let beamColor = isRare ? 0x72ff9e : 0xc8ffd8;
    let beamHeight = isRare ? 2.5 : 1.6;
    let beamIntensity = isRare ? 2.0 : 1.3;

    if (rarity === 'legendary') {
      ringColor = 0xffd54f;
      beamColor = 0xffe066;
      beamHeight = 5.2;
      beamIntensity = 3.4;
    } else if (rarity === 'epic') {
      ringColor = 0xc864ff;
      beamColor = 0xd98aff;
      beamHeight = 4.0;
      beamIntensity = 2.8;
    } else if (rarity === 'rare') {
      ringColor = 0x4cc9ff;
      beamColor = 0x78dcff;
      beamHeight = 3.2;
      beamIntensity = 2.4;
    }

    const ringGeo = new THREE.RingGeometry(0.38, rarity === 'legendary' ? 0.64 : 0.54, 16);
    const ringMat = new THREE.MeshStandardMaterial({
      color: ringColor,
      emissive: ringColor,
      emissiveIntensity: beamIntensity + 0.4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      roughness: 0.2,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.07;
    g.add(ring);

    const beamGeo = new THREE.CylinderGeometry(
      rarity === 'legendary' ? 0.14 : 0.08,
      rarity === 'legendary' ? 0.36 : 0.25,
      beamHeight,
      8,
      1,
      true
    );
    const beamMat = new THREE.MeshStandardMaterial({
      color: beamColor,
      emissive: beamColor,
      emissiveIntensity: beamIntensity,
      transparent: true,
      opacity: rarity === 'legendary' ? 0.48 : rarity === 'epic' ? 0.4 : isRare ? 0.34 : 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
      roughness: 0.2,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = beamHeight * 0.5;
    g.add(beam);

    const colInt = def ? parseInt(def.color.replace('#', '0x'), 16) : 0xcccccc;
    const isMetallicDrop =
      def &&
      (def.category === 'weapon' ||
        def.category === 'tool' ||
        def.category === 'attachment' ||
        def.id === 'scrap' ||
        def.id === 'electronics');
    const box = makeBox(
      isRare ? 0.52 : 0.38,
      0.34,
      isRare ? 0.52 : 0.38,
      colInt,
      0,
      0.38,
      0,
      true,
      { preset: isMetallicDrop ? 'metal' : 'matte' }
    );
    g.add(box);

    g.userData = { box, ring, beam };
    return g;
  }

  // --- First-Person (FPS) ViewModel Rig (Arms + Held Weapon + Muzzle Flash attached to Camera!) ---
  function createFpsViewModel() {
    const rig = new THREE.Group();
    const swayGroup = new THREE.Group();
    rig.add(swayGroup);

    // Right forearm sleeve + hand gripping weapon
    const sleeve = makeBox(0.11, 0.11, 0.36, 0x3d5c3a, 0.04, -0.08, 0.18, false, { preset: 'fabric' });
    const hand = makeBox(0.095, 0.095, 0.12, 0xd8b48a, 0.02, -0.05, -0.02, false, { preset: 'skin' });
    swayGroup.add(sleeve, hand);

    // Weapon holder rotated 180 deg around Y so +Z gun barrels point toward camera -Z (forward)!
    const weaponHolder = new THREE.Group();
    weaponHolder.rotation.y = Math.PI;
    weaponHolder.scale.set(0.68, 0.68, 0.68);
    swayGroup.add(weaponHolder);

    // FPS Muzzle Flash right in front of barrel
    const muzzleFlash = new THREE.Group();
    const flashCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffe484,
      emissiveIntensity: 4.5,
      roughness: 0.1,
    });
    const flashSpikeMat = new THREE.MeshStandardMaterial({
      color: 0xffc855,
      emissive: 0xff8c29,
      emissiveIntensity: 3.6,
      transparent: true,
      opacity: 0.9,
      roughness: 0.2,
    });
    muzzleFlash.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.24), flashCoreMat));
    muzzleFlash.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.08), flashSpikeMat));
    muzzleFlash.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.08), flashSpikeMat));
    muzzleFlash.position.set(0, 0.06, -0.78);
    muzzleFlash.visible = false;
    swayGroup.add(muzzleFlash);

    rig.visible = false;
    rig.userData = {
      swayGroup,
      weaponHolder,
      muzzleFlash,
      sleeve,
      hand,
    };
    return rig;
  }

  function updateFpsHeldMesh(fpsRig, itemInst) {
    if (!fpsRig || !fpsRig.userData) return;
    updatePlayerHeldMesh(fpsRig, itemInst);
    // Disable shadow casting on close-up viewmodel so it never casts weird self-shadows
    fpsRig.userData.weaponHolder.traverse((ch) => {
      if (ch.isMesh) {
        ch.castShadow = false;
        ch.receiveShadow = false;
      }
    });
  }

  G.Voxels = {
    getMat,
    makeBox,
    setZombieHitFlash,
    setPlayerInfectedVisual,
    createGroundMesh,
    createPlayerMesh,
    updatePlayerHeldMesh,
    createFpsViewModel,
    updateFpsHeldMesh,
    createZombieMesh,
    pickZombieGait,
    animateZombieMesh,
    createTreeMesh,
    createRockMesh,
    createPropMesh,
    createHouseMesh,
    createStructureMesh,
    createWildHouseMesh,
    createFurnitureMesh,
    setFurnitureLootedVisual,
    createAirdropMesh,
    createDeathBagMesh,
    createPingMesh,
    createLootMesh,
  };
})(window.Game);
