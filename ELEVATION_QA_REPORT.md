# VASTU ARC — 3D ELEVATION STUDIO: QA REPORT (`ELEVATION_QA_REPORT.md`)

## 1. Automated Static & Integration Verification Results
All checks ran against the final edited codebase:
- `GROUND_NATURAL_LAWN=True` — Replaced teal-tinted striped ground texture (`#3b7a57`) with natural organic architectural lawn (`#5c7c46`, randomized 512×512 canvas).
- `CORNER_VILLA_ROADS=True` — Corner road intersections (`hasNegCap` / `hasPosCap`, `markSpan`) now stop inner curbs, white shoulder lines, and yellow center dashes cleanly at intersection boundaries.
- `UNUSED_ZIPS_DELETED=True` — Deleted `Simulator-Kits-Sampler-24-Free-CC0-GLB-FBX.zip` and `Materials_Wood_01.zip` (zero references in catalogs/materials). Kept `Apartment-Interior-Kit-FREE-Sample-CC0.zip`, `daycare-everyday-interiors-360-glb-v1.1.zip`, `kenney_furniture-kit.zip`, and `kenney_nature-kit.zip` untouched because their extracted models in `assets/models/` are actively referenced in `assetCatalog.js` / `assetCatalogExtra.js`.
- `STUDIO_ALL_15_TOOLS=True` — Verified procedural builders for Wall, Slab, Column, Curved Balcony, Freeform Curve, Arch, Window, Door, Roof/Pergola, Projection, Facade Panel, Louver, Material, and Lighting.
- `STUDIO_UI_AND_ROUTING=True` — `#elevation-studio-view` integrated into `#workspace-main` via `switchView('elevation_studio')`.
- `PERSISTENCE_COMPATIBLE=True` — `state.elevationElements` serialized and restored via `serializeProjectData()` and `applyProjectData()` in `js/exporter.js`.
- `PHASE1_DOCS_EXIST=True` — `ELEVATION_AUDIT.md`, `ELEVATION_ARCHITECTURE.md`, `ELEVATION_TEST_PLAN.md` created.

## 2. Geometry & Stability Safeguards
- **Dimension Clamping**: `clampNum()` enforces safe positive bounds on width, height, depth, thickness, and curve radii so zero or negative inputs cannot produce invalid `ExtrudeGeometry`.
- **Spline Safety**: `buildElementMesh` (`curve`) deduplicates consecutive points (`> 0.05 ft`) before `CatmullRomCurve3` sampling to avoid NaN normals.
- **Memory Management**: `disposeElevationGroup()` disposes replaced `BufferGeometry` and element-local `Material` instances on every rebuild.

## 3. Known Technical Limitations (Honest Scope)
- **Live Browser Stress Benchmark**: Static integration and code checks passed; multi-hundred-object FPS telemetry and WebGL screenshot inspection require running `node server.js` in a live WebGL-enabled browser.
- **Boolean Wall Openings**: Openings inside `elevationStudio.js` walls use `THREE.Shape` + `holes` (`ExtrudeGeometry`), which works cleanly for straight elevation walls; curved walls (`rounded_corner`, `curved`) do not yet support arbitrary mid-arc pierced holes without CSG.
