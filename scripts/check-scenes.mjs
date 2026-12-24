// Run with Node >= 22.23.4 from the repository root.
import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { workload, percentile } from '../src/lab/comparison.ts';
import { decode } from '../src/engines/model.ts';
import { lineIndices } from '../src/engines/types.ts';
import { CpuParticles, seedParticles } from '../src/engines/particles.ts';
for (const [file, triangles, parts] of [
  ['trefoil', 112896, 1],
  ['orbit', 42944, 20],
  ['wave', 163840, 1],
  ['matrix', 35000, 125],
]) {
  const blob = await readFile('public/models/' + file + '.glb');
  const model = await decode(new Uint8Array(blob).buffer);
  assert.equal(model.triangles, triangles);
  assert.equal(model.parts.length, parts);
  let radius = 0;
  for (const part of model.parts) {
    assert.equal(lineIndices(part).length, part.indices.length * 2);
    assert.ok(part.data.every(Number.isFinite));
    for (let i = 0; i < part.data.length; i += 11)
      radius = Math.max(radius, Math.hypot(part.data[i], part.data[i + 1], part.data[i + 2]));
  }
  assert.ok(Math.abs(radius - 1) < 1e-5);
  console.log(file, triangles, parts);
}
await assert.rejects(decode(new ArrayBuffer(16)));
for (const mode of [0, 1]) {
  const seed = seedParticles(1000, mode);
  const a = new CpuParticles(seed, mode),
    b = new CpuParticles(seed, mode);
  for (let i = 0; i < 4; i++) {
    const state = a.step(1 / 60);
    assert.ok(state.every(Number.isFinite));
    assert.deepEqual(state, b.step(1 / 60));
  }
  const restart = seedParticles(1000, 1 - mode);
  assert.equal(a.reset(restart, 1 - mode), true);
  assert.deepEqual(a.step(1 / 60), new CpuParticles(restart, 1 - mode).step(1 / 60));
  assert.equal(a.reset(new Float32Array(0), mode), false);
}

for (const api of ['WebGL2', 'WebGPU']) {
  assert.deepEqual(workload(api, 125, 0, false), { draws: 125, commands: 125, bytes: 20000 });
}
assert.deepEqual(workload('WebGPU', 125, 0, true), { draws: 125, commands: 1, bytes: 20000 });
assert.deepEqual(workload('WebGPU', 125, 1000, true), { draws: 126, commands: 2, bytes: 20080 });
assert.deepEqual(workload('WebGL2', 1, 20000, true), { draws: 2, commands: 2, bytes: 640224 });
assert.deepEqual(workload('WebGPU', 1, 20000, true), { draws: 2, commands: 2, bytes: 240 });
assert.deepEqual(workload('CPU', 1, 20000, false), { draws: 2, commands: null, bytes: null });
assert.equal(
  percentile(
    Array.from({ length: 100 }, (_, i) => 100 - i),
    0.95,
  ),
  95,
);
console.log('Comparaisons CPU, commandes et transferts vérifiés');
