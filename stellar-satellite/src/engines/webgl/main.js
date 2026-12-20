// ============================================================================
//  MODULE STATS + GRAPHE FRAMETIME
// ============================================================================

const Stats = (() => {
    let lastTime = performance.now();
    let lastFpsUpdate = performance.now();
    let frameCount = 0;
    let fps = 0;
    let drawCalls = 0;
    let triangles = 0;
    let trianglesPerSecond = 0;
    let cpuStart = 0;
    let cpuCost = 0;
    let vram = "N/A";
    let shaderCompileTotal = 0;
    let shaderCompileTime = "N/A";
    const history = new Array(120).fill(16.6);
    let smoothWindow = 20;
    let avgHistory = new Array(120).fill(16.6);

    const panel = document.createElement("div");
    panel.style.cssText = "position:fixed;top:10px;left:10px;padding:10px;background:rgba(0,0,0,0.65);color:white;font-family:monospace;font-size:12px;line-height:1.3em;z-index:9999;border-radius:6px;pointer-events:none;width:220px;";
    document.body.appendChild(panel);

    const title = document.createElement("div");
    title.textContent = "Performances de rendu";
    title.style.cssText = "font-size:13px;font-weight:bold;margin-bottom:6px;opacity:0.9;";
    panel.appendChild(title);

    const text = document.createElement("div");
    panel.appendChild(text);

    const graphContainer = document.createElement("div");
    graphContainer.style.cssText = "width:200px;height:80px;margin-top:6px;border:1px solid rgba(255,255,255,0.2);border-radius:4px;overflow:hidden;display:block;position:relative;";
    panel.appendChild(graphContainer);

    const graphLabel = document.createElement("div");
    graphLabel.textContent = "Frametime (ms)";
    graphLabel.style.cssText = "font-size:11px;opacity:0.8;margin:2px 0 2px 4px;";
    graphContainer.appendChild(graphLabel);

    const graph = document.createElement("canvas");
    graph.width = 200; graph.height = 60;
    graph.style.cssText = "width:200px;height:60px;display:block;position:absolute;top:18px;left:0;";
    graphContainer.appendChild(graph);
    const gctx = graph.getContext("2d");

    function drawGraph() {
        gctx.clearRect(0, 0, graph.width, graph.height);
        gctx.strokeStyle = "#00ff88";
        gctx.lineWidth = 1;
        gctx.beginPath();
        for (let i = 0; i < history.length; i++) {
            const x = (i / history.length) * graph.width;
            let y = graph.height - (history[i] * 2);
            y = Math.max(0, Math.min(graph.height, y));
            if (i === 0) gctx.moveTo(x, y);
            else gctx.lineTo(x, y);
        }
        gctx.stroke();
    }

    function updatePanel() {
        const avg = avgHistory[avgHistory.length - 1];
        text.innerHTML =
            "FPS: " + fps.toFixed(1) + "<br>" +
            "Frametime moyen: " + avg.toFixed(2) + " ms<br>" +
            "Draw calls: " + drawCalls + "<br>" +
            "Triangles/s: " + trianglesPerSecond.toLocaleString() + "<br>" +
            "CPU cost: " + cpuCost.toFixed(2) + " ms<br>" +
            "VRAM: " + vram + "<br>" +
            "Shader compile: " + shaderCompileTime;
    }

    function beginFrame() { cpuStart = performance.now(); }

    function endFrame() {
        const now = performance.now();
        const frametime = now - lastTime;
        lastTime = now;
        history.shift(); history.push(frametime);
        let sum = 0;
        for (let i = Math.max(0, history.length - smoothWindow); i < history.length; i++) sum += history[i];
        avgHistory.shift(); avgHistory.push(sum / smoothWindow);
        frameCount++;
        if (now - lastFpsUpdate >= 500) {
            fps = (frameCount * 1000) / (now - lastFpsUpdate);
            frameCount = 0;
            lastFpsUpdate = now;
            trianglesPerSecond = fps * triangles;
        }
        cpuCost = performance.now() - cpuStart;
        updatePanel();
        drawGraph();
        drawCalls = 0;
        triangles = 0;
    }

    return {
        beginFrame,
        endFrame,
        addDrawCall: () => drawCalls++,
        addTriangles: (n) => triangles += n,
        setVRAM: (txt) => vram = txt,
        addShaderCompileTime: (ms) => {
            shaderCompileTotal += ms;
            shaderCompileTime = shaderCompileTotal.toFixed(2) + " ms";
        }
    };
})();

import { loadGLB }           from "./glb-loader.js";
import { uploadGLBToGPU }    from "./uploadGLBToGL.js";
import { createPBRPipeline } from "./pbr-pipeline.js";
import { createPBRBindGroup } from "./pbr-bindgroup.js";
import { ParticleSystemCPU } from "./particles-cpu.js";

let gl, canvas;
let startTime = performance.now();
let camera = { x: 0, y: 1, z: 3 };
let mode = 0;
let pipelines = {};
let isDragging = false;
let lastMouse = { x: 0, y: 0 };
let particles = null;
let physicsCurrent = 0;

// ---------------------------------------------------------
// HELPERS SHADER
// ---------------------------------------------------------
function createProgram(gl, vsSource, fsSource, label = "") {
    function compile(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        const t0 = performance.now();
        gl.compileShader(shader);
        const t1 = performance.now();
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error(gl.getShaderInfoLog(shader));
            throw new Error("Shader compile error");
        }
        console.log(`Compile shader (${label} ${type === gl.VERTEX_SHADER ? "VS" : "FS"}):`, (t1 - t0).toFixed(2), "ms");
        return { shader, time: t1 - t0 };
    }

    const { shader: vs, time: vsTime } = compile(gl.VERTEX_SHADER, vsSource);
    const { shader: fs, time: fsTime } = compile(gl.FRAGMENT_SHADER, fsSource);

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);

    const t0 = performance.now();
    gl.linkProgram(program);
    const t1 = performance.now();

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error(gl.getProgramInfoLog(program));
        throw new Error("Program link error");
    }

    const total = vsTime + fsTime + (t1 - t0);
    console.log(`Link program (${label}):`, (t1 - t0).toFixed(2), "ms");
    console.log(`Total pipeline (${label}):`, total.toFixed(2), "ms");

    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return { program, compileTime: total };
}

// ---------------------------------------------------------
// PIPELINES
// ---------------------------------------------------------
function createSolidPipeline() {
    const { program, compileTime } = createProgram(gl, `#version 300 es
        layout(location = 0) in vec3 a_position;
        uniform mat4 u_mvp;
        void main() { gl_Position = u_mvp * vec4(a_position, 1.0); }
    `, `#version 300 es
        precision highp float;
        out vec4 outColor;
        void main() { outColor = vec4(0.85, 0.85, 0.85, 1.0); }
    `, "Solid");
    Stats.addShaderCompileTime(compileTime);
    return program;
}

function createWireframePipeline() {
    const { program, compileTime } = createProgram(gl, `#version 300 es
        layout(location = 0) in vec3 a_position;
        uniform mat4 u_mvp;
        void main() { gl_Position = u_mvp * vec4(a_position, 1.0); }
    `, `#version 300 es
        precision highp float;
        out vec4 outColor;
        void main() { outColor = vec4(0.0, 0.78, 0.63, 1.0); }
    `, "Wireframe");
    Stats.addShaderCompileTime(compileTime);
    return program;
}

// ---------------------------------------------------------
// INIT WEBGL2
// ---------------------------------------------------------
async function initWebGL() {
    canvas = document.getElementById("glCanvas");
    canvas.width = innerWidth;
    canvas.height = innerHeight;

    gl = canvas.getContext("webgl2", { alpha: true });
    if (!gl) { alert("WebGL2 non supporté"); return; }

    gl.clearColor(0.0, 0.0, 0.0, 0.0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    pipelines.solid     = createSolidPipeline();
    pipelines.wireframe = createWireframePipeline();
    pipelines.pbr       = await createPBRPipeline(gl);

    particles = new ParticleSystemCPU(gl);
    particles.init();

    canvas.addEventListener("mousedown", (e) => {
        isDragging = true;
        lastMouse = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener("mouseup", () => isDragging = false);
    window.addEventListener("mousemove", (e) => {
        if (!isDragging) return;
        const dx = e.clientX - lastMouse.x;
        const dy = e.clientY - lastMouse.y;
        lastMouse = { x: e.clientX, y: e.clientY };
        const speed = 0.005 * camera.z;
        camera.x -= dx * speed;
        camera.y += dy * speed;
    });
}

// ---------------------------------------------------------
// MVP
// ---------------------------------------------------------
function computeMVP(meshTransform) {
    const t = (performance.now() - startTime) / 1000;
    const view = mat4.create();
    mat4.lookAt(view, [camera.x, camera.y, camera.z], [camera.x, camera.y - 1, 0], [0, 1, 0]);
    const proj = mat4.create();
    mat4.perspective(proj, Math.PI / 4, innerWidth / innerHeight, 0.1, 100000);
    const root = mat4.create();
    mat4.rotateY(root, root, t);
    const local = meshTransform ? mat4.clone(meshTransform) : mat4.create();
    const model = mat4.create();
    mat4.multiply(model, root, local);
    const mvp = mat4.create();
    mat4.multiply(mvp, proj, view);
    mat4.multiply(mvp, mvp, model);
    const normalMatrix = mat4.create();
    mat4.invert(normalMatrix, model);
    mat4.transpose(normalMatrix, normalMatrix);
    const lightDir = new Float32Array([0.5, 1.0, 0.3]);
    return { mvp, normalMatrix, lightDir };
}

// ---------------------------------------------------------
// CALCUL CENTRE DU MODÈLE
// ---------------------------------------------------------
function computeModelCenter(glMeshes) {
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (const m of glMeshes) {
        if (m.transform) { cx += m.transform[12]; cy += m.transform[13]; cz += m.transform[14]; }
        n++;
    }
    return n > 0 ? [cx / n, cy / n, cz / n] : [0, 0, 0];
}

// ---------------------------------------------------------
// RENDER LOOP
// ---------------------------------------------------------
function frame() {
    Stats.beginFrame();
    particles.simulate();

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.05, 0.05, 0.05, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const { mvp: particleMVP } = computeMVP(null);

    if (window.glMeshes && window.glMeshes.length > 0) {
        for (const m of window.glMeshes) {
            const { mvp, normalMatrix, lightDir } = computeMVP(m.transform);

            if (mode === 0) {
                gl.useProgram(pipelines.solid);
                gl.uniformMatrix4fv(gl.getUniformLocation(pipelines.solid, "u_mvp"), false, mvp);
                gl.bindVertexArray(m.vao);
                Stats.addDrawCall();
                Stats.addTriangles(m.indexCount / 3);
                gl.drawElements(gl.TRIANGLES, m.indexCount, m.indexType, 0);

            } else if (mode === 1) {
                gl.useProgram(pipelines.wireframe);
                gl.uniformMatrix4fv(gl.getUniformLocation(pipelines.wireframe, "u_mvp"), false, mvp);
                gl.bindVertexArray(m.vao);
                Stats.addDrawCall();
                Stats.addTriangles(m.indexCount / 3);
                gl.drawElements(gl.LINES, m.indexCount, m.indexType, 0);

            } else if (mode === 2 && m.pbrBind) {
                gl.useProgram(pipelines.pbr);
                m.pbrBind.apply(gl, { mvp, normalMatrix, lightDir });
                gl.bindVertexArray(m.vao);
                Stats.addDrawCall();
                Stats.addTriangles(m.indexCount / 3);
                gl.drawElements(gl.TRIANGLES, m.indexCount, m.indexType, 0);
            }
        }
    }

    particles.render(particleMVP);
    Stats.endFrame();
    requestAnimationFrame(frame);
}

// ---------------------------------------------------------
// VRAM
// ---------------------------------------------------------
function computeGPUMemory(mesh) {
    let total = 0;
    const sizeOf = (buf) => buf && buf._size ? buf._size : 0;
    total += sizeOf(mesh.positionBuffer);
    total += sizeOf(mesh.normalBuffer);
    total += sizeOf(mesh.uvBuffer);
    total += sizeOf(mesh.indexBuffer);
    return total;
}

// ---------------------------------------------------------
// IMPORT GLB
// ---------------------------------------------------------
document.getElementById("glbFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const t0 = performance.now();
    const glb = await loadGLB(file, gl);
    const t1 = performance.now();
    console.log("Temps chargement GLB (parse + textures):", (t1 - t0).toFixed(2), "ms");

    const glMeshes = glb.meshes.map(m => {
        const t2 = performance.now();
        console.log("Temps upload GPU:", (t2 - t1).toFixed(2), "ms");
        console.log("Temps total chargement:", (t2 - t0).toFixed(2), "ms");
        const gpu = uploadGLBToGPU(gl, m);
        const material = (m.materialIndex !== null && glb.materials[m.materialIndex])
            ? glb.materials[m.materialIndex]
            : glb.materials[0] || null;
        const pbrBind = material ? createPBRBindGroup(gl, pipelines.pbr, material) : null;
        return { ...gpu, transform: m.transform, pbrBind };
    });

    window.glMeshes = glMeshes;

    const center = computeModelCenter(glMeshes);
    particles.setModelCenter(...center);

    let totalVRAM = 0;
    for (const m of glMeshes) totalVRAM += computeGPUMemory(m);
    Stats.setVRAM((totalVRAM / (1024 * 1024)).toFixed(2) + " MB");

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;

    for (const m of glMeshes) {
        if (!m.transform) continue;
        const tx = m.transform[12];
        const ty = m.transform[13];
        const tz = m.transform[14];
        minX = Math.min(minX, tx); maxX = Math.max(maxX, tx);
        minY = Math.min(minY, ty); maxY = Math.max(maxY, ty);
        minZ = Math.min(minZ, tz); maxZ = Math.max(maxZ, tz);
    }

    const maxSize = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1);
    camera.x = (minX + maxX) / 2;
    camera.y = (minY + maxY) / 2 + maxSize * 0.5;
    camera.z = maxSize * 2.5;

    document.getElementById("overlay").classList.add("hidden");
});

// ---------------------------------------------------------
// UI — MODES DE RENDU
// ---------------------------------------------------------
document.querySelectorAll(".modeBtn").forEach(btn => {
    btn.addEventListener("click", () => {
        mode = parseInt(btn.dataset.mode);
        document.querySelectorAll(".modeBtn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
    });
});
document.querySelector('.modeBtn[data-mode="0"]').classList.add("active");

// ---------------------------------------------------------
// UI — PHYSIQUE
// ---------------------------------------------------------
document.querySelectorAll(".physicsBtn").forEach(btn => {
    btn.addEventListener("click", () => {
        physicsCurrent = parseInt(btn.dataset.physics);
        document.querySelectorAll(".physicsBtn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        if (particles.active) {
            const currentCount = particles.count;
            particles.stop();
            particles.spawn(currentCount, physicsCurrent);
        }
    });
});

// ---------------------------------------------------------
// UI — COUNTS
// ---------------------------------------------------------
document.querySelectorAll(".particleBtn").forEach(btn => {
    btn.addEventListener("click", () => {
        const count = parseInt(btn.dataset.count);
        if (particles.active && particles.count === count) {
            particles.stop();
            document.querySelectorAll(".particleBtn").forEach(b => b.classList.remove("active"));
            return;
        }
        particles.stop();
        particles.spawn(count, physicsCurrent);
        document.querySelectorAll(".particleBtn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
    });
});

// ---------------------------------------------------------
// SCROLL
// ---------------------------------------------------------
window.addEventListener("wheel", (e) => {
    camera.z += e.deltaY * 0.01;
    camera.z = Math.max(0.1, Math.min(100000, camera.z));
});

// ---------------------------------------------------------
// START
// ---------------------------------------------------------
initWebGL().then(() => requestAnimationFrame(frame));