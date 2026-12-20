import type { EngineMetrics, RenderEngine } from '../types';

export class WebGL2Engine implements RenderEngine {
  readonly backend = 'webgl2' as const;
  private gl: WebGL2RenderingContext | null = null;
  private drawCalls = 0;

  async init(canvas: HTMLCanvasElement, _assetBaseUrl: string): Promise<void> {
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl) {
      throw new Error('WebGL2 non disponible sur ce navigateur.');
    }
    this.gl = gl;
  }

  resize(width: number, height: number, dpr: number): void {
    if (!this.gl) return;
    const canvas = this.gl.canvas as HTMLCanvasElement;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    this.gl.viewport(0, 0, canvas.width, canvas.height);
  }

  render(timeMs: number): EngineMetrics {
    const gl = this.gl;
    if (!gl) {
      return { fps: 0, frameTimeMs: 0, drawCalls: 0, backend: 'unavailable' };
    }

    const t = (Math.sin(timeMs * 0.001) + 1) * 0.5;
    gl.clearColor(0.06 + t * 0.04, 0.09, 0.16, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.drawCalls = 1;

    return { fps: 60, frameTimeMs: 16.6, drawCalls: this.drawCalls, backend: 'webgl2' };
  }

  dispose(): void {
    this.gl = null;
  }
}