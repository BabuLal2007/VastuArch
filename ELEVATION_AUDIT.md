# VASTU ARC — 3D ELEVATION STUDIO: PHASE 1 AUDIT (`ELEVATION_AUDIT.md`)

## 1. Existing Architecture Inventory
- **Entry & UI (`digital vastuauch/index.html`, `style.css`)**: Vanilla HTML + Tailwind CSS + Font Awesome + Three.js r128 (`OrbitControls`, `PointerLockControls`, `GLTFLoader`, `GLTFExporter`). Views are switched via `switchView('2d' | 'elevation' | '3d' | 'walk')` inside `#workspace-main`.
- **State & Undo/Redo (`js/state.js`)**: Central `state` object (`floors[]`, `boundaryPolygon`, `dimensions`, `stairSettings`, `history[]`, `redoHistory[]`). `saveHistory()` snapshots floors and global arrays.
- **2D Planner (`js/canvas2d.js`)**: Renders 2D plan, handles object selection (`showObjectInspector`), wall/opening placement, and `drawStaircase2D`.
- **2D Elevation (`js/elevation.js`)**: Canvas-based 2D orthographic Front/Back/Left/Right elevation views.
- **3D Engine (`js/three3d.js`)**: Initializes Three.js WebGLRenderer, ACESFilmicToneMapping, directional sun + hemisphere + fill + procedural HDRI (`buildEquirectHDRI`), and builds `houseGroup` via `generate3D()`.
- **Materials (`js/materialCatalogExtra.js`, `js/materialLibraryUI.js`)**: `MATERIAL_CATALOG` + `getThreeMaterial` / `getPBRMaterial` + custom imported materials (`vastu_custom_materials_v1`).
- **Persistence (`js/exporter.js`, `js/projects.js`, `js/auth.js`)**: `serializeProjectData()` and `applyProjectData()` store projects in `localStorage` (`smart_modeler_projects_v1`) and sync per-UID to Firebase Firestore when configured.

## 2. Adversarial Audit Findings & Technical Limitations
1. **Box-Only Elevation Geometry**: `create3DWall` and `create3DRoof` only support straight rectangular boxes and planar slabs; there is no procedural curved wall, rounded corner, curved balcony, arch opening, freeform Bezier/CatmullRom spline facade, or facade louver/fin system.
2. **No Dedicated CAD Elevation Viewport**: `switchView('elevation')` currently shows a 2D `<canvas>` (`js/elevation.js`) rather than an interactive 3D modeling workspace with Perspective/Orthographic toggle, Front/Back/Left/Right/Top camera presets, grid/axis snapping, and contextual parameter editing.
3. **Material & Lighting Coupling**: `houseGroup` rebuilds the entire building on every edit via `executeGenerate3D()`. Placing Elevation Studio elements in a dedicated `elevationStudioGroup` allows fast, isolated updates of individual elevation elements without rebuilding the base floor plan or leaking GPU geometries/materials.
4. **Geometry Stability Risks**:
   - Zero/negative dimensions or self-intersecting spline control points can cause `THREE.ExtrudeGeometry` triangulation failures (`earcut` NaN/empty buffers). All procedural builders must clamp dimensions (`>= 0.25 ft`), validate finite coordinates, deduplicate consecutive spline points, and call `computeVertexNormals()`.
   - Repeated edits must explicitly dispose replaced `BufferGeometry` and cloned `Material` instances while protecting shared cached textures (`proceduralTextureCache`, `pbrFileTextureCache`).
5. **Save/Load Compatibility**: Introducing a separate project file format would break existing `.json` exports and Firestore sync. All Elevation Studio objects must serialize cleanly inside `state.elevationElements` via `serializeProjectData()` / `applyProjectData()`.
