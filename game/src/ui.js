/**
 * HUD, Minimap, Full-Screen Map, Dialogue Box, Title, Pause, Help, and Win UI
 * for Embervale — all rendered crisply in Canvas 2D.
 */
import { clamp, dist } from './rng.js';
import { getActiveQuest, getQuestTarget, QUEST_CHAIN } from './quests.js';
import { getContextAction } from './entities.js';

/** Convert normalized timeOfDay [0,1) into clock string and phase label. */
export function formatClock(timeOfDay) {
  const totalMinutes = Math.floor(((timeOfDay + 0.0) % 1) * 24 * 60);
  const h24 = Math.floor(totalMinutes / 60);
  const mins = Math.floor((totalMinutes % 60) / 10) * 10;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const minStr = mins < 10 ? `0${mins}` : `${mins}`;
  let phase = 'Night';
  if (timeOfDay >= 0.22 && timeOfDay < 0.34) phase = 'Dawn';
  else if (timeOfDay >= 0.34 && timeOfDay < 0.52) phase = 'Morning';
  else if (timeOfDay >= 0.52 && timeOfDay < 0.67) phase = 'Afternoon';
  else if (timeOfDay >= 0.67 && timeOfDay < 0.8) phase = 'Dusk';
  return { clock: `${h12}:${minStr} ${ampm}`, phase };
}

/** Wrap text into lines fitting within maxWidth using current ctx.font. */
function wrapLines(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Compass direction string from (x1, y1) to (x2, y2). */
function compassDir(x1, y1, x2, y2) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  const idx = Math.round(((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return dirs[idx];
}

/** Draw a crisp heart icon at (cx, cy). */
function drawHeartIcon(ctx, cx, cy, size, filled) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.62);
  ctx.bezierCurveTo(-size * 1.15, -size * 0.05, -size * 0.65, -size * 0.9, 0, -size * 0.32);
  ctx.bezierCurveTo(size * 0.65, -size * 0.9, size * 1.15, -size * 0.05, 0, size * 0.62);
  ctx.closePath();
  ctx.fillStyle = filled ? '#ef4b62' : 'rgba(30, 36, 46, 0.72)';
  ctx.fill();
  ctx.strokeStyle = filled ? '#ffd0d8' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

/** Draw a rounded glass panel. */
function drawPanel(ctx, x, y, w, h, radius = 10, bg = 'rgba(15, 22, 31, 0.78)') {
  ctx.save();
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = 'rgba(235, 214, 162, 0.32)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

export function createUI() {
  const buttons = [];

  function registerButton(id, x, y, w, h) {
    buttons.push({ id, x, y, w, h });
  }

  function hitTestButton(mx, my) {
    for (let i = buttons.length - 1; i >= 0; i--) {
      const b = buttons[i];
      if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) return b.id;
    }
    return null;
  }

  /** Draw corner Minimap showing biomes, roads, landmarks, player, and quest target. */
  function drawMinimap(ctx, state, renderer, vw) {
    const size = 158;
    const pad = 16;
    const mx = vw - size - pad;
    const my = pad;
    const { world } = state;
    const { player } = state.entities;

    drawPanel(ctx, mx - 4, my - 4, size + 8, size + 36, 12);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mx, my, size, size, 8);
    ctx.clip();

    // Zoomed mini view centered around player, clamped to world bounds
    const viewWorldW = 1450;
    const viewWorldH = 1450;
    const sx = clamp(player.x - viewWorldW / 2, 0, world.width - viewWorldW);
    const sy = clamp(player.y - viewWorldH / 2, 0, world.height - viewWorldH);
    const scaleX = renderer.terrainCanvas.width / world.width;
    const scaleY = renderer.terrainCanvas.height / world.height;

    ctx.drawImage(
      renderer.terrainCanvas,
      sx * scaleX,
      sy * scaleY,
      viewWorldW * scaleX,
      viewWorldH * scaleY,
      mx,
      my,
      size,
      size,
    );

    const toMini = (wx, wy) => ({
      x: mx + ((wx - sx) / viewWorldW) * size,
      y: my + ((wy - sy) / viewWorldH) * size,
    });

    // Roads
    ctx.strokeStyle = 'rgba(232, 206, 152, 0.8)';
    ctx.lineWidth = 2;
    for (const path of world.roadPaths) {
      ctx.beginPath();
      path.forEach((p, idx) => {
        const m = toMini(p.x, p.y);
        if (idx === 0) ctx.moveTo(m.x, m.y);
        else ctx.lineTo(m.x, m.y);
      });
      ctx.stroke();
    }

    // Landmark pins
    for (const lm of world.landmarks) {
      const m = toMini(lm.x, lm.y);
      if (m.x < mx || m.x > mx + size || m.y < my || m.y > my + size) continue;
      ctx.fillStyle = '#fff5cf';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active quest marker (clamped to minimap edge if distant)
    const qt = getQuestTarget(state);
    if (qt) {
      const qm = toMini(qt.x, qt.y);
      const cx = clamp(qm.x, mx + 7, mx + size - 7);
      const cy = clamp(qm.y, my + 7, my + size - 7);
      ctx.fillStyle = '#ffd54a';
      ctx.strokeStyle = '#302109';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Player dot
    const pm = toMini(player.x, player.y);
    ctx.fillStyle = '#ff4b4b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(pm.x, pm.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Time of day clock bar beneath minimap
    const { clock, phase } = formatClock(state.timeOfDay);
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f2e8cf';
    ctx.fillText(`${clock} · ${phase}`, mx + size / 2, my + size + 20);
  }

  /** Draw top-left vital bars, counters, and active quest tracker. */
  function drawHUD(ctx, state, renderer, vw, vh) {
    const { player } = state.entities;

    // 1. Vitals & Collectibles Panel
    drawPanel(ctx, 16, 16, 248, 86, 12);
    for (let i = 0; i < player.maxHp; i++) {
      drawHeartIcon(ctx, 36 + i * 24, 38, 10, i < player.hp);
    }

    // Stamina Bar
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(28, 56, 148, 8, 4);
    ctx.fill();
    ctx.fillStyle = player.stamina > 25 ? '#66d68c' : '#f29f4b';
    ctx.beginPath();
    ctx.roundRect(28, 56, 148 * (player.stamina / player.maxStamina), 8, 4);
    ctx.fill();

    // Coins & Shards & Vehicle badge
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe066';
    ctx.fillText(`Coins: ${player.coins}`, 28, 87);
    ctx.fillStyle = '#ffab5e';
    ctx.fillText(`Shards: ${player.shards}`, 110, 87);
    const vLabel = player.vehicle === 'horse' ? 'Horse' : player.vehicle === 'boat' ? 'Boat' : 'Foot';
    ctx.fillStyle = '#b4dce8';
    ctx.fillText(vLabel, 196, 87);

    // 2. Quest Tracker Panel (bottom-left)
    const activeQ = getActiveQuest(state.quests);
    const qt = getQuestTarget(state);
    drawPanel(ctx, 16, vh - 118, 316, 102, 12);
    ctx.textAlign = 'left';
    if (activeQ && qt) {
      const meters = Math.round(dist(player.x, player.y, qt.x, qt.y) / 6);
      const compass = compassDir(player.x, player.y, qt.x, qt.y);
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillStyle = '#ffd96b';
      ctx.fillText(`QUEST ${state.quests.stepIndex + 1}/${QUEST_CHAIN.length} · ${activeQ.title.toUpperCase()}`, 30, vh - 94);
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillStyle = '#f2f4f8';
      const line = activeQ.id === 'gather_shards'
        ? `Gather Ember Shards (${Math.min(state.quests.shardsForQuest, activeQ.requiredCount)}/${activeQ.requiredCount})`
        : activeQ.description;
      const wrapped = wrapLines(ctx, line, 286);
      if (wrapped[0]) ctx.fillText(wrapped[0], 30, vh - 72);
      if (wrapped[1]) ctx.fillText(wrapped[1], 30, vh - 54);
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillStyle = '#9dd8eb';
      ctx.fillText(`Objective: ${qt.label} (${meters}m ${compass})`, 30, vh - 29);
    } else {
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillStyle = '#98f5c1';
      ctx.fillText('ALL QUESTS COMPLETE — FREE ROAM', 30, vh - 86);
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillStyle = '#eef2f6';
      ctx.fillText('Embervale is awakened! Explore freely by foot, horse, or boat.', 30, vh - 58);
    }

    // 3. Location Banner (top-center)
    if (state.locationBanner && state.locationBanner.alpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = clamp(state.locationBanner.alpha, 0, 1);
      const bw = 310;
      drawPanel(ctx, vw / 2 - bw / 2, 16, bw, 52, 26, 'rgba(15, 22, 31, 0.8)');
      ctx.textAlign = 'center';
      ctx.font = '700 16px Georgia, serif';
      ctx.fillStyle = '#f8e7bc';
      ctx.fillText(state.locationBanner.name, vw / 2, 39);
      ctx.font = '500 11px system-ui, sans-serif';
      ctx.fillStyle = '#b9cbd9';
      ctx.fillText(state.locationBanner.subtitle, vw / 2, 56);
      ctx.restore();
    }

    // 4. Quest Completed Toast Banner
    if (state.quests.justCompletedBanner) {
      const b = state.quests.justCompletedBanner;
      drawPanel(ctx, vw / 2 - 190, 78, 380, 52, 12, 'rgba(26, 48, 36, 0.88)');
      ctx.textAlign = 'center';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillStyle = '#ffe57f';
      ctx.fillText(b.title, vw / 2, 99);
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillStyle = '#b7f5ce';
      ctx.fillText(`Reward: ${b.reward}`, vw / 2, 118);
    }

    // 5. Minimap & Quick Controls hint
    drawMinimap(ctx, state, renderer, vw);
    drawPanel(ctx, vw - 174, 214, 158, 28, 8);
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d3dde6';
    const muteTag = state.audio.isMuted() ? 'Muted' : 'Sound On';
    ctx.fillText(`[M] Map · [H] Help · ${muteTag}`, vw - 95, 232);

    // 6. Dialogue Box or Context Action Prompt
    if (state.dialogue) {
      const dw = Math.min(680, vw - 80);
      const dh = 128;
      const dx = vw / 2 - dw / 2;
      const dy = vh - dh - 20;
      drawPanel(ctx, dx, dy, dw, dh, 14, 'rgba(14, 20, 29, 0.9)');
      ctx.textAlign = 'left';
      ctx.font = '700 16px Georgia, serif';
      ctx.fillStyle = '#ffd978';
      ctx.fillText(state.dialogue.speaker, dx + 22, dy + 30);
      const speakerWidth = ctx.measureText(state.dialogue.speaker).width;
      ctx.font = '500 12px system-ui, sans-serif';
      ctx.fillStyle = '#9bb6c9';
      ctx.fillText(state.dialogue.role, dx + 22 + speakerWidth + 14, dy + 30);

      // Wrap dialogue line cleanly
      const text = state.dialogue.lines[state.dialogue.index] || '';
      ctx.font = '500 15px system-ui, sans-serif';
      ctx.fillStyle = '#f2f5f7';
      const dLines = wrapLines(ctx, text, dw - 44);
      dLines.slice(0, 3).forEach((ln, idx) => {
        ctx.fillText(ln, dx + 22, dy + 58 + idx * 22);
      });

      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#a8d5e5';
      const isLast = state.dialogue.index >= state.dialogue.lines.length - 1;
      ctx.fillText(isLast ? '[E / Space / Click] Finish' : '[E / Space / Click] Next', dx + dw - 20, dy + dh - 14);
      registerButton('dialogue_next', dx, dy, dw, dh);
    } else {
      const action = getContextAction(state);
      if (action) {
        ctx.font = '700 13px system-ui, sans-serif';
        const tw = ctx.measureText(action.label).width + 32;
        drawPanel(ctx, vw / 2 - tw / 2, vh - 58, tw, 36, 18, 'rgba(18, 28, 38, 0.88)');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe585';
        ctx.fillText(action.label, vw / 2, vh - 35);
      }
    }
  }

  /** Draw full-screen parchment Map Overlay (M key). */
  function drawFullMap(ctx, state, renderer, vw, vh) {
    ctx.fillStyle = 'rgba(8, 13, 20, 0.78)';
    ctx.fillRect(0, 0, vw, vh);

    const padX = 70;
    const padY = 46;
    const maxW = vw - padX * 2;
    const maxH = vh - padY * 2;
    const aspect = state.world.width / state.world.height;
    let mapW = maxW;
    let mapH = mapW / aspect;
    if (mapH > maxH - 42) {
      mapH = maxH - 42;
      mapW = mapH * aspect;
    }
    const mx = (vw - mapW) / 2;
    const my = (vh - mapH) / 2 + 10;

    drawPanel(ctx, mx - 18, my - 46, mapW + 36, mapH + 86, 16, 'rgba(26, 22, 18, 0.94)');

    ctx.font = '700 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5dfaa';
    ctx.fillText('MAP OF EMBERVALE', vw / 2, my - 16);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mx, my, mapW, mapH, 8);
    ctx.clip();
    ctx.drawImage(renderer.terrainCanvas, mx, my, mapW, mapH);

    const toMap = (wx, wy) => ({
      x: mx + (wx / state.world.width) * mapW,
      y: my + (wy / state.world.height) * mapH,
    });

    // Roads (outer earth edge + inner path)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(110, 86, 54, 0.72)';
    ctx.lineWidth = 4.6;
    for (const path of state.world.roadPaths) {
      ctx.beginPath();
      path.forEach((p, idx) => {
        const pt = toMap(p.x, p.y);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(232, 206, 154, 0.92)';
    ctx.lineWidth = 2.6;
    for (const path of state.world.roadPaths) {
      ctx.beginPath();
      path.forEach((p, idx) => {
        const pt = toMap(p.x, p.y);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    }

    // Crop plots, bridges, piers, and building roofs so map reflects real geography
    for (const plot of state.world.cropPlots) {
      const pt = toMap(plot.x, plot.y);
      const pw = (plot.w / state.world.width) * mapW;
      const ph = (plot.h / state.world.height) * mapH;
      ctx.fillStyle = 'rgba(176, 138, 60, 0.85)';
      ctx.fillRect(pt.x, pt.y, pw, ph);
    }
    for (const br of state.world.bridges) {
      const pt = toMap(br.x, br.y);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(br.angle);
      ctx.fillStyle = '#9e6f40';
      ctx.fillRect(-10, -4, 20, 8);
      ctx.restore();
    }
    for (const pier of state.world.piers) {
      const pt = toMap(pier.x, pier.y);
      const pw = Math.max(3, (pier.w / state.world.width) * mapW);
      const ph = Math.max(3, (pier.h / state.world.height) * mapH);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pier.angle);
      ctx.fillStyle = '#9a6e43';
      ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
      ctx.restore();
    }
    const trees = state.world.trees;
    for (let i = 0; i < trees.length; i += 3) {
      const t = trees[i];
      const pt = toMap(t.x, t.y);
      ctx.fillStyle = t.snowy ? 'rgba(232, 244, 252, 0.65)' : t.kind === 'pine' ? 'rgba(34, 78, 46, 0.55)' : 'rgba(54, 114, 58, 0.45)';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const b of state.world.buildings) {
      const pt = toMap(b.x, b.y);
      const bw = Math.max(4, (b.w / state.world.width) * mapW);
      const bh = Math.max(4, (b.h / state.world.height) * mapH);
      ctx.fillStyle = b.roof;
      ctx.fillRect(pt.x - bw / 2, pt.y - bh / 2, bw, bh);
      ctx.strokeStyle = 'rgba(20, 16, 12, 0.6)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(pt.x - bw / 2, pt.y - bh / 2, bw, bh);
    }

    // Compass rose in top-left corner of map
    ctx.save();
    ctx.translate(mx + 34, my + 34);
    ctx.fillStyle = 'rgba(20, 24, 30, 0.65)';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 223, 170, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#f5dfaa';
    ctx.font = '700 10px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -8);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(3.5, 4);
    ctx.lineTo(0, 1.5);
    ctx.lineTo(-3.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Dashed quest route line
    const qt = getQuestTarget(state);
    if (qt) {
      const p0 = toMap(state.entities.player.x, state.entities.player.y);
      const p1 = toMap(qt.x, qt.y);
      ctx.save();
      ctx.strokeStyle = '#ffe159';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      ctx.restore();
    }

    // Landmark pins and labels
    for (const lm of state.world.landmarks) {
      const pt = toMap(lm.x, lm.y);
      ctx.fillStyle = '#fff5cf';
      ctx.strokeStyle = '#2b2013';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 11px system-ui, sans-serif';
      const lw = ctx.measureText(lm.name).width + 10;
      ctx.fillStyle = 'rgba(18, 22, 28, 0.78)';
      ctx.beginPath();
      ctx.roundRect(pt.x - lw / 2, pt.y + 8, lw, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#f8ecd0';
      ctx.textAlign = 'center';
      ctx.fillText(lm.name, pt.x, pt.y + 20);
    }

    // Horses & Boats
    for (const h of state.entities.horses) {
      const pt = toMap(h.x, h.y);
      ctx.fillStyle = '#d98c4a';
      ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
    }
    for (const b of state.entities.boats) {
      const pt = toMap(b.x, b.y);
      ctx.fillStyle = '#8ce4ff';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - 5);
      ctx.lineTo(pt.x + 5, pt.y + 4);
      ctx.lineTo(pt.x - 5, pt.y + 4);
      ctx.closePath();
      ctx.fill();
    }

    // Active Quest Target Star
    if (qt) {
      const qpt = toMap(qt.x, qt.y);
      ctx.fillStyle = '#ffd54a';
      ctx.strokeStyle = '#382208';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(qpt.x, qpt.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Player Marker
    const ppt = toMap(state.entities.player.x, state.entities.player.y);
    ctx.fillStyle = '#ff4b4b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ppt.x, ppt.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Legend footer
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d8cbb0';
    ctx.fillText('Red: You   ·   Gold Ring: Active Quest   ·   Orange Square: Horse   ·   Cyan Triangle: Boat   ·   [M / Esc] Close', vw / 2, my + mapH + 25);
  }

  /** Draw Title Screen directly over the live animated world. */
  function drawTitleScreen(ctx, state, vw, vh) {
    ctx.fillStyle = 'rgba(10, 16, 24, 0.24)';
    ctx.fillRect(0, 0, vw, vh);

    const cardW = 520;
    const cardH = 304;
    const cx = vw / 2 - cardW / 2;
    const cy = Math.round(vh * 0.56 - cardH / 2);
    drawPanel(ctx, cx, cy, cardW, cardH, 18, 'rgba(13, 20, 29, 0.86)');

    ctx.textAlign = 'center';
    ctx.font = '700 50px Georgia, serif';
    ctx.fillStyle = '#f8dfb0';
    ctx.fillText('EMBERVALE', vw / 2, cy + 70);

    ctx.font = '500 14px system-ui, sans-serif';
    ctx.fillStyle = '#bfd2e0';
    ctx.fillText('An Open World of Meadows, Pines, Sailboats & Mountain Peaks', vw / 2, cy + 98);

    // Controls summary box
    drawPanel(ctx, cx + 32, cy + 116, cardW - 64, 102, 10, 'rgba(255, 255, 255, 0.05)');
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillStyle = '#f2e8cf';
    ctx.fillText('WASD / Arrows / Click: Move    ·    Shift: Sprint    ·    Space: Sword', vw / 2, cy + 143);
    ctx.fillText('E: Talk / Ride Horse / Sail Boat / Activate Shrine & Beacon', vw / 2, cy + 168);
    ctx.fillText('M: World Map    ·    P / Esc: Pause    ·    N: Mute    ·    H: Help', vw / 2, cy + 193);

    // Play Button
    const btnW = 272;
    const btnH = 42;
    const bx = vw / 2 - btnW / 2;
    const by = cy + 238;
    ctx.fillStyle = '#e09a43';
    ctx.beginPath();
    ctx.roundRect(bx, by, btnW, btnH, 21);
    ctx.fill();
    ctx.strokeStyle = '#fff0c4';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillStyle = '#1b140c';
    ctx.fillText('Click or press Enter to play', vw / 2, by + 26);
    registerButton('start_game', bx, by, btnW, btnH);
  }

  /** Draw Pause, Help, or Win modal overlays. */
  function drawModalOverlay(ctx, state, vw, vh) {
    ctx.fillStyle = 'rgba(8, 13, 20, 0.68)';
    ctx.fillRect(0, 0, vw, vh);

    const w = 470;
    const h = state.mode === 'win' ? 280 : 275;
    const x = vw / 2 - w / 2;
    const y = vh / 2 - h / 2;
    drawPanel(ctx, x, y, w, h, 16, 'rgba(14, 21, 30, 0.94)');
    ctx.textAlign = 'center';

    if (state.mode === 'pause') {
      ctx.font = '700 28px Georgia, serif';
      ctx.fillStyle = '#f8dfb0';
      ctx.fillText('PAUSED', vw / 2, y + 54);
      ctx.font = '500 14px system-ui, sans-serif';
      ctx.fillStyle = '#cbd6e0';
      ctx.fillText('Progress is saved automatically to your browser.', vw / 2, y + 88);

      const bx = vw / 2 - 110;
      ctx.fillStyle = '#e09a43';
      ctx.beginPath();
      ctx.roundRect(bx, y + 124, 220, 42, 21);
      ctx.fill();
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillStyle = '#1a130b';
      ctx.fillText('Resume Adventure', vw / 2, y + 150);
      registerButton('resume_game', bx, y + 124, 220, 42);

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.roundRect(bx, y + 182, 220, 38, 19);
      ctx.fill();
      ctx.fillStyle = '#f2e8cf';
      ctx.fillText('Reset Save & Restart', vw / 2, y + 206);
      registerButton('reset_game', bx, y + 182, 220, 38);
    } else if (state.mode === 'help') {
      ctx.font = '700 24px Georgia, serif';
      ctx.fillStyle = '#f8dfb0';
      ctx.fillText('ADVENTURER GUIDE', vw / 2, y + 48);
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillStyle = '#dce6ee';
      const lines = [
        'Move: WASD / Arrow Keys, or Left-Click where to go',
        'Sprint: Hold Shift (drains stamina, recharges when walking)',
        'Sword Swing: Spacebar (or Click near wandering slimes)',
        'Interact: E to talk, mount horses, sail boats, or activate shrines',
        'Map: M for full valley map · P/Esc: Pause · N: Toggle Sound · H: Help',
      ];
      lines.forEach((ln, i) => ctx.fillText(ln, vw / 2, y + 90 + i * 26));

      const bx = vw / 2 - 90;
      ctx.fillStyle = '#e09a43';
      ctx.beginPath();
      ctx.roundRect(bx, y + 220, 180, 38, 19);
      ctx.fill();
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillStyle = '#1a130b';
      ctx.fillText('Close [H / Esc]', vw / 2, y + 244);
      registerButton('close_help', bx, y + 220, 180, 38);
    } else if (state.mode === 'win') {
      ctx.font = '700 30px Georgia, serif';
      ctx.fillStyle = '#ffe585';
      ctx.fillText('EMBERVALE AWAKENED!', vw / 2, y + 58);
      ctx.font = '500 14px system-ui, sans-serif';
      ctx.fillStyle = '#e3edf5';
      ctx.fillText('You united the Elder, gathered the Ember Shards, lit', vw / 2, y + 98);
      ctx.fillText('Emberwatch Lighthouse, sailed to Shrine Isle, and rang', vw / 2, y + 120);
      ctx.fillText('the Frostcrown Observatory Bell!', vw / 2, y + 142);

      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillStyle = '#9ff5c4';
      ctx.fillText(`Coins: ${state.entities.player.coins}   ·   Ember Shards: ${state.entities.player.shards}`, vw / 2, y + 178);

      const bx = vw / 2 - 120;
      ctx.fillStyle = '#e09a43';
      ctx.beginPath();
      ctx.roundRect(bx, y + 206, 240, 44, 22);
      ctx.fill();
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillStyle = '#1a130b';
      ctx.fillText('Continue Free Roam', vw / 2, y + 233);
      registerButton('continue_freeroam', bx, y + 206, 240, 44);
    }
  }

  function renderUI(ctx, state, renderer, vw, vh) {
    buttons.length = 0;

    if (state.mode === 'title') {
      drawTitleScreen(ctx, state, vw, vh);
      return;
    }

    drawHUD(ctx, state, renderer, vw, vh);

    if (state.mode === 'map') {
      drawFullMap(ctx, state, renderer, vw, vh);
    } else if (state.mode === 'pause' || state.mode === 'help' || state.mode === 'win') {
      drawModalOverlay(ctx, state, vw, vh);
    }
  }

  return {
    renderUI,
    hitTestButton,
  };
}
