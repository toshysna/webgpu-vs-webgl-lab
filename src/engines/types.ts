export type F32 = Float32Array<ArrayBuffer>;
export type U32 = Uint32Array<ArrayBuffer>;
export type Picture = { pixels: Uint8Array<ArrayBuffer>; width: number; height: number };
export interface Part {
  // xyz, normal, UV, linear vertex color
  data: F32;
  indices: U32;
  edges?: U32;
  color: number[];
  metal: number;
  rough: number;
  maps: Picture[];
}
export interface Model {
  parts: Part[];
  triangles: number;
  vertices: number;
  bytes: number;
}
export function lineIndices(part: Part) {
  if (!part.edges) {
    const t = part.indices,
      e = new Uint32Array(t.length * 2);
    for (let i = 0; i < t.length; i += 3) {
      e[i * 2] = e[i * 2 + 5] = t[i];
      e[i * 2 + 1] = e[i * 2 + 2] = t[i + 1];
      e[i * 2 + 3] = e[i * 2 + 4] = t[i + 2];
    }
    part.edges = e;
  }
  return part.edges;
}
export interface Frame {
  mvp: F32;
  rotation: F32;
  mode: number;
  bundle: boolean;
  dt: number;
}
export interface Engine {
  readonly backend: 'WebGL2' | 'WebGPU' | 'CPU';
  readonly pipelineMs?: number;
  load(model: Model): void;
  draw(f: Frame): void;
  dispose(): void;
  simulate?(seed: F32, physics: number): void;
}
