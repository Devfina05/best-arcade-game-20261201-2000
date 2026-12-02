// All drawing: the nebula backdrop and starfield, the comet's glowing trail, every enemy's
// own silhouette, bolts, embers, power-ups, particles, floating scores, the HUD (score top
// centre, lives top left, wave top right) and the title, pause and game-over screens. The
// canvas is a fixed 1280x720 logical field scaled to the window, so a screenshot at 1280x800
// shows the whole game.

import { COMBO, FIELD, FONT, PALETTE, PLAYER } from './config.js';
import { createRandom } from './random.js';
import { KIND_COLOR, POWER_COLOR } from './entities.js';
import { KIND_DART, KIND_DRIFTER, KIND_ELITE, KIND_MINI, KIND_SPLITTER, KIND_TANK, POWER_HEART, POWER_MAGNET, POWER_RAPID, POWER_SHIELD } from './entities.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const STAR_COUNT = 120;

function heartPath(ctx, x, y, size) {
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.9);
  ctx.bezierCurveTo(x - size * 1.3, y, x - size * 0.55, y - size, x, y - size * 0.25);
  ctx.bezierCurveTo(x + size * 0.55, y - size, x + size * 1.3, y, x, y + size * 0.9);
  ctx.closePath();
}

/** Enemies still to spawn plus enemies still alive: the FOES counter. */
function foesLeft(state) {
  let count = state.queue.length;
  for (const enemy of state.pools.enemies) if (enemy.active) count += 1;
  return count;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const stars = [];
  const starRandom = createRandom(20261201);
  for (let index = 0; index < STAR_COUNT; index += 1) {
    stars.push({
      x: starRandom() * FIELD.width,
      y: starRandom() * FIELD.height,
      size: 0.6 + starRandom() * 1.7,
      phase: starRandom() * Math.PI * 2,
      speed: 0.6 + starRandom() * 1.6,
    });
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    // Keep the field's aspect: letterbox inside the canvas instead of stretching.
    const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    const offsetX = (canvas.width - FIELD.width * scale) / 2;
    const offsetY = (canvas.height - FIELD.height * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
  }

  function drawBackground(now) {
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Three soft nebula blobs, drawn additively so they glow without washing out.
    ctx.globalCompositeOperation = 'lighter';
    const blobs = [
      { x: 260, y: 170, r: 330, color: PALETTE.nebulaA },
      { x: 1060, y: 130, r: 300, color: PALETTE.nebulaB },
      { x: 700, y: 620, r: 360, color: PALETTE.nebulaC },
    ];
    for (const blob of blobs) {
      const gradient = ctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.r);
      gradient.addColorStop(0, blob.color);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = gradient;
      ctx.fillRect(blob.x - blob.r, blob.y - blob.r, blob.r * 2, blob.r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    for (const star of stars) {
      const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(now * star.speed + star.phase));
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = PALETTE.star;
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.globalAlpha = 1;
    // A faint arena frame, so the playfield reads as one screen.
    ctx.strokeStyle = 'rgba(125, 249, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.strokeRect(6, 6, FIELD.width - 12, FIELD.height - 12);
  }

  function drawTrail(trail) {
    const points = trail.points.filter((point) => point.active);
    if (points.length < 2) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Draw oldest first so the head stays brightest; width tapers with age.
    const ordered = [...points].sort((a, b) => b.age - a.age);
    for (let index = 1; index < ordered.length; index += 1) {
      const a = ordered[index - 1];
      const b = ordered[index];
      const freshness = 1 - b.age / PLAYER.trailLife;
      if (freshness <= 0) continue;
      ctx.strokeStyle = index % 2 === 0 ? PALETTE.trailHead : PALETTE.trailTail;
      ctx.globalAlpha = freshness * 0.75;
      ctx.lineWidth = 2 + freshness * 13;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawEmbers(embers, now) {
    ctx.globalCompositeOperation = 'lighter';
    for (const ember of embers) {
      if (!ember.active) continue;
      const pulse = 0.75 + 0.25 * Math.sin(now * 6 + ember.x);
      const size = 6 * pulse;
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = PALETTE.ember;
      ctx.beginPath();
      ctx.moveTo(ember.x, ember.y - size);
      ctx.lineTo(ember.x + size * 0.7, ember.y);
      ctx.lineTo(ember.x, ember.y + size);
      ctx.lineTo(ember.x - size * 0.7, ember.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawPowerupIcon(kind, x, y, size, color) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 10, 26, 0.85)';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    if (kind === POWER_SHIELD) {
      ctx.beginPath();
      ctx.moveTo(x, y - size * 0.55);
      ctx.lineTo(x + size * 0.5, y - size * 0.3);
      ctx.lineTo(x + size * 0.4, y + size * 0.35);
      ctx.lineTo(x, y + size * 0.6);
      ctx.lineTo(x - size * 0.4, y + size * 0.35);
      ctx.lineTo(x - size * 0.5, y - size * 0.3);
      ctx.closePath();
      ctx.fill();
    } else if (kind === POWER_RAPID) {
      ctx.beginPath();
      ctx.moveTo(x + size * 0.15, y - size * 0.6);
      ctx.lineTo(x - size * 0.35, y + size * 0.05);
      ctx.lineTo(x - size * 0.05, y + size * 0.05);
      ctx.lineTo(x - size * 0.15, y + size * 0.6);
      ctx.lineTo(x + size * 0.35, y - size * 0.05);
      ctx.lineTo(x + size * 0.05, y - size * 0.05);
      ctx.closePath();
      ctx.fill();
    } else if (kind === POWER_MAGNET) {
      ctx.beginPath();
      ctx.arc(x, y, size * 0.5, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - size * 0.5, y);
      ctx.lineTo(x - size * 0.5, y + size * 0.45);
      ctx.moveTo(x + size * 0.5, y);
      ctx.lineTo(x + size * 0.5, y + size * 0.45);
      ctx.stroke();
    } else if (kind === POWER_HEART) {
      heartPath(ctx, x, y + size * 0.1, size * 0.5);
      ctx.fill();
    }
  }

  function drawPowerups(powerups, now) {
    for (const powerup of powerups) {
      if (!powerup.active) continue;
      const bob = Math.sin(now * 3 + powerup.x) * 3;
      const blink = powerup.life < 3 ? (Math.sin(now * 10) > 0 ? 1 : 0.35) : 1;
      ctx.globalAlpha = blink;
      drawPowerupIcon(powerup.kind, powerup.x, powerup.y + bob, 15, POWER_COLOR[powerup.kind]);
      ctx.globalAlpha = 1;
    }
  }

  function drawEnemy(enemy, now) {
    const color = KIND_COLOR[enemy.kind];
    const x = enemy.x;
    const y = enemy.y;
    const r = enemy.radius;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    if (enemy.kind === KIND_DRIFTER) {
      // Spiked ring: eight points around a dark core.
      ctx.beginPath();
      for (let i = 0; i < 16; i += 1) {
        const angle = (i / 16) * Math.PI * 2 + enemy.angle;
        const radius = i % 2 === 0 ? r : r * 0.55;
        if (i === 0) ctx.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
        else ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.backdrop;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    } else if (enemy.kind === KIND_DART) {
      // A dart, nose toward the player (world.js keeps angle facing the ship).
      ctx.rotate(enemy.angle);
      ctx.beginPath();
      ctx.moveTo(r * 1.25, 0);
      ctx.lineTo(-r * 0.8, r * 0.75);
      ctx.lineTo(-r * 0.35, 0);
      ctx.lineTo(-r * 0.8, -r * 0.75);
      ctx.closePath();
      ctx.fill();
    } else if (enemy.kind === KIND_TANK) {
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * Math.PI * 2 + enemy.angle * 0.3;
        if (i === 0) ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
        else ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (enemy.kind === KIND_SPLITTER || enemy.kind === KIND_MINI) {
      ctx.rotate(enemy.angle);
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.lineTo(0, -r);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.backdrop;
      ctx.beginPath();
      ctx.moveTo(r * 0.45, 0);
      ctx.lineTo(0, r * 0.45);
      ctx.lineTo(-r * 0.45, 0);
      ctx.lineTo(0, -r * 0.45);
      ctx.closePath();
      ctx.fill();
    } else if (enemy.kind === KIND_ELITE) {
      ctx.rotate(enemy.angle * 0.5);
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * Math.PI * 2;
        if (i === 0) ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
        else ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, now * 1.5, now * 1.5 + Math.PI * 1.4);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // A white flash on the frame a hit lands, and an elite's health arc above it.
    if (enemy.flash > 0) {
      ctx.globalAlpha = Math.min(1, enemy.flash * 10);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (enemy.kind === KIND_ELITE && enemy.hp < enemy.maxHp) {
      const width = r * 2;
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x - width / 2, y - r - 14, width, 5);
      ctx.fillStyle = PALETTE.elite;
      ctx.fillRect(x - width / 2, y - r - 14, width * (enemy.hp / enemy.maxHp), 5);
    }
  }

  function drawBolts(bolts) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = PALETTE.bolt;
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    for (const bolt of bolts) {
      if (!bolt.active) continue;
      const length = Math.hypot(bolt.vx, bolt.vy) || 1;
      const tx = (bolt.vx / length) * 14;
      const ty = (bolt.vy / length) * 14;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(bolt.x - tx, bolt.y - ty);
      ctx.lineTo(bolt.x, bolt.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawOrbs(orbs, now) {
    ctx.globalCompositeOperation = 'lighter';
    for (const orb of orbs) {
      if (!orb.active) continue;
      const pulse = 0.7 + 0.3 * Math.sin(now * 9);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = PALETTE.orb;
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawPlayer(player, now) {
    const blink = player.invulnerable > 0 && player.dashTimer <= 0 ? (Math.sin(now * 24) > 0 ? 1 : 0.35) : 1;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.globalAlpha = blink;
    // Engine glow behind the ship.
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 46);
    glow.addColorStop(0, 'rgba(125, 249, 255, 0.55)');
    glow.addColorStop(1, 'rgba(125, 249, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.rotate(player.angle);
    // Swept comet ship: a dart with side wings.
    ctx.fillStyle = PALETTE.player;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-12, -13);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-12, 13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.playerCore;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-6, -6);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // Shield ring while a shield charge is held.
    if (player.shield > 0) {
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(now * 5);
      ctx.strokeStyle = PALETTE.shield;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(player.x, player.y, PLAYER.radius + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawParticles(particles) {
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of particles) {
      if (!particle.active) continue;
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawPopups(popups) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const item of popups) {
      if (!item.active) continue;
      ctx.globalAlpha = Math.min(1, item.life / 0.45);
      ctx.font = `bold ${item.size}px ${FONT}`;
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, item.x, item.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawHud(state, comboMult) {
    const player = state.player;
    ctx.textBaseline = 'alphabetic';
    // Score, top centre: the biggest number on the screen.
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('S C O R E', FIELD.width / 2, 30);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 34px ${FONT}`;
    ctx.fillText(String(state.score).padStart(6, '0'), FIELD.width / 2, 64);
    // Combo bar under the score.
    if (state.comboChain > 0) {
      const mult = comboMult.toFixed(2);
      ctx.fillStyle = '#ffe45e';
      ctx.font = `bold 17px ${FONT}`;
      ctx.fillText(`COMBO x${mult}`, FIELD.width / 2, 90);
      const width = 130;
      const fraction = Math.max(0, state.comboTimer / COMBO.windowSeconds);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(FIELD.width / 2 - width / 2, 98, width, 5);
      ctx.fillStyle = '#ffe45e';
      ctx.fillRect(FIELD.width / 2 - width / 2, 98, width * fraction, 5);
    }
    // Lives, top left: hearts in a corner, with shield pips beside them.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('L I V E S', 28, 30);
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = i < state.lives ? PALETTE.heart : 'rgba(255,255,255,0.16)';
      heartPath(ctx, 42 + i * 34, 48, 11);
      ctx.fill();
    }
    if (player.shield > 0) {
      ctx.fillStyle = PALETTE.shield;
      ctx.font = `bold 14px ${FONT}`;
      ctx.fillText(`SHIELD x${player.shield}`, 28, 84);
    }
    // Wave, top right, with the foes still to clear.
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('W A V E', FIELD.width - 28, 30);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 34px ${FONT}`;
    ctx.fillText(String(Math.max(1, state.wave)), FIELD.width - 28, 64);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText(`FOES ${foesLeft(state)}`, FIELD.width - 28, 88);
    // Dash cooldown and active power-ups, bottom left.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText('DASH  [SPACE]', 28, FIELD.height - 44);
    const dashFraction = player.dashCooldown <= 0 ? 1 : 1 - player.dashCooldown / 2.2;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(28, FIELD.height - 36, 130, 6);
    ctx.fillStyle = dashFraction >= 1 ? PALETTE.trailHead : '#5b7a99';
    ctx.fillRect(28, FIELD.height - 36, 130 * dashFraction, 6);
    let chipX = 178;
    const chips = [];
    if (player.rapidTimer > 0) chips.push({ kind: POWER_RAPID, seconds: player.rapidTimer });
    if (player.magnetTimer > 0) chips.push({ kind: POWER_MAGNET, seconds: player.magnetTimer });
    for (const chip of chips) {
      drawPowerupIcon(chip.kind, chipX + 12, FIELD.height - 34, 11, POWER_COLOR[chip.kind]);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillText(`${Math.ceil(chip.seconds)}s`, chipX + 28, FIELD.height - 30);
      chipX += 72;
    }
    // Hints, bottom right.
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `12px ${FONT}`;
    ctx.fillText('WASD MOVE · MOUSE AIM · SPACE DASH · M SOUND · P PAUSE', FIELD.width - 28, FIELD.height - 28);
    // Wave banner, centre screen, fading.
    if (state.bannerTimer > 0 && state.bannerText) {
      ctx.globalAlpha = Math.min(1, state.bannerTimer / 0.5);
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 44px ${FONT}`;
      ctx.fillText(state.bannerText, FIELD.width / 2, FIELD.height / 2 - 90);
      ctx.globalAlpha = 1;
    }
    // Red flash on a hit.
    if (state.flash > 0) {
      ctx.globalAlpha = Math.min(0.35, state.flash * 0.5);
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      ctx.globalAlpha = 1;
    }
  }

  function drawPanel(title, lines, footnote) {
    ctx.fillStyle = PALETTE.panel;
    const width = 620;
    const height = 120 + lines.length * 34;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = 'rgba(125, 249, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 40px ${FONT}`;
    ctx.fillText(title, FIELD.width / 2, y + 62);
    ctx.font = `17px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    lines.forEach((line, index) => {
      ctx.fillText(line, FIELD.width / 2, y + 104 + index * 34);
    });
    if (footnote) {
      ctx.fillStyle = PALETTE.player;
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillText(footnote, FIELD.width / 2, y + height - 22);
    }
  }

  function draw(state, screen, best, now) {
    resize();
    ctx.save();
    if (state.shake > 0) {
      const magnitude = state.shake * 14;
      ctx.translate((Math.random() - 0.5) * magnitude, (Math.random() - 0.5) * magnitude);
    }
    drawBackground(now);
    drawTrail(state.trail);
    drawEmbers(state.pools.embers, now);
    drawPowerups(state.pools.powerups, now);
    for (const enemy of state.pools.enemies) if (enemy.active) drawEnemy(enemy, now);
    drawOrbs(state.pools.orbs, now);
    drawBolts(state.pools.bolts);
    drawPlayer(state.player, now);
    drawParticles(state.pools.particles);
    drawPopups(state.pools.popups);
    ctx.restore();
    if (screen === SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(7, 10, 26, 0.45)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.player;
      ctx.font = `bold 84px ${FONT}`;
      ctx.shadowColor = '#37f5d3';
      ctx.shadowBlur = 34;
      ctx.fillText('LUMEN TRAIL', FIELD.width / 2, 250);
      ctx.shadowBlur = 0;
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 24px ${FONT}`;
      ctx.fillText('Ride the light. Burn the dark.', FIELD.width / 2, 296);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `17px ${FONT}`;
      ctx.fillText('Your comet leaves a burning trail — fly through the shades to scorch them.', FIELD.width / 2, 336);
      ctx.fillText('Bolts fire on their own. Grab embers to build your combo. Dash through danger.', FIELD.width / 2, 364);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillText('WASD / ARROWS — FLY      MOUSE — AIM      SPACE — DASH      M — SOUND      P — PAUSE', FIELD.width / 2, 424);
      if (best > 0) {
        ctx.fillStyle = PALETTE.ember;
        ctx.font = `bold 20px ${FONT}`;
        ctx.fillText(`BEST  ${String(best).padStart(6, '0')}`, FIELD.width / 2, 470);
      }
      ctx.fillStyle = PALETTE.player;
      ctx.font = `bold 22px ${FONT}`;
      const blink = Math.sin(now * 4) > -0.2 ? 1 : 0.35;
      ctx.globalAlpha = blink;
      ctx.fillText('CLICK OR PRESS SPACE TO FLY', FIELD.width / 2, 540);
      ctx.globalAlpha = 1;
    } else if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      const mult = 1 + Math.min(state.comboChain, COMBO.maxChain) * COMBO.step;
      drawHud(state, mult);
      if (screen === SCREEN_PAUSED) {
        drawPanel('PAUSED', ['Take a breath. The shades wait for no one.', 'Your score, lives and wave are kept.'], 'PRESS P TO KEEP FLYING');
      }
    } else if (screen === SCREEN_OVER) {
      drawHud(state, 1);
      const isBest = state.score > 0 && state.score >= best;
      const lines = [
        `FINAL SCORE   ${String(state.score).padStart(6, '0')}`,
        `WAVE ${Math.max(1, state.wave)}  ·  ${state.kills} SHADES BURNED  ·  ${state.embersCollected} EMBERS`,
        `BEST   ${String(best).padStart(6, '0')}${isBest ? '   — NEW BEST!' : ''}`,
      ];
      drawPanel('GAME OVER', lines, 'PRESS R OR CLICK TO FLY AGAIN');
    }
  }

  window.addEventListener('resize', resize);
  return { draw, resize };
}
