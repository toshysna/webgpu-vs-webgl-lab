import { lineIndices, type Engine, type Frame, type Model, type Picture, type Part } from '../types';
import { environment, uniforms } from '../studio';
import { ComputeParticles } from './ComputeParticles';
import code from './lab.wgsl?raw';
type Mesh = {
  part: Part;
  ub: GPUBuffer;
  verts: GPUBuffer;
  tris: GPUBuffer;
  lines?: GPUBuffer;
  group: GPUBindGroup;
};
export class WebGPUEngine implements Engine {
  readonly pipelineMs: number;
  readonly backend = 'WebGPU';
  private meshes: Mesh[] = [];
  private textures = new Map<Picture, GPUTexture>();
  private pipelines: GPURenderPipeline[] = [];
  private bundle?: GPURenderBundle;
  private wire?: boolean;
  private depth?: GPUTexture;
  private color?: GPUTexture;
  private sampler: GPUSampler;
  private layout: GPUBindGroupLayout;
  private disposed = false;
  private simulation?: ComputeParticles;
  simulate(seed: Float32Array<ArrayBuffer>, physics: number) {
    if (this.simulation?.reset(seed, physics)) return;
    this.simulation?.dispose();
    this.simulation = seed.length ? new ComputeParticles(this.device, this.format, seed, physics) : undefined;
  }
  static async create(canvas: HTMLCanvasElement, lost: (reason: string) => void) {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw Error('Aucun adaptateur WebGPU disponible.');
    const device = await adapter.requestDevice();
    const context = canvas.getContext('webgpu');
    if (!context) {
      device.destroy();
      throw Error('Contexte WebGPU indisponible.');
    }
    const format = navigator.gpu.getPreferredCanvasFormat();
    device.pushErrorScope('validation');
    const engine = new WebGPUEngine(device, context, format);
    const error = await device.popErrorScope();
    if (error) {
      engine.dispose();
      throw Error(error.message);
    }
    device.lost.then(() => {
      if (!engine.disposed) lost('Connexion WebGPU perdue.');
    });
    device.onuncapturederror = (e) => {
      if (!engine.disposed) lost(e.error.message);
    };
    return engine;
  }
  constructor(
    private device: GPUDevice,
    private context: GPUCanvasContext,
    private format: GPUTextureFormat,
  ) {
    context.configure({ device, format, alphaMode: 'premultiplied' });
    const begin = performance.now();
    const module = device.createShaderModule({ code });
    this.layout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: { type: 'uniform' },
        },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        ...[2, 3, 4, 5].map((binding) => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: {} })),
      ],
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.layout] });
    this.sampler = device.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      minFilter: 'linear',
      magFilter: 'linear',
    });
    for (const topology of ['triangle-list', 'line-list'] as const) {
      this.pipelines.push(
        device.createRenderPipeline({
          layout,
          vertex: {
            module,
            entryPoint: 'vs',
            buffers: [
              {
                arrayStride: 44,
                attributes: [
                  { shaderLocation: 0, offset: 0, format: 'float32x3' },
                  { shaderLocation: 1, offset: 12, format: 'float32x3' },
                  { shaderLocation: 2, offset: 24, format: 'float32x2' },
                  { shaderLocation: 3, offset: 32, format: 'float32x3' },
                ],
              },
            ],
          },
          fragment: { module, entryPoint: 'fs', targets: [{ format }] },
          primitive: { topology },
          multisample: { count: 4 },
          depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
        }),
      );
    }
    this.pipelineMs = performance.now() - begin;
  }
  private texture(p: Picture) {
    let texture = this.textures.get(p);
    if (!texture) {
      const size = [p.width, p.height];
      texture = this.device.createTexture({
        size,
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      this.device.queue.writeTexture({ texture }, p.pixels, { bytesPerRow: p.width * 4 }, size);
      this.textures.set(p, texture);
    }
    return texture.createView();
  }
  private buffer(array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, usage: number) {
    const b = this.device.createBuffer({ size: array.byteLength, usage: usage | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(b, 0, array);
    return b;
  }
  load(model: Model) {
    this.clear();
    this.meshes = model.parts.map((part) => {
      const ub = this.device.createBuffer({
        size: 160,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      const group = this.device.createBindGroup({
        layout: this.layout,
        entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: this.sampler },
          ...[environment, ...part.maps].map((p, i) => ({ binding: 2 + i, resource: this.texture(p) })),
        ],
      });
      return {
        part,
        ub,
        verts: this.buffer(part.data, GPUBufferUsage.VERTEX),
        tris: this.buffer(part.indices, GPUBufferUsage.INDEX),
        group,
      };
    });
  }
  private commands(pass: GPURenderPassEncoder | GPURenderBundleEncoder, wire: boolean) {
    pass.setPipeline(this.pipelines[wire ? 1 : 0]);
    for (const m of this.meshes) {
      if (wire && !m.lines) m.lines = this.buffer(lineIndices(m.part), GPUBufferUsage.INDEX);
      pass.setVertexBuffer(0, m.verts);
      pass.setBindGroup(0, m.group);
      pass.setIndexBuffer(wire ? m.lines! : m.tris, 'uint32');
      pass.drawIndexed(m.part.indices.length * (wire ? 2 : 1));
    }
  }
  draw(f: Frame) {
    const device = this.device,
      canvas = this.context.canvas;
    if (!this.depth || this.depth.width !== canvas.width || this.depth.height !== canvas.height) {
      this.depth?.destroy();
      this.color?.destroy();
      const opts = {
        size: [canvas.width, canvas.height],
        sampleCount: 4,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      };
      this.depth = device.createTexture({ ...opts, format: 'depth24plus' });
      this.color = device.createTexture({ ...opts, format: this.format });
    }
    for (const m of this.meshes) device.queue.writeBuffer(m.ub, 0, uniforms(f, m.part));
    const encoder = device.createCommandEncoder();
    this.simulation?.step(encoder, f);
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.color!.createView(),
          resolveTarget: this.context.getCurrentTexture().createView(),
          clearValue: [0, 0, 0, 0],
          loadOp: 'clear',
          storeOp: 'discard',
        },
      ],
      depthStencilAttachment: {
        view: this.depth.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    });
    const wire = f.mode === 2;
    if (f.bundle) {
      if (!this.bundle || this.wire !== wire) {
        const recorder = device.createRenderBundleEncoder({
          colorFormats: [this.format],
          depthStencilFormat: 'depth24plus',
          sampleCount: 4,
        });
        this.commands(recorder, wire);
        this.bundle = recorder.finish();
        this.wire = wire;
      }
      pass.executeBundles([this.bundle]);
    } else this.commands(pass, wire);
    this.simulation?.draw(pass);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
  private clear() {
    for (const m of this.meshes) {
      m.ub.destroy();
      m.verts.destroy();
      m.tris.destroy();
      m.lines?.destroy();
    }
    this.textures.forEach((t) => t.destroy());
    this.textures.clear();
    this.meshes = [];
    this.bundle = undefined;
  }
  dispose() {
    this.disposed = true;
    this.simulation?.dispose();
    this.clear();
    this.color?.destroy();
    this.depth?.destroy();
    this.context.unconfigure();
    this.device.destroy();
  }
}
