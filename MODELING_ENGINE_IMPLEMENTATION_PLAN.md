# MODELING_ENGINE_IMPLEMENTATION_PLAN.md — Staged Delivery & QA Plan

| Stage | Scope | Target Files | Verification Gate |
|---|---|---|---|
| **Preloader** | Global `#vastu-action-preloader` with Vastu Arc SVG emblem | `style.css`, `index.html`, `js/app.js`, `js/elevationStudio.js`, `js/exporter.js`, `js/three3d.js` | Visual & syntax check |
| **Stage 1** | `TopoMesh` core topology, primitives, normals, UVs, diagnostics, serialization | `js/topoMesh.js`, `tests/test_topo_stage1.js` | Node.js unit tests (0 failures) |
| **Stages 2–3** | Extrude, Bevel, Edge Loop, Multi-Cut, Bridge, Merge/Weld, Poke, Fill Hole, Separate/Combine, Symmetry, Soft Selection | `js/topoOps.js`, `tests/test_topo_ops.js` | Node.js geometry & stress tests (0 failures) |
| **Stages 4–6** | CV/EP/Bezier/Pencil Curves, Loft/Revolve/Sweep/Planar, BSP CSG Booleans, Catmull-Clark Subdivision, Cleanup/QuadDraw, Deformers | `js/modelingAdvanced.js`, `tests/test_modeling_advanced.js` | Node.js boolean/curve/subdiv/deformer tests (0 failures) |
| **Stage 7 & UI** | `#modeling-studio-view` (Menu Bar, Left Rail, Viewport, Attribute Editor, Outliner, Snapping, Measurements, Undo/Redo, Persistence, 3D Orbit sync) | `index.html`, `js/modelingStudio.js`, `js/exporter.js`, `js/three3d.js` | `node --check`, HTTP 200, live UI inspection |
