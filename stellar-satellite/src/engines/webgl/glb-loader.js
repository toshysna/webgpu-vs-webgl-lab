import { mat4 } from "https://cdn.jsdelivr.net/npm/gl-matrix@3.4.3/esm/index.js";
// ---------------------------------------------------------
// GLB LOADER — VERSION WEBGL2 (textures PBR + mipmaps)
// ---------------------------------------------------------

export async function loadGLB(file, gl) {
    const arrayBuffer = await file.arrayBuffer();
    const dataView = new DataView(arrayBuffer);

    const magic = dataView.getUint32(0, true);
    if (magic !== 0x46546C67) throw new Error("GLB invalide");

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

    // ---------------------------------------------------------
    // MESHES
    // ---------------------------------------------------------
   // ---------------------------------------------------------
// NODES → MESHES (avec transforms)
// ---------------------------------------------------------
const meshes = [];

// Calcule la matrice d'un node (TRS → mat4)
function getNodeTransform(node) {
    const m = mat4.create();

    if (node.matrix) {
        return new Float32Array(node.matrix);
    }

    const t = node.translation || [0, 0, 0];
    const r = node.rotation    || [0, 0, 0, 1];
    const s = node.scale       || [1, 1, 1];

    mat4.fromRotationTranslationScale(m, r, t, s);
    return m;
}

// Traverse les nodes récursivement
function traverseNode(nodeIndex, parentTransform) {
    const node = json.nodes[nodeIndex];
    const localTransform = getNodeTransform(node);

    const worldTransform = mat4.create();
    mat4.multiply(worldTransform, parentTransform, localTransform);

    if (node.mesh !== undefined) {
        const meshDef = json.meshes[node.mesh];
        for (const prim of meshDef.primitives) {
            meshes.push({
                positions: readAccessor(json, bin, prim.attributes.POSITION),
                normals: prim.attributes.NORMAL !== undefined
                    ? readAccessor(json, bin, prim.attributes.NORMAL) : null,
                uvs: prim.attributes.TEXCOORD_0 !== undefined
                    ? readAccessor(json, bin, prim.attributes.TEXCOORD_0) : null,
                indices: prim.indices !== undefined
                    ? readAccessor(json, bin, prim.indices) : null,
                materialIndex: prim.material ?? null,
                transform: worldTransform
            });
        }
    }

    if (node.children) {
        for (const childIndex of node.children) {
            traverseNode(childIndex, worldTransform);
        }
    }
}

// Point d'entrée : scene root
const scene = json.scenes[json.scene || 0];
const rootTransform = mat4.create();
for (const nodeIndex of scene.nodes) {
    traverseNode(nodeIndex, rootTransform);
}

console.log("nombre de meshes/primitives:", meshes.length);

    // ---------------------------------------------------------
    // MATERIALS (WebGL2 version)
    // ---------------------------------------------------------
    const materials = await loadMaterials(json, bin, gl);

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

    // Fast path (no stride)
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

    // Slow path (interleaved)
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
// MATERIALS (WebGL2)
// ---------------------------------------------------------
async function loadMaterials(json, bin, gl) {
    if (!json.materials) return [];

    const materials = [];

    for (const mat of json.materials) {
        const pbr = mat.pbrMetallicRoughness || {};

        const baseColorTex = await loadTextureFromIndex(json, bin, gl, pbr.baseColorTexture?.index);
        const mrTex        = await loadTextureFromIndex(json, bin, gl, pbr.metallicRoughnessTexture?.index);
        const normalTex    = await loadTextureFromIndex(json, bin, gl, mat.normalTexture?.index);

        materials.push({
            baseColorTex,
            mrTex,
            normalTex
        });
    }

    return materials;
}

// ---------------------------------------------------------
// LOAD TEXTURE (WebGL2 + mipmaps)

async function loadTextureFromIndex(json, bin, gl, texIndex) {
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

    // --- Create WebGL texture ---
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);

    gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        bitmap
    );

    // Texture parameters
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // Generate mipmaps
    gl.generateMipmap(gl.TEXTURE_2D);

    gl.bindTexture(gl.TEXTURE_2D, null);

    return tex;

}
