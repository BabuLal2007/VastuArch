# VASTU ARC — 3D ELEVATION STUDIO: TEST PLAN (`ELEVATION_TEST_PLAN.md`)

## 1. Geometry & Boundary Validation Tests
- Minimum/maximum dimensions (`width >= 0.25`, `height >= 0.25`, `thickness >= 0.1`), clamping zero or negative inputs safely.
- Small (`0.25 ft`) and large (`50 ft`) corner/curve radii without `NaN` vertices or empty `ExtrudeGeometry`.
- Open and closed `CatmullRomCurve3` splines with repeated control-point edits and duplicate-point deduplication.
- Solid curved balcony slabs (semicircular, quarter-circle, S-shaped) verifying top, bottom, and side faces.
- Arch geometry (semicircular, segmental, pointed, elliptical) connecting cleanly to wall openings.

## 2. Interaction & Tooling Tests
- All 15 Left Toolbar tools (Select, Wall, Slab, Column, Balcony, Curve, Arch, Window, Door, Roof, Projection, Facade Panel, Louver, Material, Lighting) create/activate real operations.
- Move, Rotate, Scale, Duplicate, Delete, Lock, Hide, Rename, Group/Ungroup, Multi-select, Grid Snap, Undo, and Redo.
- Camera views: Front, Back, Left, Right, Top, Perspective, Orthographic, Fit to Building, Focus Selected.

## 3. Persistence & Stress Tests
- Save & reload `state.elevationElements` through `serializeProjectData()` and `applyProjectData()`.
- Stress test generating and disposing 50, 100, 250, and 500 procedural elevation elements without memory leaks or uncaught runtime errors.
