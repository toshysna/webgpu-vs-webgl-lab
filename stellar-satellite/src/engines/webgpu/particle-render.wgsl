// ---------------------------------------------------------
// PARTICLE RENDER SHADER
// ---------------------------------------------------------

@group(0) @binding(0) var<uniform> mvp : mat4x4<f32>;

struct VertOut {
    @builtin(position) position : vec4<f32>,
    @location(0)       color    : vec4<f32>,
};

@vertex
fn vs_main(
    @location(0) position : vec3<f32>,
    @location(1) life     : f32,
    @location(2) velocity : vec3<f32>,
    @location(3) _pad     : f32,
) -> VertOut {
    var out : VertOut;
    out.position = mvp * vec4<f32>(position, 1.0);

    let speed = length(velocity);
    let t     = clamp(speed / 6.0, 0.0, 1.0);

    // Couleur : blanc chaud → orange → rouge selon vitesse
    let col = mix(
        mix(vec3<f32>(1.0, 0.95, 0.8), vec3<f32>(1.0, 0.45, 0.05), t),
        vec3<f32>(0.6, 0.05, 0.0),
        clamp((t - 0.7) / 0.3, 0.0, 1.0)
    );

    // Fade sur life
    let alpha = clamp(life * 2.0, 0.0, 1.0);
    out.color = vec4<f32>(col, alpha);

    return out;
}

@fragment
fn fs_main(in : VertOut) -> @location(0) vec4<f32> {
    if (in.color.a < 0.01) { discard; }
    return in.color;
}
