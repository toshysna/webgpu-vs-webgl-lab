import type { Picture, Frame, Part } from './types';
// Environnement de studio en espace caméra. RGB stocke sqrt(radiance / 12),
// A l'éclairement diffus. Même table de réflexion pour les trois chemins.
export function studio(): Picture {
  const side = 512,
    pixels = new Uint8Array(side * side * 4);
  const clip = (v: number) => Math.min(1, Math.max(0, v));
  for (let i = 0; i < side * side; i++) {
    let x = (((i % side) + 0.5) * 2) / side - 1,
      y = ((((i / side) | 0) + 0.5) * 2) / side - 1;
    const r = Math.sqrt(x * x + y * y),
      z = Math.sqrt(Math.max(0, 1 - r * r));
    if (r > 1) {
      x /= r;
      y /= r;
    }
    const X = 2 * x * z,
      Y = 2 * y * z,
      Z = 2 * z * z - 1;
    const strip = (a: number, w: number, blur: number) => clip((w + blur - Math.abs(a)) / blur);
    const key = strip(Y - 0.2 * X - 0.72, 0.135, 0.12) * clip((0.28 - Z) * 2.5 + 0.7);
    const light = strip(X + 0.84 - 0.15 * Y, 0.095, 0.07) * clip((Y + 0.45) * 4);
    const line = strip(X + 0.71 - 0.18 * Y, 0.012, 0.025) * clip(Y * 5);
    const cool = strip(Y + 0.65 + 0.22 * X, 0.075, 0.19) * clip(0.6 - X);
    const rim = strip(X - 0.82 - 0.25 * Y, 0.055, 0.06) * clip((0.55 - Z) * 4);
    const edge = clip((0.34 - z) / 0.28) ** 3;
    const bloom = Math.max(0, -X * 0.47 + Y * 0.6 + Z * 0.64) ** 14;
    const top = clip(0.2 + Y + 0.22 * X),
      sky = top * top;
    const white = key * 4.9 + light * 6 + line * 5 + rim * 8 + edge * 4 + bloom * 9;
    const red = 0.04 + sky * 0.85 + white + cool * 0.26;
    const green = 0.08 + sky * 1.03 + white + cool * 1.8;
    const blue = 0.22 + sky * 1.5 + white + cool * 6 + clip(0.4 - Y) * 0.43;
    pixels[i * 4] = 255 * Math.sqrt(clip(red / 12));
    pixels[i * 4 + 1] = 255 * Math.sqrt(clip(green / 12));
    pixels[i * 4 + 2] = 255 * Math.sqrt(clip(blue / 12));
    pixels[i * 4 + 3] = 255 * clip(0.28 + 0.7 * Math.max(0, -0.52 * x + 0.68 * y + 0.45 * z) + 0.15 * x);
  }
  return { pixels, width: side, height: side };
}
export const environment = studio();
export function uniforms(f: Frame, part: Part) {
  const u = new Float32Array(40);
  u.set(f.mvp);
  u.set(f.rotation, 16);
  u.set(part.color.slice(0, 4), 32);
  u[36] = part.metal;
  u[37] = part.rough;
  u[38] = f.mode;
  u[39] = part.maps[2].width > 1 ? 1 : 0;
  return u;
}
