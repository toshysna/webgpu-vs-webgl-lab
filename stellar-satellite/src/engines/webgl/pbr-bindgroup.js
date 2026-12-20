// pbr-bindgroup.js (WebGL2)

export function createPBRBindGroup(gl, program, material) {

    // ---------------------------------------------------------
    // UNIFORMS LOCATIONS — EXACTEMENT comme dans tes shaders
    // ---------------------------------------------------------
    const loc = {
        u_mvp: gl.getUniformLocation(program, "u_mvp"),
        u_normalMatrix: gl.getUniformLocation(program, "u_normalMatrix"),
        u_lightDir: gl.getUniformLocation(program, "u_lightDir"),

        u_baseColor: gl.getUniformLocation(program, "u_baseColor"),
        u_mrTex: gl.getUniformLocation(program, "u_mrTex"),
        u_normalTex: gl.getUniformLocation(program, "u_normalTex"),
    };

    // ---------------------------------------------------------
    // TEXTURES
    // ---------------------------------------------------------
    const baseColorTex = material.baseColorTex || null;
    const mrTex = material.mrTex || null;
    const normalTex = material.normalTex || null;

    // ---------------------------------------------------------
    // APPLY (équivalent bind group WebGPU)
    // ---------------------------------------------------------
    function apply(gl, uniforms) {

        const { mvp, normalMatrix, lightDir } = uniforms;

        // MATRICES
        if (loc.u_mvp) gl.uniformMatrix4fv(loc.u_mvp, false, mvp);
        if (loc.u_normalMatrix) gl.uniformMatrix4fv(loc.u_normalMatrix, false, normalMatrix);

        // LUMIÈRE
        if (loc.u_lightDir) gl.uniform3fv(loc.u_lightDir, lightDir);

        // TEXTURES
        if (baseColorTex && loc.u_baseColor) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, baseColorTex);
            gl.uniform1i(loc.u_baseColor, 0);
        }

        if (mrTex && loc.u_mrTex) {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, mrTex);
            gl.uniform1i(loc.u_mrTex, 1);
        }

        if (normalTex && loc.u_normalTex) {
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, normalTex);
            gl.uniform1i(loc.u_normalTex, 2);
        }
    }

    return {
        program,
        apply
    };
}
