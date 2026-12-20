---
title: WebGL vs WebGPU
description: Methodology, comparison criteria, and roadmap for benchmarking minimalist WebGL2 and WebGPU engines.
---

```text
GPU (hardware)
↑
WebGL / WebGPU   (API — browser access to the GPU)
↑
Three.js / Babylon.js  (rendering engines — built on top of the API)
```

## Context

WebGL is an abstraction over OpenGL dating back to 2011, hiding the GPU behind an interface that cannot take advantage of what modern graphics cards do best. WebGPU exposes modern GPU primitives directly—compute shaders, explicit pipelines, render bundles—and GPU Canvas is concrete proof of that shift: a tool released in 2026 that picks WebGPU as its primary backend while keeping WebGL strictly as a fallback.

To ensure a rigorous scientific comparison between **WebGL** and **WebGPU**, we need to build **two minimalist, symmetrical rendering engines** rather than relying on an existing viewer such as Voyager.

High-level engines hide much of the graphics pipeline: memory management, buffer layout, shader compilation, optimization strategies, culling, LOD, post-processing, and other internal mechanisms.

Those abstractions introduce major bias because observed performance reflects engine implementation choices rather than the API itself. By building a raw WebGL engine and a raw WebGPU engine with the exact same stages (GLB loading, buffers, MVP, camera, render modes), we isolate both technologies and measure only their intrinsic differences: pipeline model, CPU cost, GPU efficiency, latency, flexibility, and visual quality.

That is the only way to get a **symmetrical, controlled, and scientifically valid** comparison, independent of any third-party framework's optimizations or limitations.

## Comparison Criteria

:::note[1. Rendering Performance (FPS, Frametime, Stability)]
TORE projects across 20 HD projectors at 1 pixel/mm over 8 meters. Stability matters just as much as raw throughput: a single dropped frame breaks immersion. WebGPU addresses this structurally through explicit pipelines, pre-compiled bind groups, and a multi-threaded GPU model. WebGL remains constrained by its OpenGL ES heritage: single-threaded model, global state, and irreducible per-draw-call overhead.

- [Measured Elements](../benchmarks/measured-elements-1/)
- [Raw Performance Comparison](../comparisons/raw-performance/)
:::

:::note[2. Scalability (Large eCorpus Heritage Assets)]
eCorpus assets are often heavy, complex, and highly detailed. WebGPU handles them more efficiently via explicit memory allocation, native support for large buffers, high-resolution textures, and compute shaders for GPU-side preprocessing. WebGL delegates that management to the driver, introducing internal conversions and limits that become painful on dense assets.

- [Measured Elements (GLB Load)](../benchmarks/measured-glb-load/)
- [GLB Loading Comparison](../comparisons/glb-loading/)
- [Measured Elements (Latency)](../benchmarks/measured-latency/)
:::

:::note[3. Shading Quality (WGSL vs GLSL)]
WebGPU gives full control over the pipeline: modern PBR, compute shaders, multiple pipelines, and guaranteed `highp` precision. WebGL ES is structurally limited: no compute shaders, less flexibility, and potentially degraded floating-point precision on certain drivers. Visual differences between the two viewers come from engine implementation quality rather than the API itself.

- [PBR, Normal Mapping & Float Precision](../comparisons/pbr-normal-mapping/)
- [Visual Quality Comparison](../comparisons/visual-quality/)
- [Shader Compilation Comparison](../comparisons/shader-compilation/)
:::

:::note[4. Browser Architecture & Deployment]
TORE runs through a web interface with no client-side installation. WebGPU fits that architecture natively, with direct access to modern GPU capabilities in Chrome since 2023. WebGL, supported since 2011, still covers a broader installed base but exposes growing limitations. Rive's GPU Canvas, released in June 2026, chooses WebGPU as its primary backend and treats WebGL as a fallback. WebGL is no longer the reference standard—it is Plan B.

- [Render Bundles Exclusive Feature](../features/render-bundles/)
- [Verbosity Comparison](../comparisons/verbosity/)
:::

:::note[5. WebGPU Compute Shaders vs WebGL2 CPU Simulation]
Compute shaders are the deepest structural difference. WebGPU runs filtering, normal mapping, precomputation, compression, mesh simplification, Gaussian splatting, depth reconstruction, and heritage asset processing directly on the GPU. In WebGL2, everything round-trips through the CPU via `bufferSubData`. As a result, WebGPU stays smooth at 1 million particles while WebGL2 collapses around 20,000.

- [Measured Elements](../benchmarks/measured-elements-2/)
- [Compute Shaders Exclusive Feature](../features/compute-shaders/)
:::

:::tip[6. Summary]
All five comparison axes point to the same conclusion: WebGPU is not an incremental upgrade to WebGL, it is a paradigm shift. Raw performance looks similar on light scenes where both APIs are vsync-bound on modern hardware. As soon as scene complexity, draw calls, or parallel compute climb, WebGL's structural limits become irreducible while WebGPU unlocks levers WebGL cannot match: render bundles, compute shaders, and explicit pipelines. It is an architecture question, not just raw power. WebGL was built for the 2011 web; WebGPU is built for 2024+ GPUs. For TORE and eCorpus, moving to WebGPU pipelines is a necessity to prevent obsolescence and use available hardware properly.

- [Synthesis](../synthesis/)
:::

## Checklist

:::caution[1. Rendering Performance]
- [x] Instrumentation and measurement methodology
- [x] Checkerboard comparison (light scene)
- [x] Artec Leo scanned asset comparison (dense mesh)
:::

:::caution[2. Scalability]
- [x] GLB load time (checkerboard)
- [x] Input-to-photon latency measurement **[ 3 ]**
:::

:::caution[3. Shading Quality (WGSL vs GLSL)]
- [x] PBR, normal mapping, and float precision comparison **[ 4 ]**
- [x] Complex material quality comparison **[ 5 ]**
- [x] Lighting management **[ 6 ]**
:::

:::caution[4. Browser Architecture & Deployment]
- [x] WebGL vs WebGPU verbosity comparison
- [x] Shader compilation time on load **[ 2 ]**
- [x] WebGPU render bundles **[ 1 ]**
:::

:::caution[5. WebGPU Compute Shaders vs WebGL2 CPU Simulation]
- [x] Measured elements and methodology
- [x] Explosion and N-body comparison
:::