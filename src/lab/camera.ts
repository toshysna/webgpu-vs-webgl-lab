import { mat4 } from 'gl-matrix';
import type { Frame } from '../engines/types';
export function camera() {
  return { yaw: 0, pitch: 0, roll: 0, zoom: 1, x: 0, y: 0 };
}
export type Camera = ReturnType<typeof camera>;
export function frame(c: Camera, w: number, h: number, mode: number, bundle: boolean, dt: number): Frame {
  const rotation = mat4.create(),
    proj = mat4.create(),
    view = mat4.create();
  mat4.rotateX(rotation, rotation, c.pitch);
  mat4.rotateY(rotation, rotation, c.yaw);
  mat4.rotateZ(rotation, rotation, c.roll);
  mat4.translate(view, view, [0, 0, -5]);
  mat4.multiply(view, view, rotation);
  const maxSize = Math.min(w * 0.79, h * 0.76);
  const scale = (4.88 * c.zoom * maxSize) / h;
  mat4.perspective(proj, 2 * Math.atan(1 / scale), w / h, 0.1, 30);
  proj[8] = -2 * c.x;
  proj[9] = 2 * c.y;
  const mvp = mat4.multiply(mat4.create(), proj, view);
  return {
    mvp: mvp as Float32Array<ArrayBuffer>,
    rotation: rotation as Float32Array<ArrayBuffer>,
    mode,
    bundle,
    dt,
  };
}
