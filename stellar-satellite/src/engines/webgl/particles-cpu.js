// ---------------------------------------------------------
// MODULE PARTICULES — WebGL2 CPU
// Équivalent du compute shader WebGPU, mais sur CPU
// Toute la simulation tourne en JavaScript
// Les positions sont re-uploadées vers le GPU à chaque frame
// ---------------------------------------------------------

export class ParticleSystemCPU {

    constructor(gl) {
        this.gl      = gl;
        this.active  = false;
        this.count   = 0;
        this.physics = 0;

        // Données CPU — Float32Array, 8 floats par particule
        // layout : px py pz life vx vy vz pad
        this.data = null;

        this.vao           = null;
        this.positionBuffer = null; // positions + life uploadés chaque frame
        this.program       = null;

        this.modelCenter = [0, 0, 0];
        this.lastTime    = performance.now();
        this.startTime   = performance.now();
    }

    // ---------------------------------------------------------
    // INIT — compile le shader de rendu
    // ---------------------------------------------------------
    init() {
        const gl = this.gl;

        const vsSrc = `#version 300 es
            layout(location = 0) in vec3  a_position;
            layout(location = 1) in float a_life;
            layout(location = 2) in vec3  a_velocity;

            uniform mat4 u_mvp;

            out vec4 v_color;

            void main() {
                gl_Position  = u_mvp * vec4(a_position, 1.0);
                gl_PointSize = 2.0;

                float speed = length(a_velocity);
                float t     = clamp(speed / 6.0, 0.0, 1.0);

                // blanc chaud → orange → rouge selon vitesse
                vec3 col = mix(
                    mix(vec3(1.0, 0.95, 0.8), vec3(1.0, 0.45, 0.05), t),
                    vec3(0.6, 0.05, 0.0),
                    clamp((t - 0.7) / 0.3, 0.0, 1.0)
                );

                float alpha = clamp(a_life * 2.0, 0.0, 1.0);
                v_color = vec4(col, alpha);
            }
        `;

        const fsSrc = `#version 300 es
            precision highp float;
            in  vec4 v_color;
            out vec4 fragColor;
            void main() {
                if (v_color.a < 0.01) discard;
                fragColor = v_color;
            }
        `;

        this.program = this._compileProgram(vsSrc, fsSrc);

        // VAO + buffer interleaved : px py pz life vx vy vz pad = 8 floats = 32 bytes
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);

        this.positionBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);

        const stride = 32; // 8 floats * 4 bytes

        // location 0 : position (vec3) — offset 0
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);

        // location 1 : life (float) — offset 12
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 12);

        // location 2 : velocity (vec3) — offset 16
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 16);

        gl.bindVertexArray(null);
    }

    // ---------------------------------------------------------
    // SET MODEL CENTER
    // ---------------------------------------------------------
    setModelCenter(cx, cy, cz) {
        this.modelCenter = [cx, cy, cz];
    }

    // ---------------------------------------------------------
    // SPAWN
    // ---------------------------------------------------------
    spawn(count, physics) {
        const gl     = this.gl;
        this.count   = count;
        this.physics = physics;
        this.active  = true;
        this.startTime = performance.now();
        this.lastTime  = performance.now();

        this.data = new Float32Array(count * 8);
        const [cx, cy, cz] = this.modelCenter;

        for (let i = 0; i < count; i++) {
            const b = i * 8;

            if (physics === 0) {
                // EXPLOSION
                const theta = Math.random() * Math.PI * 2;
                const phi   = Math.acos(2 * Math.random() - 1);
                const speed = 1.5 + Math.random() * 4.0;

                this.data[b + 0] = cx + (Math.random() - 0.5) * 0.2;
                this.data[b + 1] = cy + (Math.random() - 0.5) * 0.2;
                this.data[b + 2] = cz + (Math.random() - 0.5) * 0.2;
                this.data[b + 3] = 1.0; // life

                this.data[b + 4] = Math.sin(phi) * Math.cos(theta) * speed;
                this.data[b + 5] = Math.sin(phi) * Math.sin(theta) * speed;
                this.data[b + 6] = Math.cos(phi) * speed;
                this.data[b + 7] = 0;

            } else if (physics === 1) {
                // N-CORPS
                const theta = Math.random() * Math.PI * 2;
                const phi   = Math.acos(2 * Math.random() - 1);
                const r     = 0.5 + Math.random() * 1.5;

                this.data[b + 0] = cx + Math.sin(phi) * Math.cos(theta) * r;
                this.data[b + 1] = cy + Math.sin(phi) * Math.sin(theta) * r;
                this.data[b + 2] = cz + Math.cos(phi) * r;
                this.data[b + 3] = 1.0;

                const vScale = 0.3 + Math.random() * 0.4;
                this.data[b + 4] = -Math.sin(theta) * vScale;
                this.data[b + 5] = (Math.random() - 0.5) * 0.1;
                this.data[b + 6] =  Math.cos(theta) * vScale;
                this.data[b + 7] = 0;
            }
        }

        // Alloue le buffer GPU à la bonne taille
        gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);

        console.log(`ParticleSystemCPU [physics=${physics}]: ${count.toLocaleString()} particules`);
    }

    // ---------------------------------------------------------
    // STOP
    // ---------------------------------------------------------
    stop() {
        this.active = false;
        this.count  = 0;
        this.data   = null;
    }

    // ---------------------------------------------------------
    // SIMULATE — CPU JavaScript
    // C'est ici que réside la différence fondamentale avec WebGPU :
    // tout ce calcul se fait sur le thread principal JS, pas sur le GPU
    // ---------------------------------------------------------
    simulate() {
        if (!this.active || !this.data) return;

        const now = performance.now();
        const dt  = Math.min((now - this.lastTime) / 1000, 0.05);
        this.lastTime = now;

        if (this.physics === 0) {
            this._simulateExplosion(dt);
        } else if (this.physics === 1) {
            this._simulateNBody(dt);
        }

        // Re-upload vers GPU — bufferSubData à chaque frame
        // C'est le goulot d'étranglement absent en WebGPU
        const gl = this.gl;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    // ---------------------------------------------------------
    // EXPLOSION CPU
    // ---------------------------------------------------------
    _simulateExplosion(dt) {
        const d = this.data;
        for (let i = 0; i < this.count; i++) {
            const b = i * 8;
            if (d[b + 3] <= 0) continue; // life

            d[b + 5] -= 2.0 * dt;                    // gravité Y
            d[b + 4] *= (1 - 0.3 * dt);              // drag X
            d[b + 5] *= (1 - 0.3 * dt);              // drag Y
            d[b + 6] *= (1 - 0.3 * dt);              // drag Z

            d[b + 0] += d[b + 4] * dt;               // pos X
            d[b + 1] += d[b + 5] * dt;               // pos Y
            d[b + 2] += d[b + 6] * dt;               // pos Z

            d[b + 3] -= 0.18 * dt;                   // life
            if (d[b + 3] < 0) d[b + 3] = 0;
        }
    }

    // ---------------------------------------------------------
    // N-CORPS CPU — O(n²) sur le thread principal
    // Au-delà de ~5000 particules le CPU devient le goulot d'étranglement
    // C'est exactement ce que le compute shader WebGPU élimine
    // ---------------------------------------------------------
    _simulateNBody(dt) {
        const d    = this.data;
        const G    = 0.0002;
        const soft = 0.01;

        for (let i = 0; i < this.count; i++) {
            const bi = i * 8;
            let fx = 0, fy = 0, fz = 0;

            const px = d[bi + 0], py = d[bi + 1], pz = d[bi + 2];

            for (let j = 0; j < this.count; j++) {
                if (j === i) continue;
                const bj = j * 8;

                const dx = d[bj + 0] - px;
                const dy = d[bj + 1] - py;
                const dz = d[bj + 2] - pz;

                const dist2 = dx * dx + dy * dy + dz * dz + soft * soft;
                const dist  = Math.sqrt(dist2);
                const str   = G / dist2;

                fx += (dx / dist) * str;
                fy += (dy / dist) * str;
                fz += (dz / dist) * str;
            }

            d[bi + 4] += fx * dt;
            d[bi + 5] += fy * dt;
            d[bi + 6] += fz * dt;

            // Limite de vitesse
            const speed = Math.sqrt(d[bi+4]**2 + d[bi+5]**2 + d[bi+6]**2);
            if (speed > 3.0) {
                d[bi + 4] = (d[bi + 4] / speed) * 3.0;
                d[bi + 5] = (d[bi + 5] / speed) * 3.0;
                d[bi + 6] = (d[bi + 6] / speed) * 3.0;
            }

            d[bi + 0] += d[bi + 4] * dt;
            d[bi + 1] += d[bi + 5] * dt;
            d[bi + 2] += d[bi + 6] * dt;

            // Rebond sphère r=2.5
            const r = Math.sqrt(d[bi+0]**2 + d[bi+1]**2 + d[bi+2]**2);
            if (r > 2.5) {
                const nx = d[bi+0]/r, ny = d[bi+1]/r, nz = d[bi+2]/r;
                d[bi + 0] = nx * 2.5;
                d[bi + 1] = ny * 2.5;
                d[bi + 2] = nz * 2.5;
                const dot = d[bi+4]*nx + d[bi+5]*ny + d[bi+6]*nz;
                d[bi + 4] = (d[bi+4] - 2*dot*nx) * 0.5;
                d[bi + 5] = (d[bi+5] - 2*dot*ny) * 0.5;
                d[bi + 6] = (d[bi+6] - 2*dot*nz) * 0.5;
            }
        }
    }

    // ---------------------------------------------------------
    // RENDER
    // ---------------------------------------------------------
    render(mvp) {
        if (!this.active || !this.data) return;

        const gl = this.gl;

        gl.useProgram(this.program);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.program, "u_mvp"), false, mvp);

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

        gl.bindVertexArray(this.vao);
        gl.drawArrays(gl.POINTS, 0, this.count);
        gl.bindVertexArray(null);

        gl.disable(gl.BLEND);
    }

    // ---------------------------------------------------------
    // HELPER
    // ---------------------------------------------------------
    _compileProgram(vsSrc, fsSrc) {
        const gl = this.gl;
        const compile = (type, src) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, src);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
                throw new Error(gl.getShaderInfoLog(s));
            return s;
        };
        const p = gl.createProgram();
        gl.attachShader(p, compile(gl.VERTEX_SHADER,   vsSrc));
        gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS))
            throw new Error(gl.getProgramInfoLog(p));
        return p;
    }
}