import code from './simulation.wgsl?raw';
import type { F32, Frame } from '../types';
const points = `
@group(0) @binding(0) var<uniform> mvp:mat4x4f;
@vertex fn vs(@location(0) p:vec3f)->@builtin(position) vec4f{
  var pos=mvp*vec4f(p,1.);pos.z=(pos.z+pos.w)*.5;return pos;
}
@fragment fn fs()->@location(0) vec4f{return vec4f(.35,.78,1.,1.);}
`;
export class ComputeParticles {
  private front = 0;
  private groups: GPUBindGroup[];
  private renderGroup: GPUBindGroup;
  private compute: GPUComputePipeline;
  private render: GPURenderPipeline;
  private data: GPUBuffer[];
  private mvp: GPUBuffer;
  private params: GPUBuffer;
  private values = new Float32Array(4);
  private count: number;
  constructor(
    private device: GPUDevice,
    format: GPUTextureFormat,
    seed: F32,
    physics: number,
  ) {
    this.count = seed.length / 8;
    this.compute = device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code }), entryPoint: 'main' },
    });
    const module = device.createShaderModule({ code: points });
    this.render = device.createRenderPipeline({
      layout: 'auto',
      vertex: {
        module,
        entryPoint: 'vs',
        buffers: [{ arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
      },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
      primitive: { topology: 'point-list' },
      multisample: { count: 4 },
      depthStencil: { depthWriteEnabled: false, depthCompare: 'less', format: 'depth24plus' },
    });
    const uniform = (size: number) =>
      device.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.params = uniform(16);
    this.mvp = uniform(64);
    this.data = [0, 1].map(() =>
      device.createBuffer({
        size: seed.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      }),
    );
    device.queue.writeBuffer(this.data[0], 0, seed);
    const fields = new Uint32Array(this.values.buffer);
    fields[1] = this.count;
    fields[3] = physics;
    this.groups = [0, 1].map((j) =>
      device.createBindGroup({
        layout: this.compute.getBindGroupLayout(0),
        entries: [this.data[j], this.params, this.data[1 - j]].map((buffer, binding) => ({
          binding,
          resource: { buffer },
        })),
      }),
    );
    this.renderGroup = device.createBindGroup({
      layout: this.render.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.mvp } }],
    });
  }
  reset(seed: F32, physics: number) {
    if (seed.length !== this.count * 8) return false;
    this.front = 0;
    this.device.queue.writeBuffer(this.data[0], 0, seed);
    new Uint32Array(this.values.buffer)[3] = physics;
    return true;
  }
  step(enc: GPUCommandEncoder, f: Frame) {
    this.values[0] = f.dt;
    this.device.queue.writeBuffer(this.params, 0, this.values);
    this.device.queue.writeBuffer(this.mvp, 0, f.mvp);
    const pass = enc.beginComputePass();
    pass.setPipeline(this.compute);
    pass.setBindGroup(0, this.groups[this.front]);
    pass.dispatchWorkgroups(Math.ceil(this.count / 64));
    pass.end();
    this.front = 1 - this.front;
  }
  draw(pass: GPURenderPassEncoder) {
    pass.setPipeline(this.render);
    pass.setBindGroup(0, this.renderGroup);
    pass.setVertexBuffer(0, this.data[this.front]);
    pass.draw(this.count);
  }
  dispose() {
    for (const b of [...this.data, this.params, this.mvp]) b.destroy();
  }
}
