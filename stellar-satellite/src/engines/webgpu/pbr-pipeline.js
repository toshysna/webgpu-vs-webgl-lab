// pbr-pipeline.js
// ---------------------------------------------------------
// PIPELINE PBR — utilise pbr-shader.wgsl
// ---------------------------------------------------------

export async function createPBRPipeline(device, format) {
    const shaderModule = device.createShaderModule({
        code: await (await fetch("pbr-shader.wgsl")).text()
    });

    const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: {
            module: shaderModule,
            entryPoint: "vs_main",
            buffers: [
                {
                    // position
                    arrayStride: 12,
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: "float32x3" }
                    ]
                },
                {
                    // normal
                    arrayStride: 12,
                    attributes: [
                        { shaderLocation: 1, offset: 0, format: "float32x3" }
                    ]
                },
                {
                    // uv
                    arrayStride: 8,
                    attributes: [
                        { shaderLocation: 2, offset: 0, format: "float32x2" }
                    ]
                }
            ]
        },
        fragment: {
            module: shaderModule,
            entryPoint: "fs_main",
            targets: [{ format }]
        },
        primitive: {
            topology: "triangle-list",
            cullMode: "none"
        },
        depthStencil: {
            format: "depth24plus",
            depthWriteEnabled: true,
            depthCompare: "less"
        }
    });

    return pipeline;
}
