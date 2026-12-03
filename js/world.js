// ============================================================
// VOXEL BARRACK DEFENSE - 3D World, Lighting, House, Resources & VFX
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  class WorldManager {
    constructor(canvas) {
      this.canvas = canvas;
      this.worldSize = 110;
      this.halfWorld = this.worldSize / 2 - 3;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0b100c);
      this.scene.fog = new THREE.Fog(0x0b100c, 34, 72);

      // High-angle top-down 3D camera matching the video (~58 deg downward angle)
      this.camera = new THREE.PerspectiveCamera(
        42,
        window.innerWidth / window.innerHeight,
        0.5,
        140
      );
      this.camOffset = new THREE.Vector3(0, 22.5, 13.5);
      this.camera.position.copy(this.camOffset);
      this.camera.lookAt(0, 0, 0);

      this.renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      // Lighting (Day / Night cycle)
      this.ambientLight = new THREE.AmbientLight(0xdbe8d8, 0.58);
      this.scene.add(this.ambientLight);

      this.hemiLight = new THREE.HemisphereLight(0xcfe0ff, 0x263322, 0.32);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xfff4d6, 0.95);
      this.sunLight.position.set(20, 34, 14);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 2048;
      this.sunLight.shadow.mapSize.height = 2048;
      const d = 34;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 2;
      this.sunLight.shadow.camera.far = 90;
      this.sunLight.shadow.bias = -0.001;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      // Player tactical / helmet lights (for dramatic night visibility like the video!)
      this.playerGlowLight = new THREE.PointLight(0xfff1ba, 0, 12);
      this.scene.add(this.playerGlowLight);

      this.playerSpotLight = new THREE.SpotLight(0xfff6cf, 0, 26, Math.PI / 4.2, 0.45, 1.1);
      this.playerSpotTarget = new THREE.Object3D();
      this.scene.add(this.playerSpotLight);
      this.scene.add(this.playerSpotTarget);
      this.playerSpotLight.target = this.playerSpotTarget;

      // Ground
      this.ground = G.Voxels.createGroundMesh(this.worldSize);
      this.scene.add(this.ground);

      // Small scattered grass tufts (voxel depth detail)
      this.tuftGroup = new THREE.Group();
      this.scene.add(this.tuftGroup);
      this.buildGrassTufts();

      // Dynamic groups
      this.houseGroup = null;
      this.houseLevelIndex = 0;
      this.houseBounds = { hw: 3.2, hd: 2.7, doorW: 2.0 };
      this.resources = []; // { id, type:'tree'|'rock', hasOre, x, z, radius, hp, maxHp, mesh, shake }
      this.props = []; // decorative obstacles
      this.structures = []; // placed walls, traps, turrets
      this.particles = [];
      this.tracers = [];

      // Placement ghost preview
      this.ghostGroup = new THREE.Group();
      this.ghostMesh = null;
      this.ghostType = null;
      this.ghostMatValid = new THREE.MeshBasicMaterial({
        color: 0x4de67b,
        transparent: true,
        opacity: 0.48,
      });
      this.ghostMatInvalid = new THREE.MeshBasicMaterial({
        color: 0xe64d45,
        transparent: true,
        opacity: 0.48,
      });
      this.ghostGroup.visible = false;
      this.scene.add(this.ghostGroup);

      // Subtle night factor (0 = full day, 1 = full night)
      this.nightFactor = 0;
      this.targetNight = 0;

      window.addEventListener('resize', () => this.onResize());
    }

    onResize() {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    buildGrassTufts() {
      const geo = new THREE.BoxGeometry(0.28, 0.16, 0.28);
      const mat = new THREE.MeshLambertMaterial({ color: 0x355c2b });
      let seed = 4242;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 240; i++) {
        const x = (rand() - 0.5) * (this.worldSize - 10);
        const z = (rand() - 0.5) * (this.worldSize - 10);
        if (Math.hypot(x, z) < 12 || Math.abs(x) < 3.2 || Math.abs(z) < 3.2) continue;
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, 0.08, z);
        this.tuftGroup.add(m);
      }
    }

    resetWorld() {
      // Clear dynamic arrays
      this.resources.forEach((r) => this.scene.remove(r.mesh));
      this.resources = [];
      this.props.forEach((p) => this.scene.remove(p.mesh));
      this.props = [];
      this.structures.forEach((s) => this.scene.remove(s.mesh));
      this.structures = [];
      this.particles.forEach((p) => this.scene.remove(p.mesh));
      this.particles = [];
      this.tracers.forEach((t) => this.scene.remove(t.line));
      this.tracers = [];

      this.buildHouse(0);
      this.spawnProps();
      this.spawnInitialResources();
      this.nightFactor = 0;
      this.targetNight = 0;
    }

    buildHouse(levelIndex) {
      if (this.houseGroup) {
        this.scene.remove(this.houseGroup);
      }
      this.houseLevelIndex = levelIndex;
      const def = G.HOUSE_LEVELS[levelIndex];
      this.houseGroup = G.Voxels.createHouseMesh(def);
      this.scene.add(this.houseGroup);

      this.houseBounds = {
        hw: def.width / 2,
        hd: def.depth / 2,
        doorW: 2.0,
      };

      // Clear any resources or props that might overlap the newly expanded house
      const clearRadius = Math.max(def.width, def.depth) / 2 + 2.6;
      this.resources = this.resources.filter((r) => {
        if (Math.hypot(r.x, r.z) < clearRadius) {
          this.scene.remove(r.mesh);
          return false;
        }
        return true;
      });
    }

    setHouseRoofHidden(hidden) {
      if (!this.houseGroup) return;
      this.houseGroup.userData.roofGroup.visible = !hidden;
    }

    isPointInsideHouse(x, z) {
      const b = this.houseBounds;
      return (
        Math.abs(x) < b.hw - 0.35 &&
        Math.abs(z) < b.hd - 0.35
      );
    }

    getChestWorldPos() {
      if (!this.houseGroup) return new THREE.Vector3(-2, 0, -1.5);
      return this.houseGroup.userData.chestPos.clone();
    }

    getBenchWorldPos() {
      if (!this.houseGroup) return new THREE.Vector3(2, 0, -1.5);
      return this.houseGroup.userData.benchPos.clone();
    }

    spawnProps() {
      // Military diorama props positioned around outer yard and lanes like in the video
      const placements = [
        { kind: 'truck', x: -15, z: 7, rot: 0.1, r: 2.1 },
        { kind: 'truck', x: 16, z: -13, rot: 1.55, r: 2.1 },
        { kind: 'concrete', x: -10, z: 10, rot: 0, r: 1.1 },
        { kind: 'concrete', x: 11, z: 10, rot: 0, r: 1.1 },
        { kind: 'concrete', x: -11, z: -10, rot: 0, r: 1.1 },
        { kind: 'concrete', x: 11, z: -10, rot: 0, r: 1.1 },
        { kind: 'red_barrel', x: -13, z: -5, rot: 0, r: 0.6 },
        { kind: 'red_barrel', x: 13, z: 5, rot: 0, r: 0.6 },
        { kind: 'blue_barrel', x: -8, z: -14, rot: 0, r: 0.6 },
        { kind: 'blue_barrel', x: 14, z: -6, rot: 0, r: 0.6 },
        { kind: 'crate', x: -14, z: 13, rot: 0.2, r: 0.8 },
        { kind: 'crate', x: 15, z: 12, rot: -0.15, r: 0.8 },
        { kind: 'crate', x: 8, z: -15, rot: 0.1, r: 0.8 },
      ];
      placements.forEach((p) => {
        const mesh = G.Voxels.createPropMesh(p.kind);
        mesh.position.set(p.x, 0, p.z);
        mesh.rotation.y = p.rot;
        this.scene.add(mesh);
        this.props.push({ kind: p.kind, x: p.x, z: p.z, radius: p.r, mesh });
      });
    }

    spawnInitialResources() {
      this.spawnResourceNodes(36, 22);
    }

    spawnResourceNodes(targetTrees, targetRocks) {
      let currentTrees = this.resources.filter((r) => r.type === 'tree').length;
      let currentRocks = this.resources.filter((r) => r.type === 'rock').length;

      const tryPlace = (type) => {
        for (let attempt = 0; attempt < 40; attempt++) {
          const angle = Math.random() * Math.PI * 2;
          const dist = 12.5 + Math.random() * (this.halfWorld - 15);
          const x = Math.cos(angle) * dist;
          const z = Math.sin(angle) * dist;
          // Keep main cross dirt lanes relatively clear
          if (Math.abs(x) < 3.4 || Math.abs(z) < 3.4) continue;
          // Avoid overlap with existing resources/props/structures
          let blocked = false;
          for (const r of this.resources) {
            if (Math.hypot(r.x - x, r.z - z) < 3.3) {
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
            const scale = 0.88 + Math.random() * 0.34;
            const mesh = G.Voxels.createTreeMesh(scale);
            mesh.position.set(x, 0, z);
            mesh.rotation.y = Math.random() * Math.PI * 2;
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
            const hasOre = Math.random() < 0.42;
            const mesh = G.Voxels.createRockMesh(hasOre);
            mesh.position.set(x, 0, z);
            mesh.rotation.y = Math.random() * Math.PI * 2;
            this.scene.add(mesh);
            this.resources.push({
              type: 'rock',
              hasOre,
              x,
              z,
              radius: 1.15,
              hp: hasOre ? 55 : 45,
              maxHp: hasOre ? 55 : 45,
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

    canPlaceStructure(x, z) {
      // Cannot place inside or immediately blocking the house interior/door
      const b = this.houseBounds;
      if (Math.abs(x) < b.hw + 1.4 && Math.abs(z) < b.hd + 1.4) return false;
      if (Math.abs(x) > this.halfWorld - 2 || Math.abs(z) > this.halfWorld - 2) return false;
      for (const s of this.structures) {
        if (Math.hypot(s.x - x, s.z - z) < 1.65) return false;
      }
      for (const r of this.resources) {
        if (Math.hypot(r.x - x, r.z - z) < r.radius + 0.9) return false;
      }
      for (const p of this.props) {
        if (Math.hypot(p.x - x, p.z - z) < p.radius + 0.9) return false;
      }
      return true;
    }

    placeStructure(itemId, x, z, rotY) {
      const def = G.ITEMS[itemId];
      if (!def || !def.buildType) return null;
      const mesh = G.Voxels.createStructureMesh(def.buildType);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = rotY;
      this.scene.add(mesh);

      const isWall = def.buildType === 'wood_wall' || def.buildType === 'stone_wall';
      const struct = {
        id: Math.random().toString(36).slice(2),
        itemId,
        type: def.buildType,
        isWall,
        isTrap:
          def.buildType === 'spike_trap' ||
          def.buildType === 'bear_trap' ||
          def.buildType === 'landmine',
        isTurret: def.buildType === 'turret',
        x,
        z,
        rotY,
        radius: isWall ? 1.05 : def.buildType === 'turret' ? 0.85 : 0.9,
        hp: def.maxHp,
        maxHp: def.maxHp,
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

    // --- Collision Resolution for Player & Zombies against House Walls, Resources, Props, Structures ---
    resolveEntityCollision(entity, radius, isPlayer) {
      // World boundary
      entity.x = Math.max(-this.halfWorld, Math.min(this.halfWorld, entity.x));
      entity.z = Math.max(-this.halfWorld, Math.min(this.halfWorld, entity.z));

      // House walls collision
      const b = this.houseBounds;
      const wallT = 0.52;
      const doorHalf = b.doorW / 2 - 0.15;

      if (!isPlayer) {
        // Zombies cannot enter the house; they collide with the full outer perimeter of the house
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
        // Player can walk through the South door (z ≈ +hd, |x| < doorHalf) into the house!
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
        // North wall
        resolveAABB(0, -b.hd + wallT / 2, b.hw, wallT / 2);
        // West wall
        resolveAABB(-b.hw + wallT / 2, 0, wallT / 2, b.hd);
        // East wall
        resolveAABB(b.hw - wallT / 2, 0, wallT / 2, b.hd);
        // South-Left & South-Right walls (leaving doorway open!)
        const sideW = (b.hw * 2 - doorHalf * 2) / 2;
        if (sideW > 0.1) {
          resolveAABB(-(b.hw - sideW / 2), b.hd - wallT / 2, sideW / 2, wallT / 2);
          resolveAABB(b.hw - sideW / 2, b.hd - wallT / 2, sideW / 2, wallT / 2);
        }
        // Interior furniture (chest & workbench)
        const cp = this.getChestWorldPos();
        resolveAABB(cp.x, cp.z, 0.85, 0.55);
        const bp = this.getBenchWorldPos();
        resolveAABB(bp.x, bp.z, 0.9, 0.58);
      }

      // Resources (trees & rocks)
      for (const r of this.resources) {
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

      // Props
      for (const p of this.props) {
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

      // Solid player structures (walls & turrets)
      for (const s of this.structures) {
        if (!s.isWall && !s.isTurret) continue;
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
    }

    // --- VFX: Bullet Tracer & Voxel Particles ---
    spawnTracer(fromX, fromY, fromZ, toX, toY, toZ, color) {
      const pts = [
        new THREE.Vector3(fromX, fromY, fromZ),
        new THREE.Vector3(toX, toY, toZ),
      ];
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: color || 0xfff8d6,
        transparent: true,
        opacity: 0.95,
      });
      const line = new THREE.Line(geo, mat);
      this.scene.add(line);
      this.tracers.push({ line, life: 0.075, maxLife: 0.075 });
    }

    spawnParticles(x, y, z, color, count, speed, scale) {
      const geo = new THREE.BoxGeometry(scale || 0.16, scale || 0.16, scale || 0.16);
      const mat = new THREE.MeshBasicMaterial({ color: color });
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

    // --- Day/Night Lighting & Camera Update ---
    setNightMode(isNight) {
      this.targetNight = isNight ? 1 : 0;
    }

    update(dt, playerPos, playerYaw, hasHelmetLight, hasWeaponLight) {
      // Smoothly transition Day <-> Night
      this.nightFactor += (this.targetNight - this.nightFactor) * Math.min(1, dt * 1.4);
      const nf = this.nightFactor;

      // Ambient & Sun intensity matching video's bright day vs dark moody night!
      this.ambientLight.intensity = 0.60 - nf * 0.50;
      this.hemiLight.intensity = 0.32 - nf * 0.27;
      this.sunLight.intensity = 0.98 - nf * 0.88;

      const bgCol = new THREE.Color(0x141d15).lerp(new THREE.Color(0x040605), nf);
      this.scene.background = bgCol;
      this.scene.fog.color.copy(bgCol);
      this.scene.fog.near = 36 - nf * 14;
      this.scene.fog.far = 76 - nf * 32;

      // Base spotlight poles glow brighter at night
      if (this.houseGroup && this.houseGroup.userData.baseLights) {
        const baseIntensity = 0.2 + nf * 2.2;
        for (const pt of this.houseGroup.userData.baseLights) {
          pt.intensity = baseIntensity;
        }
      }

      // Camera smooth follow
      const targetCamX = playerPos.x + this.camOffset.x;
      const targetCamY = this.camOffset.y;
      const targetCamZ = playerPos.z + this.camOffset.z;
      this.camera.position.x += (targetCamX - this.camera.position.x) * Math.min(1, dt * 8);
      this.camera.position.y += (targetCamY - this.camera.position.y) * Math.min(1, dt * 8);
      this.camera.position.z += (targetCamZ - this.camera.position.z) * Math.min(1, dt * 8);
      this.camera.lookAt(
        this.camera.position.x,
        0,
        this.camera.position.z - this.camOffset.z
      );

      // Keep shadow frustum centered near player
      this.sunLight.position.set(playerPos.x + 18, 34, playerPos.z + 14);
      this.sunLight.target.position.set(playerPos.x, 0, playerPos.z);

      // Player lights (Night vision & Tactical light / Lighted helmet)
      const dirX = Math.sin(playerYaw);
      const dirZ = Math.cos(playerYaw);
      this.playerGlowLight.position.set(playerPos.x, 2.5, playerPos.z);
      if (hasHelmetLight) {
        this.playerGlowLight.intensity = 0.4 + nf * 2.6;
        this.playerGlowLight.distance = 17;
      } else {
        // Soft default personal visibility aura at night so player is never completely blind
        this.playerGlowLight.intensity = nf * 1.15;
        this.playerGlowLight.distance = 11;
      }

      this.playerSpotLight.position.set(playerPos.x, 2.2, playerPos.z);
      this.playerSpotTarget.position.set(
        playerPos.x + dirX * 10,
        0,
        playerPos.z + dirZ * 10
      );
      if (hasHelmetLight || hasWeaponLight) {
        this.playerSpotLight.intensity = 0.5 + nf * 3.4;
        this.playerSpotLight.distance = hasHelmetLight && hasWeaponLight ? 32 : 25;
      } else {
        this.playerSpotLight.intensity = nf * 0.9;
        this.playerSpotLight.distance = 16;
      }

      // Resource hit shake animation
      for (const r of this.resources) {
        if (r.shake > 0) {
          r.shake = Math.max(0, r.shake - dt * 6);
          r.mesh.position.x = r.x + Math.sin(r.shake * 40) * 0.12 * r.shake;
          r.mesh.position.z = r.z + Math.cos(r.shake * 40) * 0.12 * r.shake;
        } else {
          r.mesh.position.x = r.x;
          r.mesh.position.z = r.z;
        }
      }

      // Particles update
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.scene.remove(p.mesh);
          this.particles.splice(i, 1);
          continue;
        }
        p.vy -= 14 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += 6 * dt;
        p.mesh.rotation.y += 5 * dt;
        if (p.mesh.position.y <= 0.09) {
          p.vx *= 0.7;
          p.vz *= 0.7;
        }
      }

      // Tracers update
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const t = this.tracers[i];
        t.life -= dt;
        if (t.life <= 0) {
          this.scene.remove(t.line);
          t.line.geometry.dispose();
          this.tracers.splice(i, 1);
        } else {
          t.line.material.opacity = t.life / t.maxLife;
        }
      }
    }

    render() {
      this.renderer.render(this.scene, this.camera);
    }
  }

  G.WorldManager = WorldManager;
})(window.Game);
