import {
  CAR_FRAMES,
  HOLE_FRAMES,
  BONUS_FRAMES,
  TRUCK_FRAMES,
  TRUCK_TRAILER_OVERLAP,
  TREE_FRAMES,
  SIGN_FRAMES,
  LAMP_FRAME,
} from './assetFrames';
import {
  GAME_H,
  GAME_W,
  GRAVITY,
  HUD_H,
  HS_KEY,
  INVULN_MS,
  JUMP_V,
  LANE_COUNT,
  LIVES_MAX,
  MAX_SPEED,
  MULT_MAX,
  MULT_PICKUP_MS,
  PLAYER_W,
  PLAYER_X,
  SPEED_GAIN,
  START_SPEED,
} from './constants';
import { drawBike } from './bikeSprite';
import { drawActor, drawBackground, drawRoad, laneY } from './draw';
import {
  isDecor,
  isObstacle,
  isPickup,
  type Actor,
  type GameStatus,
  type InputState,
  type ObstacleKind,
} from './types';

function loadHighScore(): number {
  try {
    return Number(localStorage.getItem(HS_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveHighScore(value: number) {
  try {
    localStorage.setItem(HS_KEY, String(value));
  } catch {
    /* ignore quota / private mode */
  }
}

function hit(a: { x: number; y: number; w: number; h: number }, b: Actor, by: number): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < by + b.h && a.y + a.h > by;
}

const DECOR_KINDS = ['tree', 'lamp', 'sign'] as const;

export class MotoGameEngine {
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private last = 0;
  private running = false;

  private status: GameStatus = 'title';
  private input: InputState = { left: false, right: false, wheelie: false, jump: false };
  private prevLeft = false;
  private prevRight = false;
  private jumpLock = false;

  private score = 0;
  private highScore = loadHighScore();
  private distPx = 0;
  private timeSec = 0;
  private lives = LIVES_MAX;
  private clock = 0;
  private wheelieBank = 0;
  private balance = 0;
  private wheelieBlocked = false;
  private multiplier = 1;
  private speed = START_SPEED;
  private level = 1;
  private levelFlashUntil = 0;

  private lane = 1;
  private laneF = 1;
  private vy = 0;
  private yOff = 0;
  private wheelie = false;
  private wheelieMs = 0;

  private invulnUntil = 0;
  private multUntil = 0;
  private toast = '';
  private toastUntil = 0;
  private nextId = 1;
  private spawnAcc = 0;
  private decorAcc = 0;
  private actors: Actor[] = [];
  private frame = 0;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
    canvas.width = GAME_W;
    canvas.height = GAME_H - HUD_H;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.033, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.render(this.clock);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  getPanelState() {
    return {
      speed: Math.round(this.speed * 0.48),
      balance: Math.round(this.balance * 100),
      bank: Math.floor(this.wheelieBank),
      status: this.status,
      score: Math.floor(this.score),
      distance: this.status === 'title' ? '0.0' : (this.distPx / 900).toFixed(1),
      time: Math.floor(this.timeSec),
      lives: this.lives,
      multiplier: this.multiplier,
      highScore: this.highScore,
      message: this.clock < this.levelFlashUntil ? `УРОВЕНЬ ${this.level}` : this.toast,
    };
  }

  setInput(partial: Partial<InputState>) {
    this.input = { ...this.input, ...partial };
  }

  tapStart() {
    if (this.status === 'title' || this.status === 'over') this.reset();
    else if (this.status === 'paused') this.status = 'playing';
  }

  togglePause() {
    if (this.status === 'playing') this.pause();
    else if (this.status === 'paused') this.status = 'playing';
  }

  pause() {
    this.input = { left: false, right: false, wheelie: false, jump: false };
    this.prevLeft = this.prevRight = this.jumpLock = false;
    if (this.status === 'playing') this.status = 'paused';
  }

  private reset() {
    this.status = 'playing';
    this.score = 0;
    this.distPx = 0;
    this.timeSec = 0;
    this.lives = LIVES_MAX;
    this.clock = 0;
    this.balance = 0;
    this.wheelieBank = 0;
    this.wheelieBlocked = false;
    this.input = { left: false, right: false, wheelie: false, jump: false };
    this.prevLeft = this.prevRight = this.jumpLock = false;
    this.multiplier = 1;
    this.speed = START_SPEED;
    this.level = 1;
    this.levelFlashUntil = 0;
    this.lane = 1;
    this.laneF = 1;
    this.vy = 0;
    this.yOff = 0;
    this.wheelie = false;
    this.wheelieMs = 0;

    this.invulnUntil = 0;
    this.multUntil = 0;
    this.toast = '';
    this.actors = [];
    this.spawnAcc = 0.4;
    this.decorAcc = 1.2;
    this.nextId = 1;
  }

  private showToast(text: string, ms = 900) {
    this.toast = text;
    this.toastUntil = this.clock + ms;
  }

  private update(dt: number) {
    if (this.status === 'title') {
      this.distPx += 40 * dt;
      return;
    }
    if (this.status !== 'playing') return;

    this.clock += dt * 1000;
    const now = this.clock;
    this.timeSec += dt;
    this.speed = Math.min(MAX_SPEED, START_SPEED + this.timeSec * SPEED_GAIN);
    this.distPx += this.speed * dt;
    this.frame = ((this.timeSec * 12) | 0) % 12;
    this.score += this.speed * dt * 0.12 * this.multiplier;

    const nextLevel = 1 + ((this.distPx / 2800) | 0);
    if (nextLevel > this.level) {
      this.level = nextLevel;
      this.levelFlashUntil = now + 1400;
      this.showToast(`УРОВЕНЬ ${this.level}`, 1200);
    }

    if (this.multUntil && now > this.multUntil) {
      this.multiplier = 1;
      this.multUntil = 0;
    }
    if (this.toast && now > this.toastUntil) this.toast = '';

    this.steer(dt);
    this.airAndWheelie(dt);
    this.spawn(dt);
    this.moveActors(dt, now);
    if (this.status === 'playing' && !this.wheelie && this.yOff === 0) this.landWheelie();
  }

  private steer(dt: number) {
    if (this.input.left && !this.prevLeft) this.lane = Math.max(0, this.lane - 1);
    if (this.input.right && !this.prevRight) this.lane = Math.min(LANE_COUNT - 1, this.lane + 1);
    this.prevLeft = this.input.left;
    this.prevRight = this.input.right;
    this.laneF += (this.lane - this.laneF) * Math.min(1, 14 * dt);
  }

  private airAndWheelie(dt: number) {
    const grounded = this.yOff >= 0 && this.vy >= 0;
    if (this.input.jump && !this.jumpLock && grounded) {
      this.vy = JUMP_V;
      this.yOff = -1;
      this.wheelie = false;
      this.jumpLock = true;
    }
    if (!this.input.jump) this.jumpLock = false;

    if (!grounded || this.yOff < 0) {
      this.vy += GRAVITY * dt;
      this.yOff += this.vy * dt;
      if (this.yOff >= 0) {
        this.yOff = 0;
        this.vy = 0;
      }
      this.wheelie = false;
      return;
    }

    if (!this.input.wheelie) this.wheelieBlocked = false;
    this.wheelie = this.input.wheelie && !this.wheelieBlocked && this.clock >= this.invulnUntil;
    if (this.wheelie) {
      this.wheelieMs += dt * 1000;
      this.balance = Math.min(1, this.balance + dt * (0.22 + (this.speed / MAX_SPEED) * 0.08));
      this.wheelieBank += this.speed * dt * 0.8 * this.multiplier;
      if (this.balance >= 1) {
        this.wheelieBlocked = true;
        this.crash(this.clock);
        this.showToast('ПЕРЕБОР! ОТПУСКАЙ ВИЛЛИ РАНЬШЕ', 1400);
      }
    } else {
      this.balance = Math.max(0, this.balance - dt * 0.65);
    }
  }

  private landWheelie() {
    if (this.wheelieMs >= 600) {
      const bonus = Math.round(this.wheelieBank);
      this.score += bonus;
      if (this.wheelieMs >= 1800) this.bumpMult();
      this.showToast(`ВИЛЛИ +${bonus} · x${this.multiplier}`, 1200);
    }
    this.wheelieMs = 0;
    this.wheelieBank = 0;
  }

  private bumpMult() {
    this.multiplier = Math.min(MULT_MAX, this.multiplier + 1);
    this.multUntil = this.clock + MULT_PICKUP_MS;
  }

  private spawn(dt: number) {
    this.spawnAcc -= dt;
    this.decorAcc -= dt;
    if (this.decorAcc <= 0) {
      const kind = DECOR_KINDS[(Math.random() * DECOR_KINDS.length) | 0];
      const frames = kind === 'tree' ? TREE_FRAMES : kind === 'sign' ? SIGN_FRAMES : [LAMP_FRAME];
      const variant = Math.floor(Math.random() * frames.length);
      const rect = frames[variant];
      const h = kind === 'tree' ? 76 : kind === 'lamp' ? 86 : 42;
      const w = Math.round((h * rect[2]) / rect[3]);
      this.actors.push(this.make(kind, GAME_W + 20, 0, w, h, variant));
      this.decorAcc = 1.6 + Math.random() * 2.4;
    }
    if (this.spawnAcc > 0) return;

    const gap = Math.max(1.0, 1.8 - this.timeSec * 0.008);
    this.spawnAcc = gap;

    const freeLane = (Math.random() * LANE_COUNT) | 0;
    const pattern = Math.random();
    if (pattern < 0.18) {
      const lane = (freeLane + 1 + ((Math.random() * 2) | 0)) % LANE_COUNT;
      for (let i = 0; i < 3; i++) this.spawnPickup('coin', GAME_W + 24 + i * 22, lane);
    } else if (pattern < 0.24) {
      this.spawnPickup('star', GAME_W + 24, (freeLane + 1) % LANE_COUNT);
    } else if (pattern < 0.3) {
      this.spawnPickup('mult', GAME_W + 24, (freeLane + 1) % LANE_COUNT);
    } else {
      const used = new Set<number>();
      const count = Math.random() < 0.38 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        let lane = (Math.random() * LANE_COUNT) | 0;
        if (lane === freeLane || used.has(lane)) lane = (lane + 1) % LANE_COUNT;
        if (lane === freeLane || used.has(lane)) continue;
        used.add(lane);
        const spec = this.pickObstacle();
        this.actors.push(this.make(spec.kind, GAME_W + 16, lane, spec.w, spec.h, spec.variant));
      }
    }
  }

  private pickObstacle(): { kind: ObstacleKind; variant: number; w: number; h: number } {
    const r = Math.random();
    if (r < 0.18) {
      const variant = Math.floor(Math.random() * HOLE_FRAMES.length);
      const [, , w, h] = HOLE_FRAMES[variant];
      return { kind: 'pothole', variant, w: 36, h: Math.round((36 * h) / w) };
    }
    if (r < 0.36) return { kind: 'cone', variant: (Math.random() * 3) | 0, w: 22, h: 24 };
    if (r < 0.48) return { kind: 'barrier', variant: (Math.random() * 2) | 0, w: 40, h: 22 };
    if (r < 0.78) {
      const variant = Math.floor(Math.random() * CAR_FRAMES.length);
      const {
        rect: [, , w, h],
        width,
      } = CAR_FRAMES[variant];
      return { kind: 'car', variant, w: width, h: Math.round((width * h) / w) };
    }
    if (r < 0.92 || this.timeSec < 10) return { kind: 'police', variant: 0, w: 86, h: 32 };
    const trailer = Math.random() < 0.4;
    const frame = TRUCK_FRAMES[0];
    return {
      kind: 'truck',
      variant: trailer ? 1 : 0,
      w: trailer ? frame.width + TRUCK_FRAMES[1].width - TRUCK_TRAILER_OVERLAP : frame.width,
      h: Math.round((frame.width * frame.rect[3]) / frame.rect[2]),
    };
  }

  private spawnPickup(kind: 'coin' | 'mult' | 'star', x: number, lane: number) {
    const w = kind === 'coin' ? 20 : 24;
    const [, , sw, sh] = BONUS_FRAMES[kind];
    this.actors.push(this.make(kind, x, lane, w, Math.round((w * sh) / sw)));
  }

  private make(
    kind: Actor['kind'],
    x: number,
    lane: number,
    w: number,
    h: number,
    variant = 0,
  ): Actor {
    const id = this.nextId;
    this.nextId += 1;
    return { id, x, lane, w, h, kind, variant, passed: false, collected: false };
  }

  private moveActors(dt: number, now: number) {
    const airborne = this.yOff < -12;
    const ply = {
      x: PLAYER_X + 12,
      y: laneY(this.laneF) + 18 + this.yOff - 38,
      w: PLAYER_W - 24,
      h: 36,
    };

    for (const actor of this.actors) {
      actor.x -= this.speed * dt;
      if (actor.collected) continue;
      if (isDecor(actor.kind)) continue;

      if (isPickup(actor.kind)) {
        const by = laneY(actor.lane) - 12;
        if (Math.abs(actor.lane - this.laneF) < 0.45 && hit(ply, actor, by)) {
          actor.collected = true;
          if (actor.kind === 'coin') {
            this.score += 80 * this.multiplier;
          } else if (actor.kind === 'star') {
            this.score += 220 * this.multiplier;
            this.invulnUntil = now + 4000;
            this.showToast('ЩИТ · 4 СЕКУНДЫ');
          } else {
            this.bumpMult();
            this.score += 250 * this.multiplier;
            this.showToast(`МНОЖИТЕЛЬ x${this.multiplier}`);
          }
        }
        continue;
      }

      if (!isObstacle(actor.kind)) continue;

      const by = laneY(actor.lane) + 18 - actor.h;
      const clearHeight = this.clearOf(actor.kind, airborne);

      if (!actor.passed && actor.x + actor.w < PLAYER_X) {
        actor.passed = true;
        if (actor.lane !== this.lane || clearHeight) {
          this.score += 120 * this.multiplier;
          if (actor.lane === this.lane) {
            this.showToast('ЧИСТЫЙ ПРОЕЗД');
            if (Math.random() < 0.4) this.bumpMult();
          }
        }
      }

      const invuln = now < this.invulnUntil;
      if (invuln || Math.abs(actor.lane - this.laneF) >= 0.45 || clearHeight) continue;
      if (
        !(actor.kind === 'pothole'
          ? ply.x < actor.x + actor.w && ply.x + ply.w > actor.x
          : hit(ply, actor, by))
      )
        continue;

      actor.collected = true;
      this.crash(now);
    }

    this.actors = this.actors.filter((a) => a.x + a.w > -80 && !a.collected);
  }

  private clearOf(kind: ObstacleKind, airborne: boolean): boolean {
    if (kind === 'truck') return this.yOff < -30;
    if (kind === 'police' || kind === 'car') return this.yOff < -20;
    if (kind === 'pothole') return airborne || this.yOff < -10;
    return airborne;
  }

  private crash(now: number) {
    this.lives -= 1;
    this.wheelieMs = 0;
    this.wheelieBank = 0;
    this.balance = 0;
    this.wheelie = false;
    this.invulnUntil = now + INVULN_MS;
    this.multiplier = 1;
    this.showToast('АВАРИЯ!', 700);
    if (this.lives <= 0) {
      this.lives = 0;

      this.status = 'over';
      this.highScore = Math.max(this.highScore, this.score | 0);
      saveHighScore(this.highScore);
    }
  }

  private render(now: number) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, -HUD_H);
    ctx.imageSmoothingEnabled = false;
    drawBackground(ctx, this.distPx);
    drawRoad(ctx, this.distPx);

    const decor = this.actors.filter((a) => isDecor(a.kind));
    for (const actor of decor) drawActor(ctx, actor, now);

    const sorted = this.actors.filter((a) => !isDecor(a.kind)).sort((a, b) => a.lane - b.lane);
    let playerDrawn = false;
    for (const actor of sorted) {
      if (!playerDrawn && actor.lane > this.laneF) {
        this.drawPlayer(now);
        playerDrawn = true;
      }
      drawActor(ctx, actor, now);
    }
    if (!playerDrawn) this.drawPlayer(now);
  }

  private drawPlayer(now: number) {
    this.ctx.fillStyle = '#11182788';
    this.ctx.beginPath();
    this.ctx.ellipse(PLAYER_X + 38, laneY(this.laneF) + 19, 32, 4, 0, 0, Math.PI * 2);
    this.ctx.fill();
    drawBike(this.ctx, PLAYER_X, laneY(this.laneF) + this.yOff + 18, {
      wheelie: this.wheelie,
      balance: this.balance,
      jump: this.yOff < -4,
      air: -this.yOff,
      frame: this.frame,
      flash: now < this.invulnUntil,
    });
  }
}
