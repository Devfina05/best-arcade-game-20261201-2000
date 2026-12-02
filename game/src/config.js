// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 14,
  speed: 350,
  accel: 2600,
  fireInterval: 0.16,
  boltSpeed: 740,
  boltRadius: 4,
  trailLife: 1.6,
  trailDamage: 26,
  dashSpeed: 920,
  dashTime: 0.18,
  dashCooldown: 2.2,
  invulnerableAfterHit: 2.0,
  magnetRadius: 150,
  collectRadius: 24,
};

export const LIVES = 3;

/** Enemy kinds: cost in the wave budget, health, speed, score and embers dropped. */
export const ENEMY = {
  drifter: { cost: 1, hp: 2, speed: 96, radius: 16, score: 50, embers: 2 },
  dart: { cost: 2, hp: 1, speed: 175, radius: 11, score: 80, embers: 1 },
  tank: { cost: 3, hp: 6, speed: 56, radius: 26, score: 150, embers: 3 },
  splitter: { cost: 2, hp: 3, speed: 82, radius: 18, score: 120, embers: 2 },
  mini: { cost: 0, hp: 1, speed: 145, radius: 10, score: 40, embers: 1 },
  elite: { cost: 5, hp: 14, speed: 72, radius: 32, score: 400, embers: 5 },
};

export const WAVE = {
  /** Budget points for wave n: 6 + 3n. Elites join from wave 4. */
  budget: (n) => 6 + 3 * n,
  spawnGap: 0.55,
  clearBonus: (n) => 250 * n,
  betweenSeconds: 2.6,
};

export const COMBO = {
  windowSeconds: 3.0,
  step: 0.25,
  maxChain: 20,
  emberPoints: 10,
};

export const POWERUP = {
  dropChance: 0.03,
  rapidSeconds: 8,
  magnetSeconds: 10,
  shieldHits: 1,
};

export const POOL = { enemies: 48, bolts: 64, embers: 96, particles: 320, popups: 24, orbs: 32 };

export const PALETTE = {
  backdrop: '#070a1a',
  nebulaA: '#1b2a6b',
  nebulaB: '#3b1a5e',
  nebulaC: '#0a3a4a',
  star: '#dfe8ff',
  player: '#7df9ff',
  playerCore: '#ffffff',
  trailHead: '#37f5d3',
  trailTail: '#7b5cff',
  bolt: '#ffe45e',
  ember: '#ffb347',
  drifter: '#ff5d73',
  dart: '#ff9f43',
  tank: '#c86bff',
  splitter: '#4dff88',
  mini: '#7dffb0',
  elite: '#ff2e88',
  orb: '#ff5da2',
  shield: '#6fd3ff',
  rapid: '#ffe45e',
  magnet: '#b78cff',
  heart: '#ff6b81',
  text: '#eef2ff',
  muted: '#93a0c4',
  panel: 'rgba(10, 14, 34, 0.82)',
  danger: '#ff3b57',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'lumen-trail.best';
