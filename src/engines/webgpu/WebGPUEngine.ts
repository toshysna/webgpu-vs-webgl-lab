import type { EngineMetrics, RenderEngine } from '../types';

export class WebGPUEngine implements RenderEngine {
  readonly backend = 'webgpu' as const;
  private device: GPUDevice | null = null;
  private context: GPUCanvasContext | null = null;
  private format: GPUTextureFormat = 'bgra8unorm';

  async init(canvas: HTMLCanvasElement, _assetBaseUrl: string): Promise<void> {
    if (!('gpu' in navigator) || !navigator.gpu) {
      throw new Error('WebGPU non supporté par ce navigateur.');
    }

    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      throw new Error('Aucun adaptateur WebGPU trouvé.');
    }

    const device = await adapter.requestDevice();
    const rawContext = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!rawContext || typeof rawContext.configure !== 'function') {
      throw new Error('Impossible d’initialiser le contexte WebGPU.');
    }

    this.format = navigator.gpu.getPreferredCanvasFormat();
    rawContext.configure({ device, format: this.format, alphaMode: 'opaque' });

    this.device = device;
    this.context = rawContext;
  }

  resize(width: number, height: number, dpr: number): void {
    if (!this.context) return;
    const canvas = this.context.canvas as HTMLCanvasElement;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
  }

  render(timeMs: number): EngineMetrics {
    if (!this.device || !this.context) {
      return { fps: 0, frameTimeMs: 0, drawCalls: 0, backend: 'unavailable' };
    }

    const t = (Math.cos(timeMs * 0.001) + 1) * 0.5;
    const encoder = this.device.createCommandEncoder();
    const view = this.context.getCurrentTexture().createView();

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view,
          clearValue: { r: 0.07, g: 0.14 + t * 0.06, b: 0.12, a: 1.0 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    pass.end();
    this.device.queue.submit([encoder.finish()]);

    return { fps: 60, frameTimeMs: 16.6, drawCalls: 1, backend: 'webgpu' };
  }

  dispose(): void {
    this.device?.destroy();
    this.device = null;
    this.context = null;
  }
}