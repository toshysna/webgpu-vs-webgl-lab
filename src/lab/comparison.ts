import type { Engine } from '../engines/types';

// Count the recurring payload of bufferSubData / uniformMatrix4fv / writeBuffer.
// Textures, initial seed, static geometry and driver overhead are excluded.
export function workload(backend: Engine['backend'], parts: number, particles: number, bundle: boolean) {
  const hasParticles = Number(particles > 0);
  const draws = parts + hasParticles;
  if (backend === 'CPU') return { draws, commands: null, bytes: null };
  const gpu = backend === 'WebGPU';
  const commands = (gpu && bundle ? 1 : parts) + hasParticles;
  // Each GL particle has 8 float components. WebGPU only receives SimParams (16 bytes).
  // Both also receive a 4x4 MVP matrix for the particle pass.
  const bytes = 160 * parts + (particles ? 64 + (gpu ? 16 : 32 * particles) : 0);
  return { draws, commands, bytes };
}
export function percentile(values: number[], p: number) {
  return values.length ? [...values].sort((a, b) => a - b)[Math.ceil(p * values.length) - 1] : 0;
}
