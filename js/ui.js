// ============================================================
// VOXEL BARRACK DEFENSE - UI Controller (HUD, Grid D&D, Chest, Craft, House, Custom)
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  const CAT_LABELS = {
    weapon: '武器（スタック不可）',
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
      this.dragSource = null; // { cont, idx }

      // Cache elements
      this.el = {
        titleScreen: document.getElementById('title-screen'),
        callsignInput: document.getElementById('callsign-input'),
        btnStart: document.getElementById('btn-start-game'),
        serverUrlInput: document.getElementById('server-url-input'),
        btnConnectServer: document.getElementById('btn-connect-server'),
        onlineStatusMsg: document.getElementById('online-status-msg'),
        roomListBox: document.getElementById('room-list-box'),
        netStatusBar: document.getElementById('net-status-bar'),
        hud: document.getElementById('hud'),
        reticle: document.getElementById('aim-reticle'),
        dmgVig: document.getElementById('damage-vignette'),

        playerName: document.getElementById('hud-player-name'),
        hpFill: document.getElementById('hud-hp-fill'),
        hpText: document.getElementById('hud-hp-text'),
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
        bossWrap: document.getElementById('hud-boss-wrap'),
        bossName: document.getElementById('hud-boss-name'),
        bossFill: document.getElementById('hud-boss-fill'),

        noticeFeed: document.getElementById('notice-feed'),
        btnMute: document.getElementById('btn-mute'),
        worldPrompt: document.getElementById('world-prompt'),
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
    }

    bindEvents() {
      this.el.btnStart.addEventListener('click', () => {
        this.game.startGame(this.el.callsignInput.value, false);
      });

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

      // Craft category filter
      document.querySelectorAll('.craft-cat').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.craft-cat').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.craftFilter = btn.dataset.cat;
          this.renderCraftPane();
        });
      });

      // Pause & GameOver buttons
      this.el.btnResume.addEventListener('click', () => {
        this.game.state = 'playing';
        this.showPause(false);
      });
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
      if (!this.el.netStatusBar) return;
      if (this.game.net && this.game.net.isOnline()) {
        const count = this.game.net.peers.size + 1;
        const role = this.game.net.isHost() ? 'ホスト' : 'ゲスト';
        this.el.netStatusBar.textContent = `オンライン: 部屋${this.game.net.roomName} (${count}/8 ・ ${role})`;
      } else {
        this.el.netStatusBar.textContent = 'ソロ (ローカル)';
      }
    }

    returnToTitle() {
      if (this.game.net) this.game.net.disconnect();
      this.el.roomListBox.classList.add('hidden');
      this.el.onlineStatusMsg.className = 'online-status-msg';
      this.el.onlineStatusMsg.textContent = 'サーバー未接続時はソロで遊べます。';
      this.el.pauseModal.classList.add('hidden');
      this.el.gameoverModal.classList.add('hidden');
      this.el.modal.classList.add('hidden');
      this.el.hud.classList.add('hidden');
      this.el.reticle.classList.add('hidden');
      document.body.classList.remove('playing-cursor');
      this.el.titleScreen.classList.remove('hidden');
      this.game.state = 'title';
      this.game.world.resetWorld();
    }

    onGameStart() {
      this.el.titleScreen.classList.add('hidden');
      this.el.pauseModal.classList.add('hidden');
      this.el.gameoverModal.classList.add('hidden');
      this.el.modal.classList.add('hidden');
      this.el.hud.classList.remove('hidden');
      this.el.reticle.classList.remove('hidden');
      document.body.classList.add('playing-cursor');
      this.el.noticeFeed.innerHTML = '';
      this.el.playerName.textContent = this.game.playerName;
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
      this.el.resWave.textContent = `Wave ${this.game.wave}`;
      this.el.resKills.textContent = `${this.game.kills} 体`;
      this.el.resHouseLv.textContent = `Lv.${this.game.house.levelIndex + 1}`;
      this.el.resScore.textContent = this.game.score.toLocaleString();
      this.el.gameoverModal.classList.remove('hidden');
      this.el.reticle.classList.add('hidden');
      document.body.classList.remove('playing-cursor');
    }

    updateReticle(x, y) {
      this.el.reticle.style.left = x + 'px';
      this.el.reticle.style.top = y + 'px';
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
      this.el.hpText.textContent = `HP ${Math.ceil(p.hp)}`;
      this.el.kills.textContent = this.game.kills;
      this.el.score.textContent = this.game.score.toLocaleString();

      const head = this.game.inv.equip.head;
      const body = this.game.inv.equip.body;
      this.el.headLabel.textContent = head ? G.ITEMS[head.id].name : '頭部なし';
      this.el.headLabel.classList.toggle('equipped', !!head);
      this.el.bodyLabel.textContent = body ? G.ITEMS[body.id].name : '胴体なし';
      this.el.bodyLabel.classList.toggle('equipped', !!body);
    }

    renderWaveHUD() {
      const h = this.game.house;
      const lvNum = h.levelIndex + 1;
      this.el.houseLv.textContent = `Lv.${lvNum}`;
      this.el.houseHpText.textContent = `${Math.ceil(h.hp)} / ${h.maxHp}`;
      this.el.houseFill.style.width = Math.max(0, (h.hp / h.maxHp) * 100) + '%';
      this.el.houseBarWrap.classList.toggle('hit-flash', h.hitFlash > 0);

      this.el.dayBadge.textContent = this.game.isNight ? '夜' : '昼';
      this.el.dayBadge.classList.toggle('night', this.game.isNight);

      if (this.game.wavePhase === 'prep') {
        const sec = Math.ceil(this.game.prepTimer);
        this.el.waveText.textContent = `ウェーブ ${this.game.wave} まで ${sec}秒（[G]で即開始）`;
      } else {
        const rem = this.game.spawnQueue.length + this.game.zombies.length;
        this.el.waveText.textContent = `ウェーブ ${this.game.wave} ・ 残り ${rem}体`;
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
      this.el.weaponName.textContent = def.name;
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
        this.el.weaponAtts.innerHTML = '<span class="att-tag">[左]設置 [R/右]90°回転</span>';
        this.el.ammoMag.textContent = 'x' + sel.count;
        this.el.ammoSep.textContent = '';
        this.el.ammoRes.textContent = '設置可能';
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

    updateFrameHUD() {
      this.renderWaveHUD();

      // Reload bar
      const p = this.game.player;
      if (p.reloadTimer > 0 && p.reloadMax > 0) {
        this.el.reloadWrap.classList.remove('hidden');
        const pct = ((p.reloadMax - p.reloadTimer) / p.reloadMax) * 100;
        this.el.reloadFill.style.width = pct + '%';
      } else {
        this.el.reloadWrap.classList.add('hidden');
      }

      // Inside house badge
      this.el.insideBadge.classList.toggle('hidden', !p.insideHouse);

      // Context prompt (Drops / Chest / Workbench / Door)
      if (this.game.modalOpen) {
        this.el.worldPrompt.classList.add('hidden');
        return;
      }

      let promptMsg = '';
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

      if (nearDrop) {
        const def = G.ITEMS[nearDrop.itemId];
        promptMsg = `[F] 拾う：${def.name}${def.stackable ? ' x' + nearDrop.count : ''}`;
      } else if (p.insideHouse) {
        const cp = this.game.world.getChestWorldPos();
        const bp = this.game.world.getBenchWorldPos();
        const dc = Math.hypot(p.x - cp.x, p.z - cp.z);
        const db = Math.hypot(p.x - bp.x, p.z - bp.z);
        if (dc < 2.6 && dc <= db) {
          promptMsg = '[E] 家のチェストを開く（アイテムを出し入れ）';
        } else if (db < 2.6) {
          promptMsg = '[E] 作業台を開く（家の強化・クラフト・アタッチメント）';
        } else {
          promptMsg = '家の中：[E] チェスト / [Tab] 作業台・家の強化';
        }
      } else {
        const b = this.game.world.houseBounds;
        if (Math.abs(p.x) < 2.2 && Math.abs(p.z - (b.hd + 1.1)) < 1.7) {
          promptMsg = '南口から歩いて家の中に入れます（室内チェスト・作業台）';
        }
      }

      if (promptMsg) {
        this.el.worldPrompt.textContent = promptMsg;
        this.el.worldPrompt.classList.remove('hidden');
      } else {
        this.el.worldPrompt.classList.add('hidden');
      }
    }

    // ================= MODAL MANAGEMENT =================
    openModal(type) {
      this.el.modal.classList.remove('hidden');
      this.el.reticle.classList.add('hidden');
      document.body.classList.remove('playing-cursor');

      if (type === 'chest') this.activeTab = 'chest';
      else if (type === 'workbench') this.activeTab = 'house';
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

        // Count or ammo indicator
        const cnt = document.createElement('span');
        cnt.className = 'slot-count';
        if (def.weaponType === 'gun') {
          const st = this.game.inv.getWeaponStats(item);
          cnt.textContent = `${item.ammo}/${st.magSize}`;
        } else if (def.stackable) {
          cnt.textContent = item.count;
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
        if (!item) {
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

        if (this.game.inv.moveSlot(fromC, parsedFromIdx, toC, parsedToIdx)) {
          G.sound.playPickup();
          if (fromC === 'chest' || toC === 'chest') this.game.syncChestToPeers();
          this.game.syncPlayerVisuals();
          this.renderAll();
        }
      };

      // Shift+Click quick transfer between Bag/Hotbar and Chest
      slotEl.onclick = (e) => {
        if (!item) return;
        if (e.shiftKey) {
          this.handleQuickTransfer(cont, cont === 'equip' ? idx : parseInt(idx, 10));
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

    handleQuickTransfer(cont, idx) {
      const item = this.game.inv.getSlot(cont, idx);
      if (!item) return;
      if (this.activeTab === 'chest' && this.game.player.insideHouse) {
        if (cont === 'chest') {
          // Chest -> Bag/Hotbar
          const added = this.game.inv.addItem(item.id, item.count, G.ITEMS[item.id].stackable ? null : item);
          if (added > 0) {
            if (!G.ITEMS[item.id].stackable || added >= item.count) {
              this.game.inv.setSlot('chest', idx, null);
            } else {
              item.count -= added;
            }
            G.sound.playPickup();
            this.game.syncChestToPeers();
            this.game.syncPlayerVisuals();
            this.renderAll();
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
        ? '※ 家の中にいるため、チェスト内の素材も自動で消費できます'
        : '※ 家の中に入ると、チェストの素材も直接クラフトに使えます';

      const list = G.RECIPES.filter(
        (r) => this.craftFilter === 'all' || r.category === this.craftFilter
      );
      this.el.craftList.innerHTML = '';

      list.forEach((rec) => {
        const def = G.ITEMS[rec.result];
        const canCraft = this.game.inv.hasMaterials(rec.cost, includeChest);

        const row = document.createElement('div');
        row.className = 'craft-row';

        let costHtml = '';
        for (const [mid, qty] of Object.entries(rec.cost)) {
          const have = this.game.inv.countItem(mid, includeChest);
          const ok = have >= qty ? 'ok' : 'ng';
          costHtml += `<span class="cost-chip ${ok}">${G.ITEMS[mid].name} ${have}/${qty}</span>`;
        }

        row.innerHTML = `
          <div class="craft-icon">${G.getItemIconSVG(rec.result)}</div>
          <div class="craft-info">
            <div class="craft-name">${def.name}${rec.count > 1 ? ' ×' + rec.count : ''}</div>
            <div class="craft-desc">${def.desc}</div>
            <div class="craft-costs">${costHtml}</div>
          </div>
          <button class="voxel-btn voxel-btn-mini ${canCraft ? 'voxel-btn-green' : ''}" ${canCraft ? '' : 'disabled'}>作成</button>
        `;

        row.querySelector('button').addEventListener('click', () => {
          this.game.craftRecipe(rec.id);
        });

        this.el.craftList.appendChild(row);
      });
    }

    renderHousePane() {
      const h = this.game.house;
      const cur = G.HOUSE_LEVELS[h.levelIndex];
      const next = G.HOUSE_LEVELS[h.levelIndex + 1] || null;
      const includeChest = this.game.player.insideHouse;
      const repairCost = { wood: 4, stone: 2 };
      const canRepair = h.hp < h.maxHp && this.game.inv.hasMaterials(repairCost, includeChest);

      let html = `
        <div class="house-stat-card">
          <h4>現在：Lv.${cur.level}「${cur.name}」</h4>
          <div class="house-stat-grid">
            <div><span>現在の耐久</span><strong>${Math.ceil(h.hp)} / ${h.maxHp}</strong></div>
            <div><span>家のサイズ</span><strong>${cur.width.toFixed(1)}m × ${cur.depth.toFixed(1)}m</strong></div>
            <div><span>チェスト容量</span><strong>${cur.chestSlots} マス</strong></div>
            <div><span>拠点ライト</span><strong>${cur.lightCount} 基</strong></div>
          </div>
          <div class="house-actions-row">
            <button id="btn-repair-house" class="voxel-btn voxel-btn-green" ${canRepair ? '' : 'disabled'}>
              家を修理（耐久+25% / 木材4・石材2）
            </button>
          </div>
        </div>
      `;

      if (next) {
        const canUp = this.game.inv.hasMaterials(next.cost, includeChest);
        let costHtml = '';
        for (const [mid, qty] of Object.entries(next.cost)) {
          const have = this.game.inv.countItem(mid, includeChest);
          const ok = have >= qty ? 'ok' : 'ng';
          costHtml += `<span class="cost-chip ${ok}">${G.ITEMS[mid].name} ${have}/${qty}</span>`;
        }

        html += `
          <div class="house-stat-card">
            <h4>次のレベル：Lv.${next.level}「${next.name}」</h4>
            <p style="margin:0 0 8px;font-size:12px;color:#cfd8e3;">${next.desc}</p>
            <div class="house-stat-grid">
              <div><span>最大耐久</span><strong>${cur.maxHp} → ${next.maxHp}</strong></div>
              <div><span>家のサイズ</span><strong>拡大 (${next.width.toFixed(1)}m×${next.depth.toFixed(1)}m)</strong></div>
              <div><span>チェスト容量</span><strong>${cur.chestSlots} → ${next.chestSlots} マス</strong></div>
              <div><span>照明ポール</span><strong>${cur.lightCount} → ${next.lightCount} 基</strong></div>
            </div>
            <div class="craft-costs" style="margin-top:10px;">${costHtml}</div>
            <div class="house-actions-row">
              <button id="btn-upgrade-house" class="voxel-btn voxel-btn-primary" ${canUp ? '' : 'disabled'}>
                Lv.${next.level} にレベルアップ！
              </button>
            </div>
          </div>
        `;
      } else {
        html += `
          <div class="house-stat-card">
            <h4>最大レベル到達！</h4>
            <p style="margin:0;font-size:12px;color:#a8f0b8;">家は最大規模の最終防衛要塞まで強化されています。</p>
          </div>
        `;
      }

      this.el.houseUpgradeContent.innerHTML = html;

      const btnRep = document.getElementById('btn-repair-house');
      if (btnRep) btnRep.addEventListener('click', () => this.game.repairHouse());
      const btnUp = document.getElementById('btn-upgrade-house');
      if (btnUp) btnUp.addEventListener('click', () => this.game.upgradeHouse());
    }

    renderCustomPane() {
      const inv = this.game.inv;
      // Collect all guns in hotbar & bag
      const guns = [];
      inv.hotbar.forEach((it, idx) => {
        if (it && G.ITEMS[it.id].weaponType === 'gun') guns.push({ cont: 'hotbar', idx, item: it });
      });
      inv.bag.forEach((it, idx) => {
        if (it && G.ITEMS[it.id].weaponType === 'gun') guns.push({ cont: 'bag', idx, item: it });
      });

      this.el.customWeaponContent.innerHTML = '';

      if (guns.length === 0) {
        this.el.customWeaponContent.innerHTML =
          '<div class="locked-banner">インベントリに銃がありません。</div>';
        return;
      }

      // Find available attachments in player inventory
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

      guns.forEach(({ cont, idx, item }) => {
        const def = G.ITEMS[item.id];
        const st = inv.getWeaponStats(item);
        const card = document.createElement('div');
        card.className = 'custom-gun-card';

        card.innerHTML = `
          <div class="custom-gun-head">
            <div class="craft-icon">${G.getItemIconSVG(item.id)}</div>
            <div>
              <div class="craft-name">${def.name} ${cont === 'hotbar' ? `(スロット ${idx + 1})` : '(バッグ)'}</div>
              <div class="custom-gun-stats">威力:${st.damage} / 装弾:${st.magSize} / 射程:${st.range}m / 精度:${Math.round((1 - st.spread) * 100)}%</div>
            </div>
          </div>
          <div class="custom-att-grid"></div>
        `;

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

        this.el.customWeaponContent.appendChild(card);
      });
    }

    renderInfoPane() {
      const mats = ['wood', 'stone', 'scrap', 'electronics', 'gunpowder'];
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
        statsHtml = `威力: ${st.damage} / 装弾: ${item.ammo}/${st.magSize} / 射程: ${st.range}m`;
        const equippedAtts = Object.values(item.attachments || {})
          .filter(Boolean)
          .map((aid) => G.ITEMS[aid].name);
        if (equippedAtts.length > 0) {
          statsHtml += `<br/>装着: ${equippedAtts.join(', ')}`;
        }
      } else if (def.category === 'tool') {
        statsHtml = `木伐採力: ${def.woodPower} / 岩採掘力: ${def.stonePower} / 攻撃: ${def.damage}`;
      } else if (def.category === 'buildable') {
        statsHtml = `耐久値: ${def.maxHp}`;
      } else if (def.category === 'armor') {
        statsHtml = `ダメージ軽減: ${Math.round(def.defense * 100)}%`;
      }

      this.el.tooltip.innerHTML = `
        <div class="tt-title">${def.name}${def.stackable ? ' ×' + item.count : ''}</div>
        <div class="tt-cat">${CAT_LABELS[def.category] || def.category}</div>
        <div class="tt-desc">${def.desc}</div>
        ${statsHtml ? `<div class="tt-stats">${statsHtml}</div>` : ''}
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
