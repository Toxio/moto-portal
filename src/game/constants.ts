export const GAME_PATH = '/game';

export const GAME_W = 640;
export const GAME_H = 316;

export const HUD_H = 34;
export const ROAD_TOP = 232;
export const LANE_COUNT = 3;
export const LANE_H = 28;

export const PLAYER_X = 96;
export const PLAYER_W = 78;
export const PLAYER_H = 60;

export const START_SPEED = 118;
export const MAX_SPEED = 268;
export const SPEED_GAIN = 3.6;

export const JUMP_V = -210;
export const GRAVITY = 620;

export const LIVES_MAX = 3;
export const INVULN_MS = 1400;
export const WHEELIE_BONUS_MS = 1800;
export const MULT_MAX = 5;
export const MULT_PICKUP_MS = 8000;

export const HS_KEY = 'la-moto-ride-highscore';

export const PALETTE = {
  skyTop: '#3b9ee8',
  skyBot: '#8ed0f5',
  cloud: '#f4fbff',
  river: '#2a7cb0',
  riverHi: '#4aa3d4',
  building: '#6d7c8c',
  building2: '#556270',
  window: '#dce8f4',
  monument: '#c9a227',
  road: '#3c3c44',
  roadDark: '#2e2e34',
  lane: '#e8e2c8',
  curb: '#8a8a92',
  panel: '#0c0c10',
  hud: '#08080c',
  text: '#f4f1e8',
  gold: '#f0c419',
  accent: '#e11d2e',
  heart: '#e0243a',
} as const;
