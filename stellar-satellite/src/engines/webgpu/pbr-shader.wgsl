// ---------------------------------------------------------
// UNIFORMS
// ---------------------------------------------------------
struct Uniforms {
    mvp          : mat4x4<f32>,
    normalMatrix : mat4x4<f32>,
    lightDir     : vec3<f32>,
    _pad         : f32,
};
@group(0) @binding(0) var<uniform> uni : Uniforms;

// ---------------------------------------------------------
// TEXTURES & SAMPLER
// ---------------------------------------------------------
@group(0) @binding(1) var baseSampler  : sampler;
@group(0) @binding(2) var baseColorTex : texture_2d<f32>;
@group(0) @binding(3) var mrTex        : texture_2d<f32>; // R=occlusion, G=roughness, B=metallic
@group(0) @binding(4) var normalTex    : texture_2d<f32>;


// ---------------------------------------------------------
// VERTEX OUTPUT
// ---------------------------------------------------------
struct VertexOut {
    @builtin(position) position    : vec4<f32>,
    @location(0)       worldNormal : vec3<f32>,
    @location(1)       uv          : vec2<f32>,
};

// ---------------------------------------------------------
// VERTEX SHADER
// ---------------------------------------------------------
@vertex
fn vs_main(
    @location(0) position : vec3<f32>,
    @location(1) normal   : vec3<f32>,
    @location(2) uv       : vec2<f32>
) -> VertexOut {
    var out : VertexOut;
    out.position    = uni.mvp * vec4<f32>(position, 1.0);
    out.worldNormal = normalize((uni.normalMatrix * vec4<f32>(normal, 0.0)).xyz);
    out.uv          = vec2<f32>(uv.x, uv.y - 1.0);
    return out;
}

// ---------------------------------------------------------
// PBR HELPERS
// ---------------------------------------------------------
fn saturate(x : f32) -> f32 {
    return clamp(x, 0.0, 1.0);
}

fn D_GGX(N : vec3<f32>, H : vec3<f32>, roughness : f32) -> f32 {
    let a      = roughness * roughness;
    let a2     = a * a;
    let NdotH  = saturate(dot(N, H));
    let NdotH2 = NdotH * NdotH;
    let denom  = NdotH2 * (a2 - 1.0) + 1.0;
    return a2 / (3.14159265 * denom * denom);
}

fn G_SchlickGGX(NdotV : f32, roughness : f32) -> f32 {
    let r = roughness + 1.0;
    let k = (r * r) / 8.0;
    return NdotV / (NdotV * (1.0 - k) + k);
}

fn G_Smith(N : vec3<f32>, V : vec3<f32>, L : vec3<f32>, roughness : f32) -> f32 {
    let NdotV = saturate(dot(N, V));
    let NdotL = saturate(dot(N, L));
    return G_SchlickGGX(NdotV, roughness) * G_SchlickGGX(NdotL, roughness);
}

fn F_Schlick(cosTheta : f32, F0 : vec3<f32>) -> vec3<f32> {
    return F0 + (1.0 - F0) * pow(saturate(1.0 - cosTheta), 5.0);
}

// Normal map — perturbe la normale géométrique en tangent space approximé
fn perturbNormal(N : vec3<f32>, uv : vec2<f32>) -> vec3<f32> {
    let nSample = textureSample(normalTex, baseSampler, uv).xyz * 2.0 - 1.0;

    var up = vec3<f32>(0.0, 1.0, 0.0);
    if (abs(dot(N, up)) > 0.99) {
        up = vec3<f32>(1.0, 0.0, 0.0);
    }
    let T = normalize(cross(up, N));
    let B = cross(N, T);

    return normalize(T * nSample.x + B * nSample.y + N * nSample.z);
}

// ---------------------------------------------------------
// FRAGMENT SHADER
// ---------------------------------------------------------
@fragment
fn fs_main(in : VertexOut) -> @location(0) vec4<f32> {

    // --- Textures ---
    let baseColor = textureSample(baseColorTex, baseSampler, in.uv).rgb;
    let mr        = textureSample(mrTex, baseSampler, in.uv);
    let ao        = mr.r;
    let roughness = max(mr.g, 0.05);
    let metallic  = mr.b;

    // --- Normale avec normal map ---
    let Ngeo = normalize(in.worldNormal);
    let N    = perturbNormal(Ngeo, in.uv);

    // --- Vecteurs ---
    let L = normalize(uni.lightDir);
    let V = vec3<f32>(0.0, 0.0, 1.0);
    let H = normalize(V + L);

    // --- F0 ---
    let F0 = mix(vec3<f32>(0.04), baseColor, metallic);

    // --- Cook-Torrance ---
    let NdotL = saturate(dot(N, L));
    let NdotV = saturate(dot(N, V));

    let D = D_GGX(N, H, roughness);
    let G = G_Smith(N, V, L, roughness);
    let F = F_Schlick(saturate(dot(H, V)), F0);

    let denom    = max(4.0 * NdotV * NdotL, 0.001);
    let specular = (D * G * F) / denom;

    let kD      = (1.0 - F) * (1.0 - metallic);
    let diffuse = kD * baseColor / 3.14159265;

    let Lo = (diffuse + specular) * NdotL * 2.5;

    // --- Ambient généreux pour simuler IBL basique ---
    let ambient = vec3<f32>(0.25) * baseColor * ao;

    // --- Résultat ---
    var color = ambient + Lo;

    // Tone mapping Reinhard
    color = color / (color + vec3<f32>(1.0));

    // Gamma correction
    color = pow(color, vec3<f32>(1.0 / 2.2));

    return vec4<f32>(color, 1.0);
}