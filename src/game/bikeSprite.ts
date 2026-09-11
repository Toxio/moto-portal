import { blitGround, blitImg, spr } from './sprites';

interface BikePose {
  wheelie: boolean;
  balance: number;
  jump: boolean;
  air: number;
  frame: number;
  flash: boolean;
}

// Source rectangles select the supplied sheets without rewriting their pixels.
// Rear tyre position is the anchor so changes of pose do not move the bike along the road.
const RIDE_FRAMES = [
  [32, 38, 642, 470],
  [756, 38, 642, 470],
  [32, 559, 642, 470],
  [756, 559, 642, 470],
] as const;
const WHEELIE_FRAMES = [
  { rect: [8, 440, 412, 393], rearX: 96 },
  { rect: [432, 420, 403, 408], rearX: 99 },
  { rect: [836, 401, 414, 428], rearX: 152 },
] as const;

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

  const sheet = spr(opts.wheelie ? 'riderWheelie' : 'riderRide');
  if (!sheet) {
    const fallback = spr(opts.wheelie ? 'wheelie1' : 'ride1');
    if (fallback) blitGround(ctx, fallback, gx, gy + 2, 0.76);
    return;
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (opts.wheelie) {
    const stage = opts.balance < 0.25 ? 0 : opts.balance < 0.65 ? 1 : 2;
    const { rect, rearX } = WHEELIE_FRAMES[stage];
    const scale = 0.166;
    const [sx, sy, sw, sh] = rect;
    ctx.drawImage(
      sheet,
      sx,
      sy,
      sw,
      sh,
      gx + 13 - rearX * scale,
      gy - sh * scale,
      sw * scale,
      sh * scale,
    );
  } else {
    const [sx, sy, sw, sh] = RIDE_FRAMES[opts.frame % RIDE_FRAMES.length];
    const scale = 78 / sw;
    ctx.translate(gx + 13, gy);
    if (opts.jump) ctx.rotate(-Math.min(0.18, opts.air / 180));
    ctx.drawImage(sheet, sx, sy, sw, sh, -13, -sh * scale, 78, sh * scale);
  }
  ctx.restore();
}
