/**
 * Game entities, movement, vehicles (horse & boat), NPCs, slimes,
 * collectibles, combat, particles, and [E] context interactions.
 */
import { clamp, createRng, dist } from './rng.js';
import { completeCurrentQuest, getActiveQuest } from './quests.js';

/**
 * Create all initial entities for Embervale deterministically.
 * @param {object} world
 * @param {number} seed
 */
export function createEntities(world, seed) {
  const rng = createRng(seed + 404);

  const player = {
    x: 1020,
    y: 1585,
    vx: 0,
    vy: 0,
    dir: Math.PI / 2,
    radius: 13,
    hp: 5,
    maxHp: 5,
    stamina: 100,
    maxStamina: 100,
    coins: 0,
    shards: 0,
    walkCycle: 0,
    stepAccum: 0,
    attackTimer: 0,
    attackCooldown: 0,
    invulnTimer: 0,
    vehicle: null, // null | 'horse' | 'boat'
    vehicleId: null,
    targetPos: null,
  };

  const horses = [
    { id: 'horse_briar', name: 'Briar', x: 1215, y: 1605, dir: -Math.PI * 0.75, color: '#8d5330', mane: '#382214', gallop: 0 },
    { id: 'horse_cinder', name: 'Cinder', x: 2745, y: 1475, dir: Math.PI * 0.5, color: '#5c4b42', mane: '#1f1814', gallop: 0 },
  ];

  const boats = [
    { id: 'boat_lake', name: 'Wavecrest Skiff', x: 1732, y: 1105, dir: 0, sailColor: '#fff6e0', wakeTimer: 0 },
    { id: 'boat_river', name: 'Silverflow Punt', x: 1512, y: 1618, dir: Math.PI * 0.5, sailColor: '#f2e0bd', wakeTimer: 0 },
    { id: 'boat_harbor', name: 'Saltwind Sloop', x: 2915, y: 2472, dir: 0.25, sailColor: '#ffefd0', wakeTimer: 0 },
  ];

  const npcs = [
    {
      id: 'elder_rowan',
      name: 'Elder Rowan',
      role: 'Village Elder',
      x: 990,
      y: 1530,
      dir: Math.PI * 0.5,
      cloak: '#3c6e57',
      hair: '#d9dfe6',
      bobOffset: 0.3,
      lines: [
        'Welcome to Hearthbrook, traveler! Embervale once glowed with four sacred beacons.',
        'Gather 3 Ember Shards from the wilds, relight Emberwatch Lighthouse, sail to Shrine Isle, and ring Frostcrown Bell!',
      ],
    },
    {
      id: 'innkeeper_bram',
      name: 'Innkeeper Bram',
      role: 'Copper Kettle Inn',
      x: 1095,
      y: 1472,
      dir: Math.PI * 0.5,
      cloak: '#964935',
      hair: '#5c3b28',
      bobOffset: 1.2,
      lines: [
        'Fresh honeybread and warm cider inside! Watch out for slimes if you wander past the meadows.',
        'If your legs grow tired, Pip has a swift horse saddled over by the Village Stables.',
      ],
    },
    {
      id: 'stablehand_pip',
      name: 'Stablehand Pip',
      role: 'Horse Keeper',
      x: 1192,
      y: 1580,
      dir: Math.PI * 0.65,
      cloak: '#a4793c',
      hair: '#c97b3e',
      bobOffset: 2.1,
      lines: [
        'Briar here is the quickest steed in the valley! Press [E] beside a horse to mount or dismount.',
        'You can ride across bridges and mountain trails, though boats are best for Mirrormere Lake.',
      ],
    },
    {
      id: 'fisher_gale',
      name: 'Fisher Gale',
      role: 'Harbor Master',
      x: 2932,
      y: 2338,
      dir: Math.PI * 0.5,
      cloak: '#2f6587',
      hair: '#7e8a96',
      bobOffset: 0.8,
      lines: [
        'The Saltwind Sloop is moored right off the main pier. Step onto the planks and press [E] to set sail!',
        'You can sail east around the lighthouse cape or steer upriver under the bridges straight into Mirrormere Lake.',
      ],
    },
    {
      id: 'keeper_mara',
      name: 'Keeper Mara',
      role: 'Lighthouse Keeper',
      x: 3632,
      y: 2494,
      dir: Math.PI,
      cloak: '#b3473a',
      hair: '#3a2d28',
      bobOffset: 1.7,
      lines: [
        'The sea mists are rolling in thick tonight, and the great beacon has gone dark!',
        'Stand beside the lighthouse tower or speak with me when you carry Ember Shards to rekindle the flame.',
      ],
    },
    {
      id: 'scholar_tovin',
      name: 'Scholar Tovin',
      role: 'Arcane Chronicler',
      x: 2816,
      y: 1455,
      dir: Math.PI * 0.4,
      cloak: '#66489c',
      hair: '#453c59',
      bobOffset: 2.6,
      lines: [
        'Feel the hum of the Crystal Spire! It resonates with the ancient shrine at the heart of Mirrormere.',
        'North of here lie Cragstone Highlands and the snow-clad switchbacks up to Frostcrown Observatory.',
      ],
    },
    {
      id: 'astronomer_lyra',
      name: 'Astronomer Lyra',
      role: 'Summit Keeper',
      x: 3558,
      y: 522,
      dir: Math.PI * 0.5,
      cloak: '#345a80',
      hair: '#ebe2cf',
      bobOffset: 0.5,
      lines: [
        'From Frostcrown Peak you can see all of Embervale laid out beneath the stars.',
        'Ring the Observatory Bell beside the dome whenever you are ready to awaken the valley!',
      ],
    },
  ];

  // Scattered Ember Shards (9 total; 3 needed for quest 2)
  const shardSpots = [
    { x: 675, y: 2195 },   // Sunpetal Glade
    { x: 895, y: 715 },    // Whispering Pines
    { x: 1640, y: 2375 },  // Sunken Ruins
    { x: 525, y: 1415 },   // Golden Acres
    { x: 2060, y: 1125 },  // Shrine Isle
    { x: 2845, y: 1465 },  // Crystal Spire
    { x: 3120, y: 940 },   // Cragstone Highlands
    { x: 3655, y: 2505 },  // Emberwatch Headland
    { x: 3480, y: 545 },   // Frostcrown Peak
  ];

  const collectibles = [];
  shardSpots.forEach((p, idx) => {
    collectibles.push({
      id: `shard_${idx}`,
      kind: 'shard',
      x: p.x,
      y: p.y,
      collected: false,
      bobOffset: idx * 0.8,
    });
  });

  // Gold Coins along paths and scenic corners
  const coinSpots = [
    { x: 960, y: 1615 }, { x: 1085, y: 1605 }, { x: 940, y: 1280 }, { x: 910, y: 990 },
    { x: 760, y: 1410 }, { x: 615, y: 1320 }, { x: 850, y: 1875 }, { x: 730, y: 2160 },
    { x: 1190, y: 2335 }, { x: 1580, y: 2360 }, { x: 1325, y: 1640 }, { x: 1515, y: 1675 },
    { x: 1655, y: 1360 }, { x: 1655, y: 1140 }, { x: 2150, y: 1560 }, { x: 2560, y: 1500 },
    { x: 2180, y: 2375 }, { x: 2560, y: 2320 }, { x: 2890, y: 2265 }, { x: 3250, y: 2350 },
    { x: 3485, y: 2425 }, { x: 2880, y: 1880 }, { x: 2980, y: 1120 }, { x: 3190, y: 860 },
    { x: 3400, y: 650 }, { x: 2010, y: 1090 }, { x: 2110, y: 1090 }, { x: 1250, y: 1520 },
  ];
  coinSpots.forEach((p, idx) => {
    collectibles.push({
      id: `coin_${idx}`,
      kind: 'coin',
      x: p.x,
      y: p.y,
      collected: false,
      bobOffset: idx * 0.5,
    });
  });

  // Wandering Slimes
  const slimeConfigs = [
    { x: 760, y: 860, variant: 'moss', color: '#45a85f' },
    { x: 1030, y: 740, variant: 'moss', color: '#45a85f' },
    { x: 640, y: 2050, variant: 'emerald', color: '#5ec962' },
    { x: 780, y: 2340, variant: 'emerald', color: '#5ec962' },
    { x: 1460, y: 2280, variant: 'moss', color: '#4ea373' },
    { x: 1750, y: 2450, variant: 'moss', color: '#4ea373' },
    { x: 2280, y: 1540, variant: 'emerald', color: '#5ec962' },
    { x: 2630, y: 1530, variant: 'cobalt', color: '#4f7be6' },
    { x: 2920, y: 1240, variant: 'cobalt', color: '#4f7be6' },
    { x: 3110, y: 980, variant: 'cobalt', color: '#4f7be6' },
    { x: 3290, y: 740, variant: 'frost', color: '#78c9f0' },
    { x: 3440, y: 580, variant: 'frost', color: '#78c9f0' },
    { x: 2640, y: 2240, variant: 'emerald', color: '#5ec962' },
    { x: 3340, y: 2375, variant: 'cobalt', color: '#4f7be6' },
  ];

  const slimes = slimeConfigs.map((cfg, idx) => ({
    id: `slime_${idx}`,
    homeX: cfg.x,
    homeY: cfg.y,
    x: cfg.x,
    y: cfg.y,
    vx: 0,
    vy: 0,
    variant: cfg.variant,
    color: cfg.color,
    hp: cfg.variant === 'cobalt' || cfg.variant === 'frost' ? 3 : 2,
    maxHp: cfg.variant === 'cobalt' || cfg.variant === 'frost' ? 3 : 2,
    alive: true,
    respawnTimer: 0,
    hitFlash: 0,
    hopPhase: rng() * Math.PI * 2,
    patrolAngle: rng() * Math.PI * 2,
    patrolTimer: 1 + rng() * 2,
  }));

  const particles = [];
  const floatingTexts = [];
  const ambientMotes = [];
  for (let i = 0; i < 95; i++) {
    ambientMotes.push({
      x: rng() * world.width,
      y: rng() * world.height,
      vx: -8 + rng() * 16,
      vy: -6 + rng() * 12,
      phase: rng() * Math.PI * 2,
      size: 1.5 + rng() * 2.5,
    });
  }

  return {
    player,
    horses,
    boats,
    npcs,
    collectibles,
    slimes,
    particles,
    floatingTexts,
    ambientMotes,
  };
}

/** Spawn burst particles in world space. */
export function spawnParticles(state, x, y, color, count = 10, speed = 75, life = 0.55) {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const sp = speed * (0.45 + Math.random() * 0.65);
    state.entities.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      color,
      size: 2.5 + Math.random() * 2.5,
      life,
      maxLife: life,
    });
  }
}

/** Spawn floating world text feedback. */
export function spawnFloatingText(state, x, y, text, color = '#fff2a6') {
  state.entities.floatingTexts.push({
    x,
    y,
    text,
    color,
    life: 1.25,
    maxLife: 1.25,
  });
}

/** Find a safe walkable shore spot around (bx, by) for disembarking a boat. */
function findShoreSpot(world, bx, by) {
  const radii = [28, 44, 62, 78];
  for (const r of radii) {
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16;
      const tx = bx + Math.cos(a) * r;
      const ty = by + Math.sin(a) * r;
      if (tx < 35 || ty < 35 || tx > world.width - 35 || ty > world.height - 35) continue;
      if (!world.isWaterBlockedForLand(tx, ty)) {
        const res = world.resolveLandCollisions(tx, ty, 13, false);
        if (!world.isWaterBlockedForLand(res.x, res.y)) {
          return { x: res.x, y: res.y };
        }
      }
    }
  }
  return null;
}

/**
 * Determine the nearest valid [E] context action at the player's current position.
 */
export function getContextAction(state) {
  const { player, horses, boats, npcs } = state.entities;
  const q = getActiveQuest(state.quests);

  if (player.vehicle === 'horse') {
    return { kind: 'dismount_horse', label: '[E] Dismount Horse' };
  }

  if (player.vehicle === 'boat') {
    // Check Shrine Isle interaction directly if close enough or shore disembark
    const shore = findShoreSpot(state.world, player.x, player.y);
    if (shore) {
      return { kind: 'disembark_boat', label: '[E] Disembark Boat', shore };
    }
    return null;
  }

  // Interactive quest landmarks
  if (dist(player.x, player.y, 3695, 2465) < 72 && !state.quests.lighthouseLit) {
    return { kind: 'light_lighthouse', label: '[E] Light Beacon' };
  }
  if (dist(player.x, player.y, 2060, 1082) < 75 && !state.quests.shrineBlessed) {
    return { kind: 'commune_shrine', label: '[E] Commune at Shrine' };
  }
  if (dist(player.x, player.y, 3560, 500) < 72 && !state.quests.bellRung) {
    return { kind: 'ring_bell', label: '[E] Ring Observatory Bell' };
  }

  // NPCs
  let nearestNpc = null;
  let npcDist = 66;
  for (const npc of npcs) {
    const d = dist(player.x, player.y, npc.x, npc.y);
    if (d < npcDist) {
      npcDist = d;
      nearestNpc = npc;
    }
  }
  if (nearestNpc) {
    const tag = q && q.id === 'meet_elder' && nearestNpc.id === 'elder_rowan' ? ' (!)' : '';
    return { kind: 'talk', npc: nearestNpc, label: `[E] Talk to ${nearestNpc.name}${tag}` };
  }

  // Boats
  for (const boat of boats) {
    if (dist(player.x, player.y, boat.x, boat.y) < 74) {
      return { kind: 'board_boat', boat, label: `[E] Sail ${boat.name}` };
    }
  }

  // Horses
  for (const horse of horses) {
    if (dist(player.x, player.y, horse.x, horse.y) < 58) {
      return { kind: 'mount_horse', horse, label: `[E] Ride ${horse.name}` };
    }
  }

  // Signposts
  for (const sign of state.world.signposts) {
    if (dist(player.x, player.y, sign.x, sign.y) < 52) {
      return { kind: 'read_sign', sign, label: '[E] Read Signpost' };
    }
  }

  return null;
}

/**
 * Trigger the active [E] context action.
 */
export function performInteract(state) {
  const action = getContextAction(state);
  if (!action) return false;

  const { player, horses, boats } = state.entities;
  const activeQ = getActiveQuest(state.quests);

  if (action.kind === 'talk') {
    const npc = action.npc;
    state.audio.playTalk();
    state.dialogue = {
      speaker: npc.name,
      role: npc.role,
      lines: [...npc.lines],
      index: 0,
      onFinish: () => {
        if (activeQ && activeQ.id === 'meet_elder' && npc.id === 'elder_rowan') {
          completeCurrentQuest(state);
          spawnParticles(state, npc.x, npc.y, '#ffd86b', 16, 85, 0.7);
        } else if (activeQ && activeQ.id === 'light_lighthouse' && npc.id === 'keeper_mara') {
          state.quests.lighthouseLit = true;
          completeCurrentQuest(state);
          spawnParticles(state, 3695, 2440, '#ffe378', 24, 110, 0.9);
        }
      },
    };
    return true;
  }

  if (action.kind === 'light_lighthouse') {
    state.quests.lighthouseLit = true;
    spawnParticles(state, 3695, 2440, '#ffe378', 26, 115, 0.95);
    spawnFloatingText(state, 3695, 2410, 'Lighthouse Ignited!', '#ffe378');
    if (activeQ && activeQ.id === 'light_lighthouse') {
      completeCurrentQuest(state);
    } else {
      state.audio.playQuestComplete();
    }
    return true;
  }

  if (action.kind === 'commune_shrine') {
    state.quests.shrineBlessed = true;
    spawnParticles(state, 2060, 1055, '#72f5d8', 26, 115, 0.95);
    spawnFloatingText(state, 2060, 1030, 'Shrine Awakened!', '#72f5d8');
    if (activeQ && activeQ.id === 'shrine_voyage') {
      completeCurrentQuest(state);
    } else {
      state.audio.playQuestComplete();
    }
    return true;
  }

  if (action.kind === 'ring_bell') {
    state.quests.bellRung = true;
    state.audio.playBell();
    spawnParticles(state, 3560, 470, '#ffe98a', 30, 125, 1.0);
    spawnFloatingText(state, 3560, 445, 'Observatory Bell Rung!', '#ffe98a');
    if (activeQ && activeQ.id === 'observatory_bell') {
      completeCurrentQuest(state);
    }
    return true;
  }

  if (action.kind === 'read_sign') {
    state.audio.playTalk();
    state.dialogue = {
      speaker: 'Trail Signpost',
      role: 'Embervale Roads',
      lines: [action.sign.text],
      index: 0,
      onFinish: null,
    };
    return true;
  }

  if (action.kind === 'mount_horse') {
    player.vehicle = 'horse';
    player.vehicleId = action.horse.id;
    player.x = action.horse.x;
    player.y = action.horse.y;
    player.targetPos = null;
    state.audio.playHoof();
    spawnParticles(state, player.x, player.y, '#e3cfa6', 8, 55, 0.4);
    return true;
  }

  if (action.kind === 'dismount_horse') {
    const horse = horses.find((h) => h.id === player.vehicleId);
    if (horse) {
      horse.x = player.x;
      horse.y = player.y;
      horse.dir = player.dir;
    }
    player.vehicle = null;
    player.vehicleId = null;
    player.x += Math.cos(player.dir + Math.PI * 0.5) * 18;
    player.y += Math.sin(player.dir + Math.PI * 0.5) * 18;
    const res = state.world.resolveLandCollisions(player.x, player.y, player.radius, false);
    if (!state.world.isWaterBlockedForLand(res.x, res.y)) {
      player.x = res.x;
      player.y = res.y;
    }
    return true;
  }

  if (action.kind === 'board_boat') {
    player.vehicle = 'boat';
    player.vehicleId = action.boat.id;
    player.x = action.boat.x;
    player.y = action.boat.y;
    player.dir = action.boat.dir;
    player.targetPos = null;
    state.audio.playSplash();
    spawnParticles(state, player.x, player.y, '#c7f0ff', 10, 65, 0.5);
    return true;
  }

  if (action.kind === 'disembark_boat') {
    const boat = boats.find((b) => b.id === player.vehicleId);
    if (boat) {
      boat.x = player.x;
      boat.y = player.y;
      boat.dir = player.dir;
    }
    player.vehicle = null;
    player.vehicleId = null;
    player.x = action.shore.x;
    player.y = action.shore.y;
    player.targetPos = null;
    state.audio.playStep();
    return true;
  }

  return false;
}

/**
 * Trigger player's sword swing if off cooldown and on foot.
 */
export function performSwordSwing(state) {
  const { player, slimes } = state.entities;
  if (player.vehicle === 'boat' || player.attackCooldown > 0) return;

  player.attackTimer = 0.22;
  player.attackCooldown = 0.36;
  state.audio.playSword();

  const reach = 52;
  for (const s of slimes) {
    if (!s.alive) continue;
    const d = dist(player.x, player.y, s.x, s.y);
    if (d > reach) continue;
    const angleToSlime = Math.atan2(s.y - player.y, s.x - player.x);
    let diff = Math.abs(angleToSlime - player.dir);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < 1.35 || d < 26) {
      s.hp -= 1;
      s.hitFlash = 0.18;
      const kb = 165;
      const nx = d > 0.01 ? (s.x - player.x) / d : Math.cos(player.dir);
      const ny = d > 0.01 ? (s.y - player.y) / d : Math.sin(player.dir);
      s.vx = nx * kb;
      s.vy = ny * kb;
      state.audio.playHit();
      spawnParticles(state, s.x, s.y, '#ffffff', 8, 90, 0.35);

      if (s.hp <= 0) {
        s.alive = false;
        s.respawnTimer = 35;
        spawnParticles(state, s.x, s.y, s.color, 16, 110, 0.6);
        // Drop reward
        const dropRoll = Math.random();
        if (dropRoll < 0.45 && player.hp < player.maxHp) {
          state.entities.collectibles.push({
            id: `drop_${Date.now()}_${Math.random()}`,
            kind: 'heart',
            x: s.x,
            y: s.y,
            collected: false,
            bobOffset: 0,
          });
        } else {
          state.entities.collectibles.push({
            id: `drop_${Date.now()}_${Math.random()}`,
            kind: 'coin',
            x: s.x,
            y: s.y,
            collected: false,
            bobOffset: 0,
          });
        }
      }
    }
  }
}

/**
 * Step all entities, movement, AI, collectibles, and particles by dt seconds.
 */
export function updateEntities(state, dt) {
  const { world, input } = state;
  const { player, horses, boats, slimes, collectibles, particles, floatingTexts, ambientMotes } = state.entities;

  if (player.attackTimer > 0) player.attackTimer = Math.max(0, player.attackTimer - dt);
  if (player.attackCooldown > 0) player.attackCooldown = Math.max(0, player.attackCooldown - dt);
  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);

  // Movement vector from keyboard or click-to-move
  let { mx, my } = input.getMoveAxes();
  if (mx !== 0 || my !== 0) {
    player.targetPos = null;
  } else if (player.targetPos) {
    const dx = player.targetPos.x - player.x;
    const dy = player.targetPos.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 10) {
      player.targetPos = null;
    } else {
      mx = dx / d;
      my = dy / d;
    }
  }

  const moving = Math.hypot(mx, my) > 0.05;
  const wantsSprint = input.isDown('Shift') && moving && player.vehicle !== 'boat';
  let sprinting = false;
  if (wantsSprint && player.stamina > 4) {
    sprinting = true;
    player.stamina = Math.max(0, player.stamina - 34 * dt);
  } else {
    player.stamina = Math.min(player.maxStamina, player.stamina + (moving ? 14 : 26) * dt);
  }

  let baseSpeed = 155;
  if (player.vehicle === 'horse') baseSpeed = 258;
  else if (player.vehicle === 'boat') baseSpeed = 215;
  if (sprinting) baseSpeed *= player.vehicle === 'horse' ? 1.28 : 1.45;

  if (moving) {
    player.dir = Math.atan2(my, mx);
    player.walkCycle += dt * (sprinting ? 14 : 9.5);
    const stepX = player.x + mx * baseSpeed * dt;
    const stepY = player.y + my * baseSpeed * dt;

    if (player.vehicle === 'boat') {
      // Try full move, then axis slides along coastline
      if (world.isSailable(stepX, stepY)) {
        player.x = stepX;
        player.y = stepY;
      } else if (world.isSailable(stepX, player.y)) {
        player.x = stepX;
      } else if (world.isSailable(player.x, stepY)) {
        player.y = stepY;
      }
      const activeBoat = boats.find((b) => b.id === player.vehicleId);
      if (activeBoat) {
        activeBoat.x = player.x;
        activeBoat.y = player.y;
        activeBoat.dir = player.dir;
        activeBoat.wakeTimer -= dt;
        if (activeBoat.wakeTimer <= 0) {
          activeBoat.wakeTimer = 0.09;
          particles.push({
            x: player.x - Math.cos(player.dir) * 18 + (Math.random() - 0.5) * 8,
            y: player.y - Math.sin(player.dir) * 18 + (Math.random() - 0.5) * 8,
            vx: -Math.cos(player.dir) * 18,
            vy: -Math.sin(player.dir) * 18,
            color: 'rgba(225, 248, 255, 0.85)',
            size: 4.5,
            life: 0.7,
            maxLife: 0.7,
          });
        }
      }
    } else {
      // Land movement with axis slide around rivers/buildings
      const tryMove = (tx, ty) => {
        if (world.isWaterBlockedForLand(tx, ty)) return false;
        const res = world.resolveLandCollisions(tx, ty, player.radius, false);
        if (world.isWaterBlockedForLand(res.x, res.y)) return false;
        player.x = res.x;
        player.y = res.y;
        return true;
      };
      if (!tryMove(stepX, stepY)) {
        if (!tryMove(stepX, player.y)) {
          tryMove(player.x, stepY);
        }
      }

      if (player.vehicle === 'horse') {
        const horse = horses.find((h) => h.id === player.vehicleId);
        if (horse) {
          horse.x = player.x;
          horse.y = player.y;
          horse.dir = player.dir;
          horse.gallop += dt * (sprinting ? 18 : 13);
        }
      }

      player.stepAccum += dt * (sprinting ? 1.45 : 1);
      if (player.stepAccum >= (player.vehicle === 'horse' ? 0.22 : 0.32)) {
        player.stepAccum = 0;
        if (player.vehicle === 'horse') {
          state.audio.playHoof();
          particles.push({
            x: player.x - Math.cos(player.dir) * 12,
            y: player.y + 8,
            vx: (Math.random() - 0.5) * 18,
            vy: -10 - Math.random() * 12,
            color: 'rgba(205, 186, 146, 0.65)',
            size: 3.5,
            life: 0.38,
            maxLife: 0.38,
          });
        } else {
          state.audio.playStep();
        }
      }
    }
  }

  // Collectibles
  const activeQ = getActiveQuest(state.quests);
  for (const c of collectibles) {
    if (c.collected) continue;
    if (dist(player.x, player.y, c.x, c.y) < 28) {
      c.collected = true;
      if (c.kind === 'shard') {
        player.shards += 1;
        state.quests.shardsForQuest += 1;
        state.audio.playPickup();
        spawnParticles(state, c.x, c.y, '#ff9f43', 14, 95, 0.65);
        spawnFloatingText(state, c.x, c.y - 12, '+1 Ember Shard', '#ffb35c');
        if (activeQ && activeQ.id === 'gather_shards' && state.quests.shardsForQuest >= activeQ.requiredCount) {
          completeCurrentQuest(state);
        }
      } else if (c.kind === 'coin') {
        player.coins += 1;
        state.audio.playPickup();
        spawnParticles(state, c.x, c.y, '#ffe066', 8, 70, 0.45);
        spawnFloatingText(state, c.x, c.y - 10, '+1 Coin', '#ffe066');
      } else if (c.kind === 'heart') {
        player.hp = Math.min(player.maxHp, player.hp + 1);
        state.audio.playHeart();
        spawnParticles(state, c.x, c.y, '#ff6b81', 10, 75, 0.5);
        spawnFloatingText(state, c.x, c.y - 10, '+1 Heart', '#ff7b8d');
      }
    }
  }

  // Slimes AI & Player Damage
  for (const s of slimes) {
    if (!s.alive) {
      s.respawnTimer -= dt;
      if (s.respawnTimer <= 0) {
        s.alive = true;
        s.hp = s.maxHp;
        s.x = s.homeX;
        s.y = s.homeY;
        s.vx = 0;
        s.vy = 0;
      }
      continue;
    }

    if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt);
    s.hopPhase += dt * 4.5;

    const dToPlayer = dist(s.x, s.y, player.x, player.y);
    const dToHome = dist(s.x, s.y, s.homeX, s.homeY);

    let tx = s.vx;
    let ty = s.vy;
    s.vx *= Math.pow(0.02, dt);
    s.vy *= Math.pow(0.02, dt);

    if (dToPlayer < 235 && player.vehicle !== 'boat' && dToHome < 360) {
      const ang = Math.atan2(player.y - s.y, player.x - s.x);
      const speed = 64 + Math.max(0, Math.sin(s.hopPhase)) * 32;
      tx += Math.cos(ang) * speed;
      ty += Math.sin(ang) * speed;
    } else {
      s.patrolTimer -= dt;
      if (s.patrolTimer <= 0) {
        s.patrolTimer = 1.6 + Math.random() * 2.2;
        s.patrolAngle = dToHome > 130
          ? Math.atan2(s.homeY - s.y, s.homeX - s.x)
          : Math.random() * Math.PI * 2;
      }
      tx += Math.cos(s.patrolAngle) * 28;
      ty += Math.sin(s.patrolAngle) * 28;
    }

    const nx = s.x + tx * dt;
    const ny = s.y + ty * dt;
    if (!world.isWaterBlockedForLand(nx, ny)) {
      const res = world.resolveLandCollisions(nx, ny, 12, false);
      s.x = res.x;
      s.y = res.y;
    }

    // Contact damage
    if (dToPlayer < 22 && player.invulnTimer <= 0 && player.vehicle !== 'boat') {
      player.hp = Math.max(0, player.hp - 1);
      player.invulnTimer = 1.05;
      state.audio.playHit();
      spawnParticles(state, player.x, player.y, '#ff5252', 10, 90, 0.45);
      spawnFloatingText(state, player.x, player.y - 18, '-1 Heart', '#ff7b8d');
      if (player.hp <= 0) {
        // Gentle respawn at Hearthbrook Village with full hearts
        player.hp = player.maxHp;
        player.vehicle = null;
        player.vehicleId = null;
        player.x = 1020;
        player.y = 1585;
        player.targetPos = null;
        spawnFloatingText(state, player.x, player.y - 24, 'Revived at Hearthbrook!', '#ffe066');
      }
    }
  }

  // Particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  // Floating Texts
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const f = floatingTexts[i];
    f.y -= 26 * dt;
    f.life -= dt;
    if (f.life <= 0) floatingTexts.splice(i, 1);
  }

  // Ambient Drifting Motes (pollen / fireflies / snow)
  for (const m of ambientMotes) {
    m.phase += dt * 1.4;
    m.x = (m.x + m.vx * dt + world.width) % world.width;
    m.y = (m.y + m.vy * dt + world.height) % world.height;
  }

  // Quest completion banner timer
  if (state.quests.justCompletedBanner) {
    state.quests.justCompletedBanner.timer -= dt;
    if (state.quests.justCompletedBanner.timer <= 0) {
      state.quests.justCompletedBanner = null;
    }
  }
}
