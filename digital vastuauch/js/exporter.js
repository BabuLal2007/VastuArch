/**
 * ============================================================================
 * exporter.js - Project Persistence & Pure Quad-Mesh Exporter (OBJ & ASCII FBX 7.4)
 * ============================================================================
 * Strict Quad Topology Engine (No Triangulation / Zero Diagonals):
 * - Cuboid/box elements exported with exactly 8 vertices and 6 Quad faces (4 vertices/face)
 * - Pure Quad Wavefront OBJ exporter (f v1 v2 v3 v4)
 * - Pure ASCII FBX 7.4 exporter with PolygonVertexIndex 4-index loops (i0, i1, i2, ~i3)
 * - Complete state serialization/deserialization for SmartHome_Project.json
 */

// ----------------------------------------------------------------------------
// 1. Project Persistence System (Save / Load .json)
// ----------------------------------------------------------------------------

function serializeProjectData() {
    return {
        version: "1.0",
        appName: "SmartHome Digital Vastu",
        timestamp: new Date().toISOString(),
        plotType: state.plotType || 'proper',
        polygonVertices: JSON.parse(JSON.stringify(state.polygonVertices || [])),
        layers: JSON.parse(JSON.stringify(state.layers || {})),
        wallSettings: Object.assign({}, state.wallSettings || {}),
        offsetSettings: Object.assign({}, state.offsetSettings || {}),
        angleSnap: Object.assign({}, state.angleSnap || {}),
        dimensions: Object.assign({}, state.dimensions || { w: 30, l: 50 }),
        tiltDimensions: Object.assign({}, state.tiltDimensions || { front: 30, back: 32, left: 50, right: 52 }),
        roads: Object.assign({}, state.roads || { front: true, back: false, left: false, right: false }),
        door: state.door || 'front',
        constructionTier: state.constructionTier || 'standard',
        customCostRate: state.customCostRate || 1800,
        showRoof: !!state.showRoof,
        showVastu: !!state.showVastu,
        showDimensions: state.showDimensions !== false,
        stairSettings: Object.assign({}, state.stairSettings || {
            layout: 'u_shape',
            numSteps: 20,
            flightWidthFt: 3.0,
            autoCutout: true,
            flip: false,
            totalHeightFt: 11.0
        }),
        pillarSettings: Object.assign({}, state.pillarSettings || {
            shape: 'quad',
            w: 1.0,
            d: 2.0,
            diameter: 1.5,
            radius: 0.75,
            rotation: 0
        }),
        sunSimulation: Object.assign({}, state.sunSimulation || {
            hour: 12.0,
            interiorLightsManual: null
        }),
        compound: JSON.parse(JSON.stringify(state.compound || {})),
        outerBoundary: JSON.parse(JSON.stringify(state.outerBoundary || { enabled: false, sides: { front: true, back: true, left: true, right: true }, heightFt: 5.0 })),
        plinthHeightFt: Number(state.plinthHeightFt) || 0,
        wallHeightFt: Number(state.wallHeightFt) || 11,
        floorGhostingOpacity: state.floorGhostingOpacity !== undefined ? state.floorGhostingOpacity : 1.0,
        cameras: JSON.parse(JSON.stringify(state.cameras || [])),
        cameraPath: JSON.parse(JSON.stringify(state.cameraPath || [])),
        floors: (state.floors || []).map(f => {
            const { history, ...floorData } = f;
            return JSON.parse(JSON.stringify(floorData));
        }),
        elevationElements: JSON.parse(JSON.stringify(state.elevationElements || [])),
        modelingMeshes: JSON.parse(JSON.stringify(state.modelingMeshes || [])),
        currentFloorIndex: state.currentFloorIndex || 0
    };
}

function applyProjectData(data, silent = false) {
    if (!data) throw new Error("File content is empty or invalid JSON.");

    // 1. Restore Global State Properties
    if (data.plotType) state.plotType = data.plotType;
    if (data.polygonVertices) state.polygonVertices = JSON.parse(JSON.stringify(data.polygonVertices));
    if (data.layers) state.layers = Object.assign({}, state.layers, data.layers);
    if (data.wallSettings) state.wallSettings = Object.assign({}, state.wallSettings, data.wallSettings);
    if (data.offsetSettings) state.offsetSettings = Object.assign({}, state.offsetSettings, data.offsetSettings);
    if (data.angleSnap) state.angleSnap = Object.assign({}, state.angleSnap, data.angleSnap);
    if (data.dimensions) state.dimensions = Object.assign({}, data.dimensions);
    if (data.tiltDimensions) state.tiltDimensions = Object.assign({}, data.tiltDimensions);
    if (data.roads) state.roads = Object.assign({}, data.roads);
    if (data.door) state.door = data.door;
    if (data.constructionTier) state.constructionTier = data.constructionTier;
    if (data.customCostRate !== undefined) state.customCostRate = data.customCostRate;
    if (data.showRoof !== undefined) state.showRoof = !!data.showRoof;
    if (data.showVastu !== undefined) state.showVastu = !!data.showVastu;
    if (data.showDimensions !== undefined) state.showDimensions = !!data.showDimensions;
    if (data.stairSettings) state.stairSettings = Object.assign({}, data.stairSettings);
    if (data.pillarSettings) state.pillarSettings = Object.assign({}, data.pillarSettings);
    if (data.sunSimulation) {
        state.sunSimulation = Object.assign({}, data.sunSimulation);
        if (typeof updateSunSimulation === 'function') {
            updateSunSimulation(state.sunSimulation.hour !== undefined ? state.sunSimulation.hour : 12.0);
        }
    }
    if (data.compound) {
        state.compound = Object.assign({}, state.compound || {}, JSON.parse(JSON.stringify(data.compound)));
    }
    if (data.outerBoundary) {
        state.outerBoundary = Object.assign({}, state.outerBoundary || {}, JSON.parse(JSON.stringify(data.outerBoundary)));
    }
    if (data.plinthHeightFt !== undefined) {
        state.plinthHeightFt = Math.max(0, Number(data.plinthHeightFt) || 0);
    }
    if (data.wallHeightFt !== undefined) {
        state.wallHeightFt = Math.max(7, Math.min(25, Number(data.wallHeightFt) || 11));
    }
    if (data.floorGhostingOpacity !== undefined) {
        state.floorGhostingOpacity = Math.max(0.1, Math.min(1.0, Number(data.floorGhostingOpacity) || 1.0));
    }
    state.cameras = Array.isArray(data.cameras) ? JSON.parse(JSON.stringify(data.cameras)) : [];
    state.cameraPath = Array.isArray(data.cameraPath) ? JSON.parse(JSON.stringify(data.cameraPath)) : [];
    state.elevationElements = Array.isArray(data.elevationElements)
        ? JSON.parse(JSON.stringify(data.elevationElements))
        : [];
    state.modelingMeshes = Array.isArray(data.modelingMeshes)
        ? JSON.parse(JSON.stringify(data.modelingMeshes))
        : [];

    // 2. Restore Multi-Floor Array
    if (Array.isArray(data.floors) && data.floors.length > 0) {
        state.floors = data.floors.map(f => ({ ...f, history: [] }));
        state.currentFloorIndex = Math.min(data.currentFloorIndex || 0, state.floors.length - 1);
    }

    // 3. Synchronize All UI Inputs Across Steps
    syncUIFromState();

    // 4. Trigger Full Architectural Recalculation & Re-renders
    if (typeof calculateBoundary === 'function') calculateBoundary();
    if (typeof renderPolygonEdgeInputs === 'function') renderPolygonEdgeInputs();
    if (typeof renderLayerManagerUI === 'function') renderLayerManagerUI();
    if (typeof renderFloorButtons === 'function') renderFloorButtons();
    if (typeof renderChajjaList === 'function') renderChajjaList();
    if (typeof updateVastuList === 'function') updateVastuList();
    if (typeof updateCostEstimator === 'function') updateCostEstimator();
    if (typeof draw2D === 'function') draw2D();
    if (typeof generate3D === 'function') generate3D();

    if (!silent) {
        if (typeof showToast === 'function') showToast("Project successfully loaded!", "success");
    }
}

function saveProjectJSON() {
    try {
        const projectData = serializeProjectData();
        const jsonStr = JSON.stringify(projectData, null, 2);
        const baseName = (state.currentProjectName || 'SmartHome_Project').replace(/[^a-zA-Z0-9_-]/g, '_');
        downloadFile(jsonStr, `${baseName}.json`, "application/json");
    } catch (err) {
        console.error("Error saving project JSON:", err);
        if (typeof showToast === 'function') showToast("Failed to save project: " + err.message, "error");
    }
}

function loadProjectJSON(event) {
    const file = event.target && event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const data = typeof safeJsonParse === 'function' ? safeJsonParse(e.target.result, null) : JSON.parse(e.target.result);
            if (!data) throw new Error("Invalid or corrupt JSON file.");
            const execImport = () => {
                applyProjectData(data, true);

                const importedName = file.name ? file.name.replace(/\.json$/i, '') : 'Imported Project';
                state.currentProjectId = null;
                state.currentProjectName = importedName;
                if (typeof saveCurrentProject === 'function') saveCurrentProject(true);
                if (typeof openWorkspace === 'function') openWorkspace();
                if (typeof showToast === 'function') showToast(`Imported "${importedName}"`, 'success');
            };
            if (typeof window.runWithVastuLoader === 'function') {
                window.runWithVastuLoader('Opening Project...', execImport);
            } else {
                execImport();
            }
        } catch (err) {
            console.error("Error loading project JSON:", err);
            if (typeof showToast === 'function') showToast("Failed to load project: " + err.message, "error");
        }
    };
    reader.readAsText(file);
    // Reset file input so user can re-upload same file if desired
    event.target.value = '';
}

function syncUIFromState() {
    // Plot Dimensions
    const pw = document.getElementById('plot-width');
    const pl = document.getElementById('plot-length');
    if (pw && state.dimensions) pw.value = state.dimensions.w;
    if (pl && state.dimensions) pl.value = state.dimensions.l;

    // Tilt Dimensions
    const tf = document.getElementById('tilt-front');
    const tb = document.getElementById('tilt-back');
    const tl = document.getElementById('tilt-left');
    const tr = document.getElementById('tilt-right');
    if (tf && state.tiltDimensions) tf.value = state.tiltDimensions.front;
    if (tb && state.tiltDimensions) tb.value = state.tiltDimensions.back;
    if (tl && state.tiltDimensions) tl.value = state.tiltDimensions.left;
    if (tr && state.tiltDimensions) tr.value = state.tiltDimensions.right;

    // Roads Checkboxes
    ['front', 'back', 'left', 'right'].forEach(side => {
        const chk = document.getElementById(`road-${side}`);
        if (chk && state.roads) chk.checked = !!state.roads[side];
    });

    // Main Door Direction
    const doorSel = document.getElementById('door-direction');
    if (doorSel && state.door) doorSel.value = state.door;

    // Toggles
    const vastuChk = document.getElementById('vastu-toggle');
    if (vastuChk) vastuChk.checked = !!state.showVastu;

    const dimChk = document.getElementById('dimensions-toggle');
    if (dimChk) dimChk.checked = !!state.showDimensions;

    // Stair Settings UI
    if (state.stairSettings) {
        if (typeof selectStairLayout === 'function') selectStairLayout(state.stairSettings.layout || 'u_shape');
        if (typeof setStairSteps === 'function') setStairSteps(state.stairSettings.numSteps || 20);
        const stairCutout = document.getElementById('stair-auto-cutout');
        if (stairCutout) stairCutout.checked = state.stairSettings.autoCutout !== false;
        const stairFw = document.getElementById('stair-flight-width');
        if (stairFw) stairFw.value = String(state.stairSettings.flightWidthFt || 3.0);
    }

    // Pillar Settings UI
    if (state.pillarSettings) {
        if (typeof selectPillarShape === 'function') selectPillarShape(state.pillarSettings.shape || 'quad');
        const qSize = document.getElementById('pillar-quad-size');
        if (qSize && state.pillarSettings.w && state.pillarSettings.d) {
            qSize.value = `${state.pillarSettings.w}x${state.pillarSettings.d}`;
        }
        if (typeof changePillarDiameter === 'function') changePillarDiameter(state.pillarSettings.diameter || 1.5);
    }

    // Roof Toggle Button
    const btnRoof = document.getElementById('btn-toggle-roof');
    if (btnRoof) {
        if (state.showRoof) {
            btnRoof.classList.add('bg-blue-100', 'text-blue-700');
            btnRoof.classList.remove('bg-white', 'text-gray-700');
        } else {
            btnRoof.classList.remove('bg-blue-100', 'text-blue-700');
            btnRoof.classList.add('bg-white', 'text-gray-700');
        }
    }

    // Outer Boundary Controls
    if (state.outerBoundary) {
        const obChk = document.getElementById('outer-boundary-enable');
        if (obChk) obChk.checked = !!state.outerBoundary.enabled;
        const obContainer = document.getElementById('outer-boundary-settings-container');
        if (obContainer) obContainer.classList.toggle('hidden', !state.outerBoundary.enabled);
        if (state.outerBoundary.sides) {
            ['front', 'back', 'left', 'right'].forEach(side => {
                const el = document.getElementById(`ob-side-${side}`);
                if (el) el.checked = !!state.outerBoundary.sides[side];
            });
        }
        const obH = document.getElementById('outer-boundary-height');
        const obHVal = document.getElementById('outer-boundary-height-val');
        if (obH && state.outerBoundary.heightFt !== undefined) {
            obH.value = state.outerBoundary.heightFt;
            if (obHVal) obHVal.innerText = Number(state.outerBoundary.heightFt).toFixed(1) + ' ft';
        }
    }

    // Compound Wall & Gate Controls
    if (state.compound) {
        const cwToggle = document.getElementById('compound-wall-toggle');
        if (cwToggle) cwToggle.checked = !!state.compound.enabled;
        const cwBox = document.getElementById('compound-settings-container');
        if (cwBox) cwBox.classList.toggle('hidden', !state.compound.enabled);
    }

    // Plinth & Active Floor Height Controls
    const bsInp = document.getElementById('base-slab-height');
    const bsBadge = document.getElementById('base-slab-badge');
    if (bsInp) bsInp.value = String(state.plinthHeightFt || 0);
    if (bsBadge) bsBadge.textContent = state.plinthHeightFt ? `${state.plinthHeightFt} ft` : '0 ft (Ground)';
    const fhInp = document.getElementById('floor-height-input');
    const curFl = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    if (fhInp) fhInp.value = (curFl && curFl.wallHeightFt) || state.wallHeightFt || 11;

    // Sync Plot Type tabs AFTER all DOM inputs are populated so updateUI()->saveStateData() preserves restored state
    if (typeof setPlotType === 'function') setPlotType(state.plotType || 'proper');
}

// ----------------------------------------------------------------------------
// 2. Pure Quad Mesh Exporter Engine (Untriangulated 4-Vertex Polygons)
// ----------------------------------------------------------------------------

function getActiveHouseGroup() {
    return window.houseGroup || (typeof houseGroup !== 'undefined' ? houseGroup : null);
}

/**
 * Sanitizes an identifier for OBJ / FBX object, group, and material names.
 */
function sanitizeExportName(name, fallback = 'Element') {
    const clean = String(name || fallback).replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_');
    return clean || fallback;
}

/**
 * Extracts PBR/diffuse material metadata from a Three.js Mesh material.
 */
function extractMeshMaterialInfo(material) {
    const mat = Array.isArray(material) ? material[0] : material;
    if (!mat) {
        return { name: 'Mat_Default', r: 0.85, g: 0.85, b: 0.85, roughness: 0.7, metalness: 0.05, opacity: 1.0 };
    }
    const col = mat.color ? mat.color : new THREE.Color(0xd9d9d9);
    const r = Number.isFinite(col.r) ? col.r : 0.85;
    const g = Number.isFinite(col.g) ? col.g : 0.85;
    const b = Number.isFinite(col.b) ? col.b : 0.85;
    const hex = `${Math.round(r * 255).toString(16).padStart(2, '0')}${Math.round(g * 255).toString(16).padStart(2, '0')}${Math.round(b * 255).toString(16).padStart(2, '0')}`;
    return {
        name: `Mat_${hex}`,
        r, g, b,
        roughness: mat.roughness !== undefined ? mat.roughness : 0.7,
        metalness: mat.metalness !== undefined ? mat.metalness : 0.05,
        opacity: mat.opacity !== undefined ? mat.opacity : 1.0
    };
}

/**
 * Reconstructs every visible 3D architectural element into clean, well-formed meshes
 * with real-world foot coordinates, outward normals, UVs, and material metadata.
 * Cuboids and cylinders preserve pure 4-vertex Quad topology; arbitrary BufferGeometries
 * (polygon slabs, spheres, cones, cutouts) are also preserved so no detail is lost.
 */
function collectQuadMeshes() {
    const quadMeshes = [];
    const scale = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale;
    const scaleToFeet = 1 / ppf3D; // Standard 1 unit = 1 real-world foot
    const usedNames = new Set();

    function uniqueName(rawName) {
        const base = sanitizeExportName(rawName, 'Element');
        if (!usedNames.has(base)) {
            usedNames.add(base);
            return base;
        }
        let idx = 2;
        while (usedNames.has(`${base}_${idx}`)) idx++;
        const finalName = `${base}_${idx}`;
        usedNames.add(finalName);
        return finalName;
    }

    function computeFaceNormal(verts, face) {
        const v0 = verts[face[0]];
        const v1 = verts[face[1]];
        const v2 = verts[face[2]];
        const e1 = new THREE.Vector3().subVectors(v1, v0);
        const e2 = new THREE.Vector3().subVectors(v2, v0);
        const n = new THREE.Vector3().crossVectors(e1, e2);
        if (n.lengthSq() > 1e-10) n.normalize();
        else n.set(0, 1, 0);
        return n;
    }

    function addCuboid(name, floorName, width, height, depth, matrixWorld, matInfo) {
        const hw = width / 2;
        const hh = height / 2;
        const hd = depth / 2;

        // Exactly 8 corner vertices in local space
        const localVerts = [
            new THREE.Vector3(-hw, -hh, -hd), // 0: ---
            new THREE.Vector3( hw, -hh, -hd), // 1: +--
            new THREE.Vector3( hw,  hh, -hd), // 2: ++-
            new THREE.Vector3(-hw,  hh, -hd), // 3: -+-
            new THREE.Vector3(-hw, -hh,  hd), // 4: --+
            new THREE.Vector3( hw, -hh,  hd), // 5: +-+
            new THREE.Vector3( hw,  hh,  hd), // 6: +++
            new THREE.Vector3(-hw,  hh,  hd)  // 7: -++
        ];

        const worldVerts = localVerts.map(v => {
            const wv = v.clone().applyMatrix4(matrixWorld);
            return new THREE.Vector3(wv.x * scaleToFeet, wv.y * scaleToFeet, wv.z * scaleToFeet);
        });

        let faces = [
            [4, 5, 6, 7], // Front (+Z)
            [1, 0, 3, 2], // Back (-Z)
            [3, 7, 6, 2], // Top (+Y)
            [0, 1, 5, 4], // Bottom (-Y)
            [1, 2, 6, 5], // Right (+X)
            [0, 4, 7, 3]  // Left (-X)
        ];

        if (matrixWorld.determinant() < 0) {
            faces = faces.map(f => [f[0], f[3], f[2], f[1]]);
        }

        const faceNormals = faces.map(f => computeFaceNormal(worldVerts, f));
        const faceUVs = faces.map(() => [[0, 0], [1, 0], [1, 1], [0, 1]]);

        quadMeshes.push({
            name: uniqueName(name),
            floor: sanitizeExportName(floorName, 'Building'),
            vertices: worldVerts,
            faces: faces,
            faceNormals: faceNormals,
            faceUVs: faceUVs,
            material: matInfo
        });
    }

    function addQuadCylinder(name, floorName, radiusTop, radiusBottom, height, radialSegments = 16, matrixWorld, matInfo) {
        const segs = Math.max(4, radialSegments);
        const hh = height / 2;
        const localVerts = [];

        for (let i = 0; i < segs; i++) {
            const theta = (i / segs) * Math.PI * 2;
            localVerts.push(new THREE.Vector3(radiusBottom * Math.cos(theta), -hh, radiusBottom * Math.sin(theta)));
        }
        for (let i = 0; i < segs; i++) {
            const theta = (i / segs) * Math.PI * 2;
            localVerts.push(new THREE.Vector3(radiusTop * Math.cos(theta), hh, radiusTop * Math.sin(theta)));
        }

        const worldVerts = localVerts.map(v => {
            const wv = v.clone().applyMatrix4(matrixWorld);
            return new THREE.Vector3(wv.x * scaleToFeet, wv.y * scaleToFeet, wv.z * scaleToFeet);
        });

        let faces = [];
        const faceUVs = [];
        for (let i = 0; i < segs; i++) {
            const next = (i + 1) % segs;
            faces.push([i, next, segs + next, segs + i]);
            const u0 = i / segs;
            const u1 = (i + 1) / segs;
            faceUVs.push([[u0, 0], [u1, 0], [u1, 1], [u0, 1]]);
        }

        const halfSegs = Math.floor(segs / 2);
        for (let k = 0; k < halfSegs - 1; k++) {
            const i1 = (segs - 1 - k);
            const i2 = k;
            const i3 = k + 1;
            const i4 = (segs - 2 - k);
            if (radiusBottom > 1e-4) {
                faces.push([i1, i4, i3, i2]);
                faceUVs.push([[0, 0], [1, 0], [1, 1], [0, 1]]);
            }
            if (radiusTop > 1e-4) {
                faces.push([segs + i1, segs + i2, segs + i3, segs + i4]);
                faceUVs.push([[0, 0], [1, 0], [1, 1], [0, 1]]);
            }
        }

        if (matrixWorld.determinant() < 0) {
            faces = faces.map(f => [f[0], f[3], f[2], f[1]]);
        }

        const faceNormals = faces.map(f => computeFaceNormal(worldVerts, f));

        quadMeshes.push({
            name: uniqueName(name),
            floor: sanitizeExportName(floorName, 'Building'),
            vertices: worldVerts,
            faces: faces,
            faceNormals: faceNormals,
            faceUVs: faceUVs,
            material: matInfo
        });
    }

    function addBufferGeometry(name, floorName, geometry, matrixWorld, matInfo) {
        if (!geometry || !geometry.attributes || !geometry.attributes.position) return;
        const posAttr = geometry.attributes.position;
        const uvAttr = geometry.attributes.uv;
        const idxAttr = geometry.index;
        const count = posAttr.count;
        if (count === 0) return;

        const worldVerts = [];
        const vertUVs = [];
        for (let i = 0; i < count; i++) {
            const v = new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(matrixWorld);
            worldVerts.push(new THREE.Vector3(v.x * scaleToFeet, v.y * scaleToFeet, v.z * scaleToFeet));
            if (uvAttr) vertUVs.push([uvAttr.getX(i), uvAttr.getY(i)]);
            else vertUVs.push([0, 0]);
        }

        let faces = [];
        const faceUVs = [];
        const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(count / 3);
        const flipped = matrixWorld.determinant() < 0;

        for (let t = 0; t < triCount; t++) {
            const a = idxAttr ? idxAttr.getX(t * 3) : t * 3;
            const b = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
            const c = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
            const tri = flipped ? [a, c, b] : [a, b, c];
            faces.push(tri);
            faceUVs.push([vertUVs[tri[0]], vertUVs[tri[1]], vertUVs[tri[2]]]);
        }

        if (faces.length === 0) return;
        const faceNormals = faces.map(f => computeFaceNormal(worldVerts, f));

        quadMeshes.push({
            name: uniqueName(name),
            floor: sanitizeExportName(floorName, 'Building'),
            vertices: worldVerts,
            faces: faces,
            faceNormals: faceNormals,
            faceUVs: faceUVs,
            material: matInfo
        });
    }

    function exportMeshNode(node, floorName, partCounterRef) {
        if (!node.isMesh || !node.visible || !node.geometry) return;
        node.updateMatrixWorld(true);
        const matInfo = extractMeshMaterialInfo(node.material);
        const params = node.geometry.parameters;
        let objName = node.name || '';
        if (!objName) {
            const type = (node.userData && node.userData.type) || 'Element';
            objName = `${type}_${partCounterRef.count++}`;
        }

        if (node.geometry.type === 'BoxGeometry' && params) {
            addCuboid(objName, floorName, params.width, params.height, params.depth, node.matrixWorld, matInfo);
        } else if (node.geometry.type === 'CylinderGeometry' && params) {
            const rTop = params.radiusTop !== undefined ? params.radiusTop : 0.75 * ppf3D;
            const rBot = params.radiusBottom !== undefined ? params.radiusBottom : rTop;
            const h = params.height || (Number(state.wallHeightFt) || 11) * ppf3D;
            const segs = params.radialSegments || 16;
            if (node.userData && node.userData.type === 'asset_pillar') {
                addQuadCylinder(`Pillar_Circle_${partCounterRef.count++}`, floorName, rTop, rBot, h, segs, node.matrixWorld, matInfo);
            } else if (Math.abs(rTop - rBot) < 0.01 && rTop < 0.15 * ppf3D) {
                addCuboid(`Railing_${partCounterRef.count++}`, floorName, rTop * 2, h, rTop * 2, node.matrixWorld, matInfo);
            } else {
                addQuadCylinder(objName, floorName, rTop, rBot, h, segs, node.matrixWorld, matInfo);
            }
        } else {
            addBufferGeometry(objName, floorName, node.geometry, node.matrixWorld, matInfo);
        }
    }

    const hGroup = getActiveHouseGroup();
    if (hGroup) {
        hGroup.updateMatrixWorld(true);
        const siteCounter = { count: 1 };

        hGroup.children.forEach(child => {
            if (!child.visible) return;
            if (child.isGroup) {
                let floorName = 'Site_Elements';
                if (child.userData && child.userData.floorIndex !== undefined) {
                    const fIdx = child.userData.floorIndex;
                    const fl = state.floors && state.floors[fIdx];
                    floorName = fl ? `Floor_${fIdx}_${fl.name || 'Level'}` : `Floor_${fIdx}`;
                } else if (child.name) {
                    floorName = child.name;
                }
                const partCounter = { count: 1 };
                child.traverse(node => {
                    // Skip meshes inside hidden sub-groups
                    let p = node;
                    while (p && p !== child) {
                        if (p.visible === false) return;
                        p = p.parent;
                    }
                    exportMeshNode(node, floorName, partCounter);
                });
            } else if (child.isMesh && child.geometry) {
                const isRoof = child.userData && child.userData.isRoofSlab;
                const floorName = isRoof ? 'Floor_Roof' : 'Site_Ground';
                exportMeshNode(child, floorName, siteCounter);
            }
        });
    }

    return quadMeshes;
}

// ----------------------------------------------------------------------------
// 3. Wavefront Quad OBJ Generator (with UVs, Normals & Material Groups)
// ----------------------------------------------------------------------------

function generateQuadOBJ(quadMeshes) {
    let output = "# Wavefront OBJ File - Exported by SmartHome Architectural Exporter\n";
    output += "# High-Quality Quad/Polygon Topology with UVs (vt), Normals (vn) & Materials\n";
    output += "# Units: Feet (1 unit = 1.0 ft)\n\n";

    let vertexOffset = 1;
    let uvOffset = 1;
    let normalOffset = 1;
    let currentFloor = "";

    quadMeshes.forEach(mesh => {
        if (mesh.floor !== currentFloor) {
            currentFloor = mesh.floor;
            output += `g ${currentFloor}\n`;
        }

        output += `o ${mesh.name}\n`;
        if (mesh.material && mesh.material.name) {
            output += `usemtl ${mesh.material.name}\n`;
        }

        // Vertices (v x y z)
        mesh.vertices.forEach(v => {
            output += `v ${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)}\n`;
        });

        // Normals (vn nx ny nz)
        const normals = mesh.faceNormals || [];
        normals.forEach(n => {
            output += `vn ${n.x.toFixed(4)} ${n.y.toFixed(4)} ${n.z.toFixed(4)}\n`;
        });

        // UVs (vt u v) & Faces (f v/vt/vn ...)
        const uvs = mesh.faceUVs || [];
        let localUvCount = 0;
        mesh.faces.forEach((f, fIdx) => {
            const fUvs = uvs[fIdx] || f.map(() => [0, 0]);
            fUvs.forEach(uv => {
                output += `vt ${uv[0].toFixed(4)} ${uv[1].toFixed(4)}\n`;
            });
            const vnIdx = normalOffset + fIdx;
            const tokens = f.map((vIdx, k) => {
                const v = vIdx + vertexOffset;
                const vt = uvOffset + localUvCount + k;
                return `${v}/${vt}/${vnIdx}`;
            });
            output += `f ${tokens.join(' ')}\n`;
            localUvCount += f.length;
        });

        vertexOffset += mesh.vertices.length;
        normalOffset += normals.length;
        uvOffset += localUvCount;
        output += "\n";
    });

    return output;
}

// ----------------------------------------------------------------------------
// 4. Autodesk ASCII FBX 7.4 Quad Generator
// ----------------------------------------------------------------------------

function generateQuadFBX(quadMeshes) {
    const time = new Date();
    const year = time.getFullYear();
    const month = time.getMonth() + 1;
    const day = time.getDate();
    const hour = time.getHours();
    const minute = time.getMinutes();
    const second = time.getSeconds();

    // Group meshes by floor hierarchy
    const floorGroups = {};
    quadMeshes.forEach(m => {
        if (!floorGroups[m.floor]) floorGroups[m.floor] = [];
        floorGroups[m.floor].push(m);
    });

    const floorNames = Object.keys(floorGroups);
    let idCounter = 1000;
    const floorIds = {};
    floorNames.forEach(fn => {
        floorIds[fn] = idCounter++;
    });

    // Collect unique materials
    const materialMap = {};
    quadMeshes.forEach(m => {
        const mat = m.material || { name: 'Mat_Default', r: 0.85, g: 0.85, b: 0.85, roughness: 0.7 };
        if (!materialMap[mat.name]) {
            materialMap[mat.name] = { id: idCounter++, info: mat };
        }
    });
    const materialList = Object.values(materialMap);

    const meshData = [];
    quadMeshes.forEach(m => {
        const modelId = idCounter++;
        const geomId = idCounter++;
        const matName = (m.material && m.material.name) || 'Mat_Default';
        meshData.push({
            mesh: m,
            modelId: modelId,
            geomId: geomId,
            floorId: floorIds[m.floor],
            matId: materialMap[matName].id
        });
    });

    let s = `; FBX 7.4.0 project file
; Created by SmartHome Architectural Exporter
; High-Quality Quad/Polygon Topology with Normals, UVs & Materials
; --------------------------------------------------

FBXHeaderExtension:  {
\tFBXHeaderVersion: 1003
\tFBXVersion: 7400
\tCreationTimeStamp:  {
\t\tVersion: 1000
\t\tYear: ${year}
\t\tMonth: ${month}
\t\tDay: ${day}
\t\tHour: ${hour}
\t\tMinute: ${minute}
\t\tSecond: ${second}
\t\tMillisecond: 0
\t}
\tCreator: "SmartHome Architectural Exporter"
}

GlobalSettings:  {
\tVersion: 1000
\tProperties70:  {
\t\tP: "UpAxis", "int", "Integer", "",1
\t\tP: "UpAxisSign", "int", "Integer", "",1
\t\tP: "FrontAxis", "int", "Integer", "",2
\t\tP: "FrontAxisSign", "int", "Integer", "",1
\t\tP: "CoordAxis", "int", "Integer", "",0
\t\tP: "CoordAxisSign", "int", "Integer", "",1
\t\tP: "UnitScaleFactor", "double", "Number", "",30.48
\t}
}

Documents:  {
\tCount: 1
\tDocument: 100, "", "Scene" {
\t\tProperties70:  {
\t\t\tP: "SourceObject", "object", "", ""
\t\t\tP: "ActiveAnimStackName", "KString", "", "", ""
\t\t}
\t\tRootNode: 0
\t}
}

References:  {
}

Definitions:  {
\tVersion: 100
\tCount: ${1 + floorNames.length + meshData.length * 2 + materialList.length}
\tObjectType: "GlobalSettings" {
\t\tCount: 1
\t}
\tObjectType: "Model" {
\t\tCount: ${floorNames.length + meshData.length}
\t\tPropertyTemplate: "FbxNode" {
\t\t\tProperties70:  {
\t\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
\t\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0
\t\t\t\tP: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1
\t\t\t}
\t\t}
\t}
\tObjectType: "Geometry" {
\t\tCount: ${meshData.length}
\t\tPropertyTemplate: "FbxMesh" {
\t\t\tProperties70:  {
\t\t\t\tP: "Color", "ColorRGB", "Color", "",0.8,0.8,0.8
\t\t\t}
\t\t}
\t}
\tObjectType: "Material" {
\t\tCount: ${materialList.length}
\t\tPropertyTemplate: "FbxSurfacePhong" {
\t\t\tProperties70:  {
\t\t\t\tP: "ShadingModel", "KString", "", "", "Phong"
\t\t\t\tP: "DiffuseColor", "Color", "", "A",0.8,0.8,0.8
\t\t\t}
\t\t}
\t}
}

Objects:  {
`;

    // Materials
    materialList.forEach(mat => {
        const info = mat.info;
        const shininess = Math.max(2, Math.round((1 - (info.roughness || 0.7)) * 64));
        s += `\tMaterial: ${mat.id}, "Material::${info.name}", "" {\n`;
        s += `\t\tVersion: 102\n`;
        s += `\t\tShadingModel: "phong"\n`;
        s += `\t\tMultiLayer: 0\n`;
        s += `\t\tProperties70:  {\n`;
        s += `\t\t\tP: "DiffuseColor", "Color", "", "A",${info.r.toFixed(4)},${info.g.toFixed(4)},${info.b.toFixed(4)}\n`;
        s += `\t\t\tP: "ShininessExponent", "Number", "", "A",${shininess}\n`;
        s += `\t\t\tP: "Opacity", "Number", "", "A",${(info.opacity !== undefined ? info.opacity : 1).toFixed(4)}\n`;
        s += `\t\t}\n`;
        s += `\t}\n`;
    });

    // Floor Null Parent Models
    floorNames.forEach(fn => {
        const fid = floorIds[fn];
        s += `\tModel: ${fid}, "Model::${fn}", "Null" {\n`;
        s += `\t\tVersion: 232\n`;
        s += `\t\tProperties70:  {\n`;
        s += `\t\t\tP: "InheritType", "enum", "", "",1\n`;
        s += `\t\t}\n`;
        s += `\t\tShading: T\n`;
        s += `\t\tCulling: "CullingOff"\n`;
        s += `\t}\n`;
    });

    // Individual Architectural Mesh Models & Geometries
    meshData.forEach(md => {
        const m = md.mesh;
        s += `\tModel: ${md.modelId}, "Model::${m.name}", "Mesh" {\n`;
        s += `\t\tVersion: 232\n`;
        s += `\t\tProperties70:  {\n`;
        s += `\t\t\tP: "InheritType", "enum", "", "",1\n`;
        s += `\t\t}\n`;
        s += `\t\tShading: T\n`;
        s += `\t\tCulling: "CullingOff"\n`;
        s += `\t}\n`;

        // Vertices flat array (x, y, z)
        const vArr = [];
        m.vertices.forEach(v => {
            vArr.push(v.x.toFixed(4), v.y.toFixed(4), v.z.toFixed(4));
        });

        // PolygonVertexIndex: N-index polygon loops with bitwise-negated last index (-i - 1)
        const polyArr = [];
        const normArr = [];
        const uvArr = [];
        const uvIdxArr = [];
        let uvCounter = 0;

        m.faces.forEach((f, fIdx) => {
            for (let k = 0; k < f.length; k++) {
                polyArr.push(k === f.length - 1 ? (-f[k] - 1) : f[k]);
                const n = (m.faceNormals && m.faceNormals[fIdx]) || { x: 0, y: 1, z: 0 };
                normArr.push(n.x.toFixed(4), n.y.toFixed(4), n.z.toFixed(4));
                const uv = (m.faceUVs && m.faceUVs[fIdx] && m.faceUVs[fIdx][k]) || [0, 0];
                uvArr.push(uv[0].toFixed(4), uv[1].toFixed(4));
                uvIdxArr.push(uvCounter++);
            }
        });

        s += `\tGeometry: ${md.geomId}, "Geometry::${m.name}", "Mesh" {\n`;
        s += `\t\tVertices: *${vArr.length} {\n`;
        s += `\t\t\ta: ${vArr.join(',')}\n`;
        s += `\t\t}\n`;
        s += `\t\tPolygonVertexIndex: *${polyArr.length} {\n`;
        s += `\t\t\ta: ${polyArr.join(',')}\n`;
        s += `\t\t}\n`;
        s += `\t\tGeometryVersion: 124\n`;
        s += `\t\tLayerElementNormal: 0 {\n`;
        s += `\t\t\tVersion: 101\n`;
        s += `\t\t\tName: ""\n`;
        s += `\t\t\tMappingInformationType: "ByPolygonVertex"\n`;
        s += `\t\t\tReferenceInformationType: "Direct"\n`;
        s += `\t\t\tNormals: *${normArr.length} {\n`;
        s += `\t\t\t\ta: ${normArr.join(',')}\n`;
        s += `\t\t\t}\n`;
        s += `\t\t}\n`;
        s += `\t\tLayerElementUV: 0 {\n`;
        s += `\t\t\tVersion: 101\n`;
        s += `\t\t\tName: "UVMap"\n`;
        s += `\t\t\tMappingInformationType: "ByPolygonVertex"\n`;
        s += `\t\t\tReferenceInformationType: "IndexToDirect"\n`;
        s += `\t\t\tUV: *${uvArr.length} {\n`;
        s += `\t\t\t\ta: ${uvArr.join(',')}\n`;
        s += `\t\t\t}\n`;
        s += `\t\t\tUVIndex: *${uvIdxArr.length} {\n`;
        s += `\t\t\t\ta: ${uvIdxArr.join(',')}\n`;
        s += `\t\t\t}\n`;
        s += `\t\t}\n`;
        s += `\t\tLayerElementMaterial: 0 {\n`;
        s += `\t\t\tVersion: 101\n`;
        s += `\t\t\tName: ""\n`;
        s += `\t\t\tMappingInformationType: "AllSame"\n`;
        s += `\t\t\tReferenceInformationType: "IndexToDirect"\n`;
        s += `\t\t\tMaterials: *1 {\n`;
        s += `\t\t\t\ta: 0\n`;
        s += `\t\t\t}\n`;
        s += `\t\t}\n`;
        s += `\t\tLayer: 0 {\n`;
        s += `\t\t\tVersion: 100\n`;
        s += `\t\t\tLayerElement:  {\n\t\t\t\tType: "LayerElementNormal"\n\t\t\t\tTypedIndex: 0\n\t\t\t}\n`;
        s += `\t\t\tLayerElement:  {\n\t\t\t\tType: "LayerElementMaterial"\n\t\t\t\tTypedIndex: 0\n\t\t\t}\n`;
        s += `\t\t\tLayerElement:  {\n\t\t\t\tType: "LayerElementUV"\n\t\t\t\tTypedIndex: 0\n\t\t\t}\n`;
        s += `\t\t}\n`;
        s += `\t}\n`;
    });

    s += `}\n\nConnections:  {\n`;

    // Floor Models connected to RootNode 0
    floorNames.forEach(fn => {
        const fid = floorIds[fn];
        s += `\tC: "OO", ${fid}, 0\n`;
    });

    // Mesh Models connected to Floor Models, Geometries & Materials to Mesh Models
    meshData.forEach(md => {
        s += `\tC: "OO", ${md.modelId}, ${md.floorId}\n`;
        s += `\tC: "OO", ${md.geomId}, ${md.modelId}\n`;
        s += `\tC: "OO", ${md.matId}, ${md.modelId}\n`;
    });

    s += `}\n`;

    return s;
}

// ----------------------------------------------------------------------------
// 5. Download Triggers
// ----------------------------------------------------------------------------

function downloadFile(content, fileName, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function exportQuadOBJ() {
    const hGroup = getActiveHouseGroup();
    if (state.is3DDirty || !hGroup || hGroup.children.length === 0) {
        if (typeof generate3D === 'function') generate3D(true);
    }
    const quadMeshes = collectQuadMeshes();
    if (!quadMeshes || quadMeshes.length === 0) {
        if (typeof showToast === 'function') showToast("No 3D architectural geometry found to export. Switch to 3D view first.", "warning");
        return;
    }
    const objText = generateQuadOBJ(quadMeshes);
    downloadFile(objText, "SmartHome_Building_Quads.obj", "text/plain");
}

function exportQuadFBX() {
    const hGroup = getActiveHouseGroup();
    if (state.is3DDirty || !hGroup || hGroup.children.length === 0) {
        if (typeof generate3D === 'function') generate3D(true);
    }
    const quadMeshes = collectQuadMeshes();
    if (!quadMeshes || quadMeshes.length === 0) {
        if (typeof showToast === 'function') showToast("No 3D architectural geometry found to export. Switch to 3D view first.", "warning");
        return;
    }
    const fbxText = generateQuadFBX(quadMeshes);
    downloadFile(fbxText, "SmartHome_Building_Quads.fbx", "text/plain");
}

function exportGLB() {
    if (typeof THREE === 'undefined' || typeof THREE.GLTFExporter === 'undefined') {
        if (typeof showToast === 'function') showToast('GLTFExporter library is not loaded. Please ensure Three.js GLTFExporter is included.', 'error');
        return;
    }
    let hGroup = getActiveHouseGroup();
    if (state.is3DDirty || !hGroup || hGroup.children.length === 0) {
        if (typeof generate3D === 'function') generate3D(true);
        hGroup = getActiveHouseGroup();
    }
    if (!hGroup || hGroup.children.length === 0) {
        if (typeof showToast === 'function') showToast('No 3D architectural geometry found to export. Switch to 3D view first.', 'warning');
        return;
    }
    const exporter = new THREE.GLTFExporter();
    const options = {
        binary: true,
        embedImages: true,
        onlyVisible: true
    };
    if (typeof showToast === 'function') showToast('Exporting high-fidelity binary GLB model in real-world meters...', 'info');

    // Wrap in a scaled root group so GLB output is in standard glTF meters (1 ft = 0.3048 m)
    const ppf3D = (state.pixelsPerFoot || 15) * 0.5;
    const metersPerUnit = 0.3048 / ppf3D;
    const exportRoot = new THREE.Group();
    exportRoot.name = 'SmartHome_Building';
    const clonedHouse = hGroup.clone(true);

    // Remove scene lights from export clone so Three.js r128 GLTFExporter never throws on them
    const lightsToRemove = [];
    clonedHouse.traverse(obj => {
        if (obj && obj.isLight) lightsToRemove.push(obj);
    });
    lightsToRemove.forEach(l => { if (l.parent) l.parent.remove(l); });

    clonedHouse.scale.multiplyScalar(metersPerUnit);
    exportRoot.add(clonedHouse);
    exportRoot.updateMatrixWorld(true);

    const onDone = function (result) {
        const isBinary = result instanceof ArrayBuffer;
        const blob = isBinary
            ? new Blob([result], { type: 'model/gltf-binary' })
            : new Blob([JSON.stringify(result, null, 2)], { type: 'model/gltf+json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = isBinary ? 'SmartHome_3D_Model.glb' : 'SmartHome_3D_Model.gltf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        if (typeof showToast === 'function') showToast('3D GLB model downloaded successfully!', 'success');
    };
    const onError = function (error) {
        console.error('An error happened during GLB export:', error);
        if (typeof showToast === 'function') showToast('GLB export failed: ' + (error && error.message ? error.message : error), 'error');
    };

    try {
        // Three.js r128 GLTFExporter.parse takes 3 args (input, onDone, options); r132+ takes 4 args
        if (exporter.parse.length <= 3) {
            exporter.parse(exportRoot, onDone, options);
        } else {
            exporter.parse(exportRoot, onDone, onError, options);
        }
    } catch (err) {
        onError(err);
    }
}

// Global Exports
window.saveProjectJSON = saveProjectJSON;
window.loadProjectJSON = loadProjectJSON;
window.exportQuadOBJ = exportQuadOBJ;
window.exportQuadFBX = exportQuadFBX;
window.exportGLB = exportGLB;

