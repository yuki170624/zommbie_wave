// ============================================================
// VOXEL BARRACK DEFENSE - Data Definitions (Items, Recipes, Waves, House Levels)
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  // Item categories:
  // 'weapon'     -> stackable: false (maxStack = 1)
  // 'tool'       -> stackable: false (maxStack = 1)
  // 'armor'      -> stackable: false (maxStack = 1)
  // 'material'   -> stackable: true  (maxStack = 64)
  // 'ammo'       -> stackable: true  (maxStack = 99)
  // 'consumable' -> stackable: true  (maxStack = 16)
  // 'buildable'  -> stackable: true  (maxStack = 32)
  // 'attachment' -> stackable: true  (maxStack = 16)

  G.ITEMS = {
    // --- Weapons (Never stackable) ---
    handgun: {
      id: 'handgun',
      name: 'ハンドガン',
      category: 'weapon',
      weaponType: 'gun',
      stackable: false,
      maxStack: 1,
      damage: 24,
      fireRate: 0.28,
      reloadTime: 1.2,
      magSize: 12,
      spread: 0.05,
      range: 26,
      pellets: 1,
      auto: false,
      ammoType: 'ammo_9mm',
      color: '#9aa4b0',
      desc: '取り回しやすい標準拳銃。弾薬消費が少なく扱いやすい。',
    },
    smg: {
      id: 'smg',
      name: 'サブマシンガン',
      category: 'weapon',
      weaponType: 'gun',
      stackable: false,
      maxStack: 1,
      damage: 18,
      fireRate: 0.10,
      reloadTime: 1.6,
      magSize: 30,
      spread: 0.11,
      range: 24,
      pellets: 1,
      auto: true,
      ammoType: 'ammo_9mm',
      color: '#6b7785',
      desc: '高速連射が可能な短機関銃。ゾンビの群れを制圧できる。',
    },
    shotgun: {
      id: 'shotgun',
      name: 'ショットガン',
      category: 'weapon',
      weaponType: 'gun',
      stackable: false,
      maxStack: 1,
      damage: 19,
      fireRate: 0.72,
      reloadTime: 2.0,
      magSize: 8,
      spread: 0.22,
      range: 17,
      pellets: 6,
      auto: false,
      ammoType: 'ammo_shell',
      color: '#8c6239',
      desc: '近距離で6発の散弾を同時発射。密集したゾンビを一掃する。',
    },
    rifle: {
      id: 'rifle',
      name: 'アサルトライフル',
      category: 'weapon',
      weaponType: 'gun',
      stackable: false,
      maxStack: 1,
      damage: 32,
      fireRate: 0.13,
      reloadTime: 1.85,
      magSize: 30,
      spread: 0.06,
      range: 34,
      pellets: 1,
      auto: true,
      ammoType: 'ammo_rifle',
      color: '#4e5d52',
      desc: '高威力・高精度の自動小銃。中〜遠距離戦の主力。',
    },
    marksman: {
      id: 'marksman',
      name: 'マークスマンライフル',
      category: 'weapon',
      weaponType: 'gun',
      rarity: 'rare',
      stackable: false,
      maxStack: 1,
      damage: 85,
      fireRate: 0.58,
      reloadTime: 2.1,
      magSize: 10,
      spread: 0.018,
      range: 44,
      pellets: 1,
      pierce: 2,
      auto: false,
      ammoType: 'ammo_rifle',
      color: '#5a6351',
      desc: '貫通性能を持つ狙撃銃。大型ボスへの大ダメージに最適。',
    },
    crossbow: {
      id: 'crossbow',
      name: 'ヘビークロスボウ',
      category: 'weapon',
      weaponType: 'gun',
      rarity: 'uncommon',
      stackable: false,
      maxStack: 1,
      damage: 72,
      fireRate: 0.62,
      reloadTime: 1.75,
      magSize: 6,
      spread: 0.015,
      range: 36,
      pellets: 1,
      pierce: 3,
      auto: false,
      ammoType: 'ammo_rifle',
      color: '#8f6239',
      desc: '3体貫通する高威力ボルトを放つ静音クロスボウ。',
    },
    lmg: {
      id: 'lmg',
      name: '軽機関銃（LMG）',
      category: 'weapon',
      weaponType: 'gun',
      rarity: 'rare',
      stackable: false,
      maxStack: 1,
      damage: 36,
      fireRate: 0.095,
      reloadTime: 2.8,
      magSize: 80,
      spread: 0.085,
      range: 34,
      pellets: 1,
      pierce: 1,
      auto: true,
      ammoType: 'ammo_rifle',
      color: '#4a5560',
      desc: '装弾80発の圧倒的制圧火力。ゾンビの大群を弾幕で押し返す。',
    },
    flamethrower: {
      id: 'flamethrower',
      name: '火炎放射器',
      category: 'weapon',
      weaponType: 'gun',
      rarity: 'epic',
      special: 'flame',
      stackable: false,
      maxStack: 1,
      damage: 24,
      burnDps: 20,
      fireRate: 0.09,
      reloadTime: 2.3,
      magSize: 60,
      spread: 0.28,
      range: 13.5,
      pellets: 1,
      pierce: 99,
      auto: true,
      ammoType: 'ammo_fuel',
      color: '#e06224',
      desc: '[激レア] 広範囲に業火を噴射し、敵を炎上させ継続ダメージを与える！',
    },
    grenade_launcher: {
      id: 'grenade_launcher',
      name: 'グレネードランチャー',
      category: 'weapon',
      weaponType: 'gun',
      rarity: 'epic',
      special: 'grenade',
      blastRadius: 3.8,
      stackable: false,
      maxStack: 1,
      damage: 115,
      fireRate: 0.72,
      reloadTime: 2.5,
      magSize: 6,
      spread: 0.04,
      range: 28,
      pellets: 1,
      pierce: 1,
      auto: false,
      ammoType: 'ammo_rocket',
      color: '#5a6e4a',
      desc: '[激レア] 回転弾倉式の榴弾発射機。着弾点で周囲のゾンビを吹き飛ばす！',
    },
    rpg: {
      id: 'rpg',
      name: 'ロケットランチャー',
      category: 'weapon',
      weaponType: 'gun',
      rarity: 'legendary',
      special: 'rocket',
      blastRadius: 5.8,
      stackable: false,
      maxStack: 1,
      damage: 260,
      fireRate: 1.35,
      reloadTime: 2.9,
      magSize: 3,
      spread: 0.02,
      range: 38,
      pellets: 1,
      pierce: 1,
      auto: false,
      ammoType: 'ammo_rocket',
      color: '#c94a30',
      desc: '[超激レア] 絶大な爆発力と広範囲爆風でボスや大群を一掃する重火器！',
    },
    railgun: {
      id: 'railgun',
      name: 'プラズマレールガン',
      category: 'weapon',
      weaponType: 'gun',
      rarity: 'legendary',
      special: 'railgun',
      stackable: false,
      maxStack: 1,
      damage: 320,
      fireRate: 0.92,
      reloadTime: 2.4,
      magSize: 8,
      spread: 0.005,
      range: 56,
      pellets: 1,
      pierce: 6,
      auto: false,
      ammoType: 'ammo_energy',
      color: '#38c2ff',
      desc: '[超激レア] 蒼白い極太プラズマビームで最大6体を一撃貫通する最終兵器！',
    },
    knife: {
      id: 'knife',
      name: 'コンバットナイフ',
      category: 'weapon',
      weaponType: 'melee',
      stackable: false,
      maxStack: 1,
      damage: 34,
      fireRate: 0.36,
      range: 2.6,
      woodPower: 1,
      stonePower: 0.5,
      color: '#c0cbd6',
      desc: '弾薬不要の近接武器。緊急時の護身用。',
    },

    // --- Gathering Tools (Not stackable) ---
    axe: {
      id: 'axe',
      name: '斧',
      category: 'tool',
      weaponType: 'melee',
      toolType: 'axe',
      stackable: false,
      maxStack: 1,
      damage: 28,
      fireRate: 0.45,
      range: 2.8,
      woodPower: 5,
      stonePower: 1,
      color: '#b57b4a',
      desc: '周囲の木を素早く伐採し、木材を大量に入手できる。',
    },
    pickaxe: {
      id: 'pickaxe',
      name: 'つるはし',
      category: 'tool',
      weaponType: 'melee',
      toolType: 'pickaxe',
      stackable: false,
      maxStack: 1,
      damage: 26,
      fireRate: 0.48,
      range: 2.8,
      woodPower: 1,
      stonePower: 5,
      color: '#7c8d9e',
      desc: '周囲の岩・鉱石を採掘し、石材やスクラップを入手できる。',
    },

    // --- Armor (Not stackable) ---
    helmet: {
      id: 'helmet',
      name: 'ヘルメット',
      category: 'armor',
      equipSlot: 'head',
      stackable: false,
      maxStack: 1,
      defense: 0.15,
      hasLight: false,
      color: '#556b49',
      desc: '被ダメージを15%軽減する軍用ヘルメット。',
    },
    light_helmet: {
      id: 'light_helmet',
      name: 'ライト付きヘルメット',
      category: 'armor',
      equipSlot: 'head',
      stackable: false,
      maxStack: 1,
      defense: 0.18,
      hasLight: true,
      color: '#d9c562',
      desc: '被ダメージ18%軽減＋周囲と前方を強く照らす夜戦の必需品。',
    },
    vest: {
      id: 'vest',
      name: '防弾ベスト',
      category: 'armor',
      equipSlot: 'body',
      stackable: false,
      maxStack: 1,
      defense: 0.25,
      color: '#46525c',
      desc: '被ダメージを25%軽減するタクティカルベスト。',
    },

    // --- Materials (Stackable up to 9999 for Lv.100 Castle Building!) ---
    wood: {
      id: 'wood',
      name: '木材',
      category: 'material',
      stackable: true,
      maxStack: 9999,
      color: '#9c6b3e',
      desc: '木から伐採、またはゾンビから入手。城や城壁・武器強化の基本素材。',
    },
    stone: {
      id: 'stone',
      name: '石材',
      category: 'material',
      stackable: true,
      maxStack: 9999,
      color: '#8e969e',
      desc: '岩から採掘、またはゾンビから入手。城壁や城レベルアップに使用。',
    },
    scrap: {
      id: 'scrap',
      name: '鉄スクラップ',
      category: 'material',
      stackable: true,
      maxStack: 9999,
      color: '#6d7b8a',
      desc: 'ゾンビや鉱石岩から入手。武器・防具強化、罠、アタッチメントに使用。',
    },
    electronics: {
      id: 'electronics',
      name: '電子部品',
      category: 'material',
      stackable: true,
      maxStack: 9999,
      color: '#3eb88a',
      desc: 'レア素材。サイト・タレット・高レベル城塞や装備強化に使用。',
    },
    gunpowder: {
      id: 'gunpowder',
      name: '火薬',
      category: 'material',
      stackable: true,
      maxStack: 9999,
      color: '#c95c3c',
      desc: '弾薬・地雷・高火力武器の強化に使用する火薬素材。',
    },

    // --- Ammo (Stackable) ---
    ammo_9mm: {
      id: 'ammo_9mm',
      name: '9mm弾薬',
      category: 'ammo',
      stackable: true,
      maxStack: 9999,
      color: '#d9a441',
      desc: 'ハンドガン・サブマシンガン用の弾薬。',
    },
    ammo_shell: {
      id: 'ammo_shell',
      name: 'ショットガン弾',
      category: 'ammo',
      stackable: true,
      maxStack: 9999,
      color: '#c93e34',
      desc: 'ショットガン用の散弾シェル。',
    },
    ammo_rifle: {
      id: 'ammo_rifle',
      name: 'ライフル弾',
      category: 'ammo',
      stackable: true,
      maxStack: 9999,
      color: '#c8b454',
      desc: 'アサルトライフル・マークスマン・LMG・クロスボウ用の弾薬。',
    },
    ammo_fuel: {
      id: 'ammo_fuel',
      name: '火炎燃料',
      category: 'ammo',
      stackable: true,
      maxStack: 9999,
      color: '#ff7b29',
      desc: '火炎放射器用の高圧ナパーム燃料。',
    },
    ammo_rocket: {
      id: 'ammo_rocket',
      name: 'ロケット・榴弾',
      category: 'ammo',
      stackable: true,
      maxStack: 9999,
      color: '#d94836',
      desc: 'グレネードランチャー・ロケットランチャー用の爆発弾頭。',
    },
    ammo_energy: {
      id: 'ammo_energy',
      name: 'プラズマセル',
      category: 'ammo',
      stackable: true,
      maxStack: 9999,
      color: '#4cc9ff',
      desc: 'プラズマレールガン用の高出力エネルギーセル。',
    },

    // --- Consumables (Stackable) ---
    medkit: {
      id: 'medkit',
      name: '回復薬',
      category: 'consumable',
      stackable: true,
      maxStack: 99,
      healAmount: 55,
      healPct: 0.55,
      color: '#4eb862',
      desc: '右クリック等で最大HPの55%を回復。ゾンビ感染した仲間の近くで [E] を押すと飲ませて治療できる。',
    },

    // --- Buildables / Defenses & Traps (Stackable) ---
    wood_wall: {
      id: 'wood_wall',
      name: '木の塀',
      category: 'buildable',
      buildType: 'wood_wall',
      stackable: true,
      maxStack: 32,
      maxHp: 320,
      size: { x: 2.2, z: 0.7 },
      color: '#a36e3b',
      desc: '作成すると家の周囲を木の塀でぐるっと自動設置（南口は出入口）。ゾンビと弾を遮る。',
    },
    stone_wall: {
      id: 'stone_wall',
      name: '石の強化塀',
      category: 'buildable',
      buildType: 'stone_wall',
      stackable: true,
      maxStack: 32,
      maxHp: 850,
      size: { x: 2.2, z: 0.85 },
      color: '#7d858c',
      desc: '作成すると家の周囲を高耐久の石塀でぐるっと自動設置・強化（南口は出入口）。',
    },
    spike_trap: {
      id: 'spike_trap',
      name: 'トゲ罠',
      category: 'buildable',
      buildType: 'spike_trap',
      stackable: true,
      maxStack: 32,
      maxHp: 220,
      dps: 22,
      slow: 0.55,
      color: '#9c7852',
      desc: '上を歩くゾンビを減速させ、継続的にダメージを与える。',
    },
    bear_trap: {
      id: 'bear_trap',
      name: 'トラばさみ',
      category: 'buildable',
      buildType: 'bear_trap',
      stackable: true,
      maxStack: 32,
      maxHp: 120,
      damage: 90,
      rootTime: 6.0,
      color: '#88949e',
      desc: '踏んだゾンビに大ダメージを与え6秒間拘束する（使い切り）。',
    },
    landmine: {
      id: 'landmine',
      name: '地雷',
      category: 'buildable',
      buildType: 'landmine',
      stackable: true,
      maxStack: 32,
      maxHp: 60,
      damage: 210,
      radius: 4.5,
      color: '#cc4533',
      desc: 'ゾンビが踏むと周囲を巻き込んで大爆発する。',
    },
    turret: {
      id: 'turret',
      name: 'セントリータレット',
      category: 'buildable',
      buildType: 'turret',
      stackable: true,
      maxStack: 4,
      maxPlaced: 4,
      maxHp: 260,
      damage: 9,
      fireRate: 0.72,
      range: 13,
      wearPerShot: 2.2,
      color: '#4f8ac9',
      desc: '射線の通る敵を迎撃する補助タレット（最大4基・塀や家は貫通不可・射撃で耐久消耗）。',
    },

    // --- Weapon Attachments (Stackable) ---
    att_dot_sight: {
      id: 'att_dot_sight',
      name: 'ドットサイト',
      category: 'attachment',
      attSlot: 'optic',
      stackable: true,
      maxStack: 16,
      spreadMult: 0.55,
      rangeAdd: 7,
      color: '#45c46d',
      desc: '[武器アタッチメント] 集弾率+45%、射程+7m。銃に装着可能。',
    },
    att_tac_light: {
      id: 'att_tac_light',
      name: 'タクティカルライト',
      category: 'attachment',
      attSlot: 'light',
      stackable: true,
      maxStack: 16,
      lightBonus: true,
      color: '#f0d86c',
      desc: '[武器アタッチメント] 照準方向を明るく照らす。夜戦に有効。',
    },
    att_ext_mag: {
      id: 'att_ext_mag',
      name: '拡張マガジン',
      category: 'attachment',
      attSlot: 'mag',
      stackable: true,
      maxStack: 16,
      magMult: 1.5,
      color: '#d6993e',
      desc: '[武器アタッチメント] 装弾数を1.5倍に増加させる。',
    },
    att_muzzle: {
      id: 'att_muzzle',
      name: '強化マズル',
      category: 'attachment',
      attSlot: 'muzzle',
      stackable: true,
      maxStack: 16,
      damageMult: 1.25,
      color: '#c95742',
      desc: '[武器アタッチメント] 銃の攻撃力を+25%強化する。',
    },
  };

  // --- Crafting Recipes ---
  G.RECIPES = [
    // Tools
    {
      id: 'craft_axe',
      category: 'tool',
      result: 'axe',
      count: 1,
      cost: { wood: 3, scrap: 2 },
    },
    {
      id: 'craft_pickaxe',
      category: 'tool',
      result: 'pickaxe',
      count: 1,
      cost: { wood: 3, stone: 2, scrap: 2 },
    },
    // Defenses & Traps
    {
      id: 'craft_wood_wall',
      category: 'defense',
      result: 'wood_wall',
      count: 1,
      autoPerimeter: true,
      cost: { wood: 20 },
    },
    {
      id: 'craft_stone_wall',
      category: 'defense',
      result: 'stone_wall',
      count: 1,
      autoPerimeter: true,
      cost: { stone: 24, scrap: 8 },
    },
    {
      id: 'craft_spike_trap',
      category: 'defense',
      result: 'spike_trap',
      count: 2,
      cost: { wood: 4, scrap: 3 },
    },
    {
      id: 'craft_bear_trap',
      category: 'defense',
      result: 'bear_trap',
      count: 2,
      cost: { scrap: 4 },
    },
    {
      id: 'craft_landmine',
      category: 'defense',
      result: 'landmine',
      count: 2,
      cost: { scrap: 3, gunpowder: 4 },
    },
    {
      id: 'craft_turret',
      category: 'defense',
      result: 'turret',
      count: 1,
      cost: { scrap: 24, electronics: 10, stone: 12, gunpowder: 8 },
    },
    // Weapon Attachments
    {
      id: 'craft_dot_sight',
      category: 'attachment',
      result: 'att_dot_sight',
      count: 1,
      cost: { scrap: 4, electronics: 2 },
    },
    {
      id: 'craft_tac_light',
      category: 'attachment',
      result: 'att_tac_light',
      count: 1,
      cost: { scrap: 3, electronics: 1 },
    },
    {
      id: 'craft_ext_mag',
      category: 'attachment',
      result: 'att_ext_mag',
      count: 1,
      cost: { scrap: 5, wood: 2 },
    },
    {
      id: 'craft_muzzle',
      category: 'attachment',
      result: 'att_muzzle',
      count: 1,
      cost: { scrap: 6, stone: 4 },
    },
    // Gear & Supplies
    {
      id: 'craft_medkit',
      category: 'supply',
      result: 'medkit',
      count: 1,
      cost: { wood: 2, electronics: 1 },
    },
    {
      id: 'craft_ammo_9mm',
      category: 'supply',
      result: 'ammo_9mm',
      count: 24,
      cost: { scrap: 2, gunpowder: 2 },
    },
    {
      id: 'craft_ammo_shell',
      category: 'supply',
      result: 'ammo_shell',
      count: 10,
      cost: { scrap: 2, gunpowder: 3 },
    },
    {
      id: 'craft_ammo_rifle',
      category: 'supply',
      result: 'ammo_rifle',
      count: 24,
      cost: { scrap: 3, gunpowder: 3 },
    },
    {
      id: 'craft_ammo_fuel',
      category: 'supply',
      result: 'ammo_fuel',
      count: 40,
      cost: { wood: 4, gunpowder: 4 },
    },
    {
      id: 'craft_ammo_rocket',
      category: 'supply',
      result: 'ammo_rocket',
      count: 6,
      cost: { scrap: 5, gunpowder: 6 },
    },
    {
      id: 'craft_ammo_energy',
      category: 'supply',
      result: 'ammo_energy',
      count: 8,
      cost: { scrap: 4, electronics: 4 },
    },
    // Rare & Legendary Heavy Weapons (High material cost so strong weapons feel truly earned!)
    {
      id: 'craft_crossbow',
      category: 'weapon',
      result: 'crossbow',
      count: 1,
      cost: { wood: 28, scrap: 18 },
    },
    {
      id: 'craft_lmg',
      category: 'weapon',
      result: 'lmg',
      count: 1,
      cost: { scrap: 65, gunpowder: 35, electronics: 12 },
    },
    {
      id: 'craft_flamethrower',
      category: 'weapon',
      result: 'flamethrower',
      count: 1,
      cost: { scrap: 110, gunpowder: 75, electronics: 28 },
    },
    {
      id: 'craft_grenade_launcher',
      category: 'weapon',
      result: 'grenade_launcher',
      count: 1,
      cost: { scrap: 135, gunpowder: 90, electronics: 35 },
    },
    {
      id: 'craft_rpg',
      category: 'weapon',
      result: 'rpg',
      count: 1,
      cost: { scrap: 240, gunpowder: 180, electronics: 70 },
    },
    {
      id: 'craft_railgun',
      category: 'weapon',
      result: 'railgun',
      count: 1,
      cost: { scrap: 300, stone: 150, electronics: 140 },
    },
    {
      id: 'craft_light_helmet',
      category: 'supply',
      result: 'light_helmet',
      count: 1,
      cost: { scrap: 6, electronics: 2 },
    },
    {
      id: 'craft_vest',
      category: 'supply',
      result: 'vest',
      count: 1,
      cost: { scrap: 8, stone: 4 },
    },
  ];

  // --- House Upgrade Levels (Lv.1 -> Lv.100: Barrack Shack -> Grand Royal Castle!) ---
  G.MAX_UPGRADE_LEVEL = 100;

  const HOUSE_TIERS = [
    { name: '木造バラック小屋', wallColor: 0x6b583e, roofColor: 0x556436, trimColor: 0x4d3f2d, desc: '素朴な木造バラック。まずはここを拠点に守りを固めよう。' },
    { name: '拡張材木基地', wallColor: 0x7c7465, roofColor: 0x4c5d33, trimColor: 0x67727d, desc: '鉄柱で補強された拡張基地。床面積とチェスト容量が増加。' },
    { name: '石造前哨砦', wallColor: 0x737b82, roofColor: 0x435332, trimColor: 0x8b959e, desc: '堅牢な石造りの前哨砦。四隅の照明ポールで視界も確保。' },
    { name: '重装甲バンカー', wallColor: 0x566069, roofColor: 0x3b4838, trimColor: 0x9aa6b2, desc: '鋼鉄装甲板で覆われた高耐久バンカー要塞。' },
    { name: '鉄壁の見張り砦', wallColor: 0x68727c, roofColor: 0x394b59, trimColor: 0xadb8c4, desc: '四隅に見張り塔と胸壁を備えた本格的な要塞砦。' },
    { name: '中世石造城塞', wallColor: 0x8e959c, roofColor: 0x334c70, trimColor: 0xc2cbd4, desc: '城壁の凹凸胸壁と四隅の尖塔・正門アーチを備えた石の城塞。' },
    { name: '白亜の騎士城', wallColor: 0xd9dde2, roofColor: 0x2a5696, trimColor: 0xe6be5c, desc: '美しい白亜の城壁にロイヤルブルーの尖塔と2層天守閣がそびえる城。' },
    { name: '黒曜鉄の覇王城', wallColor: 0x343a44, roofColor: 0x8c252b, trimColor: 0xe8b948, desc: '漆黒の黒曜石と真紅の尖塔・黄金装飾が威圧する覇王の居城。' },
    { name: '黄金の帝国城', wallColor: 0xe6e4dc, roofColor: 0xd49b2a, trimColor: 0xf7cf5e, desc: '白亜と純金に輝く3層天守閣とかがり火を擁する帝国の大城郭。' },
    { name: '伝説の王城キャッスル', wallColor: 0xf0f2f7, roofColor: 0x2665bf, trimColor: 0xffd54f, desc: '白亜大理石・純金装飾・輝く蒼玉クリスタル塔頂を戴く究極の王城！' },
  ];

  G.HOUSE_LEVELS = [];
  for (let lv = 1; lv <= 100; lv++) {
    const tier = Math.min(9, Math.floor((lv - 1) / 10));
    const tDef = HOUSE_TIERS[tier];
    const progress = (lv - 1) / 99;

    const width = +(6.4 + progress * 9.4).toFixed(2); // 6.4m -> 15.8m
    const depth = +(5.4 + progress * 7.2).toFixed(2); // 5.4m -> 12.6m
    const wallHeight = +(2.6 + progress * 2.2).toFixed(2); // 2.6m -> 4.8m
    const maxHp = Math.round(1200 * Math.pow(1.0705, lv - 1) / 50) * 50; // 1,200 -> ~1,020,000!
    const chestSlots = Math.min(60, 18 + Math.floor(lv / 6) * 6);
    const lightCount = lv >= 20 ? 4 : lv >= 5 ? 2 : 1;

    let cost = null;
    if (lv > 1) {
      const m = lv - 1;
      cost = {
        wood: Math.round(6 + m * 2.4 + Math.pow(m, 1.38) * 0.45),
        stone: Math.round(4 + m * 2.2 + Math.pow(m, 1.42) * 0.48),
      };
      if (lv >= 5) {
        cost.scrap = Math.round(2 + (m - 3) * 1.6 + Math.pow(Math.max(0, m - 3), 1.35) * 0.35);
      }
      if (lv >= 15) {
        cost.electronics = Math.round(1 + (m - 13) * 0.8 + Math.pow(Math.max(0, m - 13), 1.25) * 0.2);
      }
    }

    G.HOUSE_LEVELS.push({
      level: lv,
      tier,
      name: tDef.name,
      width,
      depth,
      wallHeight,
      maxHp,
      chestSlots,
      lightCount,
      roofColor: tDef.roofColor,
      wallColor: tDef.wallColor,
      trimColor: tDef.trimColor,
      cost,
      desc: tDef.desc,
    });
  }

  // --- Perimeter Wall / Castle Rampart Levels (Lv.1 -> Lv.100) ---
  const WALL_TIERS = [
    { name: '木の防壁', mainColor: 0x8f5d32, trimColor: 0x6b4322, accentColor: 0x9aa6b2, preset: 'wood' },
    { name: '鉄筋強化の木壁', mainColor: 0x7d532d, trimColor: 0x525d69, accentColor: 0xb8c5d2, preset: 'wood' },
    { name: '石造りの強化塀', mainColor: 0x747d85, trimColor: 0x8c969f, accentColor: 0x5a6269, preset: 'stone' },
    { name: '重装甲コンクリート壁', mainColor: 0x5b646e, trimColor: 0x8794a0, accentColor: 0xc2ced9, preset: 'stone' },
    { name: '鋼鉄スパイク要塞壁', mainColor: 0x454f59, trimColor: 0x8c9aa8, accentColor: 0xdde8f2, preset: 'paintedMetal' },
    { name: '中世の石造城壁', mainColor: 0x969ea6, trimColor: 0x606b75, accentColor: 0x3b6ca8, preset: 'stone' },
    { name: '白亜の騎士城壁', mainColor: 0xdce1e8, trimColor: 0x2c5ba0, accentColor: 0xf0c451, preset: 'stone' },
    { name: '黒曜鉄の覇王城壁', mainColor: 0x2f3540, trimColor: 0x9c282e, accentColor: 0xf2c549, preset: 'paintedMetal' },
    { name: '黄金の帝国城壁', mainColor: 0xe8e5db, trimColor: 0xd9a02b, accentColor: 0xffe070, preset: 'gold' },
    { name: '伝説の白亜黄金城壁', mainColor: 0xf2f5fa, trimColor: 0xffd54f, accentColor: 0x4cc9ff, preset: 'gold' },
  ];

  G.WALL_LEVELS = [];
  for (let lv = 1; lv <= 100; lv++) {
    const tier = Math.min(9, Math.floor((lv - 1) / 10));
    const wt = WALL_TIERS[tier];
    const maxHp = Math.round(350 * Math.pow(1.068, lv - 1) / 25) * 25; // 350 -> ~235,000 per wall!
    const height = +(1.25 + ((lv - 1) / 99) * 1.55).toFixed(2); // 1.25m -> 2.8m castle rampart!
    const m = lv;
    const cost = {};
    if (lv < 20) {
      cost.wood = Math.round(12 + m * 2.2);
      if (lv >= 8) cost.stone = Math.round(4 + (m - 7) * 1.8);
      if (lv >= 12) cost.scrap = Math.round(2 + (m - 11) * 1.2);
    } else {
      cost.stone = Math.round(14 + m * 2.5 + Math.pow(m, 1.32) * 0.35);
      cost.scrap = Math.round(6 + m * 1.5 + Math.pow(m, 1.28) * 0.25);
      if (lv >= 35) {
        cost.electronics = Math.round(2 + (m - 34) * 0.65 + Math.pow(m - 34, 1.2) * 0.14);
      }
    }
    G.WALL_LEVELS.push({
      level: lv,
      tier,
      name: wt.name,
      maxHp,
      height,
      mainColor: wt.mainColor,
      trimColor: wt.trimColor,
      accentColor: wt.accentColor,
      preset: wt.preset,
      cost,
    });
  }

  // --- Weapon, Tool & Armor Upgrade Cost Calculator (Lv.1 -> Lv.100) ---
  G.getEquipmentUpgradeCost = function (itemId, currentLv) {
    const lv = Math.max(1, currentLv || 1);
    if (lv >= G.MAX_UPGRADE_LEVEL) return null;
    const def = G.ITEMS[itemId];
    if (!def) return null;
    const m = lv;
    if (def.category === 'tool') {
      const cost = {
        wood: Math.round(3 + m * 1.4 + Math.pow(m, 1.25) * 0.2),
        scrap: Math.round(2 + m * 1.2 + Math.pow(m, 1.28) * 0.22),
      };
      if (lv >= 15) cost.stone = Math.round(3 + (m - 14) * 1.2);
      return cost;
    }
    if (def.category === 'armor') {
      const cost = {
        scrap: Math.round(3 + m * 1.6 + Math.pow(m, 1.32) * 0.28),
        stone: Math.round(2 + m * 1.2 + Math.pow(m, 1.25) * 0.2),
      };
      if (lv >= 12) cost.electronics = Math.round(1 + (m - 11) * 0.5 + Math.pow(m - 11, 1.18) * 0.12);
      return cost;
    }
    // Weapons (guns & melee)
    const cost = {
      scrap: Math.round(3 + m * 1.7 + Math.pow(m, 1.34) * 0.3),
      gunpowder: Math.round(2 + m * 1.1 + Math.pow(m, 1.26) * 0.2),
    };
    if (lv >= 10) cost.electronics = Math.round(1 + (m - 9) * 0.55 + Math.pow(m - 9, 1.2) * 0.14);
    return cost;
  };

  // --- Zombie Types ---
  G.ZOMBIE_TYPES = {
    normal: {
      id: 'normal',
      name: 'ゾンビ',
      hp: 52,
      speed: 2.45,
      damage: 9,
      houseDamage: 12,
      attackRate: 1.1,
      infectChance: 0.05,
      scale: 1.0,
      score: 100,
      skinColor: 0x6d825f,
      shirtColor: 0x3f4742,
      pantsColor: 0x2b3036,
    },
    crawler: {
      id: 'crawler',
      name: '這いずりゾンビ',
      hp: 38,
      speed: 1.95,
      damage: 11,
      houseDamage: 10,
      attackRate: 0.95,
      infectChance: 0.085,
      scale: 0.96,
      score: 130,
      isCrawler: true,
      skinColor: 0x637556,
      shirtColor: 0x3b2f2d,
      pantsColor: 0x26292e,
    },
    fast: {
      id: 'fast',
      name: '血濡れランナー',
      hp: 40,
      speed: 3.9,
      damage: 11,
      houseDamage: 14,
      attackRate: 0.82,
      infectChance: 0.075,
      scale: 0.94,
      score: 150,
      skinColor: 0x8f3a34,
      shirtColor: 0x542220,
      pantsColor: 0x2d2424,
    },
    dog: {
      id: 'dog',
      name: 'ゾンビ犬',
      hp: 36,
      speed: 4.7,
      damage: 12,
      houseDamage: 11,
      attackRate: 0.72,
      infectChance: 0.085,
      scale: 0.85,
      score: 160,
      isDog: true,
      skinColor: 0x393c40,
      eyeColor: 0x9bff3b,
    },
    berserker: {
      id: 'berserker',
      name: '剛腕バーサーカー',
      hp: 125,
      speed: 2.65,
      damage: 17,
      houseDamage: 22,
      attackRate: 1.05,
      infectChance: 0.11,
      scale: 1.22,
      score: 240,
      isMuscular: true,
      skinColor: 0x7a4842,
      shirtColor: 0x2e2528,
      pantsColor: 0x1f2226,
      eyeColor: 0xff7b24,
    },
    brute: {
      id: 'brute',
      name: '重装ゾンビ',
      hp: 155,
      speed: 2.0,
      damage: 18,
      houseDamage: 26,
      attackRate: 1.4,
      infectChance: 0.13,
      scale: 1.32,
      score: 280,
      isMuscular: true,
      skinColor: 0x5a6e54,
      shirtColor: 0x3b4852,
      pantsColor: 0x232a30,
    },
    boss: {
      id: 'boss',
      name: '肥大化マッチョ',
      hp: 480,
      speed: 1.8,
      damage: 26,
      houseDamage: 42,
      attackRate: 1.5,
      infectChance: 0.22,
      scale: 1.95,
      score: 1200,
      isBoss: true,
      isMuscular: true,
      skinColor: 0x8ea378,
      shirtColor: 0x4d3a2c,
      pantsColor: 0x2d2d30,
    },
  };

  // --- Voxel SVG Icons for UI ---
  // Crisp pixel/voxel-style inline SVG icons matching the video's clean military aesthetic
  G.getItemIconSVG = function (itemId) {
    const item = G.ITEMS[itemId];
    const c = item ? item.color : '#aaaaaa';
    const svgs = {
      handgun: `<svg viewBox="0 0 32 32"><rect x="6" y="10" width="18" height="5" fill="#d0d7de"/><rect x="6" y="13" width="18" height="2" fill="#7c8794"/><rect x="8" y="15" width="5" height="9" fill="#4f5861"/><rect x="13" y="15" width="4" height="3" fill="#6b7785"/></svg>`,
      smg: `<svg viewBox="0 0 32 32"><rect x="4" y="11" width="22" height="5" fill="#9aa5b1"/><rect x="24" y="12" width="4" height="3" fill="#525d69"/><rect x="8" y="16" width="4" height="7" fill="#434c54"/><rect x="16" y="16" width="3" height="9" fill="#5e6975"/><rect x="4" y="9" width="6" height="2" fill="#d0d7de"/></svg>`,
      shotgun: `<svg viewBox="0 0 32 32"><rect x="3" y="15" width="8" height="5" fill="#9c6638"/><rect x="10" y="12" width="18" height="4" fill="#b8c2cc"/><rect x="13" y="16" width="8" height="3" fill="#82532c"/><rect x="12" y="11" width="15" height="2" fill="#6d7885"/></svg>`,
      rifle: `<svg viewBox="0 0 32 32"><rect x="2" y="13" width="7" height="5" fill="#546356"/><rect x="9" y="11" width="16" height="5" fill="#879989"/><rect x="25" y="12" width="5" height="2" fill="#5c6670"/><rect x="15" y="16" width="4" height="8" fill="#434d44"/><rect x="10" y="16" width="3" height="6" fill="#3a423b"/><rect x="12" y="9" width="6" height="2" fill="#b8c7ba"/></svg>`,
      marksman: `<svg viewBox="0 0 32 32"><rect x="2" y="14" width="7" height="4" fill="#616e57"/><rect x="9" y="12" width="15" height="4" fill="#8e9c82"/><rect x="24" y="13" width="6" height="2" fill="#475059"/><rect x="12" y="8" width="9" height="3" fill="#c8d4de"/><rect x="15" y="16" width="4" height="6" fill="#454d3f"/></svg>`,
      crossbow: `<svg viewBox="0 0 32 32"><rect x="6" y="14" width="18" height="4" fill="#8f6239"/><rect x="18" y="5" width="3" height="22" fill="#c8d4de"/><rect x="21" y="7" width="3" height="4" fill="#6e4b2b"/><rect x="21" y="21" width="3" height="4" fill="#6e4b2b"/><rect x="8" y="15" width="20" height="2" fill="#e6ecf2"/></svg>`,
      lmg: `<svg viewBox="0 0 32 32"><rect x="2" y="12" width="7" height="5" fill="#434d57"/><rect x="9" y="10" width="17" height="6" fill="#6d7b8a"/><rect x="26" y="11" width="5" height="3" fill="#b8c5d2"/><rect x="14" y="16" width="7" height="8" fill="#526946"/><rect x="22" y="16" width="2" height="7" fill="#3a424a"/></svg>`,
      flamethrower: `<svg viewBox="0 0 32 32"><rect x="4" y="11" width="10" height="8" fill="#d94836"/><rect x="6" y="9" width="6" height="2" fill="#e8ba48"/><rect x="14" y="13" width="12" height="4" fill="#7d8a96"/><rect x="26" y="12" width="4" height="6" fill="#ff8c29"/><rect x="28" y="13" width="3" height="4" fill="#fff099"/></svg>`,
      grenade_launcher: `<svg viewBox="0 0 32 32"><rect x="2" y="14" width="7" height="4" fill="#4a5741"/><rect x="9" y="10" width="9" height="9" fill="#5e6e52"/><rect x="18" y="12" width="11" height="5" fill="#7c8a96"/><rect x="12" y="12" width="3" height="5" fill="#d9a441"/><rect x="10" y="19" width="4" height="5" fill="#3a424a"/></svg>`,
      rpg: `<svg viewBox="0 0 32 32"><rect x="3" y="13" width="20" height="6" fill="#4e6344"/><rect x="1" y="12" width="3" height="8" fill="#3a424a"/><rect x="23" y="11" width="5" height="10" fill="#d94836"/><rect x="28" y="13" width="3" height="6" fill="#f0b040"/><rect x="13" y="19" width="3" height="6" fill="#5c422c"/></svg>`,
      railgun: `<svg viewBox="0 0 32 32"><rect x="2" y="12" width="9" height="7" fill="#3a4552"/><rect x="11" y="10" width="19" height="3" fill="#b8c8d8"/><rect x="11" y="17" width="19" height="3" fill="#b8c8d8"/><rect x="11" y="13" width="17" height="4" fill="#38c2ff"/><rect x="15" y="14" width="11" height="2" fill="#d6f7ff"/></svg>`,
      ammo_fuel: `<svg viewBox="0 0 32 32"><rect x="9" y="8" width="14" height="18" fill="#d94836"/><rect x="12" y="5" width="8" height="3" fill="#e8ba48"/><rect x="13" y="13" width="6" height="8" fill="#ff9d2e"/><rect x="15" y="15" width="2" height="4" fill="#fff099"/></svg>`,
      ammo_rocket: `<svg viewBox="0 0 32 32"><rect x="6" y="13" width="14" height="6" fill="#5c6b4e"/><rect x="20" y="11" width="6" height="10" fill="#d94836"/><rect x="26" y="13" width="3" height="6" fill="#f2c549"/><rect x="4" y="11" width="3" height="10" fill="#8e9aa6"/></svg>`,
      ammo_energy: `<svg viewBox="0 0 32 32"><rect x="9" y="7" width="14" height="18" fill="#2c3a47"/><rect x="11" y="10" width="10" height="12" fill="#38c2ff"/><rect x="13" y="12" width="6" height="8" fill="#d4f6ff"/><rect x="12" y="4" width="8" height="3" fill="#9aa8b5"/></svg>`,
      knife: `<svg viewBox="0 0 32 32"><rect x="16" y="6" width="5" height="12" fill="#dce3eb"/><rect x="18" y="6" width="3" height="10" fill="#9aa5b1"/><rect x="13" y="18" width="10" height="2" fill="#6d7782"/><rect x="16" y="20" width="4" height="7" fill="#594533"/></svg>`,
      axe: `<svg viewBox="0 0 32 32"><rect x="14" y="8" width="4" height="19" fill="#9c6638"/><rect x="17" y="7" width="9" height="8" fill="#c5cfd9"/><rect x="23" y="7" width="3" height="8" fill="#eef3f8"/><rect x="11" y="9" width="3" height="5" fill="#7c8794"/></svg>`,
      pickaxe: `<svg viewBox="0 0 32 32"><rect x="14" y="10" width="4" height="17" fill="#9c6638"/><rect x="6" y="7" width="20" height="4" fill="#9eb0c2"/><rect x="4" y="10" width="4" height="4" fill="#c5d4e3"/><rect x="24" y="10" width="4" height="4" fill="#c5d4e3"/></svg>`,
      helmet: `<svg viewBox="0 0 32 32"><rect x="7" y="10" width="18" height="10" fill="#6b855c"/><rect x="5" y="17" width="22" height="4" fill="#526946"/><rect x="9" y="8" width="14" height="3" fill="#85a175"/></svg>`,
      light_helmet: `<svg viewBox="0 0 32 32"><rect x="7" y="11" width="18" height="9" fill="#6b855c"/><rect x="5" y="18" width="22" height="4" fill="#526946"/><rect x="12" y="7" width="8" height="5" fill="#ffe675"/><rect x="14" y="8" width="4" height="3" fill="#ffffff"/></svg>`,
      vest: `<svg viewBox="0 0 32 32"><rect x="8" y="7" width="5" height="5" fill="#5d6b78"/><rect x="19" y="7" width="5" height="5" fill="#5d6b78"/><rect x="7" y="11" width="18" height="14" fill="#4f5c69"/><rect x="10" y="15" width="5" height="5" fill="#6b7b8a"/><rect x="17" y="15" width="5" height="5" fill="#6b7b8a"/></svg>`,
      wood: `<svg viewBox="0 0 32 32"><rect x="5" y="15" width="22" height="7" fill="#9c6b3e"/><rect x="7" y="9" width="18" height="7" fill="#b8814d"/><rect x="7" y="11" width="18" height="2" fill="#7d532d"/><rect x="5" y="18" width="22" height="2" fill="#784f2b"/></svg>`,
      stone: `<svg viewBox="0 0 32 32"><rect x="6" y="14" width="20" height="11" fill="#7f878f"/><rect x="9" y="9" width="14" height="8" fill="#a2abb5"/><rect x="11" y="11" width="6" height="4" fill="#c3ccd6"/></svg>`,
      scrap: `<svg viewBox="0 0 32 32"><rect x="7" y="9" width="10" height="14" fill="#758494"/><rect x="14" y="12" width="11" height="11" fill="#99a8b8"/><rect x="10" y="13" width="4" height="4" fill="#3a424a"/><rect x="18" y="16" width="4" height="4" fill="#3a424a"/></svg>`,
      electronics: `<svg viewBox="0 0 32 32"><rect x="7" y="7" width="18" height="18" fill="#2e8c66"/><rect x="11" y="11" width="10" height="10" fill="#2a3036"/><rect x="13" y="13" width="6" height="6" fill="#4de0a5"/><rect x="9" y="4" width="3" height="3" fill="#e6be5c"/><rect x="20" y="4" width="3" height="3" fill="#e6be5c"/><rect x="9" y="25" width="3" height="3" fill="#e6be5c"/><rect x="20" y="25" width="3" height="3" fill="#e6be5c"/></svg>`,
      gunpowder: `<svg viewBox="0 0 32 32"><rect x="9" y="12" width="14" height="13" fill="#b84635"/><rect x="11" y="8" width="10" height="4" fill="#7d3024"/><rect x="12" y="15" width="8" height="6" fill="#f0b040"/></svg>`,
      ammo_9mm: `<svg viewBox="0 0 32 32"><rect x="7" y="12" width="5" height="13" fill="#d9a441"/><rect x="8" y="8" width="3" height="4" fill="#c97236"/><rect x="14" y="12" width="5" height="13" fill="#d9a441"/><rect x="15" y="8" width="3" height="4" fill="#c97236"/><rect x="21" y="12" width="5" height="13" fill="#d9a441"/><rect x="22" y="8" width="3" height="4" fill="#c97236"/></svg>`,
      ammo_shell: `<svg viewBox="0 0 32 32"><rect x="7" y="9" width="7" height="12" fill="#d64236"/><rect x="7" y="21" width="7" height="4" fill="#e0b548"/><rect x="18" y="9" width="7" height="12" fill="#d64236"/><rect x="18" y="21" width="7" height="4" fill="#e0b548"/></svg>`,
      ammo_rifle: `<svg viewBox="0 0 32 32"><rect x="8" y="13" width="4" height="12" fill="#d9c25b"/><rect x="9" y="6" width="2" height="7" fill="#b87b3d"/><rect x="14" y="13" width="4" height="12" fill="#d9c25b"/><rect x="15" y="6" width="2" height="7" fill="#b87b3d"/><rect x="20" y="13" width="4" height="12" fill="#d9c25b"/><rect x="21" y="6" width="2" height="7" fill="#b87b3d"/></svg>`,
      medkit: `<svg viewBox="0 0 32 32"><rect x="6" y="9" width="20" height="16" fill="#eef2f5"/><rect x="12" y="6" width="8" height="3" fill="#c4ccd4"/><rect x="14" y="12" width="4" height="10" fill="#46b859"/><rect x="11" y="15" width="10" height="4" fill="#46b859"/></svg>`,
      wood_wall: `<svg viewBox="0 0 32 32"><rect x="4" y="8" width="6" height="18" fill="#a8703b"/><rect x="13" y="8" width="6" height="18" fill="#bf8349"/><rect x="22" y="8" width="6" height="18" fill="#a8703b"/><rect x="3" y="12" width="26" height="3" fill="#7a4e26"/><rect x="3" y="20" width="26" height="3" fill="#7a4e26"/></svg>`,
      stone_wall: `<svg viewBox="0 0 32 32"><rect x="4" y="8" width="24" height="18" fill="#7f8891"/><rect x="5" y="9" width="10" height="6" fill="#a1abb5"/><rect x="17" y="9" width="10" height="6" fill="#929ca6"/><rect x="5" y="17" width="6" height="7" fill="#929ca6"/><rect x="13" y="17" width="14" height="7" fill="#a1abb5"/></svg>`,
      spike_trap: `<svg viewBox="0 0 32 32"><rect x="4" y="20" width="24" height="6" fill="#825a34"/><rect x="6" y="11" width="4" height="9" fill="#c5cfd9"/><rect x="14" y="9" width="4" height="11" fill="#dce5ed"/><rect x="22" y="11" width="4" height="9" fill="#c5cfd9"/></svg>`,
      bear_trap: `<svg viewBox="0 0 32 32"><rect x="5" y="18" width="22" height="5" fill="#707b85"/><rect x="7" y="12" width="4" height="6" fill="#c7d1db"/><rect x="14" y="12" width="4" height="6" fill="#c7d1db"/><rect x="21" y="12" width="4" height="6" fill="#c7d1db"/><rect x="12" y="17" width="8" height="4" fill="#d94e3b"/></svg>`,
      landmine: `<svg viewBox="0 0 32 32"><rect x="6" y="15" width="20" height="9" fill="#5e6858"/><rect x="10" y="12" width="12" height="4" fill="#7c8775"/><rect x="13" y="10" width="6" height="3" fill="#e84835"/></svg>`,
      turret: `<svg viewBox="0 0 32 32"><rect x="10" y="20" width="12" height="6" fill="#5a646e"/><rect x="13" y="14" width="6" height="6" fill="#7c8794"/><rect x="8" y="9" width="13" height="7" fill="#4f8ac9"/><rect x="21" y="11" width="8" height="3" fill="#c7d3de"/></svg>`,
      att_dot_sight: `<svg viewBox="0 0 32 32"><rect x="7" y="10" width="18" height="12" fill="#3e4750"/><rect x="10" y="12" width="12" height="8" fill="#1d2226"/><rect x="14" y="14" width="4" height="4" fill="#45e675"/><rect x="10" y="22" width="12" height="3" fill="#6d7885"/></svg>`,
      att_tac_light: `<svg viewBox="0 0 32 32"><rect x="5" y="12" width="14" height="8" fill="#58636e"/><rect x="19" y="10" width="5" height="12" fill="#8b98a6"/><rect x="24" y="11" width="4" height="10" fill="#fff08a"/></svg>`,
      att_ext_mag: `<svg viewBox="0 0 32 32"><rect x="11" y="6" width="10" height="18" fill="#6b7580"/><rect x="11" y="21" width="12" height="5" fill="#d6993e"/><rect x="13" y="9" width="6" height="3" fill="#a8b4c0"/></svg>`,
      att_muzzle: `<svg viewBox="0 0 32 32"><rect x="5" y="12" width="18" height="8" fill="#505963"/><rect x="23" y="11" width="5" height="10" fill="#c95742"/><rect x="10" y="14" width="3" height="4" fill="#2b3036"/><rect x="16" y="14" width="3" height="4" fill="#2b3036"/></svg>`,
    };
    return svgs[itemId] || `<svg viewBox="0 0 32 32"><rect x="6" y="6" width="20" height="20" fill="${c}"/></svg>`;
  };
})(window.Game);
