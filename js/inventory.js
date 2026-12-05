// ============================================================
// VOXEL BARRACK DEFENSE - Grid Inventory, Equipment & House Chest
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  function createItemInstance(itemId, count) {
    const def = G.ITEMS[itemId];
    if (!def) return null;
    const isStackable = !!def.stackable;
    const maxStack = isStackable ? (def.maxStack || 64) : 1;
    const inst = {
      id: itemId,
      count: isStackable ? Math.min(maxStack, Math.max(1, count || 1)) : 1,
    };
    if (def.weaponType === 'gun') {
      inst.ammo = def.magSize;
      inst.upgradeLv = 1;
      inst.attachments = {
        optic: null,
        light: null,
        mag: null,
        muzzle: null,
      };
    } else if (def.category === 'weapon' || def.category === 'tool' || def.category === 'armor') {
      inst.upgradeLv = 1;
    }
    return inst;
  }

  class InventorySystem {
    constructor() {
      this.hotbarSize = 6;
      this.bagSize = 30; // 6x5 grid matching video
      this.hotbar = new Array(this.hotbarSize).fill(null);
      this.bag = new Array(this.bagSize).fill(null);
      this.equip = {
        head: null,
        body: null,
      };
      this.chest = new Array(G.HOUSE_LEVELS[0].chestSlots).fill(null);
      this.selectedHotbar = 0;
    }

    reset() {
      this.hotbar = new Array(this.hotbarSize).fill(null);
      this.bag = new Array(this.bagSize).fill(null);
      this.equip = { head: null, body: null };
      this.chest = new Array(G.HOUSE_LEVELS[0].chestSlots).fill(null);
      this.selectedHotbar = 0;

      // Starting loadout: Handgun, Knife, Medkit, starting ammo
      this.hotbar[0] = createItemInstance('handgun', 1);
      this.hotbar[1] = createItemInstance('knife', 1);
      this.hotbar[2] = createItemInstance('medkit', 2);
      this.addItem('ammo_9mm', 48);
      this.addItem('wood', 6);
    }

    expandChest(newSize) {
      if (newSize <= this.chest.length) return;
      while (this.chest.length < newSize) {
        this.chest.push(null);
      }
    }

    getContainer(name) {
      if (name === 'hotbar') return this.hotbar;
      if (name === 'bag') return this.bag;
      if (name === 'chest') return this.chest;
      return null;
    }

    getSlot(containerName, index) {
      if (containerName === 'equip') return this.equip[index] || null;
      const arr = this.getContainer(containerName);
      if (!arr || index < 0 || index >= arr.length) return null;
      return arr[index];
    }

    setSlot(containerName, index, item) {
      if (containerName === 'equip') {
        this.equip[index] = item;
        return;
      }
      const arr = this.getContainer(containerName);
      if (!arr || index < 0 || index >= arr.length) return;
      arr[index] = item;
    }

    getSelectedItem() {
      return this.hotbar[this.selectedHotbar] || null;
    }

    hasEmptyHotbarSlot() {
      return this.hotbar.some((s) => s === null);
    }

    // Weapon stats with attachments & upgradeLv (Lv.1 -> Lv.100) applied!
    getWeaponStats(inst) {
      if (!inst) return null;
      const def = G.ITEMS[inst.id];
      if (!def || def.weaponType !== 'gun') return null;
      const lv = Math.max(1, inst.upgradeLv || 1);
      const att = inst.attachments || {};

      // Powerful smooth damage curve so upgraded guns match high-wave zombies & bosses!
      const dmgMult = 1 + (lv - 1) * 0.22 + Math.pow(lv - 1, 1.62) * 0.065;
      let damage = Math.round(def.damage * dmgMult);
      let spread = def.spread / (1 + Math.min(0.65, (lv - 1) * 0.008));
      let range = +(def.range + Math.min(20, (lv - 1) * 0.22)).toFixed(1);
      let magSize = Math.round(def.magSize * (1 + Math.floor((lv - 1) / 4) * 0.10));
      let fireRate = +(def.fireRate / (1 + Math.min(0.6, (lv - 1) * 0.008))).toFixed(3);
      let reloadTime = +(def.reloadTime / (1 + Math.min(1.2, (lv - 1) * 0.015))).toFixed(2);
      let pierce = (def.pierce || 1) + (lv >= 30 ? 1 : 0) + (lv >= 65 ? 1 : 0);
      let hasLight = false;

      if (att.optic && G.ITEMS[att.optic]) {
        spread *= G.ITEMS[att.optic].spreadMult || 1;
        range = +(range + (G.ITEMS[att.optic].rangeAdd || 0)).toFixed(1);
      }
      if (att.light && G.ITEMS[att.light]) {
        hasLight = !!G.ITEMS[att.light].lightBonus;
      }
      if (att.mag && G.ITEMS[att.mag]) {
        magSize = Math.round(magSize * (G.ITEMS[att.mag].magMult || 1));
      }
      let noiseMult = 1.0;
      let suppressed = false;
      if (att.muzzle && G.ITEMS[att.muzzle]) {
        const mDef = G.ITEMS[att.muzzle];
        if (mDef.damageMult) damage = Math.round(damage * mDef.damageMult);
        if (mDef.spreadMult) spread *= mDef.spreadMult;
        if (mDef.noiseMult) {
          noiseMult *= mDef.noiseMult;
          suppressed = true;
        }
      }

      const defaultNoise =
        def.id === 'crossbow'
          ? 4.5
          : def.special === 'rocket'
            ? 38
            : def.special === 'grenade'
              ? 34
              : def.id === 'shotgun' || def.id === 'lmg' || def.id === 'railgun'
                ? 28
                : def.id === 'rifle' || def.id === 'marksman'
                  ? 24
                  : def.id === 'smg'
                    ? 19
                    : 16;
      const noiseRange = +(Math.max(3.5, (def.noiseRange || defaultNoise) * noiseMult)).toFixed(1);

      return {
        level: lv,
        damage,
        burnDps: def.burnDps ? Math.round(def.burnDps * dmgMult) : 0,
        special: def.special || null,
        blastRadius: def.blastRadius || 0,
        rarity: def.rarity || 'common',
        spread,
        range,
        magSize,
        fireRate,
        reloadTime,
        pellets: def.pellets || 1,
        pierce,
        auto: !!def.auto,
        ammoType: def.ammoType,
        hasLight,
        noiseRange,
        suppressed,
      };
    }

    // Melee & Gathering Tool stats (Lv.1 -> Lv.100)
    getMeleeStats(inst) {
      if (!inst) return null;
      const def = G.ITEMS[inst.id];
      if (!def || def.weaponType !== 'melee') return null;
      const lv = Math.max(1, inst.upgradeLv || 1);
      const dmgMult = 1 + (lv - 1) * 0.24 + Math.pow(lv - 1, 1.58) * 0.06;
      const gatherMult = 1 + (lv - 1) * 0.16;
      return {
        level: lv,
        damage: Math.round(def.damage * dmgMult),
        fireRate: +(def.fireRate / (1 + Math.min(0.55, (lv - 1) * 0.007))).toFixed(3),
        range: +(def.range + Math.min(1.4, (lv - 1) * 0.02)).toFixed(2),
        woodPower: +((def.woodPower || 1) * gatherMult).toFixed(1),
        stonePower: +((def.stonePower || 1) * gatherMult).toFixed(1),
        yieldMult: +(1 + (lv - 1) * 0.18).toFixed(2),
      };
    }

    // Armor stats (Defense scaling + Infection Resistance + huge Max HP bonus for Lv.1 -> Lv.100!)
    getArmorStats(inst) {
      if (!inst) return null;
      const def = G.ITEMS[inst.id];
      if (!def || def.category !== 'armor') return null;
      const lv = Math.max(1, inst.upgradeLv || 1);
      const baseDef = def.defense || 0.15;
      // Smoothly approaches up to ~0.44 per armor piece (up to 86% combined with both slots)
      const defense = Math.min(0.44, baseDef + (1 - baseDef) * (1 - Math.exp(-(lv - 1) * 0.022)) * 0.36);
      const hpBonus = (def.hpBonusBase || 0) + Math.round((lv - 1) * 18 + Math.pow(lv - 1, 1.42) * 3.8);
      // Infection resistance per armor piece: Lv.1 (~15-22%) -> Lv.100 (~44%)
      const baseRes = Math.min(0.24, baseDef * 0.9);
      const infectionResist = Math.min(0.45, baseRes + (0.45 - baseRes) * (1 - Math.exp(-(lv - 1) * 0.028)));
      return {
        level: lv,
        defense,
        hpBonus,
        infectionResist,
      };
    }

    upgradeEquipment(cont, idx, includeChest, maxSteps) {
      const item = this.getSlot(cont, idx);
      if (!item) return 0;
      const def = G.ITEMS[item.id];
      if (!def || (def.category !== 'weapon' && def.category !== 'tool' && def.category !== 'armor')) {
        return 0;
      }
      const steps = Math.max(1, maxSteps || 1);
      let gained = 0;
      for (let s = 0; s < steps; s++) {
        const curLv = item.upgradeLv || 1;
        if (curLv >= G.MAX_UPGRADE_LEVEL) break;
        const cost = G.getEquipmentUpgradeCost(item.id, curLv);
        if (!cost || !this.hasMaterials(cost, includeChest)) break;
        this.consumeMaterials(cost, includeChest);
        item.upgradeLv = curLv + 1;
        gained++;
      }
      if (gained > 0 && def.weaponType === 'gun') {
        const st = this.getWeaponStats(item);
        item.ammo = st.magSize; // Top up magazine on upgrade!
      }
      return gained;
    }

    // Add item into player inventory (hotbar + bag) respecting strict stacking rules
    addItem(itemId, count, existingInstance) {
      const def = G.ITEMS[itemId];
      if (!def) return 0;

      // Non-stackable items (weapons, tools, armor): 1 per slot, never stack!
      if (!def.stackable) {
        let added = 0;
        const total = existingInstance ? 1 : (count || 1);
        const preferred =
          def.category === 'weapon' || def.category === 'tool'
            ? [this.hotbar, this.bag]
            : [this.bag, this.hotbar];

        for (let n = 0; n < total; n++) {
          let placed = false;
          for (const arr of preferred) {
            const idx = arr.findIndex((s) => s === null);
            if (idx !== -1) {
              arr[idx] = existingInstance && n === 0
                ? existingInstance
                : createItemInstance(itemId, 1);
              added++;
              placed = true;
              break;
            }
          }
          if (!placed) break;
        }
        return added;
      }

      // Stackable items: fill existing matching stacks first, then empty slots
      let remaining = count || 1;
      const maxStack = def.maxStack || 64;
      const order = def.category === 'buildable' || def.category === 'consumable'
        ? [this.hotbar, this.bag]
        : [this.bag, this.hotbar];

      // 1) Top up existing stacks across both hotbar and bag
      for (const arr of [this.hotbar, this.bag]) {
        for (let i = 0; i < arr.length && remaining > 0; i++) {
          const slot = arr[i];
          if (slot && slot.id === itemId && slot.count < maxStack) {
            const space = maxStack - slot.count;
            const add = Math.min(space, remaining);
            slot.count += add;
            remaining -= add;
          }
        }
      }

      // 2) Put remainder in empty slots
      for (const arr of order) {
        for (let i = 0; i < arr.length && remaining > 0; i++) {
          if (arr[i] === null) {
            const add = Math.min(maxStack, remaining);
            arr[i] = createItemInstance(itemId, add);
            remaining -= add;
          }
        }
      }

      return (count || 1) - remaining;
    }

    // Add item into a specific container (used for Shift-click transfer)
    addToContainer(containerName, itemInst) {
      if (!itemInst) return false;
      const arr = this.getContainer(containerName);
      if (!arr) return false;
      const def = G.ITEMS[itemInst.id];
      if (!def) return false;

      if (!def.stackable) {
        const emptyIdx = arr.findIndex((s) => s === null);
        if (emptyIdx === -1) return false;
        arr[emptyIdx] = itemInst;
        return true;
      }

      const maxStack = def.maxStack || 64;
      let remaining = itemInst.count;

      for (let i = 0; i < arr.length && remaining > 0; i++) {
        const s = arr[i];
        if (s && s.id === itemInst.id && s.count < maxStack) {
          const add = Math.min(maxStack - s.count, remaining);
          s.count += add;
          remaining -= add;
        }
      }
      for (let i = 0; i < arr.length && remaining > 0; i++) {
        if (arr[i] === null) {
          const add = Math.min(maxStack, remaining);
          arr[i] = createItemInstance(itemInst.id, add);
          remaining -= add;
        }
      }

      itemInst.count = remaining;
      return remaining === 0;
    }

    // Move / swap / stack / attach between two slots
    moveSlot(fromCont, fromIdx, toCont, toIdx) {
      if (fromCont === toCont && fromIdx === toIdx) return false;
      const src = this.getSlot(fromCont, fromIdx);
      if (!src) return false;
      const dst = this.getSlot(toCont, toIdx);
      const srcDef = G.ITEMS[src.id];
      const dstDef = dst ? G.ITEMS[dst.id] : null;

      // Equip slot validation
      if (toCont === 'equip') {
        if (srcDef.category !== 'armor' || srcDef.equipSlot !== toIdx) return false;
      }
      if (fromCont === 'equip' && dst) {
        if (dstDef.category !== 'armor' || dstDef.equipSlot !== fromIdx) return false;
      }

      // Dropping an attachment onto a gun -> attach it!
      if (
        srcDef.category === 'attachment' &&
        dst &&
        dstDef &&
        dstDef.weaponType === 'gun'
      ) {
        return this.attachToWeapon(fromCont, fromIdx, toCont, toIdx);
      }

      // Empty destination -> move
      if (!dst) {
        this.setSlot(toCont, toIdx, src);
        this.setSlot(fromCont, fromIdx, null);
        return true;
      }

      // Same stackable item -> merge stacks
      if (src.id === dst.id && srcDef.stackable && dstDef.stackable) {
        const maxStack = dstDef.maxStack || 64;
        const space = maxStack - dst.count;
        if (space > 0) {
          const moveCount = Math.min(space, src.count);
          dst.count += moveCount;
          src.count -= moveCount;
          if (src.count <= 0) {
            this.setSlot(fromCont, fromIdx, null);
          }
          return true;
        }
      }

      // Same non-stackable equipment (weapon / tool / armor) -> FUSE into 1 stronger item!
      if (
        src.id === dst.id &&
        !srcDef.stackable &&
        (srcDef.category === 'weapon' || srcDef.category === 'tool' || srcDef.category === 'armor')
      ) {
        const maxLv = G.MAX_UPGRADE_LEVEL || 100;
        const dstLv = dst.upgradeLv || 1;
        const srcLv = src.upgradeLv || 1;
        if (dstLv < maxLv) {
          dst.upgradeLv = Math.min(maxLv, dstLv + Math.max(1, srcLv));
          // Preserve any attachments on consumed gun
          if (src.attachments) {
            Object.values(src.attachments).forEach((aid) => {
              if (aid) this.addItem(aid, 1);
            });
          }
          if (dstDef.weaponType === 'gun') {
            dst.ammo = this.getWeaponStats(dst).magSize;
          }
          this.setSlot(fromCont, fromIdx, null);
          return 'fused';
        }
      }

      // Otherwise swap
      this.setSlot(toCont, toIdx, src);
      this.setSlot(fromCont, fromIdx, dst);
      return true;
    }

    // Find the strongest owned copy of an equipment item that can still be fused (< Lv.100)
    findFusionTarget(itemId) {
      const def = G.ITEMS[itemId];
      if (!def || def.stackable) return null;
      if (def.category !== 'weapon' && def.category !== 'tool' && def.category !== 'armor') return null;
      const maxLv = G.MAX_UPGRADE_LEVEL || 100;
      let best = null;
      const check = (it) => {
        if (!it || it.id !== itemId) return;
        const lv = it.upgradeLv || 1;
        if (lv >= maxLv) return;
        if (!best || lv > (best.upgradeLv || 1)) best = it;
      };
      check(this.equip.head);
      check(this.equip.body);
      for (const it of this.hotbar) check(it);
      for (const it of this.bag) check(it);
      return best;
    }

    // Relocate any legacy weapons found inside 6x5 bag (from older saves) into hotbar or house chest
    relocateBagWeapons() {
      for (let i = 0; i < this.bag.length; i++) {
        const it = this.bag[i];
        if (!it) continue;
        const def = G.ITEMS[it.id];
        if (!def || def.category !== 'weapon') continue;

        // 1) Fuse if player already holds same weapon in hotbar
        const fuseTarget = this.findFusionTarget(it.id);
        if (fuseTarget && fuseTarget !== it) {
          const maxLv = G.MAX_UPGRADE_LEVEL || 100;
          fuseTarget.upgradeLv = Math.min(maxLv, (fuseTarget.upgradeLv || 1) + Math.max(1, it.upgradeLv || 1));
          if (it.attachments) {
            Object.values(it.attachments).forEach((aid) => {
              if (aid) this.addItem(aid, 1);
            });
          }
          if (def.weaponType === 'gun') {
            fuseTarget.ammo = this.getWeaponStats(fuseTarget).magSize;
          }
          this.bag[i] = null;
          continue;
        }

        // 2) Move to empty hotbar slot (1-6)
        const hbIdx = this.hotbar.findIndex((s) => s === null);
        if (hbIdx !== -1) {
          this.hotbar[hbIdx] = it;
          this.bag[i] = null;
          continue;
        }

        // 3) Store safely in house chest
        let chIdx = this.chest.findIndex((s) => s === null);
        if (chIdx === -1) {
          this.chest.push(null);
          chIdx = this.chest.length - 1;
        }
        this.chest[chIdx] = it;
        this.bag[i] = null;
      }
    }

    // Auto-fuse a picked-up duplicate equipment into the player's existing one!
    fuseDroppedEquipment(itemId, savedInstance) {
      const target = this.findFusionTarget(itemId);
      if (!target) return null;
      const maxLv = G.MAX_UPGRADE_LEVEL || 100;
      const gainLv = savedInstance && savedInstance.upgradeLv ? Math.max(1, savedInstance.upgradeLv) : 1;
      target.upgradeLv = Math.min(maxLv, (target.upgradeLv || 1) + gainLv);
      if (savedInstance && savedInstance.attachments) {
        Object.values(savedInstance.attachments).forEach((aid) => {
          if (aid) this.addItem(aid, 1);
        });
      }
      const def = G.ITEMS[itemId];
      if (def && def.weaponType === 'gun') {
        target.ammo = this.getWeaponStats(target).magSize;
      }
      return { fused: true, newLv: target.upgradeLv, item: target };
    }

    // Count & batch-fuse all duplicate weapons/tools/armor in equip + hotbar + bag
    countDuplicateEquipment() {
      const seen = new Set();
      let dupes = 0;
      const scan = (it) => {
        if (!it) return;
        const def = G.ITEMS[it.id];
        if (!def || def.stackable) return;
        if (def.category !== 'weapon' && def.category !== 'tool' && def.category !== 'armor') return;
        if (seen.has(it.id)) dupes++;
        else seen.add(it.id);
      };
      scan(this.equip.head);
      scan(this.equip.body);
      for (const it of this.hotbar) scan(it);
      for (const it of this.bag) scan(it);
      return dupes;
    }

    fuseAllDuplicates() {
      const maxLv = G.MAX_UPGRADE_LEVEL || 100;
      const primaryById = new Map();
      let fusedCount = 0;

      // Priority order for keeping primary item: equip -> hotbar -> bag (highest upgradeLv wins)
      const slots = [];
      if (this.equip.head) slots.push({ cont: 'equip', idx: 'head', item: this.equip.head });
      if (this.equip.body) slots.push({ cont: 'equip', idx: 'body', item: this.equip.body });
      this.hotbar.forEach((it, i) => { if (it) slots.push({ cont: 'hotbar', idx: i, item: it }); });
      this.bag.forEach((it, i) => { if (it) slots.push({ cont: 'bag', idx: i, item: it }); });

      for (const s of slots) {
        const def = G.ITEMS[s.item.id];
        if (!def || def.stackable) continue;
        if (def.category !== 'weapon' && def.category !== 'tool' && def.category !== 'armor') continue;

        const existing = primaryById.get(s.item.id);
        if (!existing) {
          primaryById.set(s.item.id, s);
        } else {
          // Fuse into whichever has higher level (keep earlier slot as primary)
          const curLv = existing.item.upgradeLv || 1;
          const addLv = Math.max(1, s.item.upgradeLv || 1);
          if (curLv < maxLv) {
            existing.item.upgradeLv = Math.min(maxLv, curLv + addLv);
            if (s.item.attachments) {
              Object.values(s.item.attachments).forEach((aid) => {
                if (aid) this.addItem(aid, 1);
              });
            }
            if (def.weaponType === 'gun') {
              existing.item.ammo = this.getWeaponStats(existing.item).magSize;
            }
            this.setSlot(s.cont, s.idx, null);
            fusedCount++;
          }
        }
      }
      return fusedCount;
    }

    // Check whether a dropped/crafted attachment can be auto-equipped onto any owned gun (hotbar 1-6 first, then bag)
    checkAttachmentAutoEquip(attItemId) {
      const attDef = G.ITEMS[attItemId];
      if (!attDef || attDef.category !== 'attachment' || !attDef.attSlot) {
        return { status: 'invalid' };
      }
      const slotKey = attDef.attSlot;

      // Priority: currently selected hotbar slot -> hotbar 1..6 -> bag
      const targets = [];
      if (this.selectedHotbar >= 0 && this.selectedHotbar < this.hotbarSize) {
        targets.push({ cont: 'hotbar', idx: this.selectedHotbar, it: this.hotbar[this.selectedHotbar] });
      }
      for (let i = 0; i < this.hotbarSize; i++) {
        if (i !== this.selectedHotbar) targets.push({ cont: 'hotbar', idx: i, it: this.hotbar[i] });
      }
      for (let i = 0; i < this.bagSize; i++) {
        targets.push({ cont: 'bag', idx: i, it: this.bag[i] });
      }

      let gunCount = 0;
      for (const t of targets) {
        const it = t.it;
        if (!it) continue;
        const gDef = G.ITEMS[it.id];
        if (!gDef || gDef.weaponType !== 'gun') continue;
        gunCount++;
        const curAtt = it.attachments ? it.attachments[slotKey] : null;
        if (!curAtt || curAtt !== attItemId) {
          return { status: 'can_equip', gun: it, slotIdx: t.idx, gunName: gDef.name };
        }
      }

      if (gunCount === 0) return { status: 'no_gun' };
      return { status: 'already_equipped' };
    }

    // Automatically attach a picked-up attachment directly onto a gun in hotbar (1-6)
    autoEquipAttachment(attItemId) {
      const check = this.checkAttachmentAutoEquip(attItemId);
      if (check.status !== 'can_equip') return check;

      const attDef = G.ITEMS[attItemId];
      const gun = check.gun;
      if (!gun.attachments) {
        gun.attachments = { optic: null, light: null, mag: null, muzzle: null };
      }
      const slotKey = attDef.attSlot;
      const prevAtt = gun.attachments[slotKey];
      gun.attachments[slotKey] = attItemId;
      if (prevAtt && prevAtt !== attItemId) {
        this.addItem(prevAtt, 1);
      }
      const stats = this.getWeaponStats(gun);
      if (stats) {
        if (slotKey === 'mag') {
          gun.ammo = stats.magSize;
        } else if (gun.ammo > stats.magSize) {
          gun.ammo = stats.magSize;
        }
      }
      return { status: 'equipped', gun, slotIdx: check.slotIdx, gunName: check.gunName };
    }

    // Attach an attachment item from slot -> gun in target slot
    attachToWeapon(attCont, attIdx, gunCont, gunIdx) {
      const attItem = this.getSlot(attCont, attIdx);
      const gunItem = this.getSlot(gunCont, gunIdx);
      if (!attItem || !gunItem) return false;
      const attDef = G.ITEMS[attItem.id];
      const gunDef = G.ITEMS[gunItem.id];
      if (!attDef || attDef.category !== 'attachment') return false;
      if (!gunDef || gunDef.weaponType !== 'gun') return false;

      if (!gunItem.attachments) {
        gunItem.attachments = { optic: null, light: null, mag: null, muzzle: null };
      }
      const slotKey = attDef.attSlot;
      const prevAtt = gunItem.attachments[slotKey];

      // Consume 1 attachment
      attItem.count -= 1;
      if (attItem.count <= 0) {
        this.setSlot(attCont, attIdx, null);
      }

      // Equip new attachment
      gunItem.attachments[slotKey] = attItem.id;

      // Return previous attachment to player inventory
      if (prevAtt) {
        this.addItem(prevAtt, 1);
      }

      // Cap ammo if mag changed
      const stats = this.getWeaponStats(gunItem);
      if (gunItem.ammo > stats.magSize) gunItem.ammo = stats.magSize;
      return true;
    }

    detachFromWeapon(gunCont, gunIdx, slotKey) {
      const gunItem = this.getSlot(gunCont, gunIdx);
      if (!gunItem || !gunItem.attachments || !gunItem.attachments[slotKey]) return false;
      const attId = gunItem.attachments[slotKey];
      const added = this.addItem(attId, 1);
      if (added <= 0) return false;
      gunItem.attachments[slotKey] = null;
      const stats = this.getWeaponStats(gunItem);
      if (gunItem.ammo > stats.magSize) gunItem.ammo = stats.magSize;
      return true;
    }

    // Count total of an item (optionally include chest when inside house)
    countItem(itemId, includeChest) {
      let total = 0;
      const lists = includeChest
        ? [this.hotbar, this.bag, this.chest]
        : [this.hotbar, this.bag];
      for (const arr of lists) {
        for (const s of arr) {
          if (s && s.id === itemId) total += s.count;
        }
      }
      return total;
    }

    consumeItem(itemId, amount, includeChest) {
      if (this.countItem(itemId, includeChest) < amount) return false;
      let rem = amount;
      const lists = includeChest
        ? [this.bag, this.hotbar, this.chest]
        : [this.bag, this.hotbar];
      for (const arr of lists) {
        for (let i = 0; i < arr.length && rem > 0; i++) {
          const s = arr[i];
          if (s && s.id === itemId) {
            const take = Math.min(s.count, rem);
            s.count -= take;
            rem -= take;
            if (s.count <= 0) arr[i] = null;
          }
        }
      }
      return true;
    }

    hasMaterials(costObj, includeChest) {
      if (!costObj) return true;
      for (const [id, qty] of Object.entries(costObj)) {
        if (this.countItem(id, includeChest) < qty) return false;
      }
      return true;
    }

    getMaxCraftTimes(costObj, includeChest) {
      if (!costObj) return 1;
      let maxT = 999;
      for (const [id, qty] of Object.entries(costObj)) {
        if (qty <= 0) continue;
        const have = this.countItem(id, includeChest);
        maxT = Math.min(maxT, Math.floor(have / qty));
      }
      return Math.max(0, maxT);
    }

    consumeMaterials(costObj, includeChest) {
      if (!this.hasMaterials(costObj, includeChest)) return false;
      for (const [id, qty] of Object.entries(costObj)) {
        this.consumeItem(id, qty, includeChest);
      }
      return true;
    }

    getTotalDefense() {
      let def = 0;
      if (this.equip.head) {
        const st = this.getArmorStats(this.equip.head);
        if (st) def += st.defense;
      }
      if (this.equip.body) {
        const st = this.getArmorStats(this.equip.body);
        if (st) def += st.defense;
      }
      return Math.min(0.86, def);
    }

    getInfectionResistance() {
      let res = 0;
      if (this.equip.head) {
        const st = this.getArmorStats(this.equip.head);
        if (st) res += st.infectionResist;
      }
      if (this.equip.body) {
        const st = this.getArmorStats(this.equip.body);
        if (st) res += st.infectionResist;
      }
      return Math.min(0.88, res);
    }

    getPlayerMaxHp() {
      let bonus = 0;
      if (this.equip.head) {
        const st = this.getArmorStats(this.equip.head);
        if (st) bonus += st.hpBonus;
      }
      if (this.equip.body) {
        const st = this.getArmorStats(this.equip.body);
        if (st) bonus += st.hpBonus;
      }
      return 100 + bonus;
    }

    hasHelmetLight() {
      return !!(
        this.equip.head &&
        G.ITEMS[this.equip.head.id] &&
        G.ITEMS[this.equip.head.id].hasLight
      );
    }

    hasWeaponLight() {
      const sel = this.getSelectedItem();
      if (!sel || !sel.attachments) return false;
      return !!sel.attachments.light;
    }
  }

  G.createItemInstance = createItemInstance;
  G.InventorySystem = InventorySystem;
})(window.Game);
