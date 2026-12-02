// The pooled entities: enemies, bolts, embers, particles, floating score popups, elite orbs and
// power-ups, plus the comet's light trail. Every pool is allocated once at boot and reused, so
// the game never allocates in the hot loop. Entities carry plain data only; world.js moves them
// and render.js draws them.

import { FIELD, PALETTE, POOL } from './config.js';

export const KIND_DRIFTER = 'drifter';
export const KIND_DART = 'dart';
export const KIND_TANK = 'tank';
export const KIND_SPLITTER = 'splitter';
export const KIND_MINI = 'mini';
export const KIND_ELITE = 'elite';

export const POWER_SHIELD = 'shield';
export const POWER_RAPID = 'rapid';
export const POWER_MAGNET = 'magnet';
export const POWER_HEART = 'heart';

export const KIND_COLOR = {
  [KIND_DRIFTER]: PALETTE.drifter,
  [KIND_DART]: PALETTE.dart,
  [KIND_TANK]: PALETTE.tank,
  [KIND_SPLITTER]: PALETTE.splitter,
  [KIND_MINI]: PALETTE.mini,
  [KIND_ELITE]: PALETTE.elite,
};

export const POWER_COLOR = {
  [POWER_SHIELD]: PALETTE.shield,
  [POWER_RAPID]: PALETTE.rapid,
  [POWER_MAGNET]: PALETTE.magnet,
  [POWER_HEART]: PALETTE.heart,
};

export function createPools() {
  const enemies = [];
  for (let index = 0; index < POOL.enemies; index += 1) {
    enemies.push({ active: false, kind: KIND_DRIFTER, x: 0, y: 0, vx: 0, vy: 0, hp: 1, maxHp: 1, radius: 10, speed: 0, score: 0, embers: 0, flash: 0, lunge: 0, lungeTimer: 0, shootTimer: 0, angle: 0, spin: 0 });
  }
  const bolts = [];
  for (let index = 0; index < POOL.bolts; index += 1) {
    bolts.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  }
  const embers = [];
  for (let index = 0; index < POOL.embers; index += 1) {
    embers.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, value: 1 });
  }
  const particles = [];
  for (let index = 0; index < POOL.particles; index += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff' });
  }
  const popups = [];
  for (let index = 0; index < POOL.popups; index += 1) {
    popups.push({ active: false, x: 0, y: 0, life: 0, text: '', color: '#ffffff', size: 16 });
  }
  const orbs = [];
  for (let index = 0; index < POOL.orbs; index += 1) {
    orbs.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  }
  const powerups = [];
  for (let index = 0; index < 8; index += 1) {
    powerups.push({ active: false, kind: POWER_SHIELD, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  }
  return { enemies, bolts, embers, particles, popups, orbs, powerups };
}

/** First inactive slot in a pool, or null when the pool is full. */
export function freeSlot(pool) {
  for (let index = 0; index < pool.length; index += 1) {
    if (!pool[index].active) return pool[index];
  }
  return null;
}

/** How many of a pool are live right now. */
export function countActive(pool) {
  let count = 0;
  for (const item of pool) if (item.active) count += 1;
  return count;
}

/**
 * The comet's light trail: a ring of recent ship positions. Each point fades over
 * PLAYER.trailLife seconds; anything crossing the fresh part of the trail burns.
 */
export function createTrail(capacity) {
  const points = [];
  for (let index = 0; index < capacity; index += 1) points.push({ x: 0, y: 0, age: 0, active: false });
  let head = 0;
  let timer = 0;
  return {
    points,
    /** Record the ship's position, at most once per sample step. */
    push(x, y, dt, sampleSeconds) {
      timer += dt;
      if (timer < sampleSeconds) return;
      timer = 0;
      const point = points[head];
      head = (head + 1) % points.length;
      point.x = x;
      point.y = y;
      point.age = 0;
      point.active = true;
    },
    /** Age every point; stale ones switch off. */
    age(dt, lifeSeconds) {
      for (const point of points) {
        if (!point.active) continue;
        point.age += dt;
        if (point.age >= lifeSeconds) point.active = false;
      }
    },
    clear() {
      for (const point of points) point.active = false;
      timer = 0;
    },
  };
}

/** A burst of glowing sparks at (x, y): the shared death / pickup / dash effect. */
export function burst(particles, x, y, color, count, speed, life = 0.6, size = 3) {
  let made = 0;
  for (let index = 0; index < particles.length && made < count; index += 1) {
    const particle = particles[index];
    if (particle.active) continue;
    const angle = Math.random() * Math.PI * 2;
    const velocity = speed * (0.35 + Math.random() * 0.65);
    particle.active = true;
    particle.x = x;
    particle.y = y;
    particle.vx = Math.cos(angle) * velocity;
    particle.vy = Math.sin(angle) * velocity;
    particle.life = life * (0.6 + Math.random() * 0.4);
    particle.maxLife = particle.life;
    particle.size = size * (0.7 + Math.random() * 0.6);
    particle.color = color;
    made += 1;
  }
}

/** A floating score text that rises and fades. */
export function popup(popups, x, y, text, color, size = 16) {
  const slot = freeSlot(popups);
  if (slot === null) return;
  slot.active = true;
  slot.x = x;
  slot.y = y;
  slot.life = 0.9;
  slot.text = text;
  slot.color = color;
  slot.size = size;
}

/** A point safely inside the field, away from the given centre. */
export function edgeSpawn(random, margin = 40) {
  const side = Math.floor(random() * 4);
  if (side === 0) return { x: margin + random() * (FIELD.width - margin * 2), y: -margin };
  if (side === 1) return { x: margin + random() * (FIELD.width - margin * 2), y: FIELD.height + margin };
  if (side === 2) return { x: -margin, y: margin + random() * (FIELD.height - margin * 2) };
  return { x: FIELD.width + margin, y: margin + random() * (FIELD.height - margin * 2) };
}
