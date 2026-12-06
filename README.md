# EIGHT — V8.1: Performance Overhaul, World Simplification & Dynamic Placement Preview

Isometric pixel-art survival and exploration game built with **Phaser**, **React 19**, **TypeScript**, and **Tailwind CSS v4**. Every terrain tile, character animation, furniture sprite, item icon, particle, and Web Audio soundscape is procedurally generated with zero external asset files.

## What Changed in V8.1

### 1. World Simplification & Outdoor Living
- **Houses & Interiors Removed**: Prebuilt buildings, indoor walls, interior scene transitions, building upgrades, and indoor-only furniture restrictions have been completely removed.
- **Full Outdoor Placeability**: All survival beds, storage chests, cabinets, wardrobes, tool & equipment racks, crafting tables, campfires, stone furnaces, processing machines, respawn shrines, fences, swinging gates, floor tiles, seating, and lighting fixtures now place, rotate (`R`), and operate directly on valid outdoor terrain.
- **No Seasons or Dynamic Weather**: Seasonal tinting, seasonal growth modifiers, rain, snowfall, storm thunder/lightning, and weather HUD badges have been removed. Clear sunlit illumination runs year-round across all 9 connected biomes (with static alpine snow preserved in `SnowyMountains`).

### 2. Magical Floating Spawn Structure
- Every world features a **Magical Floating Spawn Sanctuary** (`1`-tile animated crystal monument + floating rune orb) placed safely on flat dry terrain near world spawn, including automatic safe placement onto existing saved worlds.
- The player spawns on an adjacent walkable land tile without colliding with the monument.
- Interact (`E` or tap) with the Sanctuary to customize its beacon light or bind it as your active respawn point.

### 3. Dynamic Placement Preview Overhaul
- Replaced the legacy generic shadow-box placement ghost with a unified pooled preview assembly driven by `resolvePlacementVisualSpec(...)` (shared between live preview and final object placement).
- Displays the **exact selected object** in real time:
  - Actual sprites & animations (campfires, furnaces, crafting benches, chests, beds, racks, machines, decorative furniture).
  - Live rotated multi-tile footprints (`R`) with exact world anchor alignment so objects never jump on confirm.
  - Live 4-way neighbor auto-connection preview for fences and gates.
  - Rendered `32×16` isometric diamond floor-tile textures for custom paths and walkways.
  - Clear green (valid) / red (blocked) tinting plus temporary radial lighting preview for glowing objects.

### 4. Real Visible Light Sources Only & Day/Night Cycle
- Removed the invisible fake ambient light centered on the player.
- Nighttime and dusk light cutouts are emitted strictly by visible glowing world objects: the Magical Floating Spawn Sanctuary, lit campfires, active furnaces, lanterns, magical lights, glowing landmarks, active respawn shrines, and glowing placement previews.
- Preserved the smooth FPS-independent day/night cycle (`5 real minutes = 24 game hours`).

### 5. Wildlife Optimization & Reliable Cat Companion
- **Animal AI Optimization**: Added chunk-bucket spatial neighbor indexing (`16×16` tile cells) and staggered distance-based LOD updates with cached species traits and zero per-frame array churn.
- **Cat Companion Reliability**: Rebuilt following behavior with multi-angle obstacle steering, a buffered follow distance behind the player to avoid overlap jitter, stuck detection with clean auto-hide/reappear nearby, and strict duplicate cleanup across loads.

### 6. Performance, Memory & Mobile Lifecycle
- **$O(1)$ Spatial Buckets** in `WorldStateManager` for placed solid obstacles, fences/gates, chests, and active light emitters.
- **Pooled Preview & Graphics**: Reuse pooled `Sprite` / `Image` / `Graphics` objects and pre-baked static isometric ground chunk canvases to cut GC pauses and draw overhead.
- **Mobile Stability**: Clean listener teardown on scene shutdown, `visibilitychange` / `pagehide` autosave flush, WebGL context-loss pause/recovery, and immediate Web Audio suspension when backgrounded.
- **Save Compatibility**: Preserves existing V3–V8 worlds, inventory, chests, farms, landmarks, custom map markers, and `.eightworld` SHA-256 bundles while cleanly ignoring legacy building/interior/weather/season fields.

### Measured Engine Benchmarks (Node `npx tsx`, seed `V81_BENCH_SEED`)

| Metric | Pre-V8.1 Baseline | Post-V8.1 | Notes |
| --- | --- | --- | --- |
| 50,000 `isSolidObstacleAt` calls (300 objects) | `573.29 ms` | `7.46 ms` | **~76.8× faster** via `O(1)` spatial tile buckets |
| Item & Recipe Integrity (`items` / `recipes`) | `492` / `396` (`0` missing) | `492` / `396` (`0` missing) | All craftable placeables & tools intact |
| 16-Chunk Vegetation Generation (`3,016` props) | `68.00 ms` | `109.40 ms` | Deterministic spatial hash grid |
| 1024×1024 World Generation (Node single-pass) | `11,976 ms` | `12,361 ms` | Includes Sanctuary & Landmark validation |

*(Note: Container verification ran headless engine benchmarks and TypeScript/Vite build checks via Node; browser FPS was not separately sampled.)*

## Architecture Overview

- `src/App.tsx` — React modal orchestration, mobile background lifecycle handlers, world load/save coordination, `.eightworld` import/export.
- `src/components/` — HUD (`GameHUD.tsx`), Inventory (`InventoryModal.tsx`), Outdoor Catalog (`BuildingCatalogModal.tsx`), Workstations & Storage (`WorkstationModals.tsx`), Tool Rack & Light Studio (`V72ExtraModals.tsx`), Exploration Map (`ExplorationMapModal.tsx`), Main Menu (`MainMenuModal.tsx`), Debug Inspector (`WorldGenInspector.tsx`).
- `src/game/world/` — Deterministic 1024×1024 Terrain, Priority-Flood + D8 Hydrology, 9-Biome Classifier, Vegetation & Resource Generators.
- `src/game/engine/` — `EightScene.ts`, `ChunkRenderer.ts`, `PlayerController.ts`, `DayNightRenderer.ts`, `EnvironmentAnimationManager.ts`, `EffectsSystem.ts`, `WorldInteractionSystem.ts`.
- `src/game/placement/PlacementEngine.ts` — Outdoor validation & shared `resolvePlacementVisualSpec(...)` renderer contract.
- `src/game/systems/` — `WorldStateManager.ts` ($O(1)$ buckets & state), `InventorySystem.ts`, `SurvivalSystem.ts`, `GameClock.ts`, `ExplorationMapSystem.ts`, `PlantLifecycleSystem.ts`, `AudioManager.ts`.
- `src/game/wildlife/` — `WildlifeManager.ts`, `AnimalAI.ts`, `CatCompanionSystem.ts`.
- `src/game/storage/` — `WorldPersistence.ts` (IndexedDB + backup + legacy migration) & `WorldTransfer.ts` (SHA-256 `.eightworld` bundle).

## Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Move | `WASD` / Arrow Keys | Virtual joystick (bottom-left) |
| Run (`>= 20%` stamina) | Hold `Shift` | `Run` toggle button |
| Jump | `Space` | `Jump` button |
| Interact / Gather / Use | `E` or click target | Contextual `Act` button or tap target |
| Rotate Placement Preview | `R` | `Rotate (R)` button in placement bar |
| Fill Waterskin / Can | `F` near water | `Fill Flask` / `Fill Can` button near water |
| Quick Eat | `Q` (tap) | Quick-Food slot (hold for radial menu) |
| Inventory / Craft / Build / Map | `I` / `C` / `B` / `M` | Top-right HUD buttons / Minimap |
| Pause / Menu | `Esc` / `P` | Top-right Pause button |
| Camera Zoom | Mouse wheel or `+` / `-` | Pinch or `+` / `-` buttons |

## Development Commands

```bash
npm install
npm run dev      # Start Express/Vite dev server on port 3000
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Production Vite build
```
