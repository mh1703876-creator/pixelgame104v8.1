import Phaser from 'phaser';
import { computeGroundDepth, tileToScreen } from '../math/Isometric';
import { BiomeId, WorldData } from '../world/types';
import { ChunkManager, type LoadedChunk } from './ChunkRenderer';
import { EffectsSystem } from './EffectsSystem';

// Matches D8 neighbor order in WaterGenerator.ts (clockwise from East)
const D8_DX = [1, 1, 0, -1, -1, -1, 0, 1];
const D8_DY = [0, 1, 1, 1, 0, -1, -1, -1];

interface AmbientMote {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  kind: 'firefly' | 'petal' | 'dust';
  wx: number;
  wy: number;
  vx: number;
  vy: number;
  age: number;
  lifetime: number;
  phase: number;
}

type WaterShimmerKind = 'river_streak' | 'river_chevron' | 'ripple' | 'shore_foam' | 'glint';

interface WaterShimmer {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  kind: WaterShimmerKind;
  wx: number;
  wy: number;
  vx: number;
  vy: number;
  age: number;
  lifetime: number;
  baseScale: number;
  maxAlpha: number;
  lastTexKey: string;
}

const AMBIENT_POOL = 28;
const WATER_POOL = 56;
const CALM_BREEZE_SPEED = 0.2;
const CALM_BREEZE_ANGLE = 0.42;

/**
 * Coordinates living world environmental motion with compact pre-allocated object pools:
 * 1. Gentle breeze-reactive swaying trees, tall grass, reeds, and plants.
 * 2. Sunny-world diurnal ambient life (meadow blossoms, desert dust, night fireflies).
 * 3. Viewport-culled animated water surfaces (directional river currents, ripples, shore foam & glints).
 */
export class EnvironmentAnimationManager {
  private readonly chunkRenderer: ChunkManager;
  private readonly effects: EffectsSystem;

  private readonly ambients: AmbientMote[] = [];
  private readonly waterShimmers: WaterShimmer[] = [];
  private readonly loadedChunkScratch: LoadedChunk[] = [];
  private readonly sceneRef: Phaser.Scene;

  private elapsedSec = 0;
  private swayAccumulator = 0;
  private waterfallMistCooldown = 0;
  private ambientSpawnCooldown = 0;
  private waterSpawnCooldown = 0;
  private waterCursor = 0;

  constructor(
    scene: Phaser.Scene,
    _world: WorldData,
    chunkRenderer: ChunkManager,
    effects: EffectsSystem
  ) {
    this.sceneRef = scene;
    this.chunkRenderer = chunkRenderer;
    this.effects = effects;

    for (let i = 0; i < AMBIENT_POOL; i++) {
      const sprite = scene.add
        .image(0, 0, 'fx_petal')
        .setDepth(800000)
        .setVisible(false);
      this.ambients.push({
        sprite,
        active: false,
        kind: 'petal',
        wx: 0,
        wy: 0,
        vx: 0,
        vy: 0,
        age: 0,
        lifetime: 3,
        phase: Math.random() * Math.PI * 2,
      });
    }

    for (let i = 0; i < WATER_POOL; i++) {
      const sprite = scene.add
        .image(0, 0, 'fx_water_streak')
        .setDepth(1)
        .setVisible(false);
      this.waterShimmers.push({
        sprite,
        active: false,
        kind: 'river_streak',
        wx: 0,
        wy: 0,
        vx: 0,
        vy: 0,
        age: 0,
        lifetime: 1.2,
        baseScale: 0.9,
        maxAlpha: 0.55,
        lastTexKey: 'fx_water_streak',
      });
    }
  }

  public getActiveParticleCount(): number {
    let count = 0;
    for (let i = 0; i < this.ambients.length; i++) if (this.ambients[i].active) count++;
    for (let i = 0; i < this.waterShimmers.length; i++) if (this.waterShimmers[i].active) count++;
    return count;
  }

  public update(
    dtSec: number,
    camera: Phaser.Cameras.Scene2D.Camera,
    darkness: number,
    playerBiome: BiomeId
  ): void {
    if (dtSec <= 0) return;
    const clampedDt = Math.min(0.08, dtSec);
    this.elapsedSec += clampedDt;

    const view = camera.worldView;
    const viewMinX = view.x - 64;
    const viewMaxX = view.right + 64;
    const viewMinY = view.y - 64;
    const viewMaxY = view.bottom + 64;

    // 1. Calm breeze-swaying vegetation (~16 Hz for smooth motion + low CPU)
    this.swayAccumulator += clampedDt;
    if (this.swayAccumulator >= 0.062) {
      this.swayAccumulator = 0;
      this.updateSwayingFlora(viewMinX, viewMaxX, viewMinY, viewMaxY);
    }

    // 2. Waterfall mist near visible cascades
    this.waterfallMistCooldown -= clampedDt;
    if (this.waterfallMistCooldown <= 0) {
      this.waterfallMistCooldown = 0.26;
      this.emitVisibleWaterfallMist(viewMinX, viewMaxX, viewMinY, viewMaxY);
    }

    // 3. Viewport-culled animated water surfaces
    this.updateWaterShimmers(clampedDt, viewMinX, viewMaxX, viewMinY, viewMaxY, darkness);

    // 4. Blossom drift, desert dust & night fireflies
    this.updateAmbientMotes(clampedDt, view, darkness, playerBiome);
  }

  private updateSwayingFlora(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): void {
    const t = this.elapsedSec;
    const leanBias = Math.cos(CALM_BREEZE_ANGLE) * CALM_BREEZE_SPEED * 0.036;
    const speedScale = 2.05;
    const ampScale = 0.65;

    for (const chunk of this.chunkRenderer.getLoadedChunksIterable()) {
      if (!chunk.inView) continue;
      const b = chunk.bounds;
      if (b.right < minX || b.left > maxX || b.bottom < minY || b.top > maxY) continue;
      const list = chunk.swayProps;
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        const sp = entry.sprite;
        if (!sp.visible || !sp.active) continue;
        if (sp.x < minX || sp.x > maxX || sp.y < minY || sp.y > maxY) continue;

        const gust =
          Math.sin(t * speedScale + entry.phase + sp.x * 0.015) *
          entry.swayAmount *
          ampScale;
        const nextRot = entry.baseRot + leanBias + gust;
        if (Math.abs(sp.rotation - nextRot) >= 0.003) {
          sp.setRotation(nextRot);
        }
      }
    }
  }

  private emitVisibleWaterfallMist(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): void {
    for (const chunk of this.chunkRenderer.getLoadedChunksIterable()) {
      if (!chunk.inView || chunk.waterfalls.length === 0) continue;
      const b = chunk.bounds;
      if (b.right < minX || b.left > maxX || b.bottom < minY || b.top > maxY) continue;
      for (let i = 0; i < chunk.waterfalls.length; i++) {
        const wf = chunk.waterfalls[i];
        const sp = tileToScreen(wf.tileX, wf.tileY, wf.elevTier);
        if (sp.x >= minX && sp.x <= maxX && sp.y >= minY && sp.y <= maxY) {
          if (Math.random() < 0.6) {
            this.effects.spawnWaterfallMist(wf.tileX, wf.tileY, wf.elevTier);
          }
        }
      }
    }
  }

  private updateWaterShimmers(
    dtSec: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    darkness: number
  ): void {
    const texMgr = this.sceneRef.textures;
    const hasRipples = texMgr.exists('fx_water_ripple_0');
    const hasFoam = texMgr.exists('fx_shore_foam_0');
    const hasGlint = texMgr.exists('fx_water_glint_0');
    const hasChevron = texMgr.exists('fx_river_chevron_0');
    const sharedFrame3 = Math.floor(this.elapsedSec * 2.8) % 3;
    const sharedFrame2 = Math.floor(this.elapsedSec * 3.4) % 2;

    for (let i = 0; i < this.waterShimmers.length; i++) {
      const s = this.waterShimmers[i];
      if (!s.active) continue;
      s.age += dtSec;
      if (s.age >= s.lifetime) {
        s.active = false;
        s.sprite.setVisible(false);
        continue;
      }
      s.wx += s.vx * dtSec;
      s.wy += s.vy * dtSec;
      // Cull off-screen shimmers early so off-screen slots recycle immediately
      if (s.wx < minX || s.wx > maxX || s.wy < minY || s.wy > maxY) {
        s.active = false;
        s.sprite.setVisible(false);
        continue;
      }

      const t = s.age / s.lifetime;
      const alpha = Math.sin(t * Math.PI) * s.maxAlpha;

      if (s.kind === 'ripple' && hasRipples) {
        const f = t < 0.34 ? 0 : t < 0.68 ? 1 : 2;
        const nextKey = f === 0 ? 'fx_water_ripple_0' : f === 1 ? 'fx_water_ripple_1' : 'fx_water_ripple_2';
        if (nextKey !== s.lastTexKey) {
          s.lastTexKey = nextKey;
          s.sprite.setTexture(nextKey);
        }
        s.sprite.setScale(s.baseScale * (0.85 + t * 0.25));
      } else if (s.kind === 'shore_foam' && hasFoam) {
        const f = (sharedFrame3 + (i % 3)) % 3;
        const nextKey = f === 0 ? 'fx_shore_foam_0' : f === 1 ? 'fx_shore_foam_1' : 'fx_shore_foam_2';
        if (nextKey !== s.lastTexKey) {
          s.lastTexKey = nextKey;
          s.sprite.setTexture(nextKey);
        }
      } else if (s.kind === 'glint' && hasGlint) {
        const f = (sharedFrame2 + (i & 1)) & 1;
        const nextKey = f === 0 ? 'fx_water_glint_0' : 'fx_water_glint_1';
        if (nextKey !== s.lastTexKey) {
          s.lastTexKey = nextKey;
          s.sprite.setTexture(nextKey);
        }
      } else if (s.kind === 'river_chevron' && hasChevron) {
        const f = (sharedFrame2 + (i & 1)) & 1;
        const nextKey = f === 0 ? 'fx_river_chevron_0' : 'fx_river_chevron_1';
        if (nextKey !== s.lastTexKey) {
          s.lastTexKey = nextKey;
          s.sprite.setTexture(nextKey);
        }
      }

      s.sprite.setPosition(Math.round(s.wx), Math.round(s.wy)).setAlpha(alpha);
    }

    this.waterSpawnCooldown -= dtSec;
    if (this.waterSpawnCooldown > 0) return;
    this.waterSpawnCooldown = 0.055;

    // Allocation-free scan strictly over visible chunks intersecting camera bounds
    const loaded = this.loadedChunkScratch;
    loaded.length = 0;
    for (const c of this.chunkRenderer.getLoadedChunksIterable()) {
      if (!c.inView) continue;
      if (
        c.riverTiles.length === 0 &&
        c.lakeTiles.length === 0 &&
        c.shoreWaterTiles.length === 0
      ) {
        continue;
      }
      const b = c.bounds;
      if (b.right < minX || b.left > maxX || b.bottom < minY || b.top > maxY) continue;
      loaded.push(c);
    }
    if (loaded.length === 0) return;

    const sunBoost = Math.max(0.25, 1 - darkness * 0.9);

    for (let attempt = 0; attempt < 4; attempt++) {
      const chunk = loaded[Math.floor(Math.random() * loaded.length)];
      const roll = Math.random();

      if (hasFoam && chunk.shoreWaterTiles.length > 0 && roll < 0.28) {
        const sh = chunk.shoreWaterTiles[Math.floor(Math.random() * chunk.shoreWaterTiles.length)];
        const sp = tileToScreen(sh.tileX, sh.tileY, sh.elevTier - 0.16);
        if (sp.x < minX || sp.x > maxX || sp.y < minY || sp.y > maxY) continue;
        this.allocWaterShimmer(
          'shore_foam',
          'fx_shore_foam_0',
          sp.x + (Math.random() - 0.5) * 14,
          sp.y + (Math.random() - 0.5) * 7,
          (Math.random() - 0.5) * 2.5,
          (Math.random() - 0.5) * 1.2,
          computeGroundDepth(sh.tileX, sh.tileY, 0.07),
          0,
          0.9 + Math.random() * 0.2,
          0.52 * sunBoost + 0.12,
          1.35 + Math.random() * 0.65
        );
        break;
      }

      const spawnRiver =
        chunk.riverTiles.length > 0 && (chunk.lakeTiles.length === 0 || roll < 0.66);
      if (spawnRiver) {
        const r = chunk.riverTiles[Math.floor(Math.random() * chunk.riverTiles.length)];
        const sp = tileToScreen(r.tileX, r.tileY, r.elevTier - 0.16);
        if (sp.x < minX || sp.x > maxX || sp.y < minY || sp.y > maxY) continue;

        const dir = r.flowDir >= 0 && r.flowDir < 8 ? r.flowDir : 1;
        const dx = D8_DX[dir];
        const dy = D8_DY[dir];
        const isoVx = (dx - dy) * 24;
        const isoVy = (dx + dy) * 12;
        const len = Math.hypot(isoVx, isoVy) || 1;
        const speed = 22;
        const useChev = hasChevron && Math.random() < 0.55;

        this.allocWaterShimmer(
          useChev ? 'river_chevron' : 'river_streak',
          useChev ? 'fx_river_chevron_0' : 'fx_water_streak',
          sp.x + (Math.random() - 0.5) * 12,
          sp.y + (Math.random() - 0.5) * 6,
          (isoVx / len) * speed,
          (isoVy / len) * speed,
          computeGroundDepth(r.tileX, r.tileY, 0.08),
          Math.atan2(isoVy, isoVx),
          useChev ? 0.92 : 0.95,
          useChev ? 0.56 : 0.58,
          0.85 + Math.random() * 0.5
        );
        break;
      } else if (chunk.lakeTiles.length > 0) {
        const lk = chunk.lakeTiles[Math.floor(Math.random() * chunk.lakeTiles.length)];
        const sp = tileToScreen(lk.tileX, lk.tileY, lk.elevTier - 0.16);
        if (sp.x < minX || sp.x > maxX || sp.y < minY || sp.y > maxY) continue;

        if (hasGlint && darkness < 0.45 && Math.random() < 0.34) {
          this.allocWaterShimmer(
            'glint',
            'fx_water_glint_0',
            sp.x + (Math.random() - 0.5) * 18,
            sp.y + (Math.random() - 0.5) * 9,
            1.8,
            0,
            computeGroundDepth(lk.tileX, lk.tileY, 0.09),
            0,
            0.9,
            0.78 * sunBoost,
            0.55 + Math.random() * 0.35
          );
        } else if (hasRipples) {
          this.allocWaterShimmer(
            'ripple',
            'fx_water_ripple_0',
            sp.x + (Math.random() - 0.5) * 16,
            sp.y + (Math.random() - 0.5) * 8,
            3.8,
            0,
            computeGroundDepth(lk.tileX, lk.tileY, 0.08),
            0,
            0.88 + Math.random() * 0.25,
            0.46 * sunBoost + 0.08,
            1.15 + Math.random() * 0.55
          );
        } else {
          this.allocWaterShimmer(
            'river_streak',
            'fx_water_streak',
            sp.x + (Math.random() - 0.5) * 14,
            sp.y + (Math.random() - 0.5) * 7,
            6,
            0,
            computeGroundDepth(lk.tileX, lk.tileY, 0.08),
            0,
            0.72,
            0.45,
            0.7 + Math.random() * 0.45
          );
        }
        break;
      }
    }
  }

  private allocWaterShimmer(
    kind: WaterShimmerKind,
    texKey: string,
    wx: number,
    wy: number,
    vx: number,
    vy: number,
    depth: number,
    rot: number,
    baseScale: number,
    maxAlpha: number,
    lifetime: number
  ): void {
    const len = this.waterShimmers.length;
    for (let n = 0; n < len; n++) {
      const idx = (this.waterCursor + n) % len;
      const s = this.waterShimmers[idx];
      if (s.active) continue;
      this.waterCursor = (idx + 1) % len;
      s.active = true;
      s.kind = kind;
      s.wx = wx;
      s.wy = wy;
      s.vx = vx;
      s.vy = vy;
      s.age = 0;
      s.lifetime = lifetime;
      s.baseScale = baseScale;
      s.maxAlpha = maxAlpha;
      if (s.lastTexKey !== texKey) {
        s.lastTexKey = texKey;
        s.sprite.setTexture(texKey);
      }
      s.sprite
        .setPosition(Math.round(wx), Math.round(wy))
        .setRotation(rot)
        .setScale(baseScale)
        .setAlpha(0)
        .setVisible(true);
      if (Math.abs(s.sprite.depth - depth) > 0.08) {
        s.sprite.setDepth(depth);
      }
      return;
    }
  }

  private updateAmbientMotes(
    dtSec: number,
    view: Phaser.Geom.Rectangle,
    darkness: number,
    playerBiome: BiomeId
  ): void {
    for (let i = 0; i < this.ambients.length; i++) {
      const m = this.ambients[i];
      if (!m.active) continue;
      m.age += dtSec;
      if (m.age >= m.lifetime) {
        m.active = false;
        m.sprite.setVisible(false);
        continue;
      }

      const lifeT = m.age / m.lifetime;
      if (m.kind === 'firefly') {
        m.wx += Math.cos(this.elapsedSec * 1.4 + m.phase) * 14 * dtSec;
        m.wy += Math.sin(this.elapsedSec * 2.1 + m.phase) * 10 * dtSec;
        const pulse = 0.45 + Math.sin(this.elapsedSec * 5.2 + m.phase) * 0.45;
        m.sprite.setAlpha(Math.sin(lifeT * Math.PI) * Math.max(0.15, pulse));
      } else if (m.kind === 'petal') {
        const swayX = Math.sin(this.elapsedSec * 2.3 + m.phase) * 16;
        m.wx += (m.vx + swayX + Math.cos(CALM_BREEZE_ANGLE) * 6) * dtSec;
        m.wy += m.vy * dtSec;
        m.sprite.setRotation(Math.sin(this.elapsedSec * 2.8 + m.phase) * 0.4);
        m.sprite.setAlpha(Math.sin(lifeT * Math.PI) * 0.85);
      } else {
        m.wx += m.vx * dtSec;
        m.wy += m.vy * dtSec;
        m.sprite.setAlpha(Math.sin(lifeT * Math.PI) * 0.5);
      }

      m.sprite.setPosition(Math.round(m.wx), Math.round(m.wy));
    }

    this.ambientSpawnCooldown -= dtSec;
    if (this.ambientSpawnCooldown > 0) return;
    this.ambientSpawnCooldown = 0.24;

    if (
      darkness > 0.35 &&
      (playerBiome === BiomeId.Forest ||
        playerBiome === BiomeId.Meadow ||
        playerBiome === BiomeId.FruitGrove ||
        playerBiome === BiomeId.Jungle ||
        playerBiome === BiomeId.Swamp)
    ) {
      if (Math.random() < 0.72) {
        this.spawnAmbientMote(
          'firefly',
          'fx_firefly',
          view.x + Math.random() * view.width,
          view.y + Math.random() * view.height,
          0,
          0,
          2.8 + Math.random() * 2.2,
          899350
        );
      }
      return;
    }

    if (
      darkness < 0.3 &&
      (playerBiome === BiomeId.Meadow || playerBiome === BiomeId.FruitGrove) &&
      Math.random() < 0.42
    ) {
      this.spawnAmbientMote(
        'petal',
        'fx_petal',
        view.x + Math.random() * view.width,
        view.y + Math.random() * view.height * 0.5,
        10,
        18 + Math.random() * 10,
        2.6 + Math.random() * 1.2,
        899300
      );
      return;
    }

    if (playerBiome === BiomeId.Desert && Math.random() < 0.48) {
      this.spawnAmbientMote(
        'dust',
        'fx_dust',
        view.x + Math.random() * view.width * 0.6,
        view.y + Math.random() * view.height,
        42,
        -4 + (Math.random() - 0.5) * 10,
        1.8 + Math.random() * 1.0,
        899300
      );
    }
  }

  private spawnAmbientMote(
    kind: AmbientMote['kind'],
    textureKey: string,
    wx: number,
    wy: number,
    vx: number,
    vy: number,
    lifetime: number,
    depth: number
  ): void {
    for (let i = 0; i < this.ambients.length; i++) {
      const m = this.ambients[i];
      if (m.active) continue;
      m.active = true;
      m.kind = kind;
      m.wx = wx;
      m.wy = wy;
      m.vx = vx;
      m.vy = vy;
      m.age = 0;
      m.lifetime = lifetime;
      m.phase = Math.random() * Math.PI * 2;
      m.sprite
        .setTexture(textureKey)
        .setPosition(Math.round(wx), Math.round(wy))
        .setDepth(depth)
        .setRotation(0)
        .setAlpha(0)
        .setVisible(true);
      return;
    }
  }

  public destroy(): void {
    for (const m of this.ambients) m.sprite.destroy();
    for (const s of this.waterShimmers) s.sprite.destroy();
    this.ambients.length = 0;
    this.waterShimmers.length = 0;
  }
}
