# VASTU ARC — 3D ELEVATION STUDIO: ARCHITECTURE (`ELEVATION_ARCHITECTURE.md`)

## 1. Module Structure
- **`js/elevationStudio.js`** (new, self-contained procedural CAD & 3D Elevation Studio module):
  - **Workspace Controller**: Mounts `#elevation-studio-view` inside `#workspace-main` via `switchView('elevation_studio')`, keeping 2D Plan, 2D Elevations, 3D Orbit, and Walkthrough 100% intact.
  - **Dedicated Three.js Viewport**: Independent `WebGLRenderer`, `PerspectiveCamera` + `OrthographicCamera` toggle, `OrbitControls`, `GridHelper`, `AxesHelper`, selection bounding-box helper, raycast selection, move/rotate/scale controls, and grid/axis snapping.
  - **Reference Building Bridge**: Optionally mirrors the active project's existing floor plan (`state.floors`, `state.boundaryPolygon`, `state.dimensions`) as a semi-locked architectural base inside the Elevation Studio scene so users design directly onto their real house dimensions.
  - **Procedural Geometry Engine (`ElevationGeometry`)**:
    1. `buildWall(params)`: Straight, L-shaped, U-shaped, Rounded Corner, Curved (`Arc`), and Freeform walls with real boolean/shape cutouts for windows/doors/arches.
    2. `buildSlab(params)`: Straight, Balcony, Projected, Rounded-corner, Curved, and Custom Polygon solid slabs (`ExtrudeGeometry` with top/bottom/side faces).
    3. `buildColumn(params)`: Square, Rectangular, Circular, Rounded-chamfer, and Fluted Facade columns.
    4. `buildCurvedBalcony(params)`: Semicircular, Quarter-circle, Full-arc, S-shaped, and Custom-radius solid balcony slabs with inner/outer radii and integrated Glass / SS / Black Metal / Baluster railings.
    5. `buildArch(params)`: Semicircular, Segmental, Pointed (Gothic), and Elliptical arch surrounds & genuine pierced wall openings.
    6. `buildFreeformCurve(params)`: Interactive `CatmullRomCurve3` / Bezier spline editor (add/move/remove control points, open/closed toggle, extrusion depth, surface thickness) for wave facades, S-curves, and organic fins.
    7. `buildProjection(params)`: Curved exterior bands, projected facade frames, rounded borders, horizontal bands, vertical curved fins.
    8. `buildFacadeElement(params)`: Wooden/metal louvers, CNC geometric panels, stone/marble cladding, pergolas, chajjas, parapets, canopies.
    9. `buildOpening(params)`: Sliding/Fixed/Casement/Corner/Arched/Circular windows and Main/Double/Sliding/Pivot/Arched doors with editable frame & glass thickness.
    10. `buildRailing(params)`: Glass, Stainless Steel, Black Metal, Vertical Balusters, Horizontal Rails.
  - **PBR Material & Lighting System**: Reuses `MATERIAL_CATALOG` + `createProceduralPBRMaps` with per-element Base Color, Roughness, Metalness, Scale, Rotation, and Daylight / Evening / Night presets + Warm LED strips, Wall sconces, Recessed lights, Spotlights, and Landscape lights.
  - **Data Model (`state.elevationElements[]`)**:
    ```json
    {
      "id": "elev_...",
      "type": "curved_balcony",
      "name": "Front Semicircular Balcony",
      "groupId": null,
      "visible": true,
      "locked": false,
      "position": { "x": 0, "y": 11, "z": 15 },
      "rotation": { "x": 0, "y": 0, "z": 0 },
      "scale": { "x": 1, "y": 1, "z": 1 },
      "params": { "width": 12, "depth": 4.5, "radius": 6, "thickness": 0.65, "subType": "semicircular", "railing": "glass" },
      "materials": { "primary": { "color": "#f4f1eb", "roughness": 0.55, "metalness": 0.05 } },
      "metadata": {}
    }
    ```
