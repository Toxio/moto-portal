// Run the engine without a browser; render-only sprite functions are stubbed.
import ts from 'typescript';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = await mkdtemp(join(tmpdir(), 'la-moto-test-'));
try {
  const languageSource = await readFile(new URL('../src/lib/language.ts', import.meta.url), 'utf8');
  const translations = await readFile(new URL('../src/lib/uk.json', import.meta.url), 'utf8');
  await writeFile(join(dir, 'uk.json'), translations);
  await writeFile(
    join(dir, 'language.mjs'),
    ts.transpileModule(
      languageSource.replace("from './uk.json'", "from './uk.json' with { type: 'json' }"),
      { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
    ).outputText,
  );
  for (const file of ['constants', 'types', 'assetFrames', 'draw', 'bikeSprite', 'engine']) {
    const source = await readFile(new URL(`../src/game/${file}.ts`, import.meta.url), 'utf8');
    const output = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    await writeFile(
      join(dir, `${file}.mjs`),
      output
        .replace("from '@/lib/language'", "from './language'")
        .replace(/from '(\.\/[^']+)'/g, "from '$1.mjs'"),
    );
  }
  await writeFile(
    join(dir, 'sprites.mjs'),
    "export const spr = name => name === 'kyivRoute' ? {width: 1896, height: 204} : undefined; export const blitGround = () => {}; export const blitImg = () => {};",
  );
  const { MotoGameEngine } = await import(pathToFileURL(join(dir, 'engine.mjs')).href);
  const { drawScenery } = await import(pathToFileURL(join(dir, 'draw.mjs')).href);
  const { GAME_W, DISTANCE_PER_KM } = await import(pathToFileURL(join(dir, 'constants.mjs')).href);
  const routeDraws = (distance) => {
    const draws = [];
    drawScenery(
      {
        fillRect() {},
        drawImage(_image, x, _y, width) {
          draws.push({ x, width });
        },
      },
      distance,
    );
    return draws;
  };
  const loop = 36 * DISTANCE_PER_KM;
  const [{ width }] = routeDraws(0);
  assert.equal(routeDraws(loop / 3)[0].x, -Math.floor(width / 3));
  assert.deepEqual(routeDraws(loop), routeDraws(0));
  for (const distance of [0, loop / 3, (2 * loop) / 3, loop - 1]) {
    const draws = routeDraws(distance);
    assert(draws[0].x <= 0 && draws.at(-1).x + width >= GAME_W);
    if (draws.length === 2) assert.equal(draws[0].x + width, draws[1].x);
    const step = (draws[0].x - routeDraws(distance + 1)[0].x + width) % width;
    assert(step <= 1);
  }
  console.log('PASS: Kyiv scenery scrolls continuously through three districts and the loop seam');
  const game = (onSound) => {
    const e = new MotoGameEngine({ getContext: () => ({}) }, onSound);
    e.tapStart();
    e.actors = [];
    e.spawn = () => {};
    return e;
  };
  const run = (e, s) => {
    for (let i = 0; i < Math.round(s * 60); i++) e.update(1 / 60);
  };
  const obstacle = (lane = 1, kind = 'cone') => ({
    id: 1,
    x: 120,
    lane,
    w: 22,
    h: 24,
    kind,
    variant: 0,
    passed: false,
    collected: false,
  });
  const sounds = [];
  const audibleRide = game((sound) => sounds.push(sound));
  for (const kind of ['coin', 'mult', 'star', 'cone']) {
    audibleRide.actors = [obstacle(1, kind)];
    run(audibleRide, 0.1);
  }
  assert.deepEqual(sounds, ['coin', 'bonus', 'bonus']);
  run(audibleRide, 4);
  audibleRide.actors = [obstacle(), obstacle()];
  run(audibleRide, 0.1);
  assert.deepEqual(sounds, ['coin', 'bonus', 'bonus', 'crash']);
  console.log('PASS: pickups and unshielded crashes emit one sound per event');
  const taps = game();
  const tap = (key) => {
    taps.setInput({ [key]: true });
    taps.setInput({ [key]: false });
  };
  tap('left');
  run(taps, 0.1);
  assert.equal(taps.lane, 0);
  tap('right');
  tap('right');
  run(taps, 0.1);
  assert.equal(taps.lane, 2);
  taps.setInput({ left: true });
  run(taps, 0.5);
  assert.equal(taps.lane, 1);
  tap('jump');
  run(taps, 1 / 60);
  assert(taps.yOff < 0);
  run(taps, 1);
  taps.setInput({ jump: true });
  run(taps, 1 / 60);
  assert(taps.yOff < 0);
  console.log('PASS: short taps survive frame boundaries and each lane press moves once');
  let e = game();
  e.setInput({ wheelie: true });
  e.setInput({ wheelie: true }, 'ArrowLeft');
  e.setInput({ wheelie: false });
  run(e, 1);
  const midStunt = e.wheelieBank;
  assert(midStunt > 0);
  e.setInput({ wheelie: true }, 'KeyW');
  e.setInput({ wheelie: false }, 'ArrowLeft');
  run(e, 1);
  assert(e.wheelieBank > midStunt);
  assert(e.wheelieBank > 150);
  let before = e.score;
  e.setInput({ wheelie: false }, 'KeyW');
  run(e, 1 / 60);
  assert(e.score - before > 150);
  assert.equal(e.multiplier, 2);
  assert.equal(e.wheelieBank, 0);
  console.log('PASS: wheelie bank paid on release');
  const { START_SPEED, PLAYER_W } = await import(pathToFileURL(join(dir, 'constants.mjs')).href);
  const ride = new MotoGameEngine({ getContext: () => ({}) });
  ride.tapStart();
  run(ride, 1.8);
  assert.equal(ride.lives, 3);
  run(ride, 0.5);
  assert.equal(ride.lives, 2);
  const { isObstacle, isPickup } = await import(pathToFileURL(join(dir, 'types.mjs')).href);
  const random = Math.random;
  // Check the first transition at its intended distance independently of the level formula.
  ride.distPx = 1119;
  ride.update(0);
  assert.equal(ride.level, 1);
  assert.equal(ride.speed, START_SPEED);
  let previousSpeed = 0;
  let previousDensity = 0;
  try {
    for (const level of [1, 2, 3, 10, 30]) {
      ride.distPx = (level - 1) * 1120;
      ride.update(0);
      assert.equal(ride.level, level);
      assert(ride.speed > previousSpeed);
      let count = 0;
      let distance = 0;
      for (let wave = 0; wave < 100; wave++) {
        const rolls = [0.75, (wave + 0.5) / 100, 0.3];
        let index = 0;
        Math.random = () => rolls[index++] ?? 0.1;
        ride.distanceToWave = 0;
        ride.actors = [];
        ride.spawn(0);
        const obstacles = ride.actors.filter((actor) => isObstacle(actor.kind));
        for (const obstacle of obstacles) {
          assert(ride.distanceToWave >= obstacle.w + PLAYER_W + ride.speed * 0.42);
        }
        const lanes = new Set(obstacles.map((actor) => actor.lane));
        assert(lanes.size >= 1 && lanes.size <= 2 && lanes.size === obstacles.length);
        assert(ride.actors.every((actor) => !isPickup(actor.kind) || !lanes.has(actor.lane)));
        count += obstacles.length;
        distance += ride.distanceToWave;
      }
      const obstaclesPerSecond = (count * ride.speed) / distance;
      assert(obstaclesPerSecond > previousDensity);
      previousDensity = obstaclesPerSecond;
      previousSpeed = ride.speed;
    }
  } finally {
    Math.random = random;
  }
  ride.status = 'over';
  ride.tapStart();
  assert.equal(ride.level, 1);
  assert.equal(ride.speed, START_SPEED);
  console.log(
    'PASS: levels increase road speed and obstacle density, keep a free lane, and reset on restart',
  );
  const pace = game();
  for (const [seconds, minimum] of [
    [30, 150],
    [60, 180],
    [120, 205],
  ]) {
    run(pace, seconds - pace.timeSec);
    const { speed } = pace.getPanelState();
    assert(speed >= minimum);
    console.log(`PASS: at ${seconds}s the speedometer reads ${speed} km/h`);
  }

  e = game();
  e.setInput({ wheelie: true });
  run(e, 8);
  assert.equal(e.lives, 2);
  assert.equal(e.wheelieBank, 0);
  console.log('PASS: overbalance crashes once until release');
  e = game();
  e.bumpMult();
  run(e, 1);
  e.pause();
  const time = e.clock;
  run(e, 20);
  assert.equal(e.clock, time);
  assert.equal(e.multiplier, 2);
  e.tapStart();
  run(e, 8);
  assert.equal(e.multiplier, 1);
  console.log('PASS: pause freezes timers; multiplier fully expires');
  e = game();
  e.actors = [obstacle()];
  run(e, 1 / 60);
  assert.equal(e.lives, 2);
  console.log('PASS: grounded collision');
  e = game();
  e.yOff = -25;
  e.actors = [obstacle()];
  e.moveActors(0, e.clock);
  assert.equal(e.lives, 3);
  console.log('PASS: jump clears cone');
  e = game();
  e.actors = [obstacle(0)];
  run(e, 1 / 60);
  assert.equal(e.lives, 3);
  console.log('PASS: adjacent lane does not collide');
  e = game();
  e.actors = [obstacle(1, 'pothole')];
  run(e, 1 / 60);
  assert.equal(e.lives, 2);
  console.log('PASS: pothole contacts tyres');
  e = game();
  e.actors = [obstacle(1, 'star')];
  run(e, 1 / 60);
  assert(e.invulnUntil > e.clock);
  e.actors = [obstacle()];
  run(e, 1 / 60);
  assert.equal(e.lives, 3);
  console.log('PASS: collected shield protects rider');
  e = game();
  e.setInput({ left: true, jump: true, wheelie: true });
  e.pause();
  assert(Object.values(e.input).every((v) => !v));
  e.tapStart();
  assert.equal(e.status, 'playing');
  console.log('PASS: blur/pause releases inputs');
  e = game();
  e.setInput({ wheelie: true });
  run(e, 2);
  e.setInput({ wheelie: false, jump: true });
  run(e, 1 / 60);
  assert(e.wheelieBank > 0);
  run(e, 0.8);
  assert.equal(e.wheelieBank, 0);
  assert.equal(e.multiplier, 2);
  console.log('PASS: airborne stunt pays after landing');
} finally {
  await rm(dir, { recursive: true, force: true });
}
