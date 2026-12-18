# COMPLETE IN-DEPTH ARCHITECTURAL & HARD-SURFACE MODELING GUIDE IN AUTODESK MAYA
*(From Primitive Cube to Extrusions, Edge Curvature, UVs, and GLB/FBX Export for Vastu Arc)*

---

## PHASE 1: Scene Setup, Units & Navigation
1. **Set Real-World Units**: `Windows → Settings/Preferences → Preferences → Settings → Working Units`: set Linear to **Feet** (or **Meters/Centimeters**) so 1 Maya unit matches real architectural scale.
2. **Grid Configuration**: `Display → Grid □` → set Length/Width to match your plot (e.g. `50 ft`), Grid lines every `5 ft`, Subdivisions `5` (`1 ft` snaps).
3. **Viewport Navigation**:
   - `Alt + Left Mouse`: Orbit (Tumble)
   - `Alt + Middle Mouse`: Pan (Track)
   - `Alt + Right Mouse` (or Scroll): Zoom (Dolly)
   - `Spacebar` (tap): Toggle between **Perspective** and **4-View Orthographic** (Top, Front, Side)
   - `F`: Frame selected object/component

---

## PHASE 2: Starting From a Primitive (`Create → Polygon Primitives → Cube`)
1. **Create Cube**: `Create → Polygon Primitives → Cube` (or Shelf → Poly Modeling → Cube).
2. **Set Initial Dimensions in Channel Box (`Ctrl+A` toggles Channel Box / Attribute Editor)**:
   - Under `INPUTS → polyCube1`: set `Width`, `Height`, `Depth` (e.g., `12`, `11`, `0.75` for a facade wall; or `12`, `0.75`, `5` for a balcony slab).
   - Set `Subdivisions Width / Height / Depth` to `1` initially (keep topology clean and quad-based before adding loops!).
3. **Essential Transform Shortcuts (Unity & Maya Standard)**:
   - `Q`: Select Tool
   - `W`: **Move Tool** (drag Green `Y` arrow for Up/Down, Red `X` / Blue `Z`, or hold `X` for Grid Snap, `V` for Vertex Snap)
   - `E`: **Rotate Tool** (`J` + drag for 15° discrete angle snaps)
   - `R`: **Scale Tool**
   - `D` (hold) or `Insert`: **Edit Pivot** (snap pivot to bottom corner with `D + V` so walls/columns sit cleanly on `Y = 0`!).

---

## PHASE 3: Component Modes & Topology Preparation
Switch selection modes via **Right-Click Hold** on the mesh or function keys:
- `F8`: **Object Mode**
- `F9`: **Vertex Mode** (adjust corner positions, taper, slant)
- `F10`: **Edge Mode** (select edges for Bevel, Curvature, Bridge, Crease)
- `F11`: **Face Mode** (select faces for Extrude, Inset, Delete)

### Adding Support Loops & Cuts
1. **Insert Edge Loop** (`Mesh Tools → Insert Edge Loop`): Click perpendicular to an edge to add clean continuous quad rings around your cube (essential for doors, windows, and curved transitions).
2. **Multi-Cut Tool (`Ctrl + Shift + X`)**:
   - Click two edges/vertices to slice custom diagonal or angled cuts (e.g., slanted parapet walls or chamfered corners).
   - Hold `Ctrl` to preview a full edge loop; hold `Ctrl + Middle-Click` to insert at exact 50% midpoint.

---

## PHASE 4: Extrusion (`Ctrl + E` / `Edit Mesh → Extrude`)
Extrusion is the core operation for turning a simple cube into balconies, window recesses, wall projections, arches, and cornices:
1. Select one or more **Faces (`F11`)** (or **Edges (`F10`)**).
2. Press **`Ctrl + E`** to extrude.
3. **Key Extrude Attributes (in the floating HUD or Channel Box)**:
   - **Thickness / Local Translate Z**: Pushes the face outward (e.g. `+3.5 ft` for a cantilevered chhajja/balcony) or inward (`-0.4 ft` for a window/door recess).
   - **Offset**: Scales the extruded face inward/outward uniformly (ideal for creating **window frames, recessed wall panels, or inset door moldings** before extruding inward!).
   - **Divisions**: Adds segments along the extrusion (set `3–6` when extruding along a curve).
   - **Keep Faces Together**:
     - `ON`: Adjacent faces extrude as one connected slab/band.
     - `OFF`: Each face extrudes individually (ideal for **facade louvers, vertical fins, or waffle grilles**!).
4. **Extruding Along a Curve (Curved Facades & Arches)**:
   - Create a curve (`Create → Curve Tools → EP Curve Tool` or `Bezier Curve Tool`).
   - Select the face(s) on your cube + `Shift`-select the curve → **`Ctrl + E`** → increase `Divisions` to `16–32` and adjust `Taper` / `Twist`!

---

## PHASE 5: Adjusting Edges, Curvature & Bevels (`Ctrl + B`)
To convert boxy cube edges into **curved, rounded, or sculpted architectural edges**:
1. **Bevel / Round Specific Edges (`Ctrl + B`)**:
   - Switch to **Edge Mode (`F10`)**, select only the specific corner/vertical/front edges you want to round.
   - Press **`Ctrl + B`** (`Edit Mesh → Bevel`).
   - Adjust **Fraction** (width/radius of the curve, e.g. `0.3–0.8`), **Segments** (`1` = sharp 45° chamfer; `4–8` = smooth rounded architectural curve!), and **Depth** (`1.0` = convex outward round; `-1.0` = concave inward flute!).
2. **Curving an Entire Edge via Nonlinear Deformers or Lattice**:
   - **Bend Deformer (`Deform → Nonlinear → Bend`)**: Bend a straight wall/balcony cube into a smooth semicircular or quarter-circle arc by adjusting `Curvature` (`-180°` to `+180°`) and `Low/High Bound`.
   - **Lattice (`Deform → Lattice`)**: Wrap a `2×2×2` or `3×2×3` lattice around a facade section, switch to **Lattice Point** mode, and pull front/side edge points to sculpt S-curves and wave facades non-destructively!
   - **Soft Selection (`B` key)**: In Vertex/Edge mode, press `B` (hold `B + Left-Drag` to resize falloff radius) and move an edge—surrounding vertices follow with a smooth cosine falloff!

---

## PHASE 6: Openings, Arches & Combining Geometry
1. **Pierced Window/Door Openings**:
   - Insert 2 vertical + 2 horizontal edge loops framing the opening, select the front & back center faces, press `Delete`, then select the opposing border edges (`F10`) and run **`Edit Mesh → Bridge`** to seal the inner wall reveal cleanly with quads!
2. **Booleans (`Mesh → Booleans → Difference`)**:
   - For circular windows or arches, intersect a cylinder/arch volume with the wall cube, then clean up n-gons with `Multi-Cut` (`Ctrl+Shift+X`) and `Mesh → Cleanup`.

---

## PHASE 7: Normals, UVs, Cleanup & Export to Vastu Arc
1. **Normals (`Mesh Display`)**:
   - `Harden Edge`: Sharp architectural corners (`90°` concrete/wall edges).
   - `Soften Edge`: Smooth curved balconies, arches, and circular columns.
2. **UV Mapping (`UV → Automatic` or `Planar`)**:
   - Apply `UV → Planar` or `Automatic` with consistent **Texel Density** (`UV Toolkit → Transform → Texel Density`) so tile/marble/wood textures never stretch.
3. **Pre-Export Cleanup (Mandatory)**:
   - `Edit → Delete by Type → History` (`Alt + Shift + D`)
   - `Modify → Freeze Transformations`
   - `Modify → Center Pivot` (or snap pivot to bottom-center `Y = 0`)
4. **Export (`File → Export Selection`)**:
   - Export as **FBX** or **glTF/GLB** (via Maya glTF exporter / Blender conversion) with `Embed Media` enabled, then import directly into **Vastu Arc → Assets Library → Import Custom 3D Asset** or sculpt directly inside **Vastu Arc 3D Elevation Studio**!
