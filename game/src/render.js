/**
 * Canvas 2D renderer for Embervale:
 * pre-baked biome terrain + crisp vector roads, bridges, buildings, landmarks,
 * animated characters/vehicles/slimes, clouds, particles, and day/dusk/night lighting.
 */
import { clamp, dist, fbm2D, lerp, smoothstep } from './rng.js';
import { getQuestTarget } from './quests.js';

const TERRAIN_SCALE = 0.5; // 2100 x 1500 offscreen biome canvas for crisp shorelines

const BIOME_COLORS = {
  ocean: [36, 98, 148],
  lake: [48, 126, 168],
  river: [56, 138, 178],
  sand: [224, 202, 148],
  meadow: [112, 168, 86],
  farmland: [154, 156, 84],
  flower_field: [122, 176, 92],
  pine_forest: [68, 118, 72],
  highlands: [132, 130, 118],
  snow: [232, 240, 248],
};

/**
 * Compute day/dusk/night ambient tint and lantern intensity from timeOfDay [0, 1).
 */
export function getLightingState(timeOfDay) {
  // 0.0 midnight, 0.25 dawn, 0.5 noon, 0.75 dusk
  const sunAngle = (timeOfDay - 0.25) * Math.PI * 2;
  const daylight = clamp(Math.sin(sunAngle) * 0.65 + 0.55, 0, 1);

  let r = 255;
  let g = 255;
  let b = 255;
  let darkness = 0;

  if (timeOfDay >= 0.2 && timeOfDay < 0.34) {
    // Dawn warm peach
    const t = Math.sin(((timeOfDay - 0.2) / 0.14) * Math.PI);
    r = 255;
    g = Math.round(lerp(150, 210, 1 - t * 0.5));
    b = Math.round(lerp(180, 130, t));
    darkness = lerp(0.38, 0.08, (timeOfDay - 0.2) / 0.14);
  } else if (timeOfDay >= 0.34 && timeOfDay < 0.66) {
    // Crisp day
    darkness = 0;
  } else if (timeOfDay >= 0.66 && timeOfDay < 0.82) {
    // Golden dusk -> indigo twilight
    const u = (timeOfDay - 0.66) / 0.16;
    r = Math.round(lerp(255, 70, smoothstep(0.25, 1, u)));
    g = Math.round(lerp(165, 58, u));
    b = Math.round(lerp(110, 128, u));
    darkness = lerp(0.05, 0.48, u);
  } else {
    // Night
    r = 34;
    g = 48;
    b = 96;
    darkness = 0.52;
  }

  const lampGlow = clamp(1 - daylight * 1.25 + (timeOfDay > 0.68 || timeOfDay < 0.24 ? 0.35 : 0), 0, 1);
  return { daylight, darkness, tint: `rgba(${r},${g},${b},${darkness.toFixed(3)})`, lampGlow };
}

/**
 * Create the renderer and bake the static biome terrain canvas once per world.
 */
export function createRenderer(world) {
  const bw = Math.ceil(world.width * TERRAIN_SCALE);
  const bh = Math.ceil(world.height * TERRAIN_SCALE);
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = bw;
  terrainCanvas.height = bh;
  const tctx = terrainCanvas.getContext('2d');
  const img = tctx.createImageData(bw, bh);
  const data = img.data;

  for (let py = 0; py < bh; py++) {
    const wy = (py + 0.5) / TERRAIN_SCALE;
    for (let px = 0; px < bw; px++) {
      const wx = (px + 0.5) / TERRAIN_SCALE;
      const biome = world.getBiomeAt(wx, wy);
      const base = BIOME_COLORS[biome] || BIOME_COLORS.meadow;
      const n = fbm2D(wx * 0.008, wy * 0.008, world.seed + 5, 2);
      const elev = world.getElevation(wx, wy);
      // Directional topographic hillshading from northwest sun
      const elevDx = world.getElevation(wx + 18, wy) - world.getElevation(wx - 18, wy);
      const elevDy = world.getElevation(wx, wy + 18) - world.getElevation(wx, wy - 18);
      const hill = (-elevDx - elevDy) * 65;

      let r = base[0];
      let g = base[1];
      let b = base[2];
      let shade = (n - 0.5) * 24 + (elev - 0.38) * 16 + hill;

      if (biome === 'ocean' || biome === 'lake' || biome === 'river') {
        // Subtle water depth shading away from shore
        const nearShore = !world.isWaterRaw(wx + 24, wy) || !world.isWaterRaw(wx - 24, wy)
          || !world.isWaterRaw(wx, wy + 24) || !world.isWaterRaw(wx, wy - 24);
        if (nearShore) {
          r += 18;
          g += 24;
          b += 16;
        }
        shade = (n - 0.5) * 14;
      } else if (biome === 'pine_forest') {
        // Forest canopy mottling
        const canopy = fbm2D(wx * 0.028, wy * 0.028, world.seed + 91, 2);
        shade += (canopy - 0.5) * 22;
      }

      const idx = (py * bw + px) * 4;
      data[idx] = clamp(Math.round(r + shade), 0, 255);
      data[idx + 1] = clamp(Math.round(g + shade), 0, 255);
      data[idx + 2] = clamp(Math.round(b + shade * 0.85), 0, 255);
      data[idx + 3] = 255;
    }
  }
  tctx.putImageData(img, 0, 0);

  // Bake subtle topographic contour lines on highlands & snowy summit
  tctx.save();
  tctx.strokeStyle = 'rgba(65, 62, 56, 0.14)';
  tctx.lineWidth = 1.4;
  for (const ring of [430, 320, 210, 115]) {
    tctx.beginPath();
    for (let a = 0; a <= 48; a++) {
      const ang = (a / 48) * Math.PI * 2;
      const rad = ring + (fbm2D(Math.cos(ang) * 2.2 + 4, Math.sin(ang) * 2.2 + 4, world.seed + ring, 2) - 0.5) * 58;
      const rx = (3560 + Math.cos(ang) * rad) * TERRAIN_SCALE;
      const ry = (480 + Math.sin(ang) * rad * 0.86) * TERRAIN_SCALE;
      if (a === 0) tctx.moveTo(rx, ry);
      else tctx.lineTo(rx, ry);
    }
    tctx.closePath();
    tctx.stroke();
  }
  tctx.restore();

  /** Draw world-space road network and village plaza cobblestones. */
  function drawRoads(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer earth border
    ctx.strokeStyle = '#9c835b';
    ctx.lineWidth = 34;
    for (const path of world.roadPaths) {
      ctx.beginPath();
      ctx.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
      ctx.stroke();
    }

    // Inner worn path
    ctx.strokeStyle = '#cbb082';
    ctx.lineWidth = 22;
    for (const path of world.roadPaths) {
      ctx.beginPath();
      ctx.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
      ctx.stroke();
    }

    // Village town square cobblestone plaza
    ctx.fillStyle = '#b9ab94';
    ctx.beginPath();
    ctx.ellipse(1020, 1565, 130, 95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8b7d68';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Harbor stone quay
    ctx.fillStyle = '#aeb0ad';
    ctx.fillRect(2825, 2225, 250, 95);
    ctx.strokeStyle = '#737673';
    ctx.lineWidth = 2;
    ctx.strokeRect(2825, 2225, 250, 95);
    ctx.restore();
  }

  /** Draw farmland plots, fences, and crops. */
  function drawFarmland(ctx, time) {
    ctx.save();
    for (const plot of world.cropPlots) {
      ctx.fillStyle = '#7b5835';
      ctx.fillRect(plot.x, plot.y, plot.w, plot.h);
      ctx.strokeStyle = '#a88352';
      ctx.lineWidth = 3;
      ctx.strokeRect(plot.x - 2, plot.y - 2, plot.w + 4, plot.h + 4);

      for (let ry = plot.y + 10; ry < plot.y + plot.h - 6; ry += 14) {
        ctx.fillStyle = '#5a4026';
        ctx.fillRect(plot.x + 6, ry, plot.w - 12, 4);
        for (let rx = plot.x + 12; rx < plot.x + plot.w - 10; rx += 14) {
          const sway = Math.sin(time * 2 + rx * 0.08) * 1.8;
          ctx.fillStyle = '#e4bc49';
          ctx.beginPath();
          ctx.ellipse(rx + sway, ry - 3, 4, 6, 0.15, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  /** Draw animated water shimmer lines on visible water areas. */
  function drawWaterShimmer(ctx, camX, camY, vw, vh, time) {
    ctx.save();
    ctx.strokeStyle = 'rgba(215, 245, 255, 0.25)';
    ctx.lineWidth = 2;
    const step = 95;
    const startX = Math.floor(camX / step) * step;
    const startY = Math.floor(camY / step) * step;

    for (let y = startY; y < camY + vh + step; y += step) {
      for (let x = startX; x < camX + vw + step; x += step) {
        const ox = x + ((y / step) % 2) * 42;
        if (world.isWaterRaw(ox, y)) {
          const shift = Math.sin(time * 1.8 + ox * 0.02 + y * 0.03) * 8;
          ctx.beginPath();
          ctx.moveTo(ox - 12 + shift, y);
          ctx.quadraticCurveTo(ox + shift, y - 3, ox + 12 + shift, y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  /** Draw wooden piers and river bridges. */
  function drawPiersAndBridges(ctx) {
    ctx.save();
    for (const pier of world.piers) {
      ctx.save();
      ctx.translate(pier.x, pier.y);
      ctx.rotate(pier.angle);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(-pier.w / 2 + 4, -pier.h / 2 + 5, pier.w, pier.h);
      ctx.fillStyle = '#9a6e43';
      ctx.fillRect(-pier.w / 2, -pier.h / 2, pier.w, pier.h);
      ctx.strokeStyle = '#5e4023';
      ctx.lineWidth = 2;
      ctx.strokeRect(-pier.w / 2, -pier.h / 2, pier.w, pier.h);
      // Plank lines
      ctx.beginPath();
      if (pier.w > pier.h) {
        for (let px = -pier.w / 2 + 10; px < pier.w / 2; px += 10) {
          ctx.moveTo(px, -pier.h / 2);
          ctx.lineTo(px, pier.h / 2);
        }
      } else {
        for (let py = -pier.h / 2 + 10; py < pier.h / 2; py += 10) {
          ctx.moveTo(-pier.w / 2, py);
          ctx.lineTo(pier.w / 2, py);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    for (const br of world.bridges) {
      ctx.save();
      ctx.translate(br.x, br.y);
      ctx.rotate(br.angle);
      // Shadow over river
      ctx.fillStyle = 'rgba(10, 22, 34, 0.34)';
      ctx.fillRect(-br.length / 2 + 5, -br.width / 2 + 8, br.length, br.width);
      // Deck
      ctx.fillStyle = '#a87b4c';
      ctx.fillRect(-br.length / 2, -br.width / 2, br.length, br.width);
      ctx.strokeStyle = '#593b1f';
      ctx.lineWidth = 2;
      for (let px = -br.length / 2 + 12; px < br.length / 2; px += 12) {
        ctx.beginPath();
        ctx.moveTo(px, -br.width / 2 + 3);
        ctx.lineTo(px, br.width / 2 - 3);
        ctx.stroke();
      }
      // Side rails & stone posts
      ctx.fillStyle = '#6f4b2a';
      ctx.fillRect(-br.length / 2, -br.width / 2, br.length, 6);
      ctx.fillRect(-br.length / 2, br.width / 2 - 6, br.length, 6);
      ctx.fillStyle = '#8d9296';
      for (const sx of [-br.length / 2, br.length / 2 - 10]) {
        ctx.fillRect(sx, -br.width / 2 - 2, 10, 10);
        ctx.fillRect(sx, br.width / 2 - 8, 10, 10);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /** Draw a dashed golden quest route line on the ground toward the active target. */
  function drawQuestRouteLine(ctx, state, time) {
    const target = getQuestTarget(state);
    if (!target) return;
    const { player } = state.entities;
    const d = dist(player.x, player.y, target.x, target.y);
    if (d < 70) return;

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 224, 112, 0.52)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -time * 26;
    ctx.beginPath();
    ctx.moveTo(player.x, player.y + 8);
    // Subtle curve midpoint
    const midX = (player.x + target.x) * 0.5;
    const midY = (player.y + target.y) * 0.5;
    ctx.lineTo(midX, midY);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.restore();
  }

  /** Draw a building or landmark monument. */
  function drawBuilding(ctx, b, state, lighting) {
    ctx.save();
    ctx.translate(b.x, b.y);
    const time = state.time;

    if (b.kind === 'house' || b.kind === 'inn' || b.kind === 'stable') {
      // Ground shadow
      ctx.fillStyle = 'rgba(12, 18, 26, 0.25)';
      ctx.fillRect(-b.w / 2 + 8, -b.h / 2 + 10, b.w, b.h);
      // Walls
      ctx.fillStyle = b.wall;
      ctx.fillRect(-b.w / 2, -b.h / 2 + 14, b.w, b.h - 14);
      ctx.strokeStyle = '#4e3b2b';
      ctx.lineWidth = 2;
      ctx.strokeRect(-b.w / 2, -b.h / 2 + 14, b.w, b.h - 14);
      // Door
      ctx.fillStyle = '#6c4427';
      ctx.fillRect(-9, b.h / 2 - 22, 18, 22);
      // Windows (warm glow)
      const winColor = lighting.lampGlow > 0.25 ? '#ffd46e' : '#8cbcd4';
      ctx.fillStyle = winColor;
      ctx.fillRect(-b.w / 2 + 12, b.h / 2 - 20, 14, 12);
      ctx.fillRect(b.w / 2 - 26, b.h / 2 - 20, 14, 12);
      ctx.strokeStyle = '#4e3b2b';
      ctx.strokeRect(-b.w / 2 + 12, b.h / 2 - 20, 14, 12);
      ctx.strokeRect(b.w / 2 - 26, b.h / 2 - 20, 14, 12);
      // Pitched Roof
      ctx.fillStyle = b.roof;
      ctx.beginPath();
      ctx.moveTo(-b.w / 2 - 7, -b.h / 2 + 16);
      ctx.lineTo(0, -b.h / 2 - 18);
      ctx.lineTo(b.w / 2 + 7, -b.h / 2 + 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Inn sign & chimney
      if (b.kind === 'inn') {
        ctx.fillStyle = '#6e4934';
        ctx.fillRect(b.w / 2 - 24, -b.h / 2 - 14, 12, 18);
        ctx.fillStyle = '#ffd56b';
        ctx.fillRect(-20, b.h / 2 - 35, 40, 10);
      }
    } else if (b.kind === 'stall') {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(-b.w / 2 + 4, -b.h / 2 + 5, b.w, b.h);
      ctx.fillStyle = b.wall;
      ctx.fillRect(-b.w / 2, 0, b.w, b.h / 2);
      // Striped canopy
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 === 0 ? b.roof : '#f7f1de';
        ctx.fillRect(-b.w / 2 + i * (b.w / 5), -b.h / 2, b.w / 5, b.h * 0.6);
      }
      ctx.strokeStyle = '#5c4028';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h * 0.6);
    } else if (b.kind === 'well') {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.ellipse(3, 5, 18, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9aa0a6';
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3e8ab8';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = b.roof;
      ctx.fillRect(-16, -24, 32, 9);
    } else if (b.kind === 'windmill') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(8, 10, 34, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tower
      ctx.fillStyle = b.wall;
      ctx.beginPath();
      ctx.moveTo(-24, 26);
      ctx.lineTo(-16, -26);
      ctx.lineTo(16, -26);
      ctx.lineTo(24, 26);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#594a3b';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Conical roof
      ctx.fillStyle = b.roof;
      ctx.beginPath();
      ctx.moveTo(-22, -24);
      ctx.lineTo(0, -48);
      ctx.lineTo(22, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Rotating Sails
      ctx.save();
      ctx.translate(0, -18);
      ctx.rotate(time * 0.85);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = '#6c492d';
        ctx.fillRect(-2, 0, 4, 48);
        ctx.fillStyle = '#f5ecd4';
        ctx.fillRect(2, 10, 13, 34);
        ctx.strokeStyle = '#8b6a47';
        ctx.lineWidth = 1;
        ctx.strokeRect(2, 10, 13, 34);
      }
      ctx.fillStyle = '#47301d';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (b.kind === 'lighthouse') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(10, 12, 32, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      // Striped body
      const bands = 5;
      const topY = -88;
      const botY = 24;
      for (let i = 0; i < bands; i++) {
        const t0 = i / bands;
        const t1 = (i + 1) / bands;
        const y0 = lerp(topY, botY, t0);
        const y1 = lerp(topY, botY, t1);
        const w0 = lerp(14, 25, t0);
        const w1 = lerp(14, 25, t1);
        ctx.fillStyle = i % 2 === 0 ? '#d2453a' : '#f4efe2';
        ctx.beginPath();
        ctx.moveTo(-w0, y0);
        ctx.lineTo(w0, y0);
        ctx.lineTo(w1, y1);
        ctx.lineTo(-w1, y1);
        ctx.closePath();
        ctx.fill();
      }
      // Lantern gallery
      ctx.fillStyle = '#2d3742';
      ctx.fillRect(-18, topY - 4, 36, 7);
      const lit = state.quests.lighthouseLit || lighting.lampGlow > 0.2;
      ctx.fillStyle = lit ? '#ffe678' : '#7ea2b8';
      ctx.fillRect(-12, topY - 22, 24, 18);
      // Cap
      ctx.fillStyle = '#c93c32';
      ctx.beginPath();
      ctx.moveTo(-16, topY - 22);
      ctx.lineTo(0, topY - 38);
      ctx.lineTo(16, topY - 22);
      ctx.closePath();
      ctx.fill();
      // Rotating light beam when lit
      if (state.quests.lighthouseLit) {
        ctx.save();
        ctx.translate(0, topY - 13);
        ctx.rotate(time * 0.65);
        const grad = ctx.createLinearGradient(0, 0, 420, 0);
        grad.addColorStop(0, 'rgba(255, 244, 168, 0.65)');
        grad.addColorStop(0.5, 'rgba(255, 232, 128, 0.25)');
        grad.addColorStop(1, 'rgba(255, 232, 128, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(420, -96);
        ctx.lineTo(420, 96);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (b.kind === 'spire') {
      // Crystal aura
      const pulse = 0.65 + Math.sin(time * 2.5) * 0.2;
      const grad = ctx.createRadialGradient(0, -10, 6, 0, -10, 74);
      grad.addColorStop(0, `rgba(120, 230, 255, ${(0.45 * pulse).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(120, 230, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, -10, 74, 0, Math.PI * 2);
      ctx.fill();
      // Base pedestal
      ctx.fillStyle = '#6c6887';
      ctx.beginPath();
      ctx.ellipse(0, 14, 30, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      // Crystal shards
      ctx.fillStyle = '#5cd6ff';
      ctx.beginPath();
      ctx.moveTo(-16, 12);
      ctx.lineTo(0, -64);
      ctx.lineTo(16, 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#aef0ff';
      ctx.beginPath();
      ctx.moveTo(-3, 12);
      ctx.lineTo(0, -64);
      ctx.lineTo(12, 12);
      ctx.closePath();
      ctx.fill();
    } else if (b.kind === 'shrine') {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(-34, -10, 68, 42);
      // Stone floor
      ctx.fillStyle = '#8d9691';
      ctx.fillRect(-32, -8, 64, 38);
      // Torii / stone arch
      ctx.fillStyle = '#6f7b75';
      ctx.fillRect(-26, -38, 10, 44);
      ctx.fillRect(16, -38, 10, 44);
      ctx.fillStyle = state.quests.shrineBlessed ? '#56f0d0' : '#4a7a6e';
      ctx.fillRect(-34, -46, 68, 11);
      // Glowing basin
      ctx.fillStyle = state.quests.shrineBlessed ? '#7affea' : '#5bb3c7';
      ctx.beginPath();
      ctx.ellipse(0, 14, 14, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.kind === 'observatory') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(8, 14, 52, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      // Stone cylinder
      ctx.fillStyle = '#c8d1db';
      ctx.fillRect(-44, -22, 88, 50);
      ctx.strokeStyle = '#5c6978';
      ctx.lineWidth = 2;
      ctx.strokeRect(-44, -22, 88, 50);
      // Copper Dome
      ctx.fillStyle = '#4e8a8d';
      ctx.beginPath();
      ctx.arc(0, -22, 44, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Brass Telescope barrel
      ctx.strokeStyle = '#d9a441';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(8, -38);
      ctx.lineTo(44, -62);
      ctx.stroke();
      // Observatory Bell arch
      ctx.fillStyle = '#616d78';
      ctx.fillRect(-16, 26, 32, 8);
      ctx.fillStyle = state.quests.bellRung ? '#fff08a' : '#e0b048';
      const swing = state.quests.bellRung ? Math.sin(time * 9) * 0.12 : 0;
      ctx.save();
      ctx.translate(0, 32);
      ctx.rotate(swing);
      ctx.beginPath();
      ctx.arc(0, 8, 8, Math.PI, 0);
      ctx.lineTo(10, 16);
      ctx.lineTo(-10, 16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /** Draw a tree (pine or oak) with subtle wind sway. */
  function drawTree(ctx, t, time) {
    const sway = Math.sin(time * 1.4 + t.swayOffset) * 2.2 * t.scale;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.scale(t.scale, t.scale);

    // Shadow
    ctx.fillStyle = 'rgba(12, 20, 14, 0.22)';
    ctx.beginPath();
    ctx.ellipse(6, 5, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    ctx.fillStyle = '#6b472b';
    ctx.fillRect(-4, -12, 8, 16);

    if (t.kind === 'pine') {
      const tiers = [
        { y: -12, w: 22, h: 24, c: '#295738' },
        { y: -26, w: 17, h: 22, c: '#336b44' },
        { y: -39, w: 12, h: 18, c: t.snowy ? '#e9f2f9' : '#3e7f51' },
      ];
      for (const tier of tiers) {
        ctx.fillStyle = tier.c;
        ctx.beginPath();
        ctx.moveTo(sway, tier.y - tier.h);
        ctx.lineTo(-tier.w, tier.y);
        ctx.lineTo(tier.w, tier.y);
        ctx.closePath();
        ctx.fill();
      }
      if (t.snowy) {
        ctx.fillStyle = 'rgba(240,248,255,0.85)';
        ctx.beginPath();
        ctx.moveTo(sway, -57);
        ctx.lineTo(-10, -42);
        ctx.lineTo(10, -42);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#3f8442';
      ctx.beginPath();
      ctx.arc(sway - 6, -24, 15, 0, Math.PI * 2);
      ctx.arc(sway + 7, -23, 14, 0, Math.PI * 2);
      ctx.arc(sway, -32, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#58a354';
      ctx.beginPath();
      ctx.arc(sway - 2, -33, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Draw a humanoid (player or NPC) with walking animation and optional sword swing. */
  function drawCharacter(ctx, opts) {
    const { x, y, dir, walkCycle, cloak, hair, isPlayer, attackTimer, invulnTimer, ridingHorse } = opts;
    if (invulnTimer > 0 && Math.floor(invulnTimer * 18) % 2 === 1) return;

    ctx.save();
    ctx.translate(x, ridingHorse ? y - 11 : y);

    if (!ridingHorse) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 10, 10, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const swing = Math.sin(walkCycle || 0) * 4;
    if (!ridingHorse) {
      // Legs
      ctx.strokeStyle = '#382b24';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, 2);
      ctx.lineTo(-4, 9 + swing * 0.5);
      ctx.moveTo(4, 2);
      ctx.lineTo(4, 9 - swing * 0.5);
      ctx.stroke();
    }

    // Torso / tunic
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.roundRect(-8, -10, 16, 15, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Arms
    ctx.strokeStyle = cloak;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-8, -6);
    ctx.lineTo(-11, 2 - swing * 0.4);
    ctx.moveTo(8, -6);
    ctx.lineTo(11, 2 + swing * 0.4);
    ctx.stroke();

    // Head
    ctx.fillStyle = '#f2c8a2';
    ctx.beginPath();
    ctx.arc(0, -16, 7.5, 0, Math.PI * 2);
    ctx.fill();

    // Hair / cap
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(0, -18, 7.6, Math.PI, 0);
    ctx.fill();

    // Directional eyes
    const ex = Math.cos(dir) * 2.5;
    const ey = Math.sin(dir) * 1.5;
    if (Math.sin(dir) >= -0.45) {
      ctx.fillStyle = '#231f20';
      ctx.beginPath();
      ctx.arc(ex - 2.3, -15 + ey, 1.1, 0, Math.PI * 2);
      ctx.arc(ex + 2.3, -15 + ey, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sword swing arc
    if (isPlayer && attackTimer > 0) {
      const p = 1 - attackTimer / 0.22;
      const startA = dir - 1.1;
      const endA = startA + p * 2.2;
      ctx.strokeStyle = 'rgba(235, 248, 255, 0.9)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, -4, 34, startA, endA);
      ctx.stroke();

      ctx.strokeStyle = '#d4e2ec';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(endA) * 10, -4 + Math.sin(endA) * 10);
      ctx.lineTo(Math.cos(endA) * 34, -4 + Math.sin(endA) * 34);
      ctx.stroke();
    }

    ctx.restore();
  }

  /** Draw a horse (mounted or standing). */
  function drawHorse(ctx, horse, isMounted, gallopPhase) {
    ctx.save();
    ctx.translate(horse.x, horse.y);
    const faceRight = Math.cos(horse.dir) >= 0;
    const stride = isMounted ? Math.sin(gallopPhase) * 5 : 0;

    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 18, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.scale(faceRight ? 1 : -1, 1);

    // Legs
    ctx.strokeStyle = horse.color;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, 2);
    ctx.lineTo(-11 - stride, 13);
    ctx.moveTo(-5, 2);
    ctx.lineTo(-4 + stride, 13);
    ctx.moveTo(8, 2);
    ctx.lineTo(9 + stride, 13);
    ctx.moveTo(12, 2);
    ctx.lineTo(13 - stride, 13);
    ctx.stroke();

    // Body
    ctx.fillStyle = horse.color;
    ctx.beginPath();
    ctx.ellipse(0, -1, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Saddle
    ctx.fillStyle = '#5c311b';
    ctx.fillRect(-6, -9, 11, 5);
    // Neck & Head
    ctx.fillStyle = horse.color;
    ctx.beginPath();
    ctx.moveTo(10, -4);
    ctx.lineTo(19, -17);
    ctx.lineTo(25, -13);
    ctx.lineTo(18, -1);
    ctx.closePath();
    ctx.fill();
    // Mane & Tail
    ctx.strokeStyle = horse.mane;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(10, -7);
    ctx.lineTo(17, -17);
    ctx.moveTo(-15, -2);
    ctx.lineTo(-22, 6);
    ctx.stroke();

    ctx.restore();
  }

  /** Draw a sailboat with hull, mast, and billowing sail. */
  function drawBoat(ctx, boat, hasRider, time) {
    ctx.save();
    ctx.translate(boat.x, boat.y);
    const bob = Math.sin(time * 2.4 + boat.x * 0.02) * 1.5;
    ctx.translate(0, bob);
    ctx.rotate(boat.dir);

    // Water shadow/foam
    ctx.strokeStyle = 'rgba(225, 248, 255, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Wooden Hull
    ctx.fillStyle = '#8b5732';
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.quadraticCurveTo(8, 12, -20, 9);
    ctx.lineTo(-22, -9);
    ctx.quadraticCurveTo(8, -12, 24, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#472a15';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner deck
    ctx.fillStyle = '#b98553';
    ctx.beginPath();
    ctx.ellipse(-1, 0, 15, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Upright mast & sail above boat
    ctx.save();
    ctx.translate(boat.x, boat.y + bob);
    if (hasRider) {
      // Seated player cap & shoulders inside boat
      ctx.fillStyle = '#c84b3b';
      ctx.beginPath();
      ctx.arc(0, -4, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2c8a2';
      ctx.beginPath();
      ctx.arc(0, -10, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#5c3c22';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(2, -34);
    ctx.stroke();

    const billow = Math.sin(time * 3 + boat.x * 0.01) * 2.5;
    ctx.fillStyle = boat.sailColor;
    ctx.beginPath();
    ctx.moveTo(2, -33);
    ctx.quadraticCurveTo(18 + billow, -20, 2, -8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#c9b894';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  /** Draw a slime enemy with squash-and-stretch hop. */
  function drawSlime(ctx, s) {
    const hop = Math.max(0, Math.sin(s.hopPhase)) * 5;
    const squash = 1 + (hop > 1 ? -0.08 : 0.08);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 8, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -hop);
    ctx.scale(1 / squash, squash);
    ctx.fillStyle = s.hitFlash > 0 ? '#ffffff' : s.color;
    ctx.beginPath();
    ctx.arc(0, 2, 13, Math.PI, 0);
    ctx.quadraticCurveTo(13, 8, 0, 8);
    ctx.quadraticCurveTo(-13, 8, -13, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Eyes
    ctx.fillStyle = '#141a18';
    ctx.beginPath();
    ctx.arc(-4.5, 0, 1.8, 0, Math.PI * 2);
    ctx.arc(4.5, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Main world render pass. */
  function renderWorld(ctx, state, vw, vh) {
    const { world, camera, time, timeOfDay } = state;
    const lighting = getLightingState(timeOfDay);
    const camX = camera.x - vw / 2;
    const camY = camera.y - vh / 2;

    ctx.save();
    ctx.translate(-camX, -camY);

    // 1. Pre-baked terrain layer
    ctx.drawImage(terrainCanvas, 0, 0, world.width, world.height);

    // 2. Water shimmer, roads, farmland, piers
    drawWaterShimmer(ctx, camX, camY, vw, vh, time);
    drawRoads(ctx);
    drawFarmland(ctx, time);
    drawPiersAndBridges(ctx);

    // 3. Dashed quest route line
    drawQuestRouteLine(ctx, state, time);

    // 4. Ruins & ground flowers in viewport
    for (const r of world.ruins) {
      if (r.x < camX - 80 || r.x > camX + vw + 80 || r.y < camY - 80 || r.y > camY + vh + 80) continue;
      ctx.save();
      ctx.translate(r.x, r.y);
      if (r.kind === 'pillar') {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(-6, 0, 16, 12);
        ctx.fillStyle = '#c2c4bc';
        ctx.fillRect(-8, r.broken ? -16 : -34, 16, r.broken ? 22 : 40);
        ctx.strokeStyle = '#7b7f76';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-8, r.broken ? -16 : -34, 16, r.broken ? 22 : 40);
      } else if (r.kind === 'arch') {
        ctx.fillStyle = '#b4b8b0';
        ctx.fillRect(-34, -38, 12, 42);
        ctx.fillRect(22, -38, 12, 42);
        ctx.fillRect(-38, -46, 76, 12);
      } else if (r.kind === 'sundial') {
        ctx.fillStyle = '#d8d2c0';
        ctx.beginPath();
        ctx.ellipse(0, 0, 22, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b59449';
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.lineTo(-5, 0);
        ctx.lineTo(5, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    for (const f of world.flowers) {
      if (f.x < camX - 20 || f.x > camX + vw + 20 || f.y < camY - 20 || f.y > camY + vh + 20) continue;
      const sway = Math.sin(time * 2 + f.phase) * 1.3;
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(f.x + sway, f.y, f.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff9d6';
      ctx.beginPath();
      ctx.arc(f.x + sway, f.y, f.size * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Collectibles
    for (const c of state.entities.collectibles) {
      if (c.collected) continue;
      if (c.x < camX - 40 || c.x > camX + vw + 40 || c.y < camY - 40 || c.y > camY + vh + 40) continue;
      const bob = Math.sin(time * 3.2 + c.bobOffset) * 3.5;
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      if (c.kind === 'shard') {
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
        g.addColorStop(0, 'rgba(255, 165, 65, 0.65)');
        g.addColorStop(1, 'rgba(255, 165, 65, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff8c32';
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(8, 0);
        ctx.lineTo(0, 11);
        ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffe599';
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(4, 0);
        ctx.lineTo(0, 6);
        ctx.closePath();
        ctx.fill();
      } else if (c.kind === 'coin') {
        ctx.fillStyle = '#f5c542';
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#9e7216';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (c.kind === 'heart') {
        ctx.fillStyle = '#ff5972';
        ctx.beginPath();
        ctx.arc(-3.5, -2, 4, 0, Math.PI * 2);
        ctx.arc(3.5, -2, 4, 0, Math.PI * 2);
        ctx.lineTo(0, 7);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Y-sorted drawables (trees, rocks, buildings, lamps, signs, NPCs, horses, boats, slimes, player)
    const drawables = [];
    const margin = 120;

    for (const r of world.rocks) {
      if (r.x < camX - margin || r.x > camX + vw + margin || r.y < camY - margin || r.y > camY + vh + margin) continue;
      drawables.push({
        y: r.y,
        draw: () => {
          ctx.fillStyle = 'rgba(0,0,0,0.2)';
          ctx.beginPath();
          ctx.ellipse(r.x + 3, r.y + 4, r.r, r.r * 0.65, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = r.snowy ? '#cfd9e2' : '#858a8a';
          ctx.beginPath();
          ctx.ellipse(r.x, r.y, r.r, r.r * 0.72, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = r.snowy ? '#eef5fc' : '#a4a9a8';
          ctx.beginPath();
          ctx.ellipse(r.x - r.r * 0.2, r.y - r.r * 0.2, r.r * 0.55, r.r * 0.35, 0, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    }

    for (const t of world.trees) {
      if (t.x < camX - margin || t.x > camX + vw + margin || t.y < camY - margin || t.y > camY + vh + margin) continue;
      drawables.push({ y: t.y, draw: () => drawTree(ctx, t, time) });
    }

    for (const b of world.buildings) {
      if (b.x < camX - 180 || b.x > camX + vw + 180 || b.y < camY - 180 || b.y > camY + vh + 180) continue;
      drawables.push({ y: b.y + b.h * 0.35, draw: () => drawBuilding(ctx, b, state, lighting) });
    }

    for (const lamp of world.lamps) {
      if (lamp.x < camX - 60 || lamp.x > camX + vw + 60 || lamp.y < camY - 60 || lamp.y > camY + vh + 60) continue;
      drawables.push({
        y: lamp.y,
        draw: () => {
          ctx.fillStyle = '#3c3e42';
          ctx.fillRect(lamp.x - 2, lamp.y - 24, 4, 24);
          ctx.fillStyle = lighting.lampGlow > 0.2 ? '#ffe585' : '#cdd8df';
          ctx.beginPath();
          ctx.arc(lamp.x, lamp.y - 26, 4.5, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    }

    for (const sign of world.signposts) {
      if (sign.x < camX - 60 || sign.x > camX + vw + 60 || sign.y < camY - 60 || sign.y > camY + vh + 60) continue;
      drawables.push({
        y: sign.y,
        draw: () => {
          ctx.fillStyle = '#6b4728';
          ctx.fillRect(sign.x - 2, sign.y - 20, 4, 20);
          ctx.fillStyle = '#b4834e';
          ctx.fillRect(sign.x - 12, sign.y - 22, 24, 10);
          ctx.strokeStyle = '#52341b';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(sign.x - 12, sign.y - 22, 24, 10);
        },
      });
    }

    for (const npc of state.entities.npcs) {
      if (npc.x < camX - 80 || npc.x > camX + vw + 80 || npc.y < camY - 80 || npc.y > camY + vh + 80) continue;
      drawables.push({
        y: npc.y,
        draw: () => {
          const bob = Math.sin(time * 2.2 + npc.bobOffset) * 1.2;
          drawCharacter(ctx, {
            x: npc.x,
            y: npc.y + bob,
            dir: npc.dir,
            walkCycle: 0,
            cloak: npc.cloak,
            hair: npc.hair,
            isPlayer: false,
            attackTimer: 0,
            invulnTimer: 0,
            ridingHorse: false,
          });
          // Nameplate
          ctx.font = '600 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(15, 22, 30, 0.72)';
          const w = ctx.measureText(npc.name).width + 10;
          ctx.beginPath();
          ctx.roundRect(npc.x - w / 2, npc.y - 40, w, 16, 5);
          ctx.fill();
          ctx.fillStyle = '#f8f2df';
          ctx.fillText(npc.name, npc.x, npc.y - 28);
        },
      });
    }

    const { player, horses, boats, slimes } = state.entities;

    for (const h of horses) {
      if (player.vehicle === 'horse' && player.vehicleId === h.id) continue;
      drawables.push({ y: h.y, draw: () => drawHorse(ctx, h, false, 0) });
    }

    for (const b of boats) {
      if (player.vehicle === 'boat' && player.vehicleId === b.id) continue;
      drawables.push({ y: b.y, draw: () => drawBoat(ctx, b, false, time) });
    }

    for (const s of slimes) {
      if (!s.alive) continue;
      if (s.x < camX - 60 || s.x > camX + vw + 60 || s.y < camY - 60 || s.y > camY + vh + 60) continue;
      drawables.push({ y: s.y, draw: () => drawSlime(ctx, s) });
    }

    // Player (on foot, horse, or boat)
    drawables.push({
      y: player.y,
      draw: () => {
        if (player.vehicle === 'boat') {
          const activeBoat = boats.find((b) => b.id === player.vehicleId);
          if (activeBoat) drawBoat(ctx, activeBoat, true, time);
        } else if (player.vehicle === 'horse') {
          const activeHorse = horses.find((h) => h.id === player.vehicleId);
          if (activeHorse) {
            drawHorse(ctx, activeHorse, true, activeHorse.gallop);
            drawCharacter(ctx, {
              x: player.x,
              y: player.y,
              dir: player.dir,
              walkCycle: 0,
              cloak: '#c84b3b',
              hair: '#3b2820',
              isPlayer: true,
              attackTimer: player.attackTimer,
              invulnTimer: player.invulnTimer,
              ridingHorse: true,
            });
          }
        } else {
          drawCharacter(ctx, {
            x: player.x,
            y: player.y,
            dir: player.dir,
            walkCycle: player.walkCycle,
            cloak: '#c84b3b',
            hair: '#3b2820',
            isPlayer: true,
            attackTimer: player.attackTimer,
            invulnTimer: player.invulnTimer,
            ridingHorse: false,
          });
        }
      },
    });

    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();

    // 7. Particles, ambient motes, floating text
    for (const p of state.entities.particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const m of state.entities.ambientMotes) {
      if (m.x < camX - 20 || m.x > camX + vw + 20 || m.y < camY - 20 || m.y > camY + vh + 20) continue;
      const alpha = 0.28 + Math.sin(m.phase) * 0.2;
      ctx.fillStyle = lighting.lampGlow > 0.3 ? `rgba(255, 240, 140, ${alpha})` : `rgba(255, 255, 235, ${alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft drifting cloud shadows
    ctx.fillStyle = 'rgba(20, 32, 46, 0.09)';
    for (let i = 0; i < 7; i++) {
      const cx = ((i * 640 + time * 18) % (world.width + 400)) - 200;
      const cy = 320 + ((i * 410) % (world.height - 500));
      ctx.beginPath();
      ctx.ellipse(cx, cy, 170, 68, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const ft of state.entities.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();

    // 8. Screen-space Day/Dusk/Night Atmospheric Tint & Lantern Halos
    if (lighting.darkness > 0.01) {
      ctx.save();
      ctx.fillStyle = lighting.tint;
      ctx.fillRect(0, 0, vw, vh);

      if (lighting.lampGlow > 0.15) {
        ctx.globalCompositeOperation = 'lighter';
        for (const lamp of world.lamps) {
          const sx = lamp.x - camX;
          const sy = lamp.y - 26 - camY;
          if (sx < -120 || sx > vw + 120 || sy < -120 || sy > vh + 120) continue;
          const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, 85);
          g.addColorStop(0, `rgba(255, 200, 100, ${(0.36 * lighting.lampGlow).toFixed(2)})`);
          g.addColorStop(1, 'rgba(255, 180, 80, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, 85, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  return {
    terrainCanvas,
    renderWorld,
  };
}
