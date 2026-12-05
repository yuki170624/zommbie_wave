// ============================================================
// VOXEL BARRACK DEFENSE - UI Controller (HUD, Grid D&D, Chest, Craft, House, Custom)
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  const CAT_LABELS = {
    weapon: '武器（スタック不可・同じ武器は融合強化可）',
    tool: '採取ツール（スタック不可）',
    armor: '防具（スタック不可）',
    material: '素材（スタック可能）',
    ammo: '弾薬（スタック可能）',
    consumable: '消費アイテム（スタック可能）',
    buildable: '建築・罠（スタック可能）',
    attachment: '武器アタッチメント（スタック可能）',
  };

  const ATT_SLOT_NAMES = {
    optic: 'サイト',
    light: 'ライト',
    mag: 'マガジン',
    muzzle: 'マズル',
  };

  class UIController {
    constructor(game) {
      this.game = game;
      this.activeTab = 'inventory';
      this.craftFilter = 'all';
      this.craftSearch = '';
      this.craftOnlyAvail = false;
      this.dragSource = null; // { cont, idx }
      this.lootLabelMap = new Map(); // dropId -> { el, count }
      this.altKeyHeld = false;
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') this.altKeyHeld = true;
      });
      window.addEventListener('keyup', (e) => {
        if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') this.altKeyHeld = false;
      });
      window.addEventListener('blur', () => {
        this.altKeyHeld = false;
      });

      // Cache elements
      this.el = {
        titleScreen: document.getElementById('title-screen'),
        callsignInput: document.getElementById('callsign-input'),
        btnModeTopdown: document.getElementById('btn-mode-topdown'),
        btnModeFps: document.getElementById('btn-mode-fps'),
        btnStart: document.getElementById('btn-start-game'),
        saveResumeBox: document.getElementById('save-resume-box'),
        saveMetaText: document.getElementById('save-meta-text'),
        btnContinueSolo: document.getElementById('btn-continue-solo'),
        btnDeleteSave: document.getElementById('btn-delete-save'),
        btnCreateRoom: document.getElementById('btn-create-room'),
        btnCreateRoomSave: document.getElementById('btn-create-room-save'),
        roomCodeInput: document.getElementById('room-code-input'),
        btnJoinCode: document.getElementById('btn-join-code'),
        serverUrlInput: document.getElementById('server-url-input'),
        btnConnectServer: document.getElementById('btn-connect-server'),
        onlineStatusMsg: document.getElementById('online-status-msg'),
        roomListBox: document.getElementById('room-list-box'),
        netStatusBar: document.getElementById('net-status-bar'),
        hudRoomCodeBtn: document.getElementById('hud-room-code-btn'),
        hudRoomCodeVal: document.getElementById('hud-room-code-val'),
        pauseRoomCodeBox: document.getElementById('pause-room-code-box'),
        pauseRoomCodeVal: document.getElementById('pause-room-code-val'),
        btnPauseCopyCode: document.getElementById('btn-pause-copy-code'),
        hud: document.getElementById('hud'),
        reticle: document.getElementById('aim-reticle'),
        reticleHitmark: document.getElementById('reticle-hitmark'),
        damageNumbers: document.getElementById('damage-numbers'),
        dmgVig: document.getElementById('damage-vignette'),
        infectVig: document.getElementById('infection-vignette'),
        statusBanner: document.getElementById('status-banner'),

        playerName: document.getElementById('hud-player-name'),
        hpFill: document.getElementById('hud-hp-fill'),
        hpText: document.getElementById('hud-hp-text'),
        staminaFill: document.getElementById('hud-stamina-fill'),
        scentBadge: document.getElementById('hud-scent-badge'),
        bathWrap: document.getElementById('hud-bath-wrap'),
        bathFill: document.getElementById('hud-bath-fill'),
        kills: document.getElementById('hud-kills'),
        score: document.getElementById('hud-score'),
        headLabel: document.getElementById('hud-head-label'),
        bodyLabel: document.getElementById('hud-body-label'),

        houseLv: document.getElementById('hud-house-lv'),
        houseHpText: document.getElementById('hud-house-hp-text'),
        houseFill: document.getElementById('hud-house-fill'),
        houseBarWrap: document.getElementById('hud-house-bar-wrap'),
        dayBadge: document.getElementById('hud-day-badge'),
        waveText: document.getElementById('hud-wave-text'),
        compass: document.getElementById('hud-compass'),
        bossWrap: document.getElementById('hud-boss-wrap'),
        bossName: document.getElementById('hud-boss-name'),
        bossFill: document.getElementById('hud-boss-fill'),

        noticeFeed: document.getElementById('notice-feed'),
        btnViewHud: document.getElementById('btn-view-hud'),
        btnMute: document.getElementById('btn-mute'),
        worldPrompt: document.getElementById('world-prompt'),
        stationChest: document.getElementById('station-label-chest'),
        stationBench: document.getElementById('station-label-bench'),
        stationBath: document.getElementById('station-label-bath'),
        lootLabels: document.getElementById('loot-labels'),
        hotbarList: document.getElementById('hotbar-list'),
        insideBadge: document.getElementById('inside-house-badge'),

        weaponName: document.getElementById('hud-weapon-name'),
        weaponAtts: document.getElementById('hud-weapon-atts'),
        ammoMag: document.getElementById('hud-ammo-mag'),
        ammoSep: document.querySelector('.ammo-sep'),
        ammoRes: document.getElementById('hud-ammo-res'),
        reloadWrap: document.getElementById('hud-reload-wrap'),
        reloadFill: document.getElementById('hud-reload-fill'),

        modal: document.getElementById('game-modal'),
        btnCloseModal: document.getElementById('btn-close-modal'),
        tabChestBtn: document.getElementById('tab-btn-chest'),
        paneChest: document.getElementById('pane-chest'),
        paneCraft: document.getElementById('pane-craft'),
        paneHouse: document.getElementById('pane-house'),
        paneCustom: document.getElementById('pane-custom'),
        paneInfo: document.getElementById('pane-info'),

        chestCapLabel: document.getElementById('chest-cap-label'),
        chestLockedMsg: document.getElementById('chest-locked-msg'),
        chestGrid: document.getElementById('chest-grid'),
        craftList: document.getElementById('craft-list'),
        craftChestNote: document.getElementById('craft-chest-note'),
        craftSearchInput: document.getElementById('craft-search-input'),
        btnCraftOnlyAvail: document.getElementById('btn-craft-only-avail'),
        craftMatBar: document.getElementById('craft-mat-bar'),
        houseUpgradeContent: document.getElementById('house-upgrade-content'),
        customWeaponContent: document.getElementById('custom-weapon-content'),
        matSummaryGrid: document.getElementById('mat-summary-grid'),

        slotEquipHead: document.getElementById('slot-equip-head'),
        slotEquipBody: document.getElementById('slot-equip-body'),
        modalHotbarGrid: document.getElementById('modal-hotbar-grid'),
        bagGrid: document.getElementById('bag-grid'),
        tooltip: document.getElementById('item-tooltip'),

        pauseModal: document.getElementById('pause-modal'),
        btnResume: document.getElementById('btn-resume'),
        btnToggleViewPause: document.getElementById('btn-toggle-view-pause'),
        btnSaveNow: document.getElementById('btn-save-now'),
        btnSaveAndTitle: document.getElementById('btn-save-and-title'),
        btnRestartPause: document.getElementById('btn-restart-pause'),
        btnToTitle: document.getElementById('btn-to-title'),

        gameoverModal: document.getElementById('gameover-modal'),
        gameoverReason: document.getElementById('gameover-reason'),
        resWave: document.getElementById('res-wave'),
        resKills: document.getElementById('res-kills'),
        resHouseLv: document.getElementById('res-house-lv'),
        resScore: document.getElementById('res-score'),
        btnRetry: document.getElementById('btn-retry'),
        btnGameoverTitle: document.getElementById('btn-gameover-title'),
      };

      this.bindEvents();
      this.renderSaveUI();
      this.syncViewModeUI();
    }

    syncViewModeUI() {
      const isFps = !!(this.game && this.game.viewMode === 'fps');
      if (this.el.btnModeTopdown) {
        this.el.btnModeTopdown.classList.toggle('active', !isFps);
      }
      if (this.el.btnModeFps) {
        this.el.btnModeFps.classList.toggle('active', isFps);
      }
      if (this.el.btnViewHud) {
        this.el.btnViewHud.textContent = isFps ? '視点: 1人称 [V]' : '視点: 見下ろし [V]';
      }
      if (this.el.btnToggleViewPause) {
        this.el.btnToggleViewPause.textContent = isFps
          ? '視点切替：現在 1人称 (FPS) [V]'
          : '視点切替：現在 見下ろし [V]';
      }
      if (this.el.reticle) {
        this.el.reticle.classList.toggle('fps-center', isFps);
        if (isFps) {
          this.el.reticle.style.left = '50%';
          this.el.reticle.style.top = '50%';
        }
      }
    }

    renderSaveUI() {
      const meta = this.game && this.game.getSaveMeta ? this.game.getSaveMeta() : null;
      if (this.el.saveResumeBox) {
        this.el.saveResumeBox.classList.toggle('hidden', !meta);
      }
      if (this.el.btnCreateRoomSave) {
        this.el.btnCreateRoomSave.classList.toggle('hidden', !meta);
      }
      if (meta && this.el.saveMetaText) {
        const dt = new Date(meta.savedAt);
        const hm =
          String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0');
        const wallTxt = meta.wallLv > 0 ? ` ・ 城壁Lv.${meta.wallLv}` : '';
        this.el.saveMetaText.textContent = `Day ${meta.day || 1} ・ W${meta.wave} ・ 拠点Lv.${meta.houseLv}${wallTxt} (${hm})`;
      }
    }

    bindEvents() {
      if (this.el.btnModeTopdown) {
        this.el.btnModeTopdown.addEventListener('click', () => {
          this.game.setViewMode('topdown', false);
        });
      }
      if (this.el.btnModeFps) {
        this.el.btnModeFps.addEventListener('click', () => {
          this.game.setViewMode('fps', false);
        });
      }
      if (this.el.btnViewHud) {
        this.el.btnViewHud.addEventListener('click', () => {
          this.game.toggleViewMode();
        });
      }
      if (this.el.btnToggleViewPause) {
        this.el.btnToggleViewPause.addEventListener('click', () => {
          this.game.toggleViewMode();
        });
      }

      this.el.btnStart.addEventListener('click', () => {
        this.game.startGame(this.el.callsignInput.value, false);
      });

      if (this.el.btnContinueSolo) {
        this.el.btnContinueSolo.addEventListener('click', () => {
          this.game.loadSavedGame(this.el.callsignInput.value, false);
        });
      }

      if (this.el.btnDeleteSave) {
        this.el.btnDeleteSave.addEventListener('click', () => {
          this.game.deleteSave();
          if (this.el.onlineStatusMsg) {
            this.el.onlineStatusMsg.className = 'online-status-msg';
            this.el.onlineStatusMsg.textContent = 'セーブデータを削除しました。';
          }
        });
      }

      const startOnlineRoom = (useSave) => {
        this.el.btnCreateRoom.disabled = true;
        if (this.el.btnCreateRoomSave) this.el.btnCreateRoomSave.disabled = true;
        this.el.btnJoinCode.disabled = true;
        this.game.net.createRoomByCode(
          this.el.callsignInput.value,
          (statusMsg) => {
            this.el.onlineStatusMsg.className = 'online-status-msg ok';
            this.el.onlineStatusMsg.textContent = statusMsg;
          },
          (errMsg) => {
            this.el.btnCreateRoom.disabled = false;
            if (this.el.btnCreateRoomSave) this.el.btnCreateRoomSave.disabled = false;
            this.el.btnJoinCode.disabled = false;
            this.el.onlineStatusMsg.className = 'online-status-msg err';
            this.el.onlineStatusMsg.textContent = errMsg;
          },
          0,
          useSave
        );
      };

      if (this.el.btnCreateRoom) {
        this.el.btnCreateRoom.addEventListener('click', () => startOnlineRoom(false));
      }
      if (this.el.btnCreateRoomSave) {
        this.el.btnCreateRoomSave.addEventListener('click', () => startOnlineRoom(true));
      }

      const triggerJoinCode = () => {
        const code = this.el.roomCodeInput ? this.el.roomCodeInput.value : '';
        this.el.btnCreateRoom.disabled = true;
        if (this.el.btnCreateRoomSave) this.el.btnCreateRoomSave.disabled = true;
        this.el.btnJoinCode.disabled = true;
        this.game.net.joinRoomByCode(
          code,
          this.el.callsignInput.value,
          (statusMsg) => {
            this.el.onlineStatusMsg.className = 'online-status-msg ok';
            this.el.onlineStatusMsg.textContent = statusMsg;
          },
          (errMsg) => {
            this.el.btnCreateRoom.disabled = false;
            if (this.el.btnCreateRoomSave) this.el.btnCreateRoomSave.disabled = false;
            this.el.btnJoinCode.disabled = false;
            this.el.onlineStatusMsg.className = 'online-status-msg err';
            this.el.onlineStatusMsg.textContent = errMsg;
          }
        );
      };

      if (this.el.btnJoinCode) {
        this.el.btnJoinCode.addEventListener('click', triggerJoinCode);
      }
      if (this.el.roomCodeInput) {
        this.el.roomCodeInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') triggerJoinCode();
        });
      }

      const copyRoomCode = () => {
        const code = this.game.net ? this.game.net.getRoomCode() : '';
        if (!code) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).then(
            () => this.pushNotice(`部屋コード「${code}」をコピーしました！`, 'good'),
            () => this.pushNotice(`部屋コード：${code}`, 'info')
          );
        } else {
          this.pushNotice(`部屋コード：${code}`, 'info');
        }
      };

      if (this.el.hudRoomCodeBtn) {
        this.el.hudRoomCodeBtn.addEventListener('click', copyRoomCode);
      }
      if (this.el.btnPauseCopyCode) {
        this.el.btnPauseCopyCode.addEventListener('click', copyRoomCode);
      }

      this.el.btnConnectServer.addEventListener('click', () => {
        const url = this.el.serverUrlInput.value;
        this.el.onlineStatusMsg.className = 'online-status-msg';
        this.el.onlineStatusMsg.textContent = '接続中...';
        this.game.net.connect(
          url,
          (rooms) => {
            this.el.onlineStatusMsg.className = 'online-status-msg ok';
            this.el.onlineStatusMsg.textContent = '接続成功！参加する部屋を選んでください';
            this.renderRoomList(rooms);
          },
          (errMsg) => {
            this.el.onlineStatusMsg.className = 'online-status-msg err';
            this.el.onlineStatusMsg.textContent = errMsg;
            this.el.roomListBox.classList.add('hidden');
          }
        );
      });

      this.el.callsignInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          this.game.startGame(this.el.callsignInput.value);
        }
      });

      this.el.btnMute.addEventListener('click', () => {
        const muted = G.sound.toggleMute();
        this.el.btnMute.textContent = muted ? '音: OFF' : '音: ON';
      });

      this.el.btnCloseModal.addEventListener('click', () => {
        this.game.closeModal();
      });

      // Modal tab switching
      document.querySelectorAll('.modal-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.switchTab(btn.dataset.tab);
        });
      });

      // Craft category filter + live search + craftable-only toggle
      document.querySelectorAll('.craft-cat').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.craft-cat').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.craftFilter = btn.dataset.cat;
          this.renderCraftPane();
        });
      });
      if (this.el.craftSearchInput) {
        this.el.craftSearchInput.addEventListener('input', () => {
          this.craftSearch = (this.el.craftSearchInput.value || '').trim().toLowerCase();
          this.renderCraftPane();
        });
      }
      if (this.el.btnCraftOnlyAvail) {
        this.el.btnCraftOnlyAvail.addEventListener('click', () => {
          this.craftOnlyAvail = !this.craftOnlyAvail;
          this.el.btnCraftOnlyAvail.classList.toggle('active', this.craftOnlyAvail);
          this.renderCraftPane();
        });
      }

      // Pause & GameOver buttons
      this.el.btnResume.addEventListener('click', () => {
        this.game.state = 'playing';
        this.showPause(false);
      });
      if (this.el.btnSaveNow) {
        this.el.btnSaveNow.addEventListener('click', () => {
          if (this.game.saveGame(false)) {
            this.el.btnSaveNow.textContent = 'セーブしました！';
            setTimeout(() => {
              if (this.el.btnSaveNow) this.el.btnSaveNow.textContent = '現在の状態をセーブ';
            }, 1400);
          }
        });
      }
      if (this.el.btnSaveAndTitle) {
        this.el.btnSaveAndTitle.addEventListener('click', () => {
          this.game.saveGame(false);
          this.returnToTitle();
        });
      }
      this.el.btnRestartPause.addEventListener('click', () => {
        this.showPause(false);
        this.game.startGame(this.game.playerName);
      });
      this.el.btnToTitle.addEventListener('click', () => this.returnToTitle());
      this.el.btnRetry.addEventListener('click', () => {
        this.el.gameoverModal.classList.add('hidden');
        this.game.startGame(this.game.playerName);
      });
      this.el.btnGameoverTitle.addEventListener('click', () => this.returnToTitle());
    }

    renderRoomList(rooms) {
      if (!rooms || rooms.length === 0) {
        this.el.roomListBox.classList.add('hidden');
        return;
      }
      this.el.roomListBox.classList.remove('hidden');
      this.el.roomListBox.innerHTML = '';
      rooms.forEach((r) => {
        const row = document.createElement('div');
        row.className = 'room-row';
        row.innerHTML = `
          <div><strong>部屋 ${r.name}</strong><span class="room-count">${r.count}/${r.max}</span></div>
          <button class="voxel-btn voxel-btn-mini voxel-btn-primary" ${r.count >= r.max ? 'disabled' : ''}>参加</button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          this.game.net.joinRoom(r.id, this.el.callsignInput.value);
        });
        this.el.roomListBox.appendChild(row);
      });
    }

    renderNetStatus() {
      const online = this.game.net && this.game.net.isOnline();
      const code = online ? this.game.net.getRoomCode() : '';

      if (this.el.netStatusBar) {
        if (online) {
          const count = this.game.net.peers.size + 1;
          const role = this.game.net.isHost() ? 'ホスト' : 'ゲスト';
          this.el.netStatusBar.textContent = `オンライン: 部屋 ${code || this.game.net.roomName} (${count}/8 ・ ${role})`;
        } else {
          this.el.netStatusBar.textContent = 'ソロ (ローカル)';
        }
      }

      if (this.el.hudRoomCodeBtn && this.el.hudRoomCodeVal) {
        if (online && code) {
          this.el.hudRoomCodeVal.textContent = code;
          this.el.hudRoomCodeBtn.classList.remove('hidden');
        } else {
          this.el.hudRoomCodeBtn.classList.add('hidden');
        }
      }

      if (this.el.pauseRoomCodeBox && this.el.pauseRoomCodeVal) {
        if (online && code) {
          this.el.pauseRoomCodeVal.textContent = code;
          this.el.pauseRoomCodeBox.classList.remove('hidden');
        } else {
          this.el.pauseRoomCodeBox.classList.add('hidden');
        }
      }
    }

    returnToTitle() {
      if (this.game.exitPointerLock) this.game.exitPointerLock();
      if (this.game.net) this.game.net.disconnect();
      if (this.el.btnCreateRoom) this.el.btnCreateRoom.disabled = false;
      if (this.el.btnCreateRoomSave) this.el.btnCreateRoomSave.disabled = false;
      if (this.el.btnJoinCode) this.el.btnJoinCode.disabled = false;
      this.el.roomListBox.classList.add('hidden');
      this.el.onlineStatusMsg.className = 'online-status-msg';
      this.el.onlineStatusMsg.textContent = '部屋を作るとコードが発行されます。友達に伝えるだけで合流可能！';
      this.el.pauseModal.classList.add('hidden');
      this.el.gameoverModal.classList.add('hidden');
      this.el.modal.classList.add('hidden');
      this.el.hud.classList.add('hidden');
      this.el.reticle.classList.add('hidden');
      if (this.el.damageNumbers) this.el.damageNumbers.innerHTML = '';
      if (this.el.infectVig) this.el.infectVig.classList.remove('active');
      if (this.el.statusBanner) this.el.statusBanner.classList.add('hidden');
      this.clearLootLabels();
      document.body.classList.remove('playing-cursor');
      this.el.titleScreen.classList.remove('hidden');
      this.game.state = 'title';
      if (this.game.player && this.game.player.mesh) {
        this.game.player.mesh.visible = true;
      }
      this.game.world.resetWorld();
      this.renderSaveUI();
      this.syncViewModeUI();
    }

    onGameStart() {
      if (this.el.btnCreateRoom) this.el.btnCreateRoom.disabled = false;
      if (this.el.btnCreateRoomSave) this.el.btnCreateRoomSave.disabled = false;
      if (this.el.btnJoinCode) this.el.btnJoinCode.disabled = false;
      this.el.titleScreen.classList.add('hidden');
      this.el.pauseModal.classList.add('hidden');
      this.el.gameoverModal.classList.add('hidden');
      this.el.modal.classList.add('hidden');
      this.el.hud.classList.remove('hidden');
      this.el.reticle.classList.remove('hidden');
      document.body.classList.add('playing-cursor');
      this.el.noticeFeed.innerHTML = '';
      if (this.el.damageNumbers) this.el.damageNumbers.innerHTML = '';
      if (this.el.infectVig) this.el.infectVig.classList.remove('active');
      if (this.el.statusBanner) this.el.statusBanner.classList.add('hidden');
      this.clearLootLabels();
      this.el.playerName.textContent = this.game.playerName;
      this.syncViewModeUI();
      this.renderNetStatus();
      this.renderAll();
    }

    showPause(show) {
      this.el.pauseModal.classList.toggle('hidden', !show);
      this.el.reticle.classList.toggle('hidden', show);
      document.body.classList.toggle('playing-cursor', !show);
    }

    showGameOver(reason) {
      this.el.gameoverReason.textContent = reason;
      this.el.resWave.textContent = `Day ${this.game.day || 1} ・ Wave ${this.game.wave}`;
      this.el.resKills.textContent = `${this.game.kills} 体`;
      this.el.resHouseLv.textContent = `Lv.${this.game.house.levelIndex + 1}`;
      this.el.resScore.textContent = this.game.score.toLocaleString();
      this.el.gameoverModal.classList.remove('hidden');
      this.el.reticle.classList.add('hidden');
      if (this.el.infectVig) this.el.infectVig.classList.remove('active');
      if (this.el.statusBanner) this.el.statusBanner.classList.add('hidden');
      this.clearLootLabels();
      document.body.classList.remove('playing-cursor');
    }

    updateReticle(x, y) {
      if (this.game && this.game.viewMode === 'fps') {
        this.el.reticle.style.left = '50%';
        this.el.reticle.style.top = '50%';
        return;
      }
      this.el.reticle.style.left = x + 'px';
      this.el.reticle.style.top = y + 'px';
    }

    updateReticleSpread(isAiming, spreadRad, holdingGun) {
      const r = this.el.reticle;
      if (!r) return;
      r.classList.toggle('aiming', !!isAiming);
      const px = holdingGun
        ? Math.round(Math.max(18, Math.min(118, 16 + spreadRad * 215)))
        : 34;
      if (this._lastReticlePx !== px) {
        this._lastReticlePx = px;
        r.style.width = px + 'px';
        r.style.height = px + 'px';
      }
    }

    pulseReticle(heavy) {
      const r = this.el.reticle;
      if (!r) return;
      r.classList.remove('recoil', 'recoil-heavy');
      // Force reflow so rapid full-auto shots re-trigger smoothly
      void r.offsetWidth;
      r.classList.add(heavy ? 'recoil-heavy' : 'recoil');
      clearTimeout(this._reticleTimer);
      this._reticleTimer = setTimeout(() => {
        r.classList.remove('recoil', 'recoil-heavy');
      }, heavy ? 115 : 68);
    }

    flashHitMarker(killed) {
      const hm = this.el.reticleHitmark;
      if (!hm) return;
      hm.classList.remove('show', 'kill');
      void hm.offsetWidth;
      hm.classList.add(killed ? 'kill' : 'show');
      clearTimeout(this._hitmarkTimer);
      this._hitmarkTimer = setTimeout(() => {
        hm.classList.remove('show', 'kill');
      }, killed ? 190 : 105);
    }

    spawnDamageNumber(wx, wy, wz, amount, hitKind, killed) {
      const wrap = this.el.damageNumbers;
      const world = this.game && this.game.world;
      if (!wrap || !world || !world.camera || !amount) return;

      const v = new THREE.Vector3(wx, wy, wz);
      v.project(world.camera);
      if (v.z > 1) return; // Behind camera

      const sx = (v.x * 0.5 + 0.5) * window.innerWidth + (Math.random() - 0.5) * 26;
      const sy = (-v.y * 0.5 + 0.5) * window.innerHeight + (Math.random() - 0.5) * 14;
      if (sx < -40 || sx > window.innerWidth + 40 || sy < -40 || sy > window.innerHeight + 40) return;

      const el = document.createElement('div');
      let cls = 'dmg-pop';
      if (killed) cls += ' kill';
      else if (hitKind === 'blast') cls += ' blast';
      else if (hitKind === 'plasma') cls += ' plasma';
      else if (hitKind === 'flame') cls += ' flame';
      else if (hitKind === 'melee') cls += ' melee';

      el.className = cls;
      el.textContent = killed ? `${amount.toLocaleString()}!` : amount.toLocaleString();
      el.style.left = Math.round(sx) + 'px';
      el.style.top = Math.round(sy) + 'px';
      wrap.appendChild(el);

      while (wrap.children.length > 28) {
        wrap.removeChild(wrap.firstChild);
      }
      setTimeout(() => {
        if (el.parentNode === wrap) wrap.removeChild(el);
      }, killed ? 740 : 680);
    }

    flashDamage() {
      this.el.dmgVig.classList.add('hit');
      clearTimeout(this._dmgTimer);
      this._dmgTimer = setTimeout(() => {
        this.el.dmgVig.classList.remove('hit');
      }, 180);
    }

    pushNotice(text, type) {
      const div = document.createElement('div');
      div.className = 'notice-pill ' + (type || 'info');
      div.textContent = text;
      this.el.noticeFeed.appendChild(div);
      while (this.el.noticeFeed.children.length > 6) {
        this.el.noticeFeed.removeChild(this.el.noticeFeed.firstChild);
      }
      setTimeout(() => {
        if (div.parentNode) div.parentNode.removeChild(div);
      }, 4500);
    }

    // --- HUD Updates ---
    renderAll() {
      this.renderStatusHUD();
      this.renderWaveHUD();
      this.renderHotbar();
      this.renderAmmoPanel();
      if (this.game.modalOpen) {
        this.renderModalGrids();
        this.renderActiveTabPane();
      }
    }

    renderStatusHUD() {
      const p = this.game.player;
      const pct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
      this.el.hpFill.style.width = pct + '%';
      this.el.hpText.textContent = `HP ${Math.ceil(p.hp)} / ${p.maxHp}`;
      if (this.el.staminaFill) {
        const stPct = Math.max(0, Math.min(100, ((p.stamina || 0) / (p.maxStamina || 100)) * 100));
        this.el.staminaFill.style.width = stPct + '%';
      }
      if (this.el.scentBadge) {
        const days = Math.max(0, p.daysWithoutBath || 0);
        const rad = this.game.getPlayerSmellRadius ? this.game.getPlayerSmellRadius() : 5.5;
        let cls = 'hud-scent-badge clean';
        let label = `🛁 清潔 (${days}日・感知 ${rad.toFixed(1)}m)`;
        if (days === 1) {
          cls = 'hud-scent-badge mild';
          label = `💧 微臭 (未入浴1日・感知 ${rad.toFixed(1)}m)`;
        } else if (days === 2) {
          cls = 'hud-scent-badge smelly';
          label = `⚠ 臭う (未入浴2日・感知 ${rad.toFixed(0)}m)`;
        } else if (days >= 3) {
          cls = 'hud-scent-badge stinky';
          label = `☠ 悪臭 (未入浴${days}日・感知 ${rad.toFixed(0)}m!)`;
        }
        this.el.scentBadge.className = cls;
        this.el.scentBadge.textContent = label;
      }
      this.el.kills.textContent = this.game.kills;
      this.el.score.textContent = this.game.score.toLocaleString();

      const head = this.game.inv.equip.head;
      const body = this.game.inv.equip.body;
      this.el.headLabel.textContent = head
        ? `${G.ITEMS[head.id].name} Lv.${head.upgradeLv || 1}`
        : '頭部なし';
      this.el.headLabel.classList.toggle('equipped', !!head);
      this.el.bodyLabel.textContent = body
        ? `${G.ITEMS[body.id].name} Lv.${body.upgradeLv || 1}`
        : '胴体なし';
      this.el.bodyLabel.classList.toggle('equipped', !!body);
    }

    renderWaveHUD() {
      const h = this.game.house;
      const lvNum = h.levelIndex + 1;
      this.el.houseLv.textContent = `Lv.${lvNum}/${G.HOUSE_LEVELS.length}`;
      this.el.houseHpText.textContent = `${Math.ceil(h.hp).toLocaleString()} / ${h.maxHp.toLocaleString()}`;
      this.el.houseFill.style.width = Math.max(0, (h.hp / h.maxHp) * 100) + '%';
      this.el.houseBarWrap.classList.toggle('hit-flash', h.hitFlash > 0);

      const dayNum = this.game.day || 1;
      const isDusk = !this.game.isNight && (this.game.dayTimeLeft || 0) <= 120;
      this.el.dayBadge.textContent = this.game.isNight ? '夜襲' : isDusk ? '夕方' : '昼';
      this.el.dayBadge.classList.toggle('night', !!this.game.isNight);
      this.el.dayBadge.classList.toggle('dusk', isDusk);

      if (this.game.wavePhase === 'day') {
        const sec = Math.max(0, Math.ceil(this.game.dayTimeLeft || 0));
        const mm = Math.floor(sec / 60);
        const ss = String(sec % 60).padStart(2, '0');
        const duskTag = isDusk ? ' ⚠日没間近！' : '';
        this.el.waveText.textContent = `Day ${dayNum} ・ 昼 残り ${mm}:${ss}${duskTag}（[G]で夜襲へ）`;
      } else if (this.game.wavePhase === 'night_prep' || this.game.wavePhase === 'prep') {
        const sec = Math.max(0, Math.ceil(this.game.prepTimer || 0));
        const nextNw = Math.min(this.game.nightWavesPerNight || 10, (this.game.nightWaveInDay || 0) + 1);
        this.el.waveText.textContent = `Day ${dayNum} ・ 夜襲 Wave ${nextNw}/${this.game.nightWavesPerNight || 10} まで ${sec}秒（[G]即開始）`;
      } else {
        const rem =
          this.game.spawnQueue.length +
          this.game.zombies.filter((z) => !z.dead && !z.isRoamer).length;
        this.el.waveText.textContent = `Day ${dayNum} ・ 夜襲 Wave ${this.game.nightWaveInDay || 1}/${this.game.nightWavesPerNight || 10}（通算W${this.game.wave}）・ 残り ${rem}体`;
      }

      // Boss HP bar
      const boss = this.game.zombies.find((z) => z.isBoss && !z.dead);
      if (boss) {
        this.el.bossWrap.classList.remove('hidden');
        this.el.bossName.textContent = boss.name;
        this.el.bossFill.style.width = Math.max(0, (boss.hp / boss.maxHp) * 100) + '%';
      } else {
        this.el.bossWrap.classList.add('hidden');
      }
    }

    renderHotbar() {
      const inv = this.game.inv;
      let html = '';
      for (let i = 0; i < inv.hotbarSize; i++) {
        const item = inv.hotbar[i];
        const active = i === inv.selectedHotbar ? ' active' : '';
        if (item) {
          const def = G.ITEMS[item.id];
          let meta = '';
          if (def.weaponType === 'gun') {
            const st = inv.getWeaponStats(item);
            meta = `${item.ammo}/${st.magSize}`;
          } else if (def.stackable) {
            meta = `x${item.count}`;
          } else {
            meta = def.category === 'tool' ? '道具' : '近接';
          }
          html += `
            <div class="hotbar-row${active}">
              <span class="hotbar-key">${i + 1}</span>
              <span class="hotbar-icon">${G.getItemIconSVG(item.id)}</span>
              <span class="hotbar-name">${def.name}</span>
              <span class="hotbar-meta">${meta}</span>
            </div>
          `;
        } else {
          html += `
            <div class="hotbar-row${active}">
              <span class="hotbar-key">${i + 1}</span>
              <span class="hotbar-name" style="color:#5c6875;">空きスロット</span>
            </div>
          `;
        }
      }
      this.el.hotbarList.innerHTML = html;
    }

    renderAmmoPanel() {
      const inv = this.game.inv;
      const sel = inv.getSelectedItem();
      if (!sel) {
        this.el.weaponName.textContent = '素手';
        this.el.weaponAtts.innerHTML = '';
        this.el.ammoMag.textContent = '--';
        this.el.ammoSep.textContent = '';
        this.el.ammoRes.textContent = '';
        return;
      }
      const def = G.ITEMS[sel.id];
      const lvTag = sel.upgradeLv && sel.upgradeLv > 1 ? ` Lv.${sel.upgradeLv}` : '';
      this.el.weaponName.textContent = def.name + lvTag;
      if (def.weaponType === 'gun') {
        const st = inv.getWeaponStats(sel);
        const res = inv.countItem(st.ammoType, false);
        this.el.ammoMag.textContent = sel.ammo;
        this.el.ammoSep.textContent = '/';
        this.el.ammoRes.textContent = res;
        let attsHtml = '';
        if (sel.attachments) {
          Object.values(sel.attachments).forEach((aid) => {
            if (aid && G.ITEMS[aid]) {
              attsHtml += `<span class="att-tag">${G.ITEMS[aid].name}</span>`;
            }
          });
        }
        this.el.weaponAtts.innerHTML = attsHtml;
      } else if (def.category === 'buildable') {
        let capTxt = '設置可能';
        if (def.maxPlaced && this.game && this.game.world) {
          const cur = this.game.world.structures.filter((s) => s.itemId === sel.id).length;
          capTxt = `設置 ${cur}/${def.maxPlaced}`;
        }
        this.el.weaponAtts.innerHTML = '<span class="att-tag">[左]設置 [R/右]90°回転</span>';
        this.el.ammoMag.textContent = 'x' + sel.count;
        this.el.ammoSep.textContent = '';
        this.el.ammoRes.textContent = capTxt;
      } else if (def.category === 'tool') {
        const hint = def.toolType === 'axe' ? '木を伐採' : '岩・鉱石を採掘';
        this.el.weaponAtts.innerHTML = `<span class="att-tag">${hint}</span>`;
        this.el.ammoMag.textContent = '∞';
        this.el.ammoSep.textContent = '';
        this.el.ammoRes.textContent = '';
      } else if (def.category === 'consumable') {
        this.el.weaponAtts.innerHTML = '<span class="att-tag">[左/右クリック] 使用</span>';
        this.el.ammoMag.textContent = 'x' + sel.count;
        this.el.ammoSep.textContent = '';
        this.el.ammoRes.textContent = '';
      } else {
        this.el.weaponAtts.innerHTML = '';
        this.el.ammoMag.textContent = def.stackable ? 'x' + sel.count : '∞';
        this.el.ammoSep.textContent = '';
        this.el.ammoRes.textContent = '';
      }
    }

    updateCompass() {
      const el = this.el.compass;
      if (!el) return;
      const p = this.game.player;
      const dirArrow = (tx, tz) => {
        const dx = tx - p.x;
        const dz = tz - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 4) return { dist: Math.round(d), arrow: '●' };
        // World screen-relative direction (Top-Down: -Z is Up, +X is Right; FPS: relative to player.yaw)
        let ang;
        if (this.game.viewMode === 'fps') {
          const targetYaw = Math.atan2(dx, dz);
          ang = targetYaw - p.yaw;
          while (ang > Math.PI) ang -= Math.PI * 2;
          while (ang < -Math.PI) ang += Math.PI * 2;
          // 0 = forward (↑), +PI/2 = left (←), -PI/2 = right (→)
          const dirs = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'];
          const idx = ((Math.round((ang / (Math.PI / 4))) % 8) + 8) % 8;
          return { dist: Math.round(d), arrow: dirs[idx] };
        } else {
          // Screen-space direction: +X right, -Z up
          ang = Math.atan2(dx, -dz);
          const dirs = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
          const idx = ((Math.round((ang / (Math.PI / 4))) % 8) + 8) % 8;
          return { dist: Math.round(d), arrow: dirs[idx] };
        }
      };

      const chips = [];
      // 1) Home House distance & direction (when away from home)
      const home = dirArrow(0, 0);
      chips.push(`<span class="compass-chip home">🏠 拠点 ${home.arrow}${home.dist}m</span>`);

      // 2) Permanent Death Bags (highest priority for recovery!)
      const bags = this.game.deathBags || [];
      if (bags.length > 0) {
        let nearestBag = bags[0];
        let bestD = Infinity;
        for (const b of bags) {
          const d = Math.hypot(b.x - p.x, b.z - p.z);
          if (d < bestD) {
            bestD = d;
            nearestBag = b;
          }
        }
        const bi = dirArrow(nearestBag.x, nearestBag.z);
        chips.push(`<span class="compass-chip deathbag">☠ 遺品 ${bi.arrow}${bi.dist}m</span>`);
      }

      // 3) Nearest Expedition Airdrop
      const drops = this.game.airdrops || [];
      if (drops.length > 0) {
        let nearestAir = drops[0];
        let bestD = Infinity;
        for (const a of drops) {
          const d = Math.hypot(a.x - p.x, a.z - p.z);
          if (d < bestD) {
            bestD = d;
            nearestAir = a;
          }
        }
        const ai = dirArrow(nearestAir.x, nearestAir.z);
        chips.push(`<span class="compass-chip airdrop">📦 補給 ${ai.arrow}${ai.dist}m</span>`);
      }

      // 3.5) Nearest Unlooted Wild House (7DTD Exploration Compass!)
      const whList = (this.game.world && this.game.world.wildHouses) || [];
      const furnList = (this.game.world && this.game.world.furniture) || [];
      if (whList.length > 0 && !this.game.isNight) {
        let nearestWh = null;
        let bestWhD = Infinity;
        for (let wi = 0; wi < whList.length; wi++) {
          const wh = whList[wi];
          // Check if house still has at least 1 unlooted furniture piece
          let hasLoot = false;
          for (let fi = 0; fi < furnList.length; fi++) {
            if (furnList[fi].houseId === wh.id && !furnList[fi].looted) {
              hasLoot = true;
              break;
            }
          }
          if (!hasLoot) continue;
          const d = Math.hypot(wh.x - p.x, wh.z - p.z);
          if (d < bestWhD) {
            bestWhD = d;
            nearestWh = wh;
          }
        }
        if (nearestWh) {
          const wi = dirArrow(nearestWh.x, nearestWh.z);
          chips.push(`<span class="compass-chip wildhouse">🏚 廃屋 ${wi.arrow}${wi.dist}m</span>`);
        }
      }

      // 4) Latest Tactical Ping
      const pins = (this.game.world && this.game.world.pins) || [];
      if (pins.length > 0) {
        const lp = pins[pins.length - 1];
        const pi = dirArrow(lp.x, lp.z);
        chips.push(`<span class="compass-chip ping">📍 ピン ${pi.arrow}${pi.dist}m</span>`);
      }

      // 5) Downed ally warning
      if (this.game.net && this.game.net.peers.size > 0) {
        for (const peer of this.game.net.peers.values()) {
          if (peer.downed) {
            const di = dirArrow(peer.x, peer.z);
            chips.push(`<span class="compass-chip downed">✚ ${peer.name} ${di.arrow}${di.dist}m</span>`);
            break;
          }
        }
      }

      const html = chips.join('');
      if (this._lastCompassHtml !== html) {
        this._lastCompassHtml = html;
        el.innerHTML = html;
      }
    }

    updateFrameHUD() {
      this.renderWaveHUD();
      this.updateCompass();

      const p = this.game.player;
      // Live stamina bar & bath progress bar
      if (this.el.staminaFill) {
        const stPct = Math.max(0, Math.min(100, ((p.stamina || 0) / (p.maxStamina || 100)) * 100));
        this.el.staminaFill.style.width = stPct + '%';
      }
      if (this.el.bathWrap && this.el.bathFill) {
        if (p.bathTimer > 0) {
          this.el.bathWrap.classList.remove('hidden');
          const bPct = Math.max(0, Math.min(100, ((2.4 - p.bathTimer) / 2.4) * 100));
          this.el.bathFill.style.width = bPct + '%';
        } else {
          this.el.bathWrap.classList.add('hidden');
        }
      }

      // Reload bar
      if (p.reloadTimer > 0 && p.reloadMax > 0) {
        this.el.reloadWrap.classList.remove('hidden');
        const pct = ((p.reloadMax - p.reloadTimer) / p.reloadMax) * 100;
        this.el.reloadFill.style.width = pct + '%';
      } else {
        this.el.reloadWrap.classList.add('hidden');
      }

      // Infection vignette & Downed / Night Respawn / Infection status banner
      if (this.el.infectVig) {
        this.el.infectVig.classList.toggle('active', !!p.infected);
      }
      if (this.el.statusBanner) {
        if (p.deadRespawnTimer > 0) {
          const sec = Math.ceil(p.deadRespawnTimer);
          this.el.statusBanner.className = 'status-banner respawn';
          this.el.statusBanner.innerHTML = `
            <div class="status-banner-title">💀 倒された — 家から復活まで 残り ${sec} 秒</div>
            <div class="status-banner-sub">落とした物資は倒れた場所の「遺品バッグ（☠）」に消えずに残っています！</div>
          `;
        } else if (p.downed) {
          const sec = Math.ceil(p.downedTimer || 0);
          this.el.statusBanner.className = 'status-banner downed';
          this.el.statusBanner.innerHTML = `
            <div class="status-banner-title">✚ ダウン中！ 残り ${sec} 秒 — 仲間に [E] で蘇生してもらおう</div>
            <div class="status-banner-sub">[WASD] で這って移動 ・ [Z] で助けピン ・ [R] で諦めて家へリスポーン</div>
          `;
        } else if (p.infected) {
          const sec = Math.ceil(p.infectedTimer || 0);
          this.el.statusBanner.className = 'status-banner infected';
          this.el.statusBanner.innerHTML = `
            <div class="status-banner-title">☣ ゾンビ感染中！ 残り ${sec} 秒（操作不能）</div>
            <div class="status-banner-sub">味方や家を勝手に攻撃中！未感染の仲間が近くで [E] で回復薬を飲ませると即治療できます</div>
          `;
        } else {
          this.el.statusBanner.className = 'status-banner hidden';
        }
      }

      // Inside house / Wild house badge
      const curWildHouse =
        !p.insideHouse && this.game.world && this.game.world.isPointInsideWildHouse
          ? this.game.world.isPointInsideWildHouse(p.x, p.z)
          : null;
      if (p.insideHouse) {
        this.el.insideBadge.textContent = '家の中（左: チェスト / 奥: お風呂 / 右: 作業台）[E] で利用';
        this.el.insideBadge.classList.remove('hidden');
      } else if (curWildHouse) {
        const remFurn = (this.game.world.furniture || []).filter(
          (f) => f.houseId === curWildHouse.id && !f.looted
        ).length;
        this.el.insideBadge.textContent = `🏚 ${curWildHouse.name}（未漁りの家具 残り ${remFurn}個 / 近づいて [E]）`;
        this.el.insideBadge.classList.remove('hidden');
      } else {
        this.el.insideBadge.classList.add('hidden');
      }

      // Context prompt & 3D World Station Labels (Chest / Crafting Workbench / Bath)
      if (this.game.modalOpen || p.infected || p.downed || p.deadRespawnTimer > 0) {
        this.el.worldPrompt.classList.add('hidden');
        this.hideStationLabels();
        if (this.el.lootLabels) this.el.lootLabels.classList.add('hidden');
        return;
      }

      if (this.el.lootLabels) this.el.lootLabels.classList.remove('hidden');
      this.updateStationLabels();
      this.updateLootLabels();

      let promptHtml = '';
      const nearDowned = this.game.findNearbyDownedPeer ? this.game.findNearbyDownedPeer(3.2) : null;
      const nearInfected = this.game.findNearbyInfectedPeer ? this.game.findNearbyInfectedPeer(3.3) : null;
      const nearBag = this.game.findNearbyDeathBag ? this.game.findNearbyDeathBag(3.0) : null;
      const nearAir = this.game.findNearbyAirdrop ? this.game.findNearbyAirdrop(3.2) : null;
      const nearFurn = this.game.findNearbyFurniture ? this.game.findNearbyFurniture(2.75) : null;

      // Nearest drop check
      let nearDrop = null;
      let bestDropD = 2.6;
      for (const d of this.game.drops) {
        const dist = Math.hypot(d.x - p.x, d.z - p.z);
        if (dist < bestDropD) {
          bestDropD = dist;
          nearDrop = d;
        }
      }

      if (nearDowned) {
        promptHtml = `<kbd class="prompt-key">E</kbd> ダウン中の「${nearDowned.name}」を蘇生する！`;
      } else if (nearInfected) {
        const hasMed = this.game.inv.countItem('medkit', false) > 0;
        if (hasMed) {
          promptHtml = `<kbd class="prompt-key">E</kbd> 回復薬を飲ませて「${nearInfected.name}」の感染を治療する（回復薬 -1）`;
        } else {
          promptHtml = `☣ 「${nearInfected.name}」が感染中！回復薬で <kbd class="prompt-key">E</kbd> 治療（撃って倒すと復活待ち）`;
        }
      } else if (nearBag) {
        promptHtml = `<kbd class="prompt-key">E</kbd> 遺品バッグを回収（${nearBag.ownerName}の物資 ${nearBag.items.length}個・消滅なし）`;
      } else if (nearAir) {
        promptHtml = `<kbd class="prompt-key">E</kbd> 軍用補給物資（エアドロップ）を開封する！`;
      } else if (nearFurn) {
        promptHtml = nearFurn.looted
          ? `この${nearFurn.name}はすでに空っぽです`
          : `<kbd class="prompt-key">E</kbd> ${nearFurn.name} を漁る（武器・弾薬・布・素材など）`;
      } else if (nearDrop) {
        const def = G.ITEMS[nearDrop.itemId];
        const fuseTarget =
          def && !def.stackable && this.game.inv.findFusionTarget
            ? this.game.inv.findFusionTarget(nearDrop.itemId)
            : null;
        if (fuseTarget) {
          const curLv = fuseTarget.upgradeLv || 1;
          promptHtml = `<kbd class="prompt-key">F</kbd> 融合強化：${def.name}（Lv.${curLv} → Lv.${Math.min(100, curLv + 1)}）`;
        } else if (def && def.category === 'attachment' && this.game.inv.checkAttachmentAutoEquip) {
          const chk = this.game.inv.checkAttachmentAutoEquip(nearDrop.itemId);
          if (chk.status === 'can_equip') {
            promptHtml = `<kbd class="prompt-key">F</kbd> 拾って自動装着：${def.name} → ${chk.gunName}`;
          } else if (chk.status === 'already_equipped') {
            promptHtml = `${def.name}：すでに同じアタッチメントが装着済みのため拾えません`;
          } else {
            promptHtml = `${def.name}：装着できる銃がないため拾えません`;
          }
        } else {
          promptHtml = `<kbd class="prompt-key">F</kbd> 拾う：${def.name}${def.stackable ? ' x' + nearDrop.count : ''}`;
        }
      } else if (p.insideHouse) {
        const cp = this.game.world.getChestWorldPos();
        const bp = this.game.world.getBenchWorldPos();
        const bathP = this.game.world.getBathWorldPos();
        const dc = Math.hypot(p.x - cp.x, p.z - cp.z);
        const db = Math.hypot(p.x - bp.x, p.z - bp.z);
        const dbath = Math.hypot(p.x - bathP.x, p.z - bathP.z);
        if (dbath < 2.9 && dbath <= dc && dbath <= db) {
          promptHtml = `<kbd class="prompt-key">E</kbd> お風呂に入る（体の匂いを洗い流し HP+25% 回復）`;
        } else if (db < 3.1 && db <= dc) {
          promptHtml = `<kbd class="prompt-key">E</kbd> クラフト作業台を開く（クラフト・家/城壁強化・武器カスタム）`;
        } else if (dc < 3.1 && dc < db) {
          promptHtml = `<kbd class="prompt-key">E</kbd> 家のチェストを開く（アイテムを出し入れ）`;
        } else {
          promptHtml = `家の中：左チェスト / 奥お風呂 / 右作業台 に近づいて <kbd class="prompt-key">E</kbd>`;
        }
      } else if ((p.y || 0) >= 1.8) {
        promptHtml = `🏰 見張り台 2階（高所射撃ポジション：地上ゾンビの近接攻撃が届かない！）`;
      } else {
        const b = this.game.world.houseBounds;
        if (Math.abs(p.x) < 2.2 && Math.abs(p.z - (b.hd + 1.1)) < 1.8) {
          promptHtml = `<kbd class="prompt-key">E</kbd> 家の中へ入る（チェスト・お風呂・クラフト作業台）`;
        }
      }

      if (promptHtml) {
        this.el.worldPrompt.innerHTML = promptHtml;
        this.el.worldPrompt.classList.remove('hidden');
      } else {
        this.el.worldPrompt.classList.add('hidden');
      }
    }

    hideStationLabels() {
      if (this.el.stationChest) this.el.stationChest.classList.add('hidden');
      if (this.el.stationBench) this.el.stationBench.classList.add('hidden');
      if (this.el.stationBath) this.el.stationBath.classList.add('hidden');
    }

    clearLootLabels() {
      if (this.lootLabelMap) {
        for (const entry of this.lootLabelMap.values()) {
          if (entry.el && entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
        }
        this.lootLabelMap.clear();
      }
      if (this.el.lootLabels) this.el.lootLabels.innerHTML = '';
    }

    updateLootLabels() {
      const wrap = this.el.lootLabels;
      if (!wrap) return;
      const drops = this.game.drops || [];
      const p = this.game.player;
      const cam = this.game.world && this.game.world.camera;
      if (!cam) return;

      // 1) Remove stale labels for drops that were picked up or cleared
      const activeIds = new Set();
      for (let i = 0; i < drops.length; i++) activeIds.add(drops[i].id);
      for (const [id, entry] of this.lootLabelMap.entries()) {
        if (!activeIds.has(id)) {
          if (entry.el && entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
          this.lootLabelMap.delete(id);
        }
      }

      if (drops.length === 0) return;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const tmpV = new THREE.Vector3();
      const visible = [];

      // 2) Project each drop into screen space
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        const def = G.ITEMS[d.itemId];
        if (!def) continue;

        let entry = this.lootLabelMap.get(d.id);
        if (!entry) {
          const el = document.createElement('div');
          const isGear =
            def.category === 'weapon' ||
            def.category === 'tool' ||
            def.category === 'armor' ||
            def.category === 'attachment';
          let cls = 'loot-tag';
          if (isGear) cls += ' cat-gear';
          else if (def.category === 'ammo') cls += ' cat-ammo';
          else if (def.category === 'consumable') cls += ' cat-consumable';
          if (def.rarity === 'legendary') cls += ' rarity-legendary';
          else if (def.rarity === 'epic') cls += ' rarity-epic';
          else if (def.rarity === 'rare') cls += ' rarity-rare';

          el.className = cls;
          el.style.setProperty('--loot-accent', def.color || '#9aa6b2');
          // Compact icon-only visual badge (no text clutter on screen!)
          el.innerHTML = `<span class="loot-ico">${G.getItemIconSVG(d.itemId)}</span>`;
          wrap.appendChild(el);
          entry = { el, count: d.count, baseCls: cls };
          this.lootLabelMap.set(d.id, entry);
        } else if (entry.count !== d.count && def.stackable) {
          entry.count = d.count;
        }

        const dist = Math.hypot(d.x - p.x, d.z - p.z);
        if (dist > 26) {
          entry.el.style.display = 'none';
          continue;
        }

        tmpV.set(d.x, 0.95, d.z).project(cam);
        if (tmpV.z > 1) {
          entry.el.style.display = 'none';
          continue;
        }
        const sx = (tmpV.x * 0.5 + 0.5) * w;
        const sy = (-tmpV.y * 0.5 + 0.5) * h;
        if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) {
          entry.el.style.display = 'none';
          continue;
        }

        const prio =
          def.rarity === 'legendary'
            ? 3
            : def.rarity === 'epic'
              ? 2
              : def.category === 'weapon' || def.category === 'armor' || def.category === 'tool'
                ? 1
                : 0;
        visible.push({ entry, sx, sy, dist, prio, expiring: d.age >= 52.0 });
      }

      // 3) Sort nearest & highest-rarity first, then gently separate overlapping icons
      visible.sort((a, b) => (b.prio !== a.prio ? b.prio - a.prio : a.dist - b.dist));
      const placed = [];
      for (let i = 0; i < visible.length; i++) {
        const item = visible[i];
        let x = item.sx;
        let y = item.sy;
        for (let iter = 0; iter < 4; iter++) {
          let hit = false;
          for (let j = 0; j < placed.length; j++) {
            if (Math.abs(x - placed[j].x) < 28 && Math.abs(y - placed[j].y) < 28) {
              y -= 28;
              hit = true;
              break;
            }
          }
          if (!hit) break;
        }
        placed.push({ x, y });
        const el = item.entry.el;
        el.style.display = 'inline-flex';
        el.style.left = Math.round(x) + 'px';
        el.style.top = Math.round(y) + 'px';
        el.classList.toggle('near', item.dist <= 2.6);
        el.classList.toggle('far', item.dist > 15);
        el.classList.toggle('expiring', !!item.expiring);
      }
    }

    updateStationLabels() {
      const chestEl = this.el.stationChest;
      const benchEl = this.el.stationBench;
      if (!chestEl || !benchEl) return;

      const p = this.game.player;
      const w = this.game.world;
      const showStations = p.insideHouse || w.houseFade > 0.35;
      if (!showStations) {
        this.hideStationLabels();
        return;
      }

      const cp = w.getChestWorldPos();
      const bp = w.getBenchWorldPos();
      const dc = Math.hypot(p.x - cp.x, p.z - cp.z);
      const db = Math.hypot(p.x - bp.x, p.z - bp.z);
      const nearBench = p.insideHouse && db < 3.1 && db <= dc;
      const nearChest = p.insideHouse && dc < 3.1 && dc < db;

      const projectToScreen = (pos, yOffset) => {
        const v = new THREE.Vector3(pos.x, yOffset, pos.z);
        v.project(w.camera);
        if (v.z > 1) return null;
        return {
          x: (v.x * 0.5 + 0.5) * window.innerWidth,
          y: (-v.y * 0.5 + 0.5) * window.innerHeight,
        };
      };

      const cs = projectToScreen(cp, 1.75);
      if (cs) {
        chestEl.classList.remove('hidden');
        chestEl.classList.toggle('active-prompt', nearChest);
        chestEl.style.left = cs.x + 'px';
        chestEl.style.top = cs.y + 'px';
        chestEl.innerHTML = nearChest
          ? `<span class="key-badge">E</span><span class="station-main">チェストを開く</span>`
          : `<span class="station-sub">チェスト</span><span class="key-hint-mini">[E]</span>`;
      } else {
        chestEl.classList.add('hidden');
      }

      const bs = projectToScreen(bp, 1.95);
      if (bs) {
        benchEl.classList.remove('hidden');
        benchEl.classList.toggle('active-prompt', nearBench);
        benchEl.style.left = bs.x + 'px';
        benchEl.style.top = bs.y + 'px';
        benchEl.innerHTML = nearBench
          ? `<span class="key-badge">E</span><span class="station-main">クラフト作業台を開く</span>`
          : `<span class="station-sub">クラフト作業台</span><span class="key-hint-mini">[E]</span>`;
      } else {
        benchEl.classList.add('hidden');
      }

      const bathEl = this.el.stationBath;
      if (bathEl && w.getBathWorldPos) {
        const bathP = w.getBathWorldPos();
        const dbath = Math.hypot(p.x - bathP.x, p.z - bathP.z);
        const nearBath = p.insideHouse && dbath < 2.9 && dbath <= dc && dbath <= db;
        const baths = projectToScreen(bathP, 1.65);
        if (baths) {
          bathEl.classList.remove('hidden');
          bathEl.classList.toggle('active-prompt', nearBath);
          bathEl.style.left = baths.x + 'px';
          bathEl.style.top = baths.y + 'px';
          bathEl.innerHTML = nearBath
            ? `<span class="key-badge">E</span><span class="station-main">お風呂に入る</span>`
            : `<span class="station-sub">🛁 お風呂</span><span class="key-hint-mini">[E]</span>`;
        } else {
          bathEl.classList.add('hidden');
        }
      }
    }

    // ================= MODAL MANAGEMENT =================
    openModal(type) {
      this.el.modal.classList.remove('hidden');
      this.el.reticle.classList.add('hidden');
      this.hideStationLabels();
      document.body.classList.remove('playing-cursor');

      if (type === 'chest') this.activeTab = 'chest';
      else if (type === 'workbench') this.activeTab = 'craft';
      else this.activeTab = 'inventory';

      this.switchTab(this.activeTab);
    }

    closeModal() {
      this.el.modal.classList.add('hidden');
      this.hideTooltip();
      if (this.game.state === 'playing') {
        this.el.reticle.classList.remove('hidden');
        document.body.classList.add('playing-cursor');
      }
      this.renderHotbar();
      this.renderAmmoPanel();
      this.renderStatusHUD();
    }

    switchTab(tab) {
      this.activeTab = tab;
      document.querySelectorAll('.modal-tab').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === tab);
      });
      this.el.paneChest.classList.toggle('hidden', tab !== 'chest');
      this.el.paneCraft.classList.toggle('hidden', tab !== 'craft');
      this.el.paneHouse.classList.toggle('hidden', tab !== 'house');
      this.el.paneCustom.classList.toggle('hidden', tab !== 'custom');
      this.el.paneInfo.classList.toggle('hidden', tab !== 'inventory');

      this.renderModalGrids();
      this.renderActiveTabPane();
    }

    renderActiveTabPane() {
      if (this.activeTab === 'chest') this.renderChestPane();
      else if (this.activeTab === 'craft') this.renderCraftPane();
      else if (this.activeTab === 'house') this.renderHousePane();
      else if (this.activeTab === 'custom') this.renderCustomPane();
      else if (this.activeTab === 'inventory') this.renderInfoPane();
    }

    // --- Render Slot Grids (Equip, Hotbar, 6x5 Bag, House Chest) ---
    renderModalGrids() {
      const inv = this.game.inv;

      // Equip slots
      this.populateSlotEl(this.el.slotEquipHead, 'equip', 'head', inv.equip.head);
      this.populateSlotEl(this.el.slotEquipBody, 'equip', 'body', inv.equip.body);

      // Hotbar grid
      this.el.modalHotbarGrid.innerHTML = '';
      for (let i = 0; i < inv.hotbarSize; i++) {
        const div = document.createElement('div');
        div.className = 'inv-slot' + (i === inv.selectedHotbar ? ' selected-hotbar' : '');
        this.populateSlotEl(div, 'hotbar', i, inv.hotbar[i], i + 1);
        this.el.modalHotbarGrid.appendChild(div);
      }

      // 6x5 Bag grid
      this.el.bagGrid.innerHTML = '';
      for (let i = 0; i < inv.bagSize; i++) {
        const div = document.createElement('div');
        div.className = 'inv-slot';
        this.populateSlotEl(div, 'bag', i, inv.bag[i]);
        this.el.bagGrid.appendChild(div);
      }
    }

    populateSlotEl(slotEl, cont, idx, item, hotbarNum) {
      slotEl.dataset.cont = cont;
      slotEl.dataset.idx = idx;
      slotEl.innerHTML = '';
      slotEl.classList.remove('is-weapon');
      slotEl.draggable = !!item;

      if (hotbarNum) {
        const num = document.createElement('span');
        num.className = 'slot-hotbar-num';
        num.textContent = hotbarNum;
        slotEl.appendChild(num);
      }

      if (item) {
        const def = G.ITEMS[item.id];
        if (!def.stackable) slotEl.classList.add('is-weapon');

        const iconWrap = document.createElement('div');
        iconWrap.className = 'slot-icon';
        iconWrap.innerHTML = G.getItemIconSVG(item.id);
        slotEl.appendChild(iconWrap);

        const lbl = document.createElement('div');
        lbl.className = 'slot-label';
        lbl.textContent = def.name;
        slotEl.appendChild(lbl);

        // Count or ammo or upgrade level indicator
        const cnt = document.createElement('span');
        cnt.className = 'slot-count';
        if (def.weaponType === 'gun') {
          const st = this.game.inv.getWeaponStats(item);
          cnt.textContent = item.upgradeLv > 1 ? `Lv.${item.upgradeLv}` : `${item.ammo}/${st.magSize}`;
        } else if (def.stackable) {
          cnt.textContent = item.count;
        } else if (item.upgradeLv && item.upgradeLv > 1) {
          cnt.textContent = `Lv.${item.upgradeLv}`;
        } else {
          cnt.textContent = '';
        }
        slotEl.appendChild(cnt);

        // Attachment dots on guns
        if (def.weaponType === 'gun' && item.attachments) {
          const dots = document.createElement('div');
          dots.className = 'slot-att-dots';
          Object.values(item.attachments).forEach((aid) => {
            if (aid) {
              const d = document.createElement('span');
              d.className = 'slot-att-dot';
              dots.appendChild(d);
            }
          });
          slotEl.appendChild(dots);
        }
      }

      // Bind interactions cleanly
      slotEl.ondragstart = (e) => {
        if (!item || e.altKey || this.altKeyHeld) {
          e.preventDefault();
          return;
        }
        this.dragSource = { cont, idx };
        e.dataTransfer.effectAllowed = 'move';
        this.hideTooltip();
      };

      slotEl.ondragover = (e) => {
        e.preventDefault();
        slotEl.classList.add('drag-over');
      };

      slotEl.ondragleave = () => {
        slotEl.classList.remove('drag-over');
      };

      slotEl.ondrop = (e) => {
        e.preventDefault();
        slotEl.classList.remove('drag-over');
        if (!this.dragSource) return;
        const fromC = this.dragSource.cont;
        const fromI = this.dragSource.idx;
        const toC = cont;
        const toI = idx;
        this.dragSource = null;

        // Prevent accessing chest if outside house
        if ((fromC === 'chest' || toC === 'chest') && !this.game.player.insideHouse) {
          this.pushNotice('チェストは家の中で操作してください', 'warn');
          return;
        }

        const parsedFromIdx = fromC === 'equip' ? fromI : parseInt(fromI, 10);
        const parsedToIdx = toC === 'equip' ? toI : parseInt(toI, 10);

        const moveRes = this.game.inv.moveSlot(fromC, parsedFromIdx, toC, parsedToIdx);
        if (moveRes) {
          if (moveRes === 'fused') {
            const fusedItem = this.game.inv.getSlot(toC, parsedToIdx);
            const fDef = fusedItem ? G.ITEMS[fusedItem.id] : null;
            G.sound.playLevelUp();
            if (fDef) {
              this.pushNotice(`★ ${fDef.name} を融合強化！ Lv.${fusedItem.upgradeLv} になった！`, 'good');
            }
          } else {
            G.sound.playPickup();
          }
          if (fromC === 'chest' || toC === 'chest') this.game.syncChestToPeers();
          this.game.syncPlayerVisuals();
          this.renderAll();
        }
      };

      // Alt+Click: move to chest while chest is open (otherwise drop onto ground) / Shift+Click quick transfer
      slotEl.onclick = (e) => {
        if (!item) return;
        const realIdx = cont === 'equip' ? idx : parseInt(idx, 10);
        if (e.altKey || this.altKeyHeld) {
          e.preventDefault();
          this.hideTooltip();
          const chestOpen = this.activeTab === 'chest' && this.game.player.insideHouse;
          if (chestOpen && cont !== 'equip') {
            this.moveSlotToChestOrBack(cont, realIdx);
          } else {
            this.game.dropSlotItem(cont, realIdx);
          }
          return;
        }
        if (e.shiftKey) {
          this.handleQuickTransfer(cont, realIdx);
        } else if (cont === 'hotbar') {
          this.game.selectHotbar(parseInt(idx, 10));
          this.renderModalGrids();
        }
      };

      // Right-click: Use consumable / Equip armor / Quick transfer in chest
      slotEl.oncontextmenu = (e) => {
        e.preventDefault();
        if (!item) return;
        const realIdx = cont === 'equip' ? idx : parseInt(idx, 10);
        const def = G.ITEMS[item.id];
        if (def.category === 'consumable') {
          this.game.useConsumable(cont, realIdx);
          return;
        }
        if (def.category === 'armor' && cont !== 'equip') {
          if (this.game.inv.moveSlot(cont, realIdx, 'equip', def.equipSlot)) {
            G.sound.playPickup();
            this.game.syncPlayerVisuals();
            this.renderAll();
          }
          return;
        }
        if (this.activeTab === 'chest' && this.game.player.insideHouse) {
          this.handleQuickTransfer(cont, realIdx);
        }
      };

      // Tooltip
      slotEl.onmouseenter = (e) => {
        if (item) this.showTooltip(item, e.clientX, e.clientY);
      };
      slotEl.onmousemove = (e) => {
        if (item) this.moveTooltip(e.clientX, e.clientY);
      };
      slotEl.onmouseleave = () => this.hideTooltip();
    }

    // Alt+Left-Click while chest is open: Bag/Hotbar -> Chest, Chest -> Hotbar/Bag
    moveSlotToChestOrBack(cont, idx) {
      const item = this.game.inv.getSlot(cont, idx);
      if (!item) return;
      const def = G.ITEMS[item.id];
      if (cont === 'chest') {
        this.handleQuickTransfer(cont, idx);
        return;
      }
      const prevCount = item.count;
      const movedAll = this.game.inv.addToContainer('chest', item);
      if (movedAll) {
        this.game.inv.setSlot(cont, idx, null);
        if (cont === 'hotbar' && idx === this.game.player.reloadingSlot) {
          this.game.player.reloadTimer = 0;
        }
      }
      if (movedAll || item.count < prevCount) {
        G.sound.playPickup();
        this.pushNotice(`${def ? def.name : 'アイテム'} をチェストへ移動しました`, 'loot');
        this.game.syncChestToPeers();
        this.game.syncPlayerVisuals();
        this.renderAll();
      } else {
        this.pushNotice('チェストに空きがありません', 'warn');
      }
    }

    handleQuickTransfer(cont, idx) {
      const item = this.game.inv.getSlot(cont, idx);
      if (!item) return;
      const def = G.ITEMS[item.id];
      if (this.activeTab === 'chest' && this.game.player.insideHouse) {
        if (cont === 'chest') {
          // Chest -> Bag/Hotbar (weapons only enter hotbar 1-6!)
          const added = this.game.inv.addItem(item.id, item.count, def.stackable ? null : item);
          if (added > 0) {
            if (!def.stackable || added >= item.count) {
              this.game.inv.setSlot('chest', idx, null);
            } else {
              item.count -= added;
            }
            G.sound.playPickup();
            this.game.syncChestToPeers();
            this.game.syncPlayerVisuals();
            this.renderAll();
          } else {
            this.pushNotice('インベントリに空きがありません', 'warn');
          }
        } else if (cont === 'bag' || cont === 'hotbar') {
          // Bag/Hotbar -> Chest
          const movedAll = this.game.inv.addToContainer('chest', item);
          if (movedAll) {
            this.game.inv.setSlot(cont, idx, null);
          }
          G.sound.playPickup();
          this.game.syncChestToPeers();
          this.game.syncPlayerVisuals();
          this.renderAll();
        }
      } else if (cont === 'bag') {
        // Quick move bag -> hotbar
        if (this.game.inv.addToContainer('hotbar', item)) {
          this.game.inv.setSlot('bag', idx, null);
          G.sound.playPickup();
          this.game.syncPlayerVisuals();
          this.renderAll();
        }
      } else if (cont === 'hotbar') {
        // Quick move hotbar -> bag
        if (this.game.inv.addToContainer('bag', item)) {
          this.game.inv.setSlot('hotbar', idx, null);
          G.sound.playPickup();
          this.game.syncPlayerVisuals();
          this.renderAll();
        }
      }
    }

    // --- Left Panes ---
    renderChestPane() {
      const inside = this.game.player.insideHouse;
      const chest = this.game.inv.chest;
      this.el.chestCapLabel.textContent = `(${chest.length}マス)`;
      this.el.chestLockedMsg.classList.toggle('hidden', inside);
      this.el.chestGrid.innerHTML = '';
      // Wider chest grid at higher house levels so up to 60 slots fit without any scrollbar
      const chestCols = chest.length > 36 ? 10 : chest.length > 24 ? 8 : 6;
      this.el.chestGrid.className = `item-grid grid-${chestCols}`;

      if (!inside) return;

      for (let i = 0; i < chest.length; i++) {
        const div = document.createElement('div');
        div.className = 'inv-slot';
        this.populateSlotEl(div, 'chest', i, chest[i]);
        this.el.chestGrid.appendChild(div);
      }
    }

    renderCraftPane() {
      const includeChest = this.game.player.insideHouse;
      this.el.craftChestNote.textContent = includeChest
        ? '※ 家の中：チェスト内の素材も自動で消費できます（作成可能なものが上に並びます）'
        : '※ 外でクラフト中（家の中ならチェスト素材も直接消費可能 / [C]で即開閉）';

      // Owned material quick-glance bar (all 10 materials!)
      if (this.el.craftMatBar) {
        const allMats = [
          'wood',
          'stone',
          'scrap',
          'iron_ingot',
          'cloth',
          'duct_tape',
          'gunpowder',
          'electronics',
          'mech_parts',
          'antiseptic',
        ];
        this.el.craftMatBar.innerHTML = allMats
          .map((mid) => {
            const cnt = this.game.inv.countItem(mid, includeChest);
            const mDef = G.ITEMS[mid];
            return `<span class="craft-mat-pill${cnt === 0 ? ' zero' : ''}" title="${mDef.name}">${G.getItemIconSVG(mid)}${mDef.name}:${cnt}</span>`;
          })
          .join('');
      }

      const q = (this.craftSearch || '').toLowerCase();
      let list = G.RECIPES.filter((r) => {
        if (this.craftFilter !== 'all' && r.category !== this.craftFilter) return false;
        const def = G.ITEMS[r.result];
        if (!def) return false;
        if (q) {
          const hay = (def.name + ' ' + def.desc + ' ' + Object.keys(r.cost || {}).map((k) => (G.ITEMS[k] ? G.ITEMS[k].name : '')).join(' ')).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        if (this.craftOnlyAvail && !this.game.inv.hasMaterials(r.cost, includeChest)) return false;
        return true;
      });

      // Sort craftable recipes to the top while preserving logical order within each group!
      const withCraftable = list.map((rec, idx) => ({
        rec,
        idx,
        maxTimes: this.game.inv.getMaxCraftTimes ? this.game.inv.getMaxCraftTimes(rec.cost, includeChest) : (this.game.inv.hasMaterials(rec.cost, includeChest) ? 1 : 0),
      }));
      withCraftable.sort((a, b) => {
        const aOk = a.maxTimes > 0 ? 1 : 0;
        const bOk = b.maxTimes > 0 ? 1 : 0;
        if (bOk !== aOk) return bOk - aOk;
        return a.idx - b.idx;
      });

      this.el.craftList.innerHTML = '';

      if (withCraftable.length === 0) {
        this.el.craftList.innerHTML =
          '<div class="locked-banner">条件に一致するレシピがありません（検索条件や「作成可能のみ」を解除してみてください）</div>';
        return;
      }

      withCraftable.forEach(({ rec, maxTimes }) => {
        const def = G.ITEMS[rec.result];
        const canCraft = maxTimes > 0;
        const allowBatch = !rec.autoPerimeter && def.category !== 'attachment' && !!def.stackable;

        const row = document.createElement('div');
        row.className = 'craft-row ' + (canCraft ? 'can-craft' : 'cannot-craft');

        let costHtml = '';
        for (const [mid, qty] of Object.entries(rec.cost)) {
          const have = this.game.inv.countItem(mid, includeChest);
          const ok = have >= qty ? 'ok' : 'ng';
          costHtml += `<span class="cost-chip ${ok}">${G.ITEMS[mid].name} ${have}/${qty}</span>`;
        }

        const titleSuffix = rec.autoPerimeter
          ? '（家周囲に自動設置）'
          : rec.count > 1
            ? ' ×' + rec.count
            : '';
        const btnLabel = rec.autoPerimeter ? '周囲に設置' : '作成';

        const batchHtml =
          allowBatch && maxTimes >= 2
            ? `<div class="craft-batch-row">
                ${maxTimes >= 5 ? `<button class="voxel-btn voxel-btn-mini btn-craft-5" title="5回まとめて作成">×5</button>` : ''}
                <button class="voxel-btn voxel-btn-mini voxel-btn-amber btn-craft-max" title="作れるだけまとめて作成">MAX(${Math.min(50, maxTimes)})</button>
              </div>`
            : '';

        const rarityCls = def.rarity ? ' rarity-' + def.rarity : '';
        row.innerHTML = `
          <div class="craft-icon">${G.getItemIconSVG(rec.result)}</div>
          <div class="craft-info">
            <div class="craft-name${rarityCls}">${def.name}${titleSuffix}</div>
            <div class="craft-desc">${def.desc}</div>
            <div class="craft-costs">${costHtml}</div>
          </div>
          <div class="craft-btn-col">
            <button class="voxel-btn voxel-btn-mini btn-craft-1 ${canCraft ? 'voxel-btn-green' : ''}" ${canCraft ? '' : 'disabled'}>${btnLabel}</button>
            ${batchHtml}
          </div>
        `;

        row.querySelector('.btn-craft-1').addEventListener('click', () => {
          this.game.craftRecipe(rec.id, 1);
        });
        const btn5 = row.querySelector('.btn-craft-5');
        if (btn5) {
          btn5.addEventListener('click', () => this.game.craftRecipe(rec.id, 5));
        }
        const btnMax = row.querySelector('.btn-craft-max');
        if (btnMax) {
          btnMax.addEventListener('click', () => this.game.craftRecipe(rec.id, Math.min(50, maxTimes)));
        }

        this.el.craftList.appendChild(row);
      });
    }

    renderCostChips(costObj, includeChest) {
      if (!costObj) return '';
      let html = '';
      for (const [mid, qty] of Object.entries(costObj)) {
        const have = this.game.inv.countItem(mid, includeChest);
        const ok = have >= qty ? 'ok' : 'ng';
        html += `<span class="cost-chip ${ok}">${G.ITEMS[mid].name} ${have.toLocaleString()}/${qty.toLocaleString()}</span>`;
      }
      return html;
    }

    renderHousePane() {
      const h = this.game.house;
      const cur = G.HOUSE_LEVELS[h.levelIndex];
      const next = G.HOUSE_LEVELS[h.levelIndex + 1] || null;
      const includeChest = this.game.player.insideHouse;
      const repairCost = { wood: 4, stone: 2 };
      const canRepair = h.hp < h.maxHp && this.game.inv.hasMaterials(repairCost, includeChest);

      let html = `
        <div class="house-repair-all-row">
          <div>
            <strong style="color:#a8f5c0;font-size:12px;">🔧 拠点・周囲の建築物をワンクリック一括修理</strong>
            <div style="font-size:10px;color:#b8d4c2;">傷んだ家・城壁・見張り台・窓壁・タレットをまとめて修復します</div>
          </div>
          <button id="btn-repair-all-base" class="voxel-btn voxel-btn-mini voxel-btn-green">まとめて修理</button>
        </div>
        <div class="house-stat-card">
          <h4>拠点：Lv.${cur.level} / ${G.HOUSE_LEVELS.length}「${cur.name}」</h4>
          <p style="margin:0 0 8px;font-size:11px;color:#cfd8e3;">${cur.desc}</p>
          <p style="margin:0 0 8px;font-size:11px;color:#ffe382;">※ 家の最大耐久値は全レベル共通で <strong>${G.HOUSE_FIXED_MAX_HP.toLocaleString()}</strong> 固定です（周囲の城壁・2階建て見張り台・罠で守り抜こう！）</p>
          <div class="house-stat-grid">
            <div><span>現在の耐久（固定最大）</span><strong>${Math.ceil(h.hp).toLocaleString()} / ${h.maxHp.toLocaleString()}</strong></div>
            <div><span>拠点サイズ</span><strong>${cur.width.toFixed(1)}m × ${cur.depth.toFixed(1)}m</strong></div>
            <div><span>チェスト容量</span><strong>${cur.chestSlots} マス</strong></div>
            <div><span>照明ポール</span><strong>${cur.lightCount} 基</strong></div>
          </div>
          <div class="house-actions-row">
            <button id="btn-repair-house" class="voxel-btn voxel-btn-mini voxel-btn-green" ${canRepair ? '' : 'disabled'}>
              拠点を修理（+25% / 木4・石2）
            </button>
          </div>
      `;

      if (next) {
        const canUp = this.game.inv.hasMaterials(next.cost, includeChest);
        const costHtml = this.renderCostChips(next.cost, includeChest);
        html += `
          <div class="upgrade-subblock">
            <div class="upgrade-next-line">
              次：<strong>Lv.${next.level}「${next.name}」</strong>（サイズ ${next.width.toFixed(1)}×${next.depth.toFixed(1)}m / チェスト ${next.chestSlots}マス / 耐久は6,000固定）
            </div>
            <div class="craft-costs" style="margin-top:6px;">${costHtml}</div>
            <div class="house-actions-row">
              <button id="btn-upgrade-house" class="voxel-btn voxel-btn-mini voxel-btn-primary" ${canUp ? '' : 'disabled'}>
                拠点を Lv.${next.level} へ拡張
              </button>
            </div>
          </div>
        `;
      } else {
        html += `<div class="upgrade-subblock" style="color:#ffe382;">★ 拠点は最大 Lv.${G.HOUSE_LEVELS.length}「${cur.name}」に到達しました！</div>`;
      }
      html += `</div>`;

      // --- Perimeter Castle Wall Upgrade Section (Lv.1 -> Lv.100) ---
      const wLv = this.game.wallLevel || 0;
      const curW = wLv > 0 ? G.WALL_LEVELS[wLv - 1] : null;
      const nextW = wLv < G.WALL_LEVELS.length ? G.WALL_LEVELS[wLv] : null;
      const activeWallCount = this.game.world.structures.filter((s) => s.isPerimeter).length;

      html += `
        <div class="house-stat-card">
          <h4>外周の塀・城壁：${wLv > 0 ? `Lv.${wLv} / 100「${curW.name}」` : '未設置 (Lv.0 / 100)'}</h4>
          <div class="house-stat-grid">
            <div><span>1基の最大耐久</span><strong>${curW ? curW.maxHp.toLocaleString() : '---'}</strong></div>
            <div><span>現在の設置数</span><strong>${activeWallCount} 基（南口は出入口）</strong></div>
          </div>
      `;

      if (curW) {
        const wRepCost = {};
        for (const [k, v] of Object.entries(curW.cost)) {
          wRepCost[k] = Math.max(1, Math.round(v * 0.35));
        }
        const canRepW = this.game.inv.hasMaterials(wRepCost, includeChest);
        html += `
          <div class="house-actions-row">
            <button id="btn-repair-walls" class="voxel-btn voxel-btn-mini voxel-btn-green" ${canRepW ? '' : 'disabled'}>
              外周城壁を全修復・再設置
            </button>
          </div>
        `;
      }

      if (nextW) {
        const canUpW = this.game.inv.hasMaterials(nextW.cost, includeChest);
        const wCostHtml = this.renderCostChips(nextW.cost, includeChest);
        html += `
          <div class="upgrade-subblock">
            <div class="upgrade-next-line">
              次：<strong>Lv.${nextW.level}「${nextW.name}」</strong>（1基耐久 ${nextW.maxHp.toLocaleString()} / 周囲自動設置）
            </div>
            <div class="craft-costs" style="margin-top:6px;">${wCostHtml}</div>
            <div class="house-actions-row">
              <button id="btn-upgrade-wall" class="voxel-btn voxel-btn-mini voxel-btn-primary" ${canUpW ? '' : 'disabled'}>
                城壁を Lv.${nextW.level} へ強化設置 (+1)
              </button>
              <button id="btn-upgrade-wall-5" class="voxel-btn voxel-btn-mini" ${canUpW ? '' : 'disabled'}>
                最大+5まとめ強化
              </button>
            </div>
          </div>
        `;
      } else {
        html += `<div class="upgrade-subblock" style="color:#ffe382;">★ 外周城壁は最大 Lv.100「伝説の白亜黄金城壁」に到達しました！</div>`;
      }
      html += `</div>`;

      this.el.houseUpgradeContent.innerHTML = html;

      const btnRepAll = document.getElementById('btn-repair-all-base');
      if (btnRepAll) btnRepAll.addEventListener('click', () => this.game.repairAllBase());
      const btnRep = document.getElementById('btn-repair-house');
      if (btnRep) btnRep.addEventListener('click', () => this.game.repairHouse());
      const btnUp = document.getElementById('btn-upgrade-house');
      if (btnUp) btnUp.addEventListener('click', () => this.game.upgradeHouse(1));

      const btnRepW = document.getElementById('btn-repair-walls');
      if (btnRepW) btnRepW.addEventListener('click', () => this.game.repairPerimeterWalls());
      const btnUpW = document.getElementById('btn-upgrade-wall');
      if (btnUpW) btnUpW.addEventListener('click', () => this.game.upgradeWall(1));
      const btnUpW5 = document.getElementById('btn-upgrade-wall-5');
      if (btnUpW5) btnUpW5.addEventListener('click', () => this.game.upgradeWall(5));
    }

    renderCustomPane() {
      const inv = this.game.inv;
      const includeChest = this.game.player.insideHouse;
      const itemsToUpgrade = [];

      // 1) Equipped Armor (Head & Body) first!
      if (inv.equip.head) itemsToUpgrade.push({ cont: 'equip', idx: 'head', item: inv.equip.head, locLabel: '装備中・頭部' });
      if (inv.equip.body) itemsToUpgrade.push({ cont: 'equip', idx: 'body', item: inv.equip.body, locLabel: '装備中・胴体' });

      // 2) Weapons, Tools & Armor in Hotbar and Bag
      const collect = (contName, arr) => {
        arr.forEach((it, idx) => {
          if (!it) return;
          const d = G.ITEMS[it.id];
          if (d && (d.category === 'weapon' || d.category === 'tool' || d.category === 'armor')) {
            itemsToUpgrade.push({
              cont: contName,
              idx,
              item: it,
              locLabel: contName === 'hotbar' ? `スロット ${idx + 1}` : 'バッグ',
            });
          }
        });
      };
      collect('hotbar', inv.hotbar);
      collect('bag', inv.bag);

      this.el.customWeaponContent.innerHTML = '';

      const dupCount = inv.countDuplicateEquipment ? inv.countDuplicateEquipment() : 0;
      if (dupCount > 0) {
        const fuseBar = document.createElement('div');
        fuseBar.className = 'fuse-banner';
        fuseBar.innerHTML = `
          <div>
            <strong>ダブった装備が ${dupCount} 個あります</strong>
            <div style="font-size:11px;color:#cfe0d0;">同じ武器・防具・ツールを1つに融合してレベルアップできます（ドラッグで重ねても融合可能）</div>
          </div>
          <button id="btn-fuse-all" class="voxel-btn voxel-btn-amber voxel-btn-mini">まとめて融合強化</button>
        `;
        fuseBar.querySelector('#btn-fuse-all').addEventListener('click', () => {
          const n = inv.fuseAllDuplicates();
          if (n > 0) {
            G.sound.playLevelUp();
            this.game.syncPlayerVisuals();
            this.pushNotice(`★ 重複装備 ${n} 個を融合強化しました！`, 'good');
            this.renderAll();
          }
        });
        this.el.customWeaponContent.appendChild(fuseBar);
      }

      if (itemsToUpgrade.length === 0) {
        this.el.customWeaponContent.innerHTML =
          '<div class="locked-banner">強化できる武器・防具・ツールがありません。</div>';
        return;
      }

      const findAttachmentSlot = (slotKey) => {
        for (const cont of ['bag', 'hotbar']) {
          const arr = inv.getContainer(cont);
          for (let i = 0; i < arr.length; i++) {
            const it = arr[i];
            if (it && G.ITEMS[it.id].category === 'attachment' && G.ITEMS[it.id].attSlot === slotKey) {
              return { cont, idx: i, item: it };
            }
          }
        }
        return null;
      };

      itemsToUpgrade.forEach(({ cont, idx, item, locLabel }) => {
        const def = G.ITEMS[item.id];
        const lv = item.upgradeLv || 1;
        const upCost = G.getEquipmentUpgradeCost(item.id, lv);
        const canUp = upCost && inv.hasMaterials(upCost, includeChest);

        let statsLine = '';
        if (def.weaponType === 'gun') {
          const st = inv.getWeaponStats(item);
          statsLine = `威力:${st.damage.toLocaleString()} / 装弾:${st.magSize} / 射程:${st.range}m / 貫通:${st.pierce}`;
        } else if (def.weaponType === 'melee') {
          const mst = inv.getMeleeStats(item);
          statsLine = `攻撃:${mst.damage.toLocaleString()} / 伐採:${mst.woodPower} / 採掘:${mst.stonePower} / 採取倍率:x${mst.yieldMult}`;
        } else if (def.category === 'armor') {
          const ast = inv.getArmorStats(item);
          statsLine = `ダメージ軽減:${Math.round(ast.defense * 100)}% / 感染耐性:+${Math.round(ast.infectionResist * 100)}% / 最大HP:+${ast.hpBonus.toLocaleString()}`;
        }

        const card = document.createElement('div');
        card.className = 'custom-gun-card';

        let upHtml = '';
        if (upCost) {
          upHtml = `
            <div class="equip-upgrade-bar">
              <div class="craft-costs">${this.renderCostChips(upCost, includeChest)}</div>
              <div class="equip-upgrade-btns">
                <button class="voxel-btn voxel-btn-mini ${canUp ? 'voxel-btn-primary' : ''} btn-eq-up1" ${canUp ? '' : 'disabled'}>強化 +1</button>
                <button class="voxel-btn voxel-btn-mini btn-eq-up5" ${canUp ? '' : 'disabled'}>+5</button>
              </div>
            </div>
          `;
        } else {
          upHtml = `<div class="equip-upgrade-bar" style="color:#ffe382;font-size:11px;">★ 最大 Lv.100 到達！</div>`;
        }

        card.innerHTML = `
          <div class="custom-gun-head">
            <div class="craft-icon">${G.getItemIconSVG(item.id)}</div>
            <div style="flex:1;min-width:0;">
              <div class="craft-name">${def.name} <span class="lv-pill">Lv.${lv}/100</span> <span style="font-size:10px;color:#8c9aa8;">(${locLabel})</span></div>
              <div class="custom-gun-stats">${statsLine}</div>
            </div>
          </div>
          ${upHtml}
          ${def.weaponType === 'gun' ? '<div class="custom-att-grid"></div>' : ''}
        `;

        const btn1 = card.querySelector('.btn-eq-up1');
        if (btn1) btn1.addEventListener('click', () => this.game.upgradeEquipmentSlot(cont, idx, 1));
        const btn5 = card.querySelector('.btn-eq-up5');
        if (btn5) btn5.addEventListener('click', () => this.game.upgradeEquipmentSlot(cont, idx, 5));

        if (def.weaponType === 'gun') {
          const grid = card.querySelector('.custom-att-grid');
          ['optic', 'light', 'mag', 'muzzle'].forEach((slotKey) => {
            const equippedId = item.attachments ? item.attachments[slotKey] : null;
            const avail = findAttachmentSlot(slotKey);
            const cell = document.createElement('div');
            cell.className = 'custom-att-slot' + (equippedId ? ' filled' : '');

            if (equippedId) {
              cell.innerHTML = `
                <span><strong>${ATT_SLOT_NAMES[slotKey]}:</strong> ${G.ITEMS[equippedId].name}</span>
                <button class="voxel-btn voxel-btn-mini">外す</button>
              `;
              cell.querySelector('button').addEventListener('click', () => {
                if (inv.detachFromWeapon(cont, idx, slotKey)) {
                  G.sound.playPickup();
                  this.game.syncPlayerVisuals();
                  this.renderAll();
                } else {
                  this.pushNotice('インベントリに空きがありません', 'warn');
                }
              });
            } else {
              cell.innerHTML = `
                <span style="color:#8c9aa8;"><strong>${ATT_SLOT_NAMES[slotKey]}:</strong> なし</span>
                <button class="voxel-btn voxel-btn-mini ${avail ? 'voxel-btn-green' : ''}" ${avail ? '' : 'disabled'}>
                  ${avail ? '装着' : '未所持'}
                </button>
              `;
              if (avail) {
                cell.querySelector('button').addEventListener('click', () => {
                  if (inv.attachToWeapon(avail.cont, avail.idx, cont, idx)) {
                    G.sound.playBuild();
                    this.game.syncPlayerVisuals();
                    this.renderAll();
                  }
                });
              }
            }
            grid.appendChild(cell);
          });
        }

        this.el.customWeaponContent.appendChild(card);
      });
    }

    renderInfoPane() {
      const mats = [
        'wood',
        'stone',
        'scrap',
        'iron_ingot',
        'cloth',
        'duct_tape',
        'gunpowder',
        'electronics',
        'mech_parts',
        'antiseptic',
      ];
      const includeChest = this.game.player.insideHouse;
      this.el.matSummaryGrid.innerHTML = mats
        .map((id) => {
          const cnt = this.game.inv.countItem(id, includeChest);
          return `
            <div class="mat-summary-item">
              ${G.getItemIconSVG(id)}
              <div>
                <div style="color:#9ba8b5;font-size:10px;">${G.ITEMS[id].name}</div>
                <strong style="font-family:var(--font-mono);">${cnt}</strong>
              </div>
            </div>
          `;
        })
        .join('');
    }

    // --- Tooltip ---
    showTooltip(item, x, y) {
      const def = G.ITEMS[item.id];
      if (!def) return;
      let statsHtml = '';
      if (def.weaponType === 'gun') {
        const st = this.game.inv.getWeaponStats(item);
        statsHtml = `Lv.${st.level} / 威力: ${st.damage.toLocaleString()} / 装弾: ${item.ammo}/${st.magSize} / 射程: ${st.range}m`;
        const equippedAtts = Object.values(item.attachments || {})
          .filter(Boolean)
          .map((aid) => G.ITEMS[aid].name);
        if (equippedAtts.length > 0) {
          statsHtml += `<br/>装着: ${equippedAtts.join(', ')}`;
        }
      } else if (def.weaponType === 'melee') {
        const mst = this.game.inv.getMeleeStats(item);
        statsHtml = `Lv.${mst.level} / 攻撃: ${mst.damage.toLocaleString()} / 伐採: ${mst.woodPower} / 採掘: ${mst.stonePower}`;
      } else if (def.category === 'buildable') {
        if (def.buildType === 'turret') {
          statsHtml = `耐久値: ${def.maxHp} / 威力: ${def.damage} / 連射: ${def.fireRate}秒 / 射程: ${def.range}m / 最大設置: ${def.maxPlaced}基（壁貫通不可）`;
        } else {
          statsHtml = `耐久値: ${def.maxHp}`;
        }
      } else if (def.category === 'armor') {
        const ast = this.game.inv.getArmorStats(item);
        statsHtml = `Lv.${ast.level} / ダメージ軽減: ${Math.round(ast.defense * 100)}% / 感染耐性: +${Math.round(ast.infectionResist * 100)}% / 最大HP +${ast.hpBonus.toLocaleString()}`;
      }

      const lvTitle = !def.stackable && item.upgradeLv > 1 ? ` Lv.${item.upgradeLv}` : '';
      this.el.tooltip.innerHTML = `
        <div class="tt-title">${def.name}${lvTitle}${def.stackable ? ' ×' + item.count : ''}</div>
        <div class="tt-cat">${CAT_LABELS[def.category] || def.category}</div>
        <div class="tt-desc">${def.desc}</div>
        ${statsHtml ? `<div class="tt-stats">${statsHtml}</div>` : ''}
        <div style="margin-top:5px;font-size:10px;color:#8fa0b0;">${
          this.activeTab === 'chest' && this.game.player.insideHouse
            ? '[Alt + 左クリック] チェストへ移動（チェスト内なら手持ちへ）'
            : '[Alt + クリック] 床に捨てる（1分後に消滅）'
        }</div>
      `;
      this.el.tooltip.classList.remove('hidden');
      this.moveTooltip(x, y);
    }

    moveTooltip(x, y) {
      const tw = this.el.tooltip.offsetWidth || 220;
      const th = this.el.tooltip.offsetHeight || 100;
      const left = Math.min(window.innerWidth - tw - 12, x + 14);
      const top = Math.min(window.innerHeight - th - 12, y + 14);
      this.el.tooltip.style.left = left + 'px';
      this.el.tooltip.style.top = top + 'px';
    }

    hideTooltip() {
      this.el.tooltip.classList.add('hidden');
    }
  }

  // Bootstrap when DOM ready
  window.addEventListener('DOMContentLoaded', () => {
    const engine = new G.GameEngine();
    const ui = new UIController(engine);
    engine.ui = ui;
    G.engine = engine;
    G.ui = ui;
  });
})(window.Game);
