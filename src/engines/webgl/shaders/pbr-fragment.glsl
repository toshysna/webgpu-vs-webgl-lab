#version 300 es
precision highp float;

// ---------------------------------------------------------
// UNIFORMS
// ---------------------------------------------------------
uniform vec3 u_lightDir;
uniform sampler2D u_baseColor;
uniform sampler2D u_mrTex;      // R=AO, G=roughness, B=metallic
uniform sampler2D u_normalTex;

// ---------------------------------------------------------
// INPUTS ← vertex shader
// ---------------------------------------------------------
in vec3 v_worldNormal;
in vec2 v_uv;

// ---------------------------------------------------------
// OUTPUT
// ---------------------------------------------------------
out vec4 fragColor;

// ---------------------------------------------------------
// HELPERS PBR
// ---------------------------------------------------------
float saturate(float x) {
    return clamp(x, 0.0, 1.0);
}

float D_GGX(vec3 N, vec3 H, float roughness) {
    float a  = roughness * roughness;
    float a2 = a * a;
    float NdotH  = saturate(dot(N, H));
    float NdotH2 = NdotH * NdotH;
    float denom  = NdotH2 * (a2 - 1.0) + 1.0;
    return a2 / (3.14159265 * denom * denom);
}

float G_SchlickGGX(float NdotV, float roughness) {
    float r = roughness + 1.0;
    float k = (r * r) / 8.0;
    return NdotV / (NdotV * (1.0 - k) + k);
}

float G_Smith(vec3 N, vec3 V, vec3 L, float roughness) {
    float NdotV = saturate(dot(N, V));
    float NdotL = saturate(dot(N, L));
    return G_SchlickGGX(NdotV, roughness) * G_SchlickGGX(NdotL, roughness);
}

vec3 F_Schlick(float cosTheta, vec3 F0) {
    return F0 + (1.0 - F0) * pow(saturate(1.0 - cosTheta), 5.0);
}

// Normal map — même logique que WGSL
vec3 perturbNormal(vec3 N, vec2 uv) {
    vec3 nSample = texture(u_normalTex, uv).xyz * 2.0 - 1.0;

    vec3 up = vec3(0.0, 1.0, 0.0);
    if (abs(dot(N, up)) > 0.99) {
        up = vec3(1.0, 0.0, 0.0);
    }

    vec3 T = normalize(cross(up, N));
    vec3 B = cross(N, T);

    return normalize(T * nSample.x + B * nSample.y + N * nSample.z);
}

void main() {
    // Textures
    vec3 baseColor = texture(u_baseColor, v_uv).rgb;
    vec3 mr        = texture(u_mrTex, v_uv).rgb;
    float ao       = mr.r;
    float roughness = max(mr.g, 0.05);
    float metallic  = mr.b;

    // Normale
    vec3 Ngeo = normalize(v_worldNormal);
    vec3 N    = perturbNormal(Ngeo, v_uv);

    // Vecteurs
    vec3 L = normalize(u_lightDir);
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 H = normalize(V + L);

    // F0
    vec3 F0 = mix(vec3(0.04), baseColor, metallic);

    // Cook-Torrance
    float NdotL = saturate(dot(N, L));
    float NdotV = saturate(dot(N, V));

    float D = D_GGX(N, H, roughness);
    float G = G_Smith(N, V, L, roughness);
    vec3  F = F_Schlick(saturate(dot(H, V)), F0);

    float denom    = max(4.0 * NdotV * NdotL, 0.001);
    vec3  specular = (D * G * F) / denom;

    vec3 kD      = (vec3(1.0) - F) * (1.0 - metallic);
    vec3 diffuse = kD * baseColor / 3.14159265;

    vec3 Lo = (diffuse + specular) * NdotL * 2.5;

    // Ambient généreux (fake IBL)
    vec3 ambient = vec3(0.25) * baseColor * ao;

    vec3 color = ambient + Lo;

    // Tone mapping Reinhard
    color = color / (color + vec3(1.0));

    // Gamma
    color = pow(color, vec3(1.0 / 2.2));

    fragColor = vec4(color, 1.0);
}
