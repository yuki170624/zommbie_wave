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
      this.saveKey = 'vbd26_save_v1';
      this._pendingSnapshot = null;
      this.guestKilledAt = new Map();

      this.state = 'title'; // 'title' | 'playing' | 'paused' | 'gameover'
      this.modalOpen = null; // null | 'inventory' | 'chest' | 'workbench'
      this.playerName = '兵士';
      this.viewModeKey = 'vbd26_view_mode';
      let initViewMode = 'topdown';
      try {
        if (localStorage.getItem(this.viewModeKey) === 'fps') initViewMode = 'fps';
      } catch {}
      if (typeof location !== 'undefined' && location.search.indexOf('fps=1') !== -1) {
        initViewMode = 'fps';
      }
      this.viewMode = initViewMode; // 'topdown' | 'fps'

      // Player state
      this.player = {
        x: 0,
        y: 0,
        z: 5.5,
        yaw: 0,
        pitch: 0,
        recoilPitch: 0,
        moving: false,
        hp: 100,
        maxHp: 100,
        stamina: 100,
        maxStamina: 100,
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
        recoilAmount: 0,
        recoilSpread: 0,
        recoilKickYaw: 0,
        isAiming: false,
        invulnTimer: 0,
        insideHouse: false,
        daysWithoutBath: 0,
        bathDirtyAccum: 0,
        bathTimer: 0,
        downed: false,
        downedTimer: 0,
        infected: false,
        infectedTimer: 0,
        infectedAttackCooldown: 0,
        deadRespawnTimer: 0,
      };

      // House & Perimeter Wall state (House Lv.1..5 with Fixed Strong 6,000 HP!)
      this.house = {
        levelIndex: 0,
        hp: G.HOUSE_LEVELS[0].maxHp,
        maxHp: G.HOUSE_LEVELS[0].maxHp,
        hitFlash: 0,
      };
      this.wallLevel = 0; // 0 = not built yet, 1..100 = perimeter rampart level

      // Endless Day (20m Expedition) <-> Night (10-Wave Siege) State
      this.day = 1;
      this.dayDuration = 1200; // 20 minutes daytime expedition (skippable anytime with [G])
      this.dayTimeLeft = 1200;
      this.duskWarned = false;
      this.nightWavesPerNight = 10;
      this.nightWaveInDay = 0;
      this.wave = 1;
      this.isNight = false;
      this.wavePhase = 'day'; // 'day' | 'night_prep' | 'night'
      this.prepTimer = 5.0;
      this.spawnQueue = [];
      this.spawnTimer = 0;
      this.zombies = [];
      this.drops = [];
      this.deathBags = []; // Permanent death loot bags (NEVER despawn!)
      this.airdrops = []; // Distant expedition supply crates!
      this.kills = 0;
      this.score = 0;
      this.droppedAxeOnce = false;
      this.droppedPickOnce = false;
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
      this.world.setViewMode(this.viewMode);
      this.player.mesh = G.Voxels.createPlayerMesh();
      this.player.mesh.position.set(0, 0, 5.5);
      this.world.scene.add(this.player.mesh);

      this.bindInputs();
      this.lastTime = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    // --- Camera Perspective Mode Switching (Top-Down Tactical <-> First-Person FPS!) ---
    setViewMode(mode, notify) {
      const next = mode === 'fps' ? 'fps' : 'topdown';
      this.viewMode = next;
      try {
        localStorage.setItem(this.viewModeKey, next);
      } catch {}
      this.world.setViewMode(next);

      if (next === 'topdown') {
        this.player.pitch = 0;
        this.player.recoilPitch = 0;
        this.exitPointerLock();
        if (this.state !== 'title') {
          this.world.setHouseRoofHidden(this.player.insideHouse);
        }
      } else {
        this.mouse.screenX = window.innerWidth / 2;
        this.mouse.screenY = window.innerHeight / 2;
      }

      if (this.player.mesh) {
        if (this.state === 'title') {
          this.player.mesh.visible = true;
        } else {
          this.player.mesh.visible = this.player.deadRespawnTimer <= 0 && next !== 'fps';
        }
      }

      if (this.ui && this.ui.syncViewModeUI) {
        this.ui.syncViewModeUI();
      }
      if (notify && this.ui) {
        if (next === 'fps') {
          this.ui.pushNotice('1人称視点 (FPS) モードへ切替（画面クリックでマウス照準・[V]で戻す）', 'info');
        } else {
          this.ui.pushNotice('見下ろし視点（タクティカル）モードへ切替（[V]で1人称へ）', 'info');
        }
      }
    }

    toggleViewMode() {
      this.setViewMode(this.viewMode === 'fps' ? 'topdown' : 'fps', true);
    }

    requestFpsPointerLock() {
      if (this.viewMode !== 'fps' || this.state !== 'playing' || this.modalOpen) return;
      if (
        typeof document !== 'undefined' &&
        document.pointerLockElement !== this.canvas &&
        this.canvas &&
        this.canvas.requestPointerLock
      ) {
        try {
          const p = this.canvas.requestPointerLock();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {}
      }
    }

    exitPointerLock() {
      if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch {}
      }
    }

    bindInputs() {
      // Prevent the browser menu bar from stealing focus when holding Alt (used for Alt+Click chest transfer)
      const blockAlt = (e) => {
        if ((e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') && this.state !== 'title') {
          e.preventDefault();
        }
      };
      window.addEventListener('keydown', blockAlt);
      window.addEventListener('keyup', blockAlt);

      window.addEventListener('keydown', (e) => {
        if (this.state === 'title') return;
        const code = e.code;
        if (
          e.target &&
          (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') &&
          code !== 'Escape'
        ) {
          return;
        }

        if (code === 'Escape') {
          e.preventDefault();
          this.exitPointerLock();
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

        if (!this.modalOpen && code === 'KeyV' && !e.repeat) {
          e.preventDefault();
          this.toggleViewMode();
          return;
        }

        if (this.player.infected || this.player.deadRespawnTimer > 0) return;

        // While Downed (online co-op), allow [R] to give up & trigger respawn immediately or WASD crawl
        if (this.player.downed) {
          this.keys[code] = true;
          if (code === 'KeyR' && !e.repeat) {
            this.handlePlayerDeath();
          } else if (code === 'KeyZ' && !e.repeat) {
            this.placeQuickPing('助けが必要！', 0xff4c40);
          }
          return;
        }

        if (code === 'Tab' || code === 'KeyI') {
          e.preventDefault();
          if (this.modalOpen) {
            this.closeModal();
          } else {
            this.openModal(this.player.insideHouse ? 'workbench' : 'inventory');
          }
          return;
        }

        if (code === 'KeyC' && !e.repeat) {
          e.preventDefault();
          if (this.modalOpen) {
            this.closeModal();
          } else {
            this.openModal('workbench');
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
        } else if (code === 'KeyZ' && !e.repeat) {
          this.placeQuickPing();
        } else if (code === 'KeyX' && !e.repeat) {
          this.dropSelectedHotbarItem();
        } else if (code === 'KeyR') {
          const sel = this.inv.getSelectedItem();
          if (sel && G.ITEMS[sel.id].category === 'buildable') {
            this.buildRotY = (this.buildRotY + Math.PI / 2) % (Math.PI * 2);
          } else {
            this.startReload();
          }
        } else if (code === 'KeyQ') {
          this.buildRotY = (this.buildRotY + Math.PI / 2) % (Math.PI * 2);
        } else if (code === 'KeyG' && !e.repeat) {
          if (this.net.isHost()) {
            if (this.wavePhase === 'day') {
              this.startNight();
            } else if (this.wavePhase === 'night_prep') {
              this.prepTimer = 0.05;
            }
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
        if (this.state === 'playing' && !this.modalOpen && this.viewMode === 'fps') {
          if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
            const sens = this.player.isAiming ? 0.00145 : 0.00235;
            this.player.yaw -= (e.movementX || 0) * sens;
            this.player.pitch = Math.max(
              -1.18,
              Math.min(1.18, (this.player.pitch || 0) - (e.movementY || 0) * sens)
            );
          }
          this.mouse.screenX = window.innerWidth / 2;
          this.mouse.screenY = window.innerHeight / 2;
          return;
        }
        this.mouse.screenX = e.clientX;
        this.mouse.screenY = e.clientY;
        if (this.ui) this.ui.updateReticle(e.clientX, e.clientY);
      });

      window.addEventListener('mousedown', (e) => {
        G.sound.init();
        if (this.state !== 'playing' || this.modalOpen) return;
        // Ignore clicks on HUD buttons (like Mute / View Toggle / Room Code Copy)
        if (e.target && e.target.closest && e.target.closest('button, input, a, .voxel-panel')) return;
        if (this.viewMode === 'fps') {
          this.requestFpsPointerLock();
        }
        if (this.player.infected || this.player.downed || this.player.deadRespawnTimer > 0) return;
        if (e.button === 0) {
          this.mouse.downLeft = true;
          this.mouse.justPressedLeft = true;
        } else if (e.button === 2) {
          e.preventDefault();
          this.mouse.downRight = true;
          this.handleRightClickAction();
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.mouse.downLeft = false;
        if (e.button === 2) this.mouse.downRight = false;
      });

      window.addEventListener('blur', () => {
        this.keys = {};
        this.mouse.downLeft = false;
        this.mouse.downRight = false;
        this.mouse.justPressedLeft = false;
        this.player.isAiming = false;
      });

      window.addEventListener('contextmenu', (e) => {
        if (this.state === 'playing' && !this.modalOpen) {
          e.preventDefault();
        }
      });

      window.addEventListener(
        'wheel',
        (e) => {
          if (this.state !== 'playing' || this.modalOpen) return;
          if (this.player.infected || this.player.downed || this.player.deadRespawnTimer > 0) return;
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

      // Clear zombies, drops, deathBags & airdrops
      this.zombies.forEach((z) => this.world.scene.remove(z.mesh));
      this.zombies = [];
      this.drops.forEach((d) => this.world.scene.remove(d.mesh));
      this.drops = [];
      this.deathBags.forEach((b) => this.world.scene.remove(b.mesh));
      this.deathBags = [];
      this.airdrops.forEach((a) => this.world.scene.remove(a.mesh));
      this.airdrops = [];

      // Reset player
      if (typeof location !== 'undefined' && location.search.indexOf('fps=1') !== -1) {
        this.viewMode = 'fps';
      }
      this.player.x = 0;
      this.player.z = 5.4;
      this.player.yaw = 0;
      this.player.y = 0;
      this.player.pitch = 0;
      this.player.recoilPitch = 0;
      this.player.moving = false;
      this.player.hp = 100;
      this.player.maxHp = 100;
      this.player.stamina = 100;
      this.player.maxStamina = 100;
      this.player.fireCooldown = 0;
      this.player.reloadTimer = 0;
      this.player.swingTimer = 0;
      this.player.recoilAmount = 0;
      this.player.recoilSpread = 0;
      this.player.recoilKickYaw = 0;
      this.player.isAiming = false;
      this.player.insideHouse = false;
      this.player.daysWithoutBath = 0;
      this.player.bathDirtyAccum = 0;
      this.player.bathTimer = 0;
      this.player.downed = false;
      this.player.downedTimer = 0;
      this.player.infected = false;
      this.player.infectedTimer = 0;
      this.player.infectedAttackCooldown = 0;
      this.player.deadRespawnTimer = 0;
      this.world.setViewMode(this.viewMode);
      if (this.player.mesh) {
        this.player.mesh.visible = this.viewMode !== 'fps';
        this.player.mesh.rotation.x = 0;
        G.Voxels.setPlayerInfectedVisual(this.player.mesh, false);
      }

      // Clear permanent death bags & expedition airdrops on fresh start
      this.deathBags.forEach((db) => this.world.scene.remove(db.mesh));
      this.deathBags = [];
      this.airdrops.forEach((ad) => this.world.scene.remove(ad.mesh));
      this.airdrops = [];

      // Reset house & walls (Fixed 6,000 HP!)
      this.house.levelIndex = 0;
      this.house.maxHp = G.HOUSE_LEVELS[0].maxHp;
      this.house.hp = this.house.maxHp;
      this.house.hitFlash = 0;
      this.wallLevel = 0;

      // Reset Endless Day (20m) <-> Night (10 Waves) Cycle!
      this._pendingSnapshot = null;
      this.guestKilledAt.clear();
      this.day = 1;
      this.wave = 1;
      this.nightWaveInDay = 0;
      this.isNight = false;
      this.wavePhase = 'day';
      this.dayTimeLeft = this.dayDuration;
      this.duskWarned = false;
      this.prepTimer = 5.0;
      this.world.setNightMode(false);
      this.world.setDuskFactor(0);
      if (this.net.isHost()) {
        this.spawnDayExpeditionContent();
      }
      if (typeof location !== 'undefined' && location.search.indexOf('night=1') !== -1) {
        this.wave = 2;
        this.isNight = true;
        this.prepTimer = 2.0;
        this.world.setNightMode(true);
        this.world.nightFactor = 1.0;
      }
      if (typeof location !== 'undefined' && location.search.indexOf('castle=1') !== -1) {
        // Quick preview mode for Lv.5 Royal Castle & Walls!
        const maxHouseIdx = G.HOUSE_LEVELS.length - 1;
        this.house.levelIndex = maxHouseIdx;
        this.house.maxHp = G.HOUSE_LEVELS[maxHouseIdx].maxHp;
        this.house.hp = this.house.maxHp;
        this.inv.expandChest(G.HOUSE_LEVELS[maxHouseIdx].chestSlots);
        this.world.buildHouse(maxHouseIdx);
        this.wallLevel = 100;
        this.world.buildPerimeterWalls('stone_wall', 100);
        this.player.z = this.world.houseBounds.hd + 5.5;
        this.inv.hotbar[0] = G.createItemInstance('rifle', 1);
        this.inv.hotbar[0].upgradeLv = 100;
        this.inv.hotbar[0].ammo = this.inv.getWeaponStats(this.inv.hotbar[0]).magSize;
        this.inv.hotbar[1] = G.createItemInstance('flamethrower', 1);
        this.inv.hotbar[1].upgradeLv = 50;
        this.inv.hotbar[1].ammo = this.inv.getWeaponStats(this.inv.hotbar[1]).magSize;
        this.inv.hotbar[2] = G.createItemInstance('rpg', 1);
        this.inv.hotbar[2].upgradeLv = 50;
        this.inv.hotbar[2].ammo = this.inv.getWeaponStats(this.inv.hotbar[2]).magSize;
        this.inv.hotbar[3] = G.createItemInstance('railgun', 1);
        this.inv.hotbar[3].upgradeLv = 50;
        this.inv.hotbar[3].ammo = this.inv.getWeaponStats(this.inv.hotbar[3]).magSize;
        this.inv.equip.head = G.createItemInstance('light_helmet', 1);
        this.inv.equip.head.upgradeLv = 100;
        this.inv.equip.body = G.createItemInstance('vest', 1);
        this.inv.equip.body.upgradeLv = 100;
        this.inv.addItem('ammo_rifle', 500);
        this.inv.addItem('ammo_fuel', 500);
        this.inv.addItem('ammo_rocket', 60);
        this.inv.addItem('ammo_energy', 80);
        this.inv.addItem('wood', 5000);
        this.inv.addItem('stone', 5000);
        this.inv.addItem('scrap', 5000);
        this.inv.addItem('electronics', 2000);
        this.inv.addItem('gunpowder', 2000);
        this.syncPlayerMaxHp(true);
      }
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
      if (this.viewMode === 'fps') {
        this.ui.pushNotice('1人称視点モード：画面クリックでマウス照準（[V]で見下ろし視点へ切替）', 'info');
      } else {
        this.ui.pushNotice('家の南口から中に入り、チェストや作業台を使えます（[V]で1人称視点へ切替）', 'info');
      }

      // Optional verification URL hooks (zero effect during normal play)
      if (typeof location !== 'undefined' && location.search.indexOf('infect=1') !== -1) {
        this.player.z = 7.2;
        this.infectPlayer(30.0, true);
      }
      if (typeof location !== 'undefined' && location.search.indexOf('infect_ally=1') !== -1) {
        this.net.clearAllPeers();
        this.net.upsertPeer('ally_demo', '隊員B', {
          x: 2.1,
          z: 5.4,
          yaw: -1.5,
          hp: 50,
          maxHp: 100,
          infected: true,
          infectedTimer: 30,
          respawning: false,
          respawnLeft: 0,
        });
        const demo = this.net.peers.get('ally_demo');
        if (demo) {
          demo.isTestDummy = true;
          demo.respawnFloat = 0;
        }
      }
      if (typeof location !== 'undefined' && location.search.indexOf('loot=1') !== -1) {
        this.spawnDrop('wood', 8, -2.6, 6.2);
        this.spawnDrop('stone', 5, -2.2, 6.4);
        this.spawnDrop('handgun', 1, 0.8, 5.5);
        this.spawnDrop('ammo_rifle', 24, 1.5, 5.6);
        this.spawnDrop('medkit', 1, 2.8, 6.4);
        this.spawnDrop('shotgun', 1, -0.5, 7.6);
        this.spawnDrop('rpg', 1, 2.2, 7.8);
      }
      if (typeof location !== 'undefined' && location.search.indexOf('turret_test=1') !== -1) {
        this.wallLevel = 20;
        this.world.buildPerimeterWalls('stone_wall', 20);
        this.inv.hotbar[3] = G.createItemInstance('turret', 4);
        this.inv.addItem('turret', 2);
        this.selectHotbar(3);
        this.prepTimer = 1.5;
      }
      if (typeof location !== 'undefined' && location.search.indexOf('wall_test=1') !== -1) {
        this.wallLevel = 20;
        this.world.buildPerimeterWalls('stone_wall', 20);
        this.inv.hotbar[0] = G.createItemInstance('rifle', 1);
        this.inv.hotbar[1] = G.createItemInstance('flamethrower', 1);
        this.inv.hotbar[2] = G.createItemInstance('rpg', 1);
        this.inv.hotbar[3] = G.createItemInstance('railgun', 1);
        this.inv.hotbar[4] = G.createItemInstance('shotgun', 1);
        this.inv.hotbar[5] = G.createItemInstance('knife', 1);
        this.inv.addItem('ammo_rifle', 300);
        this.inv.addItem('ammo_fuel', 300);
        this.inv.addItem('ammo_rocket', 20);
        this.inv.addItem('ammo_energy', 30);
        this.inv.addItem('ammo_shell', 60);
        this.player.x = 4.6;
        this.player.z = 0.0;
        this.prepTimer = 999;
        // Place stationary-ish test zombies just outside the East perimeter wall (wall is at x = ~6.15)
        this.spawnZombie('brute');
        const tz = this.zombies[this.zombies.length - 1];
        if (tz) {
          tz.x = 7.6;
          tz.z = 0.0;
          tz.speed = 0.01;
          tz.hp = 500;
          tz.maxHp = 500;
          tz.mesh.position.set(tz.x, 0, tz.z);
        }
        this.selectHotbar(1); // Start with Flamethrower selected!
      }
    }

    // --- Save / Load System (localStorage persistence for interrupting & resuming!) ---
    getSaveMeta() {
      try {
        const raw = localStorage.getItem(this.saveKey);
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!data || !data.house || !data.inv) return null;
        return {
          savedAt: data.savedAt || Date.now(),
          playerName: data.playerName || '兵士',
          day: data.day || 1,
          wave: data.wave || 1,
          houseLv: (data.house.levelIndex || 0) + 1,
          wallLv: data.wallLevel || 0,
          kills: data.kills || 0,
          score: data.score || 0,
        };
      } catch {
        return null;
      }
    }

    deleteSave() {
      try {
        localStorage.removeItem(this.saveKey);
      } catch {}
      if (this.ui) this.ui.renderSaveUI();
    }

    saveGame(silent) {
      if (this.state !== 'playing' && this.state !== 'paused') return false;
      try {
        const payload = {
          version: 1,
          savedAt: Date.now(),
          playerName: this.playerName,
          player: {
            x: +this.player.x.toFixed(2),
            z: +this.player.z.toFixed(2),
            yaw: +this.player.yaw.toFixed(2),
            hp: Math.ceil(this.player.hp),
            maxHp: this.player.maxHp,
            daysWithoutBath: this.player.daysWithoutBath || 0,
          },
          inv: {
            hotbar: this.inv.hotbar,
            bag: this.inv.bag,
            equip: this.inv.equip,
            chest: this.inv.chest,
            selectedHotbar: this.inv.selectedHotbar,
          },
          house: {
            levelIndex: this.house.levelIndex,
            hp: Math.ceil(this.house.hp),
            maxHp: this.house.maxHp,
          },
          wallLevel: this.wallLevel || 0,
          day: this.day || 1,
          dayTimeLeft: +Math.max(0, this.dayTimeLeft || 0).toFixed(1),
          nightWaveInDay: this.nightWaveInDay || 0,
          wave: this.wave,
          isNight: this.isNight,
          wavePhase: this.wavePhase,
          prepTimer: +this.prepTimer.toFixed(1),
          spawnQueue: this.spawnQueue.slice(),
          kills: this.kills,
          score: this.score,
          droppedAxeOnce: this.droppedAxeOnce,
          droppedPickOnce: this.droppedPickOnce,
          structures: this.world.structures.map((s) => ({
            itemId: s.itemId,
            x: +s.x.toFixed(2),
            z: +s.z.toFixed(2),
            rotY: +s.rotY.toFixed(3),
            hp: Math.ceil(s.hp),
            maxHp: s.maxHp,
            wallLevel: s.wallLevel || 0,
            isPerimeter: !!s.isPerimeter,
          })),
          zombies: this.zombies
            .filter((z) => !z.dead)
            .map((z) => ({
              typeId: z.typeId,
              x: +z.x.toFixed(2),
              z: +z.z.toFixed(2),
              hp: Math.ceil(z.hp),
              maxHp: z.maxHp,
              isRoamer: !!z.isRoamer,
            })),
          drops: this.drops.map((d) => ({
            id: d.id,
            itemId: d.itemId,
            count: d.count,
            x: +d.x.toFixed(2),
            z: +d.z.toFixed(2),
            age: +(d.age || 0).toFixed(1),
          })),
          deathBags: this.deathBags.map((b) => ({
            id: b.id,
            ownerName: b.ownerName,
            x: +b.x.toFixed(2),
            z: +b.z.toFixed(2),
            items: b.items,
          })),
          airdrops: this.airdrops.map((a) => ({
            id: a.id,
            x: +a.x.toFixed(2),
            z: +a.z.toFixed(2),
          })),
          lootedFurnitureIds: this.world.furniture.filter((f) => f.looted).map((f) => f.id),
        };
        localStorage.setItem(this.saveKey, JSON.stringify(payload));
        if (!silent && this.ui) {
          this.ui.pushNotice(
            `セーブ完了！（Day ${this.day} ・ Wave ${this.wave} ・ 拠点 Lv.${this.house.levelIndex + 1}）`,
            'good'
          );
        }
        return true;
      } catch (err) {
        if (!silent && this.ui) {
          this.ui.pushNotice('セーブに失敗しました（ストレージ容量を確認してください）', 'warn');
        }
        return false;
      }
    }

    loadSavedGame(callsignOverride, isOnlineHost) {
      let data;
      try {
        const raw = localStorage.getItem(this.saveKey);
        if (!raw) return false;
        data = JSON.parse(raw);
      } catch {
        return false;
      }
      if (!data || !data.house || !data.inv) return false;

      G.sound.init();
      if (!isOnlineHost && this.net.isOnline()) {
        this.net.disconnect();
      }

      this.playerName = (callsignOverride || data.playerName || '兵士').trim() || '兵士';
      this.inv.reset();
      this.world.resetWorld();

      // Clear zombies, drops, deathBags & airdrops
      this.zombies.forEach((z) => this.world.scene.remove(z.mesh));
      this.zombies = [];
      this.drops.forEach((d) => this.world.scene.remove(d.mesh));
      this.drops = [];
      this.deathBags.forEach((b) => this.world.scene.remove(b.mesh));
      this.deathBags = [];
      this.airdrops.forEach((a) => this.world.scene.remove(a.mesh));
      this.airdrops = [];

      // Restore house (clamped to fixed 5 tiers!)
      const lvIdx = Math.max(0, Math.min(G.HOUSE_LEVELS.length - 1, data.house.levelIndex || 0));
      const hDef = G.HOUSE_LEVELS[lvIdx];
      this.house.levelIndex = lvIdx;
      this.house.maxHp = hDef.maxHp;
      this.house.hp = Math.max(1, Math.min(hDef.maxHp, data.house.hp || hDef.maxHp));
      this.house.hitFlash = 0;
      this.world.buildHouse(lvIdx);

      // Restore inventory & chest
      if (Array.isArray(data.inv.hotbar)) {
        for (let i = 0; i < this.inv.hotbarSize; i++) {
          this.inv.hotbar[i] = data.inv.hotbar[i] || null;
        }
      }
      if (Array.isArray(data.inv.bag)) {
        for (let i = 0; i < this.inv.bagSize; i++) {
          this.inv.bag[i] = data.inv.bag[i] || null;
        }
      }
      if (data.inv.equip) {
        this.inv.equip.head = data.inv.equip.head || null;
        this.inv.equip.body = data.inv.equip.body || null;
      }
      this.inv.expandChest(hDef.chestSlots);
      if (Array.isArray(data.inv.chest)) {
        for (let i = 0; i < Math.min(this.inv.chest.length, data.inv.chest.length); i++) {
          this.inv.chest[i] = data.inv.chest[i] || null;
        }
      }
      this.inv.selectedHotbar = Math.max(0, Math.min(this.inv.hotbarSize - 1, data.inv.selectedHotbar || 0));

      // Restore structures & perimeter wall level
      this.wallLevel = data.wallLevel || 0;
      if (Array.isArray(data.structures)) {
        data.structures.forEach((s) => {
          const st = this.world.placeStructure(s.itemId, s.x, s.z, s.rotY, s.wallLevel || 0);
          if (st) {
            if (s.hp !== undefined) st.hp = Math.min(st.maxHp, s.hp);
            if (s.isPerimeter) st.isPerimeter = true;
          }
        });
      }

      // Restore player state
      if (typeof location !== 'undefined' && location.search.indexOf('fps=1') !== -1) {
        this.viewMode = 'fps';
      }
      this.player.x = data.player ? data.player.x : 0;
      this.player.y = 0;
      this.player.z = data.player ? data.player.z : this.world.houseBounds.hd + 2.5;
      this.player.yaw = data.player ? data.player.yaw : 0;
      this.player.pitch = 0;
      this.player.recoilPitch = 0;
      this.player.moving = false;
      this.player.stamina = this.player.maxStamina;
      this.player.daysWithoutBath = data.player && data.player.daysWithoutBath ? data.player.daysWithoutBath : 0;
      this.player.bathDirtyAccum = 0;
      this.player.bathTimer = 0;
      this.player.downed = false;
      this.player.downedTimer = 0;
      this.syncPlayerMaxHp(false);
      this.player.hp = Math.max(1, Math.min(this.player.maxHp, data.player ? data.player.hp : this.player.maxHp));
      this.player.fireCooldown = 0;
      this.player.reloadTimer = 0;
      this.player.swingTimer = 0;
      this.player.recoilAmount = 0;
      this.player.recoilSpread = 0;
      this.player.recoilKickYaw = 0;
      this.player.isAiming = false;
      this.player.infected = false;
      this.player.infectedTimer = 0;
      this.player.infectedAttackCooldown = 0;
      this.player.deadRespawnTimer = 0;
      this.world.setViewMode(this.viewMode);
      if (this.player.mesh) {
        this.player.mesh.visible = this.viewMode !== 'fps';
        this.player.mesh.rotation.x = 0;
        G.Voxels.setPlayerInfectedVisual(this.player.mesh, false);
      }
      this.player.insideHouse = this.world.isPointInsideHouse(this.player.x, this.player.z);
      this.world.setHouseRoofHidden(this.player.insideHouse);

      // Restore day/night cycle, wave, lighting, score & active entities
      this.day = Math.max(1, data.day || 1);
      this.dayTimeLeft = data.dayTimeLeft !== undefined ? data.dayTimeLeft : this.dayDuration;
      this.nightWaveInDay = data.nightWaveInDay || 0;
      this.duskWarned = this.dayTimeLeft <= 120;
      this.wave = Math.max(1, data.wave || 1);
      this.isNight = !!data.isNight;
      this.world.setNightMode(this.isNight);
      this.world.nightFactor = this.isNight ? 1.0 : 0.0;
      this.world.setDuskFactor(!this.isNight && this.dayTimeLeft <= 120 ? (120 - this.dayTimeLeft) / 120 : 0);
      this.wavePhase =
        data.wavePhase === 'prep'
          ? this.isNight
            ? 'night_prep'
            : 'day'
          : data.wavePhase || (this.isNight ? 'night' : 'day');
      this.prepTimer = data.prepTimer !== undefined ? data.prepTimer : 5.0;
      this.spawnQueue = Array.isArray(data.spawnQueue) ? data.spawnQueue.slice() : [];
      this.kills = data.kills || 0;
      this.score = data.score || 0;
      this.droppedAxeOnce = !!data.droppedAxeOnce;
      this.droppedPickOnce = !!data.droppedPickOnce;

      if (Array.isArray(data.zombies)) {
        data.zombies.forEach((sz) => {
          this.spawnZombie(sz.typeId, { x: sz.x, z: sz.z, isRoamer: !!sz.isRoamer });
          const z = this.zombies[this.zombies.length - 1];
          if (z) {
            z.hp = Math.max(1, sz.hp);
            if (sz.maxHp) z.maxHp = sz.maxHp;
          }
        });
      }

      if (Array.isArray(data.drops)) {
        data.drops.forEach((d) => {
          const sp = this.spawnDrop(d.itemId, d.count, d.x, d.z, d.id, true);
          if (sp && d.age) sp.age = Math.min(59, Math.max(0, d.age));
        });
      }

      if (Array.isArray(data.deathBags)) {
        data.deathBags.forEach((bag) => {
          this.spawnDeathBag(bag.x, bag.z, bag.items, bag.ownerName, bag.id, true);
        });
      }

      if (Array.isArray(data.airdrops)) {
        data.airdrops.forEach((ad) => {
          this.spawnAirdrop(ad.x, ad.z, ad.id, true);
        });
      }

      if (Array.isArray(data.lootedFurnitureIds)) {
        const lootedSet = new Set(data.lootedFurnitureIds);
        this.world.furniture.forEach((fn) => {
          if (lootedSet.has(fn.id)) {
            fn.looted = true;
            G.Voxels.setFurnitureLootedVisual(fn.mesh, true);
          }
        });
      }

      this.syncPlayerVisuals();
      this.state = 'playing';
      this.modalOpen = null;
      this.ui.onGameStart();
      this.ui.pushNotice(
        `セーブデータを再開しました！（Day ${this.day} ・ Wave ${this.wave} ・ 拠点 Lv.${lvIdx + 1}）`,
        'good'
      );
      return true;
    }

    selectHotbar(index) {
      if (this.inv.selectedHotbar === index) return;
      this.inv.selectedHotbar = index;
      this.player.reloadTimer = 0;
      this.syncPlayerVisuals();
      this.ui.renderHotbar();
      this.ui.renderAmmoPanel();
    }

    syncPlayerMaxHp(healGain) {
      const newMax = this.inv.getPlayerMaxHp();
      const diff = newMax - this.player.maxHp;
      this.player.maxHp = newMax;
      if (healGain && diff > 0) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + diff);
      } else if (this.player.hp > this.player.maxHp) {
        this.player.hp = this.player.maxHp;
      }
    }

    syncPlayerVisuals() {
      this.syncPlayerMaxHp(true);
      const sel = this.inv.getSelectedItem();
      if (this.world.fpsRig && G.Voxels.updateFpsHeldMesh) {
        G.Voxels.updateFpsHeldMesh(this.world.fpsRig, sel);
      }
      const m = this.player.mesh;
      if (!m) return;
      G.Voxels.updatePlayerHeldMesh(m, sel);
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
      this.exitPointerLock();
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

    // --- Zombie Infection, Cure by Ally Medkit, & 60s House Respawn System ---
    computeInfectionChance(sourceType) {
      const zDef = G.ZOMBIE_TYPES[sourceType];
      const baseChance =
        sourceType === 'infected_player'
          ? 0.12
          : zDef && zDef.infectChance !== undefined
            ? zDef.infectChance
            : 0.05;
      // Stronger waves increase infection risk!
      const waveBonus = Math.min(0.32, (Math.max(1, this.wave) - 1) * 0.012);
      const rawChance = Math.min(0.65, baseChance + waveBonus);
      // Higher armor level lowers infection probability (up to 88% reduction)!
      const resist = this.inv ? this.inv.getInfectionResistance() : 0;
      return Math.max(0.005, rawChance * (1 - resist));
    }

    infectPlayer(durationSec, forceTest) {
      // Strictly disabled in Solo mode (or when alone without co-op allies)!
      const isOnlineCoop = this.net && this.net.isOnline() && this.getPlayerCount() >= 2;
      if (!forceTest && !isOnlineCoop) return;
      if (this.player.infected || this.player.deadRespawnTimer > 0) return;
      this.player.infected = true;
      this.player.infectedTimer = durationSec || 30.0;
      this.player.infectedAttackCooldown = 0.45;
      this.player.reloadTimer = 0;
      this.keys = {};
      this.mouse.downLeft = false;
      this.mouse.downRight = false;
      this.mouse.justPressedLeft = false;
      if (this.modalOpen) this.closeModal();
      this.world.updatePlacementGhost(null);
      if (this.player.mesh) {
        G.Voxels.setPlayerInfectedVisual(this.player.mesh, true);
      }
      G.sound.playInfect();
      this.world.addCameraShake(0.42);
      this.world.spawnShockwaveRing(this.player.x, 0.2, this.player.z, 0x70e040, 2.8, 0.38);
      this.world.spawnParticles(this.player.x, 1.2, this.player.z, 0x67cc3a, 18, 4.5, 0.18);
      if (this.ui) {
        this.ui.pushNotice('☣ ゾンビウイルスに感染！30秒間、仲間や家を勝手に攻撃してしまう！', 'warn');
        this.ui.renderStatusHUD();
      }
      if (this.net && this.net.isOnline()) {
        this.net.sendAction('peer_infected', { name: this.playerName });
      }
    }

    curePlayerInfection(mode, healerName) {
      if (!this.player.infected) return;
      this.player.infected = false;
      this.player.infectedTimer = 0;
      if (this.player.mesh) {
        G.Voxels.setPlayerInfectedVisual(this.player.mesh, false);
      }
      if (mode === 'medkit') {
        const bonus = Math.max(25, Math.round(this.player.maxHp * 0.3));
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + bonus);
      }
      G.sound.playCure();
      this.world.spawnShockwaveRing(this.player.x, 0.2, this.player.z, 0x4ef59c, 2.8, 0.4);
      this.world.spawnParticles(this.player.x, 1.25, this.player.z, 0x6effb8, 22, 4.8, 0.16);
      if (this.ui) {
        if (mode === 'medkit') {
          this.ui.pushNotice(`${healerName || '仲間'}が回復薬を飲ませてくれて感染が治った！`, 'good');
        } else {
          this.ui.pushNotice('30秒が経過し、ウイルスが鎮静して人間の意識を取り戻した！', 'good');
        }
        this.ui.renderStatusHUD();
      }
    }

    startInfectedRespawn(killerName) {
      this.player.infected = false;
      this.player.infectedTimer = 0;
      this.player.hp = 0;
      this.player.deadRespawnTimer = 60.0;
      this.keys = {};
      this.mouse.downLeft = false;
      this.mouse.downRight = false;
      if (this.modalOpen) this.closeModal();
      if (this.player.mesh) {
        G.Voxels.setPlayerInfectedVisual(this.player.mesh, false);
        this.player.mesh.visible = false;
      }
      G.sound.playHit(true);
      this.world.addCameraShake(0.5);
      this.world.spawnShockwaveRing(this.player.x, 0.2, this.player.z, 0xff5242, 3.0, 0.4);
      this.world.spawnParticles(this.player.x, 1.0, this.player.z, 0xc41e18, 20, 5.2, 0.18);
      if (this.ui) {
        this.ui.pushNotice(
          `${killerName || '仲間'}に鎮圧された！ 60秒後に家から復活します`,
          'warn'
        );
        this.ui.renderStatusHUD();
      }
      if (this.net && this.net.isOnline()) {
        this.net.sendAction('peer_killed_respawn', {
          name: this.playerName,
          killerName: killerName || '仲間',
        });
      }
    }

    respawnPlayerAtHouse() {
      this.player.deadRespawnTimer = 0;
      this.player.downed = false;
      this.player.downedTimer = 0;
      this.player.infected = false;
      this.player.infectedTimer = 0;
      this.player.x = 0;
      this.player.y = 0;
      this.player.z = 0.2;
      this.player.yaw = 0;
      this.player.hp = this.player.maxHp;
      this.player.stamina = this.player.maxStamina;
      this.player.invulnTimer = 3.0;
      this.player.insideHouse = true;
      this.world.setHouseRoofHidden(true);
      if (this.player.mesh) {
        G.Voxels.setPlayerInfectedVisual(this.player.mesh, false);
        this.player.mesh.rotation.x = 0;
        this.player.mesh.visible = this.viewMode !== 'fps';
      }
      // Ensure player has at least a Combat Knife to fight back toward their death bag!
      const hasAnyWeapon = this.inv.hotbar.some((it) => it && (G.ITEMS[it.id].category === 'weapon' || G.ITEMS[it.id].category === 'tool'));
      if (!hasAnyWeapon) {
        this.inv.hotbar[0] = G.createItemInstance('knife', 1);
        this.inv.selectedHotbar = 0;
      }
      this.syncPlayerVisuals();
      G.sound.playRespawn();
      this.world.spawnShockwaveRing(this.player.x, 0.2, this.player.z, 0x6ee2ff, 3.2, 0.45);
      this.world.spawnParticles(this.player.x, 1.2, this.player.z, 0xffe484, 24, 5.0, 0.18);
      if (this.ui) {
        this.ui.pushNotice('家の中に復活しました！倒された場所の遺品バッグ（☠）を取りに戻ろう！', 'good');
        this.ui.renderAll();
      }
    }

    // --- Scent / Hygiene (Bath) & Sound Stealth System ---
    getPlayerSmellRadius() {
      const days = Math.max(0, this.player.daysWithoutBath || 0);
      if (days <= 0) return 5.5;
      if (days === 1) return 10.5;
      if (days === 2) return 16.0;
      return Math.min(28.0, 22.0 + (days - 3) * 3.0);
    }

    startBath() {
      if (this.player.bathTimer > 0) return;
      this.player.bathTimer = 2.4;
      G.sound.playBath();
      this.world.spawnParticles(this.player.x, 1.2, this.player.z, 0xb8f0ff, 14, 2.2, 0.16);
      if (this.ui) {
        this.ui.pushNotice('お風呂に入っています...（体の匂いを洗い流しています）', 'info');
      }
    }

    finishBath() {
      this.player.bathTimer = 0;
      this.player.daysWithoutBath = 0;
      this.player.bathDirtyAccum = 0;
      const heal = Math.round(this.player.maxHp * 0.25);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.player.stamina = this.player.maxStamina;
      G.sound.playBath();
      this.world.spawnShockwaveRing(this.player.x, 0.2, this.player.z, 0x5cd8ff, 2.8, 0.4);
      this.world.spawnParticles(this.player.x, 1.3, this.player.z, 0xd8f8ff, 20, 3.2, 0.15);
      if (this.ui) {
        this.ui.pushNotice('さっぱりした！匂いが完全に消え、ゾンビに気づかれにくくなった！', 'good');
        this.ui.renderStatusHUD();
      }
    }

    emitNoise(x, z, radius) {
      if (radius <= 0) return;
      if (!this.net.isHost()) {
        if (this.net.isOnline() && radius >= 7) {
          this.net.sendAction('noise', { x: +x.toFixed(1), z: +z.toFixed(1), r: Math.round(radius) });
        }
        return;
      }
      this.alertZombiesByNoise(x, z, radius);
    }

    alertZombiesByNoise(x, z, radius) {
      for (let i = 0; i < this.zombies.length; i++) {
        const zb = this.zombies[i];
        if (zb.dead) continue;
        const d = Math.hypot(zb.x - x, zb.z - z);
        if (d <= radius) {
          zb.alertTimer = Math.max(zb.alertTimer || 0, 15.0);
          zb.noiseTargetX = x;
          zb.noiseTargetZ = z;
        }
      }
    }

    // --- Online Co-op Downed & Revive + Permanent Death Bag Respawn System ---
    enterDownedState() {
      this.player.downed = true;
      this.player.downedTimer = 30.0;
      this.player.hp = 1;
      this.player.reloadTimer = 0;
      this.mouse.downLeft = false;
      this.mouse.downRight = false;
      if (this.modalOpen) this.closeModal();
      this.world.updatePlacementGhost(null);
      G.sound.playAlert();
      this.world.spawnShockwaveRing(this.player.x, 0.2, this.player.z, 0xff4538, 3.2, 0.45);
      this.placeQuickPing(`${this.playerName} ダウン！助けが必要`, 0xff4538);
      if (this.ui) {
        this.ui.pushNotice('ダウンした！30秒以内に仲間に [E] で蘇生してもらおう（[R]で即リスポーン）', 'warn');
        this.ui.renderStatusHUD();
      }
    }

    findNearbyDownedPeer(maxDist) {
      if (this.player.downed || this.player.infected || this.player.deadRespawnTimer > 0) return null;
      if (!this.net || this.net.peers.size === 0) return null;
      let best = null;
      let bestD = maxDist || 3.2;
      for (const peer of this.net.peers.values()) {
        if (!peer.downed || peer.respawning) continue;
        const d = Math.hypot(peer.x - this.player.x, peer.z - this.player.z);
        if (d <= bestD) {
          bestD = d;
          best = peer;
        }
      }
      return best;
    }

    tryReviveDownedPeer(peer) {
      if (!peer || !peer.downed) return false;
      G.sound.playCure();
      this.world.spawnShockwaveRing(peer.x, 0.2, peer.z, 0x4ef59c, 2.8, 0.4);
      this.world.spawnParticles(peer.x, 1.0, peer.z, 0x6effb8, 22, 4.5, 0.16);
      if (this.ui) this.ui.pushNotice(`${peer.name} を蘇生した！`, 'good');
      if (this.net && this.net.isOnline()) {
        this.net.sendAction('revive_peer', { targetId: peer.id, healerName: this.playerName });
      }
      return true;
    }

    receiveRevive(healerName) {
      if (!this.player.downed) return;
      this.player.downed = false;
      this.player.downedTimer = 0;
      this.player.hp = Math.max(25, Math.round(this.player.maxHp * 0.55));
      this.player.invulnTimer = 2.5;
      if (this.player.mesh) this.player.mesh.rotation.x = 0;
      G.sound.playCure();
      this.world.spawnShockwaveRing(this.player.x, 0.2, this.player.z, 0x4ef59c, 3.0, 0.4);
      if (this.ui) {
        this.ui.pushNotice(`${healerName || '仲間'} に蘇生してもらった！`, 'good');
        this.ui.renderStatusHUD();
      }
    }

    handlePlayerDeath() {
      this.player.downed = false;
      this.player.downedTimer = 0;
      this.player.infected = false;
      this.player.infectedTimer = 0;
      this.player.bathTimer = 0;
      this.player.hp = 0;
      this.keys = {};
      this.mouse.downLeft = false;
      this.mouse.downRight = false;
      if (this.modalOpen) this.closeModal();
      this.world.updatePlacementGhost(null);

      // Drop ALL carried items (hotbar + bag + armor) into a PERMANENT Death Bag at death spot!
      const droppedItems = [];
      for (let i = 0; i < this.inv.hotbarSize; i++) {
        if (this.inv.hotbar[i]) {
          droppedItems.push(this.inv.hotbar[i]);
          this.inv.hotbar[i] = null;
        }
      }
      for (let i = 0; i < this.inv.bagSize; i++) {
        if (this.inv.bag[i]) {
          droppedItems.push(this.inv.bag[i]);
          this.inv.bag[i] = null;
        }
      }
      if (this.inv.equip.head) {
        droppedItems.push(this.inv.equip.head);
        this.inv.equip.head = null;
      }
      if (this.inv.equip.body) {
        droppedItems.push(this.inv.equip.body);
        this.inv.equip.body = null;
      }

      if (droppedItems.length > 0) {
        this.spawnDeathBag(this.player.x, this.player.z, droppedItems, this.playerName);
      }

      this.world.spawnParticles(this.player.x, 1.0, this.player.z, 0xc41e18, 22, 5.2, 0.18);
      this.world.spawnShockwaveRing(this.player.x, 0.2, this.player.z, 0xffd54f, 3.0, 0.45);
      G.sound.playHit(true);

      // Day: Respawn immediately at House! | Night: 10-second respawn lockout, then respawn at House!
      if (this.isNight) {
        this.player.deadRespawnTimer = 10.0;
        if (this.player.mesh) this.player.mesh.visible = false;
        if (this.ui) {
          this.ui.pushNotice('夜間に倒れた！10秒後に家で復活します（物資は倒れた場所に残ります）', 'warn');
          this.ui.renderAll();
        }
      } else {
        if (this.ui) {
          this.ui.pushNotice('倒された！家にリスポーンしました（物資は消えない遺品バッグに落ちています）', 'warn');
        }
        this.respawnPlayerAtHouse();
      }
    }

    spawnDeathBag(x, z, items, ownerName, bagId, fromRemote) {
      const id = bagId || 'bag_' + Math.random().toString(36).slice(2, 9);
      const mesh = G.Voxels.createDeathBagMesh();
      mesh.position.set(x, 0, z);
      this.world.scene.add(mesh);
      const entry = {
        id,
        ownerName: ownerName || this.playerName,
        x,
        z,
        items: Array.isArray(items) ? items : [],
        age: 0,
        mesh,
      };
      this.deathBags.push(entry);
      if (!fromRemote && this.net && this.net.isOnline()) {
        this.net.sendAction('deathbag_spawn', {
          id,
          ownerName: entry.ownerName,
          x: +x.toFixed(2),
          z: +z.toFixed(2),
          items: entry.items,
        });
      }
      return entry;
    }

    findNearbyDeathBag(maxDist) {
      let best = null;
      let bestD = maxDist || 3.0;
      for (const bag of this.deathBags) {
        const d = Math.hypot(bag.x - this.player.x, bag.z - this.player.z);
        if (d <= bestD) {
          bestD = d;
          best = bag;
        }
      }
      return best;
    }

    tryLootDeathBag(bag) {
      if (!bag) return false;
      const remaining = [];
      let recovered = 0;

      for (let i = 0; i < bag.items.length; i++) {
        const inst = bag.items[i];
        if (!inst) continue;
        const def = G.ITEMS[inst.id];
        if (!def) continue;

        // Auto re-equip armor if slot is empty
        if (def.category === 'armor' && def.equipSlot && !this.inv.equip[def.equipSlot]) {
          this.inv.equip[def.equipSlot] = inst;
          recovered++;
          continue;
        }
        const added = this.inv.addItem(inst.id, inst.count || 1, def.stackable ? null : inst);
        if (added > 0) {
          recovered++;
          if (def.stackable && added < inst.count) {
            inst.count -= added;
            remaining.push(inst);
          }
        } else {
          remaining.push(inst);
        }
      }

      bag.items = remaining;
      if (recovered > 0) {
        G.sound.playPickup();
        this.syncPlayerVisuals();
        if (this.ui) {
          this.ui.pushNotice(
            remaining.length === 0
              ? `遺品バッグから全 ${recovered} 個の物資を回収した！`
              : `${recovered} 個の物資を回収した（残り ${remaining.length} 個はバッグに残留）`,
            'good'
          );
          this.ui.renderAll();
        }
      } else if (this.ui) {
        this.ui.pushNotice('インベントリに空きがありません！', 'warn');
      }

      if (bag.items.length === 0) {
        const idx = this.deathBags.indexOf(bag);
        if (idx !== -1) this.deathBags.splice(idx, 1);
        this.world.scene.remove(bag.mesh);
        if (this.net && this.net.isOnline()) {
          this.net.sendAction('deathbag_remove', { id: bag.id });
        }
      }
      return recovered > 0;
    }

    // --- Expedition Supply Airdrops (Distant High-Reward Crates!) ---
    spawnAirdrop(x, z, dropId, fromRemote) {
      const id = dropId || 'air_' + Math.random().toString(36).slice(2, 9);
      const mesh = G.Voxels.createAirdropMesh();
      mesh.position.set(x, 0, z);
      this.world.scene.add(mesh);
      const entry = { id, x, z, mesh };
      this.airdrops.push(entry);
      if (!fromRemote && this.net && this.net.isOnline()) {
        this.net.sendAction('airdrop_spawn', { id, x: +x.toFixed(1), z: +z.toFixed(1) });
      }
      return entry;
    }

    findNearbyAirdrop(maxDist) {
      let best = null;
      let bestD = maxDist || 3.2;
      for (const ad of this.airdrops) {
        const d = Math.hypot(ad.x - this.player.x, ad.z - this.player.z);
        if (d <= bestD) {
          bestD = d;
          best = ad;
        }
      }
      return best;
    }

    tryOpenAirdrop(ad) {
      if (!ad) return false;
      const idx = this.airdrops.indexOf(ad);
      if (idx !== -1) this.airdrops.splice(idx, 1);
      this.world.scene.remove(ad.mesh);

      G.sound.playLevelUp();
      this.world.spawnShockwaveRing(ad.x, 0.2, ad.z, 0xffd54f, 4.0, 0.45);
      this.world.spawnParticles(ad.x, 1.0, ad.z, 0xffe484, 24, 5.2, 0.2);

      // Rich expedition rewards: materials + suppressor/attachments + ammo + rare weapon!
      const scale = Math.max(1, 1 + (this.day - 1) * 0.45);
      const rarePool = ['rifle', 'marksman', 'shotgun', 'crossbow', 'lmg', 'flamethrower', 'grenade_launcher'];
      if (this.day >= 2) rarePool.push('rpg', 'railgun');
      const wPick = rarePool[Math.floor(Math.random() * rarePool.length)];
      const attPool = ['att_suppressor', 'att_dot_sight', 'att_tac_light', 'att_ext_mag', 'att_muzzle'];
      const attPick = attPool[Math.floor(Math.random() * attPool.length)];

      this.spawnDrop(wPick, 1, ad.x + 0.6, ad.z);
      this.spawnDrop(attPick, 1, ad.x - 0.6, ad.z);
      this.spawnDrop('scrap', Math.round(14 * scale), ad.x, ad.z + 0.7);
      this.spawnDrop('electronics', Math.round(6 * scale), ad.x, ad.z - 0.7);
      this.spawnDrop('gunpowder', Math.round(10 * scale), ad.x + 0.6, ad.z + 0.6);
      this.spawnDrop('medkit', 2, ad.x - 0.6, ad.z - 0.6);
      this.spawnDrop('ammo_rifle', Math.round(36 * scale), ad.x + 0.9, ad.z - 0.3);

      if (this.ui) {
        this.ui.pushNotice('補給物資（エアドロップ）を開封した！大量のレア物資が出現！', 'good');
      }
      if (this.net && this.net.isOnline()) {
        this.net.sendAction('airdrop_open', { id: ad.id });
      }
      return true;
    }

    // --- 7DTD-Style Wild House Furniture Looting (Shelves, Chests, Weapon Lockers, Med & Tool Cabinets!) ---
    findNearbyFurniture(maxDist) {
      const list = (this.world && this.world.furniture) || [];
      let best = null;
      let bestD = maxDist || 2.75;
      for (let i = 0; i < list.length; i++) {
        const fn = list[i];
        if (Math.abs(fn.x - this.player.x) > 3.2 || Math.abs(fn.z - this.player.z) > 3.2) continue;
        const d = Math.hypot(fn.x - this.player.x, fn.z - this.player.z);
        if (d <= bestD) {
          bestD = d;
          best = fn;
        }
      }
      return best;
    }

    rollWeightedLoot(table) {
      if (!table || table.length === 0) return null;
      let totalW = 0;
      for (let i = 0; i < table.length; i++) totalW += table[i].w;
      let r = Math.random() * totalW;
      for (let i = 0; i < table.length; i++) {
        r -= table[i].w;
        if (r <= 0) return table[i];
      }
      return table[table.length - 1];
    }

    tryLootFurniture(fn) {
      if (!fn) return false;
      if (fn.looted) {
        if (this.ui) this.ui.pushNotice(`この${fn.name}はすでに空っぽだ`, 'info');
        return false;
      }
      fn.looted = true;
      G.Voxels.setFurnitureLootedVisual(fn.mesh, true);

      const table = G.FURNITURE_LOOT_TABLES[fn.kind] || G.FURNITURE_LOOT_TABLES.shelf;
      const distBonus = Math.hypot(fn.x, fn.z) > 160 ? 1 : 0;
      const rollCount = 2 + Math.floor(Math.random() * 2) + distBonus; // 2..4 items per container!
      const gainedNames = [];
      let droppedCount = 0;

      for (let r = 0; r < rollCount; r++) {
        const entry = this.rollWeightedLoot(table);
        if (!entry || !G.ITEMS[entry.id]) continue;
        const def = G.ITEMS[entry.id];
        const qty = def.stackable
          ? entry.min + Math.floor(Math.random() * (entry.max - entry.min + 1))
          : 1;

        // Try adding directly to player inventory (or auto-equip attachment / fuse duplicate gear!)
        let handled = false;
        if (def.category === 'attachment') {
          const attRes = this.inv.autoEquipAttachment(entry.id);
          if (attRes.status === 'equipped') {
            gainedNames.push(`⚙${def.name}`);
            handled = true;
          }
        } else if (!def.stackable && (def.category === 'weapon' || def.category === 'tool' || def.category === 'armor')) {
          const fuseRes = this.inv.fuseDroppedEquipment(entry.id, null);
          if (fuseRes) {
            gainedNames.push(`★${def.name}Lv.${fuseRes.newLv}`);
            handled = true;
          }
        }

        if (!handled) {
          const added = this.inv.addItem(entry.id, qty);
          if (added > 0) {
            gainedNames.push(def.stackable && added > 1 ? `${def.name}×${added}` : def.name);
            if (added < qty) {
              this.spawnDrop(entry.id, qty - added, this.player.x + (Math.random() - 0.5) * 0.8, this.player.z + (Math.random() - 0.5) * 0.8);
              droppedCount++;
            }
          } else {
            // Bag full -> drop neatly at player's feet so nothing is lost!
            this.spawnDrop(entry.id, qty, this.player.x + (Math.random() - 0.5) * 0.8, this.player.z + (Math.random() - 0.5) * 0.8);
            gainedNames.push(`${def.name}(足元)`);
            droppedCount++;
          }
        }
      }

      G.sound.playPickup();
      this.world.spawnParticles(fn.x, 1.0, fn.z, 0xffe484, 14, 3.6, 0.14);
      this.syncPlayerVisuals();
      if (this.ui) {
        const summary = gainedNames.length > 0 ? gainedNames.join(' / ') : '何も見つからなかった';
        this.ui.pushNotice(`📦 ${fn.name}を漁った：${summary}`, 'good');
        if (droppedCount > 0) {
          this.ui.pushNotice('バッグがいっぱいのアイテムは足元に落ちました（[F]で拾えます）', 'info');
        }
        this.ui.renderAll();
      }
      if (this.net && this.net.isOnline()) {
        this.net.sendAction('furniture_loot', { id: fn.id });
      }
      return true;
    }

    restockAllFurniture() {
      const list = (this.world && this.world.furniture) || [];
      let count = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i].looted) {
          list[i].looted = false;
          G.Voxels.setFurnitureLootedVisual(list[i].mesh, false);
          count++;
        }
      }
      if (count > 0 && this.ui) {
        this.ui.pushNotice(`各地の廃屋の棚・ロッカーに新しい物資が補充された！（${count}箇所）`, 'good');
      }
    }

    // --- Tactical Quick Ping ([Z] Key) ---
    placeQuickPing(customLabel, customColor) {
      let px = this.player.x;
      let pz = this.player.z;
      if (!customLabel) {
        if (this.viewMode === 'fps') {
          const fx = Math.sin(this.player.yaw);
          const fz = Math.cos(this.player.yaw);
          const obs = this.world.raycastObstacle(this.player.x, this.player.z, fx, fz, 40, this.player.y || 0, true);
          const dist = obs ? obs.dist : 22;
          px = this.player.x + fx * dist;
          pz = this.player.z + fz * dist;
        } else {
          px = this.mouse.worldX;
          pz = this.mouse.worldZ;
        }
      }
      const label = customLabel || `${this.playerName} のピン`;
      const color = customColor || 0x4cc9ff;
      this.world.spawnPing(px, pz, label, color);
      G.sound.playPing();
      if (this.ui) {
        this.ui.pushNotice(`📍 ${label} をマークした`, 'info');
      }
      if (this.net && this.net.isOnline()) {
        this.net.sendAction('ping', { x: +px.toFixed(1), z: +pz.toFixed(1), label, color });
      }
    }

    // --- Shootable Explosive Red Fuel Barrel! ---
    explodeBarrel(prop, fromRemote) {
      const idx = this.world.props.indexOf(prop);
      if (idx === -1) return;
      this.world.props.splice(idx, 1);
      this.world.scene.remove(prop.mesh);

      const bx = prop.x;
      const bz = prop.z;
      const blastR = 5.8;
      G.sound.playExplosion();
      this.world.addCameraShake(0.65);
      this.world.triggerFlashLight(bx, 1.6, bz, 0xff6e24, 9.5, 0.34, 28);
      this.world.spawnExplosionEffect(bx, bz, blastR, true);
      this.emitNoise(bx, bz, 36, true);

      if (!fromRemote && this.net && this.net.isOnline()) {
        this.net.sendAction('barrel_explode', { id: prop.id, x: bx, z: bz });
      }

      // Blast all zombies in radius!
      for (const z of this.zombies) {
        if (z.dead) continue;
        const d = Math.hypot(z.x - bx, z.z - bz);
        if (d <= blastR + z.radius) {
          const falloff = Math.max(0.35, 1 - d / (blastR + 1.2));
          const nx = (z.x - bx) / (d || 1);
          const nz = (z.z - bz) / (d || 1);
          this.damageZombie(z, Math.round(280 * falloff), nx * 2.6, nz * 2.6, false, 'blast');
        }
      }
      if (this.ui && !fromRemote) {
        this.ui.pushNotice('赤いドラム缶が爆発した！', 'warn');
      }
    }

    findNearbyInfectedPeer(maxDist) {
      if (this.player.infected || this.player.deadRespawnTimer > 0) return null;
      if (!this.net || this.net.peers.size === 0) return null;
      let best = null;
      let bestD = maxDist || 3.3;
      for (const peer of this.net.peers.values()) {
        if (!peer.infected || peer.respawning) continue;
        const d = Math.hypot(peer.x - this.player.x, peer.z - this.player.z);
        if (d <= bestD) {
          bestD = d;
          best = peer;
        }
      }
      return best;
    }

    tryCureInfectedPeer(peer) {
      if (!peer || !peer.infected || peer.respawning) return false;
      if (!this.inv.consumeItem('medkit', 1, false)) {
        this.ui.pushNotice('治療には「回復薬」が必要です！（作業台でクラフト可能）', 'warn');
        return false;
      }
      G.sound.playCure();
      this.world.spawnShockwaveRing(peer.x, 0.2, peer.z, 0x4ef59c, 2.8, 0.4);
      this.world.spawnParticles(peer.x, 1.2, peer.z, 0x6effb8, 22, 4.8, 0.16);
      this.ui.pushNotice(`${peer.name} に回復薬を飲ませて感染を治療した！`, 'good');
      this.ui.renderHotbar();
      this.ui.renderAmmoPanel();
      if (peer.isTestDummy) {
        peer.infected = false;
        peer.infectedTimer = 0;
        G.Voxels.setPlayerInfectedVisual(peer.mesh, false);
        if (peer.labelEl) {
          peer.labelEl.classList.remove('infected');
          peer.labelEl.textContent = peer.name;
        }
      } else if (this.net && this.net.isOnline()) {
        this.net.sendAction('cure_peer', { targetId: peer.id, healerName: this.playerName });
      }
      return true;
    }

    damageInfectedPeer(peer, amount, knockX, knockZ, hitKind) {
      if (!peer || !peer.infected || peer.respawning) return;
      const dmg = Math.max(1, Math.round(amount));
      const sparkCol =
        hitKind === 'plasma'
          ? 0x6ee2ff
          : hitKind === 'blast' || hitKind === 'flame'
            ? 0xffa638
            : 0xffe88c;
      this.world.spawnDirectionalSpray(peer.x, 1.15, peer.z, -(knockX || 0), -(knockZ || 0), sparkCol, 4, 4.5, 0.1, true);
      this.world.spawnDirectionalSpray(peer.x, 1.1, peer.z, knockX || 0, knockZ || 0, 0xc41e18, 7, 5.2, 0.14, false);

      let killed = false;
      if (peer.isTestDummy) {
        peer.hp = Math.max(0, (peer.hp || 50) - dmg);
        killed = peer.hp <= 0;
        if (killed) {
          peer.infected = false;
          peer.respawning = true;
          peer.respawnFloat = 60.0;
          peer.respawnLeft = 60;
          peer.mesh.visible = false;
          G.Voxels.setPlayerInfectedVisual(peer.mesh, false);
          this.world.spawnShockwaveRing(peer.x, 0.2, peer.z, 0xff5242, 2.6, 0.36);
          this.world.spawnParticles(peer.x, 1.0, peer.z, 0xc41e18, 18, 5.0, 0.18);
          this.ui.pushNotice(`感染した ${peer.name} を撃破！ 60秒後に家から復活します`, 'warn');
        }
      } else {
        const estHp = (peer.hp || 100) - dmg;
        killed = estHp <= 0;
        peer.hp = Math.max(0, estHp);
        if (this.net && this.net.isOnline()) {
          this.net.sendAction('damage_infected_peer', {
            targetId: peer.id,
            damage: dmg,
            killerName: this.playerName,
            hitKind: hitKind || 'bullet',
          });
        }
      }

      G.sound.playHit(killed);
      if (this.ui) {
        if (this.ui.flashHitMarker) this.ui.flashHitMarker(killed);
        if (this.ui.spawnDamageNumber) {
          this.ui.spawnDamageNumber(peer.x, 1.9, peer.z, dmg, hitKind, killed);
        }
      }
    }

    handleInteract() {
      // 0) Revive a nearby downed co-op ally!
      const nearDowned = this.findNearbyDownedPeer(3.2);
      if (nearDowned) {
        this.tryReviveDownedPeer(nearDowned);
        return;
      }

      // 1) Cure a nearby infected co-op ally with a Medkit!
      const nearInfected = this.findNearbyInfectedPeer(3.3);
      if (nearInfected) {
        this.tryCureInfectedPeer(nearInfected);
        return;
      }

      // 2) Recover permanent Death Bag (fallen loot)
      const nearBag = this.findNearbyDeathBag(3.2);
      if (nearBag) {
        this.tryLootDeathBag(nearBag);
        return;
      }

      // 3) Open nearby Expedition Supply Airdrop
      const nearAir = this.findNearbyAirdrop(3.4);
      if (nearAir) {
        this.tryOpenAirdrop(nearAir);
        return;
      }

      // 3.5) Loot nearby Wild House Furniture (Shelves, Chests, Weapon Lockers, Med/Tool Cabinets!)
      const nearFurn = this.findNearbyFurniture(2.75);
      if (nearFurn) {
        this.tryLootFurniture(nearFurn);
        return;
      }

      // 4) Check proximity to Chest, Bath or Workbench inside house
      if (this.player.insideHouse) {
        const cp = this.world.getChestWorldPos();
        const bp = this.world.getBenchWorldPos();
        const bathP = this.world.getBathWorldPos();
        const dc = Math.hypot(this.player.x - cp.x, this.player.z - cp.z);
        const db = Math.hypot(this.player.x - bp.x, this.player.z - bp.z);
        const dBath = Math.hypot(this.player.x - bathP.x, this.player.z - bathP.z);

        if (dBath < 2.8 && dBath <= dc && dBath <= db) {
          this.startBath();
          return;
        }
        if (db < 3.1 && db <= dc) {
          this.openModal('workbench');
          return;
        }
        if (dc < 3.1 && dc < db) {
          this.openModal('chest');
          return;
        }
        this.openModal(this.player.x >= 0 ? 'workbench' : 'chest');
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

      // 1) Throwables (Molotov Cocktail & Frag Grenade!)
      if (def.throwable) {
        return this.throwExplosive(def, cont, idx);
      }

      // 2) Energy Drink (Refills Stamina + 60s Sprint Speed & Stamina Boost!)
      if (def.staminaBoostSec) {
        this.player.stamina = this.player.maxStamina || 100;
        this.player.energyBoostTimer = Math.max(this.player.energyBoostTimer || 0, def.staminaBoostSec);
        item.count -= 1;
        if (item.count <= 0) this.inv.setSlot(cont, idx, null);
        G.sound.playCure();
        this.world.spawnParticles(this.player.x, (this.player.y || 0) + 1.2, this.player.z, 0x42d9ff, 14, 3.2, 0.14);
        this.ui.pushNotice(`⚡ エナジードリンクを飲んだ！60秒間ダッシュ強化＆スタミナ全快！`, 'good');
        this.ui.renderAll();
        this.syncPlayerVisuals();
        return true;
      }

      // 3) Field Repair Kit (Instantly repairs damaged House & nearby structures within 5m!)
      if (def.repairAmount) {
        let repairedAny = 0;
        const amt = def.repairAmount;
        const b = this.world.houseBounds;
        const distHouse = Math.hypot(
          Math.max(0, Math.abs(this.player.x) - b.hw),
          Math.max(0, Math.abs(this.player.z) - b.hd)
        );
        if (distHouse <= 5.5 && this.house.hp < this.house.maxHp) {
          this.house.hp = Math.min(this.house.maxHp, this.house.hp + amt);
          this.net.sendAction('house_repair', { hp: this.house.hp });
          repairedAny++;
        }
        for (const st of this.world.structures) {
          if (st.hp < st.maxHp && Math.hypot(st.x - this.player.x, st.z - this.player.z) <= 5.5) {
            st.hp = Math.min(st.maxHp, st.hp + amt);
            repairedAny++;
          }
        }
        if (repairedAny === 0) {
          this.ui.pushNotice('周囲5m以内に修理が必要な家・建築物がありません', 'warn');
          return false;
        }
        item.count -= 1;
        if (item.count <= 0) this.inv.setSlot(cont, idx, null);
        G.sound.playBuild();
        this.world.spawnShockwaveRing(this.player.x, 0.25, this.player.z, 0xffe46b, 4.8, 0.38);
        this.ui.pushNotice(`🔧 応急修理キットで周囲の拠点・建築物 ${repairedAny}箇所を +${amt} 修理した！`, 'good');
        this.ui.renderAll();
        this.syncPlayerVisuals();
        return true;
      }

      // 4) Healing Items (Bandage / Medkit / First Aid Kit)
      if (def.healAmount || def.healPct) {
        if (this.player.hp >= this.player.maxHp && !def.curesInfection) {
          this.ui.pushNotice('HPはすでに満タンです', 'warn');
          return false;
        }
        const healAmt = Math.max(
          def.healAmount || 32,
          Math.round(this.player.maxHp * (def.healPct || 0.3))
        );
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + healAmt);
        if (def.curesInfection) {
          this.player.stamina = this.player.maxStamina || 100;
        }
        item.count -= 1;
        if (item.count <= 0) this.inv.setSlot(cont, idx, null);
        G.sound.playPickup();
        this.world.spawnParticles(this.player.x, (this.player.y || 0) + 1.2, this.player.z, 0x4de67b, 12, 2.8, 0.14);
        this.ui.pushNotice(`${def.name}を使用！HPを ${Math.min(healAmt, this.player.maxHp)} 回復した`, 'good');
        this.ui.renderAll();
        this.syncPlayerVisuals();
        return true;
      }
      return false;
    }

    throwExplosive(def, cont, idx) {
      const item = this.inv.getSlot(cont, idx);
      if (!item) return false;
      const fx = Math.sin(this.player.yaw);
      const fz = Math.cos(this.player.yaw);
      const aimDist = Math.hypot(this.mouse.worldX - this.player.x, this.mouse.worldZ - this.player.z);
      let throwDist =
        this.viewMode === 'fps'
          ? Math.min(def.range || 18, 14)
          : Math.min(def.range || 18, Math.max(2.8, aimDist));
      const obs = this.world.raycastObstacle(this.player.x, this.player.z, fx, fz, throwDist, this.player.y || 0, true);
      if (obs && obs.dist < throwDist) throwDist = Math.max(0.6, obs.dist - 0.35);
      const ix = this.player.x + fx * throwDist;
      const iz = this.player.z + fz * throwDist;
      const isMolotov = def.throwable === 'molotov';

      item.count -= 1;
      if (item.count <= 0) this.inv.setSlot(cont, idx, null);
      this.player.swingTimer = 0.22;
      G.sound.playExplosion();
      this.world.spawnTracer(
        this.player.x,
        (this.player.y || 0) + 1.25,
        this.player.z,
        ix,
        0.4,
        iz,
        isMolotov ? 0xff7b29 : 0xffe066,
        0.12,
        0.18
      );
      this.world.addCameraShake(isMolotov ? 0.32 : 0.65);
      this.world.triggerFlashLight(ix, 1.5, iz, isMolotov ? 0xff7b29 : 0xff6e24, isMolotov ? 6.5 : 9.0, 0.35, 22);
      this.world.spawnExplosionEffect(ix, iz, def.blastRadius || 4.5, !isMolotov);
      if (isMolotov) {
        this.world.spawnGroundDecal(ix, iz, 0xc9481a, 3.6, 0.72, 7.0);
        this.world.spawnParticles(ix, 0.6, iz, 0xff8c29, 28, 5.5, 0.22);
      }
      this.emitNoise(ix, iz, isMolotov ? 22 : 38);

      const blastR = def.blastRadius || 4.5;
      for (const z of this.zombies) {
        if (z.dead) continue;
        const d = Math.hypot(z.x - ix, z.z - iz);
        if (d <= blastR + z.radius) {
          const falloff = Math.max(0.45, 1 - d / (blastR + 1.2));
          const nx = (z.x - ix) / (d || 1);
          const nz = (z.z - iz) / (d || 1);
          this.damageZombie(z, Math.round((def.damage || 120) * falloff), nx * (isMolotov ? 0.6 : 2.6), nz * (isMolotov ? 0.6 : 2.6), false, isMolotov ? 'flame' : 'blast');
          if (isMolotov) {
            z.burnTimer = Math.max(z.burnTimer || 0, 6.5);
            z.burnDps = Math.max(z.burnDps || 0, def.burnDps || 30);
          }
        }
      }
      this.syncPlayerVisuals();
      this.ui.renderAll();
      return true;
    }

    // --- Crafting (Supports Batch Craft x1 / x5 / MAX!), House Upgrade & House Repair ---
    craftRecipe(recipeId, times) {
      const rec = G.RECIPES.find((r) => r.id === recipeId);
      if (!rec) return false;
      const includeChest = this.player.insideHouse;
      if (!this.inv.hasMaterials(rec.cost, includeChest)) {
        this.ui.pushNotice('素材が不足しています', 'warn');
        return false;
      }
      const def = G.ITEMS[rec.result];

      // Auto-install perimeter walls directly around the house!
      if (rec.autoPerimeter) {
        this.inv.consumeMaterials(rec.cost, includeChest);
        const minWallLv = rec.result === 'stone_wall' ? 20 : 1;
        this.wallLevel = Math.max(this.wallLevel, minWallLv);
        const count = this.world.buildPerimeterWalls(rec.result, this.wallLevel);
        this.net.sendAction('build_perimeter', { itemId: rec.result, wallLevel: this.wallLevel });
        G.sound.playBuild();
        const wDef = G.WALL_LEVELS[this.wallLevel - 1];
        this.ui.pushNotice(`家の周囲に Lv.${this.wallLevel}「${wDef.name}」(${count}基) を自動設置しました！`, 'good');
        this.syncPlayerVisuals();
        this.ui.renderAll();
        return true;
      }

      // Attachments auto-equip onto an available gun in hotbar (1-6)
      if (def && def.category === 'attachment') {
        const attRes = this.inv.autoEquipAttachment(rec.result);
        if (attRes.status === 'equipped') {
          this.inv.consumeMaterials(rec.cost, includeChest);
          G.sound.playBuild();
          this.ui.pushNotice(`⚙ ${def.name} を作成し、${attRes.gunName} に自動装着しました！`, 'good');
          this.syncPlayerVisuals();
          this.ui.renderAll();
          return true;
        }
        if (attRes.status === 'already_equipped') {
          this.ui.pushNotice(`所持中のすべての銃に「${def.name}」がすでに装着済みです`, 'warn');
        } else {
          this.ui.pushNotice(`装着できる銃がないため「${def.name}」を作成できません`, 'warn');
        }
        return false;
      }

      const maxPossible = this.inv.getMaxCraftTimes ? this.inv.getMaxCraftTimes(rec.cost, includeChest) : 1;
      const targetTimes = Math.max(1, Math.min(maxPossible, def && def.stackable ? (times || 1) : 1));
      let totalAdded = 0;

      for (let t = 0; t < targetTimes; t++) {
        if (!this.inv.hasMaterials(rec.cost, includeChest)) break;
        const added = this.inv.addItem(rec.result, rec.count);
        if (added <= 0) {
          if (totalAdded === 0) {
            this.ui.pushNotice('インベントリに空きがありません', 'warn');
            return false;
          }
          break;
        }
        this.inv.consumeMaterials(rec.cost, includeChest);
        totalAdded += added;
      }

      if (totalAdded <= 0) return false;
      G.sound.playBuild();
      this.ui.pushNotice(`${def.name} ×${totalAdded} を作成した！`, 'good');
      this.syncPlayerVisuals();
      this.ui.renderAll();
      return true;
    }

    upgradeHouse(steps) {
      const maxSteps = Math.max(1, steps || 1);
      const includeChest = this.player.insideHouse;
      let gained = 0;

      for (let s = 0; s < maxSteps; s++) {
        const nextIdx = this.house.levelIndex + 1;
        if (nextIdx >= G.HOUSE_LEVELS.length) break;
        const nextDef = G.HOUSE_LEVELS[nextIdx];
        if (!this.inv.hasMaterials(nextDef.cost, includeChest)) break;
        this.inv.consumeMaterials(nextDef.cost, includeChest);
        // House max HP is FIXED (does NOT increase via leveling — defend with outer structures & traps!)
        this.house.levelIndex = nextIdx;
        this.house.maxHp = nextDef.maxHp;
        gained++;
      }

      if (gained <= 0) {
        this.ui.pushNotice('家のレベルアップに必要な素材が不足しています', 'warn');
        return false;
      }

      const curDef = G.HOUSE_LEVELS[this.house.levelIndex];
      this.inv.expandChest(curDef.chestSlots);
      this.world.buildHouse(this.house.levelIndex);
      this.world.setHouseRoofHidden(this.player.insideHouse);

      if (this.wallLevel > 0) {
        this.world.buildPerimeterWalls(this.wallLevel >= 20 ? 'stone_wall' : 'wood_wall', this.wallLevel);
      }

      G.sound.playLevelUp();
      this.world.spawnParticles(0, 3.0, 0, 0xf0b040, 28, 6, 0.24);
      this.ui.pushNotice(
        `拠点が Lv.${curDef.level}「${curDef.name}」に拡張された！（チェスト${curDef.chestSlots}マス）`,
        'good'
      );
      this.net.sendAction('house_upgrade', {
        levelIndex: this.house.levelIndex,
        hp: this.house.hp,
        maxHp: this.house.maxHp,
        wallLevel: this.wallLevel,
      });
      this.saveGame(true);
      this.ui.renderAll();
      return true;
    }

    repairAllBase() {
      let didAny = false;
      if (this.house.hp < this.house.maxHp) {
        if (this.repairHouse()) didAny = true;
      }
      if (this.wallLevel > 0) {
        if (this.repairPerimeterWalls()) didAny = true;
      }
      if (!didAny && this.ui) {
        this.ui.pushNotice('修理できる箇所がないか、素材が不足しています', 'info');
      }
      return didAny;
    }

    upgradeWall(steps) {
      const maxSteps = Math.max(1, steps || 1);
      const includeChest = this.player.insideHouse;
      let gained = 0;

      for (let s = 0; s < maxSteps; s++) {
        const nextLv = this.wallLevel + 1;
        if (nextLv > G.WALL_LEVELS.length) break;
        const nextDef = G.WALL_LEVELS[nextLv - 1];
        if (!this.inv.hasMaterials(nextDef.cost, includeChest)) break;
        this.inv.consumeMaterials(nextDef.cost, includeChest);
        this.wallLevel = nextLv;
        gained++;
      }

      if (gained <= 0) {
        this.ui.pushNotice('城壁のレベルアップに必要な素材が不足しています', 'warn');
        return false;
      }

      const itemId = this.wallLevel >= 20 ? 'stone_wall' : 'wood_wall';
      const wDef = G.WALL_LEVELS[this.wallLevel - 1];
      const count = this.world.buildPerimeterWalls(itemId, this.wallLevel);
      G.sound.playLevelUp();
      this.ui.pushNotice(`外周城壁を Lv.${this.wallLevel}「${wDef.name}」(${count}基) に強化設置した！`, 'good');
      this.net.sendAction('build_perimeter', { itemId, wallLevel: this.wallLevel });
      this.saveGame(true);
      this.ui.renderAll();
      return true;
    }

    repairPerimeterWalls() {
      if (this.wallLevel <= 0) return false;
      const wDef = G.WALL_LEVELS[this.wallLevel - 1];
      const repairCost = {};
      for (const [k, v] of Object.entries(wDef.cost)) {
        repairCost[k] = Math.max(1, Math.round(v * 0.35));
      }
      const includeChest = this.player.insideHouse;
      if (!this.inv.hasMaterials(repairCost, includeChest)) {
        this.ui.pushNotice('城壁の修復に必要な素材が不足しています', 'warn');
        return false;
      }
      this.inv.consumeMaterials(repairCost, includeChest);
      const itemId = this.wallLevel >= 20 ? 'stone_wall' : 'wood_wall';
      this.world.buildPerimeterWalls(itemId, this.wallLevel);
      G.sound.playBuild();
      this.ui.pushNotice(`外周城壁 Lv.${this.wallLevel} をすべて修復・再構築した！`, 'good');
      this.net.sendAction('build_perimeter', { itemId, wallLevel: this.wallLevel });
      this.ui.renderAll();
      return true;
    }

    upgradeEquipmentSlot(cont, idx, steps) {
      const includeChest = this.player.insideHouse;
      const item = this.inv.getSlot(cont, idx);
      if (!item) return false;
      const gained = this.inv.upgradeEquipment(cont, idx, includeChest, steps || 1);
      if (gained <= 0) {
        this.ui.pushNotice('装備の強化に必要な素材が不足しています', 'warn');
        return false;
      }
      const def = G.ITEMS[item.id];
      G.sound.playLevelUp();
      this.syncPlayerVisuals();
      this.ui.pushNotice(`${def.name} を Lv.${item.upgradeLv} に強化した！`, 'good');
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
        if (def.maxPlaced) {
          const curCount = this.world.structures.filter((s) => s.itemId === sel.id).length;
          if (curCount >= def.maxPlaced) {
            this.ui.pushNotice(
              `${def.name}は最大 ${def.maxPlaced}基 まで設置できます（現在 ${curCount}/${def.maxPlaced}）`,
              'warn'
            );
            return;
          }
        }
        if (!this.world.canPlaceStructure(gx, gz, def.buildType)) {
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

    // Compute live bullet spread (rad):
    // Hip-fire (Left Click only) has wide base spread + heavy recoil bloom!
    // Aiming (Hold Right Click) reduces spread & recoil noticeably, while still keeping realistic bloom on sustained fire!
    getCurrentGunSpread(itemInst, stats) {
      if (!itemInst || !stats) return 0;
      const base = stats.spread || 0.05;
      const bloom = this.player.recoilSpread || 0;
      if (this.player.isAiming) {
        const adsBase =
          itemInst.id === 'shotgun'
            ? Math.max(0.11, base * 0.85)
            : Math.max(0.036, base * 0.72);
        return Math.min(0.22, adsBase + bloom * 0.65);
      }
      // Hip-fire: noticeably wide & wild when spraying!
      const hipBase =
        itemInst.id === 'shotgun'
          ? Math.max(0.24, base * 1.9)
          : Math.max(0.135, base * 2.9);
      return Math.min(0.48, hipBase + bloom);
    }

    fireGun(itemInst, stats) {
      itemInst.ammo -= 1;
      const isAiming = !!this.player.isAiming;
      const effectiveSpread = this.getCurrentGunSpread(itemInst, stats);
      const kickBeforeShot = this.player.recoilKickYaw || 0;

      this.player.fireCooldown = stats.fireRate;
      this.player.muzzleTimer = stats.special === 'flame' ? 0.08 : 0.055;
      const mf = this.player.mesh.userData.muzzleFlash;
      mf.visible = true;
      mf.rotation.z = Math.random() * Math.PI;
      const mfScale =
        stats.special === 'rocket' || stats.special === 'railgun'
          ? 1.55
          : itemInst.id === 'shotgun' || itemInst.id === 'marksman'
            ? 1.25
            : 0.9 + Math.random() * 0.35;
      mf.scale.set(mfScale, mfScale, mfScale);

      // Weapon recoil accumulation (Hip-fire builds heavy spread & muzzle jump; Right-click ADS stays tight!)
      const heavyGun =
        stats.special === 'rocket' ||
        stats.special === 'grenade' ||
        stats.special === 'railgun' ||
        itemInst.id === 'shotgun' ||
        itemInst.id === 'marksman';
      const recoilPerShot =
        stats.special === 'rocket' || stats.special === 'railgun'
          ? 0.14
          : stats.special === 'grenade' || itemInst.id === 'shotgun' || itemInst.id === 'marksman'
            ? 0.11
            : itemInst.id === 'lmg' || itemInst.id === 'rifle'
              ? 0.068
              : itemInst.id === 'smg'
                ? 0.058
                : stats.special === 'flame'
                  ? 0.022
                  : 0.072;

      const recoilMult = isAiming ? 0.48 : 1.0;
      const maxRecoil = isAiming ? 0.165 : 0.34;
      this.player.recoilSpread = Math.min(
        maxRecoil,
        (this.player.recoilSpread || 0) + recoilPerShot * recoilMult
      );
      const yawKickAmp = (heavyGun ? 0.26 : 0.17) * (isAiming ? 0.45 : 1.0);
      this.player.recoilKickYaw = Math.max(
        -0.34,
        Math.min(0.34, (this.player.recoilKickYaw || 0) + (Math.random() - 0.5) * 2 * yawKickAmp)
      );

      this.player.recoilAmount = Math.min(
        1.0,
        (this.player.recoilAmount || 0) + (heavyGun ? 0.85 : 0.42) * (isAiming ? 0.72 : 1.0)
      );
      const pitchKick =
        (heavyGun ? 0.068 : stats.special === 'flame' ? 0.006 : 0.026) * (isAiming ? 0.52 : 1.0);
      this.player.recoilPitch = Math.min(0.26, (this.player.recoilPitch || 0) + pitchKick);
      if (this.ui && this.ui.pulseReticle) this.ui.pulseReticle(heavyGun && !isAiming);
      const shakeBase =
        stats.special === 'rocket'
          ? 0.55
          : stats.special === 'railgun'
            ? 0.48
            : stats.special === 'grenade' || itemInst.id === 'shotgun'
              ? 0.28
              : stats.special === 'flame'
                ? 0.07
                : 0.13;
      this.world.addCameraShake(shakeBase * (isAiming ? 0.68 : 1.15));
      G.sound.playShoot(itemInst.id, !!stats.suppressed);
      this.emitNoise(this.player.x, this.player.z, stats.noiseRange || 16, !stats.suppressed);

      const shotYaw = this.player.yaw + kickBeforeShot * (isAiming ? 0.55 : 0.85);
      const playerY = this.player.y || 0;
      const muzzleX = this.player.x + Math.sin(shotYaw) * 0.95;
      const muzzleZ = this.player.z + Math.cos(shotYaw) * 0.95;

      // Eject spinning brass/red shell casing for ballistic firearms
      if (!stats.special && itemInst.id !== 'crossbow') {
        this.world.spawnShellCasing(
          this.player.x + Math.sin(this.player.yaw) * 0.45,
          1.15,
          this.player.z + Math.cos(this.player.yaw) * 0.45,
          this.player.yaw,
          itemInst.id === 'shotgun'
        );
      }

      // --- 1) Flamethrower: Strict Per-Target Wall/House Occlusion + Wall-Stopped Flame Jet! ---
      if (stats.special === 'flame') {
        const fx = Math.sin(shotYaw);
        const fz = Math.cos(shotYaw);
        const flameObs = this.world.raycastObstacle(this.player.x, this.player.z, fx, fz, stats.range, playerY, true);
        const effRange = flameObs ? Math.max(0.25, flameObs.dist - 0.1) : stats.range;

        const lightDist = Math.min(2.0, effRange * 0.65);
        this.world.triggerFlashLight(
          this.player.x + fx * lightDist,
          playerY + 1.4,
          this.player.z + fz * lightDist,
          0xff7b29,
          4.2,
          0.12,
          15
        );

        // Per-particle wall-checked volumetric flame jet (NEVER penetrates walls or house!)
        this.world.spawnFlameJet(this.player.x, this.player.z, playerY + 1.02, shotYaw, stats.range);

        // Hit & Ignite ONLY zombies with an unobstructed line-of-sight (no wall/house in between!)
        for (const z of this.zombies) {
          if (z.dead) continue;
          const vx = z.x - this.player.x;
          const vz = z.z - this.player.z;
          const dist = Math.hypot(vx, vz);
          if (dist <= stats.range + z.radius * 0.5 && dist > 0.01) {
            const nx = vx / dist;
            const nz = vz / dist;
            const dot = nx * fx + nz * fz;
            if (dot >= 0.78) {
              const targetObs = this.world.raycastObstacle(this.player.x, this.player.z, nx, nz, dist, playerY, true);
              if (targetObs && targetObs.dist < dist - 0.05) continue; // Blocked by wall or house!
              this.damageZombie(z, stats.damage, fx * 0.25, fz * 0.25, false, 'flame');
              z.burnTimer = 4.2;
              z.burnDps = Math.max(z.burnDps || 0, stats.burnDps || Math.round(stats.damage * 0.8));
            }
          }
        }
        // Hit infected co-op allies with flamethrower (also strictly wall-blocked!)
        if (this.net && this.net.peers.size > 0) {
          for (const peer of this.net.peers.values()) {
            if (!peer.infected || peer.respawning) continue;
            const vx = peer.x - this.player.x;
            const vz = peer.z - this.player.z;
            const dist = Math.hypot(vx, vz);
            if (dist <= stats.range + 0.3 && dist > 0.01) {
              const nx = vx / dist;
              const nz = vz / dist;
              const dot = nx * fx + nz * fz;
              if (dot >= 0.78) {
                const targetObs = this.world.raycastObstacle(this.player.x, this.player.z, nx, nz, dist, playerY, true);
                if (targetObs && targetObs.dist < dist - 0.05) continue;
                this.damageInfectedPeer(peer, stats.damage, fx * 0.3, fz * 0.3, 'flame');
              }
            }
          }
        }

        // Damage blocking wall, barrel or house when roasting it directly!
        if (flameObs) {
          if (flameObs.kind === 'barrel' && flameObs.prop) {
            this.explodeBarrel(flameObs.prop, false);
          } else if (flameObs.kind === 'wall' && flameObs.struct) {
            this.damageStructure(flameObs.struct, stats.damage, flameObs.x, flameObs.z);
          } else if (flameObs.kind === 'house') {
            this.damageHouse(stats.damage, flameObs.x, flameObs.z);
          }
        }

        const flameStartDist = Math.min(0.85, effRange * 0.4);
        const flameStartX = this.player.x + fx * flameStartDist;
        const flameStartZ = this.player.z + fz * flameStartDist;
        const flameEndX = this.player.x + fx * Math.max(flameStartDist + 0.1, effRange * 0.92);
        const flameEndZ = this.player.z + fz * Math.max(flameStartDist + 0.1, effRange * 0.92);
        this.world.spawnTracer(flameStartX, playerY + 1.05, flameStartZ, flameEndX, 1.0, flameEndZ, 0xff8c29, 0.15, 0.1);
        this.net.sendAction('tracer', { fx: flameStartX, fz: flameStartZ, tx: flameEndX, tz: flameEndZ, weaponId: itemInst.id, suppressed: false });

        if (itemInst.ammo === 0) this.startReload();
        this.ui.renderAmmoPanel();
        this.ui.renderHotbar();
        return;
      }

      // --- 2) Explosive Launchers (Grenade Launcher & RPG Rocket Launcher!) ---
      if (stats.special === 'rocket' || stats.special === 'grenade') {
        const isRpg = stats.special === 'rocket';
        const angle = shotYaw + (Math.random() - 0.5) * effectiveSpread * 1.4;
        const dx = Math.sin(angle);
        const dz = Math.cos(angle);
        const aimDist = Math.hypot(this.mouse.worldX - this.player.x, this.mouse.worldZ - this.player.z);
        let impactDist = isRpg ? stats.range : Math.min(stats.range, Math.max(3.5, aimDist));

        // Raycast against Walls, House & Props from player center (elevation aware!)
        const obsHit = this.world.raycastObstacle(this.player.x, this.player.z, dx, dz, impactDist, playerY, true);
        if (obsHit && obsHit.dist < impactDist) {
          impactDist = obsHit.dist;
        }
        for (const z of this.zombies) {
          if (z.dead) continue;
          const vx = z.x - this.player.x;
          const vz = z.z - this.player.z;
          const proj = vx * dx + vz * dz;
          if (proj > 0.3 && proj < impactDist) {
            const perp = Math.abs(vx * dz - vz * dx);
            if (perp <= z.radius + 0.55) impactDist = proj;
          }
        }

        const ix = this.player.x + dx * Math.max(0.2, impactDist - (obsHit && obsHit.dist <= impactDist + 0.05 ? 0.18 : 0));
        const iz = this.player.z + dz * Math.max(0.2, impactDist - (obsHit && obsHit.dist <= impactDist + 0.05 ? 0.18 : 0));

        // Backblast smoke + Rocket / Grenade blazing trail + Massive Fireball Dome & Shockwave Explosion!
        const rktStartDist = Math.min(0.85, impactDist * 0.45);
        const rktStartX = this.player.x + dx * rktStartDist;
        const rktStartZ = this.player.z + dz * rktStartDist;
        this.world.spawnMuzzleVfx(rktStartX, playerY + 1.08, rktStartZ, shotYaw, 0xff9d3b, true);
        this.world.spawnTracer(
          rktStartX,
          playerY + 1.08,
          rktStartZ,
          ix,
          0.9,
          iz,
          isRpg ? 0xff7b29 : 0xffe066,
          isRpg ? 0.16 : 0.1,
          0.22
        );
        this.net.sendAction('tracer', { fx: rktStartX, fz: rktStartZ, tx: ix, tz: iz, weaponId: itemInst.id, suppressed: false });

        G.sound.playExplosion();
        this.emitNoise(ix, iz, 42, true);
        if (obsHit && obsHit.kind === 'barrel' && obsHit.prop) {
          this.explodeBarrel(obsHit.prop, false);
        }
        const blastR = stats.blastRadius || (isRpg ? 5.8 : 3.8);
        this.world.addCameraShake(isRpg ? 0.85 : 0.52);
        this.world.triggerFlashLight(ix, 1.8, iz, 0xff6e24, isRpg ? 9.5 : 6.5, 0.36, isRpg ? 26 : 18);
        this.world.spawnExplosionEffect(ix, iz, blastR, isRpg);

        for (const z of this.zombies) {
          if (z.dead) continue;
          const distE = Math.hypot(z.x - ix, z.z - iz);
          if (distE <= blastR + z.radius) {
            // Blast wave is blocked by intact walls or house walls!
            if (distE > 0.1) {
              const blastObs = this.world.raycastObstacle(ix, iz, (z.x - ix) / distE, (z.z - iz) / distE, distE);
              if (blastObs && blastObs.dist < distE - 0.05) continue;
            }
            const falloff = 1 - (distE / (blastR + z.radius)) * 0.42;
            const dmg = Math.round(stats.damage * Math.max(0.55, falloff));
            const nx = distE > 0.01 ? (z.x - ix) / distE : dx;
            const nz = distE > 0.01 ? (z.z - iz) / distE : dz;
            this.damageZombie(z, dmg, nx * (isRpg ? 3.2 : 2.0), nz * (isRpg ? 3.2 : 2.0), false, 'blast');
          }
        }
        // Splash explosion damage to infected co-op allies (also blocked by walls/house!)
        if (this.net && this.net.peers.size > 0) {
          for (const peer of this.net.peers.values()) {
            if (!peer.infected || peer.respawning) continue;
            const distE = Math.hypot(peer.x - ix, peer.z - iz);
            if (distE <= blastR + 0.55) {
              if (distE > 0.1) {
                const blastObs = this.world.raycastObstacle(ix, iz, (peer.x - ix) / distE, (peer.z - iz) / distE, distE);
                if (blastObs && blastObs.dist < distE - 0.05) continue;
              }
              const falloff = 1 - (distE / (blastR + 0.55)) * 0.42;
              const dmg = Math.round(stats.damage * Math.max(0.55, falloff));
              const nx = distE > 0.01 ? (peer.x - ix) / distE : dx;
              const nz = distE > 0.01 ? (peer.z - iz) / distE : dz;
              this.damageInfectedPeer(peer, dmg, nx * 2.2, nz * 2.2, 'blast');
            }
          }
        }

        // Splash explosion damage to nearby Walls & House!
        for (let si = this.world.structures.length - 1; si >= 0; si--) {
          const st = this.world.structures[si];
          if (!st.isWall) continue;
          const distS = Math.hypot(st.x - ix, st.z - iz);
          if (distS <= blastR + 0.9) {
            const sDmg = Math.max(1, Math.round(stats.damage * 0.65 * (1 - distS / (blastR + 1.4))));
            this.damageStructure(st, sDmg, st.x, st.z);
          }
        }
        const hb = this.world.houseBounds;
        const nearHx = Math.max(-hb.hw, Math.min(hb.hw, ix));
        const nearHz = Math.max(-hb.hd, Math.min(hb.hd, iz));
        const distH = Math.hypot(ix - nearHx, iz - nearHz);
        if (distH <= blastR) {
          const hDmg = Math.max(1, Math.round(stats.damage * 0.6 * (1 - distH / (blastR + 1.0))));
          this.damageHouse(hDmg, nearHx, nearHz);
        }

        if (itemInst.ammo === 0) this.startReload();
        this.ui.renderAmmoPanel();
        this.ui.renderHotbar();
        return;
      }

      // --- 3) Standard Firearms & Plasma Railgun (Muzzle Sparks + Blocked by Walls & House!) ---
      const isRailgun = stats.special === 'railgun';
      this.world.spawnMuzzleVfx(
        muzzleX,
        1.05,
        muzzleZ,
        this.player.yaw,
        isRailgun ? 0x6ee2ff : 0xffe484,
        heavyGun
      );
      this.world.triggerFlashLight(
        muzzleX,
        1.35,
        muzzleZ,
        isRailgun ? 0x4cc9ff : 0xffc666,
        isRailgun ? 7.0 : 4.4,
        isRailgun ? 0.16 : 0.085,
        isRailgun ? 22 : 16
      );

      for (let p = 0; p < stats.pellets; p++) {
        const spreadAngle = (Math.random() - 0.5) * effectiveSpread * 2;
        const angle = shotYaw + spreadAngle;
        const dx = Math.sin(angle);
        const dz = Math.cos(angle);

        let endX = this.player.x + dx * stats.range;
        let endY = 1.05;
        let endZ = this.player.z + dz * stats.range;

        // Raycast walls, house exterior walls & trucks from player center (2F shoots over ground walls, Window Walls & 1F Watchtower let bullets pass!)
        const obsHit = this.world.raycastObstacle(this.player.x, this.player.z, dx, dz, stats.range, playerY, true);
        const maxDist = obsHit ? Math.max(0.1, obsHit.dist - 0.04) : stats.range;

        // Find zombies & infected co-op allies hit along ray segment (strictly in front of any wall!)
        const hits = [];
        for (const z of this.zombies) {
          if (z.dead) continue;
          const vx = z.x - this.player.x;
          const vz = z.z - this.player.z;
          const proj = vx * dx + vz * dz;
          if (proj < 0.25 || proj >= maxDist) continue;
          const perp = Math.abs(vx * dz - vz * dx);
          if (perp <= z.radius + (isRailgun ? 0.55 : 0.35)) {
            hits.push({ kind: 'zombie', z, dist: proj });
          }
        }
        if (this.net && this.net.peers.size > 0) {
          for (const peer of this.net.peers.values()) {
            if (!peer.infected || peer.respawning) continue;
            const vx = peer.x - this.player.x;
            const vz = peer.z - this.player.z;
            const proj = vx * dx + vz * dz;
            if (proj < 0.25 || proj >= maxDist) continue;
            const perp = Math.abs(vx * dz - vz * dx);
            if (perp <= 0.55 + (isRailgun ? 0.55 : 0.35)) {
              hits.push({ kind: 'peer', peer, dist: proj });
            }
          }
        }
        hits.sort((a, b) => a.dist - b.dist);

        let pierceLeft = stats.pierce || 1;
        for (const h of hits) {
          if (h.dist > maxDist) break;
          if (h.kind === 'peer') {
            this.damageInfectedPeer(
              h.peer,
              stats.damage,
              dx * (isRailgun ? 1.8 : 1),
              dz * (isRailgun ? 1.8 : 1),
              isRailgun ? 'plasma' : 'bullet'
            );
            if (isRailgun) {
              this.world.spawnShockwaveRing(h.peer.x, 0.9, h.peer.z, 0x4cc9ff, 2.2, 0.25);
            }
          } else {
            this.damageZombie(
              h.z,
              stats.damage,
              dx * (isRailgun ? 1.8 : 1),
              dz * (isRailgun ? 1.8 : 1),
              false,
              isRailgun ? 'plasma' : 'bullet'
            );
            if (isRailgun) {
              this.world.spawnShockwaveRing(h.z.x, 0.9, h.z.z, 0x4cc9ff, 2.2, 0.25);
              this.world.spawnDirectionalSpray(h.z.x, 1.1, h.z.z, dx, dz, 0x6ee2ff, 10, 6.0, 0.14, true);
            }
          }
          pierceLeft--;
          if (pierceLeft <= 0) {
            endX = this.player.x + dx * h.dist;
            endY = h.kind === 'zombie' && h.z.def && h.z.def.isCrawler ? 0.34 : 1.05;
            endZ = this.player.z + dz * h.dist;
            break;
          }
        }

        // If bullet reaches a Wall, Tree, Rock, Wild House or House Wall, stop tracer there & burst impact sparks!
        if (pierceLeft > 0 && obsHit) {
          endX = obsHit.x;
          endZ = obsHit.z;
          // Impact spark flash against surface
          if (obsHit.kind === 'tree') {
            this.world.spawnDirectionalSpray(obsHit.x, 1.0, obsHit.z, -dx, -dz, 0x8f5f36, 6, 4.0, 0.12, false);
            if (obsHit.resource) obsHit.resource.shake = 0.65;
          } else if (obsHit.kind === 'rock') {
            this.world.spawnDirectionalSpray(obsHit.x, 1.0, obsHit.z, -dx, -dz, 0xffe484, 6, 4.8, 0.1, true);
            this.world.spawnDirectionalSpray(obsHit.x, 1.0, obsHit.z, -dx, -dz, 0x9aa4ad, 5, 3.8, 0.11, false);
            if (obsHit.resource) obsHit.resource.shake = 0.55;
          } else if (obsHit.kind === 'wild_house') {
            this.world.spawnDirectionalSpray(obsHit.x, 1.0, obsHit.z, -dx, -dz, 0xd4c8b8, 5, 3.8, 0.11, false);
          } else {
            this.world.spawnDirectionalSpray(obsHit.x, 1.0, obsHit.z, -dx, -dz, isRailgun ? 0x6ee2ff : 0xffe484, 5, 4.2, 0.1, true);
            if (obsHit.kind === 'barrel' && obsHit.prop) {
              this.explodeBarrel(obsHit.prop, false);
            } else if (obsHit.kind === 'wall' && obsHit.struct) {
              this.damageStructure(obsHit.struct, stats.damage, obsHit.x, obsHit.z);
            } else if (obsHit.kind === 'house') {
              this.damageHouse(stats.damage, obsHit.x, obsHit.z);
            } else if (obsHit.kind === 'prop') {
              this.world.spawnDirectionalSpray(obsHit.x, 1.0, obsHit.z, -dx, -dz, 0xc8d2dc, 6, 4.0, 0.12, false);
            }
          }
        }

        const startDist = Math.min(0.9, maxDist * 0.5);
        const trStartX = this.player.x + dx * startDist;
        const trStartY = playerY + 1.05;
        const trStartZ = this.player.z + dz * startDist;
        if (isRailgun && maxDist > 1.2) {
          const ringDist = Math.min(1.5, maxDist * 0.65);
          this.world.spawnShockwaveRing(this.player.x + dx * ringDist, playerY + 0.95, this.player.z + dz * ringDist, 0x4cc9ff, 2.0, 0.22);
        }

        const tracerCol = isRailgun
          ? 0x4cc9ff
          : stats.level >= 80
            ? 0xffdf66
            : stats.level >= 50
              ? 0x6ee2ff
              : 0xfff8cf;
        this.world.spawnTracer(
          trStartX,
          trStartY,
          trStartZ,
          endX,
          endY,
          endZ,
          tracerCol,
          isRailgun ? 0.22 : 0.065,
          isRailgun ? 0.22 : 0.085
        );
        this.net.sendAction('tracer', {
          fx: trStartX,
          fz: trStartZ,
          tx: endX,
          tz: endZ,
          weaponId: itemInst.id,
          suppressed: !!stats.suppressed,
        });
      }

      if (itemInst.ammo === 0) {
        this.startReload();
      }
      this.ui.renderAmmoPanel();
      this.ui.renderHotbar();
    }

    getWaveLootScale() {
      const w = Math.max(1, this.wave);
      return 1 + (w - 1) * 0.28 + Math.pow(Math.max(0, w - 2), 1.38) * 0.14;
    }

    performMeleeOrGather(def) {
      const sel = this.inv.getSelectedItem();
      const mst = this.inv.getMeleeStats(sel) || {
        damage: def.damage,
        fireRate: def.fireRate,
        range: def.range || 2.8,
        woodPower: def.woodPower || 1,
        stonePower: def.stonePower || 1,
        yieldMult: 1,
      };
      this.player.fireCooldown = mst.fireRate;
      this.player.swingTimer = 0.22;
      G.sound.playSwing();
      this.world.spawnSlashArc(
        this.player.x,
        this.player.z,
        this.player.yaw,
        mst.range,
        def.id === 'knife' ? 0xdcf4ff : def.toolType === 'axe' ? 0xffe4a0 : 0xb8e0ff
      );
      this.world.addCameraShake(0.09);

      const range = mst.range;
      const fx = Math.sin(this.player.yaw);
      const fz = Math.cos(this.player.yaw);

      // 1) Check zombies & infected co-op allies in front arc (strictly blocked by walls/house!)
      let hitAnything = false;
      for (const z of this.zombies) {
        if (z.dead) continue;
        const dx = z.x - this.player.x;
        const dz = z.z - this.player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= range + z.radius && dist > 0.01) {
          const nx = dx / dist;
          const nz = dz / dist;
          const dot = nx * fx + nz * fz;
          if (dot > 0.2) {
            const meleeObs = this.world.raycastObstacle(this.player.x, this.player.z, nx, nz, dist);
            if (meleeObs && meleeObs.dist < dist - 0.05) continue;
            this.damageZombie(z, mst.damage, fx, fz, false, 'melee');
            hitAnything = true;
          }
        }
      }
      if (this.net && this.net.peers.size > 0) {
        for (const peer of this.net.peers.values()) {
          if (!peer.infected || peer.respawning) continue;
          const dx = peer.x - this.player.x;
          const dz = peer.z - this.player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= range + 0.6 && dist > 0.01) {
            const nx = dx / dist;
            const nz = dz / dist;
            const dot = nx * fx + nz * fz;
            if (dot > 0.2) {
              const meleeObs = this.world.raycastObstacle(this.player.x, this.player.z, nx, nz, dist);
              if (meleeObs && meleeObs.dist < dist - 0.05) continue;
              this.damageInfectedPeer(peer, mst.damage, fx, fz, 'melee');
              hitAnything = true;
            }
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
              r.type === 'tree' ? mst.woodPower * 4 : mst.stonePower * 4;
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

            if (r.hp <= 0) {
              this.harvestResourceDestroy(r, i, def, mst.yieldMult);
            }
            break;
          }
        }
      }

      // 3) Check hitting Walls or House Walls with melee / axe / pickaxe!
      const meleeHit = this.world.raycastObstacle(this.player.x, this.player.z, fx, fz, range + 0.45);
      if (meleeHit) {
        if (meleeHit.kind === 'wall' && meleeHit.struct) {
          this.damageStructure(meleeHit.struct, mst.damage, meleeHit.x, meleeHit.z);
          hitAnything = true;
        } else if (meleeHit.kind === 'house') {
          this.damageHouse(mst.damage, meleeHit.x, meleeHit.z);
          hitAnything = true;
        }
      }
      return hitAnything;
    }

    damageStructure(struct, dmg, hitX, hitZ, fromRemote) {
      if (!struct || struct.hp <= 0) return;
      struct.hp -= dmg;
      G.sound.playHit();
      const col = struct.type === 'stone_wall' || (struct.wallLevel && struct.wallLevel >= 20) ? 0x9aa4ad : 0xa67746;
      this.world.spawnParticles(hitX !== undefined ? hitX : struct.x, 0.9, hitZ !== undefined ? hitZ : struct.z, col, 5, 2.8, 0.14);

      if (!fromRemote && this.net.isOnline()) {
        this.net.sendAction('damage_structure', { id: struct.id, dmg, x: hitX, z: hitZ });
      }

      if (struct.hp <= 0) {
        this.world.spawnParticles(struct.x, 0.85, struct.z, col, 14, 4.0, 0.2);
        this.world.removeStructure(struct);
      }
    }

    harvestResourceDestroy(r, index, toolDef, yieldMult) {
      this.world.scene.remove(r.mesh);
      this.world.resources.splice(index, 1);
      const mult = (yieldMult || 1) * Math.max(1, this.getWaveLootScale() * 0.72);
      const isPick = toolDef.toolType === 'pickaxe';

      if (r.type === 'tree') {
        const base = toolDef.toolType === 'axe' ? 6 + Math.floor(Math.random() * 4) : 2;
        this.spawnDrop('wood', Math.max(2, Math.round(base * mult)), r.x, r.z);
        this.world.spawnParticles(r.x, 1.5, r.z, 0x225e3d, 14, 4.2, 0.22);
      } else {
        const oreKind = r.oreKind || (r.hasOre ? 'iron' : 'none');
        if (oreKind === 'iron') {
          const scrapBase = isPick ? 5 + Math.floor(Math.random() * 4) : 2;
          const stoneBase = isPick ? 3 + Math.floor(Math.random() * 3) : 1;
          this.spawnDrop('scrap', Math.max(2, Math.round(scrapBase * mult)), r.x + 0.35, r.z + 0.25);
          this.spawnDrop('stone', Math.max(1, Math.round(stoneBase * mult)), r.x - 0.35, r.z - 0.25);
          if (isPick && Math.random() < 0.55) {
            this.spawnDrop('iron_ingot', Math.max(1, Math.round(1.5 * mult)), r.x, r.z + 0.45);
          }
          this.world.spawnParticles(r.x, 1.1, r.z, 0xc8d4e0, 16, 4.4, 0.2);
        } else if (oreKind === 'sulfur') {
          const gpBase = isPick ? 5 + Math.floor(Math.random() * 4) : 2;
          const stoneBase = isPick ? 3 + Math.floor(Math.random() * 2) : 1;
          this.spawnDrop('gunpowder', Math.max(2, Math.round(gpBase * mult)), r.x + 0.35, r.z + 0.25);
          this.spawnDrop('stone', Math.max(1, Math.round(stoneBase * mult)), r.x - 0.35, r.z - 0.25);
          this.world.spawnParticles(r.x, 1.1, r.z, 0xff8c2b, 16, 4.4, 0.2);
        } else if (oreKind === 'crystal') {
          const elBase = isPick ? 3 + Math.floor(Math.random() * 3) : 1;
          const scrapBase = isPick ? 3 + Math.floor(Math.random() * 2) : 1;
          this.spawnDrop('electronics', Math.max(1, Math.round(elBase * mult * 0.85)), r.x + 0.35, r.z + 0.25);
          this.spawnDrop('scrap', Math.max(1, Math.round(scrapBase * mult)), r.x - 0.35, r.z - 0.25);
          if (isPick && Math.random() < 0.45) {
            this.spawnDrop('mech_parts', Math.max(1, Math.round(1.2 * mult)), r.x, r.z - 0.45);
          }
          this.world.spawnParticles(r.x, 1.1, r.z, 0x4ef2b8, 18, 4.6, 0.2);
        } else {
          const base = isPick ? 6 + Math.floor(Math.random() * 4) : 2;
          this.spawnDrop('stone', Math.max(2, Math.round(base * mult)), r.x, r.z);
          this.world.spawnParticles(r.x, 1.0, r.z, 0x808991, 14, 4.2, 0.2);
        }
      }
    }

    getPlayerCount() {
      return this.net && this.net.isOnline() ? Math.max(1, this.net.peers.size + 1) : 1;
    }

    // --- Endless Day (20m Stealth Expedition) <-> Night (10-Wave Siege) Cycle ---
    spawnDayExpeditionContent() {
      // Remove leftover distant roamers & old airdrops cleanly
      for (let i = this.zombies.length - 1; i >= 0; i--) {
        if (this.zombies[i].isRoamer) {
          this.world.scene.remove(this.zombies[i].mesh);
          this.zombies.splice(i, 1);
        }
      }
      this.airdrops.forEach((ad) => this.world.scene.remove(ad.mesh));
      this.airdrops = [];

      // 1) Drop 3 Military Supply Airdrops across the huge 900x900m world (90..310m away)!
      for (let a = 0; a < 3; a++) {
        const ang = (a * Math.PI * 2) / 3 + (Math.random() - 0.5) * 1.4;
        const dist = 90 + Math.random() * 220;
        this.spawnAirdrop(Math.cos(ang) * dist, Math.sin(ang) * dist);
      }

      // 2) Spawn 2-3 Guardian Roamer Zombies around each Wild House (7DTD POI sleepers!)
      const pickRoamerType = (dist) => {
        const r = Math.random();
        if (dist > 170) {
          if (r < 0.20) return 'brute';
          if (r < 0.42) return 'berserker';
          if (r < 0.60) return 'dog';
          if (r < 0.78) return 'fast';
          if (r < 0.90) return 'crawler';
        } else if (dist > 75) {
          if (r < 0.14) return 'brute';
          if (r < 0.32) return 'berserker';
          if (r < 0.50) return 'dog';
          if (r < 0.70) return 'fast';
          if (r < 0.86) return 'crawler';
        } else {
          if (r < 0.12 && this.day >= 2) return 'berserker';
          if (r < 0.28) return 'fast';
          if (r < 0.48) return 'crawler';
        }
        return 'normal';
      };

      const whList = this.world.wildHouses || [];
      for (let wi = 0; wi < whList.length; wi++) {
        const wh = whList[wi];
        const dist = Math.hypot(wh.x, wh.z);
        const guards = wh.variant === 'bunker' ? 3 : 2;
        for (let g = 0; g < guards; g++) {
          const gx = wh.x + (Math.random() - 0.5) * (wh.w + 7);
          const gz = wh.z + wh.hd + 2.2 + Math.random() * 5.5;
          this.spawnZombie(pickRoamerType(dist), { x: gx, z: gz, isRoamer: true });
        }
      }

      // 3) Populate wilderness roaming zombies along roads & forests (30..360m away)
      const wildCount = Math.min(55, 36 + (this.day - 1) * 4);
      for (let i = 0; i < wildCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 30 + Math.random() * 330;
        this.spawnZombie(pickRoamerType(dist), { x: Math.cos(ang) * dist, z: Math.sin(ang) * dist, isRoamer: true });
      }
    }

    startDay(dayNum) {
      this.day = dayNum;
      this.isNight = false;
      this.wavePhase = 'day';
      this.nightWaveInDay = 0;
      this.dayTimeLeft = this.dayDuration;
      this.duskWarned = false;
      this.world.setNightMode(false);
      this.world.setDuskFactor(0);

      // Spending a day without bathing increases player scent!
      if (dayNum > 1) {
        this.player.daysWithoutBath = (this.player.daysWithoutBath || 0) + 1;
      }

      if (this.net.isHost()) {
        this.world.spawnResourceNodes(560, 360);
        this.spawnDayExpeditionContent();
        if (dayNum > 1 && (dayNum - 1) % 3 === 0) {
          this.restockAllFurniture();
        }
        this.saveGame(true);
      }

      if (this.ui) {
        this.ui.pushNotice(
          `☀ Day ${this.day} の朝！昼（20分）の間に遠征・採掘・建築をしよう（[G]で即夜襲）`,
          'good'
        );
        this.ui.pushNotice('赤い光柱の補給物資（エアドロップ）が遠征エリアに投下された！', 'info');
        if (this.player.daysWithoutBath >= 1) {
          this.ui.pushNotice(
            `未入浴 ${this.player.daysWithoutBath}日目！匂いでゾンビに気づかれやすい（家のお風呂で [E]）`,
            'warn'
          );
        }
        this.ui.renderWaveHUD();
      }
    }

    startNight() {
      if (this.wavePhase === 'night' || this.wavePhase === 'night_prep') return;
      this.isNight = true;
      this.wavePhase = 'night_prep';
      this.nightWaveInDay = 0;
      this.prepTimer = 4.0;
      this.world.setNightMode(true);
      this.world.setDuskFactor(0);
      G.sound.playAlert();

      // Clear far daytime roamers so night 10-wave siege spawns cleanly around the base
      for (let i = this.zombies.length - 1; i >= 0; i--) {
        const z = this.zombies[i];
        if (z.isRoamer && Math.hypot(z.x, z.z) > 42) {
          this.world.scene.remove(z.mesh);
          this.zombies.splice(i, 1);
        } else if (z.isRoamer) {
          z.isRoamer = false;
        }
      }

      if (this.ui) {
        this.ui.pushNotice(
          `🌙 Day ${this.day} 夜襲開始！10ウェーブ連続防衛を耐え抜け！（夜間死亡は10秒復活待ち）`,
          'warn'
        );
        this.ui.renderWaveHUD();
      }
    }

    // --- Waves & Zombie Spawning (10 Waves per Night!) ---
    startWave(waveNum) {
      this.wave = waveNum;
      this.nightWaveInDay = Math.min(this.nightWavesPerNight, (this.nightWaveInDay || 0) + 1);
      this.wavePhase = 'night';
      this.isNight = true;
      this.world.setNightMode(true);
      this.world.setDuskFactor(0);

      const playerCount = this.getPlayerCount();
      const coopCountMult = 1 + (playerCount - 1) * 0.6;
      const baseCount = 6 + waveNum * 2.1 + waveNum * waveNum * 0.12;
      const totalCount = Math.max(6, Math.round(baseCount * coopCountMult));
      this.spawnQueue = [];

      const bruteChance = waveNum >= 4 ? Math.min(0.18, 0.07 + (waveNum - 4) * 0.02) : 0;
      const berserkChance = waveNum >= 2 ? Math.min(0.18, 0.09 + (waveNum - 2) * 0.016) : 0;
      const dogChance = waveNum >= 3 ? Math.min(0.20, 0.10 + (waveNum - 3) * 0.018) : 0;
      const fastChance = waveNum >= 2 ? Math.min(0.28, 0.15 + (waveNum - 2) * 0.022) : 0;
      const crawlerChance = Math.min(0.22, 0.16 + (waveNum - 1) * 0.008);

      for (let i = 0; i < totalCount; i++) {
        const r = Math.random();
        let type = 'normal';
        let acc = bruteChance;
        if (r < acc) type = 'brute';
        else if (r < (acc += berserkChance)) type = 'berserker';
        else if (r < (acc += dogChance)) type = 'dog';
        else if (r < (acc += fastChance)) type = 'fast';
        else if (r < (acc += crawlerChance)) type = 'crawler';
        this.spawnQueue.push(type);
      }

      // Boss spawn on Night Wave 5/10 and 10/10!
      if (this.nightWaveInDay === 5 || this.nightWaveInDay === 10) {
        const baseBoss = this.nightWaveInDay === 10 ? 2 : 1;
        const extraCoopBoss = playerCount >= 5 ? 1 : 0;
        for (let b = 0; b < baseBoss + extraCoopBoss; b++) {
          this.spawnQueue.push('boss');
        }
      }

      this.spawnTimer = 0.65;
      const coopTag = playerCount > 1 ? `・${playerCount}人協力` : '';
      this.ui.pushNotice(
        `夜襲 Wave ${this.nightWaveInDay}/${this.nightWavesPerNight}（通算W${waveNum}${coopTag}・敵${this.spawnQueue.length}体）`,
        'warn'
      );
      this.ui.renderWaveHUD();
    }

    spawnZombie(typeId, opts) {
      const def = G.ZOMBIE_TYPES[typeId] || G.ZOMBIE_TYPES.normal;
      const isRoamer = !!(opts && opts.isRoamer);
      const w = Math.max(1, isRoamer ? (this.day - 1) * 4 + 1 : this.wave);
      const playerCount = this.getPlayerCount();
      const coopHpMult = 1 + (playerCount - 1) * 0.25;
      const waveScaleHp = (1 + (w - 1) * 0.12 + Math.pow(Math.max(0, w - 3), 1.65) * 0.048) * coopHpMult;
      const waveScaleDmg = 1 + (w - 1) * 0.06 + Math.pow(Math.max(0, w - 4), 1.42) * 0.03;
      const waveScaleHouseDmg = 1 + (w - 1) * 0.08 + Math.pow(Math.max(0, w - 3), 1.55) * 0.045;
      const waveScaleSpd = Math.min(1.48, 1 + (w - 1) * 0.016);

      const angle = Math.random() * Math.PI * 2;
      const dist = 34 + Math.random() * 14;
      const x = opts && opts.x !== undefined ? opts.x : Math.cos(angle) * dist;
      const z = opts && opts.z !== undefined ? opts.z : Math.sin(angle) * dist;

      const zid = 'z' + this.nextZombieId++;
      const mesh = G.Voxels.createZombieMesh(def, zid);
      mesh.position.set(x, 0, z);
      this.world.scene.add(mesh);

      const maxHp = Math.round(def.hp * waveScaleHp);
      this.zombies.push({
        id: zid,
        typeId,
        gait: mesh.userData.gait,
        isRoamer,
        homeX: x,
        homeZ: z,
        wanderX: x,
        wanderZ: z,
        wanderTimer: 1 + Math.random() * 4,
        alertTimer: 0,
        noiseTargetX: 0,
        noiseTargetZ: 0,
        def,
        name: def.name,
        isBoss: !!def.isBoss,
        x,
        z,
        vx: 0,
        vz: 0,
        yaw: Math.random() * Math.PI * 2,
        hp: maxHp,
        maxHp,
        speed: def.speed * waveScaleSpd,
        damage: Math.round(def.damage * waveScaleDmg),
        houseDamage: Math.round(def.houseDamage * waveScaleHouseDmg),
        attackRate: def.attackRate,
        attackCooldown: 0,
        attackAnim: 0,
        radius: 0.48 * (def.scale || 1),
        walkPhase: Math.random() * 10,
        rootTimer: 0,
        slowTimer: 0,
        hitFlash: 0,
        flinchTimer: 0,
        dead: false,
        mesh,
      });
    }

    damageZombie(z, amount, knockX, knockZ, fromRemote, hitKind) {
      if (z.dead) return;
      const isGuest = !fromRemote && this.net.isOnline() && !this.net.isHost();
      if (isGuest) {
        // Guest notifies host to apply authoritative damage (batched in net.js!)
        this.net.sendAction('damage_zombie', { id: z.id, amount, kx: knockX || 0, kz: knockZ || 0 });
      }
      z.hp -= amount;
      z.hitFlash = 0.14;
      z.flinchTimer = 0.16;
      z.flinchDirX = knockX || 0;
      z.flinchDirZ = knockZ || 0;
      const killed = z.hp <= 0;
      G.sound.playHit(killed);

      // Knockback
      const kb = z.isBoss ? 0.12 : 0.38;
      z.x += (knockX || 0) * kb;
      z.z += (knockZ || 0) * kb;
      if (z.targetX !== undefined) {
        z.targetX += (knockX || 0) * kb;
        z.targetZ += (knockZ || 0) * kb;
      }

      // Rich Impact VFX: Bright hit spark + Directional voxel blood spray + Ground blood splat!
      const sparkCol =
        hitKind === 'plasma'
          ? 0x6ee2ff
          : hitKind === 'blast' || hitKind === 'flame'
            ? 0xffa638
            : 0xffe88c;
      const hitY = z.def && z.def.isCrawler ? 0.36 : 1.1;
      this.world.spawnDirectionalSpray(z.x, hitY + 0.05, z.z, -(knockX || 0), -(knockZ || 0), sparkCol, 4, 4.5, 0.1, true);
      this.world.spawnDirectionalSpray(z.x, hitY, z.z, knockX || 0, knockZ || 0, 0xc41e18, 7, 5.2, 0.14, false);
      if (Math.random() < 0.55) {
        this.world.spawnGroundDecal(
          z.x + (Math.random() - 0.5) * 0.5,
          z.z + (Math.random() - 0.5) * 0.5,
          0x6e0e0e,
          0.5 + Math.random() * 0.45,
          0.55,
          7.5
        );
      }

      if (!fromRemote && this.ui) {
        if (this.ui.flashHitMarker && hitKind !== 'turret') this.ui.flashHitMarker(killed);
        if (this.ui.spawnDamageNumber && z.mesh && z.mesh.visible) {
          const popY = z.def && z.def.isCrawler ? 0.95 : 1.85 * (z.def.scale || 1);
          this.ui.spawnDamageNumber(z.x, popY, z.z, Math.round(amount), hitKind, killed);
        }
      }

      if (killed) {
        z.dead = true;
        this.kills++;
        this.score += z.def.score * Math.max(1, Math.floor(1 + this.wave * 0.25));
        this.world.spawnParticles(z.x, 1.0, z.z, 0x9c1c18, z.isBoss ? 28 : 15, z.isBoss ? 6.5 : 5.0, 0.19);
        this.world.spawnShockwaveRing(
          z.x,
          0.14,
          z.z,
          z.isBoss ? 0xffd54f : 0xe84835,
          z.isBoss ? 4.2 : 1.75,
          z.isBoss ? 0.42 : 0.24
        );
        this.world.spawnGroundDecal(z.x, z.z, 0x5c0a0a, z.isBoss ? 2.1 : 1.05, 0.68, 10.0);
        if (z.isBoss) this.world.addCameraShake(0.65);
        this.world.scene.remove(z.mesh);
        if (isGuest) {
          // Prevent ghost-respawn from in-flight host snapshots and avoid duplicate drops!
          this.guestKilledAt.set(z.id, performance.now());
        } else {
          this.spawnZombieDrops(z);
        }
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

      const lootScale = this.getWaveLootScale();

      // Boss always drops rich loot + high-tier weapon (rare chance for epic/legendary heavy weapons!)
      if (z.isBoss) {
        let dropWeapon = null;
        const rBoss = Math.random();
        if (this.wave >= 12 && rBoss < 0.04) dropWeapon = 'railgun';
        else if (this.wave >= 9 && rBoss < 0.09) dropWeapon = 'rpg';
        else if (this.wave >= 7 && rBoss < 0.16) dropWeapon = 'grenade_launcher';
        else if (this.wave >= 6 && rBoss < 0.24) dropWeapon = 'flamethrower';
        else if (this.wave >= 5 && rBoss < 0.36) dropWeapon = 'lmg';
        else {
          const bossWeapons = ['rifle', 'marksman', 'shotgun', 'smg', 'crossbow'];
          dropWeapon = bossWeapons[Math.floor(Math.random() * bossWeapons.length)];
        }
        this.spawnDrop(dropWeapon, 1, z.x, z.z);
        this.spawnDrop('wood', Math.round(10 * lootScale), z.x + 0.6, z.z - 0.6);
        this.spawnDrop('stone', Math.round(10 * lootScale), z.x - 0.6, z.z - 0.6);
        this.spawnDrop('scrap', Math.round(9 * lootScale), z.x + 0.8, z.z);
        this.spawnDrop('electronics', Math.max(2, Math.round(3 * lootScale)), z.x - 0.8, z.z);
        this.spawnDrop('ammo_rifle', Math.round(30 * Math.min(5, lootScale)), z.x, z.z + 0.8);
        if (this.wave >= 6) this.spawnDrop('ammo_fuel', 30, z.x + 0.5, z.z + 0.8);
        if (this.wave >= 7) this.spawnDrop('ammo_rocket', 4, z.x - 0.5, z.z + 0.8);
        if (this.wave >= 10) this.spawnDrop('ammo_energy', 6, z.x, z.z - 0.8);
        return;
      }

      // Material drop rate (38% — includes Cloth, Duct Tape, Antiseptic, Forged Iron & Mech Parts!)
      if (roll < 0.38) {
        const matRoll = Math.random();
        if (matRoll < 0.22) this.spawnDrop('cloth', Math.max(1, Math.round((1.5 + Math.random() * 2) * Math.min(3, lootScale))), z.x, z.z);
        else if (matRoll < 0.38) this.spawnDrop('wood', Math.max(2, Math.round((2 + Math.random() * 2.5) * lootScale)), z.x, z.z);
        else if (matRoll < 0.52) this.spawnDrop('stone', Math.max(2, Math.round((2 + Math.random() * 2.5) * lootScale)), z.x, z.z);
        else if (matRoll < 0.68) this.spawnDrop('scrap', Math.max(2, Math.round((2 + Math.random() * 2) * lootScale)), z.x, z.z);
        else if (matRoll < 0.78) this.spawnDrop('duct_tape', Math.max(1, Math.round((1 + Math.random() * 1.5) * Math.min(3, lootScale))), z.x, z.z);
        else if (matRoll < 0.87) this.spawnDrop('gunpowder', Math.max(2, Math.round((2 + Math.random() * 2) * lootScale)), z.x, z.z);
        else if (matRoll < 0.93) this.spawnDrop('antiseptic', 1, z.x, z.z);
        else this.spawnDrop('electronics', Math.max(1, Math.round((1 + Math.random() * 1.2) * lootScale * 0.7)), z.x, z.z);
      }

      // Ammo drop chance (20% — helpful without flooding the ground)
      if (Math.random() < 0.20) {
        const ar = Math.random();
        let ammoId = ar < 0.42 ? 'ammo_9mm' : ar < 0.68 ? 'ammo_shell' : 'ammo_rifle';
        if (this.wave >= 6 && ar > 0.88) ammoId = 'ammo_fuel';
        else if (this.wave >= 7 && ar > 0.82 && ar <= 0.88) ammoId = 'ammo_rocket';
        else if (this.wave >= 10 && ar > 0.78 && ar <= 0.82) ammoId = 'ammo_energy';
        const baseQty =
          ammoId === 'ammo_rocket' ? 3 : ammoId === 'ammo_energy' ? 4 : ammoId === 'ammo_fuel' ? 22 : ammoId === 'ammo_shell' ? 6 : 16;
        const qty = Math.round(baseQty * Math.min(5, 1 + (this.wave - 1) * 0.14));
        this.spawnDrop(ammoId, qty, z.x + 0.45, z.z - 0.35);
      }

      // Ultra-rare heavy weapons independent jackpot roll (very low drop chance so powerful weapons feel special!)
      const rareRoll = Math.random();
      if (this.wave >= 12 && rareRoll < 0.0012) {
        this.spawnDrop('railgun', 1, z.x - 0.4, z.z + 0.4);
        return;
      } else if (this.wave >= 9 && rareRoll < 0.0032) {
        this.spawnDrop('rpg', 1, z.x - 0.4, z.z + 0.4);
        return;
      } else if (this.wave >= 7 && rareRoll < 0.0070) {
        this.spawnDrop('grenade_launcher', 1, z.x - 0.4, z.z + 0.4);
        return;
      } else if (this.wave >= 6 && rareRoll < 0.0115) {
        this.spawnDrop('flamethrower', 1, z.x - 0.4, z.z + 0.4);
        return;
      } else if (this.wave >= 5 && rareRoll < 0.022) {
        this.spawnDrop('lmg', 1, z.x - 0.4, z.z + 0.4);
        return;
      }

      // Reduced standard gear / weapon / tool / attachment drop chance (duplicates also auto-fuse when picked up!)
      const specialRoll = Math.random();
      if (specialRoll < 0.065 + Math.min(0.035, this.wave * 0.003)) {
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
          'att_suppressor',
        ];
        if (this.wave >= 2) pool.push('rifle');
        if (this.wave >= 3) pool.push('marksman', 'crossbow');
        const pick = pool[Math.floor(Math.random() * pool.length)];
        this.spawnDrop(pick, 1, z.x - 0.45, z.z + 0.4);
      }
    }

    spawnDrop(itemId, count, x, z, dropId, fromRemote, savedInstance) {
      const def = G.ITEMS[itemId];
      if (!def) return null;
      const finalCount = def.stackable ? count : 1;

      // Merge nearby fresh (<15s old) stackable drops of the same item without resetting the 60s timer!
      if (!fromRemote && def.stackable) {
        for (let i = 0; i < this.drops.length; i++) {
          const ex = this.drops[i];
          if (ex.itemId === itemId && ex.age < 15 && Math.hypot(ex.x - x, ex.z - z) < 2.2) {
            ex.count += finalCount;
            return ex;
          }
        }
      }

      const id = dropId || 'd' + Math.random().toString(36).slice(2, 9);
      const mesh = G.Voxels.createLootMesh(itemId);
      mesh.position.set(x, 0, z);
      this.world.scene.add(mesh);
      const dropEntry = {
        id,
        itemId,
        count: finalCount,
        x,
        z,
        age: 0,
        savedInstance: savedInstance || null,
        mesh,
      };
      this.drops.push(dropEntry);
      if (!fromRemote && !savedInstance && def.rarity === 'legendary' && this.ui) {
        this.ui.pushNotice(`★★ 超激レア武器「${def.name}」がドロップした！`, 'good');
      } else if (!fromRemote && !savedInstance && def.rarity === 'epic' && this.ui) {
        this.ui.pushNotice(`★ 激レア武器「${def.name}」がドロップした！`, 'info');
      }
      if (!fromRemote && this.net.isOnline()) {
        this.net.sendAction('drop_spawn', { id, itemId, count: finalCount, x: +x.toFixed(2), z: +z.toFixed(2) });
      }
      return dropEntry;
    }

    dropSlotItem(cont, idx) {
      const item = this.inv.getSlot(cont, idx);
      if (!item) return false;
      const def = G.ITEMS[item.id];
      if (!def) return false;

      if (cont === 'hotbar' && idx === this.player.reloadingSlot) {
        this.player.reloadTimer = 0;
      }
      this.inv.setSlot(cont, idx, null);

      const fx = Math.sin(this.player.yaw);
      const fz = Math.cos(this.player.yaw);
      const obs = this.world.raycastObstacle(this.player.x, this.player.z, fx, fz, 1.15);
      const dropDist = obs ? Math.max(0.15, obs.dist - 0.35) : 0.85;
      const dx = this.player.x + fx * dropDist + (Math.random() - 0.5) * 0.25;
      const dz = this.player.z + fz * dropDist + (Math.random() - 0.5) * 0.25;

      this.spawnDrop(item.id, item.count, dx, dz, null, false, def.stackable ? null : item);
      if (cont === 'chest') this.syncChestToPeers();
      G.sound.playPickup();
      this.syncPlayerVisuals();
      if (this.ui) {
        this.ui.pushNotice(
          `${def.name}${def.stackable && item.count > 1 ? ' x' + item.count : ''} を捨てました（1分後に消滅）`,
          'info'
        );
        this.ui.renderAll();
      }
      return true;
    }

    dropSelectedHotbarItem() {
      return this.dropSlotItem('hotbar', this.inv.selectedHotbar);
    }

    tryPickupNearest() {
      let pickedAny = false;
      let fusedAny = false;
      let warnedWeaponFull = false;
      let warnedBagFull = false;
      let warnedAttDup = false;
      let warnedAttNoGun = false;

      // Pick up drops within 2.6m radius (starting with closest).
      // Weapons ONLY enter hotbar slots 1-6 (or fuse if duplicate); attachments auto-equip onto guns!
      this.drops.sort(
        (a, b) =>
          Math.hypot(a.x - this.player.x, a.z - this.player.z) -
          Math.hypot(b.x - this.player.x, b.z - this.player.z)
      );

      for (let i = 0; i < this.drops.length; i++) {
        const d = this.drops[i];
        const dist = Math.hypot(d.x - this.player.x, d.z - this.player.z);
        if (dist > 2.6) break;

        const def = G.ITEMS[d.itemId];
        if (!def) continue;

        // 0) Attachment -> Auto-equip directly onto a gun! If all guns already have the same attachment, CANNOT pick up!
        if (def.category === 'attachment') {
          let equippedCount = 0;
          while (d.count > 0) {
            const attRes = this.inv.autoEquipAttachment(d.itemId);
            if (attRes.status === 'equipped') {
              equippedCount++;
              d.count -= 1;
              pickedAny = true;
              this.world.spawnParticles(this.player.x, 1.3, this.player.z, 0x6ee2ff, 10, 3.6, 0.14);
              this.ui.pushNotice(
                `⚙ ${def.name} を ${attRes.gunName} に自動装着しました！`,
                'good'
              );
            } else {
              if (equippedCount === 0) {
                if (attRes.status === 'already_equipped' && !warnedAttDup) {
                  warnedAttDup = true;
                  this.ui.pushNotice(
                    `すでに同じアタッチメント（${def.name}）が付いているため拾えません`,
                    'warn'
                  );
                } else if (attRes.status === 'no_gun' && !warnedAttNoGun) {
                  warnedAttNoGun = true;
                  this.ui.pushNotice(
                    `装着できる銃がないため ${def.name} を拾えません`,
                    'warn'
                  );
                }
              }
              break;
            }
          }
          if (d.count <= 0) {
            this.world.scene.remove(d.mesh);
            this.drops.splice(i, 1);
            i--;
            this.net.sendAction('drop_pickup', { id: d.id });
          }
          continue;
        }

        // 1) Duplicate Weapon/Tool/Armor? Auto-fuse into existing gear for instant +Lv!
        if (
          !def.stackable &&
          (def.category === 'weapon' || def.category === 'tool' || def.category === 'armor')
        ) {
          const fuseRes = this.inv.fuseDroppedEquipment(d.itemId, d.savedInstance);
          if (fuseRes) {
            pickedAny = true;
            fusedAny = true;
            this.world.spawnParticles(this.player.x, 1.3, this.player.z, 0xffd54f, 12, 3.8, 0.14);
            this.ui.pushNotice(
              `★ ${def.name} を融合強化！ Lv.${fuseRes.newLv} になった！`,
              'good'
            );
            this.world.scene.remove(d.mesh);
            this.drops.splice(i, 1);
            i--;
            this.net.sendAction('drop_pickup', { id: d.id });
            continue;
          }
        }

        // 2) Standard pickup into hotbar or 6x5 bag inventory
        const added = this.inv.addItem(
          d.itemId,
          d.count,
          !def.stackable && d.savedInstance ? d.savedInstance : null
        );
        if (added > 0) {
          d.count -= added;
          pickedAny = true;
          const lvTxt =
            !def.stackable && d.savedInstance && d.savedInstance.upgradeLv > 1
              ? ` Lv.${d.savedInstance.upgradeLv}`
              : '';
          this.ui.pushNotice(
            `${def.name}${lvTxt}${def.stackable ? ' x' + added : ''} を入手`,
            def.category === 'weapon' || def.category === 'tool' ? 'good' : 'loot'
          );
          if (d.count <= 0) {
            this.world.scene.remove(d.mesh);
            this.drops.splice(i, 1);
            i--;
            this.net.sendAction('drop_pickup', { id: d.id });
          }
        } else {
          if (!warnedBagFull) {
            warnedBagFull = true;
            this.ui.pushNotice('インベントリがいっぱいです！同じ装備を重ねて融合するかチェストへ', 'warn');
          }
          continue;
        }
      }

      if (pickedAny) {
        if (fusedAny) G.sound.playLevelUp();
        else G.sound.playPickup();
        this.syncPlayerVisuals();
        this.ui.renderHotbar();
        this.ui.renderAmmoPanel();
      }
    }

    // --- Update Loops ---
    updatePlaying(dt) {
      // 1) Update raycast mouse world position (FPS uses screen center + smart forward placement fallback!)
      if (this.viewMode === 'fps') {
        this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.world.camera);
        const hitPt = new THREE.Vector3();
        const hit = this.raycaster.ray.intersectPlane(this.groundPlane, hitPt);
        const fx = Math.sin(this.player.yaw);
        const fz = Math.cos(this.player.yaw);
        if (hit) {
          const d = Math.hypot(hitPt.x - this.player.x, hitPt.z - this.player.z);
          const dot = (hitPt.x - this.player.x) * fx + (hitPt.z - this.player.z) * fz;
          if (dot > 0 && d <= 24) {
            this.mouse.worldX = hitPt.x;
            this.mouse.worldZ = hitPt.z;
          } else {
            this.mouse.worldX = this.player.x + fx * 4.5;
            this.mouse.worldZ = this.player.z + fz * 4.5;
          }
        } else {
          this.mouse.worldX = this.player.x + fx * 4.5;
          this.mouse.worldZ = this.player.z + fz * 4.5;
        }
      } else {
        const ndcX = (this.mouse.screenX / window.innerWidth) * 2 - 1;
        const ndcY = -(this.mouse.screenY / window.innerHeight) * 2 + 1;
        this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.world.camera);
        const hitPt = new THREE.Vector3();
        if (this.raycaster.ray.intersectPlane(this.groundPlane, hitPt)) {
          this.mouse.worldX = hitPt.x;
          this.mouse.worldZ = hitPt.z;
        }
      }

      // 2) Player movement & aiming (or Respawn Wait / Downed Crawl / Infected Zombie AI!)
      const activeSel = this.inv.getSelectedItem();
      const activeDef = activeSel ? G.ITEMS[activeSel.id] : null;
      const holdingGun = !!(activeDef && activeDef.weaponType === 'gun');
      this.player.isAiming =
        holdingGun &&
        !this.modalOpen &&
        !this.player.infected &&
        !this.player.downed &&
        this.player.bathTimer <= 0 &&
        this.player.deadRespawnTimer <= 0 &&
        this.player.reloadTimer <= 0 &&
        !!this.mouse.downRight;

      // Bath progress timer (inside house)
      if (this.player.bathTimer > 0) {
        this.player.bathTimer -= dt;
        if (Math.random() < dt * 10) {
          this.world.spawnParticles(
            this.player.x + (Math.random() - 0.5) * 0.6,
            1.1,
            this.player.z + (Math.random() - 0.5) * 0.6,
            0xc8f4ff,
            1,
            1.6,
            0.14
          );
        }
        const bathPos = this.world.getBathWorldPos();
        if (Math.hypot(this.player.x - bathPos.x, this.player.z - bathPos.z) > 2.2) {
          this.player.bathTimer = 0;
          if (this.ui) this.ui.pushNotice('お風呂から離れたため入浴を中断した', 'info');
        } else if (this.player.bathTimer <= 0) {
          this.finishBath();
        }
      }

      // Stench cloud particles when unwashed for 3+ days!
      if (
        this.player.deadRespawnTimer <= 0 &&
        !this.player.downed &&
        (this.player.daysWithoutBath || 0) >= 3 &&
        Math.random() < dt * 4.5
      ) {
        this.world.spawnParticles(
          this.player.x + (Math.random() - 0.5) * 0.5,
          (this.player.y || 0) + 1.15,
          this.player.z + (Math.random() - 0.5) * 0.5,
          0x8fb83d,
          1,
          0.9,
          0.11
        );
      }

      if (this.player.deadRespawnTimer > 0) {
        this.player.moving = false;
        this.player.deadRespawnTimer -= dt;
        this.world.updatePlacementGhost(null);
        if (this.player.deadRespawnTimer <= 0) {
          this.respawnPlayerAtHouse();
        }
      } else if (this.player.downed) {
        // Online Co-op Downed State: slow crawl for 30s waiting for ally [E] revive!
        this.player.downedTimer -= dt;
        this.world.updatePlacementGhost(null);
        if (this.player.downedTimer <= 0) {
          this.handlePlayerDeath();
        } else {
          let mx = 0;
          let mz = 0;
          if (this.viewMode === 'fps') {
            let fwd = 0;
            let strafe = 0;
            if (this.keys['KeyW']) fwd += 1;
            if (this.keys['KeyS']) fwd -= 1;
            if (this.keys['KeyD']) strafe += 1;
            if (this.keys['KeyA']) strafe -= 1;
            const fx = Math.sin(this.player.yaw);
            const fz = Math.cos(this.player.yaw);
            mx = fx * fwd + -fz * strafe;
            mz = fz * fwd + fx * strafe;
          } else {
            if (this.keys['KeyW'] || this.keys['ArrowUp']) mz -= 1;
            if (this.keys['KeyS'] || this.keys['ArrowDown']) mz += 1;
            if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
            if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;
          }
          const len = Math.hypot(mx, mz);
          this.player.moving = len > 0;
          if (len > 0) {
            this.player.x += (mx / len) * 1.65 * dt;
            this.player.z += (mz / len) * 1.65 * dt;
            this.player.walkPhase += dt * 4.5;
          }
          this.world.resolveEntityCollision(this.player, this.player.radius, true);
        }
      } else if (this.player.infected) {
        // Safety: if co-op allies disconnected and player is now solo (and not ?infect=1), clear infection immediately
        const allowSoloTest = typeof location !== 'undefined' && location.search.indexOf('infect=1') !== -1;
        if (!allowSoloTest && (!this.net || !this.net.isOnline() || this.getPlayerCount() < 2)) {
          this.curePlayerInfection('natural');
        } else {
          this.updateInfectedPlayerAI(dt);
          this.player.moving = this.player.walkPhase > 0;
        }
      } else if (!this.modalOpen) {
        let mx = 0;
        let mz = 0;

        if (this.viewMode === 'fps') {
          // Optional arrow-key look support alongside Pointer Lock mouse look
          const turnSpeed = this.player.isAiming ? 1.55 : 2.35;
          if (this.keys['ArrowLeft']) this.player.yaw += turnSpeed * dt;
          if (this.keys['ArrowRight']) this.player.yaw -= turnSpeed * dt;
          if (this.keys['ArrowUp']) {
            this.player.pitch = Math.max(-1.18, Math.min(1.18, (this.player.pitch || 0) + 1.35 * dt));
          }
          if (this.keys['ArrowDown']) {
            this.player.pitch = Math.max(-1.18, Math.min(1.18, (this.player.pitch || 0) - 1.35 * dt));
          }

          let fwd = 0;
          let strafe = 0;
          if (this.keys['KeyW']) fwd += 1;
          if (this.keys['KeyS']) fwd -= 1;
          if (this.keys['KeyD']) strafe += 1;
          if (this.keys['KeyA']) strafe -= 1;

          const fx = Math.sin(this.player.yaw);
          const fz = Math.cos(this.player.yaw);
          const rx = -fz;
          const rz = fx;
          mx = fx * fwd + rx * strafe;
          mz = fz * fwd + rz * strafe;
        } else {
          if (this.keys['KeyW'] || this.keys['ArrowUp']) mz -= 1;
          if (this.keys['KeyS'] || this.keys['ArrowDown']) mz += 1;
          if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
          if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;
        }

        const len = Math.hypot(mx, mz);
        if (this.player.energyBoostTimer > 0) {
          this.player.energyBoostTimer = Math.max(0, this.player.energyBoostTimer - dt);
        }
        const boosted = (this.player.energyBoostTimer || 0) > 0;
        const wantsSprint =
          len > 0 &&
          !this.player.isAiming &&
          (this.keys['ShiftLeft'] || this.keys['ShiftRight']) &&
          (this.player.stamina || 0) > 2;
        if (wantsSprint) {
          this.player.stamina = Math.max(0, (this.player.stamina || 0) - (boosted ? 13 : 26) * dt);
        } else {
          this.player.stamina = Math.min(this.player.maxStamina || 100, (this.player.stamina || 0) + (boosted ? 30 : 21) * dt);
        }

        const moveSpeed =
          this.player.speed *
          (boosted ? 1.18 : 1.0) *
          (this.player.isAiming ? 0.56 : wantsSprint ? 1.48 : 1.0);
        this.player.moving = len > 0;
        if (len > 0) {
          mx /= len;
          mz /= len;
          this.player.x += mx * moveSpeed * dt;
          this.player.z += mz * moveSpeed * dt;
          this.player.walkPhase += dt * (this.player.isAiming ? 6.4 : wantsSprint ? 15.5 : 11);
          // Sprinting generates slight footstep noise that nearby roamers can hear
          if (wantsSprint && Math.random() < dt * 2.5) {
            this.emitNoise(this.player.x, this.player.z, 11, false);
          }
        } else {
          this.player.walkPhase = 0;
        }

        this.world.resolveEntityCollision(this.player, this.player.radius, true);

        // Aim toward mouse cursor ONLY in Top-Down mode (FPS uses direct yaw/pitch look!)
        if (this.viewMode !== 'fps') {
          this.player.yaw = Math.atan2(
            this.mouse.worldX - this.player.x,
            this.mouse.worldZ - this.player.z
          );
        }

        // Check whether player is inside the house -> auto-hide roof in Top-Down mode!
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
          const bDef = G.ITEMS[sel.id];
          const gx = Math.round(this.mouse.worldX);
          const gz = Math.round(this.mouse.worldZ);
          const underCap =
            !bDef.maxPlaced ||
            this.world.structures.filter((s) => s.itemId === sel.id).length < bDef.maxPlaced;
          const valid =
            underCap &&
            Math.hypot(gx - this.player.x, gz - this.player.z) <= 13 &&
            this.world.canPlaceStructure(gx, gz, bDef.buildType);
          this.world.updatePlacementGhost(bDef.buildType, gx, gz, this.buildRotY, valid);
        } else {
          this.world.updatePlacementGhost(null);
        }
      } else {
        this.player.moving = false;
        this.player.stamina = Math.min(this.player.maxStamina || 100, (this.player.stamina || 0) + 18 * dt);
      }

      // Optional test dummy respawn countdown (only active when ?infect_ally=1)
      if (this.net && this.net.peers.size > 0) {
        for (const peer of this.net.peers.values()) {
          if (!peer.isTestDummy) continue;
          if (peer.respawning) {
            peer.respawnFloat = Math.max(0, (peer.respawnFloat || 0) - dt);
            peer.respawnLeft = Math.ceil(peer.respawnFloat);
            if (peer.respawnFloat <= 0) {
              peer.respawning = false;
              peer.hp = peer.maxHp || 100;
              peer.x = 0;
              peer.z = 0.2;
              peer.targetX = 0;
              peer.targetZ = 0.2;
              peer.mesh.visible = true;
              if (peer.labelEl) {
                peer.labelEl.classList.remove('infected');
                peer.labelEl.textContent = peer.name;
              }
              G.sound.playRespawn();
              this.world.spawnShockwaveRing(0, 0.2, 0.2, 0x6ee2ff, 2.8, 0.4);
              this.ui.pushNotice(`${peer.name} が家から復活した！`, 'good');
            }
          }
        }
      }

      // Timers & Recoil Recovery
      if (this.player.fireCooldown > 0) this.player.fireCooldown -= dt;
      if (this.player.invulnTimer > 0) this.player.invulnTimer -= dt;
      if (this.house.hitFlash > 0) this.house.hitFlash -= dt;

      const recoilDecay = this.player.isAiming ? 0.42 : 0.22;
      if (this.player.recoilSpread > 0) {
        this.player.recoilSpread = Math.max(0, this.player.recoilSpread - dt * recoilDecay);
      }
      if (Math.abs(this.player.recoilKickYaw || 0) > 0.001) {
        this.player.recoilKickYaw += (0 - this.player.recoilKickYaw) * Math.min(1, dt * 13);
      } else {
        this.player.recoilKickYaw = 0;
      }
      if ((this.player.recoilPitch || 0) > 0.0005) {
        this.player.recoilPitch += (0 - this.player.recoilPitch) * Math.min(1, dt * 10.5);
      } else {
        this.player.recoilPitch = 0;
      }

      // Live reticle bloom & ADS indicator update!
      if (this.ui && this.ui.updateReticleSpread) {
        const curSpread = holdingGun
          ? this.getCurrentGunSpread(activeSel, this.inv.getWeaponStats(activeSel))
          : 0;
        this.ui.updateReticleSpread(this.player.isAiming, curSpread, holdingGun);
      }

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

      // Animate player mesh (hide own 3rd-person body in FPS mode so camera never clips head!)
      const pm = this.player.mesh;
      pm.visible = this.player.deadRespawnTimer <= 0 && this.viewMode !== 'fps';
      const playerElevY = this.player.y || 0;
      pm.position.set(this.player.x, this.player.downed ? Math.max(0, playerElevY) - 0.42 : playerElevY, this.player.z);
      pm.rotation.x = this.player.downed ? 1.15 : 0;
      pm.rotation.y = this.player.yaw + (this.player.recoilKickYaw || 0);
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

      // Snappy gun kickback recoil animation!
      if (this.player.recoilAmount > 0.001) {
        this.player.recoilAmount = Math.max(0, this.player.recoilAmount - dt * 9.5);
      }
      const rc = this.player.recoilAmount || 0;
      pm.userData.weaponHolder.position.z = 0.55 - rc * 0.26;
      pm.userData.weaponHolder.rotation.x = -rc * 0.32;
      pm.userData.armR.rotation.x = -rc * 0.18;

      // 3) Endless Day (20m) <-> Night (10-Wave Siege) progression (Authoritative host only when online)
      if (this.net.isHost()) {
        if (this.wavePhase === 'day') {
          this.dayTimeLeft = Math.max(0, this.dayTimeLeft - dt);
          if (this.dayTimeLeft <= 120) {
            this.world.setDuskFactor((120 - this.dayTimeLeft) / 120);
            if (!this.duskWarned) {
              this.duskWarned = true;
              G.sound.playAlert();
              if (this.ui) {
                this.ui.pushNotice('🌇 日没まであと2分！拠点に戻って夜襲（10ウェーブ）に備えよう！', 'warn');
              }
            }
          } else {
            this.world.setDuskFactor(0);
          }
          if (this.dayTimeLeft <= 0) {
            this.startNight();
          }
        } else if (this.wavePhase === 'night_prep' || this.wavePhase === 'prep') {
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
              const pCnt = this.getPlayerCount();
              const baseInterval = Math.max(0.38, 1.55 - this.wave * 0.05);
              this.spawnTimer = Math.max(0.14, baseInterval / (1 + (pCnt - 1) * 0.48));
            }
          } else if (!this.zombies.some((z) => !z.dead && !z.isRoamer)) {
            // Night wave cleared!
            this.score += this.wave * 320;
            const clearedNightWave = this.nightWaveInDay;
            this.wave++;
            if (clearedNightWave >= this.nightWavesPerNight) {
              // Survived all 10 waves of this night -> Sunrise! Day +1!
              this.score += this.day * 1500;
              if (this.ui) {
                this.ui.pushNotice(
                  `🌅 Day ${this.day} の夜襲（全10ウェーブ）を耐え抜いた！！朝が来た！`,
                  'good'
                );
              }
              this.startDay(this.day + 1);
            } else {
              this.wavePhase = 'night_prep';
              this.prepTimer = 5.0;
              if (this.ui) {
                this.ui.pushNotice(
                  `夜襲 Wave ${clearedNightWave}/${this.nightWavesPerNight} クリア！ 5秒後に次のウェーブ...`,
                  'good'
                );
              }
            }
          }
        }

        // 4) Update Structures (Turrets & Traps)
        this.updateStructures(dt);

        // 5) Update Zombies AI
        this.updateZombies(dt);
      } else {
        // Apply only the newest snapshot queued this frame, then dead-reckon & interpolate smoothly
        if (this._pendingSnapshot) {
          const snap = this._pendingSnapshot;
          this._pendingSnapshot = null;
          this.applyWorldSnapshot(snap);
        }
        this.updateGuestZombies(dt);
      }

      // 6) Update Loot Drops animation & auto-despawn normal drops after 60s
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.age += dt;
        if (d.age >= 60.0) {
          this.world.scene.remove(d.mesh);
          this.drops.splice(i, 1);
          continue;
        }
        // Subtle blink during the final 8 seconds (52s..60s) before despawning
        if (d.age >= 52.0) {
          d.mesh.visible = Math.sin(d.age * 18) > -0.25;
        } else {
          d.mesh.visible = true;
        }
        d.mesh.userData.box.rotation.y += dt * 1.8;
        d.mesh.userData.box.position.y = 0.36 + Math.sin(d.age * 3.5) * 0.08;
        const pulse = 1 + Math.sin(d.age * 4) * 0.1;
        d.mesh.userData.ring.scale.set(pulse, pulse, 1);
      }

      // 6.5) Animate Permanent Death Bags (NEVER despawn!) & Expedition Airdrops
      const nowPulse = performance.now() * 0.003;
      for (let i = 0; i < this.deathBags.length; i++) {
        const bag = this.deathBags[i];
        bag.age += dt;
        if (bag.mesh && bag.mesh.userData.ring) {
          const p = 1 + Math.sin(nowPulse * 1.6 + i) * 0.14;
          bag.mesh.userData.ring.scale.set(p, p, 1);
        }
      }
      for (let i = 0; i < this.airdrops.length; i++) {
        const ad = this.airdrops[i];
        if (ad.mesh && ad.mesh.userData.beacon) {
          ad.mesh.userData.beacon.material.opacity = 0.18 + Math.sin(nowPulse + i) * 0.09;
        }
      }

      // 7) Update Online Co-op Sync & Peer Interpolation
      this.net.update(dt);

      // 8) Update World lighting, camera (Top-Down or FPS), VFX & Night Vision parameters
      const zoomFov =
        activeSel && (activeSel.id === 'marksman' || activeSel.id === 'railgun')
          ? 38
          : activeSel && (activeSel.id === 'rifle' || activeSel.id === 'crossbow')
            ? 48
            : 55;
      const reloadRatio =
        this.player.reloadTimer > 0 && this.player.reloadMax > 0
          ? 1 - this.player.reloadTimer / this.player.reloadMax
          : 0;
      this.world.update(
        dt,
        { x: this.player.x, y: this.player.y || 0, z: this.player.z },
        this.player.yaw + (this.viewMode === 'fps' ? (this.player.recoilKickYaw || 0) * 0.35 : 0),
        this.inv.hasHelmetLight(),
        this.inv.hasWeaponLight(),
        {
          isFps: this.viewMode === 'fps',
          pitch: (this.player.pitch || 0) + (this.player.recoilPitch || 0),
          isAiming: this.player.isAiming,
          downed: !!this.player.downed,
          zoomFov,
          recoilAmount: this.player.recoilAmount || 0,
          swingTimer: this.player.swingTimer || 0,
          reloadRatio,
          walkPhase: this.player.walkPhase || 0,
          moving: !!this.player.moving,
          muzzleVisible: this.player.muzzleTimer > 0 && holdingGun,
          hideHands: this.player.infected || this.player.downed || this.player.deadRespawnTimer > 0 || !activeSel,
        }
      );

      // 8.5) Hide zombies outside distance cull (62m) or outside player's field of view at night!
      for (let i = 0; i < this.zombies.length; i++) {
        const z = this.zombies[i];
        if (!z.mesh) continue;
        const distP = Math.hypot(z.x - this.player.x, z.z - this.player.z);
        z.mesh.visible = distP < 62 && this.world.isPointInNightVision(z.x, z.z, z.radius * 0.8);
      }

      // 9) Update HUD & Prompts
      this.ui.updateFrameHUD();
    }

    // --- 30-Second Auto-Rampage AI while Player is Infected (Zombified!) ---
    updateInfectedPlayerAI(dt) {
      this.player.infectedTimer -= dt;
      if (this.player.infectedAttackCooldown > 0) {
        this.player.infectedAttackCooldown -= dt;
      }
      if (this.player.infectedTimer <= 0) {
        this.curePlayerInfection('natural');
        return;
      }

      // Eerie biohazard spores floating off infected player
      if (Math.random() < dt * 7) {
        this.world.spawnParticles(
          this.player.x + (Math.random() - 0.5) * 0.5,
          1.25,
          this.player.z + (Math.random() - 0.5) * 0.5,
          0x6ae63e,
          1,
          1.3,
          0.11
        );
      }

      // 1) Pick target: nearest uninfected & living co-op player within 22m, otherwise the House!
      let targetPeer = null;
      let bestPeerDist = 22.0;
      if (this.net && this.net.peers.size > 0) {
        for (const peer of this.net.peers.values()) {
          if (peer.infected || peer.respawning) continue;
          const d = Math.hypot(peer.x - this.player.x, peer.z - this.player.z);
          if (d < bestPeerDist) {
            bestPeerDist = d;
            targetPeer = peer;
          }
        }
      }

      const b = this.world.houseBounds;
      let tx = 0;
      let tz = 0;
      if (targetPeer) {
        tx = targetPeer.x;
        tz = targetPeer.z;
      } else if (this.player.insideHouse) {
        // Inside the house: lunge at the north interior wall and smash the house!
        tx = Math.max(-b.hw + 0.9, Math.min(b.hw - 0.9, this.player.x));
        tz = -b.hd + 0.65;
      } else {
        // Outside: march straight toward the closest exterior wall of the house
        tx = Math.max(-b.hw, Math.min(b.hw, this.player.x));
        tz = Math.max(-b.hd, Math.min(b.hd, this.player.z));
      }

      const dx = tx - this.player.x;
      const dz = tz - this.player.z;
      const distTarget = Math.hypot(dx, dz);
      if (distTarget > 0.05) {
        this.player.yaw = Math.atan2(dx, dz);
      }

      // Check blocking wall/turret along the path
      let blockingStruct = null;
      for (const st of this.world.structures) {
        if (!st.isWall && !st.isTurret) continue;
        const dSt = Math.hypot(st.x - this.player.x, st.z - this.player.z);
        if (dSt <= this.player.radius + st.radius + 0.65) {
          blockingStruct = st;
          break;
        }
      }

      const nearHouseWall = this.player.insideHouse
        ? Math.abs(this.player.z - (-b.hd + 0.65)) < 1.15
        : Math.abs(this.player.x) <= b.hw + this.player.radius + 0.65 &&
          Math.abs(this.player.z) <= b.hd + this.player.radius + 0.65;

      const infectDmg = Math.round(14 + (this.wave - 1) * 3.5);

      if (targetPeer && bestPeerDist <= 1.55) {
        // Automatically attack uninfected ally!
        this.player.walkPhase = 0;
        if (this.player.infectedAttackCooldown <= 0) {
          this.player.infectedAttackCooldown = 0.85;
          this.player.swingTimer = 0.22;
          G.sound.playSwing();
          this.world.spawnSlashArc(this.player.x, this.player.z, this.player.yaw, 1.8, 0x76f048);
          this.world.spawnParticles(targetPeer.x, 1.1, targetPeer.z, 0xd9382e, 6, 3.2, 0.14);
          if (this.net && this.net.isOnline()) {
            this.net.sendAction('peer_damage', {
              targetId: targetPeer.id,
              damage: infectDmg,
              sourceType: 'infected_player',
              canInfect: true,
            });
          }
        }
      } else if (!targetPeer && blockingStruct) {
        // Smash blocking wall/turret!
        this.player.walkPhase = 0;
        if (this.player.infectedAttackCooldown <= 0) {
          this.player.infectedAttackCooldown = 0.9;
          this.player.swingTimer = 0.22;
          G.sound.playSwing();
          this.world.spawnSlashArc(this.player.x, this.player.z, this.player.yaw, 1.8, 0x76f048);
          this.damageStructure(blockingStruct, infectDmg + 6, blockingStruct.x, blockingStruct.z);
        }
      } else if (!targetPeer && nearHouseWall) {
        // Automatically smash the House!
        this.player.walkPhase = 0;
        if (this.player.infectedAttackCooldown <= 0) {
          this.player.infectedAttackCooldown = 0.95;
          this.player.swingTimer = 0.22;
          G.sound.playSwing();
          this.world.spawnSlashArc(this.player.x, this.player.z, this.player.yaw, 1.8, 0x76f048);
          this.damageHouse(infectDmg + 8, this.player.x, this.player.z);
        }
      } else if (distTarget > 0.08) {
        // Automatically shamble / chase target!
        const spd = 5.2;
        this.player.x += (dx / distTarget) * spd * dt;
        this.player.z += (dz / distTarget) * spd * dt;
        this.player.walkPhase += dt * 11;
      }

      // Resolve collisions & keep roof visibility updated
      this.world.resolveEntityCollision(this.player, this.player.radius, !!targetPeer || this.player.insideHouse);
      const nowInside = this.world.isPointInsideHouse(this.player.x, this.player.z);
      if (nowInside !== this.player.insideHouse) {
        this.player.insideHouse = nowInside;
        this.world.setHouseRoofHidden(nowInside);
      }
    }

    // --- Online Co-op Initial Join Sync (Existing Chest, Structures, Drops, Airdrops & Death Bags) ---
    buildInitSyncData() {
      return {
        chest: this.inv.chest,
        wallLevel: this.wallLevel || 0,
        day: this.day || 1,
        dayTimeLeft: Math.round(this.dayTimeLeft || 0),
        nightWaveInDay: this.nightWaveInDay || 0,
        structures: this.world.structures.map((s) => ({
          itemId: s.itemId,
          x: s.x,
          z: s.z,
          rotY: s.rotY,
          hp: s.hp,
          wallLevel: s.wallLevel || 0,
          isPerimeter: !!s.isPerimeter,
        })),
        drops: this.drops.map((d) => ({
          id: d.id,
          itemId: d.itemId,
          count: d.count,
          x: d.x,
          z: d.z,
        })),
        airdrops: this.airdrops.map((a) => ({ id: a.id, x: a.x, z: a.z })),
        deathBags: this.deathBags.map((b) => ({
          id: b.id,
          ownerName: b.ownerName,
          x: b.x,
          z: b.z,
          items: b.items,
        })),
        lootedFurnitureIds: this.world.furniture.filter((f) => f.looted).map((f) => f.id),
      };
    }

    applyInitSyncData(init) {
      if (!init) return;
      if (Array.isArray(init.chest)) {
        this.inv.chest = init.chest;
      }
      if (init.wallLevel) this.wallLevel = init.wallLevel;
      if (init.day) this.day = init.day;
      if (init.dayTimeLeft !== undefined) this.dayTimeLeft = init.dayTimeLeft;
      if (init.nightWaveInDay !== undefined) this.nightWaveInDay = init.nightWaveInDay;
      if (Array.isArray(init.structures)) {
        init.structures.forEach((s) => {
          const st = this.world.placeStructure(s.itemId, s.x, s.z, s.rotY, s.wallLevel || 0);
          if (st) {
            if (s.hp !== undefined) st.hp = s.hp;
            if (s.isPerimeter) st.isPerimeter = true;
          }
        });
      }
      if (Array.isArray(init.drops)) {
        init.drops.forEach((d) => {
          this.spawnDrop(d.itemId, d.count, d.x, d.z, d.id, true);
        });
      }
      if (Array.isArray(init.airdrops)) {
        init.airdrops.forEach((a) => {
          if (!this.airdrops.some((ex) => ex.id === a.id)) {
            this.spawnAirdrop(a.x, a.z, a.id, true);
          }
        });
      }
      if (Array.isArray(init.deathBags)) {
        init.deathBags.forEach((b) => {
          if (!this.deathBags.some((ex) => ex.id === b.id)) {
            this.spawnDeathBag(b.x, b.z, b.items, b.ownerName, b.id, true);
          }
        });
      }
      if (Array.isArray(init.lootedFurnitureIds)) {
        const lSet = new Set(init.lootedFurnitureIds);
        this.world.furniture.forEach((fn) => {
          if (lSet.has(fn.id)) {
            fn.looted = true;
            G.Voxels.setFurnitureLootedVisual(fn.mesh, true);
          }
        });
      }
    }

    // --- Online Co-op Host Snapshot & Guest Sync (Ultra-Compact Tuple Format + Dead-Reckoning!) ---
    queueWorldSnapshot(data) {
      this._pendingSnapshot = data;
    }

    buildWorldSnapshot() {
      const TYPE_TO_CODE = {
        normal: 'n',
        crawler: 'c',
        fast: 'f',
        dog: 'd',
        berserker: 'k',
        brute: 'b',
        boss: 'B',
      };
      // Collect active player coordinates to filter far-away sleeping roamers out of snapshots
      const pCoords = [{ x: this.player.x, z: this.player.z }];
      if (this.net && this.net.peers.size > 0) {
        for (const peer of this.net.peers.values()) {
          pCoords.push({ x: peer.x, z: peer.z });
        }
      }
      const zList = [];
      for (let i = 0; i < this.zombies.length; i++) {
        const z = this.zombies[i];
        if (z.dead) continue;
        if (z.isRoamer) {
          let nearAny = false;
          for (let pi = 0; pi < pCoords.length; pi++) {
            if (Math.hypot(z.x - pCoords[pi].x, z.z - pCoords[pi].z) <= 58) {
              nearAny = true;
              break;
            }
          }
          if (!nearAny) continue;
        }
        // Compact tuple: [id, typeCode, x*10, z*10, vx*10, vz*10, yaw*100, hp, maxHp]
        zList.push([
          z.id,
          TYPE_TO_CODE[z.typeId] || z.typeId,
          Math.round(z.x * 10),
          Math.round(z.z * 10),
          Math.round((z.vx || 0) * 10),
          Math.round((z.vz || 0) * 10),
          Math.round((z.yaw || 0) * 100),
          Math.ceil(z.hp),
          z.maxHp,
        ]);
      }
      return {
        v: 3,
        dy: this.day || 1,
        dt: Math.round(this.dayTimeLeft || 0),
        nw: this.nightWaveInDay || 0,
        dk: Math.round((this.world.duskFactor || 0) * 100),
        w: this.wave,
        n: this.isNight ? 1 : 0,
        p: this.wavePhase === 'day' ? 0 : this.wavePhase === 'night_prep' ? 1 : 2,
        pt: Math.round(this.prepTimer * 10),
        rq: this.spawnQueue.length,
        hl: this.house.levelIndex,
        hh: Math.ceil(this.house.hp),
        hm: this.house.maxHp,
        z: zList,
      };
    }

    applyWorldSnapshot(data) {
      if (!data) return;
      const CODE_TO_TYPE = {
        n: 'normal',
        c: 'crawler',
        f: 'fast',
        d: 'dog',
        k: 'berserker',
        b: 'brute',
        B: 'boss',
      };
      const isV2 = data.v === 2 || data.v === 3;
      if (data.v === 3) {
        if (data.dy && data.dy > (this.day || 1)) {
          this.player.daysWithoutBath = (this.player.daysWithoutBath || 0) + (data.dy - (this.day || 1));
          if (this.ui) {
            this.ui.pushNotice(`☀ Day ${data.dy} の朝が来た！`, 'good');
          }
        }
        this.day = data.dy || 1;
        this.dayTimeLeft = data.dt || 0;
        this.nightWaveInDay = data.nw || 0;
        this.world.setDuskFactor((data.dk || 0) / 100);
        this.wavePhase = data.p === 0 ? 'day' : data.p === 1 ? 'night_prep' : 'night';
      } else {
        this.wavePhase = isV2 ? (data.p === 0 ? 'night_prep' : 'night') : data.wavePhase;
      }
      this.wave = isV2 ? data.w : data.wave;
      this.isNight = isV2 ? !!data.n : !!data.isNight;
      this.world.setNightMode(this.isNight);
      this.prepTimer = isV2 ? (data.pt || 0) / 10 : (data.prepTimer || 0);
      const remQueue = isV2 ? (data.rq || 0) : (data.remQueue || 0);
      if (this.spawnQueue.length !== remQueue) {
        this.spawnQueue = new Array(remQueue).fill('normal');
      }

      const houseLv = isV2 ? data.hl : data.houseLv;
      const houseHp = isV2 ? data.hh : data.houseHp;
      const houseMaxHp = isV2 ? data.hm : data.houseMaxHp;

      if (houseLv !== this.house.levelIndex && G.HOUSE_LEVELS[houseLv]) {
        this.house.levelIndex = houseLv;
        this.inv.expandChest(G.HOUSE_LEVELS[houseLv].chestSlots);
        this.world.buildHouse(houseLv);
        this.world.setHouseRoofHidden(this.player.insideHouse);
      }
      this.house.hp = houseHp;
      this.house.maxHp = houseMaxHp;
      if (this.house.hp <= 0 && this.state === 'playing') {
        this.triggerGameOver('家の耐久値が 0 になり、拠点が陥落した...');
      }

      // Clean expired guest kill suppression entries (> 1.8s)
      const now = performance.now();
      if (this.guestKilledAt.size > 0) {
        for (const [kid, ts] of this.guestKilledAt.entries()) {
          if (now - ts > 1800) this.guestKilledAt.delete(kid);
        }
      }

      // Sync zombies list from host
      const seen = new Set();
      const mapById = new Map();
      for (let i = 0; i < this.zombies.length; i++) {
        mapById.set(this.zombies[i].id, this.zombies[i]);
      }

      const rawList = isV2 ? (data.z || []) : (data.zombies || []);
      for (let i = 0; i < rawList.length; i++) {
        const entry = rawList[i];
        let zid, zType, zx, zz, zvx, zvz, zyaw, zhp, zmhp;
        if (Array.isArray(entry)) {
          zid = entry[0];
          zType = CODE_TO_TYPE[entry[1]] || entry[1];
          zx = entry[2] * 0.1;
          zz = entry[3] * 0.1;
          zvx = entry[4] * 0.1;
          zvz = entry[5] * 0.1;
          zyaw = entry[6] * 0.01;
          zhp = entry[7];
          zmhp = entry[8];
        } else {
          zid = entry.id;
          zType = entry.t;
          zx = entry.x;
          zz = entry.z;
          zvx = 0;
          zvz = 0;
          zyaw = entry.y;
          zhp = entry.hp;
          zmhp = entry.mhp;
        }

        // Ignore zombies the guest already killed locally within the last 1.8s (prevents ghost respawn!)
        if (this.guestKilledAt.has(zid)) continue;

        seen.add(zid);
        let z = mapById.get(zid);
        if (!z) {
          const def = G.ZOMBIE_TYPES[zType] || G.ZOMBIE_TYPES.normal;
          const mesh = G.Voxels.createZombieMesh(def, zid);
          mesh.position.set(zx, 0, zz);
          mesh.rotation.y = zyaw;
          this.world.scene.add(mesh);
          z = {
            id: zid,
            typeId: zType,
            gait: mesh.userData.gait,
            def,
            name: def.name,
            isBoss: !!def.isBoss,
            x: zx,
            z: zz,
            targetX: zx,
            targetZ: zz,
            vx: zvx,
            vz: zvz,
            yaw: zyaw,
            targetYaw: zyaw,
            lastSnapTime: now,
            hp: zhp,
            maxHp: zmhp,
            radius: 0.48 * (def.scale || 1),
            walkPhase: (zid.charCodeAt(zid.length - 1) || 0) * 0.7,
            attackAnim: 0,
            attackCycleTimer: 0.5,
            hitFlash: 0,
            flinchTimer: 0,
            dead: false,
            mesh,
          };
          this.zombies.push(z);
        } else if (!z.dead) {
          z.targetX = zx;
          z.targetZ = zz;
          z.vx = zvx;
          z.vz = zvz;
          z.targetYaw = zyaw;
          z.lastSnapTime = now;
          z.hp = Math.min(z.hp, zhp);
          if (Math.abs(z.hp - zhp) > z.maxHp * 0.25) z.hp = zhp;
          z.maxHp = zmhp;
        }
      }

      for (let i = this.zombies.length - 1; i >= 0; i--) {
        const z = this.zombies[i];
        if (!seen.has(z.id) || z.dead) {
          this.world.scene.remove(z.mesh);
          this.zombies.splice(i, 1);
          if (!seen.has(z.id)) this.guestKilledAt.delete(z.id);
        }
      }
    }

    updateGuestZombies(dt) {
      const now = performance.now();
      const posAlpha = 1 - Math.exp(-16 * dt);
      const yawAlpha = 1 - Math.exp(-18 * dt);

      for (let i = this.zombies.length - 1; i >= 0; i--) {
        const z = this.zombies[i];
        if (z.dead) {
          this.world.scene.remove(z.mesh);
          this.zombies.splice(i, 1);
          continue;
        }

        const prevX = z.x;
        const prevZ = z.z;

        if (z.targetX !== undefined) {
          // Dead-reckoning prediction using host velocity (capped at 130ms so zombies never overshoot walls)
          const sinceSec = Math.min(0.13, Math.max(0, (now - (z.lastSnapTime || now)) / 1000));
          const predX = z.targetX + (z.vx || 0) * sinceSec;
          const predZ = z.targetZ + (z.vz || 0) * sinceSec;
          const err = Math.hypot(predX - z.x, predZ - z.z);
          if (err > 5.0) {
            z.x = predX;
            z.z = predZ;
          } else {
            z.x += (predX - z.x) * posAlpha;
            z.z += (predZ - z.z) * posAlpha;
          }
        }

        if (z.targetYaw !== undefined) {
          let dy = z.targetYaw - z.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          z.yaw += dy * yawAlpha;
        }

        const spd = Math.hypot(z.x - prevX, z.z - prevZ) / Math.max(0.001, dt);
        const moveAmt = Math.min(1.2, spd / Math.max(1.2, z.def.speed || 2.2));
        z.walkPhase += dt * (spd > 0.15 ? Math.min(14, spd * 2.9 + 1.2) : 1.4);
        z.mesh.position.set(z.x, 0, z.z);
        z.mesh.rotation.y = z.yaw;

        if (z.hitFlash > 0) {
          z.hitFlash = Math.max(0, z.hitFlash - dt);
        }
        G.Voxels.setZombieHitFlash(z.mesh, z.hitFlash > 0);
        if (z.flinchTimer > 0) {
          z.flinchTimer = Math.max(0, z.flinchTimer - dt);
        }
        if (z.attackAnim > 0) {
          z.attackAnim = Math.max(0, z.attackAnim - dt);
        } else if (spd < 0.25) {
          // Trigger periodic attack swing when zombie is stopped right against house/wall/player
          z.attackCycleTimer = (z.attackCycleTimer || 0.8) - dt;
          if (z.attackCycleTimer <= 0) {
            z.attackCycleTimer = z.def.attackRate || 1.1;
            z.attackAnim = 0.34;
          }
        }

        G.Voxels.animateZombieMesh(
          z.mesh,
          z.gait,
          z.walkPhase,
          spd > 0.15 ? Math.max(0.35, moveAmt) : 0.12,
          z.attackAnim || 0,
          z.flinchTimer || 0
        );
      }
    }

    handleRemoteAction(fromId, action, payload) {
      if (!payload) return;
      if (action === 'tracer') {
        this.world.spawnTracer(payload.fx, 1.05, payload.fz, payload.tx, 1.05, payload.tz, 0x9bdcff);
        G.sound.playShoot(payload.weaponId || 'handgun', !!payload.suppressed);
      } else if (action === 'damage_zombie' && this.net.isHost()) {
        const z = this.zombies.find((item) => item.id === payload.id);
        if (z) this.damageZombie(z, payload.amount, payload.kx, payload.kz, true);
      } else if (action === 'place_structure') {
        this.world.placeStructure(payload.itemId, payload.x, payload.z, payload.rotY);
        G.sound.playBuild();
      } else if (action === 'build_perimeter') {
        if (payload.wallLevel) this.wallLevel = Math.max(this.wallLevel, payload.wallLevel);
        this.world.buildPerimeterWalls(payload.itemId, payload.wallLevel || this.wallLevel || 1);
        G.sound.playBuild();
        const wDef = G.WALL_LEVELS[(this.wallLevel || 1) - 1];
        this.ui.pushNotice(`味方が外周城壁 Lv.${this.wallLevel || 1}「${wDef ? wDef.name : '塀'}」を設置した！`, 'good');
        if (this.modalOpen) this.ui.renderAll();
      } else if (action === 'house_upgrade') {
        if (payload.levelIndex > this.house.levelIndex) {
          this.house.levelIndex = payload.levelIndex;
          this.house.hp = payload.hp;
          this.house.maxHp = payload.maxHp;
          if (payload.wallLevel) this.wallLevel = payload.wallLevel;
          this.inv.expandChest(G.HOUSE_LEVELS[payload.levelIndex].chestSlots);
          this.world.buildHouse(payload.levelIndex);
          this.world.setHouseRoofHidden(this.player.insideHouse);
          if (this.wallLevel > 0) {
            this.world.buildPerimeterWalls(this.wallLevel >= 20 ? 'stone_wall' : 'wood_wall', this.wallLevel);
          }
          G.sound.playLevelUp();
          this.ui.pushNotice(`味方が拠点を Lv.${payload.levelIndex + 1} に強化した！`, 'good');
          this.ui.renderAll();
        }
      } else if (action === 'house_repair') {
        this.house.hp = payload.hp;
        this.ui.renderWaveHUD();
      } else if (action === 'chest_sync' && Array.isArray(payload.chest)) {
        this.inv.chest = payload.chest;
        if (this.modalOpen) this.ui.renderAll();
      } else if (action === 'drop_spawn') {
        if (!this.drops.some((d) => d.id === payload.id)) {
          this.spawnDrop(payload.itemId, payload.count, payload.x, payload.z, payload.id, true);
        }
      } else if (action === 'drop_pickup') {
        const idx = this.drops.findIndex((d) => d.id === payload.id);
        if (idx !== -1) {
          this.world.scene.remove(this.drops[idx].mesh);
          this.drops.splice(idx, 1);
        }
      } else if (action === 'peer_damage') {
        if (this.net.clientId && payload.targetId === this.net.clientId && this.state === 'playing') {
          this.damagePlayer(payload.damage || 10, {
            sourceType: payload.sourceType || 'normal',
            canInfect: payload.canInfect !== false,
          });
        }
      } else if (action === 'damage_infected_peer') {
        if (
          this.net.clientId &&
          payload.targetId === this.net.clientId &&
          this.state === 'playing' &&
          this.player.infected
        ) {
          this.damagePlayer(payload.damage || 15, {
            fromPlayerKill: true,
            killerName: payload.killerName || '仲間',
          });
        }
      } else if (action === 'cure_peer') {
        if (this.net.clientId && payload.targetId === this.net.clientId && this.state === 'playing') {
          this.curePlayerInfection('medkit', payload.healerName || '仲間');
        }
      } else if (action === 'peer_infected') {
        if (this.ui) {
          this.ui.pushNotice(
            `☣ ${payload.name || '仲間'} がゾンビに感染した！回復薬で [E] 治療するか撃って止めろ！`,
            'warn'
          );
        }
      } else if (action === 'peer_killed_respawn') {
        if (this.ui) {
          this.ui.pushNotice(
            `${payload.name || '仲間'}（感染）が ${payload.killerName || '仲間'} に鎮圧された！60秒後に家から復活します`,
            'info'
          );
        }
      } else if (action === 'damage_structure') {
        const st = this.world.structures.find((s) => s.id === payload.id);
        if (st) this.damageStructure(st, payload.dmg || 10, payload.x, payload.z, true);
      } else if (action === 'damage_house' && this.net.isHost()) {
        this.damageHouse(payload.dmg || 10, payload.x || 0, payload.z || 0, true);
      } else if (action === 'ping') {
        this.world.spawnPing(payload.x, payload.z, payload.label || 'ピン', payload.color || 0x45d4ff, 12.0);
        G.sound.playPing();
        if (this.ui) this.ui.pushNotice(`📍 ${payload.label || '仲間がピンを立てた'}`, 'info');
      } else if (action === 'revive_peer') {
        if (this.net.clientId && payload.targetId === this.net.clientId && this.state === 'playing') {
          this.receiveRevive(payload.healerName || '仲間');
        }
      } else if (action === 'noise' && this.net.isHost()) {
        this.alertZombiesByNoise(payload.x, payload.z, payload.r || 16);
      } else if (action === 'barrel_explode') {
        const bp = this.world.props.find((p) => p.explosive && Math.hypot(p.x - payload.x, p.z - payload.z) < 2);
        if (bp) this.explodeBarrel(bp, true);
      } else if (action === 'airdrop_spawn') {
        if (!this.airdrops.some((a) => a.id === payload.id)) {
          this.spawnAirdrop(payload.x, payload.z, payload.id, true);
        }
      } else if (action === 'airdrop_open') {
        const idx = this.airdrops.findIndex((a) => a.id === payload.id);
        if (idx !== -1) {
          this.world.scene.remove(this.airdrops[idx].mesh);
          this.airdrops.splice(idx, 1);
        }
      } else if (action === 'deathbag_spawn') {
        if (!this.deathBags.some((b) => b.id === payload.id)) {
          this.spawnDeathBag(payload.x, payload.z, payload.items, payload.ownerName, payload.id, true);
        }
      } else if (action === 'deathbag_remove') {
        const idx = this.deathBags.findIndex((b) => b.id === payload.id);
        if (idx !== -1) {
          this.world.scene.remove(this.deathBags[idx].mesh);
          this.deathBags.splice(idx, 1);
        }
      } else if (action === 'furniture_loot') {
        const fn = this.world.furniture.find((f) => f.id === payload.id);
        if (fn && !fn.looted) {
          fn.looted = true;
          G.Voxels.setFurnitureLootedVisual(fn.mesh, true);
        }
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

        // Turret auto-fire (Strict line-of-sight blocked by Walls, House & Props + wear per shot!)
        if (s.isTurret) {
          if (s.cooldown > 0) s.cooldown -= dt;
          const def = G.ITEMS[s.itemId];
          let nearest = null;
          let bestDist = def.range;
          for (const z of this.zombies) {
            if (z.dead) continue;
            const dx = z.x - s.x;
            const dz = z.z - s.z;
            const d = Math.hypot(dx, dz);
            if (d < bestDist && d > 0.1) {
              // Check line-of-sight: walls, house exterior walls & trucks block turret fire!
              const obs = this.world.raycastObstacle(s.x, s.z, dx / d, dz / d, d);
              if (obs && obs.dist < d - z.radius * 0.5) continue;
              bestDist = d;
              nearest = z;
            }
          }
          if (nearest) {
            const dx = nearest.x - s.x;
            const dz = nearest.z - s.z;
            const d = Math.hypot(dx, dz) || 1;
            const nx = dx / d;
            const nz = dz / d;
            const ang = Math.atan2(nx, nz);
            if (s.mesh.userData.turretHead) {
              s.mesh.userData.turretHead.rotation.y = ang;
            }
            if (s.cooldown <= 0) {
              s.cooldown = def.fireRate;
              // Final safety raycast so bullets never pass through newly placed walls or house!
              const fireObs = this.world.raycastObstacle(s.x, s.z, nx, nz, d);
              const muzzleX = s.x + nx * 0.55;
              const muzzleZ = s.z + nz * 0.55;
              G.sound.playShoot('handgun');
              this.world.spawnMuzzleVfx(muzzleX, 1.18, muzzleZ, ang, 0x9bdcff, false);

              if (fireObs && fireObs.dist < d - nearest.radius * 0.5) {
                this.world.spawnTracer(muzzleX, 1.18, muzzleZ, fireObs.x, 1.05, fireObs.z, 0x7fd4ff, 0.055, 0.08);
                this.world.spawnDirectionalSpray(fireObs.x, 1.05, fireObs.z, -nx, -nz, 0xffe484, 4, 3.6, 0.09, true);
              } else {
                const ty = nearest.def && nearest.def.isCrawler ? 0.34 : 1.0;
                this.world.spawnTracer(muzzleX, 1.18, muzzleZ, nearest.x, ty, nearest.z, 0x7fd4ff, 0.055, 0.08);
                this.damageZombie(nearest, def.damage, nx * 0.45, nz * 0.45, false, 'turret');
              }

              // Each shot wears down the turret slightly so turrets cannot solo forever
              s.hp -= def.wearPerShot || 2.2;
              if (s.hp <= 0) {
                this.world.spawnParticles(s.x, 0.9, s.z, 0x6d7b8a, 14, 4.0, 0.18);
                this.world.removeStructure(s);
                if (this.ui) {
                  this.ui.pushNotice('セントリータレットが消耗して停止した', 'warn');
                }
              }
            }
          }
        } else if (s.type === 'shock_trap') {
          // Electric Shock Trap: periodic AoE shock + 1.7s stun when zombies approach!
          if (s.cooldown > 0) s.cooldown -= dt;
          if (s.cooldown <= 0) {
            const def = G.ITEMS[s.itemId];
            const rad = (def && def.radius) || 3.4;
            let hitAny = false;
            for (const z of this.zombies) {
              if (z.dead) continue;
              if (Math.hypot(z.x - s.x, z.z - s.z) <= rad + z.radius) {
                hitAny = true;
                this.damageZombie(z, (def && def.damage) || 36, 0, 0, false, 'plasma');
                z.rootTimer = Math.max(z.rootTimer || 0, z.isBoss ? 0.55 : (def && def.stunTime) || 1.7);
              }
            }
            if (hitAny) {
              s.cooldown = (def && def.cooldown) || 2.6;
              s.hp -= 16;
              G.sound.playShock();
              this.world.spawnShockwaveRing(s.x, 0.25, s.z, 0x4de6ff, rad, 0.32);
              this.world.spawnParticles(s.x, 0.65, s.z, 0x6ee2ff, 12, 4.2, 0.14);
            }
          }
        } else if (s.type === 'flame_trap') {
          // Flame Trap: bursts into fire & applies Burn DoT when zombies step near!
          if (s.cooldown > 0) s.cooldown -= dt;
          if (s.cooldown <= 0) {
            const def = G.ITEMS[s.itemId];
            const rad = (def && def.radius) || 3.2;
            let hitAny = false;
            for (const z of this.zombies) {
              if (z.dead) continue;
              if (Math.hypot(z.x - s.x, z.z - s.z) <= rad + z.radius) {
                hitAny = true;
                this.damageZombie(z, (def && def.damage) || 28, 0, 0, false, 'flame');
                z.burnTimer = Math.max(z.burnTimer || 0, 4.5);
                z.burnDps = Math.max(z.burnDps || 0, (def && def.burnDps) || 22);
              }
            }
            if (hitAny) {
              s.cooldown = (def && def.cooldown) || 2.4;
              s.hp -= 18;
              this.world.triggerFlashLight(s.x, 1.2, s.z, 0xff7b29, 5.2, 0.28, 16);
              this.world.spawnShockwaveRing(s.x, 0.22, s.z, 0xff7b29, rad, 0.34);
              this.world.spawnParticles(s.x, 0.6, s.z, 0xff8c29, 18, 5.0, 0.18);
            }
          }
        } else if (s.type === 'decoy_trap') {
          // Sound Decoy Beacon: lures nearby zombies with loud pulses!
          if (s.cooldown > 0) s.cooldown -= dt;
          if (s.cooldown <= 0) {
            const def = G.ITEMS[s.itemId];
            const lureR = (def && def.lureRadius) || 24;
            s.cooldown = 2.6;
            s.hp -= 10;
            this.world.spawnNoiseRing(s.x, s.z, lureR * 0.45);
            this.alertZombiesByNoise(s.x, s.z, lureR);
          }
        }
      }
    }

    updateZombies(dt) {
      const b = this.world.houseBounds;
      const smellRadiusSelf = this.getPlayerSmellRadius();

      // Collect active player coords for distant roamer sleeping optimization
      const activePlayers = [{ x: this.player.x, z: this.player.z }];
      if (this.net && this.net.isOnline()) {
        for (const peer of this.net.peers.values()) {
          if (!peer.respawning) activePlayers.push({ x: peer.x, z: peer.z });
        }
      }

      for (let i = this.zombies.length - 1; i >= 0; i--) {
        const z = this.zombies[i];
        if (z.dead) {
          this.zombies.splice(i, 1);
          continue;
        }

        // Distant daytime roamers (>60m from all players) sleep to keep 260x260m map buttery smooth!
        if (z.isRoamer) {
          let nearAny = false;
          for (let pi = 0; pi < activePlayers.length; pi++) {
            if (Math.hypot(z.x - activePlayers[pi].x, z.z - activePlayers[pi].z) <= 60) {
              nearAny = true;
              break;
            }
          }
          if (!nearAny) {
            z.vx = 0;
            z.vz = 0;
            if (z.mesh) z.mesh.visible = false;
            continue;
          }
        }

        const prevZX = z.x;
        const prevZZ = z.z;

        if (z.attackCooldown > 0) z.attackCooldown -= dt;
        if (z.rootTimer > 0) z.rootTimer -= dt;
        if (z.slowTimer > 0) z.slowTimer -= dt;
        if (z.barbedSlowTimer > 0) z.barbedSlowTimer -= dt;
        if (z.hitFlash > 0) z.hitFlash -= dt;
        if (z.alertTimer > 0) z.alertTimer = Math.max(0, z.alertTimer - dt);

        // Burn DoT from Flamethrower / Flame Trap!
        if (z.burnTimer > 0) {
          z.burnTimer -= dt;
          z.hp -= (z.burnDps || 18) * dt;
          if (Math.random() < dt * 8) {
            this.world.spawnParticles(z.x, 1.15, z.z, 0xff7b29, 1, 1.6, 0.14);
          }
          if (z.hp <= 0) {
            this.damageZombie(z, 1, 0, 0);
            this.zombies.splice(i, 1);
            continue;
          }
        }

        // Check traps under zombie (Spike / Barbed Wire / Bear Trap / Landmine)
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
            } else if (st.type === 'barbed_wire') {
              z.barbedSlowTimer = 0.5;
              z.hp -= (def.dps || 12) * dt;
              st.hp -= 8 * dt;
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
              this.emitNoise(st.x, st.z, 34, true);
              this.world.triggerFlashLight(st.x, 1.4, st.z, 0xff6e24, 7.8, 0.32, 24);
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
        // 1) Active Decoy Trap within 24m lures zombies strongly!
        // 2) Daytime Roamers: NEVER attack the House! Detect outdoor players by Scent (Bath) or Noise (Gunfire), break off if player enters base safe-zone (<16m).
        // 3) Night Siege Zombies: Chase nearby outdoor players (enhanced by Scent!) or march directly to the House!
        let decoyTarget = null;
        let bestDecoyDist = 24.0;
        for (const st of this.world.structures) {
          if (st.type === 'decoy_trap' && st.hp > 0) {
            const dd = Math.hypot(st.x - z.x, st.z - z.z);
            if (dd < bestDecoyDist) {
              bestDecoyDist = dd;
              decoyTarget = st;
            }
          }
        }

        const baseDetectSelf = z.isRoamer ? smellRadiusSelf : Math.max(9.5, smellRadiusSelf);
        const detectSelf = z.alertTimer > 0 ? Math.max(baseDetectSelf, 26.0) : baseDetectSelf;
        const detectPeer = z.alertTimer > 0 ? 26.0 : z.isRoamer ? 11.5 : 11.0;

        let targetX = 0;
        let targetZ = 0;
        let targetingSelf = false;
        let targetPeerId = null;
        let targetPeerObj = null;
        let wanderingIdle = false;

        const distSelf = Math.hypot(this.player.x - z.x, this.player.z - z.z);
        const selfSafeFromRoamer =
          z.isRoamer && (this.player.insideHouse || Math.hypot(this.player.x, this.player.z) < 16.0);

        if (decoyTarget) {
          targetX = decoyTarget.x;
          targetZ = decoyTarget.z;
        } else {
          let bestTargetDist = Infinity;
          if (
            !this.player.insideHouse &&
            !this.player.infected &&
            !this.player.downed &&
            this.player.deadRespawnTimer <= 0 &&
            !selfSafeFromRoamer &&
            distSelf < detectSelf
          ) {
            bestTargetDist = distSelf;
            targetX = this.player.x;
            targetZ = this.player.z;
            targetingSelf = true;
          }

          if (this.net && this.net.isOnline()) {
            for (const peer of this.net.peers.values()) {
              if (peer.infected || peer.respawning || peer.downed) continue;
              if (this.world.isPointInsideHouse(peer.x, peer.z)) continue;
              if (z.isRoamer && Math.hypot(peer.x, peer.z) < 16.0) continue;
              const dPeer = Math.hypot(peer.x - z.x, peer.z - z.z);
              if (dPeer < detectPeer && dPeer < bestTargetDist) {
                bestTargetDist = dPeer;
                targetX = peer.x;
                targetZ = peer.z;
                targetingSelf = false;
                targetPeerId = peer.id;
                targetPeerObj = peer;
              }
            }
          }

          if (!targetingSelf && !targetPeerId) {
            if (z.isRoamer) {
              if (z.alertTimer > 0 && Math.hypot(z.noiseTargetX, z.noiseTargetZ) >= 18) {
                // Investigate gunshot/explosion noise!
                targetX = z.noiseTargetX;
                targetZ = z.noiseTargetZ;
                if (Math.hypot(targetX - z.x, targetZ - z.z) < 2.5) {
                  z.alertTimer = 0;
                }
              } else {
                // Calm daytime wandering around home territory (stays outside 20m base safe zone)
                wanderingIdle = true;
                z.wanderTimer = (z.wanderTimer || 0) - dt;
                if (z.wanderTimer <= 0 || Math.hypot((z.wanderX || z.homeX) - z.x, (z.wanderZ || z.homeZ) - z.z) < 1.5) {
                  z.wanderTimer = 3.0 + Math.random() * 4.5;
                  const ang = Math.random() * Math.PI * 2;
                  const r = 4 + Math.random() * 10;
                  let wx = (z.homeX || z.x) + Math.cos(ang) * r;
                  let wz = (z.homeZ || z.z) + Math.sin(ang) * r;
                  const dBase = Math.hypot(wx, wz);
                  if (dBase < 22) {
                    wx = (wx / (dBase || 1)) * 24;
                    wz = (wz / (dBase || 1)) * 24;
                  }
                  z.wanderX = wx;
                  z.wanderZ = wz;
                }
                targetX = z.wanderX || z.homeX || z.x;
                targetZ = z.wanderZ || z.homeZ || z.z;
              }
            } else {
              // Night siege: march straight to closest point on House exterior wall!
              targetX = Math.max(-b.hw, Math.min(b.hw, z.x));
              targetZ = Math.max(-b.hd, Math.min(b.hd, z.z));
            }
          }
        }

        const dx = targetX - z.x;
        const dz = targetZ - z.z;
        const distTarget = Math.hypot(dx, dz);
        if (distTarget > 0.05) {
          z.yaw = Math.atan2(dx, dz);
        }

        // Check if blocked by a solid player structure (wall / watchtower / gate / turret / searchlight / decoy)
        let blockingStruct = null;
        for (const st of this.world.structures) {
          if (!st.isWall && !st.isTurret && !st.isWatchtower && !st.isSearchlight && !st.isDecoy) continue;
          const dSt = Math.hypot(st.x - z.x, st.z - z.z);
          if (dSt <= z.radius + st.radius + 0.55) {
            blockingStruct = st;
            break;
          }
        }

        // Check if touching house exterior (Roamers NEVER damage the house!)
        const nearHouse =
          !z.isRoamer &&
          Math.abs(z.x) <= b.hw + z.radius + 0.45 &&
          Math.abs(z.z) <= b.hd + z.radius + 0.45;

        const selfElevated = (this.player.y || 0) >= 1.8;
        const peerElevated = !!(targetPeerObj && (targetPeerObj.y || 0) >= 1.8);

        let activelyMoving = false;
        if (z.attackAnim > 0) z.attackAnim = Math.max(0, z.attackAnim - dt);

        if (targetingSelf && !selfElevated && distSelf <= z.radius + this.player.radius + 0.45) {
          // Attack Local Host Player (can infect in co-op!)
          if (z.attackCooldown <= 0) {
            z.attackCooldown = z.attackRate;
            z.attackAnim = 0.34;
            this.damagePlayer(z.damage, { sourceType: z.typeId, canInfect: true });
          }
        } else if (targetPeerId && !peerElevated && distTarget <= z.radius + this.player.radius + 0.55) {
          // Attack Online Co-op Ally (can infect!)
          if (z.attackCooldown <= 0) {
            z.attackCooldown = z.attackRate;
            z.attackAnim = 0.34;
            this.net.sendAction('peer_damage', {
              targetId: targetPeerId,
              damage: z.damage,
              sourceType: z.typeId,
              canInfect: true,
            });
          }
        } else if (blockingStruct) {
          // Attack Wall / Watchtower / Turret / Decoy
          if (z.attackCooldown <= 0) {
            z.attackCooldown = z.attackRate;
            z.attackAnim = 0.34;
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
            z.attackAnim = 0.34;
            this.damageHouse(z.houseDamage, z.x, z.z);
          }
        } else if (z.rootTimer <= 0) {
          // Move forward with gait-authentic rhythmic cadence (limping hitch / crawling surge)!
          const slowMult = z.barbedSlowTimer > 0 ? 0.35 : z.slowTimer > 0 ? 0.48 : 1.0;
          const roamPace = wanderingIdle ? 0.42 : 1.0;
          const baseSpd = z.speed * slowMult * roamPace;
          z.walkPhase += dt * baseSpd * 2.95;
          let cadenceMult = 1.0;
          if (z.gait === 'limp_reach' || z.gait === 'one_arm_drag') {
            // Surges forward on the good leg, hitches slower while dragging the injured leg!
            cadenceMult = 0.66 + 0.58 * Math.max(0, Math.sin(z.walkPhase));
          } else if (z.gait === 'crawler') {
            // Pulls body forward in distinct hand-over-hand surges along the dirt
            cadenceMult = 0.72 + 0.46 * Math.abs(Math.sin(z.walkPhase * 1.1));
          }
          const spd = baseSpd * cadenceMult;
          if (distTarget > 0.08) {
            z.x += (dx / distTarget) * spd * dt;
            z.z += (dz / distTarget) * spd * dt;
            activelyMoving = true;
          }
        }
        if (!activelyMoving && z.rootTimer <= 0) {
          // Subtle eerie idle sway even when blocked/attacking
          z.walkPhase += dt * 1.5;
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

        // Record actual velocity for guest-side dead-reckoning prediction
        const invDt = 1 / Math.max(0.008, dt);
        z.vx = (z.x - prevZX) * invDt;
        z.vz = (z.z - prevZZ) * invDt;

        // Sync zombie mesh + Full Articulated Gait, Attack Swing, Hit Flash & Flinch Recoil!
        z.mesh.position.set(z.x, 0, z.z);
        z.mesh.rotation.y = z.yaw;
        G.Voxels.setZombieHitFlash(z.mesh, z.hitFlash > 0);
        if (z.flinchTimer > 0) {
          z.flinchTimer = Math.max(0, z.flinchTimer - dt);
        }
        G.Voxels.animateZombieMesh(
          z.mesh,
          z.gait,
          z.walkPhase,
          z.rootTimer > 0 ? 0 : activelyMoving ? 1.0 : 0.15,
          z.attackAnim || 0,
          z.flinchTimer || 0
        );
      }
    }

    damagePlayer(rawDmg, opts) {
      if (this.player.deadRespawnTimer > 0) return;
      const fromPlayerKill = !!(opts && opts.fromPlayerKill);
      if (!fromPlayerKill && this.player.invulnTimer > 0) return;
      if (fromPlayerKill && this.player.invulnTimer > 0.18) return;

      const def = this.inv.getTotalDefense();
      const finalDmg = Math.max(1, Math.round(rawDmg * (1 - def * (fromPlayerKill ? 0.5 : 1))));
      this.player.hp = Math.max(0, this.player.hp - finalDmg);
      this.player.invulnTimer = fromPlayerKill ? 0.06 : 0.25;
      G.sound.playHit();
      this.world.spawnParticles(this.player.x, (this.player.y || 0) + 1.1, this.player.z, 0xd9382e, 6, 3, 0.14);
      this.ui.flashDamage();

      // Zombie attacks soil the player slightly over time -> increases scent!
      if (!fromPlayerKill && opts && opts.sourceType) {
        this.player.bathDirtyAccum = (this.player.bathDirtyAccum || 0) + finalDmg;
        if (this.player.bathDirtyAccum >= 110) {
          this.player.bathDirtyAccum -= 110;
          this.player.daysWithoutBath = (this.player.daysWithoutBath || 0) + 1;
          if (this.ui) {
            this.ui.pushNotice(
              `血と泥で体臭が強くなった！（未入浴 ${this.player.daysWithoutBath}日相当・家のお風呂で [E]）`,
              'warn'
            );
          }
        }
      }

      this.ui.renderStatusHUD();

      const isOnlineCoop = this.net && this.net.isOnline() && this.getPlayerCount() >= 2;
      if (this.player.hp <= 0) {
        if (fromPlayerKill && this.player.infected) {
          // Killed by an ally while zombified -> respawn at the house after 60 seconds!
          this.startInfectedRespawn(opts.killerName);
          return;
        }
        if (isOnlineCoop && !this.player.downed) {
          this.enterDownedState();
          return;
        }
        this.handlePlayerDeath();
        return;
      }

      // Low-chance zombie infection roll: Online Co-op (2+ players) ONLY — disabled in Solo mode!
      if (isOnlineCoop && opts && opts.canInfect && !this.player.infected && !this.player.downed) {
        const infectChance = this.computeInfectionChance(opts.sourceType || 'normal');
        if (Math.random() < infectChance) {
          this.infectPlayer(30.0);
        }
      }
    }

    damageHouse(dmg, hitX, hitZ, fromRemote) {
      if (!fromRemote && this.net.isOnline() && !this.net.isHost()) {
        this.net.sendAction('damage_house', { dmg, x: hitX || 0, z: hitZ || 0 });
      }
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
      this.exitPointerLock();
      this.state = 'gameover';
      this.closeModal();
      this.ui.showGameOver(reason);
    }

    // --- Main Animation Frame Loop ---
    loop(now) {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      if (this.state === 'title') {
        // Gentle diorama idle camera & dynamic moonlight around the barrack house on title screen
        this.world.updateTitleAtmosphere(dt, now);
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
