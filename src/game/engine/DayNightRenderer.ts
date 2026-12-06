import Phaser from 'phaser';
import { LightingSample } from '../systems/GameClock';

export interface LightSourceScreen {
  screenX: number;
  screenY: number;
  radiusPx: number;
  strength: number; // 0..1
  warm: boolean;
  colorRgb?: [number, number, number];
}

const DEFAULT_LIGHT_TEX_KEY = 'eight_daynight_lightmap';
const LIGHTMAP_SCALE = 0.25; // Quarter-resolution smooth screen lightmap (~1/16th pixel cost)
const LIGHTMAP_REFRESH_INTERVAL_MS = 55; // ~18 Hz smooth ambient/flicker refresh

/**
 * Efficient renderer-agnostic day/night lighting system (WebGL & Canvas).
 * - Daytime ambient tints use a zero-upload solid Rectangle overlay.
 * - Dusk / night renders a quarter-resolution lightmap with localized cutouts from
 *   REAL visible world light sources ONLY (no fake invisible player light), using
 *   pre-baked radial stamps so render() creates zero CanvasGradients per frame.
 */
export class DayNightRenderer {
  private readonly scene: Phaser.Scene;
  private readonly textureKey: string;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: Phaser.Textures.CanvasTexture;
  private overlay: Phaser.GameObjects.Image;
  private solidOverlay: Phaser.GameObjects.Rectangle;
  private readonly cutoutStamp: HTMLCanvasElement;
  private readonly tintStamps = new Map<number, HTMLCanvasElement>();
  private viewW = 1;
  private viewH = 1;
  private lastRefreshMs = -1000;
  private lastAlpha = -1;
  private lastColorKey = -1;
  private lastLightCount = -1;
  private lastLightHash = 0;
  private forceNextRefresh = true;

  constructor(scene: Phaser.Scene, textureKey = DEFAULT_LIGHT_TEX_KEY) {
    this.scene = scene;
    this.textureKey = textureKey;
    this.viewW = Math.max(64, scene.scale.width || 640);
    this.viewH = Math.max(64, scene.scale.height || 360);

    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.max(64, Math.ceil(this.viewW * LIGHTMAP_SCALE));
    this.canvas.height = Math.max(64, Math.ceil(this.viewH * LIGHTMAP_SCALE));
    this.ctx = this.canvas.getContext('2d')!;

    this.cutoutStamp = DayNightRenderer.createRadialStamp(255, 255, 255, 128);

    if (scene.textures.exists(this.textureKey)) {
      scene.textures.remove(this.textureKey);
    }
    this.texture = scene.textures.addCanvas(this.textureKey, this.canvas)!;
    this.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);

    this.overlay = scene.add
      .image(0, 0, this.textureKey)
      .setOrigin(0.5, 0.5)
      .setScrollFactor(0)
      .setDepth(900000)
      .setDisplaySize(this.viewW, this.viewH)
      .setVisible(false);

    this.solidOverlay = scene.add
      .rectangle(this.viewW * 0.5, this.viewH * 0.5, this.viewW, this.viewH, 0x000000, 0)
      .setOrigin(0.5, 0.5)
      .setScrollFactor(0)
      .setDepth(900000)
      .setVisible(false);
  }

  private static createRadialStamp(r: number, g: number, b: number, size = 96): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const cctx = c.getContext('2d')!;
    const half = size * 0.5;
    const grad = cctx.createRadialGradient(half, half, half * 0.06, half, half, half);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
    grad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.48)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    cctx.fillStyle = grad;
    cctx.fillRect(0, 0, size, size);
    return c;
  }

  private getTintStamp(r: number, g: number, b: number): HTMLCanvasElement {
    const key = ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
    let stamp = this.tintStamps.get(key);
    if (!stamp) {
      if (this.tintStamps.size >= 36) {
        const firstKey = this.tintStamps.keys().next().value;
        if (firstKey !== undefined) this.tintStamps.delete(firstKey);
      }
      stamp = DayNightRenderer.createRadialStamp(r & 255, g & 255, b & 255, 96);
      this.tintStamps.set(key, stamp);
    }
    return stamp;
  }

  public resize(width: number, height: number): void {
    this.viewW = Math.max(64, width);
    this.viewH = Math.max(64, height);
    const lw = Math.max(64, Math.ceil(this.viewW * LIGHTMAP_SCALE));
    const lh = Math.max(64, Math.ceil(this.viewH * LIGHTMAP_SCALE));
    if (this.canvas.width !== lw || this.canvas.height !== lh) {
      this.canvas.width = lw;
      this.canvas.height = lh;
      this.texture.setSize(lw, lh);
    }
    this.overlay.setDisplaySize(this.viewW, this.viewH);
    this.solidOverlay.setSize(this.viewW, this.viewH);
    this.forceNextRefresh = true;
  }

  public invalidate(): void {
    this.forceNextRefresh = true;
  }

  /**
   * Update the day/night overlay with smooth ambient color + radial cutouts around real lights.
   */
  public render(
    sample: LightingSample,
    lights: readonly LightSourceScreen[],
    camera: Phaser.Cameras.Scene2D.Camera
  ): void {
    const r = sample.r;
    const g = sample.g;
    const b = sample.b;
    const alpha = sample.alpha;

    if (alpha < 0.006 && lights.length === 0) {
      if (this.overlay.visible) this.overlay.setVisible(false);
      if (this.solidOverlay.visible) this.solidOverlay.setVisible(false);
      return;
    }

    const z = camera.zoom || 1;
    const invZ = 1 / z;
    const halfW = this.viewW * 0.5;
    const halfH = this.viewH * 0.5;
    const dispW = this.viewW * invZ + 4;
    const dispH = this.viewH * invZ + 4;

    const cutoutStrength = sample.darkness;
    const needsCutouts = cutoutStrength > 0.08 && lights.length > 0;

    // Fast path: daytime / twilight without cutouts uses zero-upload solid Rectangle
    if (!needsCutouts) {
      if (this.overlay.visible) this.overlay.setVisible(false);
      const hex = ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
      this.solidOverlay
        .setPosition(halfW, halfH)
        .setDisplaySize(dispW, dispH)
        .setFillStyle(hex, alpha)
        .setVisible(alpha >= 0.005);
      return;
    }

    if (this.solidOverlay.visible) this.solidOverlay.setVisible(false);
    this.overlay
      .setPosition(halfW, halfH)
      .setDisplaySize(dispW, dispH)
      .setVisible(true);

    // Quick spatial hash so camera pan refreshes immediately without stuttering
    let lightHash = lights.length * 131;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      lightHash = (lightHash * 31 + ((l.screenX * 0.25) | 0) + (((l.screenY * 0.25) | 0) << 10)) | 0;
    }

    const nowMs = performance.now();
    const colorKey = ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
    const bigChange =
      this.forceNextRefresh ||
      lights.length !== this.lastLightCount ||
      Math.abs(alpha - this.lastAlpha) > 0.012 ||
      colorKey !== this.lastColorKey ||
      (lightHash !== this.lastLightHash && nowMs - this.lastRefreshMs >= 28);

    if (!bigChange && nowMs - this.lastRefreshMs < LIGHTMAP_REFRESH_INTERVAL_MS) {
      return;
    }
    this.forceNextRefresh = false;
    this.lastRefreshMs = nowMs;
    this.lastAlpha = alpha;
    this.lastColorKey = colorKey;
    this.lastLightCount = lights.length;
    this.lastLightHash = lightHash;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    if (alpha > 0.005) {
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Punch smooth cutouts using cached radial stamp (zero gradient allocations!)
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      const lx = l.screenX * LIGHTMAP_SCALE;
      const ly = l.screenY * LIGHTMAP_SCALE;
      const lr = Math.max(4, l.radiusPx * LIGHTMAP_SCALE);
      if (lx + lr < 0 || ly + lr < 0 || lx - lr > w || ly - lr > h) continue;

      ctx.globalAlpha = Math.min(0.95, l.strength * (0.35 + cutoutStrength * 0.65));
      ctx.drawImage(this.cutoutStamp, lx - lr, ly - lr, lr * 2, lr * 2);
    }

    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      if (!l.colorRgb) continue;
      const lx = l.screenX * LIGHTMAP_SCALE;
      const ly = l.screenY * LIGHTMAP_SCALE;
      const lr = Math.max(4, l.radiusPx * LIGHTMAP_SCALE * 0.9);
      if (lx + lr < 0 || ly + lr < 0 || lx - lr > w || ly - lr > h) continue;

      const stamp = this.getTintStamp(l.colorRgb[0], l.colorRgb[1], l.colorRgb[2]);
      ctx.globalAlpha = Math.min(0.3, l.strength * cutoutStrength * 0.36);
      ctx.drawImage(stamp, lx - lr, ly - lr, lr * 2, lr * 2);
    }
    ctx.globalAlpha = 1;

    this.texture.refresh();
  }

  public destroy(): void {
    this.overlay.destroy();
    this.solidOverlay.destroy();
    this.tintStamps.clear();
    if (this.scene.textures.exists(this.textureKey)) {
      this.scene.textures.remove(this.textureKey);
    }
  }
}
