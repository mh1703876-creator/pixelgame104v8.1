import Phaser from 'phaser';
import { WORLD_CONFIG } from '../config/worldConfig';
import { getItemDef, type TileSpec } from '../data/ItemRegistry';
import { getFurnitureDef } from '../buildings/FurnitureCatalog';
import type { TreasureRarity } from '../loot/TreasureLootSystem';
import { darken, hexToPacked, lighten, PixelBuffer } from './PixelCanvas';

const ART_SCALE = WORLD_CONFIG.ART_SCALE; // 2

function regTex(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): string {
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.addCanvas(key, canvas);
    if (tex) tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
  return key;
}

/** Draw an isometric diamond/parallelogram roof/floor face inside PixelBuffer */
function drawIsoParallelogram(
  b: PixelBuffer,
  topX: number,
  topY: number,
  uTiles: number,
  vTiles: number,
  colLight: number,
  colMid: number,
  colDark: number,
  halfW = 16,
  halfH = 8
): void {
  const minPx = Math.floor(topX - vTiles * halfW - 1);
  const maxPx = Math.ceil(topX + uTiles * halfW + 1);
  const minPy = Math.floor(topY - 1);
  const maxPy = Math.ceil(topY + (uTiles + vTiles) * halfH + 1);
  for (let py = minPy; py <= maxPy; py++) {
    for (let px = minPx; px <= maxPx; px++) {
      const dx = px - topX;
      const dy = py - topY;
      const u = (dx / halfW + dy / halfH) * 0.5;
      const v = (dy / halfH - dx / halfW) * 0.5;
      if (u >= 0 && u <= uTiles && v >= 0 && v <= vTiles) {
        const edge = u < 0.1 || v < 0.1;
        const shad = u > uTiles - 0.12 || v > vTiles - 0.12;
        b.set(px, py, edge ? colLight : shad ? colDark : colMid);
      }
    }
  }
}

/** Draw a clean extruded isometric rectangular prism (wall block) */
function drawIsoBox(
  b: PixelBuffer,
  baseCenterX: number,
  baseCenterY: number,
  uSpan: number,
  vSpan: number,
  wallHeight: number,
  topCol: number,
  leftWallCol: number,
  rightWallCol: number,
  halfW = 16,
  halfH = 8
): void {
  const cx = baseCenterX;
  const cy = baseCenterY;
  const northX = cx - (uSpan - vSpan) * halfW * 0.5;
  const northY = cy - (uSpan + vSpan) * halfH * 0.5 - wallHeight;

  for (let s = 0; s <= Math.ceil(uSpan * halfW * 2); s++) {
    const u = (s / Math.max(1, Math.ceil(uSpan * halfW * 2))) * uSpan;
    const x = Math.round(northX + (u - vSpan) * halfW);
    const yTop = Math.round(northY + (u + vSpan) * halfH);
    for (let h = 0; h < wallHeight; h++) {
      b.set(x, yTop + h, leftWallCol);
    }
  }

  for (let s = 0; s <= Math.ceil(vSpan * halfW * 2); s++) {
    const v = (s / Math.max(1, Math.ceil(vSpan * halfW * 2))) * vSpan;
    const x = Math.round(northX + (uSpan - v) * halfW);
    const yTop = Math.round(northY + (uSpan + v) * halfH);
    for (let h = 0; h < wallHeight; h++) {
      b.set(x, yTop + h, rightWallCol);
    }
  }

  drawIsoParallelogram(
    b,
    northX,
    northY,
    uSpan,
    vSpan,
    lighten(topCol, 0.16),
    topCol,
    darken(topCol, 0.16),
    halfW,
    halfH
  );
}

// ===================== 1. MAGICAL FLOATING SPAWN STRUCTURE (V8.1) =====================

export function ensureMagicalSpawnBaseTexture(scene: Phaser.Scene): string {
  const key = 'v81_spawn_sanctuary_base';
  if (scene.textures.exists(key)) return key;

  const b = new PixelBuffer(44, 34);
  const cx = 22;
  const cy = 24;
  const out = hexToPacked('#171a26');
  const stLight = hexToPacked('#a8b6cc');
  const stMid = hexToPacked('#707c94');
  const stDark = hexToPacked('#464f63');
  const runeCyan = hexToPacked('#54f0e8');
  const runeBright = hexToPacked('#c8ffff');
  const gold = hexToPacked('#f2c85c');

  // Wide lower plinth + stepped rune altar (clean 1-tile isometric diamond base)
  drawIsoBox(b, cx, cy, 0.94, 0.94, 3, stMid, stMid, stDark, 15, 7);
  drawIsoBox(b, cx, cy - 3, 0.64, 0.64, 4, stLight, stMid, stDark, 15, 7);

  // Carved glowing rune ring & corner conduit crystals
  b.fillEllipse(cx, cy - 8, 6, 3, runeCyan);
  b.fillEllipse(cx, cy - 8, 3, 1.5, runeBright);
  b.set(cx - 8, cy - 5, gold);
  b.set(cx + 8, cy - 5, gold);
  b.set(cx, cy - 2, runeCyan);
  b.set(cx, cy - 11, runeCyan);

  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

export function ensureMagicalSpawnCrystalAnimation(scene: Phaser.Scene): string {
  const animKey = 'v81_spawn_sanctuary_crystal_anim';
  if (scene.anims.exists(animKey)) return animKey;

  const out = hexToPacked('#141c2e');
  const coreLight = hexToPacked('#d6ffff');
  const coreCyan = hexToPacked('#54f0e8');
  const crystalMid = hexToPacked('#3ca6db');
  const crystalDeep = hexToPacked('#2762a6');
  const goldHi = hexToPacked('#ffe680');
  const goldMid = hexToPacked('#d99e2b');

  for (let f = 0; f < 4; f++) {
    const k = `v81_spawn_sanctuary_crystal_${f}`;
    if (!scene.textures.exists(k)) {
      const b = new PixelBuffer(36, 42);
      const cx = 18;
      const cy = 22;

      // Floating faceted crystal prism
      const facetShift = f === 1 ? 1 : f === 3 ? -1 : 0;
      for (let dy = -12; dy <= 11; dy++) {
        const half = Math.max(1, Math.round(7 - Math.abs(dy) * 0.56));
        for (let dx = -half; dx <= half; dx++) {
          const isLeft = dx < facetShift;
          const isInner = Math.abs(dx) <= Math.max(1, half - 3) && Math.abs(dy) <= 4;
          const col = isInner
            ? dy <= -1
              ? coreLight
              : coreCyan
            : isLeft
              ? coreCyan
              : dx > half - 2
                ? crystalDeep
                : crystalMid;
          b.set(cx + dx, cy + dy, col);
        }
      }

      // Orbiting golden astrolabe ring nodes rotating across frames
      const ringOffsets: Array<[number, number, number]> = [
        [-11, -3, 1],
        [-7, 3, 2],
        [0, 5, 3],
        [7, 3, 2],
        [11, -3, 1],
        [6, -7, 0],
        [-6, -7, 0],
      ];
      for (let i = 0; i < ringOffsets.length; i++) {
        const idx = (i + f * 2) % ringOffsets.length;
        const [rx, ry, bright] = ringOffsets[idx];
        b.set(cx + rx, cy + ry, bright >= 2 ? goldHi : goldMid);
        if (bright >= 2) b.set(cx + rx + 1, cy + ry, goldMid);
      }

      // Orbiting spark motes
      const moteY = f % 2 === 0 ? -15 : -14;
      b.set(cx - 8 + f * 3, cy + moteY, coreLight);
      b.set(cx + 9 - f * 3, cy + 12 - (f & 1), goldHi);

      b.addOutline(out);
      regTex(scene, k, b.toCanvas(ART_SCALE));
    }
  }

  scene.anims.create({
    key: animKey,
    frames: [
      { key: 'v81_spawn_sanctuary_crystal_0' },
      { key: 'v81_spawn_sanctuary_crystal_1' },
      { key: 'v81_spawn_sanctuary_crystal_2' },
      { key: 'v81_spawn_sanctuary_crystal_3' },
    ],
    frameRate: 4.5,
    repeat: -1,
  });

  return animKey;
}

// ===================== 1B. EXACT PLACEABLE FLOOR TILE PREVIEW TEXTURE =====================

export function ensureTilePreviewTexture(
  scene: Phaser.Scene,
  itemId: string,
  spec: TileSpec
): string {
  const key = `v81_tile_preview_${itemId}`;
  if (scene.textures.exists(key)) return key;

  const b = new PixelBuffer(32, 16);
  const base = hexToPacked(spec.baseColor);
  const acc = hexToPacked(spec.accentColor);
  const brd = hexToPacked(spec.borderColor);
  const dark = darken(base, 0.25);
  const hi = lighten(base, 0.16);
  const halfW = 16;
  const halfH = 8;

  for (let py = 0; py < 16; py++) {
    for (let px = 0; px < 32; px++) {
      const dx = px - 16 + 0.5;
      const dy = py + 0.5;
      const u = (dx / halfW + dy / halfH) * 0.5;
      const v = (dy / halfH - dx / halfW) * 0.5;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;

      const gx = Math.floor(u * 16);
      const gy = Math.floor(v * 16);
      const isEdge = u < 0.08 || u > 0.92 || v < 0.08 || v > 0.92;
      let col = base;
      if (isEdge) {
        col = brd;
      } else if (spec.pattern === 'wood') {
        col = (gy & 3) === 0 || ((gx + (gy >> 2) * 5) & 7) === 0 ? dark : (gy & 7) < 4 ? base : acc;
      } else if (spec.pattern === 'brick') {
        const off = ((gy >> 2) & 1) * 4;
        col = (gy & 3) === 0 || ((gx + off) & 7) === 0 ? acc : ((gx + gy) & 3) === 0 ? hi : base;
      } else if (spec.pattern === 'border') {
        col = ((gx >> 2) + (gy >> 2)) & 1 ? base : acc;
      } else if (spec.pattern === 'flower') {
        col = ((gx * 3 + gy * 5) & 7) === 0 ? acc : base;
      } else if (spec.pattern === 'marble') {
        col = ((gx * 2 + gy) & 7) === 0 ? brd : ((gx + gy) & 3) === 0 ? hi : base;
      } else {
        col = ((gx * 3 + gy * 5) & 7) === 0 ? dark : ((gx + gy) & 3) === 0 ? acc : base;
      }
      b.set(px, py, col);
    }
  }

  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

// ===================== 2. GATES (AUTO-CONNECTING + OPEN/CLOSED FRAMES) =====================

export function ensureGateTexture(
  scene: Phaser.Scene,
  itemId: string,
  mask: number,
  isOpen: boolean
): string {
  const m = mask & 15;
  const key = `v72_gate_${itemId}_${m}_${isOpen ? 'open' : 'closed'}`;
  if (scene.textures.exists(key)) return key;

  const def = getItemDef(itemId);
  const spec = def?.fenceSpec;
  const baseCol = hexToPacked(spec?.midColor ?? '#9e693a');
  const lightCol = lighten(baseCol, 0.22);
  const darkCol = darken(baseCol, 0.28);
  const metalCol = hexToPacked(spec?.isStone ? '#98a1b5' : '#575c69');
  const b = new PixelBuffer(34, 28);
  const out = hexToPacked('#221c20');
  const cx = 17;
  const cy = 19;

  // Determine main orientation: EW along bit (2|8), NS along bit (1|4)
  const isVerticalAxis = (m & 5) !== 0 && (m & 10) === 0;

  // Gate flanking pillars
  const p1x = isVerticalAxis ? cx - 6 : cx - 6;
  const p1y = isVerticalAxis ? cy + 3 : cy - 3;
  const p2x = isVerticalAxis ? cx + 6 : cx + 6;
  const p2y = isVerticalAxis ? cy - 3 : cy + 3;

  const drawPost = (px: number, py: number) => {
    b.fillRect(px - 1, py - 12, 3, 13, baseCol);
    b.fillRect(px - 1, py - 12, 1, 13, lightCol);
    b.fillRect(px + 1, py - 12, 1, 13, darkCol);
    b.fillRect(px - 1, py - 13, 3, 1, lightCol);
  };

  // Back post
  drawPost(p2x, p2y);

  if (isOpen) {
    // Swung open leaves folded neatly inward
    b.fillRect(p1x + 1, p1y - 10, 2, 8, lightCol);
    b.fillRect(p2x - 2, p2y - 10, 2, 8, darkCol);
  } else {
    // Closed crossbar rails spanning cleanly across the gateway
    for (const hOff of [-9, -6, -3]) {
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const rx = Math.round(p1x + (p2x - p1x) * t);
        const ry = Math.round(p1y + hOff + (p2y - p1y) * t);
        b.set(rx, ry, hOff === -6 ? metalCol : lightCol);
        b.set(rx, ry + 1, baseCol);
      }
    }
    b.fillRect(cx - 1, cy - 8, 2, 6, metalCol);
  }

  // Front post
  drawPost(p1x, p1y);

  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

// ===================== 3. INTERIOR FURNITURE (24 ITEMS x 4 ROTATIONS) =====================

export function ensureFurnitureTexture(
  scene: Phaser.Scene,
  furnitureId: string,
  rotation: 0 | 1 | 2 | 3 = 0
): string {
  const key = `v72_furn_${furnitureId}_r${rotation}`;
  if (scene.textures.exists(key)) return key;

  const def = getFurnitureDef(furnitureId);
  const w = furnitureId === 'advanced_bed' ? 38 : 28;
  const h = 30;
  const b = new PixelBuffer(w, h);
  const out = hexToPacked('#1d171c');
  const cx = Math.floor(w * 0.5);
  const cy = h - 7;

  const woodL = hexToPacked('#cf975e');
  const woodM = hexToPacked('#9e693a');
  const woodD = hexToPacked('#6b4122');
  const accent = hexToPacked(def?.accentColor ?? '#c95c4b');
  const accentL = lighten(accent, 0.25);
  const accentD = darken(accent, 0.25);
  const iron = hexToPacked('#6e7585');
  const gold = hexToPacked('#f2c244');

  if (furnitureId === 'woven_rug') {
    const r = 10;
    for (let dy = -5; dy <= 5; dy++) {
      const span = Math.round(r - Math.abs(dy) * 1.8);
      for (let dx = -span; dx <= span; dx++) {
        const isBorder = Math.abs(dx) >= span - 1 || Math.abs(dy) >= 4;
        b.set(cx + dx, cy - 2 + dy, isBorder ? gold : accent);
      }
    }
  } else if (furnitureId.endsWith('_bed')) {
    const flip = rotation === 1 || rotation === 3;
    const bx = cx - (flip ? 9 : 8);
    // Wooden frame + blanket
    b.fillRect(bx, cy - 9, 17, 7, woodM);
    b.fillRect(bx + 1, cy - 11, 15, 6, accent);
    b.fillRect(bx + 2, cy - 10, 5, 4, hexToPacked('#f4efe6')); // pillow
    b.fillRect(bx + 7, cy - 10, 8, 5, accentL);
    b.fillRect(bx, cy - 13, 3, 9, woodD); // headboard
    if (furnitureId === 'advanced_bed') {
      b.fillRect(bx, cy - 22, 2, 16, gold);
      b.fillRect(bx + 15, cy - 22, 2, 16, gold);
      b.fillRect(bx, cy - 22, 17, 3, accentD);
    }
  } else if (furnitureId === 'small_chest' || furnitureId === 'large_chest') {
    const cw = furnitureId === 'large_chest' ? 16 : 13;
    const x0 = cx - Math.floor(cw * 0.5);
    b.fillRect(x0, cy - 11, cw, 9, woodM);
    b.fillRect(x0, cy - 13, cw, 4, woodL);
    b.fillRect(x0 + 1, cy - 11, cw - 2, 1, woodD);
    // Vertical iron/copper bands
    b.fillRect(x0 + 2, cy - 13, 2, 11, iron);
    b.fillRect(x0 + cw - 4, cy - 13, 2, 11, iron);
    // Clasp lock
    b.fillRect(cx - 1, cy - 10, 3, 3, gold);
  } else if (furnitureId === 'wardrobe' || furnitureId === 'storage_cabinet' || furnitureId === 'bookshelf') {
    b.fillRect(cx - 8, cy - 20, 16, 19, woodM);
    b.fillRect(cx - 7, cy - 19, 14, 17, woodD);
    if (furnitureId === 'bookshelf') {
      // Colorful books on 3 shelves
      const bookCols = ['#d9483b', '#4ba3e3', '#6bc954', '#f2bd35', '#b56eff'];
      for (let sy = 0; sy < 3; sy++) {
        const y = cy - 17 + sy * 5;
        b.fillRect(cx - 6, y + 3, 12, 1, woodL);
        for (let bx = 0; bx < 5; bx++) {
          b.setHex(cx - 5 + bx * 2, y, bookCols[(bx + sy) % bookCols.length]);
          b.setHex(cx - 5 + bx * 2, y + 1, bookCols[(bx + sy) % bookCols.length]);
          b.setHex(cx - 5 + bx * 2, y + 2, bookCols[(bx + sy) % bookCols.length]);
        }
      }
    } else {
      b.fillRect(cx - 7, cy - 18, 6, 15, accent);
      b.fillRect(cx + 1, cy - 18, 6, 15, accentD);
      b.set(cx - 2, cy - 11, gold);
      b.set(cx + 2, cy - 11, gold);
    }
  } else if (furnitureId === 'wooden_table' || furnitureId === 'interior_workbench' || furnitureId === 'crafting_desk') {
    b.fillRect(cx - 8, cy - 11, 16, 5, woodL);
    b.fillRect(cx - 7, cy - 6, 2, 6, woodD);
    b.fillRect(cx + 5, cy - 6, 2, 6, woodD);
    b.fillRect(cx - 4, cy - 6, 2, 4, woodD);
    if (furnitureId === 'interior_workbench') {
      b.fillRect(cx - 5, cy - 12, 4, 2, iron);
      b.setHex(cx + 3, cy - 12, '#e8e8f0');
    } else if (furnitureId === 'crafting_desk') {
      b.fillRect(cx - 4, cy - 12, 6, 3, hexToPacked('#8cc8ff'));
      b.setHex(cx + 4, cy - 13, '#ffe378');
    }
  } else if (furnitureId === 'wooden_chair' || furnitureId === 'oak_stool' || furnitureId === 'padded_bench') {
    const bw = furnitureId === 'padded_bench' ? 16 : 10;
    const x0 = cx - Math.floor(bw * 0.5);
    b.fillRect(x0, cy - 7, bw, 3, furnitureId === 'padded_bench' ? accent : woodL);
    b.fillRect(x0 + 1, cy - 4, 2, 4, woodD);
    b.fillRect(x0 + bw - 3, cy - 4, 2, 4, woodD);
    if (furnitureId === 'wooden_chair') {
      b.fillRect(x0, cy - 15, bw, 8, woodM);
      b.fillRect(x0 + 1, cy - 14, bw - 2, 4, woodL);
    }
  } else if (furnitureId === 'tool_rack' || furnitureId === 'equipment_rack') {
    b.fillRect(cx - 8, cy - 18, 2, 18, woodD);
    b.fillRect(cx + 6, cy - 18, 2, 18, woodD);
    b.fillRect(cx - 8, cy - 16, 16, 2, woodL);
    // Hanging tools
    b.fillRect(cx - 4, cy - 14, 1, 9, woodM);
    b.fillRect(cx - 5, cy - 14, 3, 2, iron);
    b.fillRect(cx + 1, cy - 14, 1, 9, woodM);
    b.fillRect(cx, cy - 14, 4, 2, gold);
    if (furnitureId === 'equipment_rack') {
      b.fillRect(cx + 4, cy - 13, 2, 7, hexToPacked('#5c82b8'));
    }
  } else if (furnitureId === 'potted_plant') {
    b.fillRect(cx - 4, cy - 7, 8, 7, hexToPacked('#c4683b'));
    b.fillRect(cx - 5, cy - 8, 10, 2, hexToPacked('#d97d4c'));
    b.fillCircle(cx, cy - 12, 4.5, hexToPacked('#48ab4e'));
    b.fillCircle(cx - 3, cy - 11, 3.0, hexToPacked('#6ed45e'));
    b.fillCircle(cx + 3, cy - 11, 3.0, hexToPacked('#3a873d'));
  } else if (furnitureId === 'wall_tapestry') {
    b.fillRect(cx - 1, cy - 20, 2, 20, woodD);
    b.fillRect(cx - 7, cy - 19, 14, 2, gold);
    b.fillRect(cx - 6, cy - 17, 12, 11, accent);
    b.fillCircle(cx, cy - 12, 2.5, gold);
  } else if (def?.category === 'lighting') {
    const glow = accentL;
    if (furnitureId === 'floor_lamp') {
      b.fillRect(cx - 3, cy - 2, 6, 2, woodD);
      b.fillRect(cx - 1, cy - 15, 2, 13, woodM);
      b.fillRect(cx - 4, cy - 21, 8, 6, glow);
      b.fillRect(cx - 3, cy - 22, 6, 1, woodL);
    } else if (furnitureId === 'floating_orb') {
      b.fillRect(cx - 3, cy - 3, 6, 3, iron);
      b.fillCircle(cx, cy - 14, 5, accent);
      b.fillCircle(cx - 1, cy - 15, 2.5, hexToPacked('#ffffff'));
    } else if (furnitureId === 'magical_crystal') {
      b.fillRect(cx - 4, cy - 4, 8, 4, iron);
      b.fillRect(cx - 2, cy - 16, 4, 12, accent);
      b.fillRect(cx - 1, cy - 19, 2, 3, glow);
      b.setHex(cx, cy - 14, '#ffffff');
    } else {
      b.fillRect(cx - 3, cy - 10, 6, 10, iron);
      b.fillRect(cx - 4, cy - 19, 8, 9, glow);
      b.fillCircle(cx, cy - 15, 2.5, hexToPacked('#ffffff'));
    }
  } else {
    b.fillRect(cx - 6, cy - 10, 12, 10, woodM);
  }

  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

// ===================== 4. LANDMARK CENTERPIECES (18 DISTINCT STRUCTURES) =====================

export function ensureLandmarkTexture(scene: Phaser.Scene, kind: string): string {
  const key = `v72_lm_${kind}`;
  if (scene.textures.exists(key)) return key;

  const b = new PixelBuffer(68, 68);
  const cx = 34;
  const cy = 54;
  const out = hexToPacked('#1b171f');
  const stL = hexToPacked('#b5bcc9');
  const stM = hexToPacked('#828999');
  const stD = hexToPacked('#545a69');
  const woodL = hexToPacked('#c48a54');
  const woodM = hexToPacked('#8f5932');
  const gold = hexToPacked('#f5c542');
  const moss = hexToPacked('#4ea854');

  if (kind === 'ancient_temple') {
    drawIsoBox(b, cx, cy, 2.0, 2.0, 8, hexToPacked('#dec078'), hexToPacked('#c9a353'), hexToPacked('#8f6e2d'), 14, 7);
    drawIsoBox(b, cx, cy - 12, 1.4, 1.4, 8, hexToPacked('#ecd48c'), hexToPacked('#d4ae5b'), hexToPacked('#9c7932'), 14, 7);
    drawIsoBox(b, cx, cy - 23, 0.8, 0.8, 8, gold, hexToPacked('#ebba38'), hexToPacked('#b5821f'), 14, 7);
    b.fillCircle(cx, cy - 35, 3, hexToPacked('#ffea78'));
  } else if (kind === 'old_castle' || kind === 'ruined_fortress') {
    drawIsoBox(b, cx, cy, 1.8, 1.8, 14, stL, stM, stD, 14, 7);
    // Corner turrets + crenelations
    b.fillRect(cx - 16, cy - 28, 7, 22, stM);
    b.fillRect(cx + 9, cy - 28, 7, 22, stD);
    b.fillRect(cx - 4, cy - 34, 8, 22, kind === 'old_castle' ? stL : stM);
    b.fillRect(cx - 17, cy - 30, 9, 3, kind === 'old_castle' ? hexToPacked('#3b628c') : stD);
    b.fillRect(cx + 8, cy - 30, 9, 3, kind === 'old_castle' ? hexToPacked('#2b4a6b') : stD);
    // Portcullis arch
    b.fillRect(cx - 3, cy - 8, 6, 8, hexToPacked('#262229'));
  } else if (kind === 'watchtower') {
    drawIsoBox(b, cx, cy, 1.1, 1.1, 26, stL, stM, stD, 14, 7);
    b.fillRect(cx - 10, cy - 36, 20, 4, woodM);
    b.fillRect(cx - 11, cy - 39, 4, 3, stL);
    b.fillRect(cx - 2, cy - 39, 4, 3, stL);
    b.fillRect(cx + 7, cy - 39, 4, 3, stL);
    b.fillRect(cx - 2, cy - 26, 4, 5, hexToPacked('#ffe080'));
  } else if (kind === 'magical_tower') {
    drawIsoBox(b, cx, cy, 1.2, 1.2, 24, hexToPacked('#786399'), hexToPacked('#584578'), hexToPacked('#3b2c54'), 14, 7);
    for (let y = 8; y <= 26; y++) {
      const span = Math.round((y - 8) * 0.65);
      b.fillRect(cx - span, y, span * 2 + 1, 1, hexToPacked('#6e3cc9'));
    }
    b.fillCircle(cx, 5, 3.5, hexToPacked('#d994ff'));
  } else if (kind === 'ancient_library') {
    drawIsoBox(b, cx, cy, 1.7, 1.7, 15, hexToPacked('#e8e2d8'), hexToPacked('#cfc6b8'), hexToPacked('#9e9587'), 14, 7);
    b.fillEllipse(cx, cy - 26, 13, 9, hexToPacked('#487eb5'));
    b.fillEllipse(cx - 2, cy - 28, 7, 4, hexToPacked('#7bb8eb'));
  } else if (kind === 'abandoned_mine' || kind === 'crystal_cave_entrance') {
    // Faceted rock cliff face + timber tunnel frame
    b.fillEllipse(cx, cy - 16, 20, 16, stM);
    b.fillEllipse(cx - 4, cy - 20, 14, 11, stL);
    b.fillRect(cx - 8, cy - 18, 16, 18, woodM);
    b.fillRect(cx - 6, cy - 16, 12, 16, hexToPacked('#17141f'));
    // Rails / glowing crystal gems
    b.fillRect(cx - 3, cy - 2, 1, 8, hexToPacked('#8c96a8'));
    b.fillRect(cx + 2, cy - 2, 1, 8, hexToPacked('#8c96a8'));
    const gemCol = kind === 'crystal_cave_entrance' ? hexToPacked('#5ef2ff') : hexToPacked('#ffd447');
    b.fillRect(cx - 10, cy - 12, 3, 7, gemCol);
    b.fillRect(cx + 7, cy - 14, 3, 8, gemCol);
  } else if (kind === 'volcanic_shrine') {
    const bas = hexToPacked('#2d2730');
    drawIsoBox(b, cx, cy, 1.5, 1.5, 6, hexToPacked('#4a3f4d'), bas, hexToPacked('#1a151c'), 14, 7);
    b.fillRect(cx - 4, cy - 28, 8, 20, bas);
    b.fillRect(cx - 1, cy - 24, 2, 10, hexToPacked('#ff6e3b'));
    b.fillCircle(cx, cy - 30, 3, hexToPacked('#ff9c42'));
  } else if (kind === 'ancient_monument') {
    drawIsoBox(b, cx, cy, 1.2, 1.2, 4, stL, stM, stD, 14, 7);
    b.fillRect(cx - 4, cy - 36, 8, 30, stM);
    b.fillRect(cx - 3, cy - 40, 6, 4, stL);
    b.fillRect(cx - 1, cy - 26, 2, 10, hexToPacked('#66eaff'));
  } else if (kind === 'forgotten_graveyard') {
    b.fillRect(cx - 14, cy - 14, 7, 12, stM);
    b.fillRect(cx - 1, cy - 20, 8, 16, stL);
    b.fillRect(cx + 10, cy - 12, 6, 10, stD);
    b.fillRect(cx - 3, cy - 16, 4, 2, hexToPacked('#80c2ff'));
  } else if (kind === 'hidden_treasure_camp') {
    drawIsoParallelogram(b, cx, cy - 10, 1.4, 1.4, woodL, woodM, woodM, 14, 7);
    // Canvas peaked tent
    for (let y = 0; y < 16; y++) {
      const span = Math.round(y * 0.75);
      b.fillRect(cx - span, cy - 24 + y, span * 2 + 1, 1, y < 8 ? hexToPacked('#e8b25d') : hexToPacked('#c78938'));
    }
    b.fillCircle(cx + 11, cy - 6, 3, hexToPacked('#ff9c38'));
  } else {
    // Ruins, Desert Ruins, Abandoned Village/Farm, Shrines & Forest Sanctuary
    const isDesert = kind === 'desert_ruins';
    const isWood = kind === 'abandoned_village' || kind === 'abandoned_farm';
    const colM = isDesert ? hexToPacked('#d9b673') : isWood ? woodM : stM;
    const colL = isDesert ? hexToPacked('#f2d699') : isWood ? woodL : stL;
    const colD = isDesert ? hexToPacked('#9e7c44') : isWood ? hexToPacked('#59351e') : stD;
    drawIsoBox(b, cx, cy, 1.6, 1.6, 5, colL, colM, colD, 14, 7);
    b.fillRect(cx - 11, cy - 24, 5, 17, colL);
    b.fillRect(cx + 6, cy - 20, 5, 13, colM);
    b.fillRect(cx - 12, cy - 26, 24, 3, colD);
    b.setHex(cx - 8, cy - 18, '#55b85c');
    b.setHex(cx + 7, cy - 12, '#55b85c');
    if (kind === 'forgotten_shrine' || kind === 'forest_sanctuary') {
      b.fillCircle(cx, cy - 15, 3, moss);
      b.fillCircle(cx, cy - 19, 2.5, hexToPacked('#66ffdc'));
    }
  }

  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}

// ===================== 5. 6 RARITY TREASURE CHESTS (CLOSED + OPEN) =====================

export function ensureTreasureChestTexture(
  scene: Phaser.Scene,
  rarity: TreasureRarity,
  isOpen: boolean
): string {
  const key = `v72_chest_${rarity}_${isOpen ? 'open' : 'closed'}`;
  if (scene.textures.exists(key)) return key;

  const palettes: Record<
    TreasureRarity,
    { body: string; bodyD: string; trim: string; trimHi: string; gem: string }
  > = {
    normal: { body: '#9c623a', bodyD: '#693d1f', trim: '#666f80', trimHi: '#a3adc2', gem: '#cbd5e1' },
    uncommon: { body: '#4a7a4f', bodyD: '#2c4f31', trim: '#c78942', trimHi: '#f2ba6b', gem: '#6bf288' },
    rare: { body: '#366094', bodyD: '#1f3b61', trim: '#b8c9e0', trimHi: '#eef6ff', gem: '#4dc9ff' },
    epic: { body: '#63388c', bodyD: '#3d1e5c', trim: '#e6b23e', trimHi: '#ffe88c', gem: '#e078ff' },
    legendary: { body: '#8c2824', bodyD: '#571412', trim: '#f5b833', trimHi: '#fff3a1', gem: '#ff5252' },
    treasure: { body: '#b87424', bodyD: '#73420e', trim: '#ffd942', trimHi: '#ffffff', gem: '#54f0ff' },
  };

  const p = palettes[rarity] ?? palettes.normal;
  const b = new PixelBuffer(26, 24);
  const cx = 13;
  const cy = 18;
  const body = hexToPacked(p.body);
  const bodyD = hexToPacked(p.bodyD);
  const trim = hexToPacked(p.trim);
  const trimHi = hexToPacked(p.trimHi);
  const gem = hexToPacked(p.gem);
  const out = hexToPacked('#1a141c');

  // Base chest box
  b.fillRect(cx - 7, cy - 8, 14, 8, body);
  b.fillRect(cx + 2, cy - 8, 5, 8, bodyD);
  b.fillRect(cx - 7, cy - 8, 2, 8, trim);
  b.fillRect(cx + 5, cy - 8, 2, 8, trim);
  b.fillRect(cx - 7, cy - 2, 14, 1, trim);

  if (isOpen) {
    // Dark hollow + gleaming treasure glint inside + tilted lid behind
    b.fillRect(cx - 5, cy - 9, 10, 3, hexToPacked('#24181e'));
    b.fillRect(cx - 7, cy - 15, 14, 5, bodyD);
    b.fillRect(cx - 7, cy - 15, 14, 1, trimHi);
    b.set(cx - 2, cy - 8, gem);
    b.set(cx + 1, cy - 8, trimHi);
  } else {
    // Vaulted closed chest lid
    b.fillRect(cx - 8, cy - 13, 16, 5, body);
    b.fillRect(cx - 7, cy - 14, 14, 2, lighten(body, 0.16));
    b.fillRect(cx - 8, cy - 13, 2, 5, trimHi);
    b.fillRect(cx + 6, cy - 13, 2, 5, trim);
    b.fillRect(cx - 8, cy - 9, 16, 1, trim);
    // Center clasp & rarity gem!
    b.fillRect(cx - 2, cy - 10, 4, 4, trimHi);
    b.fillRect(cx - 1, cy - 9, 2, 2, gem);
    if (rarity === 'legendary' || rarity === 'treasure') {
      b.set(cx - 5, cy - 13, gem);
      b.set(cx + 4, cy - 13, gem);
    }
  }

  b.addOutline(out);
  regTex(scene, key, b.toCanvas(ART_SCALE));
  return key;
}
