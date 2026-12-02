// The game's rules and state, with no drawing and no browser in it: the comet ship, its light
// trail, the wave spawner, enemies, bolts, embers, power-ups, combo scoring and lives. step()
// advances one fixed step and returns what happened as bit flags, so the caller can react
// (sounds, announcements) without the world knowing about screens or sound. Nothing here
// allocates after createWorld returns, except the short spawn queue rebuilt each wave.

import { COMBO, ENEMY, FIELD, LIVES, PLAYER, POWERUP, STEP, WAVE } from './config.js';
import { burst, countActive, createPools, createTrail, edgeSpawn, freeSlot, popup } from './entities.js';
import { KIND_DART, KIND_DRIFTER, KIND_ELITE, KIND_MINI, KIND_SPLITTER, KIND_TANK, POWER_HEART, POWER_MAGNET, POWER_RAPID, POWER_SHIELD } from './entities.js';
import { pick, range } from './random.js';

export const EVENT_HIT = 1;
export const EVENT_KILL = 2;
export const EVENT_EMBER = 4;
export const EVENT_POWERUP = 8;
export const EVENT_WAVE = 16;
export const EVENT_OVER = 32;
export const EVENT_DASH = 64;
export const EVENT_SHIELD = 128;

const TRAIL_SAMPLE = 0.02;
const TRAIL_CAPACITY = 90;
const ORB_SPEED = 150;
const ORB_RADIUS = 7;

function distanceSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createWorld(random) {
  const pools = createPools();
  const trail = createTrail(TRAIL_CAPACITY);
  const player = {
    x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0, angle: -Math.PI / 2,
    fireTimer: 0, dashTimer: 0, dashCooldown: 0, dashX: 0, dashY: 0,
    invulnerable: 0, shield: 0, rapidTimer: 0, magnetTimer: 0,
  };
  const state = {
    player, pools, trail,
    score: 0, lives: LIVES, wave: 0, kills: 0, embersCollected: 0,
    elapsed: 0, comboChain: 0, comboTimer: 0, shake: 0, flash: 0,
    queue: [], spawnTimer: 0, betweenTimer: 0, bannerText: '', bannerTimer: 0,
    titleAngle: 0, over: false,
  };

  /** The combo multiplier from the current kill chain: x1.00 up to x6.00. */
  function comboMultiplier() {
    return 1 + Math.min(state.comboChain, COMBO.maxChain) * COMBO.step;
  }

  function foesLeft() {
    return state.queue.length + countActive(pools.enemies);
  }

  function reset() {
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2;
    player.vx = 0;
    player.vy = 0;
    player.angle = -Math.PI / 2;
    player.fireTimer = 0;
    player.dashTimer = 0;
    player.dashCooldown = 0;
    player.invulnerable = 0;
    player.shield = 0;
    player.rapidTimer = 0;
    player.magnetTimer = 0;
    for (const pool of Object.values(pools)) for (const item of pool) item.active = false;
    trail.clear();
    state.score = 0;
    state.lives = LIVES;
    state.wave = 0;
    state.kills = 0;
    state.embersCollected = 0;
    state.elapsed = 0;
    state.comboChain = 0;
    state.comboTimer = 0;
    state.shake = 0;
    state.flash = 0;
    state.queue = [];
    state.spawnTimer = 0;
    state.betweenTimer = WAVE.betweenSeconds;
    state.bannerText = '';
    state.bannerTimer = 0;
    state.over = false;
    state.titleAngle = 0;
  }

  /** Build wave n's spawn queue from its budget, then shuffle it. */
  function buildWave(n) {
    const queue = [];
    let budget = WAVE.budget(n);
    const elites = n >= 4 ? Math.min(Math.floor(n / 4), 2) : 0;
    for (let i = 0; i < elites && budget >= ENEMY.elite.cost; i += 1) {
      queue.push(KIND_ELITE);
      budget -= ENEMY.elite.cost;
    }
    const kinds = [KIND_DRIFTER];
    if (n >= 2) kinds.push(KIND_DART, KIND_TANK);
    if (n >= 3) kinds.push(KIND_SPLITTER);
    while (budget > 0) {
      const kind = pick(random, kinds);
      if (ENEMY[kind].cost > budget) {
        queue.push(KIND_DRIFTER);
        budget -= ENEMY.drifter.cost;
        continue;
      }
      queue.push(kind);
      budget -= ENEMY[kind].cost;
    }
    for (let i = queue.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const tmp = queue[i];
      queue[i] = queue[j];
      queue[j] = tmp;
    }
    return queue;
  }

  function startWave(n) {
    state.wave = n;
    state.queue = buildWave(n);
    state.spawnTimer = 0.4;
    state.bannerText = n === 1 ? 'WAVE 1 — FLY!' : `WAVE ${n}`;
    state.bannerTimer = 1.6;
  }

  function spawnEnemy(kind) {
    const slot = freeSlot(pools.enemies);
    if (slot === null) return;
    const spec = ENEMY[kind];
    const at = edgeSpawn(random);
    const speedScale = 1 + Math.min(state.wave - 1, 8) * 0.04;
    slot.active = true;
    slot.kind = kind;
    slot.x = at.x;
    slot.y = at.y;
    slot.vx = 0;
    slot.vy = 0;
    slot.hp = spec.hp;
    slot.maxHp = spec.hp;
    slot.radius = spec.radius;
    slot.speed = spec.speed * speedScale;
    slot.score = spec.score;
    slot.embers = spec.embers;
    slot.flash = 0;
    slot.lunge = 0;
    slot.lungeTimer = range(random, 0.4, 1.2);
    slot.shootTimer = range(random, 1.2, 2.2);
    slot.angle = 0;
    slot.spin = range(random, -2.4, 2.4);
  }

  function spawnEmbers(x, y, count) {
    for (let i = 0; i < count; i += 1) {
      const ember = freeSlot(pools.embers);
      if (ember === null) return;
      const angle = random() * Math.PI * 2;
      const speed = range(random, 40, 130);
      ember.active = true;
      ember.x = x;
      ember.y = y;
      ember.vx = Math.cos(angle) * speed;
      ember.vy = Math.sin(angle) * speed;
      ember.life = 9;
      ember.value = 1;
    }
  }

  function dropPowerup(x, y, forcedKind) {
    const slot = freeSlot(pools.powerups);
    if (slot === null) return;
    const kind = forcedKind ?? pick(random, [POWER_SHIELD, POWER_RAPID, POWER_MAGNET, POWER_HEART]);
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.vx = range(random, -30, 30);
    slot.vy = range(random, -30, 30);
    slot.life = 12;
  }

  function damageEnemy(enemy, amount) {
    enemy.hp -= amount;
    enemy.flash = 0.08;
    if (enemy.hp > 0) return false;
    enemy.active = false;
    state.kills += 1;
    state.comboChain += 1;
    state.comboTimer = COMBO.windowSeconds;
    const mult = comboMultiplier();
    const points = Math.round(enemy.score * mult);
    state.score += points;
    popup(pools.popups, enemy.x, enemy.y, `+${points}`, '#ffe45e', enemy.kind === KIND_ELITE ? 22 : 16);
    burst(pools.particles, enemy.x, enemy.y, enemy.kind === KIND_ELITE ? '#ff2e88' : '#ffd166', enemy.kind === KIND_ELITE ? 26 : 12, 260, 0.7, 3);
    spawnEmbers(enemy.x, enemy.y, enemy.embers);
    if (enemy.kind === KIND_SPLITTER) {
      for (let i = 0; i < 2; i += 1) {
        const mini = freeSlot(pools.enemies);
        if (mini === null) break;
        const spec = ENEMY.mini;
        mini.active = true;
        mini.kind = KIND_MINI;
        mini.x = enemy.x + (i === 0 ? -14 : 14);
        mini.y = enemy.y;
        mini.vx = 0;
        mini.vy = 0;
        mini.hp = spec.hp;
        mini.maxHp = spec.hp;
        mini.radius = spec.radius;
        mini.speed = spec.speed;
        mini.score = spec.score;
        mini.embers = spec.embers;
        mini.flash = 0;
        mini.lunge = 0;
        mini.lungeTimer = 0.5;
        mini.shootTimer = 0;
        mini.angle = 0;
        mini.spin = range(random, -3, 3);
      }
    }
    if (enemy.kind === KIND_ELITE) dropPowerup(enemy.x, enemy.y);
    else if (random() < POWERUP.dropChance) dropPowerup(enemy.x, enemy.y);
    return true;
  }

  function hurtPlayer() {
    if (player.invulnerable > 0 || player.dashTimer > 0 || state.over) return 0;
    if (player.shield > 0) {
      player.shield -= 1;
      player.invulnerable = 1.0;
      burst(pools.particles, player.x, player.y, '#6fd3ff', 18, 300, 0.5, 3);
      return EVENT_SHIELD;
    }
    state.lives -= 1;
    state.comboChain = 0;
    state.comboTimer = 0;
    player.invulnerable = PLAYER.invulnerableAfterHit;
    state.shake = 0.55;
    state.flash = 0.7;
    burst(pools.particles, player.x, player.y, '#ff3b57', 30, 380, 0.8, 4);
    if (state.lives <= 0) {
      state.over = true;
      return EVENT_HIT | EVENT_OVER;
    }
    return EVENT_HIT;
  }

  function nearestEnemy(x, y) {
    let best = null;
    let bestDistance = Infinity;
    for (const enemy of pools.enemies) {
      if (!enemy.active) continue;
      const d = distanceSq(x, y, enemy.x, enemy.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = enemy;
      }
    }
    return best;
  }

  function fireBolt() {
    const bolt = freeSlot(pools.bolts);
    if (bolt === null) return;
    const speed = PLAYER.boltSpeed;
    bolt.active = true;
    bolt.x = player.x + Math.cos(player.angle) * (PLAYER.radius + 6);
    bolt.y = player.y + Math.sin(player.angle) * (PLAYER.radius + 6);
    bolt.vx = Math.cos(player.angle) * speed;
    bolt.vy = Math.sin(player.angle) * speed;
    bolt.life = 1.1;
  }

  function applyPowerup(kind) {
    if (kind === POWER_SHIELD) player.shield = Math.min(2, player.shield + 1);
    else if (kind === POWER_RAPID) player.rapidTimer = POWERUP.rapidSeconds;
    else if (kind === POWER_MAGNET) player.magnetTimer = POWERUP.magnetSeconds;
    else if (kind === POWER_HEART) {
      if (state.lives < LIVES) state.lives += 1;
      else state.score += 500;
    }
    popup(pools.popups, player.x, player.y - 28, kind === POWER_HEART ? '+1 LIFE' : kind.toUpperCase(), '#b78cff', 18);
  }

  /**
   * One fixed step. `control` is { mx, my, aimX, aimY, aimSeen, firing, dash }.
   * With `harmless` set (the title screen's backdrop) the ship flies a slow orbit, shades drift
   * without chasing, and nothing scores or dies.
   */
  function step(dt, control, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt);
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (player.rapidTimer > 0) player.rapidTimer = Math.max(0, player.rapidTimer - dt);
    if (player.magnetTimer > 0) player.magnetTimer = Math.max(0, player.magnetTimer - dt);
    if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.comboChain = 0;
    }

    if (harmless) {
      // Attract mode: the ship orbits the field centre, shades drift, nothing can die.
      state.titleAngle += dt * 0.35;
      const cx = FIELD.width / 2 + Math.cos(state.titleAngle) * 320;
      const cy = FIELD.height / 2 + Math.sin(state.titleAngle * 1.7) * 170;
      const px = player.x;
      const py = player.y;
      player.x = cx;
      player.y = cy;
      player.angle = Math.atan2(cy - py, cx - px);
      trail.push(player.x, player.y, dt, TRAIL_SAMPLE);
      trail.age(dt, PLAYER.trailLife);
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0 && countActive(pools.enemies) < 10) {
        spawnEnemy(pick(random, [KIND_DRIFTER, KIND_DART, KIND_SPLITTER]));
        state.spawnTimer = 0.9;
      }
      for (const enemy of pools.enemies) {
        if (!enemy.active) continue;
        enemy.angle += enemy.spin * dt;
        enemy.x += Math.cos(enemy.angle) * enemy.speed * 0.4 * dt;
        enemy.y += Math.sin(enemy.angle) * enemy.speed * 0.4 * dt;
        // Keep the drifters inside the frame on the title screen: a half-clipped shade
        // at the edge reads as a mistake in a still.
        if (enemy.x < 30 || enemy.x > FIELD.width - 30) enemy.angle = Math.PI - enemy.angle;
        if (enemy.y < 30 || enemy.y > FIELD.height - 30) enemy.angle = -enemy.angle;
      }
      for (const particle of pools.particles) {
        if (!particle.active) continue;
        particle.life -= dt;
        if (particle.life <= 0) particle.active = false;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
      }
      return 0;
    }

    // --- waves ---
    if (state.wave === 0) {
      state.betweenTimer -= dt;
      if (state.betweenTimer <= 0) startWave(1);
    } else if (state.queue.length > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnEnemy(state.queue.shift());
        // Later waves spawn faster, so the field stays crowded as the budget grows.
        state.spawnTimer = Math.max(0.3, WAVE.spawnGap - (state.wave - 1) * 0.03);
      }
    } else if (countActive(pools.enemies) === 0) {
      const bonus = WAVE.clearBonus(state.wave);
      state.score += bonus;
      popup(pools.popups, FIELD.width / 2, FIELD.height / 2 - 60, `WAVE ${state.wave} CLEAR  +${bonus}`, '#7df9ff', 24);
      events |= EVENT_WAVE;
      state.betweenTimer = WAVE.betweenSeconds;
      startWave(state.wave + 1);
    }

    // --- player movement ---
    const dashing = player.dashTimer > 0;
    if (control.dash && player.dashCooldown <= 0 && !dashing) {
      const mx = control.mx;
      const my = control.my;
      const length = Math.hypot(mx, my);
      if (length > 0.01) {
        player.dashX = mx / length;
        player.dashY = my / length;
      } else {
        player.dashX = Math.cos(player.angle);
        player.dashY = Math.sin(player.angle);
      }
      player.dashTimer = PLAYER.dashTime;
      player.dashCooldown = PLAYER.dashCooldown;
      player.invulnerable = Math.max(player.invulnerable, PLAYER.dashTime + 0.15);
      burst(pools.particles, player.x, player.y, '#37f5d3', 10, 220, 0.4, 3);
      events |= EVENT_DASH;
    }
    if (dashing) {
      player.dashTimer -= dt;
      player.vx = player.dashX * PLAYER.dashSpeed;
      player.vy = player.dashY * PLAYER.dashSpeed;
    } else {
      player.vx += control.mx * PLAYER.accel * dt;
      player.vy += control.my * PLAYER.accel * dt;
      const speed = Math.hypot(player.vx, player.vy);
      const max = PLAYER.speed;
      if (speed > max) {
        player.vx = (player.vx / speed) * max;
        player.vy = (player.vy / speed) * max;
      }
      // Gentle drag so the ship stops when the keys lift.
      player.vx *= Math.pow(0.0015, dt);
      player.vy *= Math.pow(0.0015, dt);
    }
    player.x = Math.min(FIELD.width - PLAYER.radius, Math.max(PLAYER.radius, player.x + player.vx * dt));
    player.y = Math.min(FIELD.height - PLAYER.radius, Math.max(PLAYER.radius, player.y + player.vy * dt));

    // Aim: at the mouse when it has moved, else at the nearest shade.
    const target = control.aimSeen ? null : nearestEnemy(player.x, player.y);
    const aimX = target !== null ? target.x : control.aimX;
    const aimY = target !== null ? target.y : control.aimY;
    player.angle = Math.atan2(aimY - player.y, aimX - player.x);

    // Trail: record the ship, age the points.
    trail.push(player.x, player.y, dt, TRAIL_SAMPLE);
    trail.age(dt, PLAYER.trailLife);

    // --- firing (automatic: bolts fly toward the aim point) ---
    player.fireTimer -= dt;
    const interval = player.rapidTimer > 0 ? PLAYER.fireInterval / 2 : PLAYER.fireInterval;
    if (player.fireTimer <= 0) {
      fireBolt();
      player.fireTimer = interval;
    }

    // --- bolts ---
    for (const bolt of pools.bolts) {
      if (!bolt.active) continue;
      bolt.life -= dt;
      if (bolt.life <= 0) {
        bolt.active = false;
        continue;
      }
      bolt.x += bolt.vx * dt;
      bolt.y += bolt.vy * dt;
      if (bolt.x < 0 || bolt.x > FIELD.width || bolt.y < 0 || bolt.y > FIELD.height) {
        bolt.active = false;
        continue;
      }
      for (const enemy of pools.enemies) {
        if (!enemy.active) continue;
        const reach = enemy.radius + PLAYER.boltRadius;
        if (distanceSq(bolt.x, bolt.y, enemy.x, enemy.y) < reach * reach) {
          bolt.active = false;
          if (damageEnemy(enemy, 1)) events |= EVENT_KILL;
          break;
        }
      }
      if (!bolt.active) continue;
      for (const orb of pools.orbs) {
        if (!orb.active) continue;
        const reach = ORB_RADIUS + PLAYER.boltRadius;
        if (distanceSq(bolt.x, bolt.y, orb.x, orb.y) < reach * reach) {
          orb.active = false;
          bolt.active = false;
          burst(pools.particles, orb.x, orb.y, '#ff5da2', 6, 160, 0.4, 2);
          break;
        }
      }
    }

    // --- trail burn: shades crossing the fresh trail take damage ---
    for (const enemy of pools.enemies) {
      if (!enemy.active) continue;
      for (const point of trail.points) {
        if (!point.active || point.age > 1.2) continue;
        const reach = enemy.radius + 12;
        if (distanceSq(point.x, point.y, enemy.x, enemy.y) < reach * reach) {
          if (damageEnemy(enemy, PLAYER.trailDamage * dt)) events |= EVENT_KILL;
          break;
        }
      }
    }

    // --- enemies ---
    for (const enemy of pools.enemies) {
      if (!enemy.active) continue;
      if (enemy.flash > 0) enemy.flash = Math.max(0, enemy.flash - dt);
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;
      enemy.angle += enemy.spin * dt * 0.2;
      if (enemy.kind === KIND_DART) {
        // The dart's nose stays on the ship (its angle is its facing, not a spin).
        enemy.angle = Math.atan2(dy, dx);
        if (enemy.lunge > 0) {
          enemy.lunge -= dt;
          enemy.x += enemy.vx * dt;
          enemy.y += enemy.vy * dt;
        } else {
          enemy.lungeTimer -= dt;
          enemy.x += nx * enemy.speed * dt;
          enemy.y += ny * enemy.speed * dt;
          if (enemy.lungeTimer <= 0 && dist < 300) {
            enemy.lunge = 0.42;
            enemy.vx = nx * 430;
            enemy.vy = ny * 430;
            enemy.lungeTimer = range(random, 1.1, 1.8);
          }
        }
      } else if (enemy.kind === KIND_ELITE) {
        enemy.x += nx * enemy.speed * dt;
        enemy.y += ny * enemy.speed * dt;
        enemy.shootTimer -= dt;
        if (enemy.shootTimer <= 0 && dist < 520) {
          const orb = freeSlot(pools.orbs);
          if (orb !== null) {
            orb.active = true;
            orb.x = enemy.x;
            orb.y = enemy.y;
            orb.vx = nx * ORB_SPEED;
            orb.vy = ny * ORB_SPEED;
            orb.life = 4;
          }
          enemy.shootTimer = 2.2;
        }
      } else {
        enemy.x += nx * enemy.speed * dt;
        enemy.y += ny * enemy.speed * dt;
      }
      enemy.x = Math.min(FIELD.width + 60, Math.max(-60, enemy.x));
      enemy.y = Math.min(FIELD.height + 60, Math.max(-60, enemy.y));
      // Touching the ship hurts it.
      const reach = enemy.radius + PLAYER.radius - 2;
      if (distanceSq(enemy.x, enemy.y, player.x, player.y) < reach * reach) {
        const hurt = hurtPlayer();
        if (hurt !== 0) {
          events |= hurt;
          // The shade bounces off so one touch is one hit.
          enemy.x -= nx * 26;
          enemy.y -= ny * 26;
          if (state.over) break;
        }
      }
    }
    if (state.over) return events;

    // --- elite orbs ---
    for (const orb of pools.orbs) {
      if (!orb.active) continue;
      orb.life -= dt;
      if (orb.life <= 0) {
        orb.active = false;
        continue;
      }
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
      if (orb.x < -20 || orb.x > FIELD.width + 20 || orb.y < -20 || orb.y > FIELD.height + 20) {
        orb.active = false;
        continue;
      }
      const reach = ORB_RADIUS + PLAYER.radius - 2;
      if (distanceSq(orb.x, orb.y, player.x, player.y) < reach * reach) {
        orb.active = false;
        const hurt = hurtPlayer();
        if (hurt !== 0) events |= hurt;
        if (state.over) return events;
      }
    }

    // --- embers ---
    const magnetRadius = player.magnetTimer > 0 ? PLAYER.magnetRadius * 2.2 : PLAYER.magnetRadius;
    for (const ember of pools.embers) {
      if (!ember.active) continue;
      ember.life -= dt;
      if (ember.life <= 0) {
        ember.active = false;
        continue;
      }
      const dx = player.x - ember.x;
      const dy = player.y - ember.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < magnetRadius) {
        const pull = 620 * (1 - dist / (magnetRadius + 60));
        ember.vx += (dx / dist) * pull * dt;
        ember.vy += (dy / dist) * pull * dt;
      }
      ember.vx *= Math.pow(0.05, dt);
      ember.vy *= Math.pow(0.05, dt);
      ember.x += ember.vx * dt;
      ember.y += ember.vy * dt;
      if (dist < PLAYER.collectRadius) {
        ember.active = false;
        state.embersCollected += 1;
        const points = Math.round(COMBO.emberPoints * comboMultiplier());
        state.score += points;
        popup(pools.popups, ember.x, ember.y, `+${points}`, '#ffb347', 13);
        burst(pools.particles, ember.x, ember.y, '#ffb347', 4, 120, 0.35, 2);
        events |= EVENT_EMBER;
      }
    }

    // --- power-ups ---
    for (const powerup of pools.powerups) {
      if (!powerup.active) continue;
      powerup.life -= dt;
      if (powerup.life <= 0) {
        powerup.active = false;
        continue;
      }
      powerup.x += powerup.vx * dt;
      powerup.y += powerup.vy * dt;
      const reach = 20 + PLAYER.radius;
      if (distanceSq(powerup.x, powerup.y, player.x, player.y) < reach * reach) {
        powerup.active = false;
        applyPowerup(powerup.kind);
        events |= EVENT_POWERUP;
      }
    }

    // --- particles and popups ---
    for (const particle of pools.particles) {
      if (!particle.active) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.active = false;
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.pow(0.1, dt);
      particle.vy *= Math.pow(0.1, dt);
    }
    for (const popupItem of pools.popups) {
      if (!popupItem.active) continue;
      popupItem.life -= dt;
      if (popupItem.life <= 0) popupItem.active = false;
      popupItem.y -= 34 * dt;
    }
    return events;
  }

  reset();
  return {
    state, reset, step,
    comboMultiplier, foesLeft,
    startWave,
  };
}
