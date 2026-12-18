# VASTU ARC — 3D ELEVATION STUDIO: 100-POINT DEVIL'S ADVOCATE AUDIT

## A. Viewport, Camera & Rendering Bugs (1–20)
1. `esDirLight.shadow.camera` used Three.js default `[-5, 5]` frustum, clipping shadows outside a 10×10 ft center square.
2. `window.resize` listener was missing, leaving `esRenderer` & `esPerspCam` distorted on window resize.
3. `resizeElevationStudio()` never updated `esOrthoCam` left/right/top/bottom frustum.
4. `esControls.maxPolarAngle` was unset, allowing the camera to orbit underneath the ground plane.
5. No ground plane mesh existed in `esScene` to receive architectural shadows.
6. Switching from `Perspective` to `Orthographic` did not sync zoom/target distance cleanly.
7. `esSelectionBox = new THREE.BoxHelper(...)` leaked GPU geometry/material on every selection change.
8. `syncBaseBuildingReference()` created a temporary `new THREE.BoxGeometry` inside `EdgesGeometry(...)` without disposing it.
9. `esRenderer` had no `preserveDrawingBuffer` fallback or explicit `render()` safety on resize.
10. `esActiveCam` zoom/pan speed was uncalibrated for small vs large plots.
11. `cycleElevationLighting()` only adjusted `esDirLight`/`esHemiLight` without toggling emissive night fixtures or sky fog.
12. `esLightGroup` existed in `esScene` but was never populated or disposed cleanly.
13. `esAxesHelper` & `esGridHelper` lacked toggle state sync on re-entry.
14. `esRAF` loop kept running `requestAnimationFrame` even when `esInitialized` was idle (no `isDirty` throttling).
15. `esPerspCam` near plane `0.2` vs `far: 2000` could cause depth-precision shimmer on thin facade trims.
16. Focus (`F`) only framed `selectedIds[0]` and ignored multi-selection bounding boxes.
17. Fit (`fit`) used hardcoded `[38, 28, 48]` instead of computing the actual building bounding sphere.
18. Orthographic camera view presets (`Front/Back/Left/Right/Top`) did not orient `up` vector safely on Top view (`0.01` offset).
19. `exportPNG()` did not hide `esGridHelper`, `esAxesHelper`, `esGizmoGroup`, and `esSelectionBox` before capture.
20. No ambient/sky environment map (`scene.environment`) was bound in `3D Studio`, making metallic/glass PBR materials look flat.

## B. Selection, Gizmos & Maya/Unity Controls (21–40)
21. `buildUnityGizmo()` lacked a center `XZ` plane handle and rotation/scale visual ring indicators.
22. Gizmo size was fixed in world units (tiny when zoomed out, huge when zoomed in).
23. `Ctrl+Z` / `Ctrl+Y` in `3D Studio` triggered `app.js`'s `undoPartition()` on the 2D floor plan instead of `ElevationStudio.undo()/redo()`.
24. `W/E/R` keydown listener did not highlight/sync `#es-xform-*` buttons if triggered while focus was on a canvas.
25. `pointerdown` did not walk up parent hierarchy if a child mesh lacked `userData.elevationElementId`.
26. Clicking a locked object gave no visual feedback or toast explanation.
27. `pointermove` Y-axis drag allowed `position.y` to go below `-2` without floor-level snapping option.
28. `dragOffset` was not reset if `pointerup` occurred outside the browser window (`blur`).
29. Multi-select (`Shift+Click`) highlighted only `selectedIds[0]` instead of all selected objects.
30. `duplicateSelected` only duplicated `selectedIds[0]`, ignoring multi-selection.
31. `deleteSelected` did not reset `esGizmoGroup.visible = false` if `esRootGroup` was empty.
32. No `Hide / Unhide All` or `Lock / Unlock` controls in UI.
33. No **Scene Outliner / Hierarchy List** to select hidden, tiny, or overlapping objects.
34. No **Group / Ungroup** action for combining facade assemblies.
35. No **Reset Transform** (`Position/Rotation/Scale`) button.
36. No **Mirror / Flip** X/Z tool for symmetrical elevations.
37. Moving/rotating in `3D Studio` did not auto-mark `state.is3DDirty = true` for main 3D Orbit sync.
38. `activeGizmoAxis` scale dragging could invert scale if `dxPx - dyPx` crossed zero rapidly without smooth clamping.
39. `scale` properties (`scale.x/y/z`) were not editable numerically in the Right Properties Panel.
40. `rotation.x` and `rotation.z` were not exposed in Right Properties Panel (only `rot.y`).

## C. Geometry, Edge Shaping & Maya-Style Modeling Gaps (41–70)
41. No **Primitive Cube / Box** modeling starter tool.
42. No **Per-Edge Curvature** control (Front, Back, Left, Right edges could not be independently curved concave/convex!).
43. No **Per-Corner Radius** control (4 corners FL, FR, BL, BR could not be independently rounded/chamfered!).
44. No **Extrude** operation (`Extrude` height/depth multiplier) on selected geometry.
45. No **Bevel / Chamfer** thickness/edge smoothing option (`bevelEnabled`, `bevelThickness`, `bevelSize`).
46. No **Taper / Slant Top** (`taperX`, `taperZ`) for sloped/angled architectural volumes.
47. `buildElementMesh` `wall` `curved` ignored `openings` (`hasOpening`) and `segments` smoothness.
48. `wall` `l_shape` and `u_shape` origin was off-center, making rotation pivot awkward.
49. `balcony` `s_shaped` railing points ran in reverse X order from slab edge in some widths.
50. `balcony` `quarter_circle` did not close back to `(0, 0)` cleanly when `rOut > w`.
51. `arch` `pointed` quadratic curve tangent pinched slightly at the apex.
52. `curve` (`CatmullRomCurve3`) had no UI button to **remove** a control point or **reset** spline.
53. `curve` control point edits (`updateCurvePoint`) did not push to `esUndoStack`.
54. `curve` open spline thickness offset could self-intersect on sharp `<30°` bends without miter clamping.
55. `projection` `facade_frame` clamped `border` without checking `w <= border*2` or `h <= border*2` (causing inverted holes on small frames!).
56. `louver` count could be `< 2` on narrow widths (`< 1.5 ft`).
57. `slab` `sloped` roof had no overhang/eave control and rotated `PI/2` shifted pivot.
58. `window` `circular` lacked cross-mullion option.
59. `door` lacked double-leaf center seam and threshold sill.
60. `ExtrudeGeometry` UV scaling (`normalizeShapeUVs`) mixed `pos.x + pos.z` which skewed UVs on 45° rotated faces.
61. `panel` (`stone_cladding`, `marble_panel`, `cnc_geometric`, `glass_facade`) all rendered as plain boxes without geometric relief or frame!
62. `cnc_geometric` lacked actual perforated/lattice geometry.
63. `light` (`wall_sconce`, `spotlight`) lacked directional cone/fixture housing.
64. `roof` `pergola` lacked cross-purlins and support beams.
65. `wall` `rounded_corner` had fixed `90°` arc with no adjustable `width` leg extensions.
66. `slab` `polygon` subType was listed in docs but fell back to a rectangle.
67. `column` `rounded` (chamfered square) fell back to plain square box.
68. `window` `corner` and `arched` subTypes lacked dedicated geometry branches.
69. `door` `arched` subType lacked arched top leaf/frame.
70. No **Edge Reset** button to restore straight orthogonal edges after curving.

## D. Main 3D Orbit Integration, Materials & Persistence (71–100)
71. **CRITICAL**: Imported `state.elevationElements` in `three3d.js` (`esGroup`) lacked `userData.isEditable = true` and `userData.item = el`, making them **unselectable and uneditable in 3D Orbit**!
72. `three3d.js` `handle3DPointerClick` / `select3DObject` had no handler for `type === 'elevation_element'`.
73. `canvas2d.js` `showObjectInspector` had no inspector panel for `type === 'elevation_element'` when selected in 3D Orbit.
74. `three3d.js` `scale3DObject` / `deleteSelected3DObject` / gizmo drag did not support `elevation_element` `position`/`rotation`/`scale` sync.
75. `syncBaseBuildingReference()` only cloned `houseGroup` at `init()`, not when switching back after editing walls in 2D/3D.
76. `MATERIAL_CATALOG` selection in `#material-library-modal` did not apply to selected `3D Studio` objects.
77. `ElevationStudio` primary/accent material lacked texture preset dropdown (only color/roughness/metalness).
78. `state.elevationElements` was not initialized in `resetStateForNewProject()` in `projects.js` (risking carryover from previous project!).
79. `saveHistory()` in `state.js` did not include `elevationElements` in undo snapshots for 3D Orbit edits.
80. `importToMainHouse()` did not trigger `syncBaseBuildingReference` refresh or toast count accurately when 0 elements existed.
81. `createElevationElement` did not call `saveCurrentProject(true)` or mark `state.is3DDirty = true`.
82. `mat.opacity` wasn't exposed in Right Properties Panel for glass/translucent facade panels.
83. `mat.metalness` & `mat.roughness` range sliders called `pushElevationUndo()` on every `oninput` tick (flooding undo stack with 40+ entries per drag!).
84. `el.name` input didn't escape HTML quotes (`"`) in `renderElevationProperties()`, breaking attributes if name contained quotes.
85. `esRootGroup` raycast hit test could hit `esBaseRefGroup` if placed inside same root—kept separate, but `esSelectionBox` had no `raycast = () => {}` override so clicking the cyan bounding box could block clicks!
86. `esGizmoGroup` didn't disable `esSelectionBox` raycasting.
87. `clearAll()` in `state.js` did not clear `state.elevationElements`.
88. `glTF` / `AR` export (`exporter.js` / `arVrStudio.js`) works automatically with `houseGroup`, provided `esGroup` is inside `houseGroup` (verified, but needs `generate3D(true)` before export).
89. No quick **Preset Architectural Styles** (e.g. Modern Box + Curved Balcony, Arched Villa Facade, Wave Louver Screen) in `3D Studio`.
90. Mobile / narrow tablet view: `w-64` Right Properties + `w-32` Left Rail left too little viewport on `<768px` screens.
91. `transformMode` button `es-xform-*` active state wasn't preserved on `setElevationTool` switch.
92. `snapVal` snapped `Y` position even when user wanted fine `0.1 ft` alignment.
93. `createElevationElement` spawned every new object at `(0, 0, 0)` overlapping previous objects at the exact same spot!
94. `arches` and `windows` spawned flat on `Z=0` instead of near the front facade (`z = +dimensions.l/2`).
95. `loadProjectJSON` in `exporter.js` did not call `ElevationStudio.rebuild()` if `elevation_studio` was open.
96. `elevationStudio.js` had no `disposeAll()` cleanup hook on project switch.
97. `buildRailingForCurve` created individual `CylinderGeometry` & `BoxGeometry` per segment without reusing shared geometry/material instances.
98. `facade_frame` & `arch` failed if `archThickness` exceeded `width/2` without clamping.
99. No **Help / Shortcuts Legend** (`W` Move, `E` Rotate, `R` Scale, `F` Focus, `Del` Delete) visible in the Studio viewport.
100. `es-properties-body` scrolled back to top on every `renderElevationProperties()` call.
