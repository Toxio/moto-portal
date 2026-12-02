import {
  BONUS_FRAMES,
  HOLE_FRAMES,
  CAR_FRAMES,
  scaledHeight,
  TRUCK_FRAMES,
  TRUCK_TRAILER_OVERLAP,
  SIGN_FRAMES,
  LAMP_FRAME,
  RAIL_FRAME,
  type SpriteRect,
} from './assetFrames';
import { GAME_H, GAME_W, HUD_H, LANE_COUNT, LANE_H, PALETTE, ROAD_TOP } from './constants';
import { spr } from './sprites';
import type { Actor } from './types';

export function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  ctx.fillStyle = color;
  ctx.fillRect((x + 0.5) | 0, (y + 0.5) | 0, w, h);
}

export function laneY(lane: number): number {
  return ROAD_TOP + 8 + lane * LANE_H;
}

export function skyCycle(dist: number): 0 | 1 | 2 {
  return (((dist / 2400) | 0) % 3) as 0 | 1 | 2;
}

const KYIV_VIEWS = ['kyivRiver', 'kyivPodil', 'kyivMaidan'] as const;
const VIEW_DISTANCE = 1200;
const TRANSITION_DISTANCE = 160;

function drawPanorama(ctx: CanvasRenderingContext2D, image: HTMLImageElement, progress: number) {
  // Pan inside one oversize image. Its outer edges never meet on screen.
  const height = ROAD_TOP - HUD_H;
  const width = Math.max(GAME_W, Math.round((image.width * height) / image.height));
  const x = -Math.round((width - GAME_W) * progress);
  ctx.drawImage(image, x, HUD_H, width, height);
}

export function drawBackground(ctx: CanvasRenderingContext2D, dist: number) {
  const cycle = skyCycle(dist);
  const skyH = ROAD_TOP - HUD_H;
  const fill = cycle === 0 ? '#3b9ee8' : cycle === 1 ? '#c45a2a' : '#16122a';
  px(ctx, 0, HUD_H, GAME_W, skyH, fill);

  const section = Math.floor(dist / VIEW_DISTANCE);
  const local = dist % VIEW_DISTANCE;
  const current = spr(KYIV_VIEWS[section % KYIV_VIEWS.length]);
  const next = spr(KYIV_VIEWS[(section + 1) % KYIV_VIEWS.length]);
  const viewDuration = VIEW_DISTANCE + TRANSITION_DISTANCE;
  if (current) drawPanorama(ctx, current, (local + TRANSITION_DISTANCE) / viewDuration);
  const overlap = local - (VIEW_DISTANCE - TRANSITION_DISTANCE);
  if (next && (overlap > 0 || !current)) {
    ctx.save();
    ctx.globalAlpha = current ? overlap / TRANSITION_DISTANCE : 1;
    drawPanorama(ctx, next, Math.max(0, overlap) / viewDuration);
    ctx.restore();
  }

  // Each boulevard has four trees of one species, a street light, and an open view.
  const spacing = 126;
  const offset = Math.floor(dist * 0.85);
  for (let slot = Math.floor(offset / spacing); slot * spacing - offset < GAME_W; slot++) {
    const x = slot * spacing - offset;
    const position = slot % 6;
    if (position === 4) {
      drawSheetFrame(ctx, 'decorSheet', LAMP_FRAME, x, ROAD_TOP - 82, 33, 82);
    } else if (position < 4) {
      const tree = spr(Math.floor(slot / 6) % 2 === 0 ? 'poplar' : 'chestnut');
      if (tree) ctx.drawImage(tree, x, ROAD_TOP - tree.height, tree.width, tree.height);
    } else if (slot % 12 === 5) {
      drawSheetFrame(ctx, 'decorSheet', SIGN_FRAMES[0], x, ROAD_TOP - 40, 25, 40);
    }
  }
  if (cycle !== 0) {
    px(ctx, 0, HUD_H, GAME_W, skyH, cycle === 1 ? 'rgba(177,75,35,0.27)' : 'rgba(8,15,62,0.66)');
  }
  px(ctx, 0, ROAD_TOP - 6, GAME_W, 6, '#6a6a72');
  px(ctx, 0, ROAD_TOP - 5, GAME_W, 2, '#9a9aa4');
}

export function drawRoad(ctx: CanvasRenderingContext2D, dist: number) {
  const roadH = GAME_H - ROAD_TOP;
  const night = skyCycle(dist) === 2;
  px(ctx, 0, ROAD_TOP, GAME_W, roadH, night ? '#2a2a32' : PALETTE.road);
  px(ctx, 0, ROAD_TOP, GAME_W, 3, PALETTE.curb);
  px(ctx, 0, GAME_H - 3, GAME_W, 3, PALETTE.curb);

  const dash = ((dist * 1.4) | 0) % 28;
  for (let lane = 1; lane < LANE_COUNT; lane++) {
    const y = ROAD_TOP + lane * LANE_H;
    for (let x = -dash; x < GAME_W; x += 28) {
      px(ctx, x, y, 16, 2, PALETTE.lane);
    }
  }

  const railWidth = 180;
  const railHeight = scaledHeight(RAIL_FRAME, railWidth);
  const railShift = Math.floor(dist * 1.1) % railWidth;
  for (let x = -railShift; x < GAME_W; x += railWidth) {
    drawSheetFrame(ctx, 'decorSheet', RAIL_FRAME, x, ROAD_TOP - railHeight, railWidth, railHeight);
  }
}

export function drawActor(ctx: CanvasRenderingContext2D, actor: Actor, now: number) {
  const ground = laneY(actor.lane) + 18;
  if (actor.kind === 'pothole') drawPothole(ctx, actor, ground);
  else if (actor.kind === 'cone') drawCone(ctx, actor, ground);
  else if (actor.kind === 'police') drawPolice(ctx, actor, ground, now);
  else if (actor.kind === 'car') drawCar(ctx, actor, ground);
  else if (actor.kind === 'truck') drawTruck(ctx, actor, ground);
  else if (actor.kind === 'barrier') drawLaneBarrier(ctx, actor, ground);
  else if (actor.kind === 'coin' || actor.kind === 'mult' || actor.kind === 'star')
    drawPickup(ctx, actor, ground - 30, actor.kind);
}

function drawSizedActor(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  actor: Actor,
  ground: number,
) {
  ctx.drawImage(img, Math.round(actor.x), Math.round(ground - actor.h), actor.w, actor.h);
}

function drawSheetFrame(
  ctx: CanvasRenderingContext2D,
  sheet: string,
  rect: SpriteRect,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const img = spr(sheet);
  if (!img) return;
  const [sx, sy, sw, sh] = rect;
  ctx.drawImage(img, sx, sy, sw, sh, Math.round(x), Math.round(y), w, h);
}

function drawPothole(ctx: CanvasRenderingContext2D, actor: Actor, ground: number) {
  drawSheetFrame(
    ctx,
    'holesSheet',
    HOLE_FRAMES[actor.variant % HOLE_FRAMES.length],
    actor.x,
    ground - actor.h,
    actor.w,
    actor.h,
  );
}

function drawCone(ctx: CanvasRenderingContext2D, actor: Actor, ground: number) {
  const names = ['cone', 'cone2', 'coneDown'] as const;
  const img = spr(names[actor.variant % 3]);
  if (img) drawSizedActor(ctx, img, actor, ground);
}

function drawPolice(ctx: CanvasRenderingContext2D, actor: Actor, ground: number, now: number) {
  const sheet = spr('policeSheet');
  if (sheet) {
    // Both frames share the same tyre baseline and scale; the lit siren is taller.
    // Select regions directly from the original transparent sheet without altering the asset.
    const sourceX = now % 360 < 180 ? 31 : 981;
    const height = (370 / 910) * actor.w;
    ctx.drawImage(
      sheet,
      sourceX,
      247,
      910,
      370,
      Math.round(actor.x),
      Math.round(ground - height),
      actor.w,
      height,
    );
    return;
  }
  const img = spr(now % 360 < 180 ? 'police1' : 'police2') ?? spr('police1');
  if (img) drawSizedActor(ctx, img, actor, ground);
}

function drawCar(ctx: CanvasRenderingContext2D, actor: Actor, ground: number) {
  drawSheetFrame(
    ctx,
    'carsSheet',
    CAR_FRAMES[actor.variant % CAR_FRAMES.length].rect,
    actor.x,
    ground - actor.h,
    actor.w,
    actor.h,
  );
}

function drawTruck(ctx: CanvasRenderingContext2D, actor: Actor, ground: number) {
  const [cab, trailer] = TRUCK_FRAMES;
  const cabX = actor.variant === 1 ? actor.x + trailer.width - TRUCK_TRAILER_OVERLAP : actor.x;
  const cabHeight = scaledHeight(cab.rect, cab.width);
  drawSheetFrame(ctx, 'truckSheet', cab.rect, cabX, ground - cabHeight, cab.width, cabHeight);
  if (actor.variant === 1) {
    const trailerHeight = scaledHeight(trailer.rect, trailer.width);
    drawSheetFrame(
      ctx,
      'truckSheet',
      trailer.rect,
      actor.x,
      ground - trailerHeight,
      trailer.width,
      trailerHeight,
    );
  }
}

function drawLaneBarrier(ctx: CanvasRenderingContext2D, actor: Actor, ground: number) {
  const img = spr(actor.variant % 2 === 0 ? 'rock' : 'barrier');
  if (img) drawSizedActor(ctx, img, actor, ground);
}

function drawPickup(
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  y: number,
  kind: 'coin' | 'mult' | 'star',
) {
  drawSheetFrame(ctx, 'bonusSheet', BONUS_FRAMES[kind], actor.x, y, actor.w, actor.h);
}
