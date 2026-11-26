// Run the engine without a browser; render-only sprite functions are stubbed.
import ts from 'typescript';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = await mkdtemp(join(tmpdir(), 'la-moto-test-'));
try {
  for (const file of ['constants', 'types', 'assetFrames', 'draw', 'bikeSprite', 'engine']) {
    const source = await readFile(new URL(`../src/game/${file}.ts`, import.meta.url), 'utf8');
    const output = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    await writeFile(
      join(dir, `${file}.mjs`),
      output.replace(/from '(\.\/[^']+)'/g, "from '$1.mjs'"),
    );
  }
  await writeFile(
    join(dir, 'sprites.mjs'),
    'export const spr = () => undefined; export const blitGround = () => {}; export const blitImg = () => {};',
  );
  const { MotoGameEngine } = await import(pathToFileURL(join(dir, 'engine.mjs')).href);
  const game = () => {
    const e = new MotoGameEngine({ getContext: () => ({}) });
    e.tapStart();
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
  let e = game();
  e.setInput({ wheelie: true });
  run(e, 2);
  assert(e.wheelieBank > 150);
  let before = e.score;
  e.setInput({ wheelie: false });
  run(e, 1 / 60);
  assert(e.score - before > 150);
  assert.equal(e.multiplier, 2);
  assert.equal(e.wheelieBank, 0);
  console.log('PASS: wheelie bank paid on release');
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
