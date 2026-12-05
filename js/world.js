// ============================================================
// VOXEL BARRACK DEFENSE - 3D World, PBR Lighting, Dynamic Shadows,
// Procedural Environment Reflections, House See-Through & PostFX
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  class WorldManager {
    constructor(canvas) {
      this.canvas = canvas;
      // Massive 7DTD-Scale Open World (900m x 900m — true long-range scavenging, towns & wild houses!)
      this.worldSize = 900;
      this.halfWorld = this.worldSize / 2 - 6;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x131d17);
      this.scene.fog = new THREE.Fog(0x131d17, 36, 78);

      // Camera (supports both Top-Down 42° tactical view & First-Person 72° FPS view!)
      this.camera = new THREE.PerspectiveCamera(
        42,
        window.innerWidth / window.innerHeight,
        0.1,
        155
      );
      this.camera.rotation.order = 'YXZ';
      this.camOffset = new THREE.Vector3(0, 22.5, 13.5);
      this.camera.position.copy(this.camOffset);
      this.camera.lookAt(0, 0, 0);
      this.scene.add(this.camera);

      this.viewMode = 'topdown'; // 'topdown' | 'fps'
      this.adsBlend = 0;
      this.fpsRig = G.Voxels.createFpsViewModel ? G.Voxels.createFpsViewModel() : null;
      if (this.fpsRig) {
        this.camera.add(this.fpsRig);
      }

      this.renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: false, // FXAA in PostFX handles smoothing at lower GPU cost
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.95;

      // Procedural Studio + Outdoor Environment Map for crisp metallic reflections & rich ambient depth
      this.envRT = null;
      this.setupEnvironmentMap();

      // --- Restrained, Performance-Friendly Lighting Setup ---
      this.ambientLight = new THREE.AmbientLight(0xdbe8d6, 0.42);
      this.scene.add(this.ambientLight);

      this.hemiLight = new THREE.HemisphereLight(0xc8e4ff, 0x364429, 0.48);
      this.scene.add(this.hemiLight);

      // Single dynamic sun/moon shadow-casting directional light (1024px shadow map for high FPS!)
      this.sunLight = new THREE.DirectionalLight(0xffecc2, 0.96);
      this.sunLight.position.set(20, 34, 14);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 1024;
      this.sunLight.shadow.mapSize.height = 1024;
      const d = 32;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 2;
      this.sunLight.shadow.camera.far = 92;
      this.sunLight.shadow.bias = -0.0006;
      this.sunLight.shadow.normalBias = 0.04;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      // Subtle cool opposing rim/fill light (no shadow cost)
      this.fillLight = new THREE.DirectionalLight(0x9bc4ff, 0.22);
      this.fillLight.position.set(-20, 16, -16);
      this.scene.add(this.fillLight);
      this.scene.add(this.fillLight.target);

      // Player personal warm glow + Lightweight Tactical SpotLight (no second shadow pass!)
      this.playerGlowLight = new THREE.PointLight(0xfff1ba, 0.22, 12, 1.6);
      this.scene.add(this.playerGlowLight);

      this.playerSpotLight = new THREE.SpotLight(0xfff5cc, 0.55, 26, Math.PI / 4.2, 0.48, 1.3);
      this.playerSpotLight.castShadow = false;
      this.playerSpotTarget = new THREE.Object3D();
      this.scene.add(this.playerSpotLight);
      this.scene.add(this.playerSpotTarget);
      this.playerSpotLight.target = this.playerSpotTarget;

      // Dynamic Muzzle / Explosion transient flash light (illuminates surroundings & reflects on metal!)
      this.flashLight = new THREE.PointLight(0xffb84d, 0, 16, 1.6);
      this.scene.add(this.flashLight);
      this.flashTimer = 0;
      this.flashMaxTimer = 0.1;
      this.flashBaseIntensity = 0;

      // Ground + 7DTD-style Asphalt Highway Crossroads
      this.ground = G.Voxels.createGroundMesh(this.worldSize);
      this.scene.add(this.ground);
      this.buildHighways();

      // Small scattered grass tufts (voxel depth detail)
      this.tuftGroup = new THREE.Group();
      this.scene.add(this.tuftGroup);
      this.buildGrassTufts();

      // Dynamic groups
      this.houseGroup = null;
      this.houseLevelIndex = 0;
      this.houseBounds = { hw: 3.2, hd: 2.7, doorW: 2.0 };
      this.houseInside = false;
      this.houseBehind = false;
      this.houseFade = 0;
      this.occludeRaycaster = new THREE.Raycaster();

      this.wildHouses = [];
      this.furniture = [];
      this.resources = [];
      this.props = [];
      this.structures = [];
      this.particles = [];
      this.tracers = [];
      this.casings = [];
      this.shockwaves = [];
      this.decals = [];
      this.pins = [];
      this.cameraShake = 0;
      this.duskFactor = 0; // 0 = bright day, 1 = orange sunset warning before night!

      // Placement ghost preview
      this.ghostGroup = new THREE.Group();
      this.ghostMesh = null;
      this.ghostType = null;
      this.ghostMatValid = new THREE.MeshStandardMaterial({
        color: 0x4de67b,
        emissive: 0x2ec960,
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: 0.48,
        roughness: 0.3,
      });
      this.ghostMatInvalid = new THREE.MeshStandardMaterial({
        color: 0xe64d45,
        emissive: 0xc93028,
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: 0.48,
        roughness: 0.3,
      });
      this.ghostGroup.visible = false;
      this.scene.add(this.ghostGroup);

      // Day/Night & Dynamic light animation clock
      this.nightFactor = 0;
      this.targetNight = 0;
      this.lightTime = 0;
      this.focusTarget = new THREE.Vector3(0, 0.8, 0);
      this._invViewProj = new THREE.Matrix4();
      this.nightVision = {
        active: false,
        playerX: 0,
        playerZ: 5.5,
        dirX: 0,
        dirZ: 1,
        range: 16.5,
        cosHalf: Math.cos((42 * Math.PI) / 180),
        nearRadius: 3.8,
      };

      // Custom Offline Post-Processing (HDR Bloom + Depth of Field + ACES Filmic)
      this.postfx = G.PostProcessor ? new G.PostProcessor(this.renderer) : null;

      window.addEventListener('resize', () => this.onResize());
    }

    setupEnvironmentMap() {
      if (!THREE.PMREMGenerator) return;
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        pmrem.compileEquirectangularShader();

        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x18222c);

        // Sky dome panels & high-contrast studio light strips for vivid metallic reflections without washing out matte surfaces
        const addPanel = (w, h, d, color, intensity, x, y, z) => {
          const mat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(color).multiplyScalar(intensity),
          });
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
          mesh.position.set(x, y, z);
          envScene.add(mesh);
        };

        // Upper warm sun specular highlight (makes metal glint crisply)
        addPanel(10, 2, 10, 0xfff0cc, 2.1, 16, 22, 12);
        // Cool sky bounce strip opposite sun
        addPanel(16, 5, 4, 0x6ea6e8, 1.15, -14, 14, -18);
        // Side silver rim light for metallic edges
        addPanel(3, 8, 14, 0xcce4ff, 0.95, 22, 8, -4);
        addPanel(3, 6, 14, 0xffcca0, 0.75, -22, 6, 10);
        // Subtle horizon gradient
        addPanel(40, 2.5, 2, 0x5c7282, 0.55, 0, 2, -22);
        addPanel(40, 2.5, 2, 0x615648, 0.45, 0, 2, 22);
        // Dark earthy ground bounce
        addPanel(48, 2, 48, 0x182115, 0.45, 0, -10, 0);

        this.envRT = pmrem.fromScene(envScene, 0.035);
        this.scene.environment = this.envRT.texture;
        pmrem.dispose();
      } catch (e) {
        // Safe fallback if PMREM fails on exotic GPU
      }
    }

    onResize() {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (this.postfx) {
        const dpr = this.renderer.getPixelRatio();
        this.postfx.setSize(
          Math.floor(window.innerWidth * dpr),
          Math.floor(window.innerHeight * dpr)
        );
      }
    }

    buildHighways() {
      // Lightweight weathered asphalt highways + ring avenues spanning the 900m world (helps navigation!)
      const roadMat = new THREE.MeshStandardMaterial({
        color: 0x33383e,
        roughness: 0.92,
        metalness: 0.04,
      });
      const addRoad = (w, d, x, z) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, 0.022, z);
        m.receiveShadow = true;
        this.scene.add(m);
      };
      // Main N-S and E-W highways starting outside base clearing (18m..420m)
      addRoad(6.2, 405, 0, -220);
      addRoad(6.2, 405, 0, 220);
      addRoad(405, 6.2, -220, 0);
      addRoad(405, 6.2, 220, 0);
      // Outer town ring loop at +/- 175m
      addRoad(356, 5.2, 0, -175);
      addRoad(356, 5.2, 0, 175);
      addRoad(5.2, 356, -175, 0);
      addRoad(5.2, 356, 175, 0);
    }

    buildGrassTufts() {
      // Rich 3D Voxel Diorama Ground Details using InstancedMesh (high detail, minimal draw calls!)
      let seed = 4242;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      const dummy = new THREE.Object3D();
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);

      // 1) Stepped 3D Voxel Grass Turf Patches (lightweight: receive shadows without casting)
      const turfCount = 190;
      const turfMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.24,
      });
      const turfInst = new THREE.InstancedMesh(boxGeo, turfMat, turfCount);
      turfInst.castShadow = false;
      turfInst.receiveShadow = true;
      const turfCols = [
        new THREE.Color(0x284a24),
        new THREE.Color(0x325c2b),
        new THREE.Color(0x3c6b31),
        new THREE.Color(0x4b6e34),
      ];
      let ti = 0;
      for (let i = 0; i < 650 && ti < turfCount; i++) {
        const x = (rand() - 0.5) * (this.worldSize - 10);
        const z = (rand() - 0.5) * (this.worldSize - 10);
        if (Math.hypot(x, z) < 11.2 || Math.abs(x) < 3.4 || Math.abs(z) < 3.4) continue;
        const sx = 0.28 + rand() * 0.44;
        const sy = 0.08 + rand() * 0.16;
        const sz = 0.28 + rand() * 0.44;
        dummy.position.set(x, sy * 0.5, z);
        dummy.rotation.set(0, Math.floor(rand() * 4) * (Math.PI / 2), 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        turfInst.setMatrixAt(ti, dummy.matrix);
        turfInst.setColorAt(ti, turfCols[Math.floor(rand() * turfCols.length)]);
        ti++;
      }
      turfInst.count = ti;
      turfInst.instanceMatrix.needsUpdate = true;
      if (turfInst.instanceColor) turfInst.instanceColor.needsUpdate = true;
      this.tuftGroup.add(turfInst);

      // 2) Crisp 3D Voxel Tall Grass Blades (lightweight instancing)
      const bladeCount = 210;
      const bladeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0.24,
      });
      const bladeInst = new THREE.InstancedMesh(boxGeo, bladeMat, bladeCount);
      bladeInst.castShadow = false;
      bladeInst.receiveShadow = true;
      const bladeCols = [
        new THREE.Color(0x2d5927),
        new THREE.Color(0x3f7333),
        new THREE.Color(0x56823a),
        new THREE.Color(0x73853f),
      ];
      let bi = 0;
      for (let i = 0; i < 650 && bi < bladeCount; i++) {
        const x = (rand() - 0.5) * (this.worldSize - 10);
        const z = (rand() - 0.5) * (this.worldSize - 10);
        if (Math.hypot(x, z) < 11.6 || Math.abs(x) < 3.6 || Math.abs(z) < 3.6) continue;
        const h = 0.18 + rand() * 0.26;
        const w = 0.10 + rand() * 0.08;
        dummy.position.set(x, h * 0.5, z);
        dummy.rotation.set((rand() - 0.5) * 0.2, rand() * Math.PI, (rand() - 0.5) * 0.2);
        dummy.scale.set(w, h, w);
        dummy.updateMatrix();
        bladeInst.setMatrixAt(bi, dummy.matrix);
        bladeInst.setColorAt(bi, bladeCols[Math.floor(rand() * bladeCols.length)]);
        bi++;
      }
      bladeInst.count = bi;
      bladeInst.instanceMatrix.needsUpdate = true;
      if (bladeInst.instanceColor) bladeInst.instanceColor.needsUpdate = true;
      this.tuftGroup.add(bladeInst);

      // 3) Natural Earth-Toned Pebbles & Soil Clods (lightweight)
      const stoneCount = 85;
      const stoneMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.04,
        envMapIntensity: 0.24,
      });
      const stoneInst = new THREE.InstancedMesh(boxGeo, stoneMat, stoneCount);
      stoneInst.castShadow = false;
      stoneInst.receiveShadow = true;
      const stoneCols = [
        new THREE.Color(0x5e5346),
        new THREE.Color(0x6e6254),
        new THREE.Color(0x544a3d),
        new THREE.Color(0x746c64),
      ];
      let si = 0;
      for (let i = 0; i < 600 && si < stoneCount; i++) {
        const x = (rand() - 0.5) * (this.worldSize - 14);
        const z = (rand() - 0.5) * (this.worldSize - 14);
        const onDirtZone = Math.hypot(x, z) < 12.2 || Math.abs(x) < 3.6 || Math.abs(z) < 3.6;
        if (!onDirtZone || Math.hypot(x, z) < 5.5) continue;
        const sx = 0.12 + rand() * 0.20;
        const sy = 0.04 + rand() * 0.06;
        const sz = 0.12 + rand() * 0.18;
        dummy.position.set(x, sy * 0.45, z);
        dummy.rotation.set((rand() - 0.5) * 0.2, rand() * Math.PI, (rand() - 0.5) * 0.2);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        stoneInst.setMatrixAt(si, dummy.matrix);
        stoneInst.setColorAt(si, stoneCols[Math.floor(rand() * stoneCols.length)]);
        si++;
      }
      stoneInst.count = si;
      stoneInst.instanceMatrix.needsUpdate = true;
      if (stoneInst.instanceColor) stoneInst.instanceColor.needsUpdate = true;
      this.tuftGroup.add(stoneInst);
    }

    resetWorld() {
      this.wildHouses.forEach((wh) => this.scene.remove(wh.mesh));
      this.wildHouses = [];
      this.furniture.forEach((f) => this.scene.remove(f.mesh));
      this.furniture = [];
      this.resources.forEach((r) => this.scene.remove(r.mesh));
      this.resources = [];
      this.props.forEach((p) => this.scene.remove(p.mesh));
      this.props = [];
      this.structures.forEach((s) => this.scene.remove(s.mesh));
      this.structures = [];
      this.particles.forEach((p) => this.scene.remove(p.mesh));
      this.particles = [];
      this.tracers.forEach((t) => this.scene.remove(t.mesh));
      this.tracers = [];
      this.casings.forEach((c) => this.scene.remove(c.mesh));
      this.casings = [];
      this.shockwaves.forEach((sw) => this.scene.remove(sw.mesh));
      this.shockwaves = [];
      this.decals.forEach((dc) => this.scene.remove(dc.mesh));
      this.decals = [];
      this.pins.forEach((pn) => this.scene.remove(pn.mesh));
      this.pins = [];
      this.cameraShake = 0;
      this.duskFactor = 0; // 0 = bright day, 1 = orange sunset warning before night!

      this.houseInside = false;
      this.houseBehind = false;
      this.houseFade = 0;
      this.flashTimer = 0;
      this.flashLight.intensity = 0;

      this.buildHouse(0);
      this.spawnWildHouses();
      this.spawnProps();
      this.spawnInitialResources();
      this.nightFactor = 0;
      this.targetNight = 0;
    }

    // --- 7DTD-Style Wild Exploreable Houses & Lootable Furniture (Deterministic so Host & Guests match!) ---
    spawnWildHouses() {
      const specs = [
        // Near-mid outskirts (~45m - 95m) so players find their first houses quickly!
        { variant: 'cabin', name: '郊外の廃民家', x: -46, z: -22, w: 8.4, d: 7.0 },
        { variant: 'garage', name: '路肩のガレージ倉庫', x: 48, z: -24, w: 9.2, d: 7.4 },
        { variant: 'shop', name: 'さびれた雑貨店', x: 26, z: 54, w: 9.6, d: 7.6 },
        { variant: 'clinic', name: '町外れの診療所', x: -34, z: 62, w: 9.4, d: 7.4 },
        { variant: 'cabin', name: '森のハンター小屋', x: -72, z: -68, w: 8.2, d: 6.8 },
        { variant: 'bunker', name: '前線検問バンカー', x: 84, z: 22, w: 8.8, d: 7.4 },

        // North Residential & Clinic Town (~155m - 210m)
        { variant: 'cabin', name: '北住宅街・民家A', x: -28, z: -158, w: 8.8, d: 7.2 },
        { variant: 'cabin', name: '北住宅街・民家B', x: 28, z: -158, w: 8.8, d: 7.2 },
        { variant: 'clinic', name: '北中央クリニック', x: -56, z: -194, w: 10.2, d: 8.0 },
        { variant: 'shop', name: '北スーパーマーケット', x: 54, z: -194, w: 10.6, d: 8.2 },
        { variant: 'garage', name: '北町の整備工場', x: -18, z: -226, w: 9.8, d: 7.8 },
        { variant: 'bunker', name: '北部軍用司令小屋', x: 24, z: -310, w: 9.6, d: 8.0 },

        // South Commercial Town (~155m - 240m)
        { variant: 'shop', name: '南通りのスーパー', x: -30, z: 158, w: 10.4, d: 8.0 },
        { variant: 'cabin', name: '南住宅・古民家', x: 30, z: 158, w: 8.6, d: 7.2 },
        { variant: 'clinic', name: '南救急診療所', x: 56, z: 196, w: 10.0, d: 7.8 },
        { variant: 'garage', name: '南ガソリン整備所', x: -56, z: 196, w: 9.8, d: 7.6 },
        { variant: 'bunker', name: '南部補給バンカー', x: -22, z: 295, w: 9.4, d: 7.8 },

        // East Industrial & Military Zone (~155m - 330m)
        { variant: 'garage', name: '東工業地帯・倉庫A', x: 158, z: -28, w: 10.6, d: 8.2 },
        { variant: 'garage', name: '東工業地帯・倉庫B', x: 158, z: 30, w: 10.6, d: 8.2 },
        { variant: 'shop', name: '東資材ホームセンター', x: 196, z: -56, w: 10.4, d: 8.0 },
        { variant: 'bunker', name: '東軍用弾薬庫', x: 198, z: 54, w: 9.6, d: 8.0 },
        { variant: 'bunker', name: '東最果て軍事基地', x: 320, z: -22, w: 11.0, d: 8.6 },

        // West Military & Wilderness District (~155m - 330m)
        { variant: 'cabin', name: '西郊外の農家', x: -158, z: -30, w: 8.8, d: 7.2 },
        { variant: 'clinic', name: '西野戦救護所', x: -158, z: 32, w: 9.8, d: 7.8 },
        { variant: 'bunker', name: '西軍用バンカーA', x: -198, z: -54, w: 9.6, d: 8.0 },
        { variant: 'bunker', name: '西軍用バンカーB', x: -198, z: 54, w: 9.6, d: 8.0 },
        { variant: 'garage', name: '西車両整備バンカー', x: -315, z: 24, w: 10.8, d: 8.4 },

        // Four Corner Deep-Wilderness High-Value Outposts (~220m - 360m!)
        { variant: 'bunker', name: '北東・秘密武器庫', x: 195, z: -195, w: 10.2, d: 8.2 },
        { variant: 'cabin', name: '北東・湖畔の山荘', x: 295, z: -265, w: 9.0, d: 7.4 },
        { variant: 'bunker', name: '北西・森林軍用砦', x: -195, z: -195, w: 10.2, d: 8.2 },
        { variant: 'clinic', name: '北西・隔離研究施設', x: -290, z: -270, w: 10.4, d: 8.2 },
        { variant: 'garage', name: '南東・大型物流倉庫', x: 195, z: 195, w: 10.8, d: 8.4 },
        { variant: 'bunker', name: '南東・軍用補給廠', x: 295, z: 280, w: 10.4, d: 8.2 },
        { variant: 'shop', name: '南西・廃モール別館', x: -195, z: 195, w: 10.6, d: 8.2 },
        { variant: 'bunker', name: '南西・重武装バンカー', x: -295, z: 285, w: 10.6, d: 8.4 },
      ];

      const furnitureLayouts = {
        cabin: [
          { kind: 'shelf', rx: -0.34, rz: -0.34, rot: 0 },
          { kind: 'crate_box', rx: 0.32, rz: -0.34, rot: 0 },
          { kind: 'med_cabinet', rx: -0.36, rz: 0.14, rot: Math.PI / 2 },
          { kind: 'shelf', rx: 0.36, rz: 0.14, rot: -Math.PI / 2 },
        ],
        clinic: [
          { kind: 'med_cabinet', rx: -0.34, rz: -0.34, rot: 0 },
          { kind: 'med_cabinet', rx: 0.0, rz: -0.34, rot: 0 },
          { kind: 'shelf', rx: 0.34, rz: -0.34, rot: 0 },
          { kind: 'crate_box', rx: -0.36, rz: 0.15, rot: Math.PI / 2 },
        ],
        garage: [
          { kind: 'tool_cabinet', rx: -0.34, rz: -0.34, rot: 0 },
          { kind: 'tool_cabinet', rx: 0.34, rz: -0.34, rot: 0 },
          { kind: 'crate_box', rx: -0.36, rz: 0.16, rot: Math.PI / 2 },
          { kind: 'shelf', rx: 0.36, rz: 0.16, rot: -Math.PI / 2 },
        ],
        shop: [
          { kind: 'shelf', rx: -0.34, rz: -0.34, rot: 0 },
          { kind: 'shelf', rx: 0.0, rz: -0.34, rot: 0 },
          { kind: 'shelf', rx: 0.34, rz: -0.34, rot: 0 },
          { kind: 'crate_box', rx: -0.36, rz: 0.14, rot: Math.PI / 2 },
          { kind: 'med_cabinet', rx: 0.36, rz: 0.14, rot: -Math.PI / 2 },
        ],
        bunker: [
          { kind: 'weapon_locker', rx: -0.34, rz: -0.34, rot: 0 },
          { kind: 'weapon_locker', rx: 0.34, rz: -0.34, rot: 0 },
          { kind: 'crate_box', rx: 0.0, rz: -0.34, rot: 0 },
          { kind: 'tool_cabinet', rx: -0.36, rz: 0.14, rot: Math.PI / 2 },
          { kind: 'med_cabinet', rx: 0.36, rz: 0.14, rot: -Math.PI / 2 },
        ],
      };

      let fSeq = 1;
      specs.forEach((sp, idx) => {
        const wallH = sp.variant === 'bunker' ? 3.2 : 3.0;
        const mesh = G.Voxels.createWildHouseMesh(sp.variant, sp.w, sp.d, wallH);
        mesh.position.set(sp.x, 0, sp.z);
        this.scene.add(mesh);

        const wh = {
          id: 'wh_' + (idx + 1),
          name: sp.name,
          variant: sp.variant,
          x: sp.x,
          z: sp.z,
          w: sp.w,
          d: sp.d,
          hw: sp.w / 2,
          hd: sp.d / 2,
          doorW: 2.0,
          mesh,
        };
        this.wildHouses.push(wh);

        const layout = furnitureLayouts[sp.variant] || furnitureLayouts.cabin;
        layout.forEach((fl) => {
          const fx = sp.x + fl.rx * sp.w;
          const fz = sp.z + fl.rz * sp.d;
          const fMesh = G.Voxels.createFurnitureMesh(fl.kind);
          fMesh.position.set(fx, 0.16, fz);
          fMesh.rotation.y = fl.rot;
          this.scene.add(fMesh);
          this.furniture.push({
            id: 'furn_' + fSeq++,
            houseId: wh.id,
            houseName: wh.name,
            kind: fl.kind,
            name: (G.FURNITURE_TYPES[fl.kind] && G.FURNITURE_TYPES[fl.kind].name) || '収納家具',
            x: fx,
            z: fz,
            radius: 0.72,
            looted: false,
            mesh: fMesh,
          });
        });
      });
    }

    isPointInsideWildHouse(x, z) {
      for (let i = 0; i < this.wildHouses.length; i++) {
        const wh = this.wildHouses[i];
        if (Math.abs(x - wh.x) < wh.hw - 0.35 && Math.abs(z - wh.z) < wh.hd - 0.35) {
          return wh;
        }
      }
      return null;
    }

    buildHouse(levelIndex) {
      if (this.houseGroup) {
        this.scene.remove(this.houseGroup);
      }
      const safeIdx = Math.max(0, Math.min(G.HOUSE_LEVELS.length - 1, levelIndex || 0));
      this.houseLevelIndex = safeIdx;
      const def = G.HOUSE_LEVELS[safeIdx];
      this.houseGroup = G.Voxels.createHouseMesh(def);
      this.scene.add(this.houseGroup);

      this.houseBounds = {
        hw: def.width / 2,
        hd: def.depth / 2,
        doorW: 2.0,
      };

      const clearRadius = Math.max(def.width, def.depth) / 2 + 2.6;
      this.resources = this.resources.filter((r) => {
        if (Math.hypot(r.x, r.z) < clearRadius) {
          this.scene.remove(r.mesh);
          return false;
        }
        return true;
      });
      // Remove any old walls overlapping the newly expanded house footprint
      for (let i = this.structures.length - 1; i >= 0; i--) {
        const s = this.structures[i];
        if (
          Math.abs(s.x) < this.houseBounds.hw + 1.2 &&
          Math.abs(s.z) < this.houseBounds.hd + 1.2
        ) {
          this.removeStructure(s);
        }
      }
    }

    setHouseRoofHidden(hidden) {
      this.houseInside = !!hidden;
      if (!this.houseGroup) return;
      this.houseGroup.userData.roofGroup.visible = this.viewMode === 'fps' ? true : !this.houseInside;
    }

    setViewMode(mode) {
      this.viewMode = mode === 'fps' ? 'fps' : 'topdown';
      const isFps = this.viewMode === 'fps';
      this.camera.fov = isFps ? 72 : 42;
      this.camera.near = isFps ? 0.08 : 0.4;
      this.camera.far = 155;
      this.camera.updateProjectionMatrix();
      if (this.fpsRig) {
        this.fpsRig.visible = isFps;
      }
      if (this.houseGroup) {
        this.houseGroup.userData.roofGroup.visible = isFps ? true : !this.houseInside;
      }
    }

    isPlayerBehindHouse(playerPos) {
      if (!this.houseGroup || this.houseInside) return false;
      const b = this.houseBounds;
      // 1) Generous north/behind-house zone (camera looks from +Z toward -Z, scales with castle size!)
      const inNorthZone =
        playerPos.z < -b.hd + 0.65 &&
        playerPos.z > -b.hd - 11.5 &&
        Math.abs(playerPos.x) < b.hw + 4.5;
      if (inNorthZone) return true;

      // 2) Exact line-of-sight occlusion ray from camera to player torso
      const occ = this.houseGroup.userData.occluderMeshes;
      if (occ && occ.length > 0) {
        const targetPt = new THREE.Vector3(playerPos.x, 1.0, playerPos.z);
        const dir = targetPt.clone().sub(this.camera.position);
        const dist = dir.length();
        if (dist > 0.1) {
          dir.divideScalar(dist);
          this.occludeRaycaster.set(this.camera.position, dir);
          this.occludeRaycaster.far = dist - 0.35;
          const hits = this.occludeRaycaster.intersectObjects(occ, false);
          if (hits.length > 0) return true;
        }
      }
      return false;
    }

    updateHouseTransparency(dt, playerPos) {
      if (!this.houseGroup) return;
      const ud = this.houseGroup.userData;
      const isFps = this.viewMode === 'fps';
      this.houseBehind = isFps ? false : this.isPlayerBehindHouse(playerPos);

      const targetFade = this.houseBehind ? 1.0 : 0.0;
      this.houseFade += (targetFade - this.houseFade) * Math.min(1, dt * 11);
      if (Math.abs(this.houseFade - targetFade) < 0.005) {
        this.houseFade = targetFade;
      }

      const fade = this.houseFade;
      const roofAlpha = 1.0 - fade * 0.89; // Fades to 0.11 so zombies & player behind house are crystal clear!
      const shellAlpha = 1.0 - fade * 0.76; // Fades to 0.24 while keeping silhouette readable!

      // Roof visibility: in FPS keep roof solid; in Top-Down hide when inside, fade when behind
      ud.roofGroup.visible = isFps ? true : !this.houseInside;

      const applyMatFade = (mats, alpha) => {
        if (!mats) return;
        const isTrans = alpha < 0.99;
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (m.transparent !== isTrans) {
            m.transparent = isTrans;
            m.depthWrite = !isTrans;
            m.needsUpdate = true;
          }
          m.opacity = alpha;
        }
      };

      applyMatFade(ud.roofMaterials, roofAlpha);
      applyMatFade(ud.shellMaterials, shellAlpha);

      // Pulse interior station floor markers when player is inside house (Chest / Bath / Workbench)
      if (ud.chestMarkerMat && ud.benchMarkerMat) {
        if (this.houseInside) {
          const dc = Math.hypot(playerPos.x - ud.chestPos.x, playerPos.z - ud.chestPos.z);
          const db = Math.hypot(playerPos.x - ud.benchPos.x, playerPos.z - ud.benchPos.z);
          const dBath = ud.bathPos ? Math.hypot(playerPos.x - ud.bathPos.x, playerPos.z - ud.bathPos.z) : 99;
          const pulse = 0.5 + 0.5 * Math.sin(this.lightTime * 4.5);
          const nearChest = dc < 2.8 && dc <= db && dc <= dBath;
          const nearBath = dBath < 2.8 && dBath < dc && dBath <= db;
          const nearBench = db < 2.8 && db < dc && db < dBath;

          ud.chestMarkerMat.opacity = nearChest ? 0.55 + pulse * 0.28 : 0.24;
          ud.chestMarkerMat.emissiveIntensity = nearChest ? 1.35 + pulse * 0.65 : 0.55;

          ud.benchMarkerMat.opacity = nearBench ? 0.58 + pulse * 0.28 : 0.28;
          ud.benchMarkerMat.emissiveIntensity = nearBench ? 1.55 + pulse * 0.75 : 0.7;

          if (ud.bathMarkerMat) {
            ud.bathMarkerMat.opacity = nearBath ? 0.6 + pulse * 0.28 : 0.26;
            ud.bathMarkerMat.emissiveIntensity = nearBath ? 1.6 + pulse * 0.75 : 0.65;
          }
        } else {
          ud.chestMarkerMat.opacity = 0.12;
          ud.chestMarkerMat.emissiveIntensity = 0.2;
          ud.benchMarkerMat.opacity = 0.12;
          ud.benchMarkerMat.emissiveIntensity = 0.2;
          if (ud.bathMarkerMat) {
            ud.bathMarkerMat.opacity = 0.12;
            ud.bathMarkerMat.emissiveIntensity = 0.2;
          }
        }
      }
    }

    isPointInsideHouse(x, z) {
      const b = this.houseBounds;
      return Math.abs(x) < b.hw - 0.35 && Math.abs(z) < b.hd - 0.35;
    }

    getChestWorldPos() {
      if (!this.houseGroup) return new THREE.Vector3(-2, 0, -1.5);
      return this.houseGroup.userData.chestPos.clone();
    }

    getBenchWorldPos() {
      if (!this.houseGroup) return new THREE.Vector3(2, 0, -1.5);
      return this.houseGroup.userData.benchPos.clone();
    }

    getBathWorldPos() {
      if (!this.houseGroup || !this.houseGroup.userData.bathPos) return new THREE.Vector3(0, 0, -1.5);
      return this.houseGroup.userData.bathPos.clone();
    }

    spawnProps() {
      // Base perimeter props + Distant Expedition Outposts (North, South, East, West military camps!)
      const placements = [
        // Near base (with explosive red fuel barrels!)
        { kind: 'truck', x: -15, z: 7, rot: 0.1, r: 2.1 },
        { kind: 'truck', x: 16, z: -13, rot: 1.55, r: 2.1 },
        { kind: 'concrete', x: -10, z: 10, rot: 0, r: 1.1 },
        { kind: 'concrete', x: 11, z: 10, rot: 0, r: 1.1 },
        { kind: 'concrete', x: -11, z: -10, rot: 0, r: 1.1 },
        { kind: 'concrete', x: 11, z: -10, rot: 0, r: 1.1 },
        { kind: 'red_barrel', x: -13, z: -5, rot: 0, r: 0.6 },
        { kind: 'red_barrel', x: 13, z: 5, rot: 0, r: 0.6 },
        { kind: 'red_barrel', x: 0, z: 17, rot: 0, r: 0.6 },
        { kind: 'red_barrel', x: 0, z: -17, rot: 0, r: 0.6 },
        { kind: 'blue_barrel', x: -8, z: -14, rot: 0, r: 0.6 },
        { kind: 'blue_barrel', x: 14, z: -6, rot: 0, r: 0.6 },
        { kind: 'crate', x: -14, z: 13, rot: 0.2, r: 0.8 },
        { kind: 'crate', x: 15, z: 12, rot: -0.15, r: 0.8 },
        { kind: 'crate', x: 8, z: -15, rot: 0.1, r: 0.8 },
        // Far Military Expedition Outposts (~70-100m away)
        { kind: 'truck', x: -78, z: -42, rot: 0.4, r: 2.1 },
        { kind: 'crate', x: -73, z: -38, rot: 0.1, r: 0.8 },
        { kind: 'red_barrel', x: -82, z: -45, rot: 0, r: 0.6 },
        { kind: 'truck', x: 84, z: 52, rot: 1.9, r: 2.1 },
        { kind: 'crate', x: 79, z: 48, rot: -0.2, r: 0.8 },
        { kind: 'red_barrel', x: 88, z: 56, rot: 0, r: 0.6 },
        { kind: 'truck', x: 68, z: -82, rot: -0.6, r: 2.1 },
        { kind: 'crate', x: 64, z: -76, rot: 0.3, r: 0.8 },
        { kind: 'red_barrel', x: 73, z: -85, rot: 0, r: 0.6 },
        { kind: 'truck', x: -72, z: 86, rot: 2.2, r: 2.1 },
        { kind: 'crate', x: -67, z: 81, rot: 0.1, r: 0.8 },
        { kind: 'red_barrel', x: -77, z: 89, rot: 0, r: 0.6 },
      ];
      placements.forEach((p) => {
        const mesh = G.Voxels.createPropMesh(p.kind);
        mesh.position.set(p.x, 0, p.z);
        mesh.rotation.y = p.rot;
        this.scene.add(mesh);
        if (p.kind === 'concrete') {
          this.resources.push({
            type: 'rock',
            hasOre: false,
            x: p.x,
            z: p.z,
            radius: p.r,
            hp: 45,
            maxHp: 45,
            mesh,
            shake: 0,
          });
        } else {
          this.props.push({
            id: Math.random().toString(36).slice(2),
            kind: p.kind,
            x: p.x,
            z: p.z,
            radius: p.r,
            explosive: p.kind === 'red_barrel',
            mesh,
          });
        }
      });
    }

    spawnInitialResources() {
      this.spawnResourceNodes(560, 360);
    }

    spawnResourceNodes(targetTrees, targetRocks) {
      let currentTrees = this.resources.filter((r) => r.type === 'tree').length;
      let currentRocks = this.resources.filter((r) => r.type === 'rock').length;

      const tryPlace = (type) => {
        for (let attempt = 0; attempt < 32; attempt++) {
          const angle = Math.random() * Math.PI * 2;
          // Distribute nicely across the entire 900x900m map (bias slightly so both near & far have plenty!)
          const rNorm = Math.random() < 0.22 ? Math.random() * 0.25 : Math.sqrt(Math.random());
          const dist = 12.5 + rNorm * (this.halfWorld - 16);
          const x = Math.cos(angle) * dist;
          const z = Math.sin(angle) * dist;
          // Keep main highways & ring roads clear!
          if (Math.abs(x) < 4.5 || Math.abs(z) < 4.5) continue;
          if (Math.abs(Math.abs(x) - 175) < 4.5 && Math.abs(z) < 182) continue;
          if (Math.abs(Math.abs(z) - 175) < 4.5 && Math.abs(x) < 182) continue;

          // Keep wild houses & their yards clear!
          let blocked = false;
          for (let wi = 0; wi < this.wildHouses.length; wi++) {
            const wh = this.wildHouses[wi];
            if (Math.abs(x - wh.x) < wh.hw + 3.2 && Math.abs(z - wh.z) < wh.hd + 3.8) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;
          for (let ri = 0; ri < this.resources.length; ri++) {
            const r = this.resources[ri];
            if (Math.abs(r.x - x) < 3.0 && Math.abs(r.z - z) < 3.0) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;
          for (const p of this.props) {
            if (Math.hypot(p.x - x, p.z - z) < p.radius + 2.2) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;
          for (const s of this.structures) {
            if (Math.hypot(s.x - x, s.z - z) < 2.6) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;

          if (type === 'tree') {
            const scale = 0.88 + Math.random() * 0.36;
            const mesh = G.Voxels.createTreeMesh(scale);
            mesh.position.set(x, 0, z);
            mesh.rotation.y = Math.random() * Math.PI * 2;
            mesh.visible = Math.hypot(x, z) < 78;
            this.scene.add(mesh);
            this.resources.push({
              type: 'tree',
              x,
              z,
              radius: 1.05 * scale,
              hp: 40,
              maxHp: 40,
              mesh,
              shake: 0,
            });
          } else {
            // Farther expedition zones have much richer rare ores (iron, sulfur & electronic crystals!)
            const distFromBase = Math.hypot(x, z);
            const oRoll = Math.random();
            let oreKind = 'none';
            if (distFromBase > 140) {
              oreKind = oRoll < 0.14 ? 'none' : oRoll < 0.42 ? 'iron' : oRoll < 0.72 ? 'sulfur' : 'crystal';
            } else if (distFromBase > 65) {
              oreKind = oRoll < 0.22 ? 'none' : oRoll < 0.48 ? 'iron' : oRoll < 0.75 ? 'sulfur' : 'crystal';
            } else {
              oreKind = oRoll < 0.40 ? 'none' : oRoll < 0.70 ? 'iron' : oRoll < 0.88 ? 'sulfur' : 'crystal';
            }
            const mesh = G.Voxels.createRockMesh(oreKind);
            mesh.position.set(x, 0, z);
            mesh.rotation.y = Math.random() * Math.PI * 2;
            mesh.visible = Math.hypot(x, z) < 78;
            this.scene.add(mesh);
            const rockHp = oreKind === 'crystal' ? 68 : oreKind === 'none' ? 44 : 56;
            this.resources.push({
              type: 'rock',
              oreKind,
              hasOre: oreKind !== 'none',
              x,
              z,
              radius: 1.15,
              hp: rockHp,
              maxHp: rockHp,
              mesh,
              shake: 0,
            });
          }
          return true;
        }
        return false;
      };

      while (currentTrees < targetTrees) {
        if (!tryPlace('tree')) break;
        currentTrees++;
      }
      while (currentRocks < targetRocks) {
        if (!tryPlace('rock')) break;
        currentRocks++;
      }
    }

    // --- Structure Placement Preview ---
    updatePlacementGhost(buildType, x, z, rotY, valid) {
      if (!buildType) {
        this.ghostGroup.visible = false;
        return;
      }
      if (this.ghostType !== buildType) {
        while (this.ghostGroup.children.length > 0) {
          this.ghostGroup.remove(this.ghostGroup.children[0]);
        }
        this.ghostMesh = G.Voxels.createStructureMesh(buildType);
        this.ghostGroup.add(this.ghostMesh);
        this.ghostType = buildType;
      }
      const mat = valid ? this.ghostMatValid : this.ghostMatInvalid;
      this.ghostMesh.traverse((child) => {
        if (child.isMesh) {
          child.material = mat;
          child.castShadow = false;
        }
      });
      this.ghostGroup.position.set(x, 0.02, z);
      this.ghostGroup.rotation.y = rotY;
      this.ghostGroup.visible = true;
    }

    canPlaceStructure(x, z, buildType) {
      const b = this.houseBounds;
      const pad = buildType === 'watchtower' ? 3.2 : 1.4;
      if (Math.abs(x) < b.hw + pad && Math.abs(z) < b.hd + pad) return false;
      if (Math.abs(x) > this.halfWorld - 3 || Math.abs(z) > this.halfWorld - 3) return false;
      const minStructDist = buildType === 'watchtower' ? 3.4 : 1.65;
      for (const s of this.structures) {
        const req = s.isWatchtower ? Math.max(minStructDist, 3.2) : minStructDist;
        if (Math.hypot(s.x - x, s.z - z) < req) return false;
      }
      for (const r of this.resources) {
        if (Math.hypot(r.x - x, r.z - z) < r.radius + (buildType === 'watchtower' ? 2.2 : 0.9)) return false;
      }
      for (const p of this.props) {
        if (Math.hypot(p.x - x, p.z - z) < p.radius + (buildType === 'watchtower' ? 2.2 : 0.9)) return false;
      }
      for (const wh of this.wildHouses) {
        if (Math.abs(x - wh.x) < wh.hw + pad && Math.abs(z - wh.z) < wh.hd + pad) return false;
      }
      return true;
    }

    placeStructure(itemId, x, z, rotY, wallLevel) {
      const def = G.ITEMS[itemId];
      if (!def || !def.buildType) return null;
      const wallDef =
        wallLevel && G.WALL_LEVELS && G.WALL_LEVELS[wallLevel - 1]
          ? G.WALL_LEVELS[wallLevel - 1]
          : null;
      const mesh = G.Voxels.createStructureMesh(def.buildType, wallDef);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = rotY;
      this.scene.add(mesh);

      const isWall =
        def.buildType === 'wood_wall' ||
        def.buildType === 'stone_wall' ||
        def.buildType === 'steel_wall' ||
        def.buildType === 'window_wall' ||
        def.buildType === 'gate';
      const isWatchtower = def.buildType === 'watchtower';
      const isSearchlight = def.buildType === 'searchlight';
      const isDecoy = def.buildType === 'decoy_trap';
      const isTrap =
        def.buildType === 'spike_trap' ||
        def.buildType === 'bear_trap' ||
        def.buildType === 'landmine' ||
        def.buildType === 'barbed_wire' ||
        def.buildType === 'shock_trap' ||
        def.buildType === 'flame_trap';
      const maxHp = wallDef ? wallDef.maxHp : def.maxHp;
      const struct = {
        id: Math.random().toString(36).slice(2),
        itemId,
        type: def.buildType,
        wallLevel: wallDef ? wallDef.level : 0,
        isWall,
        isWindowWall: def.buildType === 'window_wall',
        isGate: def.buildType === 'gate',
        isWatchtower,
        isSearchlight,
        isDecoy,
        isTrap,
        isTurret: def.buildType === 'turret',
        x,
        z,
        rotY,
        radius: isWatchtower ? 2.45 : isWall ? 1.05 : def.buildType === 'turret' || isSearchlight || isDecoy ? 0.85 : 0.95,
        hp: maxHp,
        maxHp: maxHp,
        cooldown: 0,
        mesh,
      };
      this.structures.push(struct);
      return struct;
    }

    removeStructure(struct) {
      const idx = this.structures.indexOf(struct);
      if (idx !== -1) {
        this.structures.splice(idx, 1);
      }
      this.scene.remove(struct.mesh);
    }

    // --- Auto-build Perimeter Walls / Castle Ramparts (Lv.1 -> Lv.100) all around the House ---
    buildPerimeterWalls(itemId, wallLevel) {
      const effLv = Math.max(1, Math.min(G.MAX_UPGRADE_LEVEL || 100, wallLevel || (itemId === 'stone_wall' ? 20 : 1)));
      const useItemId = itemId || (effLv >= 20 ? 'stone_wall' : 'wood_wall');
      const def = G.ITEMS[useItemId];
      if (!def || !def.buildType) return 0;

      // Remove existing auto-placed perimeter walls so upgrading or repairing is always seamless
      for (let i = this.structures.length - 1; i >= 0; i--) {
        if (this.structures[i].isPerimeter) {
          this.removeStructure(this.structures[i]);
        }
      }

      const b = this.houseBounds;
      const ringX = b.hw + 2.95;
      const ringZ = b.hd + 2.95;
      const segLen = 2.15;

      const slots = [];

      const countX = Math.max(4, Math.round((ringX * 2) / segLen));
      for (let i = 0; i <= countX; i++) {
        const t = i / countX;
        const x = -ringX + t * (ringX * 2);
        // North side (full closed line)
        slots.push({ x, z: -ringZ, rotY: 0 });
        // South side (leave central entrance gap |x| < 1.65 so player can walk in/out freely!)
        if (Math.abs(x) >= 1.65) {
          slots.push({ x, z: ringZ, rotY: 0 });
        }
      }

      const sideSpanZ = Math.max(2.0, ringZ * 2 - 2.1);
      const countZ = Math.max(3, Math.round(sideSpanZ / segLen));
      for (let i = 0; i <= countZ; i++) {
        const t = countZ === 0 ? 0.5 : i / countZ;
        const z = -(ringZ - 1.05) + t * sideSpanZ;
        slots.push({ x: -ringX, z, rotY: Math.PI / 2 });
        slots.push({ x: ringX, z, rotY: Math.PI / 2 });
      }

      const wallDef = G.WALL_LEVELS[effLv - 1];
      let placedCount = 0;
      for (const sl of slots) {
        for (let ri = this.resources.length - 1; ri >= 0; ri--) {
          const r = this.resources[ri];
          if (Math.hypot(r.x - sl.x, r.z - sl.z) < r.radius + 1.0) {
            this.scene.remove(r.mesh);
            this.resources.splice(ri, 1);
          }
        }
        for (let si = this.structures.length - 1; si >= 0; si--) {
          const st = this.structures[si];
          if (st.isWall && Math.hypot(st.x - sl.x, st.z - sl.z) < 1.35) {
            this.removeStructure(st);
          }
        }

        const st = this.placeStructure(useItemId, sl.x, sl.z, sl.rotY, effLv);
        if (st) {
          st.isPerimeter = true;
          placedCount++;
          this.spawnParticles(
            sl.x,
            0.75,
            sl.z,
            wallDef ? wallDef.accentColor : 0xc99b63,
            3,
            2.4,
            0.16
          );
        }
      }

      return placedCount;
    }

    // --- Collision Resolution ---
    resolveEntityCollision(entity, radius, isPlayer) {
      entity.x = Math.max(-this.halfWorld, Math.min(this.halfWorld, entity.x));
      entity.z = Math.max(-this.halfWorld, Math.min(this.halfWorld, entity.z));

      const b = this.houseBounds;
      const wallT = 0.52;
      const doorHalf = b.doorW / 2 - 0.15;

      if (!isPlayer) {
        const ex = b.hw + radius;
        const ez = b.hd + radius;
        if (Math.abs(entity.x) < ex && Math.abs(entity.z) < ez) {
          const dx = ex - Math.abs(entity.x);
          const dz = ez - Math.abs(entity.z);
          if (dx < dz) {
            entity.x = entity.x >= 0 ? ex : -ex;
          } else {
            entity.z = entity.z >= 0 ? ez : -ez;
          }
        }
      } else {
        const resolveAABB = (cx, cz, hx, hz) => {
          const dx = entity.x - cx;
          const dz = entity.z - cz;
          const px = hx + radius - Math.abs(dx);
          const pz = hz + radius - Math.abs(dz);
          if (px > 0 && pz > 0) {
            if (px < pz) {
              entity.x += dx >= 0 ? px : -px;
            } else {
              entity.z += dz >= 0 ? pz : -pz;
            }
          }
        };
        resolveAABB(0, -b.hd + wallT / 2, b.hw, wallT / 2);
        resolveAABB(-b.hw + wallT / 2, 0, wallT / 2, b.hd);
        resolveAABB(b.hw - wallT / 2, 0, wallT / 2, b.hd);
        const sideW = (b.hw * 2 - doorHalf * 2) / 2;
        if (sideW > 0.1) {
          resolveAABB(-(b.hw - sideW / 2), b.hd - wallT / 2, sideW / 2, wallT / 2);
          resolveAABB(b.hw - sideW / 2, b.hd - wallT / 2, sideW / 2, wallT / 2);
        }
        const cp = this.getChestWorldPos();
        resolveAABB(cp.x, cp.z, 0.85, 0.55);
        const bp = this.getBenchWorldPos();
        resolveAABB(bp.x, bp.z, 0.9, 0.58);
        const bathP = this.getBathWorldPos();
        resolveAABB(bathP.x, bathP.z, 0.95, 0.58);
      }

      // Fast Wild House walls + Interior Furniture collisions (only checks houses within 16m!)
      for (let wi = 0; wi < this.wildHouses.length; wi++) {
        const wh = this.wildHouses[wi];
        if (Math.abs(entity.x - wh.x) > wh.hw + 3.0 || Math.abs(entity.z - wh.z) > wh.hd + 3.0) continue;
        const wT = 0.44;
        const dHalf = wh.doorW / 2 - 0.12;
        const pushWh = (cx, cz, hx, hz) => {
          const dx = entity.x - cx;
          const dz = entity.z - cz;
          const px = hx + radius - Math.abs(dx);
          const pz = hz + radius - Math.abs(dz);
          if (px > 0 && pz > 0) {
            if (px < pz) entity.x += dx >= 0 ? px : -px;
            else entity.z += dz >= 0 ? pz : -pz;
          }
        };
        pushWh(wh.x, wh.z - wh.hd + wT / 2, wh.hw, wT / 2); // North
        pushWh(wh.x - wh.hw + wT / 2, wh.z, wT / 2, wh.hd); // West
        pushWh(wh.x + wh.hw - wT / 2, wh.z, wT / 2, wh.hd); // East
        const sW = (wh.hw * 2 - dHalf * 2) / 2;
        if (sW > 0.1) {
          pushWh(wh.x - (wh.hw - sW / 2), wh.z + wh.hd - wT / 2, sW / 2, wT / 2);
          pushWh(wh.x + (wh.hw - sW / 2), wh.z + wh.hd - wT / 2, sW / 2, wT / 2);
        }
      }

      for (let fi = 0; fi < this.furniture.length; fi++) {
        const fn = this.furniture[fi];
        if (Math.abs(entity.x - fn.x) > 2.2 || Math.abs(entity.z - fn.z) > 2.2) continue;
        const dx = entity.x - fn.x;
        const dz = entity.z - fn.z;
        const dist = Math.hypot(dx, dz);
        const minD = radius + fn.radius;
        if (dist < minD && dist > 0.0001) {
          const push = minD - dist;
          entity.x += (dx / dist) * push;
          entity.z += (dz / dist) * push;
        }
      }

      for (let ri = 0; ri < this.resources.length; ri++) {
        const r = this.resources[ri];
        if (Math.abs(entity.x - r.x) > 3.2 || Math.abs(entity.z - r.z) > 3.2) continue;
        const dx = entity.x - r.x;
        const dz = entity.z - r.z;
        const dist = Math.hypot(dx, dz);
        const minD = radius + r.radius * 0.72;
        if (dist < minD && dist > 0.0001) {
          const push = minD - dist;
          entity.x += (dx / dist) * push;
          entity.z += (dz / dist) * push;
        }
      }

      for (let pi = 0; pi < this.props.length; pi++) {
        const p = this.props[pi];
        if (Math.abs(entity.x - p.x) > 4.2 || Math.abs(entity.z - p.z) > 4.2) continue;
        const dx = entity.x - p.x;
        const dz = entity.z - p.z;
        const dist = Math.hypot(dx, dz);
        const minD = radius + p.radius;
        if (dist < minD && dist > 0.0001) {
          const push = minD - dist;
          entity.x += (dx / dist) * push;
          entity.z += (dz / dist) * push;
        }
      }

      let insideAnyTower = false;
      let targetPlayerY = 0;

      for (const s of this.structures) {
        // Gates allow players to walk right through, while blocking zombies!
        if (s.isGate && isPlayer) {
          if (s.mesh && s.mesh.userData.doorLeaf) {
            const dGate = Math.hypot(entity.x - s.x, entity.z - s.z);
            s.mesh.userData.doorLeaf.position.y = dGate < 2.2 ? 1.05 : 0;
          }
          continue;
        }

        // Two-Story Watchtower (1F walk-in firing bunker + Stairs + 2F elevated deck!)
        if (s.isWatchtower) {
          const cosT = Math.cos(s.rotY);
          const sinT = Math.sin(s.rotY);
          const relX = entity.x - s.x;
          const relZ = entity.z - s.z;
          // Local coordinates inside watchtower
          let lx = relX * cosT - relZ * sinT;
          let lz = relX * sinT + relZ * cosT;
          const hw = 2.3;

          if (!isPlayer) {
            // Zombies cannot enter watchtower; collide cleanly with outer walls
            const ex = hw + radius;
            const ez = hw + radius;
            if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
              const px = ex - Math.abs(lx);
              const pz = ez - Math.abs(lz);
              if (px < pz) lx = lx >= 0 ? ex : -ex;
              else lz = lz >= 0 ? ez : -ez;
              entity.x = s.x + lx * cosT + lz * sinT;
              entity.z = s.z - lx * sinT + lz * cosT;
            }
            continue;
          }

          // Player interaction with Watchtower (1F bunker, stairs, and 2F!)
          const curY = entity.y || 0;
          const inFootprint = Math.abs(lx) < hw + radius && Math.abs(lz) < hw + radius;
          if (inFootprint) {
            const onStairs = lx >= 0.78 && lx <= 2.1 && lz >= -1.95 && lz <= 1.78;
            if (curY >= 1.65) {
              // On 2F Deck: keep inside battlements so player doesn't fall off; walk south onto stairs to descend!
              insideAnyTower = true;
              const deckMax = hw - 0.35;
              if (lx < -deckMax) lx = -deckMax;
              if (lx > deckMax) lx = deckMax;
              if (lz < -deckMax) lz = -deckMax;
              if (lz > deckMax) lz = deckMax;
              if (onStairs && lz > -1.35) {
                const frac = Math.max(0, Math.min(1, (1.68 - lz) / 3.25));
                targetPlayerY = frac * 3.0;
              } else {
                targetPlayerY = 3.0;
              }
            } else {
              // On 1F / Ground: walls on N/W/E & S-sides, open south doorway (|lx| < 0.85)
              const tWall = 0.36;
              const pushBox = (cx, cz, bx, bz) => {
                const ddx = lx - cx;
                const ddz = lz - cz;
                const ppx = bx + radius - Math.abs(ddx);
                const ppz = bz + radius - Math.abs(ddz);
                if (ppx > 0 && ppz > 0) {
                  if (ppx < ppz) lx += ddx >= 0 ? ppx : -ppx;
                  else lz += ddz >= 0 ? ppz : -ppz;
                }
              };
              pushBox(0, -hw + tWall / 2, hw, tWall / 2); // North
              pushBox(-hw + tWall / 2, 0, tWall / 2, hw); // West
              pushBox(hw - tWall / 2, 0, tWall / 2, hw); // East
              pushBox(-hw + 0.72, hw - tWall / 2, 0.72, tWall / 2); // South-Left
              pushBox(hw - 0.72, hw - tWall / 2, 0.72, tWall / 2); // South-Right

              if (Math.abs(lx) < hw - 0.25 && Math.abs(lz) < hw - 0.25) {
                insideAnyTower = true;
                if (onStairs) {
                  const frac = Math.max(0, Math.min(1, (1.68 - lz) / 3.25));
                  targetPlayerY = frac * 3.0;
                }
              }
            }
            entity.x = s.x + lx * cosT + lz * sinT;
            entity.z = s.z - lx * sinT + lz * cosT;
          }

          // Auto-hide 2F deck in top-down view when player is inside 1F so 1F bunker is clearly visible!
          if (s.mesh && s.mesh.userData.floor2Group) {
            const playerIn1F =
              inFootprint &&
              Math.abs(lx) < hw - 0.2 &&
              Math.abs(lz) < hw - 0.2 &&
              (entity.y || 0) < 1.6;
            s.mesh.userData.floor2Group.visible = this.viewMode === 'fps' ? true : !playerIn1F;
          }
          continue;
        }

        if (!s.isWall && !s.isTurret && !s.isSearchlight && !s.isDecoy) continue;
        const dx = entity.x - s.x;
        const dz = entity.z - s.z;
        const dist = Math.hypot(dx, dz);
        const minD = radius + s.radius;
        if (dist < minD && dist > 0.0001) {
          const push = minD - dist;
          entity.x += (dx / dist) * push;
          entity.z += (dz / dist) * push;
        }
      }

      if (isPlayer) {
        const nextY = insideAnyTower ? targetPlayerY : 0;
        const curY = entity.y || 0;
        entity.y = Math.abs(nextY - curY) < 0.05 ? nextY : curY + (nextY - curY) * 0.35;
      }
    }

    // --- 2D/Elevation-Aware Raycast against Solid Obstacles (Walls, House, Trucks, Explosive Barrels!) ---
    // Supports shooting OVER walls from Watchtower 2F (shooterY >= 2.0) and THROUGH Window Walls & 1F Watchtower windows!
    raycastObstacle(ox, oz, dx, dz, maxDist, shooterY, isPlayerShot) {
      let best = null;
      let bestT = maxDist;
      const highGround = (shooterY || 0) >= 2.0;

      // Helper: 2D ray vs axis-aligned box [cx-hx, cx+hx] x [cz-hz, cz+hz]
      const intersectAABB = (rx, rz, rdx, rdz, cx, cz, hx, hz) => {
        let tmin = 0.001;
        let tmax = bestT;

        if (Math.abs(rdx) < 1e-6) {
          if (rx < cx - hx || rx > cx + hx) return -1;
        } else {
          let t1 = (cx - hx - rx) / rdx;
          let t2 = (cx + hx - rx) / rdx;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
          }
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
          if (tmin > tmax) return -1;
        }

        if (Math.abs(rdz) < 1e-6) {
          if (rz < cz - hz || rz > cz + hz) return -1;
        } else {
          let t1 = (cz - hz - rz) / rdz;
          let t2 = (cz + hz - rz) / rdz;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
          }
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
          if (tmin > tmax) return -1;
        }
        return tmin > 0.001 && tmin <= bestT ? tmin : -1;
      };

      // 1) House 4 exterior walls (South doorway stays open so player can shoot through doorway!)
      const b = this.houseBounds;
      const wallT = 0.5;
      const doorHalf = b.doorW / 2;
      const sideW = Math.max(0.1, (b.hw * 2 - doorHalf * 2) / 2);
      const houseBoxes = [
        [0, -b.hd + wallT / 2, b.hw, wallT / 2],
        [-b.hw + wallT / 2, 0, wallT / 2, b.hd],
        [b.hw - wallT / 2, 0, wallT / 2, b.hd],
        [-(b.hw - sideW / 2), b.hd - wallT / 2, sideW / 2, wallT / 2],
        [b.hw - sideW / 2, b.hd - wallT / 2, sideW / 2, wallT / 2],
      ];
      for (const [cx, cz, hx, hz] of houseBoxes) {
        const t = intersectAABB(ox, oz, dx, dz, cx, cz, hx, hz);
        if (t > 0 && t < bestT) {
          bestT = t;
          best = { kind: 'house', dist: t, x: ox + dx * t, z: oz + dz * t };
        }
      }

      // 2) Placed Walls (High ground shoots over ground walls! Window Walls let player shots pass right through!)
      if (!highGround) {
        for (const s of this.structures) {
          if (!s.isWall) continue;
          if (s.isWindowWall && isPlayerShot) continue; // One-way firing slit for player!
          const c = Math.cos(s.rotY);
          const sn = Math.sin(s.rotY);
          const relX = ox - s.x;
          const relZ = oz - s.z;
          const lox = relX * c - relZ * sn;
          const loz = relX * sn + relZ * c;
          const ldx = dx * c - dz * sn;
          const ldz = dx * sn + dz * c;
          const t = intersectAABB(lox, loz, ldx, ldz, 0, 0, 1.15, 0.48);
          if (t > 0 && t < bestT) {
            bestT = t;
            best = { kind: 'wall', dist: t, x: ox + dx * t, z: oz + dz * t, struct: s };
          }
        }
      }

      // 3) Wild House Exterior Walls (South doorway open so you can shoot in/out the doorway!)
      for (let wi = 0; wi < this.wildHouses.length; wi++) {
        const wh = this.wildHouses[wi];
        if (Math.abs(ox - wh.x) > maxDist + wh.hw + 2 || Math.abs(oz - wh.z) > maxDist + wh.hd + 2) continue;
        const wT = 0.44;
        const dHalf = wh.doorW / 2;
        const sW = Math.max(0.1, (wh.hw * 2 - dHalf * 2) / 2);
        const whBoxes = [
          [wh.x, wh.z - wh.hd + wT / 2, wh.hw, wT / 2],
          [wh.x - wh.hw + wT / 2, wh.z, wT / 2, wh.hd],
          [wh.x + wh.hw - wT / 2, wh.z, wT / 2, wh.hd],
          [wh.x - (wh.hw - sW / 2), wh.z + wh.hd - wT / 2, sW / 2, wT / 2],
          [wh.x + (wh.hw - sW / 2), wh.z + wh.hd - wT / 2, sW / 2, wT / 2],
        ];
        for (const [cx, cz, hx, hz] of whBoxes) {
          const t = intersectAABB(ox, oz, dx, dz, cx, cz, hx, hz);
          if (t > 0 && t < bestT) {
            bestT = t;
            best = { kind: 'wild_house', dist: t, x: ox + dx * t, z: oz + dz * t };
          }
        }
      }

      // 4) Trees & Rocks (Solid Bullet Collision! Trees stop shots even from 2F; rocks stop ground-level shots!)
      for (let ri = 0; ri < this.resources.length; ri++) {
        const r = this.resources[ri];
        const vx = r.x - ox;
        const vz = r.z - oz;
        if (Math.abs(vx) > bestT + 2.5 || Math.abs(vz) > bestT + 2.5) continue;
        if (highGround && r.type === 'rock') continue;
        const proj = vx * dx + vz * dz;
        if (proj <= 0.15 || proj >= bestT + 1.5) continue;
        const hitR = r.type === 'tree' ? r.radius * 0.54 : r.radius * 0.88;
        const perpSq = (vx * vx + vz * vz) - proj * proj;
        const hitRSq = hitR * hitR;
        if (perpSq <= hitRSq) {
          const tHit = proj - Math.sqrt(Math.max(0, hitRSq - perpSq));
          if (tHit > 0.1 && tHit < bestT) {
            bestT = tHit;
            best = {
              kind: r.type === 'tree' ? 'tree' : 'rock',
              dist: tHit,
              x: ox + dx * tHit,
              z: oz + dz * tHit,
              resource: r,
            };
          }
        }
      }

      // 5) Solid Props (Trucks & Shootable Explosive Red Barrels!)
      for (const pr of this.props) {
        if (pr.kind !== 'truck' && !pr.explosive) continue;
        if (highGround && pr.kind === 'truck') continue;
        const vx = pr.x - ox;
        const vz = pr.z - oz;
        if (Math.abs(vx) > bestT + 3.0 || Math.abs(vz) > bestT + 3.0) continue;
        const proj = vx * dx + vz * dz;
        if (proj > 0.1 && proj < bestT) {
          const perp = Math.abs(vx * dz - vz * dx);
          if (perp < pr.radius * (pr.explosive ? 1.15 : 0.85)) {
            bestT = proj;
            best = {
              kind: pr.explosive ? 'barrel' : 'prop',
              dist: proj,
              x: ox + dx * proj,
              z: oz + dz * proj,
              prop: pr,
            };
          }
        }
      }

      return best;
    }

    // --- Quick Ping 3D Beacon & Noise Ripple Ring ---
    spawnPing(x, z, label, colorHex) {
      const mesh = G.Voxels.createPingMesh(colorHex || 0x4cc9ff);
      mesh.position.set(x, 0, z);
      this.scene.add(mesh);
      const entry = {
        id: Math.random().toString(36).slice(2),
        x,
        z,
        label: label || 'ピン',
        life: 12.0,
        maxLife: 12.0,
        mesh,
      };
      this.pins.push(entry);
      if (this.pins.length > 8) {
        const old = this.pins.shift();
        this.scene.remove(old.mesh);
      }
      return entry;
    }

    spawnNoiseRing(x, z, radius) {
      this.spawnShockwaveRing(x, 0.14, z, 0xdceeff, Math.min(24, radius * 0.55), 0.36);
    }

    // --- VFX: Camera Shake, Shell Casings, Shockwaves, Explosions, Slash Arcs, Decals & Directional Particles ---
    addCameraShake(amount) {
      this.cameraShake = Math.min(1.15, Math.max(this.cameraShake, amount || 0.15));
    }

    triggerFlashLight(x, y, z, color, intensity, duration, distance) {
      this.flashLight.position.set(x, y, z);
      this.flashLight.color.setHex(color || 0xffbe55);
      this.flashLight.distance = distance || 16;
      this.flashBaseIntensity = intensity || 4.0;
      this.flashMaxTimer = duration || 0.09;
      this.flashTimer = this.flashMaxTimer;
      this.flashLight.intensity = this.flashBaseIntensity;
    }

    // Eject spinning brass/red metallic shell casing to the right of the gun!
    spawnShellCasing(x, y, z, yaw, isShotgun) {
      if (this.casings.length > 48) {
        const old = this.casings.shift();
        this.scene.remove(old.mesh);
      }
      const geo = isShotgun
        ? new THREE.BoxGeometry(0.08, 0.08, 0.18)
        : new THREE.BoxGeometry(0.055, 0.055, 0.13);
      const mat = G.Voxels.getMat(isShotgun ? 0xd63b2f : 0xf0c24b, {
        preset: isShotgun ? 'paintedMetal' : 'gold',
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      // Right vector perpendicular to player yaw
      const rx = -Math.cos(yaw);
      const rz = Math.sin(yaw);
      const spd = 2.2 + Math.random() * 1.6;
      const spread = (Math.random() - 0.5) * 1.1;
      this.scene.add(m);
      this.casings.push({
        mesh: m,
        vx: rx * spd + Math.sin(yaw) * spread,
        vy: 2.3 + Math.random() * 1.4,
        vz: rz * spd + Math.cos(yaw) * spread,
        rvx: (Math.random() - 0.5) * 24,
        rvy: (Math.random() - 0.5) * 24,
        rvz: (Math.random() - 0.5) * 24,
        life: 1.8 + Math.random() * 0.7,
        maxLife: 2.5,
      });
    }

    // Expanding glowing shockwave ring (explosions, railgun blasts, zombie kills)
    spawnShockwaveRing(x, y, z, color, maxRadius, duration) {
      const geo = new THREE.RingGeometry(0.65, 1.0, 24);
      const mat = new THREE.MeshStandardMaterial({
        color: color || 0xff9d3b,
        emissive: color || 0xff8c29,
        emissiveIntensity: 3.4,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        roughness: 0.2,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y || 0.12, z);
      mesh.scale.set(0.2, 0.2, 1);
      this.scene.add(mesh);
      const life = duration || 0.34;
      this.shockwaves.push({
        mesh,
        kind: 'ring',
        maxScale: maxRadius || 4.0,
        life,
        maxLife: life,
      });
    }

    // Expanding volumetric HDR fireball dome for RPG & Grenade explosions!
    spawnExplosionEffect(x, z, radius, isBig) {
      const r = radius || 4.0;
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xfff0a8,
        emissive: 0xff8826,
        emissiveIntensity: 4.5,
        transparent: true,
        opacity: 0.95,
        roughness: 0.2,
      });
      const core = new THREE.Mesh(geo, coreMat);
      core.position.set(x, 0.75, z);
      core.rotation.set(Math.random(), Math.random(), Math.random());
      core.scale.set(0.4, 0.4, 0.4);
      this.scene.add(core);
      this.shockwaves.push({
        mesh: core,
        kind: 'fireball',
        maxScale: isBig ? r * 0.85 : r * 0.68,
        life: isBig ? 0.32 : 0.24,
        maxLife: isBig ? 0.32 : 0.24,
      });

      this.spawnShockwaveRing(x, 0.14, z, 0xff942e, r * 1.12, isBig ? 0.42 : 0.32);
      if (isBig) {
        this.spawnShockwaveRing(x, 0.18, z, 0xffe484, r * 0.72, 0.26);
      }
      // Scorch mark on ground
      this.spawnGroundDecal(x, z, 0x1a1715, isBig ? r * 0.72 : r * 0.58, 0.58, 12.0);
      // Sparks, fire chunks & rising dark smoke
      this.spawnParticles(x, 0.7, z, 0xff7b29, isBig ? 28 : 16, isBig ? 9.0 : 6.2, isBig ? 0.28 : 0.22);
      this.spawnParticles(x, 0.8, z, 0xffe066, isBig ? 18 : 10, isBig ? 7.5 : 5.2, 0.16);
      this.spawnSmokePuff(x, 0.85, z, 0x2b2928, isBig ? 12 : 7, isBig ? 0.65 : 0.45, 3.2);
    }

    // Crisp glowing melee slash arc in front of the player!
    spawnSlashArc(x, z, yaw, range, color) {
      const r = Math.max(1.2, (range || 2.6) * 0.68);
      const geo = new THREE.RingGeometry(r * 0.55, r, 16, 1, -Math.PI * 0.38, Math.PI * 0.76);
      const col = color || 0xdcf4ff;
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 3.0,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        roughness: 0.2,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = yaw - Math.PI / 2;
      mesh.position.set(x, 1.05, z);
      this.scene.add(mesh);
      this.shockwaves.push({
        mesh,
        kind: 'slash',
        maxScale: 1.28,
        life: 0.16,
        maxLife: 0.16,
      });
    }

    // Rising gun smoke / explosion smoke puffs
    spawnSmokePuff(x, y, z, color, count, size, spreadSpeed) {
      const geo = new THREE.BoxGeometry(size || 0.24, size || 0.24, size || 0.24);
      for (let i = 0; i < (count || 3); i++) {
        const mat = new THREE.MeshStandardMaterial({
          color: color || 0xc8cfd6,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          roughness: 0.95,
        });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.3 + Math.random() * 0.7) * (spreadSpeed || 1.2);
        this.scene.add(m);
        this.particles.push({
          mesh: m,
          vx: Math.cos(ang) * spd,
          vy: 1.3 + Math.random() * 1.4,
          vz: Math.sin(ang) * spd,
          gravity: -1.6, // gently floats upward!
          growRate: 2.2,
          fadeMat: mat,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8,
        });
      }
    }

    // Muzzle spark burst + smoke puff on every gunshot
    spawnMuzzleVfx(x, y, z, yaw, color, heavy) {
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const count = heavy ? 8 : 4;
      const geo = new THREE.BoxGeometry(0.09, 0.09, 0.18);
      const mat = new THREE.MeshStandardMaterial({
        color: color || 0xffe484,
        emissive: color || 0xffb838,
        emissiveIntensity: 3.8,
        roughness: 0.2,
      });
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        const spread = (Math.random() - 0.5) * 0.7;
        const spd = (heavy ? 7.5 : 5.2) + Math.random() * 4.0;
        const vx = Math.sin(yaw + spread) * spd;
        const vz = Math.cos(yaw + spread) * spd;
        m.lookAt(x + vx, y, z + vz);
        this.scene.add(m);
        this.particles.push({
          mesh: m,
          vx,
          vy: 0.8 + Math.random() * 1.8,
          vz,
          gravity: 11,
          life: 0.12 + Math.random() * 0.1,
          maxLife: 0.22,
        });
      }
      this.spawnSmokePuff(x + fx * 0.2, y + 0.05, z + fz * 0.2, 0xd8dfe6, heavy ? 3 : 1, heavy ? 0.26 : 0.18, 1.0);
    }

    // Directional hit impact burst (sparks + directional blood/debris spray!)
    spawnDirectionalSpray(x, y, z, dirX, dirZ, color, count, speed, scale, glowing) {
      const geo = new THREE.BoxGeometry(scale || 0.14, scale || 0.14, scale || 0.14);
      const mat = new THREE.MeshStandardMaterial({
        color: color,
        emissive: glowing ? color : 0x000000,
        emissiveIntensity: glowing ? 3.2 : 0,
        roughness: glowing ? 0.2 : 0.45,
      });
      const baseAng = Math.atan2(dirX || 0, dirZ || 1);
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        const ang = baseAng + (Math.random() - 0.5) * 1.15;
        const spd = (0.45 + Math.random() * 0.95) * (speed || 5.2);
        this.scene.add(m);
        this.particles.push({
          mesh: m,
          vx: Math.sin(ang) * spd,
          vy: 1.6 + Math.random() * 3.0,
          vz: Math.cos(ang) * spd,
          gravity: 15,
          life: 0.26 + Math.random() * 0.28,
          maxLife: 0.54,
        });
      }
    }

    // Ground blood splat / explosion scorch voxel decal (fades out cleanly so memory stays tiny)
    spawnGroundDecal(x, z, color, size, opacity, lifeSec) {
      if (this.decals.length > 55) {
        const old = this.decals.shift();
        this.scene.remove(old.mesh);
        old.mesh.geometry.dispose();
        old.mesh.material.dispose();
      }
      const s = size || 0.7;
      const geo = new THREE.PlaneGeometry(s, s * (0.75 + Math.random() * 0.45));
      const mat = new THREE.MeshStandardMaterial({
        color: color || 0x7d1212,
        transparent: true,
        opacity: opacity || 0.65,
        depthWrite: false,
        roughness: 0.55,
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.random() * Math.PI * 2;
      m.position.set(x, 0.035 + Math.random() * 0.015, z);
      this.scene.add(m);
      const life = lifeSec || 8.0;
      this.decals.push({ mesh: m, life, maxLife: life, baseOpacity: opacity || 0.65 });
    }

    // Dynamic traveling flame jet balls for Flamethrower (per-particle wall raycast so flame NEVER clips through walls/house!)
    spawnFlameJet(originX, originZ, y, yaw, maxRange) {
      const geo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
      const baseRange = maxRange || 13;
      for (let i = 0; i < 4; i++) {
        const ang = yaw + (Math.random() - 0.5) * 0.44;
        const dx = Math.sin(ang);
        const dz = Math.cos(ang);
        const obs = this.raycastObstacle(originX, originZ, dx, dz, baseRange);
        const stopDist = obs ? Math.max(0.25, obs.dist - 0.28) : baseRange;
        const startOffset = Math.min(0.85, stopDist * 0.45);
        const travelDist = Math.max(0.08, stopDist - startOffset);

        const col = i === 0 ? 0xfff099 : i < 3 ? 0xff7b29 : 0xe84820;
        const mat = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 3.2,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          roughness: 0.2,
        });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(originX + dx * startOffset, y, originZ + dz * startOffset);
        const life = Math.min(0.32, Math.max(0.06, travelDist / (baseRange * 1.65)));
        const spd = travelDist / Math.max(0.05, life);
        this.scene.add(m);
        this.particles.push({
          mesh: m,
          vx: dx * spd,
          vy: (Math.random() - 0.35) * 1.1,
          vz: dz * spd,
          gravity: -1.8,
          growRate: obs ? 2.1 : 3.2,
          fadeMat: mat,
          life,
          maxLife: life,
        });
        // If blocked by a wall or house, splash fiery impact sparks on the surface!
        if (obs && i === 0) {
          this.spawnDirectionalSpray(obs.x - dx * 0.15, 1.0, obs.z - dz * 0.15, -dx, -dz, 0xff8c29, 3, 2.8, 0.12, true);
        }
      }
    }

    spawnTracer(fromX, fromY, fromZ, toX, toY, toZ, color, thickness, duration) {
      const dx = toX - fromX;
      const dy = toY - fromY;
      const dz = toZ - fromZ;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.05) return;

      const thick = thickness || 0.065;
      const geo = new THREE.BoxGeometry(thick, thick, len);
      const colHex = color || 0xfff4c2;
      const mat = new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: colHex,
        emissiveIntensity: thick > 0.1 ? 4.2 : 3.4,
        transparent: true,
        opacity: 0.95,
        roughness: 0.2,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((fromX + toX) * 0.5, (fromY + toY) * 0.5, (fromZ + toZ) * 0.5);
      mesh.lookAt(toX, toY, toZ);
      this.scene.add(mesh);
      const life = duration || 0.085;
      this.tracers.push({ mesh, life, maxLife: life });
    }

    spawnParticles(x, y, z, color, count, speed, scale) {
      const geo = new THREE.BoxGeometry(scale || 0.16, scale || 0.16, scale || 0.16);
      const isGlowCol = color === 0xff7b29 || color === 0xf0b040 || color === 0xe85a2a || color === 0x55e87a;
      const mat = new THREE.MeshStandardMaterial({
        color: color,
        emissive: isGlowCol ? color : 0x000000,
        emissiveIntensity: isGlowCol ? 2.2 : 0,
        roughness: 0.5,
      });
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.4 + Math.random() * 0.9) * (speed || 4.0);
        this.scene.add(m);
        this.particles.push({
          mesh: m,
          vx: Math.cos(ang) * spd,
          vy: 2.0 + Math.random() * 3.5,
          vz: Math.sin(ang) * spd,
          life: 0.35 + Math.random() * 0.35,
        });
      }
    }

    // --- Day/Night Lighting, Moving Shadows & Camera Update ---
    setNightMode(isNight) {
      this.targetNight = isNight ? 1 : 0;
    }

    setDuskFactor(dusk) {
      this.duskFactor = Math.max(0, Math.min(1, dusk || 0));
    }

    isPointInNightVision(x, z, extraRadius) {
      // During daytime or transition below threshold, everything is visible
      if (this.nightFactor < 0.25) return true;
      const v = this.nightVision;
      const pad = extraRadius || 0.35;
      const dx = x - v.playerX;
      const dz = z - v.playerZ;
      const dist = Math.hypot(dx, dz);

      // 1) Immediate personal awareness radius around player
      if (dist <= v.nearRadius + pad) return true;

      // 2) Inside house visibility when player is indoors
      if (this.houseInside) {
        const b = this.houseBounds;
        if (Math.abs(x) <= b.hw + 0.8 && Math.abs(z) <= b.hd + 0.8) return true;
      }

      // 3) Forward directional FOV cone
      if (dist <= v.range + pad && dist > 0.0001) {
        const cosAng = (dx * v.dirX + dz * v.dirZ) / dist;
        if (cosAng >= v.cosHalf - 0.06) return true;
      }

      // 4) Player-built Searchlight Towers reveal zombies in their beam even outside personal FOV!
      for (let i = 0; i < this.structures.length; i++) {
        const st = this.structures[i];
        if (!st.isSearchlight || st.hp <= 0) continue;
        const sdx = x - st.x;
        const sdz = z - st.z;
        const sdist = Math.hypot(sdx, sdz);
        if (sdist <= 27 + pad && sdist > 0.01) {
          const fx = Math.sin(st.rotY);
          const fz = Math.cos(st.rotY);
          if ((sdx * fx + sdz * fz) / sdist >= 0.82) return true;
        }
      }
      return false;
    }

    updateTitleAtmosphere(dt, nowMs) {
      this.lightTime += dt;
      if (this.fpsRig) this.fpsRig.visible = false;
      if (Math.abs(this.camera.fov - 42) > 0.05) {
        this.camera.fov = 42;
        this.camera.near = 0.4;
        this.camera.updateProjectionMatrix();
      }
      const t = nowMs * 0.00024;
      this.camera.position.set(Math.sin(t) * 5.2, 19.2, 11.8 + Math.cos(t) * 2.2);
      this.camera.lookAt(0, 0.7, 0);
      this.focusTarget.set(0, 0.7, 0);

      this.nightFactor = 0.68;
      this.ambientLight.color.setHex(0x6e8cb5);
      this.ambientLight.intensity = 0.24;
      this.hemiLight.intensity = 0.28;
      this.sunLight.color.setHex(0xa8c8f5);
      this.sunLight.intensity = 0.45;
      // Gently orbiting moonlight casting moving shadows on title diorama!
      const moonAng = this.lightTime * 0.16;
      this.sunLight.position.set(Math.cos(moonAng) * 24, 28, Math.sin(moonAng) * 20);
      this.sunLight.target.position.set(0, 0, 0);
      this.fillLight.intensity = 0.22;

      const bgCol = new THREE.Color(0x070c10);
      this.scene.background = bgCol;
      this.scene.fog.color.copy(bgCol);
      this.scene.fog.near = 26;
      this.scene.fog.far = 62;

      if (this.houseGroup) {
        const ud = this.houseGroup.userData;
        if (ud.baseLights) {
          ud.baseLights.forEach((pt, i) => {
            pt.intensity = 1.9 + Math.sin(this.lightTime * 3.2 + i * 1.7) * 0.14;
          });
        }
        if (ud.baseBulbs) {
          ud.baseBulbs.forEach((bm) => (bm.emissiveIntensity = 2.6));
        }
        if (ud.flagMesh) {
          ud.flagMesh.rotation.y = Math.sin(this.lightTime * 3.0) * 0.14;
        }
      }

      if (this.postfx) {
        const focusDist = this.camera.position.distanceTo(this.focusTarget);
        this.postfx.setParams({
          focusDist,
          focusRange: 14.0,
          maxBlur: 0.0,
          bloomStrength: 0.28,
          bloomThreshold: 1.32,
          exposure: 0.86,
          vignette: 0.36,
          nightMask: 0.0,
        });
      }
    }

    update(dt, playerPos, playerYaw, hasHelmetLight, hasWeaponLight, fpsState) {
      this.lightTime += dt;
      const isFps = !!(fpsState && fpsState.isFps);

      // Smoothly transition Day <-> Night
      this.nightFactor += (this.targetNight - this.nightFactor) * Math.min(1, dt * 1.4);
      const nf = this.nightFactor;

      // Restrained, clear Ambient & Hemisphere light + Warm Orange Sunset Dusk Transition!
      const dusk = this.duskFactor * (1 - nf);
      const dayAmb = new THREE.Color(0xdbe8d6).lerp(new THREE.Color(0xe69a68), dusk * 0.72);
      const nightAmb = new THREE.Color(0x4b6a99);
      this.ambientLight.color.copy(dayAmb).lerp(nightAmb, nf);
      this.ambientLight.intensity = 0.36 - dusk * 0.06 - nf * 0.22;

      this.hemiLight.color.setHex(0xc8e4ff).lerp(new THREE.Color(0xff9c5c), dusk * 0.8).lerp(new THREE.Color(0x4a70b0), nf);
      this.hemiLight.groundColor.setHex(0x364429).lerp(new THREE.Color(0x111a22), nf);
      this.hemiLight.intensity = 0.44 - nf * 0.26;

      // Dynamic Sun / Moon light with golden sunset tint when dusk approaches
      const sunCol = new THREE.Color(0xffecc2)
        .lerp(new THREE.Color(0xff7d38), dusk * 0.85)
        .lerp(new THREE.Color(0x8db6f2), nf);
      this.sunLight.color.copy(sunCol);
      this.sunLight.intensity = 0.88 - dusk * 0.16 - nf * 0.56;

      // Gentle opposing rim/fill light
      this.fillLight.intensity = 0.16 - nf * 0.08;

      // In FPS mode, horizon & sky are visible — render day sky -> sunset orange -> deep night sky!
      const daySky = isFps
        ? new THREE.Color(0x5c8099).lerp(new THREE.Color(0xb85834), dusk * 0.85)
        : new THREE.Color(0x121d14).lerp(new THREE.Color(0x2b1a14), dusk * 0.75);
      const nightSky = new THREE.Color(isFps ? 0x060b14 : 0x05090d);
      const bgCol = daySky.lerp(nightSky, nf);
      this.scene.background = bgCol;
      this.scene.fog.color.copy(bgCol);
      this.scene.fog.near = isFps ? 26 - nf * 10 : 36 - nf * 10;
      this.scene.fog.far = isFps ? 96 - nf * 42 : 84 - nf * 28;

      // Base spotlight poles & interior lamp (toned down for eye comfort)
      if (this.houseGroup) {
        const ud = this.houseGroup.userData;
        if (ud.baseLights) {
          const baseIntensity = 0.16 + nf * 1.25;
          for (let i = 0; i < ud.baseLights.length; i++) {
            const flicker = Math.sin(this.lightTime * 4.1 + i * 2.1) * 0.04 * (0.4 + nf);
            ud.baseLights[i].intensity = baseIntensity + flicker;
          }
        }
        if (ud.baseBulbs) {
          const bulbInt = 1.05 + nf * 1.25;
          for (let i = 0; i < ud.baseBulbs.length; i++) {
            ud.baseBulbs[i].emissiveIntensity = bulbInt;
          }
        }
        if (ud.interiorLight) {
          ud.interiorLight.intensity = 0.62 + Math.sin(this.lightTime * 7.5) * 0.05 + nf * 0.35;
        }
        if (ud.flagMesh) {
          ud.flagMesh.rotation.y = Math.sin(this.lightTime * 3.4) * 0.16;
        }
      }

      // Camera update: First-Person (FPS) vs Top-Down Tactical!
      let shakeX = 0;
      let shakeZ = 0;
      if (this.cameraShake > 0.001) {
        this.cameraShake = Math.max(0, this.cameraShake - dt * 3.8);
        const amp = this.cameraShake * this.cameraShake * 0.85;
        shakeX = (Math.random() - 0.5) * 2 * amp;
        shakeZ = (Math.random() - 0.5) * 2 * amp;
      }

      const playerY = playerPos.y || 0;
      if (isFps) {
        const pitch = fpsState.pitch || 0;
        const walkP = fpsState.walkPhase || 0;
        const bobAmp = fpsState.moving ? (fpsState.isAiming ? 0.018 : 0.042) : 0;
        const bobY = Math.sin(walkP * 2) * bobAmp;
        const bobX = Math.cos(walkP) * bobAmp * 0.6;
        const eyeOffset = fpsState.downed ? 0.55 : 1.58;

        this.camera.position.set(playerPos.x, playerY + eyeOffset + bobY, playerPos.z);
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.y = playerYaw + Math.PI + shakeX * 0.04;
        this.camera.rotation.x = Math.max(-1.28, Math.min(1.28, pitch + shakeZ * 0.04));
        this.camera.rotation.z = shakeX * 0.025;

        // Smooth ADS FOV zoom
        const targetFov = fpsState.isAiming ? (fpsState.zoomFov || 50) : 72;
        if (Math.abs(this.camera.fov - targetFov) > 0.05) {
          this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 14);
          this.camera.updateProjectionMatrix();
        }

        // Update 3D FPS ViewModel (weapon sway, ADS center-sight lock, recoil kick, melee slash, muzzle flash)
        if (this.fpsRig) {
          this.fpsRig.visible = !fpsState.hideHands;
          const targetAds = fpsState.isAiming ? 1.0 : 0.0;
          this.adsBlend += (targetAds - this.adsBlend) * Math.min(1, dt * 15);
          const ab = this.adsBlend;
          const sg = this.fpsRig.userData.swayGroup;
          const rc = fpsState.recoilAmount || 0;
          const sw = fpsState.swingTimer || 0;
          const rel = fpsState.reloadRatio || 0;

          const hipX = 0.27 + bobX * 0.65;
          const hipY = -0.25 + Math.abs(Math.sin(walkP)) * -bobAmp * 0.8;
          const hipZ = -0.46;
          const adsX = 0.0 + bobX * 0.15;
          const adsY = -0.165;
          const adsZ = -0.34;

          const swingProg = sw > 0 ? Math.sin((sw / 0.22) * Math.PI) : 0;
          const reloadDrop = rel > 0 ? Math.sin(rel * Math.PI) * 0.22 : 0;

          sg.position.set(
            hipX + (adsX - hipX) * ab - swingProg * 0.16,
            hipY + (adsY - hipY) * ab - reloadDrop - swingProg * 0.06,
            hipZ + (adsZ - hipZ) * ab + rc * 0.14 - swingProg * 0.18
          );
          sg.rotation.set(
            rc * 0.26 - reloadDrop * 1.4 - swingProg * 0.65,
            swingProg * 0.85,
            -reloadDrop * 0.5 - swingProg * 0.45
          );

          const fmf = this.fpsRig.userData.muzzleFlash;
          if (fmf) {
            fmf.visible = !!fpsState.muzzleVisible;
            if (fpsState.muzzleVisible) {
              fmf.rotation.z = Math.random() * Math.PI;
            }
          }
        }
        this.focusTarget.set(
          playerPos.x + Math.sin(playerYaw) * 8,
          1.4,
          playerPos.z + Math.cos(playerYaw) * 8
        );
      } else {
        if (this.fpsRig) this.fpsRig.visible = false;
        if (Math.abs(this.camera.fov - 42) > 0.05) {
          this.camera.fov = 42;
          this.camera.near = 0.4;
          this.camera.updateProjectionMatrix();
        }
        const targetCamX = playerPos.x + this.camOffset.x;
        const targetCamY = this.camOffset.y + playerY * 0.85;
        const targetCamZ = playerPos.z + this.camOffset.z;
        this.camera.position.x += (targetCamX - this.camera.position.x) * Math.min(1, dt * 8);
        this.camera.position.y += (targetCamY - this.camera.position.y) * Math.min(1, dt * 8);
        this.camera.position.z += (targetCamZ - this.camera.position.z) * Math.min(1, dt * 8);
        const lookX = this.camera.position.x + shakeX;
        const lookZ = this.camera.position.z - this.camOffset.z + shakeZ;
        this.camera.lookAt(lookX, playerY, lookZ);
        this.focusTarget.set(playerPos.x, playerY + 0.85, playerPos.z);
      }

      // Update House See-Through when player walks behind house!
      this.updateHouseTransparency(dt, playerPos);

      // Dynamic moving sun/moon angle around the world so shadows visibly sweep & react!
      const orbitAngle = 0.62 + Math.sin(this.lightTime * 0.085) * 0.48;
      const sunRadius = 26;
      const sunX = Math.cos(orbitAngle) * sunRadius;
      const sunZ = Math.sin(orbitAngle) * sunRadius;
      const sunY = 26 + Math.cos(this.lightTime * 0.085) * 7.5;
      this.sunLight.position.set(playerPos.x + sunX, sunY, playerPos.z + sunZ);
      this.sunLight.target.position.set(playerPos.x, 0, playerPos.z);

      this.fillLight.position.set(playerPos.x - sunX * 0.8, 16, playerPos.z - sunZ * 0.8);
      this.fillLight.target.position.set(playerPos.x, 0, playerPos.z);

      // Player personal glow + Dynamic shadow-casting Tactical SpotLight
      const dirX = Math.sin(playerYaw);
      const dirZ = Math.cos(playerYaw);
      this.playerGlowLight.position.set(playerPos.x, 2.5, playerPos.z);
      if (hasHelmetLight) {
        this.playerGlowLight.intensity = 0.22 + nf * 1.45;
        this.playerGlowLight.distance = 16;
      } else {
        this.playerGlowLight.intensity = 0.08 + nf * 0.72;
        this.playerGlowLight.distance = 10;
      }

      // Spotlight follows player aim and casts real-time rotating shadows across objects!
      const visionRange =
        hasHelmetLight && hasWeaponLight
          ? 27.5
          : hasHelmetLight || hasWeaponLight
            ? 22.5
            : 16.5;
      const visionHalfDeg = hasHelmetLight ? 52 : hasWeaponLight ? 46 : 42;
      const visionHalfRad = (visionHalfDeg * Math.PI) / 180;
      const nearRadius = hasHelmetLight ? 5.2 : 3.8;

      this.nightVision.active = nf >= 0.25;
      this.nightVision.playerX = playerPos.x;
      this.nightVision.playerZ = playerPos.z;
      this.nightVision.dirX = dirX;
      this.nightVision.dirZ = dirZ;
      this.nightVision.range = visionRange;
      this.nightVision.cosHalf = Math.cos(visionHalfRad);
      this.nightVision.nearRadius = nearRadius;

      const spotPitchY = isFps ? Math.sin(fpsState.pitch || 0) * 11 : -2.15;
      this.playerSpotLight.position.set(
        playerPos.x + dirX * 0.35,
        isFps ? 1.52 : 2.35,
        playerPos.z + dirZ * 0.35
      );
      this.playerSpotTarget.position.set(
        playerPos.x + dirX * 11,
        (isFps ? 1.52 : 2.35) + spotPitchY,
        playerPos.z + dirZ * 11
      );
      this.playerSpotLight.angle = Math.min(Math.PI / 2.6, visionHalfRad * 0.95);
      if (hasHelmetLight || hasWeaponLight) {
        this.playerSpotLight.intensity = 0.45 + nf * 2.75;
        this.playerSpotLight.distance = visionRange + 5;
      } else {
        // Gentle tactical beam in day, clear comfortable beam inside FOV cone at night
        this.playerSpotLight.intensity = 0.20 + nf * 1.85;
        this.playerSpotLight.distance = visionRange + 4;
      }

      // Dynamic muzzle/explosion flash light decay (slightly restrained so rapid fire isn't blinding)
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - dt);
        const ratio = this.flashTimer / Math.max(0.001, this.flashMaxTimer);
        this.flashLight.intensity = this.flashBaseIntensity * 0.65 * ratio * ratio;
      } else {
        this.flashLight.intensity = 0;
      }

      // Update Post-Processing parameters (Lightweight, restrained bloom, crisp clear image)
      if (this.postfx) {
        this.camera.updateMatrixWorld();
        this._invViewProj.multiplyMatrices(
          this.camera.matrixWorld,
          this.camera.projectionMatrixInverse
        );
        const focusDist = this.camera.position.distanceTo(this.focusTarget);
        this.postfx.setParams({
          focusDist: focusDist,
          focusRange: 14.0,
          maxBlur: 0.0,
          bloomStrength: 0.22 + nf * 0.16,
          bloomThreshold: 1.42 - nf * 0.24,
          exposure: 0.84 + nf * 0.11,
          vignette: 0.26 + nf * 0.10,
          invViewProj: this._invViewProj,
          playerPos: playerPos,
          playerDir: { x: dirX, z: dirZ },
          visionRange: visionRange,
          visionCosHalf: this.nightVision.cosHalf,
          nearRadius: nearRadius,
          nightMask: nf,
          houseHalf: this.houseBounds,
          insideHouse: this.houseInside,
        });
      }

      // Wild Houses distance culling + Auto-hide roof when player walks inside (Top-Down mode)!
      for (let wi = 0; wi < this.wildHouses.length; wi++) {
        const wh = this.wildHouses[wi];
        const dxW = wh.x - playerPos.x;
        const dzW = wh.z - playerPos.z;
        const vis = dxW * dxW + dzW * dzW < 96 * 96;
        wh.mesh.visible = vis;
        if (vis && wh.mesh.userData && wh.mesh.userData.roofGroup) {
          const insideWh = Math.abs(dxW) < wh.hw + 0.25 && Math.abs(dzW) < wh.hd + 0.25;
          wh.mesh.userData.roofGroup.visible = isFps ? true : !insideWh;
        }
      }

      // Lootable Furniture culling + floating indicator animation
      for (let fi = 0; fi < this.furniture.length; fi++) {
        const fn = this.furniture[fi];
        const dxF = fn.x - playerPos.x;
        const dzF = fn.z - playerPos.z;
        const vis = dxF * dxF + dzF * dzF < 78 * 78;
        fn.mesh.visible = vis;
        if (vis && !fn.looted && fn.mesh.userData && fn.mesh.userData.marker) {
          fn.mesh.userData.marker.rotation.y += dt * 2.4;
          fn.mesh.userData.marker.position.y =
            (fn.kind === 'weapon_locker' ? 2.38 : 2.05) + Math.sin(this.lightTime * 4.2 + fi) * 0.1;
        }
      }

      // Props distance culling
      for (let pi = 0; pi < this.props.length; pi++) {
        const pr = this.props[pi];
        const dxP = pr.x - playerPos.x;
        const dzP = pr.z - playerPos.z;
        pr.mesh.visible = dxP * dxP + dzP * dzP < 92 * 92;
      }

      // Resource hit shake & distance culling for high FPS across the huge 900m map!
      for (let ri = 0; ri < this.resources.length; ri++) {
        const r = this.resources[ri];
        const dxR = r.x - playerPos.x;
        const dzR = r.z - playerPos.z;
        const vis = dxR * dxR + dzR * dzR < 78 * 78;
        r.mesh.visible = vis;
        if (!vis) continue;
        if (r.shake > 0) {
          r.shake = Math.max(0, r.shake - dt * 6);
          r.mesh.position.x = r.x + Math.sin(r.shake * 40) * 0.12 * r.shake;
          r.mesh.position.z = r.z + Math.cos(r.shake * 40) * 0.12 * r.shake;
        } else {
          r.mesh.position.x = r.x;
          r.mesh.position.z = r.z;
        }
      }

      // Searchlight tower beam brightness at night
      for (let i = 0; i < this.structures.length; i++) {
        const st = this.structures[i];
        if (st.isSearchlight && st.mesh && st.mesh.userData.beamLight) {
          st.mesh.userData.beamLight.intensity = 0.25 + nf * 2.4;
          if (st.mesh.userData.lightCone) {
            st.mesh.userData.lightCone.material.opacity = 0.03 + nf * 0.12;
          }
        }
      }

      // Tactical Quick Pins animation & expiration
      for (let i = this.pins.length - 1; i >= 0; i--) {
        const pn = this.pins[i];
        pn.life -= dt;
        if (pn.life <= 0) {
          this.scene.remove(pn.mesh);
          this.pins.splice(i, 1);
          continue;
        }
        const ud = pn.mesh.userData;
        if (ud.diamond) {
          ud.diamond.rotation.y += dt * 3.0;
          ud.diamond.position.y = 2.2 + Math.sin(this.lightTime * 5) * 0.25;
        }
        if (ud.ring) {
          const s = 1 + Math.sin(this.lightTime * 6) * 0.2;
          ud.ring.scale.set(s, s, 1);
        }
      }

      // Particles update (supports gravity, rising smoke/flame expansion, fade)
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.scene.remove(p.mesh);
          if (p.fadeMat) p.fadeMat.dispose();
          this.particles.splice(i, 1);
          continue;
        }
        const grav = p.gravity !== undefined ? p.gravity : 14;
        p.vy -= grav * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += 6 * dt;
        p.mesh.rotation.y += 5 * dt;
        if (p.growRate) {
          const s = 1 + p.growRate * dt;
          p.mesh.scale.multiplyScalar(s);
        }
        if (p.fadeMat && p.maxLife) {
          p.fadeMat.opacity = Math.max(0, (p.life / p.maxLife) * 0.82);
        }
        if (grav > 0 && p.mesh.position.y <= 0.09) {
          p.vx *= 0.68;
          p.vz *= 0.68;
        }
      }

      // Shell Casings physics (spinning brass shells bouncing on the ground!)
      for (let i = this.casings.length - 1; i >= 0; i--) {
        const c = this.casings[i];
        c.life -= dt;
        if (c.life <= 0) {
          this.scene.remove(c.mesh);
          c.mesh.geometry.dispose();
          this.casings.splice(i, 1);
          continue;
        }
        c.vy -= 18 * dt;
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.y += c.vy * dt;
        c.mesh.position.z += c.vz * dt;
        if (c.mesh.position.y <= 0.05) {
          c.mesh.position.y = 0.05;
          if (Math.abs(c.vy) > 0.6) {
            c.vy = -c.vy * 0.36;
          } else {
            c.vy = 0;
          }
          c.vx *= 0.62;
          c.vz *= 0.62;
          c.rvx *= 0.55;
          c.rvy *= 0.55;
          c.rvz *= 0.55;
        }
        c.mesh.rotation.x += c.rvx * dt;
        c.mesh.rotation.y += c.rvy * dt;
        c.mesh.rotation.z += c.rvz * dt;
      }

      // Expanding Shockwaves, Explosion Fireballs & Slash Arcs
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.life -= dt;
        if (sw.life <= 0) {
          this.scene.remove(sw.mesh);
          sw.mesh.geometry.dispose();
          sw.mesh.material.dispose();
          this.shockwaves.splice(i, 1);
          continue;
        }
        const t = 1 - sw.life / sw.maxLife;
        const ease = 1 - Math.pow(1 - t, 2.4);
        if (sw.kind === 'ring') {
          const s = 0.25 + ease * sw.maxScale;
          sw.mesh.scale.set(s, s, 1);
          sw.mesh.material.opacity = (1 - t) * 0.92;
        } else if (sw.kind === 'fireball') {
          const s = 0.4 + ease * sw.maxScale;
          sw.mesh.scale.set(s, s * 0.85, s);
          sw.mesh.rotation.y += dt * 4;
          sw.mesh.material.opacity = Math.max(0, (1 - t * t) * 0.92);
          sw.mesh.material.emissiveIntensity = 4.5 * (1 - t * 0.7);
        } else if (sw.kind === 'slash') {
          const s = 0.85 + ease * 0.4;
          sw.mesh.scale.set(s, s, 1);
          sw.mesh.material.opacity = (1 - t) * 0.88;
        }
      }

      // Ground Blood Splats & Scorch Decals fade out gently
      for (let i = this.decals.length - 1; i >= 0; i--) {
        const dc = this.decals[i];
        dc.life -= dt;
        if (dc.life <= 0) {
          this.scene.remove(dc.mesh);
          dc.mesh.geometry.dispose();
          dc.mesh.material.dispose();
          this.decals.splice(i, 1);
          continue;
        }
        if (dc.life < 2.0) {
          dc.mesh.material.opacity = dc.baseOpacity * (dc.life / 2.0);
        }
      }

      // HDR Tracers update
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const t = this.tracers[i];
        t.life -= dt;
        if (t.life <= 0) {
          this.scene.remove(t.mesh);
          t.mesh.geometry.dispose();
          t.mesh.material.dispose();
          this.tracers.splice(i, 1);
        } else {
          t.mesh.material.opacity = t.life / t.maxLife;
        }
      }
    }

    render() {
      if (this.postfx && this.postfx.enabled) {
        try {
          this.postfx.render(this.scene, this.camera);
          return;
        } catch (err) {
          console.warn('PostFX fallback:', err);
          this.postfx.enabled = false;
        }
      }
      this.renderer.render(this.scene, this.camera);
    }
  }

  G.WorldManager = WorldManager;
})(window.Game);
