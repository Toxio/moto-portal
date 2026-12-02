import { blitGround, blitImg, spr } from './sprites';

interface BikePose {
  wheelie: boolean;
  balance: number;
  jump: boolean;
  air: number;
  frame: number;
  flash: boolean;
}

// Four cruising frames above three wheelie poses and the airborne pose.
const FRAME_W = 176;
const FRAME_H = 160;

export function drawBike(ctx: CanvasRenderingContext2D, x: number, y: number, opts: BikePose) {
  if (opts.flash && ((performance.now() / 80) | 0) % 2 === 0) return;

  const gx = Math.round(x);
  const gy = Math.round(y);
  const dust = spr('dust');
  if (dust && !opts.jump && (opts.frame & 1) === 0) {
    ctx.save();
    ctx.globalAlpha = opts.wheelie ? 0.45 : 0.2;
    blitImg(ctx, dust, gx - 26, gy - 6, 0.3);
    ctx.restore();
  }

  const sheet = spr('riderPoses');
  if (!sheet) {
    const fallback = spr(opts.wheelie ? 'wheelie1' : 'ride1');
    if (fallback) blitGround(ctx, fallback, gx, gy + 2, 0.76);
    return;
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  let column = opts.frame % 4;
  if (opts.wheelie) column = opts.balance < 0.25 ? 0 : opts.balance < 0.65 ? 1 : 2;
  else if (opts.jump) column = 3;
  const row = opts.wheelie || opts.jump ? 1 : 0;
  // Every frame has the rear tyre contact at (36, 158) in source pixels.
  ctx.translate(gx + 13, gy);
  if (opts.jump && !opts.wheelie) ctx.rotate(-Math.min(0.18, opts.air / 180));
  ctx.drawImage(
    sheet,
    column * FRAME_W,
    row * FRAME_H,
    FRAME_W,
    FRAME_H,
    -18,
    -79,
    FRAME_W / 2,
    FRAME_H / 2,
  );
  ctx.restore();
}
