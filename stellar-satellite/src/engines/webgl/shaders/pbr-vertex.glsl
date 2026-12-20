#version 300 es
precision highp float;

// ---------------------------------------------------------
// UNIFORMS
// ---------------------------------------------------------
uniform mat4 u_mvp;
uniform mat4 u_normalMatrix;

// ---------------------------------------------------------
// INPUTS (locations identiques à uploadGLBToGL.js)
// ---------------------------------------------------------
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec2 a_uv;

// ---------------------------------------------------------
// OUTPUTS → fragment shader
// ---------------------------------------------------------
out vec3 v_worldNormal;
out vec2 v_uv;

void main() {
    gl_Position = u_mvp * vec4(a_position, 1.0);

    // Transform normal en world space
    v_worldNormal = normalize((u_normalMatrix * vec4(a_normal, 0.0)).xyz);

    // Correction UV UDIM (même correction que le WGSL)
    v_uv = vec2(a_uv.x, a_uv.y - 1.0);
}
