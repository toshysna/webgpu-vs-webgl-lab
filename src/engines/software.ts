import type { Engine, Frame, Model, Part } from './types';
import { CpuParticles } from './particles';
import { environment } from './studio';
// CPU preview for browsers where either native context is missing. This path
// uses its own z-buffer, and never reports a GPU time or a GPU draw count.
export class Software implements Engine {
  readonly backend = 'CPU';
  private ctx: CanvasRenderingContext2D;
  private image!: ImageData;
  private z = new Float32Array();
  private v = new Float32Array();
  private cloud?: CpuParticles;
  simulate(seed: Float32Array<ArrayBuffer>, physics: number) {
    if (this.cloud?.reset(seed, physics)) return;
    this.cloud = seed.length ? new CpuParticles(seed, physics) : undefined;
  }
  private model!: Model;
  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }
  load(m: Model) {
    this.model = m;
    this.v = new Float32Array(Math.max(...m.parts.map((p) => p.data.length / 11)) * 8);
  }
  dispose() {
    this.z = this.v = new Float32Array();
  }
  draw(f: Frame) {
    const { width: w, height: h } = this.canvas;
    if (!this.image || this.image.width !== w || this.image.height !== h) {
      this.image = this.ctx.createImageData(w, h);
      this.z = new Float32Array(w * h);
    }
    this.image.data.fill(0);
    this.z.fill(Infinity);
    for (const part of this.model.parts) this.raster(part, f, w, h);
    if (this.cloud) {
      const d = this.cloud.step(f.dt),
        m = f.mvp;
      for (let j = 0; j < d.length; j += 8) {
        const x = d[j],
          y = d[j + 1],
          z = d[j + 2],
          iw = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
        const X = (w * 0.5 * (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) * iw)) | 0,
          Y = (h * 0.5 * (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) * iw)) | 0;
        const k = Y * w + X;
        if (
          iw > 0 &&
          X >= 0 &&
          X < w &&
          Y >= 0 &&
          Y < h &&
          this.z[k] > (m[2] * x + m[6] * y + m[10] * z + m[14]) * iw
        ) {
          this.image.data[k * 4] = 90;
          this.image.data[k * 4 + 1] = 200;
          this.image.data[k * 4 + 2] = this.image.data[k * 4 + 3] = 255;
        }
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
  }
  private raster(part: Part, f: Frame, w: number, h: number) {
    const { data, indices: t, color, metal, rough, maps } = part,
      m = f.mvp,
      r = f.rotation,
      v = this.v;
    const lut = environment.pixels,
      pix = this.image.data,
      depth = this.z,
      tex = maps[0],
      fac = metal * (1 - 0.76 * rough);
    const channel = (k: number, c: number, ao: number, lit: number, fresnel: number) => {
      const env = lut[k + c] / 255;
      const base = color[c],
        spec = base * metal + 0.045 * (1 - metal) + fresnel * (1 - base * metal);
      const value =
        ao * (base * (1 - fac) * lit + (12 * env * env * (1 - rough * 0.87) + 0.38 * rough) * spec);
      return (
        255 * Math.sqrt(Math.min(1, (value * (2.51 * value + 0.03)) / (value * (2.43 * value + 0.59) + 0.14)))
      );
    };
    for (let i = 0, j = 0; i < data.length; i += 11, j += 8) {
      const x = data[i],
        y = data[i + 1],
        z = data[i + 2],
        a = data[i + 3],
        b = data[i + 4],
        c = data[i + 5];
      const iw = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
      v[j] = w * 0.5 * (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) * iw);
      v[j + 1] = h * 0.5 * (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) * iw);
      v[j + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * iw;
      const nx = r[0] * a + r[4] * b + r[8] * c,
        ny = r[1] * a + r[5] * b + r[9] * c,
        nz = r[2] * a + r[6] * b + r[10] * c;
      const k =
        4 *
        (Math.min(511, Math.max(0, ((nx + 1) * 256) | 0)) +
          Math.min(511, Math.max(0, ((ny + 1) * 256) | 0)) * 512);
      const lit = lut[k + 3] / 255,
        fresnel = (1 - Math.abs(nz)) ** 5;
      for (let d = 0; d < 3; d++)
        v[j + 3 + d] = f.mode === 1 ? 135 + 97 * lit + d * 8 : channel(k, d, data[i + 8 + d], lit, fresnel);
      v[j + 6] = data[i + 6];
      v[j + 7] = data[i + 7];
    }
    for (let q = 0; q < t.length; q += 3) {
      const i = t[q] * 8,
        j = t[q + 1] * 8,
        k = t[q + 2] * 8;
      const x = v[i],
        y = v[i + 1],
        x1 = v[j],
        y1 = v[j + 1],
        x2 = v[k],
        y2 = v[k + 1];
      const dx = x1 - x,
        dy = y1 - y,
        ex = x2 - x,
        ey = y2 - y,
        det = dx * ey - dy * ex;
      if (Math.abs(det) < 0.00001) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(x, x1, x2))),
        endX = Math.min(w - 1, Math.max(x, x1, x2) | 0);
      const y0 = Math.max(0, Math.ceil(Math.min(y, y1, y2))),
        endY = Math.min(h - 1, Math.max(y, y1, y2) | 0);
      if (f.mode === 2) {
        for (let l = 0; l < 3; l++) {
          const a = t[q + l] * 8,
            b = t[q + ((l + 1) % 3)] * 8,
            ax = v[a],
            ay = v[a + 1],
            ux = v[b] - ax,
            uy = v[b + 1] - ay;
          const n = Math.ceil(Math.max(Math.abs(ux), Math.abs(uy)));
          for (let o = 0; o < n; o++) {
            const X = (ax + (ux * o) / n) | 0,
              Y = (ay + (uy * o) / n) | 0,
              s = (Y * w + X) * 4;
            if (X < 0 || X >= w || Y < 0 || Y >= h) continue;
            pix[s] = 91;
            pix[s + 1] = 183;
            pix[s + 2] = 255;
            pix[s + 3] = 255;
          }
        }
        continue;
      }
      const inv = 1 / det;
      for (let Y = y0; Y <= endY; Y++)
        for (let X = x0; X <= endX; X++) {
          const b = ((X - x) * ey - (Y - y) * ex) * inv,
            c = (dx * (Y - y) - dy * (X - x)) * inv,
            a = 1 - b - c;
          if (a < 0 || b < 0 || c < 0) continue;
          const s = Y * w + X,
            z = a * v[i + 2] + b * v[j + 2] + c * v[k + 2];
          if (depth[s] <= z) continue;
          depth[s] = z;
          let uv = -1;
          if (tex.pixels.length > 4 && f.mode === 0) {
            const U = a * v[i + 6] + b * v[j + 6] + c * v[k + 6],
              V = a * v[i + 7] + b * v[j + 7] + c * v[k + 7];
            uv =
              4 *
              (Math.floor((V - Math.floor(V)) * tex.height) * tex.width +
                Math.floor((U - Math.floor(U)) * tex.width));
          }
          for (let d = 0; d < 3; d++)
            pix[4 * s + d] =
              (a * v[i + 3 + d] + b * v[j + 3 + d] + c * v[k + 3 + d]) *
              (uv < 0 ? 1 : tex.pixels[uv + d] / 255);
          pix[4 * s + 3] = 255;
        }
    }
  }
}
