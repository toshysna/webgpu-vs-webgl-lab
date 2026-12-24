import type { F32 } from './types';
// v7 particle layout: position, life, velocity, padding. Seeded once for the pair.
export function seedParticles(count: number, physics: number) {
  const seed = new Float32Array(count * 8);
  let state = 17;
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < seed.length; i += 8) {
    const a = rand() * Math.PI * 2,
      y = rand() * 2 - 1,
      r = Math.sqrt(1 - y * y),
      x = r * Math.sin(a),
      z = r * Math.cos(a);
    const radius = physics ? 0.65 + 0.58 * rand() : 0.15 * rand(),
      speed = 0.5 + rand() * 1.25;
    seed[i] = x * radius;
    seed[i + 1] = y * radius;
    seed[i + 2] = z * radius;
    seed[i + 3] = 1;
    seed[i + 4] = physics ? -z * 0.31 : x * speed;
    seed[i + 5] = physics ? 0 : y * speed + 0.6;
    seed[i + 6] = physics ? x * 0.31 : z * speed;
  }
  return seed;
}
export class CpuParticles {
  private data: F32;
  private next: F32;
  private physics: number;
  constructor(seed: F32, physics: number) {
    this.physics = physics;
    this.data = seed.slice();
    this.next = seed.slice();
  }
  reset(seed: F32, physics: number) {
    if (seed.length !== this.data.length) return false;
    this.physics = physics;
    this.data.set(seed);
    this.next.set(seed);
    return true;
  }
  step(dt: number) {
    const d = this.data,
      out = this.next;
    for (let i = 0; i < d.length; i += 8) {
      const x = d[i],
        y = d[i + 1],
        z = d[i + 2];
      let vx = d[i + 4],
        vy = d[i + 5],
        vz = d[i + 6];
      if (this.physics === 0) {
        vx *= 1 - 0.3 * dt;
        vy = (vy - 2 * dt) * (1 - 0.3 * dt);
        vz *= 1 - 0.3 * dt;
        out[i + 3] = Math.max(0, d[i + 3] - 0.18 * dt);
      } else {
        let ax = 0,
          ay = 0,
          az = 0;
        for (let j = 0; j < d.length; j += 8) {
          if (i === j) continue;
          const dx = d[j] - x,
            dy = d[j + 1] - y,
            dz = d[j + 2] - z,
            dist2 = dx * dx + dy * dy + dz * dz + 0.0001;
          const g = 0.0002 / (dist2 * Math.sqrt(dist2));
          ax += dx * g;
          ay += dy * g;
          az += dz * g;
        }
        vx += ax * dt;
        vy += ay * dt;
        vz += az * dt;
        const s = Math.min(1, 3 / Math.sqrt(vx * vx + vy * vy + vz * vz));
        vx *= s;
        vy *= s;
        vz *= s;
      }
      out[i] = x + vx * dt;
      out[i + 1] = y + vy * dt;
      out[i + 2] = z + vz * dt;
      if (this.physics) {
        const radius = Math.hypot(out[i], out[i + 1], out[i + 2]);
        if (radius > 2.5) {
          const a = out[i] / radius,
            b = out[i + 1] / radius,
            c = out[i + 2] / radius,
            dot = vx * a + vy * b + vz * c;
          out[i] = a * 2.5;
          out[i + 1] = b * 2.5;
          out[i + 2] = c * 2.5;
          vx = vx * 0.5 - a * dot;
          vy = vy * 0.5 - b * dot;
          vz = vz * 0.5 - c * dot;
        }
      }
      out[i + 4] = vx;
      out[i + 5] = vy;
      out[i + 6] = vz;
    }
    this.data = out;
    this.next = d;
    return out;
  }
}
