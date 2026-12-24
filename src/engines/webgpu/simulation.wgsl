// ---------------------------------------------------------
// COMPUTE SHADER — Explosion (0) + N-corps (1)
// ---------------------------------------------------------

struct Particle {
    position : vec3<f32>,
    life     : f32,
    velocity : vec3<f32>,
    _pad     : f32,
};

struct SimParams {
    deltaTime : f32,
    count     : u32,
    time      : f32,
    physics   : u32,
};

@group(0) @binding(0) var<storage, read> particles : array<Particle>;
@group(0) @binding(1) var<uniform>             params    : SimParams;

// ---------------------------------------------------------
@group(0) @binding(2) var<storage, read_write> result : array<Particle>;
// PHYSIQUE 0 — EXPLOSION
// ---------------------------------------------------------
fn simExplosion(p : Particle) -> Particle {
    var q = p;
    if (q.life <= 0.0) { return q; }
    q.velocity.y -= 2.0 * params.deltaTime;
    q.velocity    *= 1.0 - 0.3 * params.deltaTime;
    q.position    += q.velocity * params.deltaTime;
    q.life        -= 0.18 * params.deltaTime;
    if (q.life < 0.0) { q.life = 0.0; }
    return q;
}

// ---------------------------------------------------------
// PHYSIQUE 1 — N-CORPS
// Chaque particule attire toutes les autres (gravité mutuelle)
// Complexité O(n²) — parallélisé sur GPU
// ---------------------------------------------------------
fn simNBody(p : Particle, i : u32) -> Particle {
    var q    = p;
    let G    = 0.0002;      // constante gravitationnelle
    let soft = 0.01;        // softening pour éviter singularité quand dist → 0
    let dt   = params.deltaTime;

    var force = vec3<f32>(0.0);

    for (var j : u32 = 0u; j < params.count; j++) {
        if (j == i) { continue; }

        let other = particles[j];
        let diff  = other.position - q.position;
        let dist2 = dot(diff, diff) + soft * soft;
        let dist  = sqrt(dist2);

        // F = G * m1 * m2 / r² — on suppose masse = 1 pour toutes
        let strength = G / dist2;
        force += diff / dist * strength;
    }

    q.velocity += force * dt;

    // Limite de vitesse pour éviter explosion numérique
    let speed = length(q.velocity);
    if (speed > 3.0) {
        q.velocity = normalize(q.velocity) * 3.0;
    }

    q.position += q.velocity * dt;

    // Rebond sur une sphère de rayon 2.5 pour garder les particules à l'écran
    let r = length(q.position);
    if (r > 2.5) {
        q.position  = normalize(q.position) * 2.5;
        q.velocity  = reflect(q.velocity, normalize(q.position)) * 0.5;
    }

    return q;
}

// ---------------------------------------------------------
// DISPATCH
// ---------------------------------------------------------
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id : vec3<u32>) {
    let i = id.x;
    if (i >= params.count) { return; }

    var p = particles[i];

    if (params.physics == 0u) {
        p = simExplosion(p);
    } else if (params.physics == 1u) {
        p = simNBody(p, i);
    }

    result[i] = p;
}
