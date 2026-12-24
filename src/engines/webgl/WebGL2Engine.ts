import { lineIndices, type Engine, type Frame, type Model, type Picture, type Part } from '../types';
import { environment, uniforms } from '../studio';
import { CpuParticles } from '../particles';
import vert from './shaders/lab.vert?raw';
import frag from './shaders/lab.frag?raw';
type Mesh = {
  part: Part;
  vao: WebGLVertexArrayObject;
  ub: WebGLBuffer;
  verts: WebGLBuffer;
  tris: WebGLBuffer;
  lines?: WebGLBuffer;
  maps: WebGLTexture[];
};
export function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const prog = gl.createProgram()!;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const sh = gl.createShader(kind)!;
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh) ?? 'GLSL');
    gl.attachShader(prog, sh);
    gl.deleteShader(sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog) ?? 'GLSL');
  return prog;
}
export class WebGL2Engine implements Engine {
  readonly pipelineMs: number;
  readonly backend = 'WebGL2';
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private cloud?: { step: CpuParticles; buf: WebGLBuffer; vao: WebGLVertexArrayObject; shader: WebGLProgram };
  simulate(seed: Float32Array<ArrayBuffer>, physics: number) {
    const gl = this.gl;
    if (this.cloud?.step.reset(seed, physics)) return;
    if (this.cloud) {
      gl.deleteBuffer(this.cloud.buf);
      gl.deleteVertexArray(this.cloud.vao);
      gl.deleteProgram(this.cloud.shader);
      this.cloud = undefined;
    }
    if (!seed.length) return;
    const shader = program(
      gl,
      `#version 300 es
      layout(location=0) in vec3 p;
      uniform mat4 mvp;
      void main(){gl_Position=mvp*vec4(p,1.);gl_PointSize=1.;}`,
      `#version 300 es
      precision highp float; out vec4 color;
      void main(){color=vec4(.35,.78,1.,1.);}`,
    );
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, seed.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.bindVertexArray(null);
    this.cloud = { step: new CpuParticles(seed, physics), buf, vao, shader };
  }
  private meshes: Mesh[] = [];
  private textures = new Map<Picture, WebGLTexture>();
  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw Error('Contexte WebGL2 indisponible.');
    this.gl = gl;
    const begin = performance.now();
    this.prog = program(gl, vert, frag);
    this.pipelineMs = performance.now() - begin;
    gl.useProgram(this.prog);
    gl.uniformBlockBinding(this.prog, gl.getUniformBlockIndex(this.prog, 'Scene'), 0);
    ['studio', 'albedo', 'metalRough', 'normalTex'].forEach((name, i) =>
      gl.uniform1i(gl.getUniformLocation(this.prog, name), i),
    );
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
  }
  private texture(p: Picture) {
    const gl = this.gl;
    let tex = this.textures.get(p);
    if (!tex) {
      tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, p.width, p.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, p.pixels);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      this.textures.set(p, tex);
    }
    return tex;
  }
  private buffer(target: number, data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) {
    const gl = this.gl,
      b = gl.createBuffer()!;
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }
  load(model: Model) {
    const gl = this.gl;
    this.clear();
    this.meshes = model.parts.map((part) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      const verts = this.buffer(gl.ARRAY_BUFFER, part.data);
      let offset = 0;
      [3, 3, 2, 3].forEach((n, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, 44, offset);
        offset += 4 * n;
      });
      const tris = this.buffer(gl.ELEMENT_ARRAY_BUFFER, part.indices);
      const ub = gl.createBuffer()!;
      gl.bindBuffer(gl.UNIFORM_BUFFER, ub);
      gl.bufferData(gl.UNIFORM_BUFFER, 160, gl.DYNAMIC_DRAW);
      return {
        part,
        vao,
        ub,
        verts,
        tris,
        maps: [environment, ...part.maps].map((pic) => this.texture(pic)),
      };
    });
    gl.bindVertexArray(null);
  }
  draw(f: Frame) {
    const gl = this.gl;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    for (const m of this.meshes) {
      gl.bindVertexArray(m.vao);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, m.ub);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, uniforms(f, m.part));
      m.maps.forEach((tex, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, tex);
      });
      const lines = f.mode === 2;
      if (lines && !m.lines) m.lines = this.buffer(gl.ELEMENT_ARRAY_BUFFER, lineIndices(m.part));
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lines ? m.lines! : m.tris);
      gl.drawElements(
        lines ? gl.LINES : gl.TRIANGLES,
        m.part.indices.length * (lines ? 2 : 1),
        gl.UNSIGNED_INT,
        0,
      );
    }
    if (this.cloud) {
      const { step, buf, vao, shader } = this.cloud,
        points = step.step(f.dt);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, points);
      gl.useProgram(shader);
      gl.uniformMatrix4fv(gl.getUniformLocation(shader, 'mvp'), false, f.mvp);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, points.length / 8);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);
  }
  private clear() {
    const gl = this.gl;
    for (const m of this.meshes) {
      gl.deleteVertexArray(m.vao);
      for (const b of [m.verts, m.ub, m.tris, m.lines]) if (b) gl.deleteBuffer(b);
    }
    this.textures.forEach((t) => gl.deleteTexture(t));
    this.textures.clear();
    this.meshes = [];
  }
  dispose() {
    this.simulate(new Float32Array(), 0);
    this.clear();
    this.gl.deleteProgram(this.prog);
  }
}
