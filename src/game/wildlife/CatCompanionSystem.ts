import Phaser from 'phaser';
import { computeGroundDepth, tileToScreen } from '../math/Isometric';
import type { SoundEffectId } from '../systems/AudioManager';
import { WorldStateManager } from '../systems/WorldStateManager';
import { TileFlag, WaterType, WorldData } from '../world/types';
import { AnimalFrameName, getCatTextureKey } from './AnimalSpriteBuilder';

export interface CatCompanionSavePayload {
  tx: number;
  ty: number;
  bonded: boolean;
  affectionCount: number;
  lastPetGameMin: number;
  hidden?: boolean;
}

interface FloatingHeart {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  lifetime: number;
  wx: number;
  wy: number;
  vx: number;
  vy: number;
}

interface CatAudioPlayer {
  play(id: SoundEffectId, intensity?: number): void;
}

const STEER_OFFSETS = [0, 0.48, -0.48, 0.96, -0.96, 1.45, -1.45];

/**
 * Special Immortal Cat Companion (V8.1 Fixed).
 * - Multi-angle steering around obstacles, water, lava, and cliffs.
 * - Comfortable follow buffer behind player (no overlapping or jittering on top of player).
 * - Stuck/stranded auto-hide and safe nearby reappearance if trapped by obstacles or terrain.
 * - Clean lifecycle destruction preventing duplicate instances across reloads.
 */
export class CatCompanionSystem {
  private readonly world: WorldData;
  private readonly worldState: WorldStateManager;
  private readonly audio: CatAudioPlayer;

  public tx: number;
  public ty: number;
  public elevTier: number;
  public bonded: boolean;
  public affectionCount: number;
  public lastPetGameMin: number;
  public hidden: boolean;

  private facingRight = true;
  private happyTimer = 0;
  private sitIdleTimer = 0;
  private animTimer = 0;
  private frameKey: AnimalFrameName | 'happy' = 'idle';
  private wanderTarget: { x: number; y: number } | null = null;
  private wanderCooldown = 2.0;

  // Stuck detection & automatic recovery
  private stuckTimer = 0;
  private lastProgressX = 0;
  private lastProgressY = 0;
  private recoveryHideTimer = 0;
  private autoHidden = false;
  private lastTrailX = 0;
  private lastTrailY = 0;
  private followOffsetDirX = -0.8;
  private followOffsetDirY = 0.6;

  private readonly sprite: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly hearts: FloatingHeart[] = [];
  private heartCursor = 0;
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    world: WorldData,
    worldState: WorldStateManager,
    audio: CatAudioPlayer,
    saved?: CatCompanionSavePayload
  ) {
    this.world = world;
    this.worldState = worldState;
    this.audio = audio;

    if (saved && Number.isFinite(saved.tx) && Number.isFinite(saved.ty)) {
      const clampedX = Math.max(2, Math.min(world.size - 3, saved.tx));
      const clampedY = Math.max(2, Math.min(world.size - 3, saved.ty));
      const safe = this.isSafeGroundTile(Math.floor(clampedX), Math.floor(clampedY))
        ? { x: clampedX, y: clampedY }
        : this.findSafeTileNear(world.spawn.tileX + 1.8, world.spawn.tileY + 1.4);
      this.tx = safe.x;
      this.ty = safe.y;
      this.bonded = Boolean(saved.bonded);
      this.affectionCount = Math.max(0, Math.floor(saved.affectionCount ?? 0));
      this.lastPetGameMin = Number.isFinite(saved.lastPetGameMin) ? saved.lastPetGameMin : -1000;
      this.hidden = Boolean(saved.hidden);
    } else {
      const spot = this.findSafeTileNear(world.spawn.tileX + 2.2, world.spawn.tileY + 1.6);
      this.tx = spot.x;
      this.ty = spot.y;
      this.bonded = false;
      this.affectionCount = 0;
      this.lastPetGameMin = -1000;
      this.hidden = false;
    }

    this.lastProgressX = this.tx;
    this.lastProgressY = this.ty;
    this.lastTrailX = world.spawn.tileX;
    this.lastTrailY = world.spawn.tileY;

    const idx = Math.floor(this.ty) * world.size + Math.floor(this.tx);
    this.elevTier =
      world.elevTier[idx] ??
      world.elevTier[Math.floor(world.spawn.tileY) * world.size + Math.floor(world.spawn.tileX)];

    this.shadow = scene.add
      .image(0, 0, 'shadow_small')
      .setOrigin(0.5, 0.5)
      .setScale(0.7)
      .setAlpha(0.36)
      .setVisible(!this.hidden);

    this.sprite = scene.add
      .image(0, 0, getCatTextureKey('idle'))
      .setOrigin(0.5, 0.88)
      .setVisible(!this.hidden);

    for (let i = 0; i < 6; i++) {
      const hs = scene.add
        .image(0, 0, 'fx_heart')
        .setOrigin(0.5, 0.5)
        .setVisible(false);
      this.hearts.push({
        sprite: hs,
        active: false,
        age: 0,
        lifetime: 1.0,
        wx: 0,
        wy: 0,
        vx: 0,
        vy: 0,
      });
    }

    this.syncVisualPosition();
  }

  private isSafeGroundTile(gx: number, gy: number): boolean {
    if (gx < 2 || gy < 2 || gx >= this.world.size - 2 || gy >= this.world.size - 2) return false;
    const idx = gy * this.world.size + gx;
    if (this.world.waterType[idx] !== WaterType.None) return false;
    if ((this.world.tileFlags[idx] & TileFlag.Lava) !== 0) return false;
    if (this.worldState.isSolidObstacleAt(gx, gy)) return false;
    return true;
  }

  private canStepTo(nx: number, ny: number, fromTier: number): boolean {
    const gx = Math.floor(nx);
    const gy = Math.floor(ny);
    if (!this.isSafeGroundTile(gx, gy)) return false;
    const nextTier = this.world.elevTier[gy * this.world.size + gx];
    return Math.abs(nextTier - fromTier) <= 1;
  }

  public findSafeTileNear(cx: number, cy: number, minDistFromPoint?: { x: number; y: number; r: number }): { x: number; y: number } {
    const bx = Math.floor(cx);
    const by = Math.floor(cy);
    if (this.isSafeGroundTile(bx, by)) {
      const x = bx + 0.5;
      const y = by + 0.5;
      if (!minDistFromPoint || Math.hypot(x - minDistFromPoint.x, y - minDistFromPoint.y) >= minDistFromPoint.r) {
        return { x, y };
      }
    }
    for (let r = 1; r <= 7; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const gx = bx + dx;
          const gy = by + dy;
          if (!this.isSafeGroundTile(gx, gy)) continue;
          const x = gx + 0.5;
          const y = gy + 0.5;
          if (minDistFromPoint && Math.hypot(x - minDistFromPoint.x, y - minDistFromPoint.y) < minDistFromPoint.r) {
            continue;
          }
          return { x, y };
        }
      }
    }
    return { x: this.world.spawn.tileX + 0.5, y: this.world.spawn.tileY + 0.5 };
  }

  public pet(currentGameMin: number): { newlyBonded: boolean; message: string } {
    const firstBond = !this.bonded;
    this.bonded = true;
    this.affectionCount += 1;
    this.lastPetGameMin = currentGameMin;
    this.happyTimer = 1.8;
    this.autoHidden = false;
    this.recoveryHideTimer = 0;

    this.audio.play('pet_cat');
    this.spawnHeartBurst();

    if (firstBond) {
      return {
        newlyBonded: true,
        message: 'Cat bonded with you! Your companion will follow you everywhere.',
      };
    }
    const msgs = [
      'Your cat purrs contentedly ♥',
      'Soft purrs and gentle headbutts ♥',
      'Your cat leans warmly against your boots ♥',
    ];
    return {
      newlyBonded: false,
      message: msgs[this.affectionCount % msgs.length],
    };
  }

  private spawnHeartBurst(): void {
    if (this.hidden || this.autoHidden || this.destroyed) return;
    const sp = tileToScreen(this.tx, this.ty, this.elevTier);
    const depth = computeGroundDepth(this.tx, this.ty, 1.8);
    for (let i = 0; i < 3; i++) {
      const h = this.hearts[this.heartCursor];
      this.heartCursor = (this.heartCursor + 1) % this.hearts.length;
      h.active = true;
      h.age = -i * 0.14;
      h.lifetime = 0.95;
      h.wx = sp.x + (i - 1) * 7;
      h.wy = sp.y - 22 - i * 3;
      h.vx = (i - 1) * 8;
      h.vy = -24;
      h.sprite
        .setPosition(Math.round(h.wx), Math.round(h.wy))
        .setScale(0.95)
        .setAlpha(0)
        .setDepth(depth)
        .setVisible(true);
    }
  }

  public snapToPlayerOnSleep(playerX: number, playerY: number): void {
    if (!this.bonded || this.destroyed) return;
    this.autoHidden = false;
    this.recoveryHideTimer = 0;
    this.stuckTimer = 0;
    const safe = this.findSafeTileNear(playerX - 1.3, playerY + 1.1, {
      x: playerX,
      y: playerY,
      r: 0.9,
    });
    this.tx = safe.x;
    this.ty = safe.y;
    const idx = Math.floor(this.ty) * this.world.size + Math.floor(this.tx);
    this.elevTier = this.world.elevTier[idx] ?? this.elevTier;
    this.lastProgressX = this.tx;
    this.lastProgressY = this.ty;
    this.syncVisualPosition();
  }

  private triggerAutoHideAndRecover(): void {
    if (this.autoHidden) return;
    this.autoHidden = true;
    this.recoveryHideTimer = 0.32;
    this.stuckTimer = 0;
    this.syncVisualPosition();
  }

  private trySteerToward(targetX: number, targetY: number, speed: number, dt: number): boolean {
    const dx = targetX - this.tx;
    const dy = targetY - this.ty;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.05) return false;

    const baseAngle = Math.atan2(dy, dx);
    const step = Math.min(dist, speed * dt);

    for (let i = 0; i < STEER_OFFSETS.length; i++) {
      const ang = baseAngle + STEER_OFFSETS[i];
      const nx = this.tx + Math.cos(ang) * step;
      const ny = this.ty + Math.sin(ang) * step;
      if (this.canStepTo(nx, ny, this.elevTier)) {
        const isoDx = nx - this.tx - (ny - this.ty);
        if (Math.abs(isoDx) > 0.004) this.facingRight = isoDx >= 0;
        this.tx = nx;
        this.ty = ny;
        const nIdx = Math.floor(ny) * this.world.size + Math.floor(nx);
        this.elevTier = this.world.elevTier[nIdx] ?? this.elevTier;
        return true;
      }
    }
    return false;
  }

  public update(
    dtSec: number,
    playerX: number,
    playerY: number,
    playerMoving: boolean,
    isNight: boolean
  ): void {
    if (dtSec <= 0 || this.destroyed) return;
    const clampedDt = Math.min(0.08, dtSec);
    this.animTimer += clampedDt;

    if (this.happyTimer > 0) {
      this.happyTimer = Math.max(0, this.happyTimer - clampedDt);
    }

    // Track player travel direction cleanly so cat prefers walking slightly behind player
    const pdx = playerX - this.lastTrailX;
    const pdy = playerY - this.lastTrailY;
    const pMoveDist = Math.hypot(pdx, pdy);
    if (pMoveDist > 0.06) {
      this.followOffsetDirX = -(pdx / pMoveDist);
      this.followOffsetDirY = -(pdy / pMoveDist);
      this.lastTrailX = playerX;
      this.lastTrailY = playerY;
    }

    // Handle auto-hide recovery cooldown before reappearing safely near player
    if (this.bonded && this.autoHidden) {
      this.recoveryHideTimer -= clampedDt;
      if (this.recoveryHideTimer <= 0) {
        const anchorX = playerX + this.followOffsetDirX * 1.65;
        const anchorY = playerY + this.followOffsetDirY * 1.65;
        const safe = this.findSafeTileNear(anchorX, anchorY, {
          x: playerX,
          y: playerY,
          r: 0.95,
        });
        this.tx = safe.x;
        this.ty = safe.y;
        const idx = Math.floor(this.ty) * this.world.size + Math.floor(this.tx);
        this.elevTier = this.world.elevTier[idx] ?? this.elevTier;
        this.lastProgressX = this.tx;
        this.lastProgressY = this.ty;
        this.stuckTimer = 0;
        this.autoHidden = false;
        this.syncVisualPosition();
      } else {
        this.updateHearts(clampedDt);
        return;
      }
    }

    const distToPlayer = Math.hypot(playerX - this.tx, playerY - this.ty);
    let movingNow = false;

    if (this.bonded) {
      // Target point sits at comfortable trailing buffer behind player
      const desiredX = playerX + this.followOffsetDirX * 1.25;
      const desiredY = playerY + this.followOffsetDirY * 1.25;
      const distToFollowSlot = Math.hypot(desiredX - this.tx, desiredY - this.ty);

      // Too far across terrain or teleported: quick auto-hide -> clean respawn
      if (distToPlayer > 13.5) {
        this.triggerAutoHideAndRecover();
        return;
      }

      // If cat ended up stranded on invalid/blocked tile, recover cleanly
      if (!this.isSafeGroundTile(Math.floor(this.tx), Math.floor(this.ty))) {
        this.triggerAutoHideAndRecover();
        return;
      }

      if (distToPlayer < 0.58) {
        // Gentle personal space step away so cat doesn't overlap player feet
        const awayAng = Math.atan2(this.ty - playerY, this.tx - playerX);
        const pushX = this.tx + Math.cos(awayAng) * 0.95;
        const pushY = this.ty + Math.sin(awayAng) * 0.95;
        movingNow = this.trySteerToward(pushX, pushY, 2.2, clampedDt);
        this.sitIdleTimer = 0;
        this.stuckTimer = 0;
      } else if (distToPlayer > 1.95 || (playerMoving && distToFollowSlot > 1.35)) {
        this.sitIdleTimer = 0;
        const speed = distToPlayer > 6.0 ? 5.2 : distToPlayer > 3.5 ? 3.9 : 2.9;
        const goalX = distToPlayer > 3.0 ? playerX : desiredX;
        const goalY = distToPlayer > 3.0 ? playerY : desiredY;
        movingNow = this.trySteerToward(goalX, goalY, speed, clampedDt);

        const progress = Math.hypot(this.tx - this.lastProgressX, this.ty - this.lastProgressY);
        if (movingNow && progress > 0.14) {
          this.lastProgressX = this.tx;
          this.lastProgressY = this.ty;
          this.stuckTimer = 0;
        } else {
          this.stuckTimer += clampedDt;
          if (this.stuckTimer >= 1.15 && distToPlayer > 2.4) {
            this.triggerAutoHideAndRecover();
            return;
          }
        }
      } else {
        this.stuckTimer = 0;
        this.lastProgressX = this.tx;
        this.lastProgressY = this.ty;
        if (!playerMoving) {
          this.sitIdleTimer += clampedDt;
        } else {
          this.sitIdleTimer = 0;
        }
        const isoLook = playerX - this.tx - (playerY - this.ty);
        if (Math.abs(isoLook) > 0.15) this.facingRight = isoLook >= 0;
      }
    } else {
      // Unbonded curious cat stays near starting sanctuary trail
      this.wanderCooldown -= clampedDt;
      if (this.wanderCooldown <= 0 && !this.wanderTarget) {
        const ang = Math.random() * Math.PI * 2;
        const r = 1.2 + Math.random() * 2.2;
        const wx = this.world.spawn.tileX + Math.cos(ang) * r;
        const wy = this.world.spawn.tileY + Math.sin(ang) * r;
        if (this.isSafeGroundTile(Math.floor(wx), Math.floor(wy))) {
          this.wanderTarget = { x: wx, y: wy };
        }
        this.wanderCooldown = 3.0 + Math.random() * 3.5;
      }

      if (this.wanderTarget) {
        const d = Math.hypot(this.wanderTarget.x - this.tx, this.wanderTarget.y - this.ty);
        if (d < 0.25) {
          this.wanderTarget = null;
        } else if (!this.trySteerToward(this.wanderTarget.x, this.wanderTarget.y, 1.35, clampedDt)) {
          this.wanderTarget = null;
        } else {
          movingNow = true;
        }
      } else if (distToPlayer < 4.5) {
        const isoLook = playerX - this.tx - (playerY - this.ty);
        if (Math.abs(isoLook) > 0.1) this.facingRight = isoLook >= 0;
      }
    }

    let nextFrame: AnimalFrameName | 'happy' = 'idle';
    if (this.happyTimer > 0) {
      nextFrame = 'happy';
    } else if (movingNow) {
      nextFrame = Math.floor(this.animTimer * 7.5) % 2 === 0 ? 'move_a' : 'move_b';
    } else if ((this.sitIdleTimer > 4.2 && !playerMoving) || (isNight && !playerMoving && this.sitIdleTimer > 2.0)) {
      nextFrame = 'rest';
    }

    if (nextFrame !== this.frameKey) {
      this.frameKey = nextFrame;
      this.sprite.setTexture(getCatTextureKey(nextFrame));
    }

    this.syncVisualPosition();
    this.updateHearts(clampedDt);
  }

  public setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.syncVisualPosition();
    if (hidden) {
      for (const h of this.hearts) {
        h.active = false;
        h.sprite.setVisible(false);
      }
    }
  }

  private syncVisualPosition(): void {
    if (this.destroyed) return;
    const vis = !this.hidden && !this.autoHidden;
    this.sprite.setVisible(vis);
    this.shadow.setVisible(vis);
    if (!vis) return;
    const sp = tileToScreen(this.tx, this.ty, this.elevTier);
    const bounce = this.happyTimer > 0 ? Math.abs(Math.sin(this.animTimer * 9)) * 3 : 0;
    const nextDepth = computeGroundDepth(this.tx, this.ty, 0.22);
    this.sprite
      .setPosition(Math.round(sp.x), Math.round(sp.y - bounce))
      .setFlipX(!this.facingRight);
    if (Math.abs(this.sprite.depth - nextDepth) > 0.08) {
      this.sprite.setDepth(nextDepth);
    }
    const nextShDepth = -50000 + computeGroundDepth(this.tx, this.ty) * 0.01;
    this.shadow.setPosition(Math.round(sp.x), Math.round(sp.y + 1));
    if (Math.abs(this.shadow.depth - nextShDepth) > 0.08) {
      this.shadow.setDepth(nextShDepth);
    }
  }

  private updateHearts(dtSec: number): void {
    if (this.hidden || this.autoHidden || this.destroyed) return;
    for (let i = 0; i < this.hearts.length; i++) {
      const h = this.hearts[i];
      if (!h.active) continue;
      h.age += dtSec;
      if (h.age < 0) continue;
      if (h.age >= h.lifetime) {
        h.active = false;
        h.sprite.setVisible(false);
        continue;
      }
      h.wx += h.vx * dtSec;
      h.wy += h.vy * dtSec;
      const t = h.age / h.lifetime;
      h.sprite
        .setPosition(Math.round(h.wx), Math.round(h.wy))
        .setAlpha(Math.sin(t * Math.PI))
        .setVisible(true);
    }
  }

  public serialize(): CatCompanionSavePayload {
    return {
      tx: Number(this.tx.toFixed(2)),
      ty: Number(this.ty.toFixed(2)),
      bonded: this.bonded,
      affectionCount: this.affectionCount,
      lastPetGameMin: this.lastPetGameMin,
      hidden: this.hidden,
    };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.sprite.destroy();
    this.shadow.destroy();
    for (const h of this.hearts) h.sprite.destroy();
    this.hearts.length = 0;
  }
}
