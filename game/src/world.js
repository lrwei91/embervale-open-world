/**
 * Embervale world definition: biomes, river/lake/bay hydrology, road network,
 * bridges, signposts, buildings, trees, rocks, lamps, and named landmarks.
 */
import { createRng, dist, fbm2D, pointToSegment, smoothstep } from './rng.js';

export const WORLD_WIDTH = 4200;
export const WORLD_HEIGHT = 3000;

/** Named landmarks across Embervale with banner radii and map labels. */
export const LANDMARKS = [
  {
    id: 'village',
    name: 'Hearthbrook Village',
    subtitle: 'Heart of the Valley',
    x: 1020,
    y: 1540,
    radius: 360,
    icon: 'village',
  },
  {
    id: 'farmland',
    name: 'Golden Acres',
    subtitle: 'Village Farmlands',
    x: 560,
    y: 1320,
    radius: 250,
    icon: 'farm',
  },
  {
    id: 'pines',
    name: 'Whispering Pines',
    subtitle: 'Ancient Evergreen Woods',
    x: 880,
    y: 660,
    radius: 420,
    icon: 'forest',
  },
  {
    id: 'glade',
    name: 'Sunpetal Glade',
    subtitle: 'Wildflower Meadows',
    x: 680,
    y: 2240,
    radius: 360,
    icon: 'flower',
  },
  {
    id: 'shrine',
    name: 'Mirrormere & Shrine Isle',
    subtitle: 'Sacred Lake Sanctuary',
    x: 2060,
    y: 1080,
    radius: 400,
    icon: 'shrine',
  },
  {
    id: 'ruins',
    name: 'Sunken Ruins',
    subtitle: 'Remnants of Old Embervale',
    x: 1640,
    y: 2380,
    radius: 260,
    icon: 'ruins',
  },
  {
    id: 'harbor',
    name: 'Saltwind Harbor',
    subtitle: 'Port of the Southern Bay',
    x: 2940,
    y: 2260,
    radius: 300,
    icon: 'harbor',
  },
  {
    id: 'lighthouse',
    name: 'Emberwatch Lighthouse',
    subtitle: 'Beacon of the Sea',
    x: 3680,
    y: 2460,
    radius: 230,
    icon: 'lighthouse',
  },
  {
    id: 'spire',
    name: 'Crystal Spire',
    subtitle: 'Resonant Aether Monolith',
    x: 2820,
    y: 1420,
    radius: 250,
    icon: 'spire',
  },
  {
    id: 'observatory',
    name: 'Frostcrown Observatory',
    subtitle: 'Summit of the High Peaks',
    x: 3560,
    y: 480,
    radius: 270,
    icon: 'observatory',
  },
];

/** Centerline of Silverflow River from Mirrormere Lake to Saltwind Bay. */
export const RIVER_PATH = [
  { x: 1900, y: 1290 },
  { x: 1700, y: 1440 },
  { x: 1510, y: 1660 },
  { x: 1530, y: 1950 },
  { x: 1790, y: 2210 },
  { x: 2240, y: 2400 },
  { x: 2680, y: 2480 },
];

/** Road polylines connecting landmarks cleanly across the valley. */
export const ROAD_PATHS = [
  // Hearthbrook Village to Whispering Pines
  [
    { x: 1010, y: 1520 },
    { x: 960, y: 1250 },
    { x: 910, y: 980 },
    { x: 880, y: 690 },
  ],
  // Hearthbrook Village to Farmland
  [
    { x: 960, y: 1500 },
    { x: 780, y: 1420 },
    { x: 590, y: 1350 },
  ],
  // Hearthbrook Village to Sunpetal Glade
  [
    { x: 980, y: 1580 },
    { x: 850, y: 1880 },
    { x: 690, y: 2220 },
  ],
  // Sunpetal Glade to Sunken Ruins
  [
    { x: 710, y: 2250 },
    { x: 1180, y: 2340 },
    { x: 1620, y: 2370 },
  ],
  // Village east across Silverflow Bridge toward Mirrormere Pier & Crystal Spire
  [
    { x: 1050, y: 1550 },
    { x: 1320, y: 1640 },
    { x: 1515, y: 1675 },
    { x: 1650, y: 1610 },
    { x: 1655, y: 1120 },
  ],
  // Branch from east bank to Crystal Spire
  [
    { x: 1650, y: 1610 },
    { x: 2150, y: 1560 },
    { x: 2560, y: 1500 },
    { x: 2810, y: 1430 },
  ],
  // Crystal Spire northeast through Cragstone Highlands to Frostcrown Observatory
  [
    { x: 2830, y: 1400 },
    { x: 2980, y: 1120 },
    { x: 3180, y: 860 },
    { x: 3390, y: 650 },
    { x: 3560, y: 500 },
  ],
  // Sunken Ruins east across Southern Bridge to Saltwind Harbor
  [
    { x: 1640, y: 2370 },
    { x: 1920, y: 2340 },
    { x: 2180, y: 2375 },
    { x: 2560, y: 2320 },
    { x: 2930, y: 2270 },
  ],
  // Saltwind Harbor to Emberwatch Lighthouse causeway
  [
    { x: 2960, y: 2280 },
    { x: 3250, y: 2350 },
    { x: 3480, y: 2420 },
    { x: 3670, y: 2460 },
  ],
  // Crystal Spire south to Saltwind Harbor
  [
    { x: 2820, y: 1460 },
    { x: 2880, y: 1880 },
    { x: 2935, y: 2240 },
  ],
];

/** Bridges spanning Silverflow River along roads (walkable & sailable underneath). */
export const BRIDGES = [
  { x: 1515, y: 1672, angle: 0.18, length: 155, width: 64, name: 'Silverflow Crossing' },
  { x: 2180, y: 2372, angle: 0.28, length: 165, width: 64, name: 'Southwind Bridge' },
];

/**
 * Create the deterministic Embervale world instance.
 * @param {number} seed
 */
export function createWorld(seed) {
  const rng = createRng(seed);

  /** Measure distance to Silverflow River centerline. */
  function riverInfo(x, y) {
    let minDist = Infinity;
    let closestT = 0;
    for (let i = 0; i < RIVER_PATH.length - 1; i++) {
      const a = RIVER_PATH[i];
      const b = RIVER_PATH[i + 1];
      const res = pointToSegment(x, y, a.x, a.y, b.x, b.y);
      if (res.dist < minDist) {
        minDist = res.dist;
        closestT = (i + res.t) / (RIVER_PATH.length - 1);
      }
    }
    const halfWidth = 54 + closestT * 24 + Math.sin(x * 0.012 + y * 0.011) * 6;
    return { dist: minDist, halfWidth, isRiver: minDist < halfWidth };
  }

  /** Measure Mirrormere Lake and central Shrine Isle. */
  function lakeInfo(x, y) {
    const dx = (x - 2060) / 425;
    const dy = (y - 1080) / 315;
    const wobble = (fbm2D(x * 0.004, y * 0.004, seed + 11, 2) - 0.5) * 0.16;
    const lakeVal = Math.hypot(dx, dy) + wobble;

    const idx = (x - 2060) / 132;
    const idy = (y - 1080) / 108;
    const isleVal = Math.hypot(idx, idy) + wobble * 0.5;

    const inLake = lakeVal < 1.0;
    const onIsle = isleVal < 1.0;
    return { inLake, onIsle, lakeVal, isleVal };
  }

  /** Measure Saltwind Bay & Eastern Sea vs Lighthouse peninsula. */
  function oceanInfo(x, y) {
    // Lighthouse headland & causeway stay dry land
    const causeway = pointToSegment(x, y, 2940, 2270, 3680, 2460);
    const causewayHalf = 74 + Math.sin(x * 0.02) * 8;
    const onPeninsula = causeway.dist < causewayHalf || dist(x, y, 3680, 2460) < 138;

    const coastNoise = (fbm2D(x * 0.0032, y * 0.0032, seed + 29, 3) - 0.5) * 160;
    // Smooth diagonal coastline curving into Saltwind Bay instead of a vertical cut
    const bayCurve = 2360 + coastNoise - Math.max(0, (x - 2520) * 0.14) + Math.max(0, (2560 - x) * 1.15);
    const eastCoast = x > 3835 + coastNoise * 0.7 && y > 1580 - coastNoise * 0.4;
    const southBay = y > bayCurve && x > 1950;
    const isOcean = (southBay || eastCoast) && !onPeninsula;
    const nearCoast = !isOcean && ((y > bayCurve - 95 && x > 1950) || (x > 3735 && y > 1520) || onPeninsula);
    return { isOcean, onPeninsula, nearCoast };
  }

  /** Check whether (x, y) sits on a walkable river bridge deck. */
  function getBridgeAt(x, y) {
    for (const br of BRIDGES) {
      const dx = x - br.x;
      const dy = y - br.y;
      const cos = Math.cos(-br.angle);
      const sin = Math.sin(-br.angle);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= br.length * 0.52 && Math.abs(ly) <= br.width * 0.52) {
        return br;
      }
    }
    return null;
  }

  /** Distance from (x, y) to the nearest road segment. */
  function getNearestRoadDist(x, y) {
    let minD = Infinity;
    for (const path of ROAD_PATHS) {
      for (let i = 0; i < path.length - 1; i++) {
        const res = pointToSegment(x, y, path[i].x, path[i].y, path[i + 1].x, path[i + 1].y);
        if (res.dist < minD) minD = res.dist;
      }
    }
    return minD;
  }

  /** Determine raw hydrology water presence (ignoring bridges). */
  function isWaterRaw(x, y) {
    const lake = lakeInfo(x, y);
    if (lake.inLake && !lake.onIsle) return 'lake';
    const oc = oceanInfo(x, y);
    if (oc.isOcean) return 'ocean';
    const riv = riverInfo(x, y);
    if (riv.isRiver && !lake.onIsle) return 'river';
    return null;
  }

  /** True if a boat can float at (x, y). Boats pass under bridges! */
  function isSailable(x, y) {
    if (x < 40 || y < 40 || x > WORLD_WIDTH - 40 || y > WORLD_HEIGHT - 40) return false;
    return isWaterRaw(x, y) !== null;
  }

  /** Check whether (x, y) sits on a walkable wooden pier. */
  function getPierAt(x, y) {
    for (const p of piers) {
      const dx = x - p.x;
      const dy = y - p.y;
      const cos = Math.cos(-p.angle);
      const sin = Math.sin(-p.angle);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= p.w * 0.54 && Math.abs(ly) <= p.h * 0.56) {
        return p;
      }
    }
    return null;
  }

  /** True if walking/horse is blocked by water (bridges & piers allow crossing). */
  function isWaterBlockedForLand(x, y) {
    if (getBridgeAt(x, y) || getPierAt(x, y)) return false;
    return isWaterRaw(x, y) !== null;
  }

  /** Domain-warped coordinates so biomes form natural valleys, spurs, and groves. */
  function warpCoords(x, y) {
    const wx = x + (fbm2D(x * 0.0017, y * 0.0017, seed + 31, 3) - 0.5) * 340;
    const wy = y + (fbm2D(x * 0.0017, y * 0.0017, seed + 73, 3) - 0.5) * 290;
    return { wx, wy };
  }

  /** Classify the biome at world coordinates (x, y). */
  function getBiomeAt(x, y) {
    const w = isWaterRaw(x, y);
    if (w) return w;

    const lake = lakeInfo(x, y);
    const oc = oceanInfo(x, y);
    const riv = riverInfo(x, y);

    if (oc.nearCoast || (!lake.onIsle && lake.lakeVal < 1.09) || riv.dist < riv.halfWidth + 24) {
      return 'sand';
    }

    const { wx, wy } = warpCoords(x, y);
    const detail = (fbm2D(x * 0.0045, y * 0.0045, seed + 51, 2) - 0.5) * 110;

    if (dist(wx, wy, 3560, 480) < 430 + detail * 0.7) {
      return 'snow';
    }
    const highlandDist = Math.hypot((wx - 3290) / 760, (wy - 760) / 680);
    if (highlandDist < 1.0 + detail / 700) {
      return 'highlands';
    }
    if (Math.hypot((wx - 555) / 260, (wy - 1335) / 215) < 1.0 + detail / 450) {
      return 'farmland';
    }
    if (Math.hypot((wx - 680) / 380, (wy - 2240) / 310) < 1.0 + detail / 520) {
      return 'flower_field';
    }
    const pineDist = Math.hypot((wx - 840) / 680, (wy - 560) / 450);
    const eastGrove = Math.hypot((wx - 1560) / 240, (wy - 780) / 230);
    if (pineDist < 1.0 + detail / 520 || eastGrove < 0.85) {
      return 'pine_forest';
    }
    return 'meadow';
  }

  /** Find named landmark containing (x, y), if any. */
  function getLandmarkAt(x, y) {
    let best = null;
    let bestRatio = 1;
    for (const lm of LANDMARKS) {
      const r = dist(x, y, lm.x, lm.y) / lm.radius;
      if (r < bestRatio) {
        bestRatio = r;
        best = lm;
      }
    }
    return best;
  }

  // Hand-placed buildings & landmark structures
  const buildings = [
    // Hearthbrook Village
    { id: 'inn', kind: 'inn', name: 'The Copper Kettle Inn', x: 1090, y: 1410, w: 126, h: 82, roof: '#9b4232', wall: '#efe2c8' },
    { id: 'windmill', kind: 'windmill', name: 'Hearthbrook Windmill', x: 840, y: 1390, w: 72, h: 72, roof: '#7c4c34', wall: '#dfd2b8' },
    { id: 'house_north', kind: 'house', name: 'Miller Cottage', x: 1055, y: 1270, w: 84, h: 62, roof: '#5c788c', wall: '#efe2c8' },
    { id: 'house_northeast', kind: 'house', name: 'Herbalist Hut', x: 1255, y: 1345, w: 80, h: 60, roof: '#6b824d', wall: '#e8d8b7' },
    { id: 'house_elder', kind: 'house', name: "Elder Rowan's Cottage", x: 892, y: 1482, w: 86, h: 66, roof: '#5a734b', wall: '#ebdcb9' },
    { id: 'house_west', kind: 'house', name: 'Weaver House', x: 785, y: 1590, w: 82, h: 64, roof: '#8f523a', wall: '#e8d7b6' },
    { id: 'house_south', kind: 'house', name: 'Bakery Cottage', x: 1125, y: 1665, w: 84, h: 64, roof: '#657a8a', wall: '#ece0c4' },
    { id: 'stable', kind: 'stable', name: 'Village Stables', x: 1225, y: 1550, w: 98, h: 64, roof: '#7b5336', wall: '#b88b5a' },
    { id: 'stall_1', kind: 'stall', name: 'Fruit Stall', x: 985, y: 1565, w: 50, h: 34, roof: '#c84b3b', wall: '#8f623c' },
    { id: 'stall_2', kind: 'stall', name: 'Spice Stall', x: 1055, y: 1565, w: 50, h: 34, roof: '#3c78a8', wall: '#8f623c' },
    { id: 'well', kind: 'well', name: 'Village Well', x: 1020, y: 1628, w: 36, h: 36, roof: '#6b4d37', wall: '#94989c' },
    // Farmland barn
    { id: 'barn', kind: 'house', name: 'Golden Acres Barn', x: 540, y: 1255, w: 106, h: 74, roof: '#a53a2a', wall: '#b84938' },
    // Whispering Pines ranger cabin
    { id: 'cabin', kind: 'house', name: 'Woodland Cabin', x: 860, y: 615, w: 84, h: 62, roof: '#4e6340', wall: '#9f754d' },
    // Saltwind Harbor
    { id: 'harbor_office', kind: 'house', name: 'Harbormaster Hall', x: 2945, y: 2170, w: 104, h: 72, roof: '#3d6b85', wall: '#e7dcc2' },
    { id: 'harbor_warehouse', kind: 'house', name: 'Saltwind Boathouse', x: 2795, y: 2205, w: 92, h: 64, roof: '#6f543e', wall: '#d5c4a1' },
    // Emberwatch Lighthouse
    { id: 'lighthouse', kind: 'lighthouse', name: 'Emberwatch Lighthouse', x: 3695, y: 2440, w: 66, h: 66, roof: '#c93c32', wall: '#f2ede2' },
    { id: 'keeper_cottage', kind: 'house', name: "Keeper's Cottage", x: 3538, y: 2450, w: 78, h: 58, roof: '#4c6d7e', wall: '#eae0cc' },
    // Shrine Isle
    { id: 'shrine', kind: 'shrine', name: 'Forest Shrine', x: 2060, y: 1045, w: 74, h: 64, roof: '#4d7a6e', wall: '#9fa8a3' },
    // Crystal Spire
    { id: 'spire', kind: 'spire', name: 'Crystal Spire', x: 2820, y: 1390, w: 68, h: 68, roof: '#7ce8ff', wall: '#6b4cb8' },
    // Frostcrown Observatory
    { id: 'observatory', kind: 'observatory', name: 'Frostcrown Observatory', x: 3560, y: 455, w: 112, h: 92, roof: '#4a778d', wall: '#d5dce3' },
  ];

  /** Wooden piers for boarding boats safely from shore. */
  const piers = [
    { x: 1658, y: 1105, w: 94, h: 32, angle: 0, label: 'Mirrormere Pier' },
    { x: 1455, y: 1620, w: 76, h: 30, angle: 0.25, label: 'Village River Dock' },
    { x: 2915, y: 2385, w: 34, h: 120, angle: 0, label: 'Saltwind Main Pier' },
    { x: 3045, y: 2385, w: 30, h: 110, angle: 0, label: 'Saltwind East Pier' },
  ];

  /** Sunken Ruins architectural props. */
  const ruins = [
    { kind: 'pillar', x: 1585, y: 2335, broken: false },
    { kind: 'pillar', x: 1695, y: 2335, broken: true },
    { kind: 'pillar', x: 1585, y: 2430, broken: true },
    { kind: 'pillar', x: 1695, y: 2430, broken: false },
    { kind: 'arch', x: 1640, y: 2305, broken: false },
    { kind: 'sundial', x: 680, y: 2230, broken: false },
  ];

  /** Wooden signposts along road junctions. */
  const signposts = [
    { x: 1095, y: 1515, text: 'N: Whispering Pines · E: Mirrormere & Spire · S: Sunpetal Glade' },
    { x: 1410, y: 1655, text: 'E: Silverflow Crossing -> Mirrormere Pier & Crystal Spire' },
    { x: 1685, y: 1565, text: 'N: Mirrormere Pier (Boats) · E: Crystal Spire' },
    { x: 1605, y: 2325, text: 'W: Sunpetal Glade · E: Southwind Bridge -> Saltwind Harbor' },
    { x: 2865, y: 1485, text: 'N: Cragstone Highlands & Observatory · S: Saltwind Harbor' },
    { x: 3045, y: 2295, text: 'E: Emberwatch Lighthouse · Pier: Sailboats' },
  ];

  /** Street lanterns around settlements and paths. */
  const lamps = [
    { x: 1005, y: 1490 },
    { x: 1070, y: 1490 },
    { x: 960, y: 1585 },
    { x: 1120, y: 1585 },
    { x: 1425, y: 1640 },
    { x: 1605, y: 1650 },
    { x: 1620, y: 1125 },
    { x: 2880, y: 2245 },
    { x: 2975, y: 2245 },
    { x: 2915, y: 2340 },
    { x: 3535, y: 2430 },
    { x: 3640, y: 2465 },
    { x: 3510, y: 525 },
    { x: 2060, y: 1110 },
  ];

  /** Farm fence lines and crop plots in Golden Acres. */
  const cropPlots = [
    { x: 460, y: 1365, w: 120, h: 72 },
    { x: 605, y: 1365, w: 120, h: 72 },
    { x: 460, y: 1455, w: 120, h: 72 },
  ];

  // Generate procedural trees, rocks, and flower patches avoiding roads, water, and buildings
  const trees = [];
  const rocks = [];
  const flowers = [];

  function nearBuildingOrRoad(x, y, pad = 55) {
    if (getNearestRoadDist(x, y) < pad * 0.72) return true;
    for (const b of buildings) {
      if (Math.abs(x - b.x) < b.w * 0.65 + pad && Math.abs(y - b.y) < b.h * 0.65 + pad) {
        return true;
      }
    }
    for (const lm of LANDMARKS) {
      if (lm.id === 'village' && dist(x, y, lm.x, lm.y) < 165) return true;
      if (lm.id === 'harbor' && dist(x, y, lm.x, lm.y) < 150) return true;
      if (lm.id === 'observatory' && dist(x, y, lm.x, lm.y) < 140) return true;
    }
    for (const p of cropPlots) {
      if (x > p.x - 30 && x < p.x + p.w + 30 && y > p.y - 30 && y < p.y + p.h + 30) return true;
    }
    return false;
  }

  // Trees
  for (let i = 0; i < 620; i++) {
    const x = 90 + rng() * (WORLD_WIDTH - 180);
    const y = 90 + rng() * (WORLD_HEIGHT - 180);
    const biome = getBiomeAt(x, y);
    if (biome === 'river' || biome === 'lake' || biome === 'ocean' || biome === 'sand' || biome === 'farmland') continue;
    if (nearBuildingOrRoad(x, y, 42)) continue;

    const density =
      biome === 'pine_forest' ? 0.92 :
      biome === 'snow' ? 0.42 :
      biome === 'highlands' ? 0.25 :
      biome === 'flower_field' ? 0.22 : 0.48;
    if (rng() > density) continue;

    const kind = (biome === 'pine_forest' || biome === 'snow' || biome === 'highlands') ? 'pine' : 'oak';
    const scale = 0.8 + rng() * 0.55;
    trees.push({ x, y, kind, scale, snowy: biome === 'snow', swayOffset: rng() * Math.PI * 2 });
  }

  // Rocks & boulders
  for (let i = 0; i < 230; i++) {
    const x = 90 + rng() * (WORLD_WIDTH - 180);
    const y = 90 + rng() * (WORLD_HEIGHT - 180);
    const biome = getBiomeAt(x, y);
    if (biome === 'river' || biome === 'lake' || biome === 'ocean') continue;
    if (nearBuildingOrRoad(x, y, 48)) continue;
    const chance = (biome === 'highlands' || biome === 'snow') ? 0.9 : biome === 'sand' ? 0.35 : 0.16;
    if (rng() > chance) continue;
    rocks.push({ x, y, r: 12 + rng() * 16, snowy: biome === 'snow', shade: rng() });
  }

  // Wildflower clusters
  const petalPalette = ['#ffd447', '#ff7b89', '#b28dff', '#6ed4ff', '#fff2a6'];
  for (let i = 0; i < 540; i++) {
    const x = 70 + rng() * (WORLD_WIDTH - 140);
    const y = 70 + rng() * (WORLD_HEIGHT - 140);
    const biome = getBiomeAt(x, y);
    if (biome !== 'flower_field' && biome !== 'meadow') continue;
    if (getNearestRoadDist(x, y) < 28) continue;
    const chance = biome === 'flower_field' ? 0.96 : 0.22;
    if (rng() > chance) continue;
    flowers.push({
      x,
      y,
      color: petalPalette[Math.floor(rng() * petalPalette.length)],
      size: 3 + rng() * 3.5,
      phase: rng() * Math.PI * 2,
    });
  }

  /**
   * Resolve circle collision against solid buildings, trees, rocks, and world edges.
   * Also returns pushed coordinates.
   */
  function resolveLandCollisions(x, y, radius, onBoat) {
    let nx = Math.max(radius + 20, Math.min(WORLD_WIDTH - radius - 20, x));
    let ny = Math.max(radius + 20, Math.min(WORLD_HEIGHT - radius - 20, y));

    if (onBoat) {
      // Boats collide only with dry land (except shallow edge tolerance)
      if (!isSailable(nx, ny)) {
        return { x, y, blocked: true };
      }
      return { x: nx, y: ny, blocked: false };
    }

    // Buildings AABB push-out
    for (const b of buildings) {
      if (b.kind === 'stall' || b.kind === 'well' || b.kind === 'shrine') {
        const hw = b.w * 0.42;
        const hh = b.h * 0.4;
        const cx = Math.max(b.x - hw, Math.min(nx, b.x + hw));
        const cy = Math.max(b.y - hh, Math.min(ny, b.y + hh));
        const dx = nx - cx;
        const dy = ny - cy;
        const d = Math.hypot(dx, dy);
        if (d < radius) {
          if (d > 0.001) {
            nx += (dx / d) * (radius - d);
            ny += (dy / d) * (radius - d);
          } else {
            ny += radius;
          }
        }
        continue;
      }
      const hw = b.w * 0.47;
      const hh = b.h * 0.42;
      const cx = Math.max(b.x - hw, Math.min(nx, b.x + hw));
      const cy = Math.max(b.y - hh, Math.min(ny, b.y + hh));
      const dx = nx - cx;
      const dy = ny - cy;
      const d = Math.hypot(dx, dy);
      if (d < radius) {
        if (d > 0.001) {
          nx += (dx / d) * (radius - d);
          ny += (dy / d) * (radius - d);
        } else {
          ny += radius;
        }
      }
    }

    // Trees (trunk radius)
    for (const t of trees) {
      const tr = 9 * t.scale;
      const dx = nx - t.x;
      const dy = ny - t.y;
      const d = Math.hypot(dx, dy);
      const minD = radius + tr;
      if (d < minD && d > 0.001) {
        nx += (dx / d) * (minD - d);
        ny += (dy / d) * (minD - d);
      }
    }

    // Rocks
    for (const r of rocks) {
      const dx = nx - r.x;
      const dy = ny - r.y;
      const d = Math.hypot(dx, dy);
      const minD = radius + r.r * 0.85;
      if (d < minD && d > 0.001) {
        nx += (dx / d) * (minD - d);
        ny += (dy / d) * (minD - d);
      }
    }

    return { x: nx, y: ny, blocked: false };
  }

  /** Helper used by terrain baker to test subtle elevation shading. */
  function getElevation(x, y) {
    const peak = smoothstep(700, 120, dist(x, y, 3560, 480));
    const ridge = smoothstep(650, 150, dist(x, y, 3050, 880)) * 0.55;
    const hill = fbm2D(x * 0.0018, y * 0.0018, seed + 77, 3) * 0.4;
    return peak + ridge + hill;
  }

  return {
    seed,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    landmarks: LANDMARKS,
    riverPath: RIVER_PATH,
    roadPaths: ROAD_PATHS,
    bridges: BRIDGES,
    buildings,
    piers,
    ruins,
    signposts,
    lamps,
    cropPlots,
    trees,
    rocks,
    flowers,
    riverInfo,
    lakeInfo,
    oceanInfo,
    getBridgeAt,
    getPierAt,
    getNearestRoadDist,
    isWaterRaw,
    isSailable,
    isWaterBlockedForLand,
    getBiomeAt,
    getLandmarkAt,
    resolveLandCollisions,
    getElevation,
  };
}
