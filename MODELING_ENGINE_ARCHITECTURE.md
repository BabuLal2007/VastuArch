# MODELING_ENGINE_ARCHITECTURE.md — Vastu Arc Modeling Studio Architecture

## 1. Module Separation (UMD: Browser + Node.js Testable)
1. **`js/topoMesh.js` (Stage 1 — Core Editable Topology Engine)**:
   - `TopoMesh` data structure:
     - `vertices`: `[{ id, x, y, z, crease }]`
     - `faces`: `[{ id, vertIds: [...], uvs: [[u,v]...], matId, smoothGroup }]`
     - Derived / cached edge map (`edgeKey(vA, vB) -> { vA, vB, faceIds, crease }`) and vertex-to-face / edge-to-face adjacency tables.
   - Stable integer IDs (`nextVertId`, `nextFaceId`) preserved across edits and JSON serialization (`serialize()` / `TopoMesh.deserialize()`).
   - `toBufferGeometry(THREE)` with per-vertex or flat-face normal computation, UV mapping, material group slots, and wireframe edge extraction.
   - `validateTopology()` diagnostics: non-manifold edges (`faceIds.length > 2`), open boundary edges (`faceIds.length === 1`), degenerate/zero-area faces, duplicate vertices, and loose vertices.
   - Primitive constructors: `fromCube`, `fromSphere`, `fromCylinder`, `fromPlane`.

2. **`js/topoOps.js` (Stages 2 & 3 — Polygon Edit Mesh & Component Operations)**:
   - **Extrude**: `extrudeFaces(mesh, faceIds, { distance, offset, alongNormal, individual })`, `extrudeEdges(mesh, edgeKeys, { distance, dir })`.
   - **Bevel**: `bevelEdges(mesh, edgeKeys, { width, segments })`, `bevelVertices(mesh, vertIds, { width })`.
   - **Loop / Cut / Bridge**: `insertEdgeLoop(mesh, edgeKey, t)`, `multiCutFace(mesh, faceId, points3D)`, `bridgeEdgeLoops(mesh, loopA, loopB, { divisions })`.
   - **Merge / Weld / Cleanup**: `mergeVertices(mesh, vertIds, mode)`, `targetWeld(mesh, srcVertId, dstVertId)`, `collapseEdges(mesh, edgeKeys)`, `fillHole(mesh, boundaryLoop)`.
   - **Face & Object Ops**: `pokeFaces(mesh, faceIds)`, `duplicateFaces(mesh, faceIds)`, `separateFaces(mesh, faceIds)`, `extractFaces(mesh, faceIds)`, `combineMeshes(meshes)`, `slideEdges(mesh, edgeKeys, amount)`, `deleteComponents(mesh, { vertIds, edgeKeys, faceIds })`.
   - **Normals & Selection**: `reverseNormals(mesh, faceIds)`, `recalculateNormals(mesh)`, `selectEdgeLoop`, `selectEdgeRing`, `selectBoundary`, `growSelection`, `shrinkSelection`, `computeSoftSelectionWeights`, `mirrorSymmetry(mesh, axis, mergeThreshold)`.

3. **`js/modelingAdvanced.js` (Stages 4, 5 & 6 — Curves, Surfaces, CSG Booleans, Subdivision, Retopo & Deformers)**:
   - **Curves**: `CurveObject` (`cv`, `ep`, `bezier`, `pencil`) with `evaluate(t)`, `samplePoints(n)`, `reverse()`, `offset(dist)`, `rebuild(count)`, `attach(other)`, `detach(index)`.
   - **Surfaces**: `loftCurves`, `extrudeCurve`, `revolveCurve`, `planarFromCurve`, `sweepMesh` returning valid `TopoMesh`.
   - **CSG Booleans**: BSP-tree polygon clipping (`csgUnion`, `csgDifference`, `csgIntersection`, `csgSlice`) converting `TopoMesh <-> BSP` and outputting real watertight `TopoMesh` geometry.
   - **Subdivision & Cleanup**: `catmullClarkSubdivide(mesh, levels)` (supports Smooth Mesh Preview and Mesh Smooth), `cleanupMesh(mesh)`, `quadDrawAddQuad(mesh, p1, p2, p3, p4)`.
   - **Non-Destructive Deformers**: `applyDeformer(mesh, { type: 'bend'|'twist'|'flare'|'sine'|'squash'|'lattice'|'cluster'|'sculpt', ...params })`.

4. **`js/modelingStudio.js` (Stage 7 & Phase 2 UI — Maya-Style Modeling Workspace)**:
   - Dedicated `#modeling-studio-view` integrated into `switchView('modeling_studio')`.
   - Top Menu Bar (`File..Help`), Left Modeling Tool Rail, Central Three.js Viewport (Perspective/Ortho, 6 orthographic views, Shading/Wireframe/X-Ray/Smooth Preview, Unity `W/E/R` Transform Gizmo, Grid/Vertex/Edge/Curve Snapping, Measurement & Reference Planes), Right Attribute Editor (Object/Vertex/Edge/Face live numeric editing), and Scene Outliner (Hierarchy, Group/Parent, Hide, Lock, Rename).
   - Command-snapshot Undo/Redo stack (`max 40 steps`) and persistence in `state.modelingMeshes`.
