import React, { useMemo, useState } from 'react';
import { getItemIconUrl } from '../game/assets/ItemIconBuilder';
import {
  FURNITURE_CATALOG,
  FURNITURE_CATEGORY_META,
  type FurnitureCategory,
} from '../game/buildings/FurnitureCatalog';
import { getAllItems, getItemDef, isPlaceableWorkstationItem } from '../game/data/ItemRegistry';
import { getRecipeDef } from '../game/data/RecipeRegistry';
import {
  countItemInSlots,
  type PlayerInventorySnapshot,
} from '../game/systems/InventorySystem';
import {
  PixelCloseIcon,
  PixelCraftIcon,
} from './PixelIcons';

type CatalogTab = 'furniture' | 'stations' | 'fences_gates' | 'floor_tiles';

function getFloorTileCatalogCost(tileItemId: string): Array<{ itemId: string; quantity: number }> {
  const recipe = getRecipeDef(`craft_${tileItemId}`) ?? getRecipeDef(tileItemId);
  if (recipe && recipe.ingredients.length > 0) {
    return recipe.ingredients.map((i) => ({
      itemId: i.itemId,
      quantity: Math.max(1, Math.ceil(i.quantity / Math.max(1, recipe.outputQuantity))),
    }));
  }
  const spec = getItemDef(tileItemId)?.tileSpec;
  if (spec?.pattern === 'wood') return [{ itemId: 'plank', quantity: 1 }];
  if (
    spec?.pattern === 'brick' ||
    spec?.pattern === 'stone' ||
    spec?.pattern === 'cobble' ||
    spec?.pattern === 'marble'
  ) {
    return [{ itemId: 'stone', quantity: 1 }];
  }
  return [{ itemId: 'dirt', quantity: 1 }];
}

export const BuildingCatalogModal: React.FC<{
  inventory: PlayerInventorySnapshot;
  onPlaceFurniture: (furnitureId: string) => void;
  onPlaceTile: (tileItemId: string) => void;
  onPlaceInventoryItem: (itemId: string) => void;
  onClose: () => void;
}> = ({
  inventory,
  onPlaceFurniture,
  onPlaceTile,
  onPlaceInventoryItem,
  onClose,
}) => {
  const [tab, setTab] = useState<CatalogTab>('furniture');
  const [fCat, setFCat] = useState<'all' | FurnitureCategory>('all');
  const [query, setQuery] = useState('');

  const allItems = useMemo(() => getAllItems(), []);
  const furnitureIds = useMemo(
    () => new Set(FURNITURE_CATALOG.map((f) => f.id)),
    []
  );

  const stationItems = useMemo(
    () =>
      allItems.filter(
        (it) =>
          isPlaceableWorkstationItem(it.id) &&
          !furnitureIds.has(it.id) &&
          it.workstationKind !== 'fence' &&
          it.workstationKind !== 'gate'
      ),
    [allItems, furnitureIds]
  );

  const fenceGateItems = useMemo(
    () =>
      allItems.filter(
        (it) => it.workstationKind === 'fence' || it.workstationKind === 'gate'
      ),
    [allItems]
  );

  const floorTileItems = useMemo(
    () => allItems.filter((it) => Boolean(it.tileSpec)),
    [allItems]
  );

  const normQ = query.trim().toLowerCase();

  const filteredFurniture = FURNITURE_CATALOG.filter((f) => {
    if (fCat !== 'all' && f.category !== fCat) return false;
    if (normQ) {
      return (
        f.name.toLowerCase().includes(normQ) ||
        f.description.toLowerCase().includes(normQ)
      );
    }
    return true;
  });

  const filteredStations = stationItems.filter(
    (it) =>
      !normQ ||
      it.name.toLowerCase().includes(normQ) ||
      it.description.toLowerCase().includes(normQ)
  );

  const filteredFences = fenceGateItems.filter(
    (it) =>
      !normQ ||
      it.name.toLowerCase().includes(normQ) ||
      it.description.toLowerCase().includes(normQ)
  );

  const filteredTiles = floorTileItems.filter(
    (it) =>
      !normQ ||
      it.name.toLowerCase().includes(normQ) ||
      it.description.toLowerCase().includes(normQ)
  );

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#0e0c0a]/76 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="pixel-panel w-full max-w-[600px] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Outdoor Camp and Construction Catalog"
      >
        {/* Header */}
        <div className="px-3.5 py-2.5 border-b-2 border-[#120f0d] bg-[#2e2620] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PixelCraftIcon className="w-4 h-4 text-[#e6be53] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[12px] sm:text-[13px] tracking-wider text-[#f4efe1] truncate">
                Outdoor Camp &amp; Construction
              </h2>
              <p className="font-data text-[10px] text-[#b8aa95] truncate">
                Preview any object directly outdoors — resources deduct only on confirm · R rotates
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camp build catalog"
            className="pixel-btn w-9 h-9 flex items-center justify-center shrink-0"
          >
            <PixelCloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Main Section Tabs + Search */}
        <div className="px-3 pt-2.5 pb-2 bg-[#231d18] border-b-2 border-[#120f0d] space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'furniture', label: `Furniture (${FURNITURE_CATALOG.length})` },
                { id: 'stations', label: `Stations (${stationItems.length})` },
                { id: 'fences_gates', label: 'Fences & Gates' },
                { id: 'floor_tiles', label: 'Floor Tiles' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`pixel-btn min-h-[34px] px-2.5 text-[10px] ${
                  tab === t.id ? 'pixel-btn-accent' : ''
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search beds, chests, lights, workstations, gates, or tiles..."
            className="w-full px-2.5 py-1.5 bg-[#120f0d] border border-[#3d332a] font-data text-[11px] text-[#f4efe1] placeholder:text-[#7c6f5e] focus:outline-none focus:border-[#84dc62]"
          />

          {tab === 'furniture' && (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setFCat('all')}
                className={`pixel-btn px-2 py-1 text-[9px] ${
                  fCat === 'all' ? 'pixel-btn-warm' : ''
                }`}
              >
                All
              </button>
              {FURNITURE_CATEGORY_META.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFCat(c.id)}
                  className={`pixel-btn px-2 py-1 text-[9px] ${
                    fCat === c.id ? 'pixel-btn-warm' : ''
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Content List */}
        <div className="pixel-scroll p-3 space-y-2">
          {tab === 'furniture' && (
            <>
              {filteredFurniture.map((f) => {
                const canAfford = f.cost.every(
                  (c) => countItemInSlots(inventory.slots, c.itemId) >= c.quantity
                );
                const ownedBag = countItemInSlots(inventory.slots, f.id);

                return (
                  <div
                    key={f.id}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
                  >
                    <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center">
                      <img
                        src={getItemIconUrl(f.id)}
                        alt={f.name}
                        className="w-7 h-7 pixelated"
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-[#f4efe1]">{f.name}</span>
                        <span className="font-data text-[9px] px-1 bg-[#29221b] text-[#d6cab5] border border-[#45392e]">
                          {f.sizeW}×{f.sizeH}
                        </span>
                        <span className="font-data text-[9px] px-1 bg-[#1e2d1e] text-[#84dc62] border border-[#325732]">
                          Outdoor
                        </span>
                        {f.storageSlots ? (
                          <span className="font-data text-[9px] px-1 bg-[#2b2218] text-[#f0cf7b] border border-[#54412c]">
                            {f.storageSlots} {f.fnKind === 'tool_rack' ? 'Hooks' : 'Slots'}
                          </span>
                        ) : null}
                        {ownedBag > 0 && (
                          <span className="font-data text-[9px] px-1 bg-[#1e3136] text-[#7ed9f5] border border-[#325963]">
                            In Bag ×{ownedBag}
                          </span>
                        )}
                      </div>

                      <p className="font-data text-[10px] text-[#a99b86] leading-snug">
                        {f.description}
                      </p>

                      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 pt-0.5">
                        {f.cost.map((c) => {
                          const have = countItemInSlots(inventory.slots, c.itemId);
                          const def = getItemDef(c.itemId);
                          return (
                            <span
                              key={c.itemId}
                              className={`font-data text-[10px] ${
                                have >= c.quantity ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                              }`}
                            >
                              {def?.name ?? c.itemId} {have}/{c.quantity}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1 shrink-0">
                      {ownedBag > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPlaceInventoryItem(f.id);
                          }}
                          className="pixel-btn pixel-btn-warm min-h-[34px] px-2.5 text-[9px]"
                        >
                          Use Bag
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => {
                          onClose();
                          onPlaceFurniture(f.id);
                        }}
                        className={`min-h-[36px] px-3 text-[10px] ${
                          canAfford
                            ? 'pixel-btn pixel-btn-accent'
                            : 'pixel-btn opacity-40 cursor-not-allowed'
                        }`}
                      >
                        Build
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'stations' && (
            <>
              <div className="bg-[#18211b] border border-[#2f4a37] px-2.5 py-1.5 font-data text-[10px] text-[#bfe8c9]">
                Craft campfires, furnaces, processing machines, lanterns, and shrines in Hand or Table Crafting (C), then place them anywhere outdoors.
              </div>
              {filteredStations.map((it) => {
                const owned = countItemInSlots(inventory.slots, it.id);
                const canPlace = owned > 0;
                return (
                  <div
                    key={it.id}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
                  >
                    <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center">
                      <img
                        src={getItemIconUrl(it.id)}
                        alt={it.name}
                        className="w-7 h-7 pixelated"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-[#f4efe1]">{it.name}</span>
                        {it.lanternSpec && (
                          <span className="font-data text-[9px] px-1 bg-[#29221b] text-[#f5cf6b] border border-[#45392e]">
                            Light {it.lanternSpec.radiusTiles}t
                          </span>
                        )}
                      </div>
                      <p className="font-data text-[10px] text-[#a99b86] leading-snug">
                        {it.description}
                      </p>
                      <span
                        className={`font-data text-[10px] ${
                          owned > 0 ? 'text-[#84dc62]' : 'text-[#9e917d]'
                        }`}
                      >
                        Owned in bag: ×{owned}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!canPlace}
                      onClick={() => {
                        onClose();
                        onPlaceInventoryItem(it.id);
                      }}
                      className={`min-h-[36px] px-3 text-[10px] shrink-0 ${
                        canPlace
                          ? 'pixel-btn pixel-btn-accent'
                          : 'pixel-btn opacity-40 cursor-not-allowed'
                      }`}
                    >
                      Place
                    </button>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'fences_gates' && (
            <>
              <div className="bg-[#18211b] border border-[#2f4a37] px-2.5 py-1.5 font-data text-[10px] text-[#bfe8c9]">
                Fences &amp; gates snap automatically to neighbors in the live placement preview! Craft them in Hand/Table Crafting, then place from here or your bag. Tap or press E on any gate to swing it open/closed.
              </div>
              {filteredFences.map((it) => {
                const owned = countItemInSlots(inventory.slots, it.id);
                const canPlace = owned > 0;
                return (
                  <div
                    key={it.id}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
                  >
                    <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center">
                      <img
                        src={getItemIconUrl(it.id)}
                        alt={it.name}
                        className="w-7 h-7 pixelated"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-[#f4efe1]">{it.name}</span>
                        <span className="font-data text-[9px] px-1 bg-[#29221b] text-[#e6be53] border border-[#45392e]">
                          {it.workstationKind === 'gate' ? 'Gate (E to Open)' : 'Fence'}
                        </span>
                      </div>
                      <p className="font-data text-[10px] text-[#a99b86] leading-snug">
                        {it.description}
                      </p>
                      <span
                        className={`font-data text-[10px] ${
                          owned > 0 ? 'text-[#84dc62]' : 'text-[#9e917d]'
                        }`}
                      >
                        Owned in bag: ×{owned}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!canPlace}
                      onClick={() => {
                        onClose();
                        onPlaceInventoryItem(it.id);
                      }}
                      className={`min-h-[36px] px-3 text-[10px] shrink-0 ${
                        canPlace
                          ? 'pixel-btn pixel-btn-accent'
                          : 'pixel-btn opacity-40 cursor-not-allowed'
                      }`}
                    >
                      Place
                    </button>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'floor_tiles' && (
            <>
              <div className="bg-[#18211b] border border-[#2f4a37] px-2.5 py-1.5 font-data text-[10px] text-[#bfe8c9]">
                Lay custom paths, patios, and walkways anywhere on dry terrain outdoors!
              </div>
              {filteredTiles.map((it) => {
                const owned = countItemInSlots(inventory.slots, it.id);
                const costs = getFloorTileCatalogCost(it.id);
                const canAfford = costs.every(
                  (c) => countItemInSlots(inventory.slots, c.itemId) >= c.quantity
                );
                return (
                  <div
                    key={it.id}
                    className="bg-[#1b1612] border-2 border-[#120f0d] p-2.5 flex items-center gap-2.5"
                  >
                    <div className="pixel-slot w-10 h-10 shrink-0 flex items-center justify-center">
                      <img
                        src={getItemIconUrl(it.id)}
                        alt={it.name}
                        className="w-7 h-7 pixelated"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-[#f4efe1]">{it.name}</span>
                        {owned > 0 && (
                          <span className="font-data text-[9px] px-1 bg-[#1e3136] text-[#7ed9f5] border border-[#325963]">
                            Owned ×{owned}
                          </span>
                        )}
                      </div>
                      <p className="font-data text-[10px] text-[#a99b86] leading-snug">
                        {it.description}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {costs.map((c) => {
                          const have = countItemInSlots(inventory.slots, c.itemId);
                          const def = getItemDef(c.itemId);
                          return (
                            <span
                              key={c.itemId}
                              className={`font-data text-[10px] ${
                                have >= c.quantity ? 'text-[#84dc62]' : 'text-[#e87a7a]'
                              }`}
                            >
                              {def?.name ?? c.itemId} {have}/{c.quantity}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      {owned > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPlaceInventoryItem(it.id);
                          }}
                          className="pixel-btn pixel-btn-warm min-h-[34px] px-2.5 text-[9px]"
                        >
                          Use Bag
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => {
                          onClose();
                          onPlaceTile(it.id);
                        }}
                        className={`min-h-[36px] px-3 text-[10px] ${
                          canAfford
                            ? 'pixel-btn pixel-btn-accent'
                            : 'pixel-btn opacity-40 cursor-not-allowed'
                        }`}
                      >
                        Lay Tile
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
