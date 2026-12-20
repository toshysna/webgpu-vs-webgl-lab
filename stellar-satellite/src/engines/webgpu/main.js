// ============================================================================
//  MODULE STATS
// ============================================================================
const Stats = (() => {
    let lastTime = performance.now(), lastFpsUpdate = performance.now(), frameCount = 0;
    let fps = 0, drawCalls = 0, triangles = 0, trianglesPerSecond = 0;
    let cpuStart = 0, cpuCost = 0, vram = "N/A";
    let bundleMode = false, primitiveCount = 0;
    const history = new Array(120).fill(16.6);
    let smoothWindow = 20, avgHistory = new Array(120).fill(16.6);

    const panel = document.createElement("div");
    Object.assign(panel.style, { position:"fixed", top:"10px", left:"10px", padding:"10px", background:"rgba(0,0,0,0.65)", color:"white", fontFamily:"monospace", fontSize:"12px", lineHeight:"1.3em", zIndex:"9999", borderRadius:"6px", pointerEvents:"none", width:"220px" });
    document.body.appendChild(panel);

    const title = document.createElement("div");
    title.textContent = "Performances de rendu";
    Object.assign(title.style, { fontSize:"13px", fontWeight:"bold", marginBottom:"6px", opacity:"0.9" });
    panel.appendChild(title);

    const text = document.createElement("div");
    panel.appendChild(text);

    const graphContainer = document.createElement("div");
    Object.assign(graphContainer.style, { width:"200px", height:"80px", marginTop:"6px", border:"1px solid rgba(255,255,255,0.2)", borderRadius:"4px", overflow:"hidden", display:"block", position:"relative" });
    panel.appendChild(graphContainer);

    const graphLabel = document.createElement("div");
    graphLabel.textContent = "Frametime (ms)";
    Object.assign(graphLabel.style, { fontSize:"11px", opacity:"0.8", margin:"2px 0 2px 4px" });
    graphContainer.appendChild(graphLabel);

    const graph = document.createElement("canvas");
    graph.width = 200; graph.height = 60;
    Object.assign(graph.style, { width:"200px", height:"60px", display:"block", position:"absolute", top:"18px", left:"0" });
    graphContainer.appendChild(graph);
    const gctx = graph.getContext("2d");

    function drawGraph() {
        gctx.clearRect(0, 0, 200, 60);
        gctx.strokeStyle = "#00ff88"; gctx.lineWidth = 1; gctx.beginPath();
        for (let i = 0; i < history.length; i++) {
            const x = (i / history.length) * 200;
            let y = 60 - (history[i] * 2);
            y = Math.max(0, Math.min(60, y));
            i === 0 ? gctx.moveTo(x, y) : gctx.lineTo(x, y);
        }
        gctx.stroke();
    }

    function updatePanel() {
        const avg = avgHistory[avgHistory.length - 1];
        const drawCallLine = bundleMode
            ? "Draw calls CPU: 1 (bundle)<br>Primitives: " + primitiveCount
            : "Draw calls: " + drawCalls;
        text.innerHTML = "FPS: " + fps.toFixed(1) + "<br>" +
            "Frametime moyen: " + avg.toFixed(2) + " ms<br>" +
            drawCallLine + "<br>" +
            "Triangles/s: " + trianglesPerSecond.toLocaleString() + "<br>" +
            "CPU cost: " + cpuCost.toFixed(2) + " ms<br>" +
            "VRAM: " + vram;
    }

    function beginFrame() { cpuStart = performance.now(); }

    function endFrame() {
        const now = performance.now();
        const ft = now - lastTime; lastTime = now;
        history.shift(); history.push(ft);
        let sum = 0;
        for (let i = Math.max(0, history.length - smoothWindow); i < history.length; i++) sum += history[i];
        avgHistory.shift(); avgHistory.push(sum / smoothWindow);
        frameCount++;
        if (now - lastFpsUpdate >= 500) {
            fps = (frameCount * 1000) / (now - lastFpsUpdate);
            frameCount = 0; lastFpsUpdate = now;
            trianglesPerSecond = fps * triangles;
        }
        cpuCost = performance.now() - cpuStart;
        updatePanel(); drawGraph();
        drawCalls = 0; triangles = 0;
    }

    return {
        beginFrame, endFrame,
        addDrawCall:    () => drawCalls++,
        addTriangles:   n  => triangles += n,
        setVRAM:        txt => vram = txt,
        setBundleMode:  (active, count) => { bundleMode = active; primitiveCount = count; }
    };
})();

// ============================================================================
//  IMPORTS
// ============================================================================
import { loadGLB }            from "./glb-loader.js";
import { uploadGLBToGPU }     from "./uploadGLBToGPU.js";
import { createPBRPipeline }  from "./pbr-pipeline.js";
import { createPBRBindGroup } from "./pbr-bindgroup.js";
import { ParticleSystem }     from "./particles.js";

let device, context, depthTexture;
let startTime    = performance.now();
let camera       = { x: 0, y: 1, z: 3 };
let mode         = 0;
let pipelines    = {};
let isDragging   = false, lastMouse = { x: 0, y: 0 };
let particles    = null;
let physicsCurrent = 0;

// ---------------------------------------------------------
// RENDER BUNDLES
// ---------------------------------------------------------
let useRenderBundle = false;   // bascule via bouton UI
let renderBundles   = {};      // { solid: GPURenderBundle, wireframe: ..., pbr: ... }

// Construit un bundle pour le mode donné (solid / wireframe / pbr)
function buildRenderBundle(modeKey) {
    if (!window.gpuMeshes || window.gpuMeshes.length === 0) return null;

    const bundleEncoder = device.createRenderBundleEncoder({
        colorFormats:       [navigator.gpu.getPreferredCanvasFormat()],
        depthStencilFormat: "depth24plus"
    });

    bundleEncoder.setPipeline(pipelines[modeKey]);

    for (const m of window.gpuMeshes) {
        bundleEncoder.setBindGroup(0, m.bindGroups[modeKey]);
        bundleEncoder.setVertexBuffer(0, m.positionBuffer);
        if (m.normalBuffer) bundleEncoder.setVertexBuffer(1, m.normalBuffer);
        if (m.uvBuffer)     bundleEncoder.setVertexBuffer(2, m.uvBuffer);
        bundleEncoder.setIndexBuffer(m.indexBuffer, m.indexFormat);
        bundleEncoder.drawIndexed(m.indexCount);
    }

    return bundleEncoder.finish();
}

// Reconstruit les trois bundles (appelé après chargement GLB ou changement de mode)
function rebuildAllBundles() {
    renderBundles.solid     = buildRenderBundle("solid");
    renderBundles.wireframe = buildRenderBundle("wireframe");
    renderBundles.pbr       = buildRenderBundle("pbr");
    console.log("Render bundles construits pour les 3 modes");
}

// ---------------------------------------------------------
// DEPTH TEXTURE
// ---------------------------------------------------------
function createDepthTexture(canvas) {
    depthTexture = device.createTexture({
        size:  [canvas.width, canvas.height],
        format: "depth24plus",
        usage:  GPUTextureUsage.RENDER_ATTACHMENT
    });
}

// ---------------------------------------------------------
// PIPELINES
// ---------------------------------------------------------
function createSolidPipeline() {
    return device.createRenderPipeline({
        layout: "auto",
        vertex: {
            module: device.createShaderModule({ code: `
                @group(0) @binding(0) var<uniform> mvp : mat4x4<f32>;
                @vertex fn main(@location(0) pos : vec3<f32>) -> @builtin(position) vec4<f32> {
                    return mvp * vec4<f32>(pos, 1.0);
                }
            `}), entryPoint: "main",
            buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] }]
        },
        fragment: {
            module: device.createShaderModule({ code: `@fragment fn main() -> @location(0) vec4<f32> { return vec4<f32>(0.85,0.85,0.85,1.0); }` }),
            entryPoint: "main", targets: [{ format: navigator.gpu.getPreferredCanvasFormat() }]
        },
        primitive:    { topology: "triangle-list", cullMode: "back" },
        depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" }
    });
}

function createWireframePipeline() {
    return device.createRenderPipeline({
        layout: "auto",
        vertex: {
            module: device.createShaderModule({ code: `
                @group(0) @binding(0) var<uniform> mvp : mat4x4<f32>;
                @vertex fn main(@location(0) pos : vec3<f32>) -> @builtin(position) vec4<f32> {
                    return mvp * vec4<f32>(pos, 1.0);
                }
            `}), entryPoint: "main",
            buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] }]
        },
        fragment: {
            module: device.createShaderModule({ code: `@fragment fn main() -> @location(0) vec4<f32> { return vec4<f32>(0.0,0.78,0.63,1.0); }` }),
            entryPoint: "main", targets: [{ format: navigator.gpu.getPreferredCanvasFormat() }]
        },
        primitive:    { topology: "line-list", cullMode: "back" },
        depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" }
    });
}

// ---------------------------------------------------------
// UNIFORMS PAR MESH
// ---------------------------------------------------------
function createMeshUniforms() {
    const buf = device.createBuffer({ size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    return {
        uniformBuffer: buf,
        bindGroups: {
            solid:     device.createBindGroup({ layout: pipelines.solid.getBindGroupLayout(0),     entries: [{ binding: 0, resource: { buffer: buf } }] }),
            wireframe: device.createBindGroup({ layout: pipelines.wireframe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf } }] }),
            pbr:       device.createBindGroup({ layout: pipelines.pbr.getBindGroupLayout(0),       entries: [{ binding: 0, resource: { buffer: buf } }] }),
        }
    };
}

// ---------------------------------------------------------
// INIT
// ---------------------------------------------------------
async function initWebGPU() {
    const adapter = await navigator.gpu.requestAdapter();
    device = await adapter.requestDevice();

    const canvas = document.getElementById("gpuCanvas");
    canvas.width = innerWidth; canvas.height = innerHeight;
    context = canvas.getContext("webgpu");
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "premultiplied" });
    createDepthTexture(canvas);

    pipelines.solid     = createSolidPipeline();
    pipelines.wireframe = createWireframePipeline();
    pipelines.pbr       = await createPBRPipeline(device, format);

    particles = new ParticleSystem(device, format);
    await particles.init();

    canvas.addEventListener("mousedown", e => { isDragging = true; lastMouse = { x: e.clientX, y: e.clientY }; });
    window.addEventListener("mouseup",   () => isDragging = false);
    window.addEventListener("mousemove", e => {
        if (!isDragging) return;
        const dx = e.clientX - lastMouse.x, dy = e.clientY - lastMouse.y;
        lastMouse = { x: e.clientX, y: e.clientY };
        const speed = 0.005 * camera.z;
        camera.x -= dx * speed; camera.y += dy * speed;
    });
}

// ---------------------------------------------------------
// MVP
// ---------------------------------------------------------
function buildMVP(meshTransform) {
    const t = (performance.now() - startTime) / 1000;
    const view = mat4.create();
    mat4.lookAt(view, [camera.x, camera.y, camera.z], [camera.x, camera.y - 1, 0], [0, 1, 0]);
    const proj = mat4.create();
    mat4.perspective(proj, Math.PI / 4, innerWidth / innerHeight, 0.1, 10000);
    const root = mat4.create();
    mat4.rotateY(root, root, t);
    const local = meshTransform ? mat4.clone(meshTransform) : mat4.create();
    const model = mat4.create();
    mat4.multiply(model, root, local);
    const mvp = mat4.create();
    mat4.multiply(mvp, proj, view);
    mat4.multiply(mvp, mvp, model);
    return { mvp, model };
}

function updateMVP(meshTransform, uniformBuffer) {
    const { mvp, model } = buildMVP(meshTransform);
    const normalMatrix = mat4.create();
    mat4.invert(normalMatrix, model); mat4.transpose(normalMatrix, normalMatrix);
    const lightDir = new Float32Array([0.5, 1.0, 0.3]);
    const data = new Float32Array(36);
    data.set(mvp, 0); data.set(normalMatrix, 16); data.set(lightDir, 32); data[35] = 0;
    device.queue.writeBuffer(uniformBuffer, 0, data);
}

// ---------------------------------------------------------
// CALCUL CENTRE DU MODÈLE
// ---------------------------------------------------------
function computeModelCenter(gpuMeshes) {
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (const m of gpuMeshes) {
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

    const { mvp: particleMVP } = buildMVP(null);
    particles.updateMVP(particleMVP);

    const encoder = device.createCommandEncoder();
    particles.simulate(encoder);

    const pass = encoder.beginRenderPass({
        colorAttachments: [{
            view:       context.getCurrentTexture().createView(),
            clearValue: { r: 0.05, g: 0.05, b: 0.05, a: 0 },
            loadOp:     "clear", storeOp: "store"
        }],
        depthStencilAttachment: {
            view:            depthTexture.createView(),
            depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store"
        }
    });

    if (window.gpuMeshes) {
        const modeKey = ['solid', 'wireframe', 'pbr'][mode];

        // --- Mise à jour MVP pour tous les meshes (hors bundle, dynamique) ---
        for (const m of window.gpuMeshes) {
            updateMVP(m.transform, m.uniformBuffer);
            Stats.addTriangles(m.indexCount / 3);
        }

        if (useRenderBundle && renderBundles[modeKey]) {
            // MODE RENDER BUNDLE — une seule commande CPU, 49 primitives GPU
            Stats.addDrawCall();
            Stats.setBundleMode(true, window.gpuMeshes.length);
            pass.executeBundles([renderBundles[modeKey]]);
        } else {
            // MODE NORMAL — revalidation driver à chaque draw call
            Stats.setBundleMode(false, 0);
            for (const m of window.gpuMeshes) {
                pass.setPipeline(pipelines[modeKey]);
                pass.setBindGroup(0, m.bindGroups[modeKey]);
                pass.setVertexBuffer(0, m.positionBuffer);
                if (m.normalBuffer) pass.setVertexBuffer(1, m.normalBuffer);
                if (m.uvBuffer)     pass.setVertexBuffer(2, m.uvBuffer);
                pass.setIndexBuffer(m.indexBuffer, m.indexFormat);
                Stats.addDrawCall();
                pass.drawIndexed(m.indexCount);
            }
        }
    }

    particles.render(pass);
    pass.end();
    device.queue.submit([encoder.finish()]);
    Stats.endFrame();
    requestAnimationFrame(frame);
}

// ---------------------------------------------------------
// IMPORT GLB
// ---------------------------------------------------------
document.getElementById("glbFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const t0  = performance.now();
    const glb = await loadGLB(file, device);
    const t1  = performance.now();
    console.log("Parsing GLB + textures:", (t1 - t0).toFixed(2), "ms");

    const gpuMeshes = glb.meshes.map(m => {
        const gpu      = uploadGLBToGPU(device, m);
        const uniforms = createMeshUniforms();
        const material = m.materialIndex !== null ? glb.materials[m.materialIndex] : glb.materials[0];
        uniforms.bindGroups.pbr = createPBRBindGroup(device, pipelines.pbr, uniforms.uniformBuffer, material);
        return { ...gpu, transform: m.transform, materialIndex: m.materialIndex, uniformBuffer: uniforms.uniformBuffer, bindGroups: uniforms.bindGroups };
    });

    const t2 = performance.now();
    console.log("Upload GPU:", (t2 - t1).toFixed(2), "ms");
    console.log("Temps total chargement:", (t2 - t0).toFixed(2), "ms");

    window.gpuMeshes = gpuMeshes;

    // Render bundles construits une seule fois après le chargement
    rebuildAllBundles();

    const center = computeModelCenter(gpuMeshes);
    particles.setModelCenter(...center);

    let totalVRAM = 0;
    for (const m of gpuMeshes) {
        const s = b => b && b._size ? b._size : 0;
        totalVRAM += s(m.positionBuffer) + s(m.normalBuffer) + s(m.uvBuffer) + s(m.indexBuffer);
    }
    Stats.setVRAM((totalVRAM / (1024 * 1024)).toFixed(2) + " MB");

    // Auto-fit caméra
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (const m of gpuMeshes) {
        if (!m.transform) continue;
        const tx = m.transform[12], ty = m.transform[13], tz = m.transform[14];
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
// UI — RENDER BUNDLE TOGGLE
// ---------------------------------------------------------
document.getElementById("bundleToggle").addEventListener("change", (e) => {
    useRenderBundle = e.target.checked;
    console.log("Render bundle:", useRenderBundle ? "activé" : "désactivé");
});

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
    camera.z = Math.max(0.1, Math.min(10000, camera.z));
});

// ---------------------------------------------------------
// START
// ---------------------------------------------------------
initWebGPU().then(() => requestAnimationFrame(frame));
