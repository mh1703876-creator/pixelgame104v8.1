import React, { useState } from 'react';
import { getItemIconUrl } from '../game/assets/ItemIconBuilder';
import { getItemDef } from '../game/data/ItemRegistry';
import type { LightCustomizerTarget } from '../game/engine/EightScene';
import {
  MAGICAL_LIGHT_PALETTES,
  type MagicalLightAnimation,
  type MagicalLightConfig,
} from '../game/lighting/MagicalLightSystem';
import type {
  InventorySlot,
  PlayerInventorySnapshot,
} from '../game/systems/InventorySystem';
import { PixelCloseIcon, PixelCraftIcon, PixelFlameIcon } from './PixelIcons';

// --- 1. OUTDOOR TOOL & EQUIPMENT RACK MODAL ---

export const ToolRackModal: React.FC<{
  objId: string;
  title: string;
  slots: InventorySlot[];
  inventory: PlayerInventorySnapshot;
  onDepositFromBag: (objId: string, bagSlotIdx: number) => void;
  onWithdrawToBag: (objId: string, rackSlotIdx: number) => void;
  onEquipSwapMainHand: (objId: string, rackSlotIdx: number) => void;
  onPickUpRack: (objId: string) => void;
  onClose: () => void;
}> = ({
  objId,
  title,
  slots,
  inventory,
  onDepositFromBag,
  onWithdrawToBag,
  onEquipSwapMainHand,
  onPickUpRack,
  onClose,
}) => {
  const bagTools = inventory.slots
    .map((slot, idx) => ({ slot, idx, def: slot ? getItemDef(slot.itemId) : undefined }))
    .filter(
      (entry) =>
        entry.slot &&
        entry.def &&
        (entry.def.toolType ||
          entry.def.category === 'tool' ||
          entry.def.subCategory === 'tools' ||
          entry.def.subCategory === 'farming_equipment')
    );

  const mainHandDef = inventory.equipment.mainHand
    ? getItemDef(inventory.equipment.mainHand.itemId)
    : undefined;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/76 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[480px] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PixelCraftIcon className="w-4 h-4 text-[#84dc62] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[12px] tracking-wider text-[#f4efe1] truncate">{title}</h2>
              <p className="font-data text-[10px] text-[#b8aa95]">
                Main Hand:{' '}
                <span className="text-[#e6be53]">
                  {mainHandDef?.name ?? 'Empty Hand'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="pixel-scroll p-3 space-y-3">
          <div>
            <div className="text-[10px] text-[#e6be53] mb-1.5">
              Mounted Tools ({slots.filter((s) => s !== null).length}/{slots.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {slots.map((slot, idx) => {
                if (!slot) {
                  return (
                    <div
                      key={idx}
                      className="bg-[#16120f] border border-[#2b231d] px-2.5 py-2 font-data text-[10px] text-[#6d6255]"
                    >
                      Empty Hook #{idx + 1}
                    </div>
                  );
                }
                const def = getItemDef(slot.itemId);
                return (
                  <div
                    key={idx}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2 flex items-center gap-2"
                  >
                    <img
                      src={getItemIconUrl(slot.itemId)}
                      alt={def?.name ?? slot.itemId}
                      className="w-7 h-7 pixelated shrink-0"
                    />
                    <span className="font-data text-[10px] text-[#f4efe1] truncate flex-1">
                      {def?.name ?? slot.itemId}
                    </span>
                    <button
                      type="button"
                      onClick={() => onEquipSwapMainHand(objId, idx)}
                      className="pixel-btn pixel-btn-accent px-2 py-1 text-[9px]"
                    >
                      Equip
                    </button>
                    <button
                      type="button"
                      onClick={() => onWithdrawToBag(objId, idx)}
                      className="pixel-btn px-2 py-1 text-[9px]"
                    >
                      Bag
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-[10px] text-[#b8aa95] mb-1.5">Tools in Your Bag</div>
            {bagTools.length === 0 ? (
              <div className="font-data text-[10px] text-[#8d7e6c] bg-[#16120f] border border-[#2b231d] p-2">
                No tools or farming gear in your bag right now.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {bagTools.map(({ slot, idx, def }) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onDepositFromBag(objId, idx)}
                    className="pixel-btn p-2 flex items-center gap-2 text-left"
                  >
                    <img
                      src={getItemIconUrl(slot!.itemId)}
                      alt={def?.name ?? slot!.itemId}
                      className="w-6 h-6 pixelated shrink-0"
                    />
                    <span className="font-data text-[10px] text-[#f4efe1] truncate flex-1">
                      {def?.name ?? slot!.itemId}
                    </span>
                    <span className="font-data text-[9px] text-[#84dc62]">Hang</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-3 py-2 border-t-2 border-[#120f0d] bg-[#221c18] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onPickUpRack(objId)}
            className="pixel-btn min-h-[36px] px-3 text-[10px] text-[#e6be53]"
          >
            Pick Up Rack
          </button>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn min-h-[36px] px-3 text-[10px]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

// --- 2. MAGICAL & STANDARD LIGHT CUSTOMIZER MODAL ---

const ANIMATIONS: ReadonlyArray<{ id: MagicalLightAnimation; label: string }> = [
  { id: 'static', label: 'Steady' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'flicker', label: 'Flicker' },
  { id: 'float', label: 'Float' },
];

export const LightCustomizerModal: React.FC<{
  target: LightCustomizerTarget;
  onChange: (target: LightCustomizerTarget, next: MagicalLightConfig) => void;
  onBindRespawn?: () => void;
  onPickUp?: () => void;
  onClose: () => void;
}> = ({ target, onChange, onBindRespawn, onPickUp, onClose }) => {
  const [cfg, setCfg] = useState<MagicalLightConfig>({ ...target.config });

  const commit = (patch: Partial<MagicalLightConfig>) => {
    const next: MagicalLightConfig = { ...cfg, ...patch };
    setCfg(next);
    onChange(target, next);
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/76 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[420px] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Customize ${target.label}`}
      >
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PixelFlameIcon className="w-4 h-4 text-[#ffbf5e] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[12px] tracking-wider text-[#f4efe1] truncate">
                {target.label}
              </h2>
              <p className="font-data text-[10px] text-[#b8aa95]">
                {target.scope === 'magical_spawn'
                  ? 'World Spawn Sanctuary · Beacon Studio'
                  : 'Light Studio · Live World Preview'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close light customizer"
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="pixel-scroll p-3 space-y-3">
          {/* Power Switch */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className="w-5 h-5 border border-[#0b0907]"
                style={{
                  backgroundColor: cfg.enabled ? cfg.colorHex : '#2a2623',
                  boxShadow: cfg.enabled ? `0 0 10px ${cfg.colorHex}` : 'none',
                }}
              />
              <span className="font-data text-[11px] text-[#f4efe1]">
                Light Status: {cfg.enabled ? 'On' : 'Off'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => commit({ enabled: !cfg.enabled })}
              className={`min-h-[34px] px-3 text-[10px] ${
                cfg.enabled ? 'pixel-btn pixel-btn-accent' : 'pixel-btn'
              }`}
            >
              {cfg.enabled ? 'Turn Off' : 'Turn On'}
            </button>
          </div>

          {/* Color Palette Swatches + Native Picker */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-[#e6be53]">Light Color</span>
              <label className="flex items-center gap-1.5 font-data text-[10px] text-[#d6cab5] cursor-pointer">
                <span>Custom</span>
                <input
                  type="color"
                  value={cfg.colorHex}
                  onChange={(e) => commit({ colorHex: e.target.value })}
                  className="w-7 h-6 bg-transparent border border-[#4a3d31] cursor-pointer"
                />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {MAGICAL_LIGHT_PALETTES.map((p) => {
                const active = cfg.colorHex.toLowerCase() === p.hex.toLowerCase();
                return (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => commit({ colorHex: p.hex })}
                    className={`pixel-btn p-1.5 flex items-center gap-1.5 text-left ${
                      active ? 'pixel-slot-selected' : ''
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 border border-[#0b0907] shrink-0"
                      style={{ backgroundColor: p.hex }}
                    />
                    <span className="font-data text-[9px] text-[#f4efe1] truncate">
                      {p.label.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Radius & Brightness Sliders */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-2.5">
            <label className="block space-y-1">
              <div className="flex justify-between font-data text-[10px]">
                <span className="text-[#e6dcc8]">Light Radius</span>
                <span className="text-[#84dc62]">{cfg.radiusTiles.toFixed(1)} tiles</span>
              </div>
              <input
                type="range"
                min={3}
                max={12}
                step={0.5}
                value={cfg.radiusTiles}
                onChange={(e) => commit({ radiusTiles: Number(e.target.value) })}
                className="w-full accent-[#84dc62]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between font-data text-[10px]">
                <span className="text-[#e6dcc8]">Brightness</span>
                <span className="text-[#e6be53]">{Math.round(cfg.brightness * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.35}
                max={1.35}
                step={0.05}
                value={cfg.brightness}
                onChange={(e) => commit({ brightness: Number(e.target.value) })}
                className="w-full accent-[#e6be53]"
              />
            </label>
          </div>

          {/* Animation Style */}
          <div className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 space-y-1.5">
            <div className="text-[10px] text-[#e6be53]">Animation Style</div>
            <div className="grid grid-cols-4 gap-1.5">
              {ANIMATIONS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => commit({ animation: a.id })}
                  className={`pixel-btn min-h-[34px] text-[10px] ${
                    cfg.animation === a.id ? 'pixel-btn-accent' : ''
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          {target.scope === 'magical_spawn' && onBindRespawn && (
            <button
              type="button"
              onClick={onBindRespawn}
              className="pixel-btn pixel-btn-warm w-full min-h-[38px] text-[10px]"
            >
              Bind Respawn Here
            </button>
          )}
        </div>

        <div className="px-3 py-2 border-t-2 border-[#120f0d] bg-[#221c18] flex items-center justify-between gap-2">
          {onPickUp ? (
            <button
              type="button"
              onClick={onPickUp}
              className="pixel-btn min-h-[36px] px-3 text-[10px] text-[#e6be53]"
            >
              Pick Up Light
            </button>
          ) : (
            <span className="font-data text-[10px] text-[#9e917d]">Changes saved automatically</span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn pixel-btn-accent min-h-[36px] px-3.5 text-[10px]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
