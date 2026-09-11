import { BONUS_FRAMES, HOLE_FRAMES, CAR_FRAMES, type SpriteRect } from './assetFrames';
import { GAME_H, GAME_W, HUD_H, LANE_COUNT, LANE_H, PALETTE, ROAD_TOP } from './constants';
import { blitGround, spr } from './sprites';
import { isDecor, type Actor } from './types';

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

export function drawBackground(ctx: CanvasRenderingContext2D, dist: number) {
  const cycle = skyCycle(dist);
  const skyH = ROAD_TOP - HUD_H;
  const fill = cycle === 0 ? '#3b9ee8' : cycle === 1 ? '#c45a2a' : '#16122a';
  px(ctx, 0, HUD_H, GAME_W, skyH, fill);

  const bgName = cycle === 0 ? 'bgDay' : cycle === 1 ? 'bgSunset' : 'bgNight';
  const img = spr(bgName);
  if (img) {
    // Scale panel to cover full canvas width; tile only if narrower than canvas.
    // Use integer scale to keep the pixel-art look crisp.
    const scale = Math.max(2, Math.ceil(GAME_W / img.width));
    const destW = img.width * scale;
    const destH = img.height * scale;
    const shift = ((dist * 0.22) | 0) % destW;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HUD_H, GAME_W, skyH);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    for (let x = -shift; x < GAME_W; x += destW) {
      ctx.drawImage(img, 0, 0, img.width, img.height, x | 0, ROAD_TOP - destH, destW, destH);
    }
    ctx.restore();
  }

  // Code-drawn scenery stays independent of replaceable sprite assets.
  const signX = 480 - ((dist * 0.35) % 940);
  px(ctx, signX + 18, 177, 6, 48, '#273346');
  px(ctx, signX + 112, 177, 6, 48, '#273346');
  px(ctx, signX, 115, 140, 68, '#a2b6c7');
  px(ctx, signX + 3, 118, 134, 62, '#172236');
  px(ctx, signX + 7, 122, 126, 54, '#0b1220');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 16px "Pixel Ultima", monospace';
  ctx.fillStyle = '#f4f1e8';
  ctx.fillText('RIDE FAST', signX + 70, 143);
  ctx.font = '400 16px "Pixel Ultima", monospace';
  ctx.fillStyle = PALETTE.gold;
  ctx.fillText('LA MOTO', signX + 70, 166);
  ctx.textAlign = 'left';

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

  const railShift = ((dist * 1.1) | 0) % 18;
  for (let x = -railShift; x < GAME_W; x += 18) {
    px(ctx, x, ROAD_TOP - 14, 2, 10, '#c5c5cc');
  }
  px(ctx, 0, ROAD_TOP - 14, GAME_W, 2, '#d8d8de');
}

export function drawActor(ctx: CanvasRenderingContext2D, actor: Actor, now: number) {
  if (isDecor(actor.kind)) {
    drawDecor(ctx, actor);
    return;
  }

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
  if (actor.variant === 1) {
    const trailer = spr('trailer');
    if (trailer) drawSizedActor(ctx, trailer, actor, ground);
    return;
  }
  const img = spr('truck');
  if (img) drawSizedActor(ctx, img, actor, ground);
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

function drawDecor(ctx: CanvasRenderingContext2D, actor: Actor) {
  const ground = ROAD_TOP + 4;
  if (actor.kind === 'tree') {
    const img = spr(actor.variant % 2 === 0 ? 'tree1' : 'tree2');
    if (img) blitGround(ctx, img, actor.x, ground, 1);
    return;
  }
  if (actor.kind === 'lamp') {
    const img = spr('lamp');
    if (img) blitGround(ctx, img, actor.x, ground, 1);
    return;
  }
  if (actor.kind === 'grass') {
    const img = spr('grass');
    if (img) blitGround(ctx, img, actor.x, ground + 2, 1);
    return;
  }
  const signs = ['sign60', 'signArrow', 'signPolice'] as const;
  const img = spr(signs[actor.variant % 3]);
  if (img) blitGround(ctx, img, actor.x, ground, 1);
}
