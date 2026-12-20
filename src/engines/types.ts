export interface EngineMetrics {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  backend: 'webgl2' | 'webgpu' | 'unavailable';
}

export interface RenderEngine {
  readonly backend: 'webgl2' | 'webgpu';
  init(canvas: HTMLCanvasElement, assetBaseUrl: string): Promise<void>;
  resize(width: number, height: number, dpr: number): void;
  render(timeMs: number): EngineMetrics;
  dispose(): void;
}