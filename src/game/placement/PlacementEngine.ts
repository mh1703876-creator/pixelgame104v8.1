import type Phaser from 'phaser';
import {
  ensureFenceTexture,
  ensureLanternTexture,
  ensureV5WorkstationTexture,
} from '../assets/V2PropsBuilder';
import {
  ensureFurnitureTexture,
  ensureGateTexture,
  ensureTilePreviewTexture,
} from '../assets/V72SpriteBuilder';
import {
  FurnitureDefinition,
  getFurnitureDef,
} from '../buildings/FurnitureCatalog';
import { BALANCE_CONFIG } from '../config/balanceConfig';
import { getItemDef, ItemDefinition, WorkstationKind } from '../data/ItemRegistry';
import { EcosystemManager } from '../ecosystem/EcosystemManager';
import { FarmingManager } from '../farming/FarmingManager';
import {
  getDefaultLightConfigForId,
  MagicalLightConfig,
} from '../lighting/MagicalLightSystem';
import { isoToTile, tileToIso } from '../math/Isometric';
import { getPlacedObjectFootprintTiles, WorldStateManager } from '../systems/WorldStateManager';
import { TileFlag, VegetationInstance, WaterType, WorldData } from '../world/types';

export type PlacementCategory =
  | 'furniture'
  | 'workstation'
  | 'fence'
  | 'gate'
  | 'tile'
  | 'light'
  | 'decor';

export interface ActivePlacementState {
  active: boolean;
  category: PlacementCategory;
  targetId: string;
  label: string;
  /** 'catalog' deducts resources on confirm; 'inventory' deducts 1 item from bag on confirm */
  sourceMode: 'catalog' | 'inventory';
  tileX: number;
  tileY: number;
  rotation: 0 | 1 | 2 | 3;
  footprintW: number;
  footprintH: number;
  valid: boolean;
  reason: string;
  elevTier: number;
}

export interface ExteriorValidationContext {
  world: WorldData;
  worldState: WorldStateManager;
  farming: FarmingManager;
  ecosystem?: EcosystemManager;
  getChunkPropsAt: (gx: number, gy: number) => VegetationInstance[];
}

export interface ResolvedPlacementVisualSpec {
  textureKey: string;
  animKey?: string;
  originX: number;
  originY: number;
  scale: number;
  anchorTileX: number;
  anchorTileY: number;
  footprintW: number;
  footprintH: number;
  isFloorTile: boolean;
  lightConfig?: MagicalLightConfig;
  neighborMask: number;
}

const WS_IDLE_TEXTURES: Partial<Record<WorkstationKind, string>> = {
  campfire: 'ws_campfire_off',
  crafting_table: 'ws_crafting_table',
  storage_chest: 'ws_storage_chest_closed',
  bed: 'ws_bed',
  furnace: 'ws_furnace_off',
};

/**
 * Authoritative single-source-of-truth visual spec resolver shared identically
 * between live Dynamic Placement Preview and confirmed outdoor PlacedObject visuals.
 * Ensures exact sprite, origin, scale, rotated footprint center, live fence/gate bitmask,
 * and floor diamond rendering with zero jump on confirm.
 */
export function resolvePlacementVisualSpec(params: {
  scene: Phaser.Scene;
  itemId: string;
  kind: WorkstationKind;
  gx: number;
  gy: number;
  rotation: 0 | 1 | 2 | 3;
  worldState: WorldStateManager;
  isLit?: boolean;
  isOpen?: boolean;
  isActiveShrine?: boolean;
  includeTargetSelfInMask?: boolean;
}): ResolvedPlacementVisualSpec {
  const {
    scene,
    itemId,
    kind,
    gx,
    gy,
    rotation,
    worldState,
    isLit = false,
    isOpen = false,
    isActiveShrine = false,
    includeTargetSelfInMask = true,
  } = params;

  const def = getItemDef(itemId);
  const furnDef = getFurnitureDef(itemId);
  const rotated = rotation === 1 || rotation === 3;
  const footprintW = furnDef ? (rotated ? furnDef.sizeH : furnDef.sizeW) : 1;
  const footprintH = furnDef ? (rotated ? furnDef.sizeW : furnDef.sizeH) : 1;
  const anchorTileX = gx + footprintW * 0.5;
  const anchorTileY = gy + footprintH * 0.5;

  if (def?.tileSpec) {
    return {
      textureKey: ensureTilePreviewTexture(scene, itemId, def.tileSpec),
      originX: 0.5,
      originY: 0.5,
      scale: 1,
      anchorTileX: gx + 0.5,
      anchorTileY: gy + 0.5,
      footprintW: 1,
      footprintH: 1,
      isFloorTile: true,
      neighborMask: 0,
    };
  }

  let neighborMask = 0;
  if (kind === 'fence' || kind === 'gate') {
    neighborMask = worldState.getFenceConnectionMask(gx, gy);
    if (!includeTargetSelfInMask && neighborMask === 0) {
      neighborMask = 0;
    }
  }

  if (kind === 'fence') {
    return {
      textureKey: ensureFenceTexture(scene, itemId || 'wood_fence', neighborMask),
      originX: 0.5,
      originY: 0.85,
      scale: 1,
      anchorTileX,
      anchorTileY,
      footprintW: 1,
      footprintH: 1,
      isFloorTile: false,
      neighborMask,
    };
  }

  if (kind === 'gate') {
    return {
      textureKey: ensureGateTexture(scene, itemId || 'wood_gate', neighborMask, Boolean(isOpen)),
      originX: 0.5,
      originY: 19 / 28,
      scale: 1,
      anchorTileX,
      anchorTileY,
      footprintW: 1,
      footprintH: 1,
      isFloorTile: false,
      neighborMask,
    };
  }

  if (furnDef) {
    const lightConfig =
      furnDef.fnKind === 'light'
        ? furnDef.lightDefault ?? getDefaultLightConfigForId(itemId)
        : undefined;
    return {
      textureKey: ensureFurnitureTexture(scene, itemId, rotation),
      originX: 0.5,
      originY: 23 / 30,
      scale: 1,
      anchorTileX,
      anchorTileY,
      footprintW,
      footprintH,
      isFloorTile: false,
      lightConfig,
      neighborMask: 0,
    };
  }

  if (kind === 'lantern') {
    return {
      textureKey: ensureLanternTexture(scene, itemId || 'iron_lantern'),
      originX: 0.5,
      originY: 0.85,
      scale: 1,
      anchorTileX,
      anchorTileY,
      footprintW: 1,
      footprintH: 1,
      isFloorTile: false,
      lightConfig: getDefaultLightConfigForId(itemId),
      neighborMask: 0,
    };
  }

  if (kind === 'campfire') {
    return {
      textureKey: isLit ? 'ws_campfire_on_0' : 'ws_campfire_off',
      animKey: isLit ? 'campfire_burn' : undefined,
      originX: 0.5,
      originY: 0.85,
      scale: 1,
      anchorTileX,
      anchorTileY,
      footprintW: 1,
      footprintH: 1,
      isFloorTile: false,
      neighborMask: 0,
    };
  }

  if (kind === 'furnace') {
    return {
      textureKey: isLit ? 'ws_furnace_on_0' : 'ws_furnace_off',
      animKey: isLit ? 'furnace_burn' : undefined,
      originX: 0.5,
      originY: 0.85,
      scale: 1,
      anchorTileX,
      anchorTileY,
      footprintW: 1,
      footprintH: 1,
      isFloorTile: false,
      neighborMask: 0,
    };
  }

  if (
    kind === 'seed_processor' ||
    kind === 'water_converter' ||
    kind === 'material_processor' ||
    kind === 'spell_maker' ||
    kind === 'respawn_shrine' ||
    kind === 'sprinkler' ||
    kind === 'decor'
  ) {
    return {
      textureKey: ensureV5WorkstationTexture(scene, kind, itemId || kind, Boolean(isActiveShrine)),
      originX: 0.5,
      originY: 0.85,
      scale: 1,
      anchorTileX,
      anchorTileY,
      footprintW: 1,
      footprintH: 1,
      isFloorTile: false,
      neighborMask: 0,
    };
  }

  return {
    textureKey: WS_IDLE_TEXTURES[kind] ?? 'ws_crafting_table',
    originX: 0.5,
    originY: 0.85,
    scale: 1,
    anchorTileX,
    anchorTileY,
    footprintW: 1,
    footprintH: 1,
    isFloorTile: false,
    neighborMask: 0,
  };
}

/**
 * Unified V8.1 outdoor placement state & validator covering all useful furniture,
 * beds, chests, wardrobes, tool racks, workstations, processing machines, campfires,
 * fences, gates, floor tiles, magical lights, and decorative props in the open world.
 */
export class PlacementEngine {
  public state: ActivePlacementState | null = null;

  public startItemPlacement(itemId: string): boolean {
    const def: ItemDefinition | undefined = getItemDef(itemId);
    if (!def) return false;

    const furnDef = getFurnitureDef(itemId);
    if (furnDef) {
      return this.startFurniturePlacement(furnDef, 'inventory');
    }

    if (def.tileSpec) {
      this.state = {
        active: true,
        category: 'tile',
        targetId: itemId,
        label: def.name,
        sourceMode: 'inventory',
        tileX: 0,
        tileY: 0,
        rotation: 0,
        footprintW: 1,
        footprintH: 1,
        valid: false,
        reason: 'Choose tile',
        elevTier: 0,
      };
      return true;
    }

    if (!def.workstationKind) return false;
    const cat: PlacementCategory =
      def.workstationKind === 'fence'
        ? 'fence'
        : def.workstationKind === 'gate'
          ? 'gate'
          : def.workstationKind === 'lantern'
            ? 'light'
            : def.workstationKind === 'decor'
              ? 'decor'
              : 'workstation';

    this.state = {
      active: true,
      category: cat,
      targetId: itemId,
      label: def.name,
      sourceMode: 'inventory',
      tileX: 0,
      tileY: 0,
      rotation: 0,
      footprintW: 1,
      footprintH: 1,
      valid: false,
      reason: 'Choose tile',
      elevTier: 0,
    };
    return true;
  }

  public startFurniturePlacement(
    def: FurnitureDefinition,
    sourceMode: 'catalog' | 'inventory'
  ): boolean {
    const cat: PlacementCategory = def.category === 'lighting' ? 'light' : 'furniture';
    this.state = {
      active: true,
      category: cat,
      targetId: def.id,
      label: def.name,
      sourceMode,
      tileX: 0,
      tileY: 0,
      rotation: 0,
      footprintW: def.sizeW,
      footprintH: def.sizeH,
      valid: false,
      reason: 'Choose spot',
      elevTier: 0,
    };
    return true;
  }

  public startFloorTileCatalogPlacement(tileItemId: string): boolean {
    const def = getItemDef(tileItemId);
    if (!def?.tileSpec) return false;
    this.state = {
      active: true,
      category: 'tile',
      targetId: tileItemId,
      label: def.name,
      sourceMode: 'catalog',
      tileX: 0,
      tileY: 0,
      rotation: 0,
      footprintW: 1,
      footprintH: 1,
      valid: false,
      reason: 'Choose floor tile',
      elevTier: 0,
    };
    return true;
  }

  public cancel(): void {
    this.state = null;
  }

  public rotateCW(): boolean {
    if (!this.state) return false;
    const nextRot = (((this.state.rotation + 1) % 4) as 0 | 1 | 2 | 3);
    this.state.rotation = nextRot;
    if (this.state.category === 'furniture') {
      const fdef = getFurnitureDef(this.state.targetId);
      if (fdef) {
        const odd = nextRot === 1 || nextRot === 3;
        this.state.footprintW = odd ? fdef.sizeH : fdef.sizeW;
        this.state.footprintH = odd ? fdef.sizeW : fdef.sizeH;
      }
    }
    return true;
  }

  public setCursorFromScreen(
    worldMouseX: number,
    worldMouseY: number,
    playerElevTier: number
  ): void {
    if (!this.state) return;
    const elevOffset = playerElevTier * ELEV_STEP_PX;
    const { tileX, tileY } = isoToTile(worldMouseX, worldMouseY + elevOffset);
    this.state.tileX = Math.floor(tileX);
    this.state.tileY = Math.floor(tileY);
  }

  public evaluateExterior(
    ctx: ExteriorValidationContext,
    playerX: number,
    playerY: number
  ): ActivePlacementState | null {
    const st = this.state;
    if (!st) return null;

    const { world, worldState, farming, ecosystem, getChunkPropsAt } = ctx;
    const gx0 = st.tileX;
    const gy0 = st.tileY;
    const maxDist = BALANCE_CONFIG.INTERACTION.WORKSTATION_RANGE_TILES + 2.8;

    const centerX = gx0 + st.footprintW * 0.5;
    const centerY = gy0 + st.footprintH * 0.5;
    if (Math.hypot(centerX - playerX, centerY - playerY) > maxDist) {
      st.valid = false;
      st.reason = 'Too far away';
      return st;
    }

    let minTier = 999;
    let maxTier = -999;
    const furnDef = getFurnitureDef(st.targetId);
    const isRug = furnDef ? !furnDef.blocksMovement : false;

    for (let dy = 0; dy < st.footprintH; dy++) {
      for (let dx = 0; dx < st.footprintW; dx++) {
        const gx = gx0 + dx;
        const gy = gy0 + dy;
        if (gx < 2 || gy < 2 || gx >= world.size - 2 || gy >= world.size - 2) {
          st.valid = false;
          st.reason = 'Out of world bounds';
          return st;
        }
        const idx = gy * world.size + gx;
        const flags = world.tileFlags[idx];
        const wt = world.waterType[idx];
        const tier = world.elevTier[idx];
        if (tier < minTier) minTier = tier;
        if (tier > maxTier) maxTier = tier;

        if ((flags & TileFlag.Lava) !== 0) {
          st.valid = false;
          st.reason = 'Cannot build on lava';
          return st;
        }
        if (wt !== WaterType.None) {
          st.valid = false;
          st.reason = 'Requires dry land';
          return st;
        }

        if (farming.getPlotAt(gx, gy)) {
          st.valid = false;
          st.reason = 'Farm plot in the way';
          return st;
        }

        // Check Magical Spawn Sanctuary footprint
        if (
          worldState.magicalSpawn &&
          Math.floor(worldState.magicalSpawn.tileX) === gx &&
          Math.floor(worldState.magicalSpawn.tileY) === gy
        ) {
          st.valid = false;
          st.reason = 'Spawn Sanctuary area';
          return st;
        }

        // Check protected landmarks
        for (const lm of worldState.v72Landmarks.values()) {
          if (Math.hypot(gx + 0.5 - lm.tileX, gy + 0.5 - lm.tileY) <= lm.radius) {
            st.valid = false;
            st.reason = 'Protected landmark area';
            return st;
          }
        }

        if (st.category !== 'tile') {
          if (worldState.isSolidObstacleAt(gx, gy) && !isRug) {
            st.valid = false;
            st.reason = 'Tile occupied';
            return st;
          }

          if (!isRug) {
            // Also check non-blocking rugs only if placing another rug; for solid objects check non-solid overlap if any
            for (const obj of worldState.placedObjects.values()) {
              const tiles = getPlacedObjectFootprintTiles(
                obj.itemId ?? obj.kind,
                obj.tileX,
                obj.tileY,
                obj.rotation ?? 0
              );
              for (let t = 0; t < tiles.length; t++) {
                if (tiles[t].gx === gx && tiles[t].gy === gy) {
                  const existingFurn = obj.itemId ? getFurnitureDef(obj.itemId) : undefined;
                  if (existingFurn && !existingFurn.blocksMovement) continue; // Solid furniture stacks cleanly over rugs!
                  st.valid = false;
                  st.reason = 'Tile occupied';
                  return st;
                }
              }
            }
          }

          // Check intact living trees, bushes & rocks
          const props = getChunkPropsAt(gx, gy);
          for (let i = 0; i < props.length; i++) {
            const p = props[i];
            if (ecosystem?.getEntity(p.nodeId)?.removed) continue;
            const ns = worldState.getNodeState(p.nodeId);
            if (ns?.depleted) continue;
            if (
              p.collisionRadius > 0.16 &&
              Math.hypot(p.tileX - (gx + 0.5), p.tileY - (gy + 0.5)) < 0.78
            ) {
              st.valid = false;
              st.reason = 'Blocked by tree or rock';
              return st;
            }
          }
        }
      }
    }

    if (maxTier - minTier > 0 && (st.footprintW > 1 || st.footprintH > 1)) {
      st.valid = false;
      st.reason = 'Needs level ground';
      return st;
    }

    if (st.category === 'tile') {
      const existing = worldState.getPlacedTile(gx0, gy0);
      if (existing?.tileItemId === st.targetId) {
        st.valid = false;
        st.reason = 'Already that tile';
        return st;
      }
    }

    const baseIdx = clampTile(gy0, world.size) * world.size + clampTile(gx0, world.size);
    st.elevTier = world.elevTier[baseIdx];
    st.valid = true;
    st.reason = 'Ready to place';
    return st;
  }

  /**
   * Draw crisp isometric footprint diamond highlights beneath the dynamic object preview.
   */
  public drawFootprintOverlay(
    g: {
      clear: () => void;
      fillStyle: (c: number, a: number) => void;
      lineStyle: (w: number, c: number, a: number) => void;
      beginPath: () => void;
      moveTo: (x: number, y: number) => void;
      lineTo: (x: number, y: number) => void;
      closePath: () => void;
      fillPath: () => void;
      strokePath: () => void;
    },
    liftPx: number
  ): void {
    g.clear();
    const st = this.state;
    if (!st) return;

    const fillCol = st.valid ? 0x45e87a : 0xff5252;
    const strokeCol = st.valid ? 0xb5ffd0 : 0xffadad;

    for (let dy = 0; dy < st.footprintH; dy++) {
      for (let dx = 0; dx < st.footprintW; dx++) {
        const gx = st.tileX + dx;
        const gy = st.tileY + dy;
        const top = tileToIso(gx, gy);
        const right = tileToIso(gx + 1, gy);
        const bot = tileToIso(gx + 1, gy + 1);
        const left = tileToIso(gx, gy + 1);
        g.fillStyle(fillCol, st.category === 'tile' ? 0.16 : 0.28);
        g.beginPath();
        g.moveTo(top.x, top.y - liftPx);
        g.lineTo(right.x, right.y - liftPx);
        g.lineTo(bot.x, bot.y - liftPx);
        g.lineTo(left.x, left.y - liftPx);
        g.closePath();
        g.fillPath();

        g.lineStyle(2, strokeCol, 0.92);
        g.strokePath();
      }
    }
  }
}

const ELEV_STEP_PX = 8;

function clampTile(v: number, size: number): number {
  return Math.max(0, Math.min(size - 1, Math.floor(v)));
}
