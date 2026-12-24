/**
 * Main entry point, game loop, localStorage persistence, and ?shot= / ?seed= support
 * for Embervale.
 */
import { clamp, dist, hashSeed, lerp } from './rng.js';
import { createWorld } from './world.js';
import { createQuestState } from './quests.js';
import {
  createEntities,
  performInteract,
  performSwordSwing,
  updateEntities,
} from './entities.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createUI } from './ui.js';

const SAVE_KEY = 'embervale_save_v1';

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot'); // 'title' | 'village' | 'voyage' | 'map' | null
const seed = hashSeed(params.get('seed') ?? '20261224');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const world = createWorld(seed);
const audio = createAudio();
const input = createInput(canvas, audio);
const renderer = createRenderer(world);
const ui = createUI();

const state = {
  seed,
  world,
  audio,
  input,
  entities: createEntities(world, seed),
  quests: createQuestState(),
  camera: { x: 1020, y: 1520 },
  time: 0,
  timeOfDay: 0.42, // warm late morning start
  mode: 'title', // 'title' | 'play' | 'pause' | 'map' | 'help' | 'win'
  dialogue: null,
  currentLandmarkId: null,
  locationBanner: { name: 'Hearthbrook Village', subtitle: 'Heart of the Valley', alpha: 1.0, hold: 2.8 },
  saveTimer: 0,
};

/** Save progress cleanly to localStorage. */
function saveGame() {
  if (shotMode) return;
  try {
    const p = state.entities.player;
    const payload = {
      player: {
        x: p.x,
        y: p.y,
        dir: p.dir,
        hp: p.hp,
        maxHp: p.maxHp,
        coins: p.coins,
        shards: p.shards,
        vehicle: p.vehicle,
        vehicleId: p.vehicleId,
      },
      horses: state.entities.horses.map((h) => ({ id: h.id, x: h.x, y: h.y, dir: h.dir })),
      boats: state.entities.boats.map((b) => ({ id: b.id, x: b.x, y: b.y, dir: b.dir })),
      collectedIds: state.entities.collectibles.filter((c) => c.collected).map((c) => c.id),
      quests: {
        stepIndex: state.quests.stepIndex,
        completed: state.quests.completed,
        shardsForQuest: state.quests.shardsForQuest,
        lighthouseLit: state.quests.lighthouseLit,
        shrineBlessed: state.quests.shrineBlessed,
        bellRung: state.quests.bellRung,
      },
      timeOfDay: state.timeOfDay,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

/** Load saved progress from localStorage if available. */
function loadGame() {
  if (shotMode) return false;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || !data.player) return false;
    Object.assign(state.entities.player, data.player);
    if (Array.isArray(data.horses)) {
      for (const sh of data.horses) {
        const h = state.entities.horses.find((x) => x.id === sh.id);
        if (h) Object.assign(h, sh);
      }
    }
    if (Array.isArray(data.boats)) {
      for (const sb of data.boats) {
        const b = state.entities.boats.find((x) => x.id === sb.id);
        if (b) Object.assign(b, sb);
      }
    }
    if (Array.isArray(data.collectedIds)) {
      const set = new Set(data.collectedIds);
      for (const c of state.entities.collectibles) {
        if (set.has(c.id)) c.collected = true;
      }
    }
    if (data.quests) {
      Object.assign(state.quests, data.quests);
    }
    if (typeof data.timeOfDay === 'number') {
      state.timeOfDay = data.timeOfDay;
    }
    state.camera.x = state.entities.player.x;
    state.camera.y = state.entities.player.y;
    return true;
  } catch {
    return false;
  }
}

/** Configure authentic live game states for headless Chrome ?shot= captures. */
function applyShotPreset(shot) {
  if (!shot) return;
  const { player, boats } = state.entities;
  if (shot === 'title') {
    state.mode = 'title';
    state.timeOfDay = 0.36;
    state.time = 4.2;
    state.camera.x = 1145;
    state.camera.y = 1495;
  } else if (shot === 'village') {
    state.mode = 'play';
    state.timeOfDay = 0.44;
    state.time = 7.4;
    player.x = 1018;
    player.y = 1552;
    player.dir = -Math.PI * 0.72;
    player.coins = 18;
    player.shards = 1;
    state.camera.x = 1020;
    state.camera.y = 1520;
    state.locationBanner = { name: 'Hearthbrook Village', subtitle: 'Heart of the Valley', alpha: 1.0, hold: 99 };
    state.dialogue = {
      speaker: 'Elder Rowan',
      role: 'Village Elder',
      lines: [
        'Welcome to Hearthbrook, traveler! Gather 3 Ember Shards, relight Emberwatch Lighthouse, sail to Shrine Isle, and ring Frostcrown Bell!',
      ],
      index: 0,
      onFinish: null,
    };
  } else if (shot === 'voyage') {
    state.mode = 'play';
    state.timeOfDay = 0.74; // Warm golden-indigo dusk
    state.time = 12.6;
    state.quests.stepIndex = 3; // Voyage to Shrine Isle
    state.quests.shardsForQuest = 3;
    state.quests.lighthouseLit = true;
    player.coins = 74;
    player.shards = 4;
    player.maxHp = 6;
    player.hp = 6;
    player.vehicle = 'boat';
    player.vehicleId = 'boat_harbor';
    player.x = 3425;
    player.y = 2590;
    player.dir = -0.35;
    const sloop = boats.find((b) => b.id === 'boat_harbor');
    if (sloop) {
      sloop.x = player.x;
      sloop.y = player.y;
      sloop.dir = player.dir;
    }
    state.camera.x = 3510;
    state.camera.y = 2520;
    state.locationBanner = { name: 'Emberwatch Lighthouse', subtitle: 'Beacon of the Sea', alpha: 1.0, hold: 99 };
  } else if (shot === 'map') {
    state.mode = 'map';
    state.timeOfDay = 0.5;
    state.quests.stepIndex = 2;
    state.quests.shardsForQuest = 3;
    player.x = 1675;
    player.y = 1620;
    player.coins = 42;
    player.shards = 3;
    state.camera.x = player.x;
    state.camera.y = player.y;
  }
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

const hasSave = loadGame();
if (hasSave && !shotMode) {
  state.camera.x = state.entities.player.x;
  state.camera.y = state.entities.player.y;
}
applyShotPreset(shotMode);

function handleCanvasClick(click) {
  const btn = ui.hitTestButton(click.x, click.y);
  if (btn === 'start_game') {
    state.mode = 'play';
    return;
  }
  if (btn === 'resume_game') {
    state.mode = 'play';
    return;
  }
  if (btn === 'reset_game') {
    try { localStorage.removeItem(SAVE_KEY); } catch {}
    state.entities = createEntities(world, seed);
    state.quests = createQuestState();
    state.timeOfDay = 0.42;
    state.dialogue = null;
    state.mode = 'play';
    state.camera.x = state.entities.player.x;
    state.camera.y = state.entities.player.y;
    return;
  }
  if (btn === 'close_help') {
    state.mode = 'play';
    return;
  }
  if (btn === 'continue_freeroam') {
    state.mode = 'play';
    return;
  }
  if (btn === 'dialogue_next' && state.dialogue) {
    advanceDialogue();
    return;
  }

  if (state.mode !== 'play') return;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const wx = click.x + (state.camera.x - vw / 2);
  const wy = click.y + (state.camera.y - vh / 2);

  // If clicking near a slime within sword range, swing toward it
  const { player, slimes } = state.entities;
  for (const s of slimes) {
    if (s.alive && dist(wx, wy, s.x, s.y) < 34 && dist(player.x, player.y, s.x, s.y) < 80) {
      player.dir = Math.atan2(s.y - player.y, s.x - player.x);
      performSwordSwing(state);
      return;
    }
  }

  player.targetPos = { x: clamp(wx, 40, world.width - 40), y: clamp(wy, 40, world.height - 40) };
}

function advanceDialogue() {
  if (!state.dialogue) return;
  audio.playTalk();
  state.dialogue.index += 1;
  if (state.dialogue.index >= state.dialogue.lines.length) {
    const cb = state.dialogue.onFinish;
    state.dialogue = null;
    if (cb) cb();
  }
}

function step(dt) {
  state.time += dt;

  // Global hotkeys
  if (input.consumePress('n')) {
    audio.toggleMute();
  }

  const click = input.consumeClick();
  if (click) {
    handleCanvasClick(click);
  }

  if (state.mode === 'title') {
    if (input.consumePress('Enter') || input.consumePress('Space')) {
      state.mode = 'play';
    }
    // Gentle camera drift over village, windmill, and river on title screen
    state.camera.x = 1145 + Math.sin(state.time * 0.15) * 45;
    state.camera.y = 1495 + Math.cos(state.time * 0.12) * 25;
    input.endFrame();
    return;
  }

  if (state.mode === 'map') {
    if (input.consumePress('m') || input.consumePress('Escape')) {
      state.mode = 'play';
    }
    input.endFrame();
    return;
  }

  if (state.mode === 'pause') {
    if (input.consumePress('p') || input.consumePress('Escape')) {
      state.mode = 'play';
    }
    input.endFrame();
    return;
  }

  if (state.mode === 'help') {
    if (input.consumePress('h') || input.consumePress('Escape')) {
      state.mode = 'play';
    }
    input.endFrame();
    return;
  }

  if (state.mode === 'win') {
    if (input.consumePress('Enter') || input.consumePress('Escape')) {
      state.mode = 'play';
    }
    input.endFrame();
    return;
  }

  // Play mode
  if (input.consumePress('m')) {
    state.mode = 'map';
    input.endFrame();
    return;
  }
  if (input.consumePress('p') || input.consumePress('Escape')) {
    if (state.dialogue) {
      state.dialogue = null;
    } else {
      state.mode = 'pause';
    }
    input.endFrame();
    return;
  }
  if (input.consumePress('h')) {
    state.mode = 'help';
    input.endFrame();
    return;
  }

  if (state.dialogue) {
    if (input.consumePress('e') || input.consumePress('Space') || input.consumePress('Enter')) {
      advanceDialogue();
    }
    input.endFrame();
    return;
  }

  if (input.consumePress('e')) {
    performInteract(state);
  }
  if (input.consumePress('Space')) {
    performSwordSwing(state);
  }

  // Advance day/night cycle gently (~4 minutes per full day)
  if (!shotMode) {
    state.timeOfDay = (state.timeOfDay + dt / 240) % 1;
  }

  updateEntities(state, dt);
  audio.updateAmbient(dt, state.mode === 'play');

  // Smooth camera follow clamped inside world
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const targetCamX = clamp(state.entities.player.x, vw / 2, world.width - vw / 2);
  const targetCamY = clamp(state.entities.player.y, vh / 2, world.height - vh / 2);
  if (!shotMode) {
    state.camera.x = lerp(state.camera.x, targetCamX, 1 - Math.exp(-8 * dt));
    state.camera.y = lerp(state.camera.y, targetCamY, 1 - Math.exp(-8 * dt));
  }

  // Landmark discovery banner
  const lm = world.getLandmarkAt(state.entities.player.x, state.entities.player.y);
  if (lm && lm.id !== state.currentLandmarkId) {
    state.currentLandmarkId = lm.id;
    state.locationBanner = { name: lm.name, subtitle: lm.subtitle, alpha: 1.0, hold: 2.6 };
  } else if (!lm) {
    state.currentLandmarkId = null;
  }
  if (state.locationBanner && !shotMode) {
    if (state.locationBanner.hold > 0) {
      state.locationBanner.hold -= dt;
    } else {
      state.locationBanner.alpha = Math.max(0, state.locationBanner.alpha - dt * 0.9);
    }
  }

  state.saveTimer += dt;
  if (state.saveTimer >= 4.0) {
    state.saveTimer = 0;
    saveGame();
  }

  input.endFrame();
}

function renderFrame() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  ctx.clearRect(0, 0, vw, vh);
  renderer.renderWorld(ctx, state, vw, vh);
  ui.renderUI(ctx, state, renderer, vw, vh);
}

// Render immediate first frame before rAF so headless Chrome captures immediately
renderFrame();

let lastTs = performance.now();
function loop(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  if (!shotMode) {
    step(dt);
  }
  renderFrame();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
