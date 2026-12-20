// pbr-bindgroup.js

export function createPBRBindGroup(device, pipeline, uniformBuffer, material) {

    // fallback texture 1x1 blanche
    const fallbackTexture = device.createTexture({
        size: [1, 1],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });
    device.queue.writeTexture(
        { texture: fallbackTexture },
        new Uint8Array([255, 255, 255, 255]),
        { bytesPerRow: 4 },
        [1, 1]
    );

    const safe = (tex) =>
        tex ? tex.createView() : fallbackTexture.createView();

    return device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: uniformBuffer } },
            { binding: 1, resource: material.sampler },
            { binding: 2, resource: safe(material.baseColorTex) },
            { binding: 3, resource: safe(material.mrTex)  },
            { binding: 4, resource: safe(material.normalTex  ) },
        ]
    });
}
