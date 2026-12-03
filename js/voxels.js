// ============================================================
// VOXEL BARRACK DEFENSE - 3D Voxel Mesh Builders (Three.js)
// Matching the crisp blocky diorama visual style of the video
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  const matCache = {};
  function getMat(color, opts) {
    const key = color + '_' + (opts ? JSON.stringify(opts) : '');
    if (matCache[key]) return matCache[key];
    const m = new THREE.MeshLambertMaterial(
      Object.assign({ color: color }, opts || {})
    );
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

  // --- Pixel-grid ground texture matching the video's checkered dark grass + cross dirt road ---
  function createGroundMesh(worldSize) {
    const tiles = 96;
    const canvas = document.createElement('canvas');
    canvas.width = tiles * 8;
    canvas.height = tiles * 8;
    const ctx = canvas.getContext('2d');
    const cell = 8;

    // Seeded pseudo-random for deterministic nice pattern
    let seed = 1337;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }

    const grassColors = ['#243b1f', '#284222', '#1f341b', '#2d4926', '#21381d'];
    const dirtColors = ['#5c432b', '#523b25', '#644a31', '#4a3521'];

    for (let gy = 0; gy < tiles; gy++) {
      for (let gx = 0; gx < tiles; gx++) {
        const nx = (gx + 0.5) / tiles - 0.5;
        const ny = (gy + 0.5) / tiles - 0.5;
        const distCenter = Math.hypot(nx * worldSize, ny * worldSize);
        const onRoadX = Math.abs(ny * worldSize) < 2.9 + (rand() - 0.5) * 1.4;
        const onRoadZ = Math.abs(nx * worldSize) < 2.9 + (rand() - 0.5) * 1.4;
        const inYard = distCenter < 11.2 + (rand() - 0.5) * 2.0;

        let col;
        if (inYard || onRoadX || onRoadZ) {
          // Slight ragged edge blending grass into dirt
          if (!inYard && rand() < 0.16) {
            col = grassColors[Math.floor(rand() * grassColors.length)];
          } else {
            col = dirtColors[Math.floor(rand() * dirtColors.length)];
          }
        } else {
          col = grassColors[Math.floor(rand() * grassColors.length)];
        }
        ctx.fillStyle = col;
        ctx.fillRect(gx * cell, gy * cell, cell, cell);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;

    const geo = new THREE.PlaneGeometry(worldSize, worldSize);
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    return mesh;
  }

  // --- Player Voxel Soldier (Green for local player, Blue for online co-op allies like video!) ---
  function createPlayerMesh(isAlly) {
    const root = new THREE.Group();
    const legCol = isAlly ? 0x264363 : 0x3b4d31;
    const torsoCol = isAlly ? 0x35699e : 0x556b3c;
    const capCol = isAlly ? 0x2a5480 : 0x4c5e38;
    const brimCol = isAlly ? 0x1e3c5c : 0x3a4a2b;

    // Legs
    const legL = makeBox(0.28, 0.62, 0.28, legCol, -0.17, 0.31, 0);
    const legR = makeBox(0.28, 0.62, 0.28, legCol, 0.17, 0.31, 0);
    root.add(legL, legR);

    // Torso
    const torso = makeBox(0.68, 0.72, 0.38, torsoCol, 0, 0.98, 0);
    root.add(torso);

    // Vest visual (toggled by equip.body)
    const vestMesh = makeBox(0.76, 0.58, 0.46, 0x3c4752, 0, 1.0, 0);
    vestMesh.visible = false;
    root.add(vestMesh);

    // Head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.62, 0);
    const head = makeBox(0.52, 0.52, 0.52, 0xd8b48a, 0, 0, 0);
    // Eyes facing +Z
    const eyeL = makeBox(0.08, 0.08, 0.05, 0x1a1d20, -0.11, 0.04, 0.26, false);
    const eyeR = makeBox(0.08, 0.08, 0.05, 0x1a1d20, 0.11, 0.04, 0.26, false);
    // Hair / cap default
    const cap = makeBox(0.56, 0.18, 0.56, capCol, 0, 0.22, 0);
    const brim = makeBox(0.54, 0.07, 0.2, brimCol, 0, 0.16, 0.32);
    headGroup.add(head, eyeL, eyeR, cap, brim);

    // Helmet visual (toggled by equip.head)
    const helmetGroup = new THREE.Group();
    helmetGroup.add(makeBox(0.62, 0.28, 0.62, 0x4c6140, 0, 0.22, 0));
    helmetGroup.add(makeBox(0.66, 0.1, 0.66, 0x3b4d31, 0, 0.1, 0));
    const headlamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.15, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xfff5a8 })
    );
    headlamp.position.set(0, 0.24, 0.34);
    headlamp.visible = false;
    helmetGroup.add(headlamp);
    helmetGroup.visible = false;
    headGroup.add(helmetGroup);
    root.add(headGroup);

    // Arms + Weapon mount
    const armL = makeBox(0.24, 0.62, 0.24, torsoCol, -0.46, 1.0, 0.14);
    armL.rotation.x = -0.7;
    const armR = new THREE.Group();
    armR.position.set(0.42, 1.15, 0.05);
    const armRMesh = makeBox(0.24, 0.6, 0.24, torsoCol, 0, -0.18, 0.2);
    armRMesh.rotation.x = -1.1;
    armR.add(armRMesh);

    const weaponHolder = new THREE.Group();
    weaponHolder.position.set(-0.08, -0.16, 0.55);
    armR.add(weaponHolder);
    root.add(armL, armR);

    // Muzzle flash
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xfff1a8 });
    const muzzleFlash = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.35), flashMat);
    muzzleFlash.position.set(0.32, 1.02, 1.35);
    muzzleFlash.visible = false;
    root.add(muzzleFlash);

    root.userData = {
      legL,
      legR,
      armL,
      armR,
      vestMesh,
      helmetGroup,
      headlamp,
      cap,
      brim,
      weaponHolder,
      muzzleFlash,
    };
    return root;
  }

  // Update held item 3D voxel model on player hand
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
        g.add(makeBox(0.14, 0.16, 0.45, 0x454e59, 0, 0.06, 0.15));
        g.add(makeBox(0.12, 0.22, 0.14, 0x2c3238, 0, -0.08, 0.02));
      } else if (id === 'smg') {
        g.add(makeBox(0.16, 0.18, 0.72, 0x3b434d, 0, 0.06, 0.26));
        g.add(makeBox(0.1, 0.32, 0.12, 0x252a30, 0, -0.12, 0.34));
      } else if (id === 'shotgun') {
        g.add(makeBox(0.16, 0.16, 0.96, 0x4e5863, 0, 0.08, 0.34));
        g.add(makeBox(0.17, 0.18, 0.4, 0x7d4f28, 0, 0.02, -0.06));
      } else if (id === 'marksman') {
        g.add(makeBox(0.15, 0.16, 1.25, 0x495443, 0, 0.07, 0.45));
        g.add(makeBox(0.12, 0.12, 0.34, 0x22272c, 0, 0.21, 0.3));
      } else {
        // assault rifle
        g.add(makeBox(0.16, 0.18, 1.05, 0x424e44, 0, 0.07, 0.38));
        g.add(makeBox(0.11, 0.28, 0.14, 0x272c28, 0, -0.1, 0.35));
      }

      // Attachment visual blocks!
      const att = itemInst.attachments || {};
      if (att.optic) {
        g.add(makeBox(0.12, 0.12, 0.18, 0x2c333a, 0, 0.2, 0.22));
        g.add(makeBox(0.06, 0.06, 0.05, 0x45e675, 0, 0.2, 0.31, false));
      }
      if (att.light) {
        g.add(makeBox(0.1, 0.1, 0.22, 0x5c6670, 0.12, 0.04, 0.48));
        const bulb = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.08, 0.05),
          new THREE.MeshBasicMaterial({ color: 0xfff59e })
        );
        bulb.position.set(0.12, 0.04, 0.6);
        g.add(bulb);
      }
      if (att.mag) {
        g.add(makeBox(0.13, 0.36, 0.16, 0xd6993e, 0, -0.16, 0.32));
      }
      if (att.muzzle) {
        g.add(makeBox(0.13, 0.13, 0.28, 0xc95742, 0, 0.07, 0.85));
      }
      holder.add(g);
    } else if (id === 'axe') {
      const g = new THREE.Group();
      g.add(makeBox(0.1, 0.1, 0.85, 0x8a5a30, 0, 0, 0.25));
      g.add(makeBox(0.32, 0.09, 0.28, 0xc5cfd9, 0.12, 0, 0.58));
      holder.add(g);
    } else if (id === 'pickaxe') {
      const g = new THREE.Group();
      g.add(makeBox(0.1, 0.1, 0.88, 0x8a5a30, 0, 0, 0.25));
      g.add(makeBox(0.68, 0.11, 0.16, 0x93a5b8, 0, 0, 0.62));
      holder.add(g);
    } else if (id === 'knife') {
      const g = new THREE.Group();
      g.add(makeBox(0.08, 0.08, 0.24, 0x59422e, 0, 0, 0.06));
      g.add(makeBox(0.06, 0.1, 0.38, 0xd8e0e8, 0, 0, 0.34));
      holder.add(g);
    } else if (def.category === 'buildable') {
      holder.add(makeBox(0.34, 0.34, 0.34, parseInt(def.color.replace('#', '0x'), 16), 0, 0.05, 0.2));
    } else if (id === 'medkit') {
      holder.add(makeBox(0.34, 0.24, 0.28, 0xeef2f5, 0, 0.02, 0.2));
      holder.add(makeBox(0.14, 0.26, 0.1, 0x46b859, 0, 0.02, 0.2));
    }
  }

  // --- Zombie Voxel Meshes ---
  function createZombieMesh(typeDef) {
    const root = new THREE.Group();
    const s = typeDef.scale || 1.0;

    if (typeDef.isDog) {
      // Voxel Zombie Dog with glowing lime-green eyes (seen in video!)
      const body = makeBox(0.5, 0.44, 1.05, typeDef.skinColor, 0, 0.56, 0);
      const head = makeBox(0.42, 0.38, 0.46, 0x2f3236, 0, 0.72, 0.62);
      const snout = makeBox(0.28, 0.22, 0.26, 0x4b4f54, 0, 0.64, 0.92);
      const eyeMat = new THREE.MeshBasicMaterial({ color: typeDef.eyeColor || 0x9bff3b });
      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.06), eyeMat);
      eyeL.position.set(-0.12, 0.78, 0.86);
      const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.06), eyeMat);
      eyeR.position.set(0.12, 0.78, 0.86);
      const legFL = makeBox(0.16, 0.44, 0.16, 0x26292c, -0.17, 0.22, 0.34);
      const legFR = makeBox(0.16, 0.44, 0.16, 0x26292c, 0.17, 0.22, 0.34);
      const legBL = makeBox(0.16, 0.44, 0.16, 0x26292c, -0.17, 0.22, -0.34);
      const legBR = makeBox(0.16, 0.44, 0.16, 0x26292c, 0.17, 0.22, -0.34);
      root.add(body, head, snout, eyeL, eyeR, legFL, legFR, legBL, legBR);
      root.userData = { legL: legFL, legR: legFR, legBL, legBR, isDog: true };
    } else {
      const legL = makeBox(0.28, 0.62, 0.28, typeDef.pantsColor, -0.17, 0.31, 0);
      const legR = makeBox(0.28, 0.62, 0.28, typeDef.pantsColor, 0.17, 0.31, 0);
      const torso = makeBox(0.7, 0.76, 0.4, typeDef.shirtColor, 0, 0.99, 0);
      const head = makeBox(0.52, 0.52, 0.52, typeDef.skinColor, 0, 1.64, 0.04);
      const eyeMat = new THREE.MeshBasicMaterial({
        color: typeDef.isBoss ? 0xff4238 : 0xd9483b,
      });
      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.05), eyeMat);
      eyeL.position.set(-0.12, 1.68, 0.31);
      const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.05), eyeMat);
      eyeR.position.set(0.12, 1.68, 0.31);

      // Outstretched zombie arms
      const armL = makeBox(0.24, 0.24, 0.66, typeDef.skinColor, -0.47, 1.16, 0.32);
      const armR = makeBox(0.24, 0.24, 0.66, typeDef.skinColor, 0.47, 1.16, 0.32);

      // Boss shoulder pads & bloody patches
      if (typeDef.isBoss) {
        root.add(makeBox(0.38, 0.34, 0.48, 0x70855c, -0.52, 1.32, 0));
        root.add(makeBox(0.38, 0.34, 0.48, 0x70855c, 0.52, 1.32, 0));
      }
      root.add(legL, legR, torso, head, eyeL, eyeR, armL, armR);
      root.userData = { legL, legR, armL, armR };
    }

    root.scale.set(s, s, s);
    return root;
  }

  // --- Harvestable Voxel Pine Tree (Tiered dark green blocks like the video) ---
  function createTreeMesh(scale) {
    const g = new THREE.Group();
    const s = scale || 1.0;
    // Trunk
    g.add(makeBox(0.65, 1.4, 0.65, 0x4f3522, 0, 0.7, 0));
    // 4 tiered blocky foliage layers
    g.add(makeBox(2.5, 0.75, 2.5, 0x133824, 0, 1.65, 0));
    g.add(makeBox(2.0, 0.75, 2.0, 0x18452c, 0, 2.35, 0));
    g.add(makeBox(1.4, 0.75, 1.4, 0x1d5235, 0, 3.05, 0));
    g.add(makeBox(0.8, 0.75, 0.8, 0x225e3d, 0, 3.7, 0));
    g.scale.set(s, s, s);
    return g;
  }

  // --- Harvestable Voxel Rock / Ore Node ---
  function createRockMesh(hasOre) {
    const g = new THREE.Group();
    g.add(makeBox(1.85, 1.05, 1.75, 0x6f7780, 0, 0.52, 0));
    g.add(makeBox(1.3, 0.7, 1.25, 0x879099, 0.15, 1.25, -0.1));
    g.add(makeBox(0.85, 0.55, 0.9, 0x5c636b, -0.55, 0.3, 0.45));
    if (hasOre) {
      // Glowing metallic scrap/ore speckles
      g.add(makeBox(0.32, 0.32, 0.32, 0xc79248, 0.65, 0.95, 0.45));
      g.add(makeBox(0.28, 0.28, 0.28, 0xd9a85b, -0.4, 1.15, 0.35));
      g.add(makeBox(0.26, 0.26, 0.26, 0x45c493, 0.2, 1.48, -0.2));
    }
    return g;
  }

  // --- Decorative Military Props (barrels, crates, cover blocks, trucks) ---
  function createPropMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'red_barrel') {
      g.add(makeBox(0.75, 1.15, 0.75, 0xb82921, 0, 0.58, 0));
      g.add(makeBox(0.82, 0.12, 0.82, 0x871c16, 0, 0.88, 0));
      g.add(makeBox(0.82, 0.12, 0.82, 0x871c16, 0, 0.3, 0));
    } else if (kind === 'blue_barrel') {
      g.add(makeBox(0.75, 1.15, 0.75, 0x245d9e, 0, 0.58, 0));
      g.add(makeBox(0.82, 0.12, 0.82, 0x194475, 0, 0.88, 0));
      g.add(makeBox(0.82, 0.12, 0.82, 0x194475, 0, 0.3, 0));
    } else if (kind === 'crate') {
      g.add(makeBox(1.15, 1.1, 1.15, 0x8a5629, 0, 0.55, 0));
      g.add(makeBox(1.22, 0.16, 1.22, 0x6b411d, 0, 0.95, 0));
      g.add(makeBox(1.22, 0.16, 1.22, 0x6b411d, 0, 0.16, 0));
    } else if (kind === 'concrete') {
      g.add(makeBox(1.5, 0.9, 1.5, 0x7b8187, 0, 0.45, 0));
      g.add(makeBox(1.1, 0.45, 1.1, 0x5c6268, 0, 1.05, 0));
    } else if (kind === 'truck') {
      // Blocky abandoned military truck like in the video
      g.add(makeBox(2.2, 1.45, 3.6, 0x7a796b, 0, 1.15, -0.5));
      g.add(makeBox(2.1, 1.2, 1.5, 0x666559, 0, 1.0, 1.9));
      g.add(makeBox(1.9, 0.55, 0.1, 0x2a333b, 0, 1.2, 2.66, false));
      // Wheels
      g.add(makeBox(0.4, 0.7, 0.7, 0x222529, -1.1, 0.35, 1.5));
      g.add(makeBox(0.4, 0.7, 0.7, 0x222529, 1.1, 0.35, 1.5));
      g.add(makeBox(0.4, 0.7, 0.7, 0x222529, -1.1, 0.35, -1.4));
      g.add(makeBox(0.4, 0.7, 0.7, 0x222529, 1.1, 0.35, -1.4));
    }
    return g;
  }

  // --- Upgradeable Central House / Barrack (Enterable with Auto-Hide Roof + Interior Chest & Workbench!) ---
  function createHouseMesh(levelDef) {
    const root = new THREE.Group();
    const W = levelDef.width;
    const D = levelDef.depth;
    const H = levelDef.wallHeight;
    const hw = W / 2;
    const hd = D / 2;
    const wallT = 0.45;
    const doorW = 2.0;

    // 1) Perimeter tan sandbag/foundation border (iconic video look!)
    const padColor = 0xb59c72;
    const padW = W + 2.4;
    const padD = D + 2.4;
    const padT = 0.35;
    // Ground yard floor inside perimeter
    root.add(makeBox(padW - 0.3, 0.08, padD - 0.3, 0x5c4b37, 0, 0.04, 0, false));
    // Sandbag borders with front doorway gap
    root.add(makeBox(padW, 0.55, padT, padColor, 0, 0.28, -padD / 2));
    root.add(makeBox(padT, 0.55, padD, padColor, -padW / 2, 0.28, 0));
    root.add(makeBox(padT, 0.55, padD, padColor, padW / 2, 0.28, 0));
    const frontSeg = (padW - 2.6) / 2;
    root.add(makeBox(frontSeg, 0.55, padT, padColor, -(padW / 2 - frontSeg / 2), 0.28, padD / 2));
    root.add(makeBox(frontSeg, 0.55, padT, padColor, padW / 2 - frontSeg / 2, 0.28, padD / 2));

    // Welcome green entrance zone mat (like video's green pad at barrack door)
    root.add(makeBox(2.2, 0.06, 1.3, 0x4d7343, 0, 0.06, hd + 0.75, false));

    // 2) Interior floor
    root.add(makeBox(W - 0.2, 0.14, D - 0.2, 0x7d6447, 0, 0.09, 0, false));

    // 3) Walls (North, West, East, and South with Doorway)
    const wc = levelDef.wallColor;
    root.add(makeBox(W, H, wallT, wc, 0, H / 2, -hd + wallT / 2));
    root.add(makeBox(wallT, H, D, wc, -hw + wallT / 2, H / 2, 0));
    root.add(makeBox(wallT, H, D, wc, hw - wallT / 2, H / 2, 0));

    const sideWallW = (W - doorW) / 2;
    root.add(makeBox(sideWallW, H, wallT, wc, -(hw - sideWallW / 2), H / 2, hd - wallT / 2));
    root.add(makeBox(sideWallW, H, wallT, wc, hw - sideWallW / 2, H / 2, hd - wallT / 2));
    // Lintel above door
    root.add(makeBox(doorW, 0.55, wallT + 0.06, 0x3f362d, 0, H - 0.28, hd - wallT / 2));

    // Corner reinforcement pillars (stronger visual for Lv.2+)
    if (levelDef.level >= 2) {
      const pc = levelDef.level >= 4 ? 0x38414a : 0x575d63;
      [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]].forEach(([cx, cz]) => {
        root.add(makeBox(0.68, H + 0.2, 0.68, pc, cx, (H + 0.2) / 2, cz));
      });
    }

    // 4) Interior Furniture: Storage Chest & Workbench & Interior Lamp!
    const chestPos = new THREE.Vector3(-hw + 1.55, 0, -hd + 1.35);
    const chestGroup = new THREE.Group();
    chestGroup.position.copy(chestPos);
    chestGroup.add(makeBox(1.5, 0.85, 0.95, 0x8a572c, 0, 0.52, 0));
    chestGroup.add(makeBox(1.56, 0.16, 1.0, 0x5c391c, 0, 0.92, 0));
    chestGroup.add(makeBox(0.28, 0.26, 0.12, 0xe8ba48, 0, 0.72, 0.5, false));
    // Extra chest on higher levels
    if (levelDef.level >= 3) {
      chestGroup.add(makeBox(1.2, 0.78, 0.85, 0x784a24, 1.45, 0.48, 0));
      chestGroup.add(makeBox(0.24, 0.22, 0.1, 0xe8ba48, 1.45, 0.68, 0.45, false));
    }
    root.add(chestGroup);

    const benchPos = new THREE.Vector3(hw - 1.65, 0, -hd + 1.35);
    const benchGroup = new THREE.Group();
    benchGroup.position.copy(benchPos);
    benchGroup.add(makeBox(1.65, 0.88, 1.0, 0x5c4738, 0, 0.52, 0));
    benchGroup.add(makeBox(1.72, 0.14, 1.08, 0x7d604b, 0, 0.96, 0));
    // Blueprint paper + vise on workbench
    benchGroup.add(makeBox(0.65, 0.04, 0.48, 0x3b78b8, -0.25, 1.05, 0.05, false));
    benchGroup.add(makeBox(0.32, 0.2, 0.26, 0x8b96a3, 0.45, 1.12, -0.1));
    root.add(benchGroup);

    // Interior warm light so inside is always clearly visible at night!
    const interiorLight = new THREE.PointLight(0xffd796, 1.0, W + 4);
    interiorLight.position.set(0, H - 0.4, 0);
    root.add(interiorLight);

    // 5) Removable Roof Group (Corrugated olive barrack roof just like the video!)
    const roofGroup = new THREE.Group();
    const rc = levelDef.roofColor;
    const roofOver = 0.55;
    const rw = W + roofOver * 2;
    const rd = D + roofOver * 2;
    // Pitched blocky roof steps
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const frac = i / steps;
      const layerW = rw * (1 - frac * 0.75);
      const layerH = 0.36;
      const col = i % 2 === 0 ? rc : rc + 0x070905;
      roofGroup.add(makeBox(layerW, layerH, rd, col, 0, H + 0.18 + i * layerH, 0));
    }
    // Roof rib stripes (corrugated sheet look from the video)
    const ribCount = Math.floor(rd / 0.85);
    for (let r = 0; r < ribCount; r++) {
      const rz = -rd / 2 + 0.4 + r * (rd / ribCount);
      roofGroup.add(makeBox(rw * 0.96, 0.08, 0.16, 0x344022, 0, H + 0.38, rz, false));
    }
    // Level 5 golden emblem on roof
    if (levelDef.level >= 5) {
      roofGroup.add(makeBox(1.2, 0.22, 1.2, 0xe8b848, 0, H + 1.65, 0));
    }
    root.add(roofGroup);

    // 6) Tall Base Spotlight Poles (like the video's iconic tall poles casting pools of light at night!)
    const baseLights = [];
    const poleCoords = [
      [hw + 0.8, hd + 0.7],
      [-hw - 0.8, -hd - 0.7],
      [-hw - 0.8, hd + 0.7],
      [hw + 0.8, -hd - 0.7],
    ];
    for (let i = 0; i < levelDef.lightCount; i++) {
      const [px, pz] = poleCoords[i];
      root.add(makeBox(0.26, 6.2, 0.26, 0x262a2e, px, 3.1, pz));
      root.add(makeBox(1.1, 0.24, 0.45, 0x343a40, px, 6.2, pz));
      const bulb = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.12, 0.32),
        new THREE.MeshBasicMaterial({ color: 0xffe9a6 })
      );
      bulb.position.set(px, 6.06, pz);
      root.add(bulb);

      const pt = new THREE.PointLight(0xffdfa3, 0.3, 18 + levelDef.level * 2.5);
      pt.position.set(px, 5.6, pz);
      root.add(pt);
      baseLights.push(pt);
    }

    // 7) Flag pole on right side (seen in video!)
    const flagX = hw + 0.85;
    const flagZ = -0.5;
    root.add(makeBox(0.14, 4.2, 0.14, 0x3a4046, flagX, 2.1, flagZ));
    root.add(makeBox(1.2, 0.65, 0.08, levelDef.level >= 4 ? 0xd99b38 : 0x3a6b48, flagX + 0.6, 3.8, flagZ));

    root.userData = {
      roofGroup,
      baseLights,
      interiorLight,
      chestPos,
      benchPos,
      width: W,
      depth: D,
      doorW,
    };
    return root;
  }

  // --- Player-Placed Defenses & Traps ---
  function createStructureMesh(type) {
    const g = new THREE.Group();
    if (type === 'wood_wall') {
      g.add(makeBox(2.2, 1.25, 0.55, 0x8f5d32, 0, 0.62, 0));
      g.add(makeBox(2.3, 0.18, 0.65, 0x6b4322, 0, 1.0, 0));
      g.add(makeBox(2.3, 0.18, 0.65, 0x6b4322, 0, 0.35, 0));
      g.add(makeBox(0.28, 1.45, 0.65, 0x784c27, -0.9, 0.72, 0));
      g.add(makeBox(0.28, 1.45, 0.65, 0x784c27, 0.9, 0.72, 0));
    } else if (type === 'stone_wall') {
      g.add(makeBox(2.25, 1.45, 0.75, 0x747d85, 0, 0.72, 0));
      g.add(makeBox(0.7, 0.25, 0.8, 0x8c969f, -0.7, 1.52, 0));
      g.add(makeBox(0.7, 0.25, 0.8, 0x8c969f, 0.7, 1.52, 0));
      g.add(makeBox(2.3, 0.2, 0.82, 0x5a6269, 0, 0.15, 0));
    } else if (type === 'spike_trap') {
      g.add(makeBox(1.8, 0.14, 1.8, 0x6e4b2b, 0, 0.07, 0, false));
      const pts = [-0.55, 0, 0.55];
      for (const sx of pts) {
        for (const sz of pts) {
          g.add(makeBox(0.16, 0.5, 0.16, 0xc7d1db, sx, 0.32, sz));
        }
      }
    } else if (type === 'bear_trap') {
      g.add(makeBox(1.1, 0.12, 1.1, 0x5c6670, 0, 0.06, 0, false));
      g.add(makeBox(0.45, 0.16, 0.45, 0xd44636, 0, 0.12, 0, false));
      g.add(makeBox(1.0, 0.22, 0.14, 0xbec8d2, 0, 0.18, -0.45));
      g.add(makeBox(1.0, 0.22, 0.14, 0xbec8d2, 0, 0.18, 0.45));
    } else if (type === 'landmine') {
      g.add(makeBox(0.85, 0.18, 0.85, 0x525e4b, 0, 0.09, 0, false));
      const blink = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.12, 0.24),
        new THREE.MeshBasicMaterial({ color: 0xff4030 })
      );
      blink.position.set(0, 0.22, 0);
      g.add(blink);
    } else if (type === 'turret') {
      // Base
      g.add(makeBox(1.1, 0.28, 1.1, 0x454d54, 0, 0.14, 0));
      g.add(makeBox(0.45, 0.72, 0.45, 0x67727d, 0, 0.62, 0));
      // Rotating head
      const head = new THREE.Group();
      head.position.set(0, 1.15, 0);
      head.add(makeBox(0.68, 0.45, 0.82, 0x3b76b8, 0, 0, 0));
      head.add(makeBox(0.16, 0.16, 0.85, 0xc3cfd9, 0, 0.04, 0.65));
      const sensor = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.12, 0.1),
        new THREE.MeshBasicMaterial({ color: 0x52f287 })
      );
      sensor.position.set(0, 0.16, 0.42);
      head.add(sensor);
      g.add(head);
      g.userData.turretHead = head;
    }
    return g;
  }

  // --- Ground Loot Drop Mesh (Video's signature glowing green ring + vertical light pillar!) ---
  function createLootMesh(itemId) {
    const def = G.ITEMS[itemId];
    const g = new THREE.Group();
    const isRare =
      def &&
      (def.category === 'weapon' ||
        def.category === 'tool' ||
        def.category === 'armor' ||
        def.category === 'attachment');
    const ringColor = isRare ? 0x55e87a : 0x8be89e;
    const beamColor = isRare ? 0x6aff93 : 0xc8ffd4;

    // Ground ring
    const ringGeo = new THREE.RingGeometry(0.38, 0.52, 16);
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.07;
    g.add(ring);

    // Subtle vertical light beam
    const beamGeo = new THREE.CylinderGeometry(0.08, 0.24, isRare ? 2.4 : 1.5, 8, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: beamColor,
      transparent: true,
      opacity: isRare ? 0.28 : 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = isRare ? 1.2 : 0.78;
    g.add(beam);

    // Floating voxel package
    const colInt = def ? parseInt(def.color.replace('#', '0x'), 16) : 0xcccccc;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(isRare ? 0.52 : 0.38, isRare ? 0.34 : 0.34, isRare ? 0.52 : 0.38),
      new THREE.MeshLambertMaterial({ color: colInt })
    );
    box.position.y = 0.38;
    box.castShadow = true;
    g.add(box);

    g.userData = { box, ring, beam };
    return g;
  }

  G.Voxels = {
    makeBox,
    createGroundMesh,
    createPlayerMesh,
    updatePlayerHeldMesh,
    createZombieMesh,
    createTreeMesh,
    createRockMesh,
    createPropMesh,
    createHouseMesh,
    createStructureMesh,
    createLootMesh,
  };
})(window.Game);
