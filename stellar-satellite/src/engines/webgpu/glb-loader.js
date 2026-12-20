// ---------------------------------------------------------
// GLB LOADER — MULTI-MESHES + TRANSFORMS + PBR + MIPMAPS
// ---------------------------------------------------------

export async function loadGLB(file, device) {
    const arrayBuffer = await file.arrayBuffer();
    const dataView = new DataView(arrayBuffer);

    if (dataView.getUint32(0, true) !== 0x46546C67)
        throw new Error("GLB invalide");

    let offset = 12;

    // JSON chunk
    const jsonLength = dataView.getUint32(offset, true);
    offset += 8;

    const jsonText = new TextDecoder().decode(
        new Uint8Array(arrayBuffer, offset, jsonLength)
    );
    const json = JSON.parse(jsonText);
    offset += jsonLength;

    // BIN chunk
    const binLength = dataView.getUint32(offset, true);
    offset += 8;
    const bin = arrayBuffer.slice(offset, offset + binLength);

    // -----------------------------------------------------
    // TRANSFORMS GLTF
    // -----------------------------------------------------

    function getNodeMatrix(node) {
        const m = mat4.create();

        if (node.matrix) {
            return mat4.clone(node.matrix);
        }

        const t = node.translation || [0, 0, 0];
        const r = node.rotation || [0, 0, 0, 1];
        const s = node.scale || [1, 1, 1];

        mat4.fromRotationTranslationScale(m, r, t, s);
        return m;
    }

    function collectMeshes(nodeIndex, parentMatrix, list) {
        const node = json.nodes[nodeIndex];
        if (!node) return;

        const local = getNodeMatrix(node);
        const world = mat4.create();
        mat4.multiply(world, parentMatrix, local);

        if (node.mesh !== undefined) {
            list.push({ meshIndex: node.mesh, transform: world });
        }

        if (node.children) {
            for (const child of node.children) {
                collectMeshes(child, world, list);
            }
        }
    }

    const collected = [];
    const sceneIndex = json.scene ?? 0;
    const scene = json.scenes[sceneIndex];

    for (const rootNode of scene.nodes) {
        collectMeshes(rootNode, mat4.create(), collected);
    }

    // -----------------------------------------------------
    // EXTRACTION DES PRIMITIVES + TRANSFORM
    // -----------------------------------------------------

    const meshes = [];

    for (const entry of collected) {
        const meshDef = json.meshes[entry.meshIndex];
        if (!meshDef) continue;

        for (const prim of meshDef.primitives) {
            meshes.push({
                positions: readAccessor(json, bin, prim.attributes.POSITION),
                normals: prim.attributes.NORMAL !== undefined
                    ? readAccessor(json, bin, prim.attributes.NORMAL)
                    : null,
                uvs: prim.attributes.TEXCOORD_0 !== undefined
                    ? readAccessor(json, bin, prim.attributes.TEXCOORD_0)
                    : null,
                indices: prim.indices !== undefined
                    ? readAccessor(json, bin, prim.indices)
                    : null,
                materialIndex: prim.material ?? null,
                transform: entry.transform
            });
        }
    }

    console.log("Primitives chargées :", meshes.length);

    const materials = await loadMaterials(json, bin, device);

    return { json, bin, meshes, materials };
}

// ---------------------------------------------------------
// ACCESSOR READER
// ---------------------------------------------------------
function readAccessor(json, bin, accessorIndex) {
    const accessor = json.accessors[accessorIndex];
    const view = json.bufferViews[accessor.bufferView];

    const numComponents = getNumComponents(accessor.type);
    const componentSize = getComponentSize(accessor.componentType);
    const elementSize = numComponents * componentSize;

    const byteStride = view.byteStride || elementSize;
    const viewOffset = (view.byteOffset || 0) + (accessor.byteOffset || 0);

    if (byteStride === elementSize) {
        const length = accessor.count * elementSize;
        const slice = bin.slice(viewOffset, viewOffset + length);

        switch (accessor.componentType) {
            case 5126: return new Float32Array(slice);
            case 5123: return new Uint16Array(slice);
            case 5125: return new Uint32Array(slice);
            default: return null;
        }
    }

    const result = new Float32Array(accessor.count * numComponents);
    const srcView = new DataView(bin, viewOffset);

    for (let i = 0; i < accessor.count; i++) {
        for (let j = 0; j < numComponents; j++) {
            result[i * numComponents + j] = srcView.getFloat32(
                i * byteStride + j * componentSize, true
            );
        }
    }

    return result;
}

function getNumComponents(type) {
    switch (type) {
        case "SCALAR": return 1;
        case "VEC2": return 2;
        case "VEC3": return 3;
        case "VEC4": return 4;
        default: return 1;
    }
}

function getComponentSize(c) {
    switch (c) {
        case 5120: case 5121: return 1;
        case 5122: case 5123: return 2;
        case 5125: case 5126: return 4;
        default: return 4;
    }
}

// ---------------------------------------------------------
// MATERIALS + TEXTURES (inchangé)
// ---------------------------------------------------------
async function loadMaterials(json, bin, device) {
    if (!json.materials) return [];

    const generateMipmaps = createMipmapGenerator(device);
    const materials = [];

    for (const mat of json.materials) {
        const pbr = mat.pbrMetallicRoughness || {};

        const baseColorTex = await loadTextureFromIndex(json, bin, device, pbr.baseColorTexture?.index, generateMipmaps);
        const mrTex        = await loadTextureFromIndex(json, bin, device, pbr.metallicRoughnessTexture?.index, generateMipmaps);
        const normalTex    = await loadTextureFromIndex(json, bin, device, mat.normalTexture?.index, generateMipmaps);

        const sampler = device.createSampler({
            magFilter: "linear",
            minFilter: "linear",
            mipmapFilter: "linear",
            addressModeU: "repeat",
            addressModeV: "repeat"
        });

        materials.push({ baseColorTex, mrTex, normalTex, sampler });
    }

    return materials;
}

// ---------------------------------------------------------
// LOAD TEXTURE + MIPMAPS (inchangé)
// ---------------------------------------------------------
async function loadTextureFromIndex(json, bin, device, texIndex, generateMipmaps) {
    if (texIndex === undefined) return null;

    const texInfo = json.textures[texIndex];
    const imgIndex = texInfo.source;
    const img = json.images[imgIndex];

    let blob;
    if (img.uri) {
        const response = await fetch(img.uri);
        blob = await response.blob();
    } else {
        const view = json.bufferViews[img.bufferView];
        const bytes = new Uint8Array(bin, view.byteOffset, view.byteLength);
        blob = new Blob([bytes], { type: img.mimeType });
    }

    const bitmap = await createImageBitmap(blob);
    const { width, height } = bitmap;

    const mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;

    const texture = device.createTexture({
        size: [width, height],
        format: "rgba8unorm",
        mipLevelCount,
        usage: GPUTextureUsage.TEXTURE_BINDING |
               GPUTextureUsage.COPY_DST |
               GPUTextureUsage.RENDER_ATTACHMENT
    });

    device.queue.copyExternalImageToTexture(
        { source: bitmap },
        { texture, mipLevel: 0 },
        [width, height]
    );

    generateMipmaps(texture, width, height);

    return texture;
}

// ---------------------------------------------------------
// MIPMAP GENERATOR (inchangé)
// ---------------------------------------------------------
function createMipmapGenerator(device) {
    const shader = device.createShaderModule({ code: `
        @group(0) @binding(0) var src : texture_2d<f32>;
        @group(0) @binding(1) var smp : sampler;

        struct VertOut {
            @builtin(position) pos : vec4<f32>,
            @location(0) uv : vec2<f32>
        }

        @vertex fn vs(@builtin(vertex_index) vi : u32) -> VertOut {
            var pos = array<vec2<f32>, 6>(
                vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0),
                vec2(-1.0,  1.0), vec2(1.0, -1.0), vec2( 1.0, 1.0)
            );
            var uv = array<vec2<f32>, 6>(
                vec2(0.0, 1.0), vec2(1.0, 1.0), vec2(0.0, 0.0),
                vec2(0.0, 0.0), vec2(1.0, 1.0), vec2(1.0, 0.0)
            );
            var out : VertOut;
            out.pos = vec4<f32>(pos[vi], 0.0, 1.0);
            out.uv = uv[vi];
            return out;
        }

        @fragment fn fs(in : VertOut) -> @location(0) vec4<f32> {
            return textureSample(src, smp, in.uv);
        }
    `});

    const sampler = device.createSampler({ minFilter: "linear" });

    return function generateMipmaps(texture, width, height) {
        const mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;

        const pipeline = device.createRenderPipeline({
            layout: "auto",
            vertex: { module: shader, entryPoint: "vs" },
            fragment: {
                module: shader,
                entryPoint: "fs",
                targets: [{ format: "rgba8unorm" }]
            },
            primitive: { topology: "triangle-list" }
        });

        const encoder = device.createCommandEncoder();

        for (let i = 1; i < mipLevelCount; i++) {
            const srcView = texture.createView({
                baseMipLevel: i - 1,
                mipLevelCount: 1
            });
            const dstView = texture.createView({
                baseMipLevel: i,
                mipLevelCount: 1
            });

            const bindGroup = device.createBindGroup({
                layout: pipeline.getBindGroupLayout(0),
                entries: [
                    { binding: 0, resource: srcView },
                    { binding: 1, resource: sampler }
                ]
            });

            const pass = encoder.beginRenderPass({
                colorAttachments: [{
                    view: dstView,
                    loadOp: "clear",
                    storeOp: "store"
                }]
            });

            pass.setPipeline(pipeline);
            pass.setBindGroup(0, bindGroup);
            pass.draw(6);
            pass.end();
        }

        device.queue.submit([encoder.finish()]);
        return mipLevelCount;
    };
}
