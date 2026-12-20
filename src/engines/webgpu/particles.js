// ---------------------------------------------------------
// MODULE PARTICULES — WebGPU Compute + Render
// Physiques disponibles : 0 = Explosion, 1 = N-corps (futur)
// ---------------------------------------------------------

export class ParticleSystem {

    constructor(device, format) {
        this.device  = device;
        this.format  = format;
        this.active  = false;
        this.count   = 0;
        this.physics = 0; // 0 = explosion

        this.particleBuffer  = null;
        this.simParamBuffer  = null;
        this.mvpBuffer       = null;

        this.computePipeline  = null;
        this.renderPipeline   = null;
        this.computeBindGroup = null;
        this.renderBindGroup  = null;

        this.startTime = performance.now();
        this.lastTime  = performance.now();

        // Centre du modèle GLB (mis à jour après chargement)
        this.modelCenter = [0, 0, 0];
    }

    // ---------------------------------------------------------
    // INIT
    // ---------------------------------------------------------
    async init() {
        const device = this.device;

        const computeSrc = await (await fetch("particle-compute.wgsl")).text();
        const renderSrc  = await (await fetch("particle-render.wgsl")).text();

        const computeModule = device.createShaderModule({ code: computeSrc });
        const renderModule  = device.createShaderModule({ code: renderSrc });

        // --- COMPUTE PIPELINE ---
        this.computePipeline = device.createComputePipeline({
            layout: "auto",
            compute: { module: computeModule, entryPoint: "main" }
        });

        // --- RENDER PIPELINE ---
        this.renderPipeline = device.createRenderPipeline({
            layout: "auto",
            vertex: {
                module: renderModule,
                entryPoint: "vs_main",
                buffers: [{
                    // Particle = position(vec3) + life(f32) + velocity(vec3) + pad(f32) = 32 bytes
                    arrayStride: 32,
                    stepMode: "instance",
                    attributes: [
                        { shaderLocation: 0, offset: 0,  format: "float32x3" }, // position
                        { shaderLocation: 1, offset: 12, format: "float32"   }, // life
                        { shaderLocation: 2, offset: 16, format: "float32x3" }, // velocity
                        { shaderLocation: 3, offset: 28, format: "float32"   }, // pad
                    ]
                }]
            },
            fragment: {
                module: renderModule,
                entryPoint: "fs_main",
                targets: [{
                    format: this.format,
                    blend: {
                        color: { srcFactor: "src-alpha", dstFactor: "one",                operation: "add" },
                        alpha: { srcFactor: "one",       dstFactor: "one-minus-src-alpha", operation: "add" }
                    }
                }]
            },
            primitive: { topology: "point-list" },
            depthStencil: {
                format: "depth24plus",
                depthWriteEnabled: false,
                depthCompare: "less"
            }
        });

        // --- MVP BUFFER ---
        this.mvpBuffer = device.createBuffer({
            size: 64,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        });

        // --- SIM PARAMS BUFFER (16 bytes) ---
        this.simParamBuffer = device.createBuffer({
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        });
    }

    // ---------------------------------------------------------
    // SET MODEL CENTER (appelé après chargement GLB)
    // ---------------------------------------------------------
    setModelCenter(cx, cy, cz) {
        this.modelCenter = [cx, cy, cz];
    }

    // ---------------------------------------------------------
    // SPAWN — initialise N particules selon la physique active
    // ---------------------------------------------------------
    spawn(count, physics) {
        const device    = this.device;
        this.count      = count;
        this.physics    = physics;
        this.active     = true;
        this.startTime  = performance.now();

        const data = new Float32Array(count * 8);
        const [cx, cy, cz] = this.modelCenter;

        for (let i = 0; i < count; i++) {
            const base = i * 8;

            if (physics === 0) {
                // EXPLOSION — burst radial depuis le centre du modèle
                const theta = Math.random() * Math.PI * 2;
                const phi   = Math.acos(2 * Math.random() - 1);
                const speed = 1.5 + Math.random() * 4.0;

                data[base + 0] = cx + (Math.random() - 0.5) * 0.2;
                data[base + 1] = cy + (Math.random() - 0.5) * 0.2;
                data[base + 2] = cz + (Math.random() - 0.5) * 0.2;
                data[base + 3] = 1.0; // life

                data[base + 4] = Math.sin(phi) * Math.cos(theta) * speed;
                data[base + 5] = Math.sin(phi) * Math.sin(theta) * speed;
                data[base + 6] = Math.cos(phi) * speed;
                data[base + 7] = 0;

            } else if (physics === 1) {
                // N-CORPS — distribution sphérique aléatoire autour du centre
                const theta = Math.random() * Math.PI * 2;
                const phi   = Math.acos(2 * Math.random() - 1);
                const r     = 0.5 + Math.random() * 1.5; // rayon entre 0.5 et 2.0

                const px = cx + Math.sin(phi) * Math.cos(theta) * r;
                const py = cy + Math.sin(phi) * Math.sin(theta) * r;
                const pz = cz + Math.cos(phi) * r;

                // Vélocité tangentielle faible pour créer un mouvement orbital
                const vScale = 0.3 + Math.random() * 0.4;
                data[base + 0] = px;
                data[base + 1] = py;
                data[base + 2] = pz;
                data[base + 3] = 1.0; // life (non utilisé en N-corps mais gardé pour cohérence)

                data[base + 4] = -Math.sin(theta) * vScale;
                data[base + 5] = (Math.random() - 0.5) * 0.1;
                data[base + 6] =  Math.cos(theta) * vScale;
                data[base + 7] = 0;
            }
        }

        this.particleBuffer = device.createBuffer({
            size: data.byteLength,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
            mappedAtCreation: true
        });
        new Float32Array(this.particleBuffer.getMappedRange()).set(data);
        this.particleBuffer.unmap();

        // Compute bind group
        this.computeBindGroup = device.createBindGroup({
            layout: this.computePipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: this.particleBuffer } },
                { binding: 1, resource: { buffer: this.simParamBuffer } }
            ]
        });

        // Render bind group
        this.renderBindGroup = device.createBindGroup({
            layout: this.renderPipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: this.mvpBuffer } }
            ]
        });

        this.lastTime = performance.now();
        console.log(`ParticleSystem [physics=${physics}]: ${count.toLocaleString()} particules`);
    }

    // ---------------------------------------------------------
    // STOP
    // ---------------------------------------------------------
    stop() {
        this.active = false;
        this.count  = 0;
        if (this.particleBuffer) {
            this.particleBuffer.destroy();
            this.particleBuffer = null;
        }
    }

    // ---------------------------------------------------------
    // UPDATE MVP
    // ---------------------------------------------------------
    updateMVP(mvpMatrix) {
        this.device.queue.writeBuffer(this.mvpBuffer, 0, new Float32Array(mvpMatrix));
    }

    // ---------------------------------------------------------
    // SIMULATE (compute pass)
    // ---------------------------------------------------------
    simulate(encoder) {
        if (!this.active || !this.particleBuffer) return;

        const now = performance.now();
        const dt  = Math.min((now - this.lastTime) / 1000, 0.05);
        this.lastTime = now;

        const time = (now - this.startTime) / 1000;

        const params = new Float32Array([dt, 0, time, 0]);
        // count est un u32, on écrit les 4 bytes manuellement
        const paramView = new DataView(params.buffer);
        paramView.setUint32(4,  this.count,   true);
        paramView.setUint32(12, this.physics, true);

        this.device.queue.writeBuffer(this.simParamBuffer, 0, params);

        const computePass = encoder.beginComputePass();
        computePass.setPipeline(this.computePipeline);
        computePass.setBindGroup(0, this.computeBindGroup);
        computePass.dispatchWorkgroups(Math.ceil(this.count / 64));
        computePass.end();
    }

    // ---------------------------------------------------------
    // RENDER (dans le render pass)
    // ---------------------------------------------------------
    render(pass) {
        if (!this.active || !this.particleBuffer) return;

        pass.setPipeline(this.renderPipeline);
        pass.setBindGroup(0, this.renderBindGroup);
        pass.setVertexBuffer(0, this.particleBuffer);
        pass.draw(1, this.count);
    }
}
