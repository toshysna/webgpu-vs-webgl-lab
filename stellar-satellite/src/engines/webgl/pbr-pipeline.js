// pbr-pipeline.js (WebGL2)
// ---------------------------------------------------------
// PIPELINE PBR — compile pbr-vertex.glsl + pbr-fragment.glsl
// ---------------------------------------------------------

export async function createPBRPipeline(gl) {

    // Charger les shaders
    const vsSource = await (await fetch("shaders/pbr-vertex.glsl")).text();
    const fsSource = await (await fetch("shaders/pbr-fragment.glsl")).text();

    // Compiler un shader
    function compile(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);

        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error("Shader compile error:", gl.getShaderInfoLog(shader));
            throw new Error("Erreur compilation shader");
        }
        return shader;
    }

    const vs = compile(gl.VERTEX_SHADER, vsSource);
    const fs = compile(gl.FRAGMENT_SHADER, fsSource);

    // Créer le programme
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);

    // Attributs
    gl.bindAttribLocation(program, 0, "a_position");
    gl.bindAttribLocation(program, 1, "a_normal");
    gl.bindAttribLocation(program, 2, "a_uv");

    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error("Program link error:", gl.getProgramInfoLog(program));
        throw new Error("Erreur link program");
    }

    gl.deleteShader(vs);
    gl.deleteShader(fs);

    return program;
}
