// The screenshot scenes behind ?shot=title|action|surge|gameover. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot (keep
// clear of the nearest shade, chase the nearest ember, dash out when cornered), so the frame is
// what a short game really looks like and the same seed always gives the same frame. The
// game-over scene's pilot flies blind — no firing, no dash — so the shades catch it, as a
// hurried player is caught.

import { FIELD, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const TITLE_SECONDS = 6;
const ACTION_SECONDS = 75;
const SURGE_SECONDS = 120;
const END_LIMIT_SECONDS = 600;
const SAMPLE = 1 / 30;

/** Distance from the ship at which the pilot starts running from a shade. */
const FLEE_RADIUS = 130;
/** Distance from the ship at which the pilot starts chasing an ember. */
const CHASE_RADIUS = 420;

/**
 * One autopilot decision: a control object { mx, my, aimX, aimY, aimSeen, firing, dash }.
 * The pilot steers away from the nearest shade inside FLEE_RADIUS, toward the nearest ember
 * inside CHASE_RADIUS, and otherwise drifts toward the centre; it aims at the nearest shade
 * and dashes when a shade gets very close and the dash is ready.
 */
export function autopilot(state) {
  const player = state.player;
  const enemies = state.pools.enemies;
  const embers = state.pools.embers;
  let nearestEnemy = null;
  let nearestEnemyDistance = Infinity;
  for (const enemy of enemies) {
    if (!enemy.active) continue;
    const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
    if (distance < nearestEnemyDistance) {
      nearestEnemyDistance = distance;
      nearestEnemy = enemy;
    }
  }
  let nearestEmber = null;
  let nearestEmberDistance = Infinity;
  for (const ember of embers) {
    if (!ember.active) continue;
    const distance = Math.hypot(ember.x - player.x, ember.y - player.y);
    if (distance < nearestEmberDistance) {
      nearestEmberDistance = distance;
      nearestEmber = ember;
    }
  }
  let mx = 0;
  let my = 0;
  if (nearestEnemy !== null && nearestEnemyDistance < FLEE_RADIUS) {
    // Run: directly away from the threat.
    mx = (player.x - nearestEnemy.x) / nearestEnemyDistance;
    my = (player.y - nearestEnemy.y) / nearestEnemyDistance;
  } else if (nearestEmber !== null && nearestEmberDistance < CHASE_RADIUS) {
    mx = (nearestEmber.x - player.x) / nearestEmberDistance;
    my = (nearestEmber.y - player.y) / nearestEmberDistance;
  } else {
    // Drift toward the centre so the ship keeps moving and the trail keeps burning.
    const dx = FIELD.width / 2 - player.x;
    const dy = FIELD.height / 2 - player.y;
    const distance = Math.hypot(dx, dy) || 1;
    if (distance > 140) {
      mx = dx / distance;
      my = dy / distance;
    } else {
      // Circle the centre: a wide orbit keeps the trail long and the shades chasing.
      mx = -dy / distance;
      my = dx / distance;
    }
  }
  const length = Math.hypot(mx, my) || 1;
  const dash = nearestEnemy !== null && nearestEnemyDistance < 90 && player.dashCooldown <= 0;
  return {
    mx: mx / length,
    my: my / length,
    aimX: nearestEnemy !== null ? nearestEnemy.x : FIELD.width / 2,
    aimY: nearestEnemy !== null ? nearestEnemy.y : FIELD.height / 2,
    aimSeen: true,
    firing: true,
    dash,
  };
}

/** The blind pilot for the game-over scene: it flees the nearest shade but never dashes and
 * never chases embers, so it scores a little, then the shades catch it — as a hurried player
 * is caught. */
function blindPilot(state) {
  const player = state.player;
  let nearest = null;
  let nearestDistance = Infinity;
  for (const enemy of state.pools.enemies) {
    if (!enemy.active) continue;
    const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = enemy;
    }
  }
  let mx;
  let my;
  if (nearest !== null) {
    mx = (player.x - nearest.x) / nearestDistance;
    my = (player.y - nearest.y) / nearestDistance;
  } else {
    const dx = FIELD.width / 2 - player.x;
    const dy = FIELD.height / 2 - player.y;
    const distance = Math.hypot(dx, dy) || 1;
    mx = -dy / distance;
    my = dx / distance;
  }
  return {
    mx,
    my,
    aimX: FIELD.width / 2,
    aimY: FIELD.height / 2,
    aimSeen: true,
    firing: false,
    dash: false,
  };
}

/** Run the world forward for up to `seconds` under the given pilot, stopping early on game over
 * or when `ready(state)` first holds (a busy frame: enough shades on screen to show the game
 * at its best). Returns true when the run ended on game over. */
function playFor(world, seconds, pilot, ready) {
  for (let index = 0; index < seconds / STEP; index += 1) {
    if (world.step(STEP, pilot(world.state), false) & EVENT_OVER) return true;
    if (ready !== undefined && ready(world.state)) return false;
  }
  return world.state.over;
}

/** How many shades are alive right now. */
function liveShades(state) {
  let count = 0;
  for (const enemy of state.pools.enemies) if (enemy.active) count += 1;
  return count;
}

/**
 * Set `world` to the named scene (title, action, surge or gameover; any other name is title)
 * and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'action') {
    // A busy mid-wave frame: at least 7 shades alive in wave 3 or later, or the cap.
    const over = playFor(world, ACTION_SECONDS, autopilot, (state) => state.wave >= 3 && liveShades(state) >= 7);
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'surge') {
    // The late-game surge: at least 9 shades alive in wave 6 or later, or the cap.
    const over = playFor(world, SURGE_SECONDS, autopilot, (state) => state.wave >= 6 && liveShades(state) >= 9);
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'gameover') {
    // The blind pilot dies on its own; if it somehow survives the limit, the frame is still
    // a late wave, but the loop above returns over=true only on a real game over.
    playFor(world, END_LIMIT_SECONDS, blindPilot);
    return { screen: SCREEN_OVER, best: world.state.score };
  }
  for (let index = 0; index < TITLE_SECONDS / STEP; index += 1) world.step(STEP, autopilot(world.state), true);
  return { screen: SCREEN_TITLE, best: 0 };
}
