export function uploadGLBToGPU(device, meshData) {
    const { positions, normals, uvs, indices } = meshData;

    // POSITION BUFFER
    const positionBuffer = device.createBuffer({
        size: positions.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(positionBuffer, 0, positions);
    positionBuffer._size = positions.byteLength;

    // NORMAL BUFFER
    let normalBuffer = null;
    if (normals) {
        normalBuffer = device.createBuffer({
            size: normals.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
        });
        device.queue.writeBuffer(normalBuffer, 0, normals);
        normalBuffer._size = normals.byteLength;
    }

    // UV BUFFER
    let uvBuffer = null;
    if (uvs) {
        uvBuffer = device.createBuffer({
            size: uvs.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
        });
        device.queue.writeBuffer(uvBuffer, 0, uvs);
        uvBuffer._size = uvs.byteLength;
    }

    // INDEX BUFFER
    const indexFormat = indices instanceof Uint16Array ? "uint16" : "uint32";

    const indexBuffer = device.createBuffer({
        size: indices.byteLength,
        usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(indexBuffer, 0, indices);
    indexBuffer._size = indices.byteLength;

    return {
        positionBuffer,
        normalBuffer,
        uvBuffer,
        indexBuffer,
        indexFormat,
        indexCount: indices.length
    };
}
