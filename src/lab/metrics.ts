import type { Frame, Model, Engine } from '../engines/types';
import { workload, percentile } from './comparison';
export const integer = (n: number) => Math.round(n).toLocaleString('fr-FR');
export const decimal = (n: number) => n.toFixed(2).replace('.', ',');
const payload = (n: number | null) =>
  n === null
    ? '—'
    : n < 1024
      ? integer(n) + ' o'
      : (n / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Kio';
export class Metrics {
  history: number[] = [];
  costs: number[] = [];
  rows: (number | null)[][] = [];
  private count = 0;
  private time = 0;
  private cpu = 0;
  private ctx: CanvasRenderingContext2D;
  private color: string;
  fps = 0;
  ms = 0;
  cost = 0;
  ready = false;
  constructor(private section: HTMLElement) {
    this.ctx = section.querySelector<HTMLCanvasElement>('.graph')!.getContext('2d')!;
    this.color = getComputedStyle(section).getPropertyValue('--accent').trim();
  }
  clear() {
    this.history = [];
    this.rows = [];
    this.costs = [];
    this.count = 0;
    this.time = 0;
    this.cpu = 0;
    this.fps = this.ms = this.cost = 0;
    this.ready = false;
    this.ctx.clearRect(0, 0, 280, 82);
    this.section.querySelectorAll('.stats strong').forEach((el) => (el.textContent = '—'));
  }
  add(
    now: number,
    dt: number,
    cost: number,
    model: Model,
    mode: number,
    backend: Engine['backend'],
    particles: number,
    bundle: boolean,
  ) {
    if (!dt) return;
    const set = (s: string, v: string) => {
      this.section.querySelector(s)!.textContent = v;
    };
    this.history.push(dt);
    this.costs.push(cost);
    if (this.history.length > 120) {
      this.history.shift();
      this.costs.shift();
    }
    this.count++;
    this.time += dt;
    this.cpu += cost;
    const { draws, commands, bytes } = workload(backend, model.parts.length, particles, bundle);
    const tris = mode === 2 ? 0 : model.triangles;
    this.rows.push([now, dt, cost, draws, tris, commands, bytes]);
    if (this.rows.length > 1800) this.rows.shift();
    if (this.time < 500 && this.fps > 0) return;
    this.fps = (1000 * this.count) / this.time;
    this.cost = this.cpu / this.count;
    const latest = this.history.slice(-20);
    this.ms = latest.reduce((a, b) => a + b) / latest.length;
    this.count = this.time = this.cpu = 0;
    this.ready = true;
    set('.cpu', decimal(this.cost));
    set('.p95', decimal(percentile(this.costs, 0.95)));
    set('.bytes', payload(bytes));
    set('.tri', integer(tris));
    set('.calls', integer(commands ?? draws));
    set('.commands span', commands === null ? 'Primitives' : 'Commandes');
    this.section.querySelector<HTMLElement>('.transfer')!.hidden = backend === 'CPU';
  }
  chart(max: number) {
    const ctx = this.ctx,
      arr = this.costs;
    ctx.clearRect(0, 0, 280, 82);
    ctx.beginPath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = this.color;
    for (let i = 0; i < arr.length; i++) {
      const y = 76 - 70 * Math.min(1, arr[i] / max);
      const x = (280 * i) / Math.max(1, arr.length - 1);
      if (!i) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.lineTo(280, 82);
    ctx.lineTo(0, 82);
    const fade = ctx.createLinearGradient(0, 0, 0, 82);
    fade.addColorStop(0, this.color + '88');
    fade.addColorStop(1, this.color + '00');
    ctx.fillStyle = fade;
    ctx.fill();
    this.ctx.canvas.title = 'Coût CPU par image · échelle commune de 0 à ' + decimal(max) + ' ms';
  }
}
export function axis(canvas: HTMLCanvasElement, f: Frame) {
  const ctx = canvas.getContext('2d')!,
    r = f.rotation;
  ctx.clearRect(0, 0, 172, 156);
  const pts = ['X', 'Y', 'Z']
    .map((name, i) => ({
      name,
      x: r[i * 4] * 51,
      y: -r[i * 4 + 1] * 51,
      z: r[i * 4 + 2],
      color: ['#ff697d', '#59daa5', '#62adff'][i],
    }))
    .sort((a, b) => a.z - b.z);
  ctx.save();
  ctx.translate(86, 78);
  ctx.lineWidth = 3;
  ctx.font = 'bold 20px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const sign of [-1, 1])
    for (const p of pts) {
      ctx.globalAlpha = sign === 1 ? 1 : 0.36;
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.color;
      const x = sign * p.x,
        y = sign * p.y;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, sign === 1 ? 13 : 6, 0, 2 * Math.PI);
      ctx.fill();
      if (sign === 1) {
        ctx.fillStyle = '#06132b';
        ctx.fillText(p.name, x, y + 1);
      }
    }
  ctx.restore();
}
