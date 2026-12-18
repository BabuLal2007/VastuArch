# MODELING_ENGINE_AUDIT.md — Vastu Arc Existing Architecture Audit

## 1. Runtime & Build Architecture
- **Stack**: Vanilla browser JavaScript loaded via `<script>` tags in `digital vastuauch/index.html` (`package.json` has zero bundler/runtime dependencies; served by `server.js` on port `8080`).
- **3D Engine**: Three.js `r128` via CDN (`three.min.js`, `OrbitControls.js`, `PointerLockControls.js`, `GLTFLoader.js`, `DRACOLoader.js`, `OBJLoader.js`, `GLTFExporter.js`).
- **Existing Workspaces**:
  - `2D Plan` (`js/canvas2d.js`)
  - `Elevations` (`js/elevation.js`)
  - `3D Studio` (`js/elevationStudio.js` — parametric architectural elements + Unity `W/E/R` gizmo + per-edge curvature)
  - `3D Orbit` & `Walkthrough` (`js/three3d.js` — `houseGroup` builder, PBR materials, collision meshes)
  - `Persistence` (`js/exporter.js` — `serializeProjectData()` / `applyProjectData()`, `js/projects.js`)

## 2. Topology & Modeling Capability Gap Analysis
| System | Current State | Limitation for Maya/Blender-Level Modeling |
|---|---|---|
| **Geometry Representation** | `three3d.js` and `elevationStudio.js` generate ephemeral `THREE.BufferGeometry` directly from high-level parametric structs (`walls`, `slabs`, `elevationElements`). | Rendered `BufferGeometry` has no persistent vertex/edge/face identity, no half-edge/face adjacency, and cannot support Extrude, Bevel, Insert Edge Loop, Multi-Cut, Bridge, Weld, or Catmull-Clark Subdivision. |
| **Component Selection** | Object-level selection only (`selected3DObject`, `esSelectedId`). | No Vertex, Edge, or Face raycasting, loop/ring selection, or Soft Selection falloff. |
| **Boolean & Surface Operations** | No CSG/Boolean mesh subtraction/union; no Curve-to-Surface Loft/Revolve/Sweep engine. | Cannot cut real arbitrary geometric openings in custom polygon meshes or loft/revolve architectural profiles. |
| **Deformers & Cleanup** | No non-destructive deformer stack or mesh topology diagnostics. | Cannot bend/twist/flare/lattice custom geometry or detect/repair non-manifold/degenerate faces. |

## 3. Coexistence & Risk Assessment
- **Preservation Rule**: Existing `state.floors`, `state.elevationElements`, `canvas2d.js`, `three3d.js`, and `elevationStudio.js` must remain untouched in behavior so existing saved `.json` projects load identically.
- **Integration Path**: Store editable polygon/curve objects in `state.modelingMeshes` (serialized cleanly in `exporter.js`), render them via `TopoMesh -> THREE.BufferGeometry` inside both `Modeling Studio` (`#modeling-studio-view`) and `3D Orbit` (`houseGroup`), and wrap heavy transitions with `#vastu-action-preloader`.
