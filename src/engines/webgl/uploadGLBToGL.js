// ---------------------------------------------------------
// UPLOAD GLB → WebGL2 VAO + VBO + IBO
// ---------------------------------------------------------

export function uploadGLBToGPU(gl, glbMesh) {
    const { positions, normals, uvs, indices } = glbMesh;

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    // -----------------------------
    // POSITIONS — location 0
    // -----------------------------
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    positionBuffer._size = positions.byteLength;   // ← AJOUT
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    // -----------------------------
    // NORMALS — location 1
    // -----------------------------
    let normalBuffer = null;
    if (normals) {
        normalBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);
        normalBuffer._size = normals.byteLength;   // ← AJOUT
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    }

    // -----------------------------
    // UVs — location 2
    // -----------------------------
    let uvBuffer = null;
    if (uvs) {
        uvBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
        uvBuffer._size = uvs.byteLength;   // ← AJOUT
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    }

    // -----------------------------
    // INDICES — IBO
    // -----------------------------
    let indexBuffer = null;
    let indexType = gl.UNSIGNED_INT;
    let indexCount = 0;

    if (indices) {
        indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
        indexBuffer._size = indices.byteLength;   // ← AJOUT
        indexType = indices instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
        indexCount = indices.length;
    }

    gl.bindVertexArray(null);

    return {
        vao,
        positionBuffer,
        normalBuffer,
        uvBuffer,
        indexBuffer,
        indexType,
        indexCount
    };
}
