// ============================================================
// VOXEL BARRACK DEFENSE - Core Game Loop, Combat, Waves, AI & Gathering
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  class GameEngine {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.world = new G.WorldManager(this.canvas);
      this.inv = new G.InventorySystem();
      this.net = new G.NetManager(this);
      this.ui = null; // linked from ui.js
      this.nextZombieId = 1;

      this.state = 'title'; // 'title' | 'playing' | 'paused' | 'gameover'
      this.modalOpen = null; // null | 'inventory' | 'chest' | 'workbench'
      this.playerName = '兵士';

      // Player state
      this.player = {
        x: 0,
        z: 5.5,
        yaw: 0,
        hp: 100,
        maxHp: 100,
        speed: 6.8,
        radius: 0.45,
        mesh: null,
        walkPhase: 0,
        fireCooldown: 0,
        reloadTimer: 0,
        reloadMax: 0,
        reloadingSlot: -1,
        swingTimer: 0,
        muzzleTimer: 0,
        invulnTimer: 0,
        insideHouse: false,
      };

      // House state
      this.house = {
        levelIndex: 0,
        hp: G.HOUSE_LEVELS[0].maxHp,
        maxHp: G.HOUSE_LEVELS[0].maxHp,
        hitFlash: 0,
      };

      // Wave & Score state
      this.wave = 1;
      this.isNight = false;
      this.wavePhase = 'prep'; // 'prep' | 'combat'
      this.prepTimer = 6.0;
      this.spawnQueue = [];
      this.spawnTimer = 0;
      this.zombies = [];
      this.drops = [];
      this.kills = 0;
      this.score = 0;
      this.droppedAxeOnce = false;
      this.droppedPickOnce = false;

      // Input state
      this.keys = {};
      this.mouse = {
        screenX: window.innerWidth / 2,
        screenY: window.innerHeight / 2,
        worldX: 0,
        worldZ: 0,
        downLeft: false,
        downRight: false,
        justPressedLeft: false,
      };
      this.buildRotY = 0;

      // Raycasting plane (y = 0)
      this.raycaster = new THREE.Raycaster();
      this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

      // Build initial title background world
      this.world.resetWorld();
      this.player.mesh = G.Voxels.createPlayerMesh();
      this.player.mesh.position.set(0, 0, 5.5);
      this.world.scene.add(this.player.mesh);

      this.bindInputs();
      this.lastTime = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    bindInputs() {
      window.addEventListener('keydown', (e) => {
        if (this.state === 'title') return;
        const code = e.code;

        if (code === 'Escape') {
          e.preventDefault();
          if (this.modalOpen) {
            this.closeModal();
          } else if (this.state === 'playing') {
            this.state = 'paused';
            this.ui.showPause(true);
          } else if (this.state === 'paused') {
            this.state = 'playing';
            this.ui.showPause(false);
          }
          return;
        }

        if (this.state !== 'playing') return;

        if (code === 'Tab' || code === 'KeyI') {
          e.preventDefault();
          if (this.modalOpen) {
            this.closeModal();
          } else {
            this.openModal(this.player.insideHouse ? 'workbench' : 'inventory');
          }
          return;
        }

        if (code === 'KeyE') {
          e.preventDefault();
          if (this.modalOpen) {
            this.closeModal();
          } else {
            this.handleInteract();
          }
          return;
        }

        if (this.modalOpen) return;

        this.keys[code] = true;

        if (code === 'KeyF') {
          this.tryPickupNearest();
        } else if (code === 'KeyR') {
          const sel = this.inv.getSelectedItem();
          if (sel && G.ITEMS[sel.id].category === 'buildable') {
            this.buildRotY = (this.buildRotY + Math.PI / 2) % (Math.PI * 2);
          } else {
            this.startReload();
          }
        } else if (code === 'KeyQ') {
          this.buildRotY = (this.buildRotY + Math.PI / 2) % (Math.PI * 2);
        } else if (code === 'KeyG') {
          if (this.wavePhase === 'prep') {
            this.prepTimer = 0.05;
          }
        } else if (code.startsWith('Digit')) {
          const num = parseInt(code.replace('Digit', ''), 10);
          if (num >= 1 && num <= this.inv.hotbarSize) {
            this.selectHotbar(num - 1);
          }
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });

      window.addEventListener('mousemove', (e) => {
        this.mouse.screenX = e.clientX;
        this.mouse.screenY = e.clientY;
        if (this.ui) this.ui.updateReticle(e.clientX, e.clientY);
      });

      this.canvas.addEventListener('mousedown', (e) => {
        G.sound.init();
        if (this.state !== 'playing' || this.modalOpen) return;
        if (e.button === 0) {
          this.mouse.downLeft = true;
          this.mouse.justPressedLeft = true;
        } else if (e.button === 2) {
          this.mouse.downRight = true;
          this.handleRightClickAction();
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.mouse.downLeft = false;
        if (e.button === 2) this.mouse.downRight = false;
      });

      window.addEventListener('contextmenu', (e) => {
        if (e.target === this.canvas) e.preventDefault();
      });

      window.addEventListener(
        'wheel',
        (e) => {
          if (this.state !== 'playing' || this.modalOpen) return;
          const dir = e.deltaY > 0 ? 1 : -1;
          const next = (this.inv.selectedHotbar + dir + this.inv.hotbarSize) % this.inv.hotbarSize;
          this.selectHotbar(next);
        },
        { passive: true }
      );
    }

    startGame(callsign, isOnlineJoin) {
      G.sound.init();
      if (!isOnlineJoin && this.net.isOnline()) {
        this.net.disconnect();
      }
      this.playerName = (callsign || '兵士').trim() || '兵士';
      this.inv.reset();
      this.world.resetWorld();

      // Clear zombies & drops
      this.zombies.forEach((z) => this.world.scene.remove(z.mesh));
      this.zombies = [];
      this.drops.forEach((d) => this.world.scene.remove(d.mesh));
      this.drops = [];

      // Reset player
      this.player.x = 0;
      this.player.z = 5.4;
      this.player.yaw = 0;
      this.player.hp = 100;
      this.player.maxHp = 100;
      this.player.fireCooldown = 0;
      this.player.reloadTimer = 0;
      this.player.swingTimer = 0;
      this.player.insideHouse = false;

      // Reset house
      this.house.levelIndex = 0;
      this.house.maxHp = G.HOUSE_LEVELS[0].maxHp;
      this.house.hp = this.house.maxHp;
      this.house.hitFlash = 0;

      // Reset waves
      this.wave = 1;
      this.isNight = false;
      this.wavePhase = 'prep';
      this.prepTimer = 6.0;
      this.spawnQueue = [];
      this.kills = 0;
      this.score = 0;
      this.droppedAxeOnce = false;
      this.droppedPickOnce = false;

      this.syncPlayerVisuals();
      this.state = 'playing';
      this.modalOpen = null;
      this.ui.onGameStart();
      this.ui.pushNotice('サバイバル開始！ゾンビから家を守り抜け', 'info');
      this.ui.pushNotice('家の南口から中に入り、チェストや作業台を使えます', 'info');
    }

    selectHotbar(index) {
      if (this.inv.selectedHotbar === index) return;
      this.inv.selectedHotbar = index;
      this.player.reloadTimer = 0;
      this.syncPlayerVisuals();
      this.ui.renderHotbar();
      this.ui.renderAmmoPanel();
    }

    syncPlayerVisuals() {
      const m = this.player.mesh;
      if (!m) return;
      G.Voxels.updatePlayerHeldMesh(m, this.inv.getSelectedItem());
      const ud = m.userData;
      const headItem = this.inv.equip.head;
      const bodyItem = this.inv.equip.body;
      ud.vestMesh.visible = !!bodyItem;
      ud.helmetGroup.visible = !!headItem;
      ud.cap.visible = !headItem;
      ud.brim.visible = !headItem;
      ud.headlamp.visible = !!(headItem && G.ITEMS[headItem.id].hasLight);
    }

    openModal(type) {
      this.modalOpen = type;
      this.keys = {};
      this.mouse.downLeft = false;
      this.mouse.downRight = false;
      this.world.updatePlacementGhost(null);
      this.ui.openModal(type);
    }

    closeModal() {
      this.modalOpen = null;
      this.syncPlayerVisuals();
      this.ui.closeModal();
    }

    handleInteract() {
      // Check proximity to chest or workbench inside house
      if (this.player.insideHouse) {
        const cp = this.world.getChestWorldPos();
        const bp = this.world.getBenchWorldPos();
        const dc = Math.hypot(this.player.x - cp.x, this.player.z - cp.z);
        const db = Math.hypot(this.player.x - bp.x, this.player.z - bp.z);
        if (dc < 2.8 && dc <= db) {
          this.openModal('chest');
          return;
        }
        if (db < 2.8) {
          this.openModal('workbench');
          return;
        }
        // Anywhere inside house opens workbench/chest menu conveniently
        this.openModal('chest');
        return;
      }

      // Outside: if near door, guide player inside or step in
      const b = this.world.houseBounds;
      if (Math.abs(this.player.x) < 2.4 && Math.abs(this.player.z - (b.hd + 1.0)) < 2.0) {
        this.player.z = b.hd - 1.1;
        this.player.x = 0;
        return;
      }

      // Otherwise try picking up loot if nearby
      this.tryPickupNearest();
    }

    handleRightClickAction() {
      const sel = this.inv.getSelectedItem();
      if (!sel) return;
      const def = G.ITEMS[sel.id];
      if (def.category === 'consumable') {
        this.useConsumable('hotbar', this.inv.selectedHotbar);
      } else if (def.category === 'buildable') {
        this.buildRotY = (this.buildRotY + Math.PI / 2) % (Math.PI * 2);
      }
    }

    useConsumable(cont, idx) {
      const item = this.inv.getSlot(cont, idx);
      if (!item) return false;
      const def = G.ITEMS[item.id];
      if (!def || def.category !== 'consumable') return false;
      if (def.healAmount) {
        if (this.player.hp >= this.player.maxHp) {
          this.ui.pushNotice('HPはすでに満タンです', 'warn');
          return false;
        }
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + def.healAmount);
        item.count -= 1;
        if (item.count <= 0) this.inv.setSlot(cont, idx, null);
        G.sound.playPickup();
        this.world.spawnParticles(this.player.x, 1.2, this.player.z, 0x4de67b, 10, 2.5, 0.14);
        this.ui.pushNotice(`HPを ${def.healAmount} 回復した`, 'good');
        this.ui.renderAll();
        this.syncPlayerVisuals();
        return true;
      }
      return false;
    }

    // --- Crafting, House Upgrade & House Repair ---
    craftRecipe(recipeId) {
      const rec = G.RECIPES.find((r) => r.id === recipeId);
      if (!rec) return false;
      const includeChest = this.player.insideHouse;
      if (!this.inv.hasMaterials(rec.cost, includeChest)) {
        this.ui.pushNotice('素材が不足しています', 'warn');
        return false;
      }
      const def = G.ITEMS[rec.result];
      // Verify inventory space before consuming
      const added = this.inv.addItem(rec.result, rec.count);
      if (added <= 0) {
        this.ui.pushNotice('インベントリに空きがありません', 'warn');
        return false;
      }
      this.inv.consumeMaterials(rec.cost, includeChest);
      G.sound.playBuild();
      this.ui.pushNotice(`${def.name} x${added} を作成した`, 'good');
      this.syncPlayerVisuals();
      this.ui.renderAll();
      return true;
    }

    upgradeHouse() {
      const nextIdx = this.house.levelIndex + 1;
      if (nextIdx >= G.HOUSE_LEVELS.length) return false;
      const nextDef = G.HOUSE_LEVELS[nextIdx];
      const includeChest = this.player.insideHouse;
      if (!this.inv.hasMaterials(nextDef.cost, includeChest)) {
        this.ui.pushNotice('家のレベルアップに必要な素材が不足しています', 'warn');
        return false;
      }
      this.inv.consumeMaterials(nextDef.cost, includeChest);

      const hpGain = nextDef.maxHp - this.house.maxHp;
      this.house.levelIndex = nextIdx;
      this.house.maxHp = nextDef.maxHp;
      this.house.hp = Math.min(this.house.maxHp, this.house.hp + hpGain + 300);

      this.inv.expandChest(nextDef.chestSlots);
      this.world.buildHouse(nextIdx);
      this.world.setHouseRoofHidden(this.player.insideHouse);

      G.sound.playLevelUp();
      this.world.spawnParticles(0, 2.5, 0, 0xf0b040, 28, 6, 0.24);
      this.ui.pushNotice(
        `家が Lv.${nextDef.level}「${nextDef.name}」に拡大・強化された！`,
        'good'
      );
      this.net.sendAction('house_upgrade', { levelIndex: nextIdx, hp: this.house.hp, maxHp: this.house.maxHp });
      this.ui.renderAll();
      return true;
    }

    repairHouse() {
      if (this.house.hp >= this.house.maxHp) {
        this.ui.pushNotice('家の耐久値は満タンです', 'info');
        return false;
      }
      const cost = { wood: 4, stone: 2 };
      const includeChest = this.player.insideHouse;
      if (!this.inv.hasMaterials(cost, includeChest)) {
        this.ui.pushNotice('修理には 木材x4・石材x2 が必要です', 'warn');
        return false;
      }
      this.inv.consumeMaterials(cost, includeChest);
      const heal = Math.round(this.house.maxHp * 0.25);
      this.house.hp = Math.min(this.house.maxHp, this.house.hp + heal);
      G.sound.playBuild();
      this.world.spawnParticles(0, 1.5, this.world.houseBounds.hd, 0x55e87a, 14, 3.5, 0.18);
      this.ui.pushNotice(`家の耐久値を +${heal} 修理した`, 'good');
      this.net.sendAction('house_repair', { hp: this.house.hp });
      this.ui.renderAll();
      return true;
    }

    syncChestToPeers() {
      if (!this.net.isOnline()) return;
      this.net.sendAction('chest_sync', { chest: this.inv.chest });
    }

    // --- Reloading ---
    startReload() {
      const sel = this.inv.getSelectedItem();
      if (!sel) return;
      const stats = this.inv.getWeaponStats(sel);
      if (!stats) return;
      if (this.player.reloadTimer > 0) return;
      if (sel.ammo >= stats.magSize) return;
      const avail = this.inv.countItem(stats.ammoType, false);
      if (avail <= 0) {
        this.ui.pushNotice(`${G.ITEMS[stats.ammoType].name} がありません！`, 'warn');
        return;
      }
      this.player.reloadTimer = stats.reloadTime;
      this.player.reloadMax = stats.reloadTime;
      this.player.reloadingSlot = this.inv.selectedHotbar;
      G.sound.playReload();
    }

    finishReload() {
      const sel = this.inv.hotbar[this.player.reloadingSlot];
      if (!sel) return;
      const stats = this.inv.getWeaponStats(sel);
      if (!stats) return;
      const needed = stats.magSize - sel.ammo;
      const avail = this.inv.countItem(stats.ammoType, false);
      const load = Math.min(needed, avail);
      if (load > 0) {
        this.inv.consumeItem(stats.ammoType, load, false);
        sel.ammo += load;
      }
      this.ui.renderAmmoPanel();
      this.ui.renderHotbar();
    }

    // --- Shooting, Melee, Gathering & Building ---
    handlePrimaryAction() {
      const sel = this.inv.getSelectedItem();
      if (!sel) return;
      const def = G.ITEMS[sel.id];
      if (!def) return;

      // 1) Buildable placement
      if (def.category === 'buildable') {
        if (!this.mouse.justPressedLeft) return;
        const gx = Math.round(this.mouse.worldX);
        const gz = Math.round(this.mouse.worldZ);
        const distP = Math.hypot(gx - this.player.x, gz - this.player.z);
        if (distP > 11) {
          this.ui.pushNotice('もう少し近くに設置してください', 'warn');
          return;
        }
        if (!this.world.canPlaceStructure(gx, gz)) {
          this.ui.pushNotice('ここには設置できません', 'warn');
          return;
        }
        this.world.placeStructure(sel.id, gx, gz, this.buildRotY);
        this.net.sendAction('place_structure', { itemId: sel.id, x: gx, z: gz, rotY: this.buildRotY });
        sel.count -= 1;
        if (sel.count <= 0) {
          this.inv.hotbar[this.inv.selectedHotbar] = null;
          this.syncPlayerVisuals();
        }
        G.sound.playBuild();
        this.world.spawnParticles(gx, 0.5, gz, 0xd4c39c, 10, 3.0, 0.16);
        this.ui.renderHotbar();
        this.ui.renderAmmoPanel();
        return;
      }

      // 2) Consumable
      if (def.category === 'consumable') {
        if (this.mouse.justPressedLeft) {
          this.useConsumable('hotbar', this.inv.selectedHotbar);
        }
        return;
      }

      if (this.player.fireCooldown > 0) return;

      // 3) Melee / Gathering Tools (Axe, Pickaxe, Knife)
      if (def.weaponType === 'melee') {
        this.performMeleeOrGather(def);
        return;
      }

      // 4) Firearms
      if (def.weaponType === 'gun') {
        if (this.player.reloadTimer > 0) return;
        const stats = this.inv.getWeaponStats(sel);
        if (!stats.auto && !this.mouse.justPressedLeft) return;
        if (sel.ammo <= 0) {
          this.startReload();
          return;
        }
        this.fireGun(sel, stats);
      }
    }

    fireGun(itemInst, stats) {
      itemInst.ammo -= 1;
      this.player.fireCooldown = stats.fireRate;
      this.player.muzzleTimer = 0.05;
      this.player.mesh.userData.muzzleFlash.visible = true;
      G.sound.playShoot(itemInst.id);

      const muzzleX = this.player.x + Math.sin(this.player.yaw) * 0.9;
      const muzzleZ = this.player.z + Math.cos(this.player.yaw) * 0.9;

      for (let p = 0; p < stats.pellets; p++) {
        const spreadAngle = (Math.random() - 0.5) * stats.spread * 2;
        const angle = this.player.yaw + spreadAngle;
        const dx = Math.sin(angle);
        const dz = Math.cos(angle);

        let endX = muzzleX + dx * stats.range;
        let endZ = muzzleZ + dz * stats.range;

        // Find zombies hit along ray segment
        const hits = [];
        for (const z of this.zombies) {
          if (z.dead) continue;
          const vx = z.x - muzzleX;
          const vz = z.z - muzzleZ;
          const proj = vx * dx + vz * dz;
          if (proj < 0 || proj > stats.range) continue;
          const perp = Math.abs(vx * dz - vz * dx);
          if (perp <= z.radius + 0.35) {
            hits.push({ z, dist: proj });
          }
        }
        hits.sort((a, b) => a.dist - b.dist);

        // Check if a solid prop (like truck) blocks earlier
        let maxDist = stats.range;
        for (const pr of this.world.props) {
          if (pr.kind !== 'truck') continue;
          const vx = pr.x - muzzleX;
          const vz = pr.z - muzzleZ;
          const proj = vx * dx + vz * dz;
          if (proj > 0 && proj < maxDist) {
            const perp = Math.abs(vx * dz - vz * dx);
            if (perp < pr.radius * 0.8) maxDist = proj;
          }
        }

        let pierceLeft = stats.pierce || 1;
        for (const h of hits) {
          if (h.dist > maxDist) break;
          this.damageZombie(h.z, stats.damage, dx, dz);
          pierceLeft--;
          if (pierceLeft <= 0) {
            endX = muzzleX + dx * h.dist;
            endZ = muzzleZ + dz * h.dist;
            break;
          }
        }

        if (pierceLeft > 0 && maxDist < stats.range) {
          endX = muzzleX + dx * maxDist;
          endZ = muzzleZ + dz * maxDist;
        }

        this.world.spawnTracer(muzzleX, 1.05, muzzleZ, endX, 1.05, endZ, 0xfff8cf);
        this.net.sendAction('tracer', { fx: muzzleX, fz: muzzleZ, tx: endX, tz: endZ, weaponId: itemInst.id });
      }

      if (itemInst.ammo === 0) {
        this.startReload();
      }
      this.ui.renderAmmoPanel();
      this.ui.renderHotbar();
    }

    performMeleeOrGather(def) {
      this.player.fireCooldown = def.fireRate;
      this.player.swingTimer = 0.22;
      G.sound.playSwing();

      const range = def.range || 2.8;
      const fx = Math.sin(this.player.yaw);
      const fz = Math.cos(this.player.yaw);

      // 1) Check zombies in front arc
      let hitAnything = false;
      for (const z of this.zombies) {
        if (z.dead) continue;
        const dx = z.x - this.player.x;
        const dz = z.z - this.player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= range + z.radius) {
          const dot = (dx * fx + dz * fz) / (dist || 1);
          if (dot > 0.2) {
            this.damageZombie(z, def.damage, fx, fz);
            hitAnything = true;
          }
        }
      }

      // 2) Check harvestable trees & rocks in front arc!
      for (let i = this.world.resources.length - 1; i >= 0; i--) {
        const r = this.world.resources[i];
        const dx = r.x - this.player.x;
        const dz = r.z - this.player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= range + r.radius + 0.5) {
          const dot = (dx * fx + dz * fz) / (dist || 1);
          if (dot > 0.25) {
            const power =
              r.type === 'tree' ? (def.woodPower || 1) * 4 : (def.stonePower || 1) * 4;
            r.hp -= power;
            r.shake = 1.0;
            hitAnything = true;
            G.sound.playHarvest(r.type === 'tree' ? 'wood' : 'stone');
            this.world.spawnParticles(
              r.x,
              1.1,
              r.z,
              r.type === 'tree' ? 0x8f5b31 : 0x9aa4ad,
              7,
              3.5,
              0.16
            );

            // Bonus feedback if using wrong tool
            if (r.type === 'tree' && def.toolType !== 'axe' && r.hp > 0) {
              // Still works slowly, axe is much faster
            }

            if (r.hp <= 0) {
              this.harvestResourceDestroy(r, i, def);
            }
            break;
          }
        }
      }
      return hitAnything;
    }

    harvestResourceDestroy(r, index, toolDef) {
      this.world.scene.remove(r.mesh);
      this.world.resources.splice(index, 1);

      if (r.type === 'tree') {
        const qty = toolDef.toolType === 'axe' ? 5 + Math.floor(Math.random() * 4) : 2;
        this.spawnDrop('wood', qty, r.x, r.z);
        this.world.spawnParticles(r.x, 1.5, r.z, 0x225e3d, 14, 4.2, 0.22);
      } else {
        const qty = toolDef.toolType === 'pickaxe' ? 5 + Math.floor(Math.random() * 4) : 2;
        this.spawnDrop('stone', qty, r.x, r.z);
        if (r.hasOre) {
          const scrapQty = toolDef.toolType === 'pickaxe' ? 3 + Math.floor(Math.random() * 3) : 1;
          this.spawnDrop('scrap', scrapQty, r.x + 0.6, r.z + 0.4);
          if (Math.random() < 0.35) {
            this.spawnDrop('electronics', 1, r.x - 0.5, r.z - 0.4);
          }
        }
        this.world.spawnParticles(r.x, 1.0, r.z, 0x808991, 14, 4.2, 0.2);
      }
    }

    // --- Waves & Zombie Spawning ---
    startWave(waveNum) {
      this.wave = waveNum;
      this.wavePhase = 'combat';
      // Alternate Day & Night! Odd waves = Day, Even waves = Night (just like video's intense night raids)
      this.isNight = waveNum % 2 === 0;
      this.world.setNightMode(this.isNight);

      const totalCount = Math.floor(6 + waveNum * 4 + waveNum * waveNum * 0.4);
      this.spawnQueue = [];

      for (let i = 0; i < totalCount; i++) {
        const r = Math.random();
        let type = 'normal';
        if (waveNum >= 4 && r < 0.16) type = 'brute';
        else if (waveNum >= 3 && r < 0.36) type = 'dog';
        else if (waveNum >= 2 && r < 0.58) type = 'fast';
        this.spawnQueue.push(type);
      }

      // Boss spawn on Wave 3, 5, 6, 8, 9, ...
      if (waveNum >= 3 && (waveNum % 3 === 0 || waveNum >= 6)) {
        const bossCount = waveNum >= 8 ? 2 : 1;
        for (let b = 0; b < bossCount; b++) {
          this.spawnQueue.push('boss');
        }
      }

      this.spawnTimer = 0.5;
      this.ui.pushNotice(
        `ウェーブ ${waveNum} 開始！（${this.isNight ? '夜襲' : '昼戦'}・敵 ${this.spawnQueue.length}体）`,
        this.isNight ? 'warn' : 'info'
      );
      this.ui.renderWaveHUD();
    }

    spawnZombie(typeId) {
      const def = G.ZOMBIE_TYPES[typeId] || G.ZOMBIE_TYPES.normal;
      const waveScaleHp = 1 + (this.wave - 1) * 0.22;
      const waveScaleDmg = 1 + (this.wave - 1) * 0.14;
      const waveScaleSpd = Math.min(1.42, 1 + (this.wave - 1) * 0.045);

      const angle = Math.random() * Math.PI * 2;
      const dist = 34 + Math.random() * 14;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;

      const mesh = G.Voxels.createZombieMesh(def);
      mesh.position.set(x, 0, z);
      this.world.scene.add(mesh);

      const maxHp = Math.round(def.hp * waveScaleHp);
      this.zombies.push({
        id: 'z' + this.nextZombieId++,
        typeId,
        def,
        name: def.name,
        isBoss: !!def.isBoss,
        x,
        z,
        yaw: 0,
        hp: maxHp,
        maxHp,
        speed: def.speed * waveScaleSpd,
        damage: Math.round(def.damage * waveScaleDmg),
        houseDamage: Math.round(def.houseDamage * waveScaleDmg),
        attackRate: def.attackRate,
        attackCooldown: 0,
        radius: 0.48 * (def.scale || 1),
        walkPhase: Math.random() * 10,
        rootTimer: 0,
        slowTimer: 0,
        hitFlash: 0,
        dead: false,
        mesh,
      });
    }

    damageZombie(z, amount, knockX, knockZ, fromRemote) {
      if (z.dead) return;
      if (!fromRemote && this.net.isOnline() && !this.net.isHost()) {
        // Guest notifies host to apply authoritative damage
        this.net.sendAction('damage_zombie', { id: z.id, amount, kx: knockX || 0, kz: knockZ || 0 });
      }
      z.hp -= amount;
      z.hitFlash = 0.12;
      G.sound.playHit();

      // Knockback
      const kb = z.isBoss ? 0.12 : 0.35;
      z.x += (knockX || 0) * kb;
      z.z += (knockZ || 0) * kb;

      // Red voxel blood splatter
      this.world.spawnParticles(z.x, 1.1, z.z, 0xb8211c, 5, 3.2, 0.14);

      if (z.hp <= 0) {
        z.dead = true;
        this.kills++;
        this.score += z.def.score * Math.max(1, Math.floor(1 + this.wave * 0.25));
        this.world.spawnParticles(z.x, 1.0, z.z, 0x9c1c18, z.isBoss ? 22 : 11, 4.5, 0.18);
        this.world.scene.remove(z.mesh);
        this.spawnZombieDrops(z);
        this.ui.renderStatusHUD();
      }
    }

    // --- Loot Drops from Killed Zombies ---
    spawnZombieDrops(z) {
      const roll = Math.random();

      // Early-game guarantee: drop Pickaxe and Axe quickly so player can gather trees & rocks!
      if (!this.droppedAxeOnce && this.kills >= 2) {
        this.droppedAxeOnce = true;
        this.spawnDrop('axe', 1, z.x, z.z);
        this.spawnDrop('wood', 4, z.x + 0.5, z.z + 0.3);
        return;
      }
      if (!this.droppedPickOnce && this.kills >= 4) {
        this.droppedPickOnce = true;
        this.spawnDrop('pickaxe', 1, z.x, z.z);
        this.spawnDrop('stone', 4, z.x - 0.5, z.z + 0.3);
        return;
      }

      // Boss always drops rich loot + high-tier weapon or attachment!
      if (z.isBoss) {
        const bossWeapons = ['rifle', 'marksman', 'shotgun', 'smg'];
        const w = bossWeapons[Math.floor(Math.random() * bossWeapons.length)];
        this.spawnDrop(w, 1, z.x, z.z);
        this.spawnDrop('scrap', 8 + this.wave * 2, z.x + 0.8, z.z);
        this.spawnDrop('electronics', 3 + Math.floor(this.wave / 2), z.x - 0.8, z.z);
        this.spawnDrop('ammo_rifle', 30, z.x, z.z + 0.8);
        return;
      }

      // Guaranteed material or ammo drop (80%)
      if (roll < 0.85) {
        const matRoll = Math.random();
        if (matRoll < 0.26) this.spawnDrop('wood', 2 + Math.floor(Math.random() * 4), z.x, z.z);
        else if (matRoll < 0.48) this.spawnDrop('stone', 2 + Math.floor(Math.random() * 4), z.x, z.z);
        else if (matRoll < 0.72) this.spawnDrop('scrap', 2 + Math.floor(Math.random() * 3), z.x, z.z);
        else if (matRoll < 0.86) this.spawnDrop('gunpowder', 2 + Math.floor(Math.random() * 3), z.x, z.z);
        else this.spawnDrop('electronics', 1 + Math.floor(Math.random() * 2), z.x, z.z);
      }

      // Ammo drop chance
      if (Math.random() < 0.36) {
        const ar = Math.random();
        const ammoId = ar < 0.45 ? 'ammo_9mm' : ar < 0.72 ? 'ammo_shell' : 'ammo_rifle';
        const qty = ammoId === 'ammo_shell' ? 6 : 16;
        this.spawnDrop(ammoId, qty, z.x + 0.45, z.z - 0.35);
      }

      // Special gear / weapon / tool / attachment drop chance
      const specialRoll = Math.random();
      if (specialRoll < 0.14 + Math.min(0.08, this.wave * 0.01)) {
        const pool = [
          'smg',
          'shotgun',
          'axe',
          'pickaxe',
          'medkit',
          'helmet',
          'light_helmet',
          'vest',
          'att_dot_sight',
          'att_tac_light',
          'att_ext_mag',
          'att_muzzle',
        ];
        if (this.wave >= 2) pool.push('rifle', 'rifle');
        if (this.wave >= 3) pool.push('marksman');
        const pick = pool[Math.floor(Math.random() * pool.length)];
        this.spawnDrop(pick, 1, z.x - 0.45, z.z + 0.4);
      }
    }

    spawnDrop(itemId, count, x, z) {
      const def = G.ITEMS[itemId];
      if (!def) return;
      const mesh = G.Voxels.createLootMesh(itemId);
      mesh.position.set(x, 0, z);
      this.world.scene.add(mesh);
      this.drops.push({
        itemId,
        count: def.stackable ? count : 1,
        x,
        z,
        age: 0,
        mesh,
      });
    }

    tryPickupNearest() {
      let pickedAny = false;
      // Pick up all drops within 2.5m radius (starting with closest) so looting feels snappy!
      this.drops.sort(
        (a, b) =>
          Math.hypot(a.x - this.player.x, a.z - this.player.z) -
          Math.hypot(b.x - this.player.x, b.z - this.player.z)
      );

      for (let i = 0; i < this.drops.length; i++) {
        const d = this.drops[i];
        const dist = Math.hypot(d.x - this.player.x, d.z - this.player.z);
        if (dist > 2.6) break;

        const added = this.inv.addItem(d.itemId, d.count);
        if (added > 0) {
          d.count -= added;
          pickedAny = true;
          const def = G.ITEMS[d.itemId];
          this.ui.pushNotice(
            `${def.name}${def.stackable ? ' x' + added : ''} を入手`,
            def.category === 'weapon' || def.category === 'tool' ? 'good' : 'loot'
          );
          if (d.count <= 0) {
            this.world.scene.remove(d.mesh);
            this.drops.splice(i, 1);
            i--;
          }
          // Only pick one non-stackable or multiple stackables cleanly
          if (!def.stackable) break;
        } else {
          this.ui.pushNotice('インベントリがいっぱいです！家のチェストに預けてください', 'warn');
          break;
        }
      }

      if (pickedAny) {
        G.sound.playPickup();
        this.syncPlayerVisuals();
        this.ui.renderHotbar();
        this.ui.renderAmmoPanel();
      }
    }

    // --- Update Loops ---
    updatePlaying(dt) {
      // 1) Update raycast mouse world position
      const ndcX = (this.mouse.screenX / window.innerWidth) * 2 - 1;
      const ndcY = -(this.mouse.screenY / window.innerHeight) * 2 + 1;
      this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.world.camera);
      const hitPt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.groundPlane, hitPt)) {
        this.mouse.worldX = hitPt.x;
        this.mouse.worldZ = hitPt.z;
      }

      // 2) Player movement & aiming (if no modal open)
      if (!this.modalOpen) {
        let mx = 0;
        let mz = 0;
        if (this.keys['KeyW'] || this.keys['ArrowUp']) mz -= 1;
        if (this.keys['KeyS'] || this.keys['ArrowDown']) mz += 1;
        if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
        if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;

        const len = Math.hypot(mx, mz);
        if (len > 0) {
          mx /= len;
          mz /= len;
          this.player.x += mx * this.player.speed * dt;
          this.player.z += mz * this.player.speed * dt;
          this.player.walkPhase += dt * 11;
        } else {
          this.player.walkPhase = 0;
        }

        this.world.resolveEntityCollision(this.player, this.player.radius, true);

        // Aim toward mouse cursor
        this.player.yaw = Math.atan2(
          this.mouse.worldX - this.player.x,
          this.mouse.worldZ - this.player.z
        );

        // Check whether player is inside the house -> auto-hide roof to reveal interior & chest!
        const nowInside = this.world.isPointInsideHouse(this.player.x, this.player.z);
        if (nowInside !== this.player.insideHouse) {
          this.player.insideHouse = nowInside;
          this.world.setHouseRoofHidden(nowInside);
        }

        // Primary action (shoot / swing / build)
        if (this.mouse.downLeft || this.mouse.justPressedLeft) {
          this.handlePrimaryAction();
        }
        this.mouse.justPressedLeft = false;

        // Placement preview ghost
        const sel = this.inv.getSelectedItem();
        if (sel && G.ITEMS[sel.id].category === 'buildable') {
          const gx = Math.round(this.mouse.worldX);
          const gz = Math.round(this.mouse.worldZ);
          const valid =
            Math.hypot(gx - this.player.x, gz - this.player.z) <= 11 &&
            this.world.canPlaceStructure(gx, gz);
          this.world.updatePlacementGhost(G.ITEMS[sel.id].buildType, gx, gz, this.buildRotY, valid);
        } else {
          this.world.updatePlacementGhost(null);
        }
      }

      // Timers
      if (this.player.fireCooldown > 0) this.player.fireCooldown -= dt;
      if (this.player.invulnTimer > 0) this.player.invulnTimer -= dt;
      if (this.house.hitFlash > 0) this.house.hitFlash -= dt;

      if (this.player.muzzleTimer > 0) {
        this.player.muzzleTimer -= dt;
        if (this.player.muzzleTimer <= 0) {
          this.player.mesh.userData.muzzleFlash.visible = false;
        }
      }

      if (this.player.reloadTimer > 0) {
        this.player.reloadTimer -= dt;
        if (this.player.reloadTimer <= 0) {
          this.player.reloadTimer = 0;
          this.finishReload();
        }
      }

      // Animate player mesh
      const pm = this.player.mesh;
      pm.position.set(this.player.x, 0, this.player.z);
      pm.rotation.y = this.player.yaw;
      const swingLeg = Math.sin(this.player.walkPhase) * 0.45;
      pm.userData.legL.rotation.x = swingLeg;
      pm.userData.legR.rotation.x = -swingLeg;

      if (this.player.swingTimer > 0) {
        this.player.swingTimer = Math.max(0, this.player.swingTimer - dt);
        const t = this.player.swingTimer / 0.22;
        pm.userData.armR.rotation.y = Math.sin(t * Math.PI) * 1.25;
      } else {
        pm.userData.armR.rotation.y = 0;
      }

      // 3) Wave progression & spawning (Authoritative host only when online)
      if (this.net.isHost()) {
        if (this.wavePhase === 'prep') {
          this.prepTimer -= dt;
          if (this.prepTimer <= 0) {
            this.startWave(this.wave);
          }
        } else {
          if (this.spawnQueue.length > 0) {
            this.spawnTimer -= dt;
            if (this.spawnTimer <= 0) {
              const typeId = this.spawnQueue.shift();
              this.spawnZombie(typeId);
              this.spawnTimer = Math.max(0.35, 1.4 - this.wave * 0.08);
            }
          } else if (this.zombies.length === 0) {
            // Wave cleared!
            this.score += this.wave * 300;
            this.ui.pushNotice(
              `ウェーブ ${this.wave} クリア！準備時間 20秒（[G]で即開始）`,
              'good'
            );
            this.wave++;
            this.wavePhase = 'prep';
            this.prepTimer = 20.0;
            // Replenish some trees and rocks between waves
            this.world.spawnResourceNodes(36, 22);
          }
        }

        // 4) Update Structures (Turrets & Traps)
        this.updateStructures(dt);

        // 5) Update Zombies AI
        this.updateZombies(dt);
      } else {
        // Guest smoothly interpolates zombies received from host snapshot
        this.updateGuestZombies(dt);
      }

      // 6) Update Loot Drops animation
      for (const d of this.drops) {
        d.age += dt;
        d.mesh.userData.box.rotation.y += dt * 1.8;
        d.mesh.userData.box.position.y = 0.36 + Math.sin(d.age * 3.5) * 0.08;
        const pulse = 1 + Math.sin(d.age * 4) * 0.1;
        d.mesh.userData.ring.scale.set(pulse, pulse, 1);
      }

      // 7) Update Online Co-op Sync & Peer Interpolation
      this.net.update(dt);

      // 8) Update World lighting, camera, VFX
      this.world.update(
        dt,
        { x: this.player.x, z: this.player.z },
        this.player.yaw,
        this.inv.hasHelmetLight(),
        this.inv.hasWeaponLight()
      );

      // 9) Update HUD & Prompts
      this.ui.updateFrameHUD();
    }

    // --- Online Co-op Host Snapshot & Guest Sync ---
    buildWorldSnapshot() {
      return {
        wave: this.wave,
        isNight: this.isNight,
        wavePhase: this.wavePhase,
        prepTimer: +this.prepTimer.toFixed(1),
        remQueue: this.spawnQueue.length,
        houseLv: this.house.levelIndex,
        houseHp: Math.ceil(this.house.hp),
        houseMaxHp: this.house.maxHp,
        zombies: this.zombies
          .filter((z) => !z.dead)
          .map((z) => ({
            id: z.id,
            t: z.typeId,
            x: +z.x.toFixed(2),
            z: +z.z.toFixed(2),
            y: +z.yaw.toFixed(2),
            hp: Math.ceil(z.hp),
            mhp: z.maxHp,
          })),
      };
    }

    applyWorldSnapshot(data) {
      if (!data) return;
      this.wave = data.wave;
      this.isNight = !!data.isNight;
      this.world.setNightMode(this.isNight);
      this.wavePhase = data.wavePhase;
      this.prepTimer = data.prepTimer || 0;
      this.spawnQueue = new Array(data.remQueue || 0).fill('normal');

      if (data.houseLv !== this.house.levelIndex) {
        this.house.levelIndex = data.houseLv;
        this.inv.expandChest(G.HOUSE_LEVELS[data.houseLv].chestSlots);
        this.world.buildHouse(data.houseLv);
        this.world.setHouseRoofHidden(this.player.insideHouse);
      }
      this.house.hp = data.houseHp;
      this.house.maxHp = data.houseMaxHp;
      if (this.house.hp <= 0 && this.state === 'playing') {
        this.triggerGameOver('家の耐久値が 0 になり、拠点が陥落した...');
      }

      // Sync zombies list from host
      const seen = new Set();
      const mapById = new Map(this.zombies.map((z) => [z.id, z]));
      for (const sz of data.zombies || []) {
        seen.add(sz.id);
        let z = mapById.get(sz.id);
        if (!z) {
          const def = G.ZOMBIE_TYPES[sz.t] || G.ZOMBIE_TYPES.normal;
          const mesh = G.Voxels.createZombieMesh(def);
          mesh.position.set(sz.x, 0, sz.z);
          this.world.scene.add(mesh);
          z = {
            id: sz.id,
            typeId: sz.t,
            def,
            name: def.name,
            isBoss: !!def.isBoss,
            x: sz.x,
            z: sz.z,
            targetX: sz.x,
            targetZ: sz.z,
            yaw: sz.y,
            hp: sz.hp,
            maxHp: sz.mhp,
            radius: 0.48 * (def.scale || 1),
            walkPhase: 0,
            dead: false,
            mesh,
          };
          this.zombies.push(z);
        } else {
          z.targetX = sz.x;
          z.targetZ = sz.z;
          z.yaw = sz.y;
          z.hp = sz.hp;
          z.maxHp = sz.mhp;
        }
      }

      for (let i = this.zombies.length - 1; i >= 0; i--) {
        if (!seen.has(this.zombies[i].id)) {
          this.world.scene.remove(this.zombies[i].mesh);
          this.zombies.splice(i, 1);
        }
      }
    }

    updateGuestZombies(dt) {
      for (const z of this.zombies) {
        if (z.targetX !== undefined) {
          z.x += (z.targetX - z.x) * Math.min(1, dt * 12);
          z.z += (z.targetZ - z.z) * Math.min(1, dt * 12);
        }
        z.walkPhase += dt * 7;
        z.mesh.position.set(z.x, 0, z.z);
        z.mesh.rotation.y = z.yaw;
        const sw = Math.sin(z.walkPhase) * 0.45;
        if (z.mesh.userData.legL) z.mesh.userData.legL.rotation.x = sw;
        if (z.mesh.userData.legR) z.mesh.userData.legR.rotation.x = -sw;
      }
    }

    handleRemoteAction(fromId, action, payload) {
      if (!payload) return;
      if (action === 'tracer') {
        this.world.spawnTracer(payload.fx, 1.05, payload.fz, payload.tx, 1.05, payload.tz, 0x9bdcff);
        G.sound.playShoot(payload.weaponId || 'handgun');
      } else if (action === 'damage_zombie' && this.net.isHost()) {
        const z = this.zombies.find((item) => item.id === payload.id);
        if (z) this.damageZombie(z, payload.amount, payload.kx, payload.kz, true);
      } else if (action === 'place_structure') {
        this.world.placeStructure(payload.itemId, payload.x, payload.z, payload.rotY);
        G.sound.playBuild();
      } else if (action === 'house_upgrade') {
        if (payload.levelIndex > this.house.levelIndex) {
          this.house.levelIndex = payload.levelIndex;
          this.house.hp = payload.hp;
          this.house.maxHp = payload.maxHp;
          this.inv.expandChest(G.HOUSE_LEVELS[payload.levelIndex].chestSlots);
          this.world.buildHouse(payload.levelIndex);
          this.world.setHouseRoofHidden(this.player.insideHouse);
          G.sound.playLevelUp();
          this.ui.pushNotice(`味方が家を Lv.${payload.levelIndex + 1} に強化した！`, 'good');
          this.ui.renderAll();
        }
      } else if (action === 'house_repair') {
        this.house.hp = payload.hp;
        this.ui.renderWaveHUD();
      } else if (action === 'chest_sync' && Array.isArray(payload.chest)) {
        this.inv.chest = payload.chest;
        if (this.modalOpen) this.ui.renderAll();
      }
    }

    updateStructures(dt) {
      for (let i = this.world.structures.length - 1; i >= 0; i--) {
        const s = this.world.structures[i];
        if (s.hp <= 0) {
          this.world.spawnParticles(s.x, 0.7, s.z, 0x8f6b47, 12, 3.5, 0.2);
          this.world.removeStructure(s);
          continue;
        }

        // Turret auto-fire
        if (s.isTurret) {
          if (s.cooldown > 0) s.cooldown -= dt;
          const def = G.ITEMS[s.itemId];
          let nearest = null;
          let bestDist = def.range;
          for (const z of this.zombies) {
            if (z.dead) continue;
            const d = Math.hypot(z.x - s.x, z.z - s.z);
            if (d < bestDist) {
              bestDist = d;
              nearest = z;
            }
          }
          if (nearest) {
            const ang = Math.atan2(nearest.x - s.x, nearest.z - s.z);
            if (s.mesh.userData.turretHead) {
              s.mesh.userData.turretHead.rotation.y = ang;
            }
            if (s.cooldown <= 0) {
              s.cooldown = def.fireRate;
              G.sound.playShoot('smg');
              this.world.spawnTracer(s.x, 1.2, s.z, nearest.x, 1.0, nearest.z, 0x7fd4ff);
              this.damageZombie(nearest, def.damage, Math.sin(ang), Math.cos(ang));
            }
          }
        }
      }
    }

    updateZombies(dt) {
      const b = this.world.houseBounds;

      for (let i = this.zombies.length - 1; i >= 0; i--) {
        const z = this.zombies[i];
        if (z.dead) {
          this.zombies.splice(i, 1);
          continue;
        }

        if (z.attackCooldown > 0) z.attackCooldown -= dt;
        if (z.rootTimer > 0) z.rootTimer -= dt;
        if (z.slowTimer > 0) z.slowTimer -= dt;
        if (z.hitFlash > 0) z.hitFlash -= dt;

        // Check traps under zombie
        for (let ti = this.world.structures.length - 1; ti >= 0; ti--) {
          const st = this.world.structures[ti];
          if (!st.isTrap) continue;
          const distT = Math.hypot(z.x - st.x, z.z - st.z);
          if (distT < st.radius + z.radius * 0.5) {
            const def = G.ITEMS[st.itemId];
            if (st.type === 'spike_trap') {
              z.slowTimer = 0.4;
              z.hp -= def.dps * dt;
              st.hp -= 12 * dt;
              if (z.hp <= 0) {
                this.damageZombie(z, 1, 0, 0);
                break;
              }
            } else if (st.type === 'bear_trap') {
              z.rootTimer = z.isBoss ? def.rootTime * 0.35 : def.rootTime;
              this.damageZombie(z, def.damage, 0, 0);
              this.world.spawnParticles(st.x, 0.3, st.z, 0xc9d4de, 8, 3, 0.14);
              this.world.removeStructure(st);
              break;
            } else if (st.type === 'landmine') {
              G.sound.playExplosion();
              this.world.spawnParticles(st.x, 0.6, st.z, 0xff7b29, 24, 7.5, 0.25);
              this.world.spawnParticles(st.x, 0.6, st.z, 0x3b3b3b, 14, 5.0, 0.28);
              for (const oz of this.zombies) {
                if (oz.dead) continue;
                const dExp = Math.hypot(oz.x - st.x, oz.z - st.z);
                if (dExp <= def.radius) {
                  const nx = (oz.x - st.x) / (dExp || 1);
                  const nz = (oz.z - st.z) / (dExp || 1);
                  this.damageZombie(oz, def.damage, nx * 2.5, nz * 2.5);
                }
              }
              this.world.removeStructure(st);
              break;
            }
          }
        }
        if (z.dead) {
          this.zombies.splice(i, 1);
          continue;
        }

        // Target selection:
        // If player is outside and nearby (< 9.5m), chase player; otherwise march directly to the House!
        const distPlayer = Math.hypot(this.player.x - z.x, this.player.z - z.z);
        let targetX = 0;
        let targetZ = 0;
        let targetingPlayer = false;

        if (!this.player.insideHouse && distPlayer < 9.5) {
          targetX = this.player.x;
          targetZ = this.player.z;
          targetingPlayer = true;
        } else {
          // Closest point on house exterior wall
          targetX = Math.max(-b.hw, Math.min(b.hw, z.x));
          targetZ = Math.max(-b.hd, Math.min(b.hd, z.z));
        }

        const dx = targetX - z.x;
        const dz = targetZ - z.z;
        const distTarget = Math.hypot(dx, dz);
        z.yaw = Math.atan2(dx, dz);

        // Check if blocked by a solid player structure (wall / turret) along the way
        let blockingStruct = null;
        for (const st of this.world.structures) {
          if (!st.isWall && !st.isTurret) continue;
          const dSt = Math.hypot(st.x - z.x, st.z - z.z);
          if (dSt <= z.radius + st.radius + 0.55) {
            blockingStruct = st;
            break;
          }
        }

        // Check if touching house exterior
        const nearHouse =
          Math.abs(z.x) <= b.hw + z.radius + 0.45 &&
          Math.abs(z.z) <= b.hd + z.radius + 0.45;

        if (targetingPlayer && distPlayer <= z.radius + this.player.radius + 0.45) {
          // Attack Player
          if (z.attackCooldown <= 0) {
            z.attackCooldown = z.attackRate;
            this.damagePlayer(z.damage);
          }
        } else if (blockingStruct) {
          // Attack Wall / Turret
          if (z.attackCooldown <= 0) {
            z.attackCooldown = z.attackRate;
            blockingStruct.hp -= z.houseDamage;
            G.sound.playHit();
            this.world.spawnParticles(
              blockingStruct.x,
              0.8,
              blockingStruct.z,
              0xa68356,
              4,
              2.5,
              0.14
            );
          }
        } else if (nearHouse) {
          // Attack the House -> Reduces House Durability!
          if (z.attackCooldown <= 0) {
            z.attackCooldown = z.attackRate;
            this.damageHouse(z.houseDamage, z.x, z.z);
          }
        } else if (z.rootTimer <= 0) {
          // Move forward
          const spd = z.speed * (z.slowTimer > 0 ? 0.45 : 1.0);
          if (distTarget > 0.05) {
            z.x += (dx / distTarget) * spd * dt;
            z.z += (dz / distTarget) * spd * dt;
            z.walkPhase += dt * spd * 3.1;
          }
        }

        // Soft zombie-to-zombie separation
        for (let j = i - 1; j >= 0; j--) {
          const o = this.zombies[j];
          if (o.dead) continue;
          const sx = z.x - o.x;
          const sz = z.z - o.z;
          const sd = Math.hypot(sx, sz);
          const minD = z.radius + o.radius;
          if (sd < minD && sd > 0.001) {
            const push = (minD - sd) * 0.45;
            const nx = sx / sd;
            const nz = sz / sd;
            z.x += nx * push;
            z.z += nz * push;
            o.x -= nx * push;
            o.z -= nz * push;
          }
        }

        this.world.resolveEntityCollision(z, z.radius, false);

        // Sync zombie mesh
        z.mesh.position.set(z.x, 0, z.z);
        z.mesh.rotation.y = z.yaw;
        const swing = z.rootTimer > 0 ? 0 : Math.sin(z.walkPhase) * 0.55;
        if (z.mesh.userData.legL) z.mesh.userData.legL.rotation.x = swing;
        if (z.mesh.userData.legR) z.mesh.userData.legR.rotation.x = -swing;
        if (z.mesh.userData.legBL) z.mesh.userData.legBL.rotation.x = -swing;
        if (z.mesh.userData.legBR) z.mesh.userData.legBR.rotation.x = swing;
      }
    }

    damagePlayer(rawDmg) {
      if (this.player.invulnTimer > 0) return;
      const def = this.inv.getTotalDefense();
      const finalDmg = Math.max(1, Math.round(rawDmg * (1 - def)));
      this.player.hp = Math.max(0, this.player.hp - finalDmg);
      this.player.invulnTimer = 0.25;
      G.sound.playHit();
      this.world.spawnParticles(this.player.x, 1.1, this.player.z, 0xd9382e, 6, 3, 0.14);
      this.ui.flashDamage();
      this.ui.renderStatusHUD();

      if (this.player.hp <= 0) {
        this.triggerGameOver('プレイヤーが力尽きた...');
      }
    }

    damageHouse(dmg, hitX, hitZ) {
      this.house.hp = Math.max(0, this.house.hp - dmg);
      this.house.hitFlash = 0.25;
      G.sound.playHouseHit();
      this.world.spawnParticles(hitX, 1.2, hitZ, 0xd99b38, 5, 3, 0.16);
      this.ui.renderWaveHUD();

      if (this.house.hp <= 0) {
        this.world.spawnParticles(0, 2.0, 0, 0xe85a2a, 35, 8, 0.3);
        G.sound.playExplosion();
        this.triggerGameOver('家の耐久値が 0 になり、拠点が陥落した...');
      }
    }

    triggerGameOver(reason) {
      this.state = 'gameover';
      this.closeModal();
      this.ui.showGameOver(reason);
    }

    // --- Main Animation Frame Loop ---
    loop(now) {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      if (this.state === 'title') {
        // Gentle diorama idle camera around the barrack house on title screen (like the video!)
        const t = now * 0.00025;
        this.world.camera.position.set(Math.sin(t) * 5, 19.5, 11.5 + Math.cos(t) * 2);
        this.world.camera.lookAt(0, 0.5, 0);
        this.world.setNightMode(true);
        this.world.nightFactor = 0.68;
        if (this.world.houseGroup && this.world.houseGroup.userData.baseLights) {
          this.world.houseGroup.userData.baseLights.forEach((pt) => (pt.intensity = 2.1));
        }
        this.world.ambientLight.intensity = 0.22;
        this.world.sunLight.intensity = 0.25;
        this.world.render();
      } else if (this.state === 'playing') {
        this.updatePlaying(dt);
        this.world.render();
      } else {
        this.world.render();
      }

      requestAnimationFrame((t) => this.loop(t));
    }
  }

  G.GameEngine = GameEngine;
})(window.Game);
