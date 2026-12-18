/**
 * ============================================================================
 * modelingStudio.js - Vastu Arc Professional Maya-Style 3D Modeling Studio
 * ============================================================================
 * Powered by TopoMesh (Stage 1), TopoOps (Stages 2-3), and ModelingAdvanced (Stages 4-6).
 * Integrates seamlessly with state.modelingMeshes, exporter.js, and 3D Orbit.
 */
(function () {
    'use strict';

    let msScene = null;
    let msCamera = null;
    let msPerspCam = null;
    let msOrthoCam = null;
    let msRenderer = null;
    let msOrbit = null;
    let msGridHelper = null;
    let msAxesHelper = null;
    let msObjectGroup = null;
    let msComponentOverlay = null;
    let msGizmoGroup = null;
    let msMeasureGroup = null;
    let msRefGroup = null;
    let msInitialized = false;
    let msAnimId = null;

    // Studio state
    let componentMode = 'object'; // 'object' | 'vertex' | 'edge' | 'face'
    let xformMode = 'move';       // 'move' | 'rotate' | 'scale'
    let shadingMode = 'wire_shaded'; // 'shaded' | 'wireframe' | 'wire_shaded' | 'xray' | 'smooth'
    let snapGrid = true;
    let snapVertex = false;
    let softSelectEnabled = false;
    let softSelectRadius = 2.0;
    let unitMode = 'ft'; // 'ft' | 'm' | 'cm' | 'mm' | 'in'
    let measureActive = false;
    let measurePoints = [];

    // Selection state
    let selectedObjIds = [];
    let selectedVertIds = [];
    let selectedEdgeKeys = [];
    let selectedFaceIds = [];

    // Runtime Three.js mesh lookup
    const runtimeObjects = new Map(); // id -> { group, meshObj, wireObj, data }

    // Gizmo drag state
    let activeGizmoAxis = null;
    let isDraggingGizmo = false;
    let dragPlane = null;
    let dragStartHit = null;
    let dragSnapshot = null;

    // Undo / Redo stacks
    const undoStack = [];
    const redoStack = [];
    const MAX_UNDO = 40;

    const UNIT_FACTORS = { ft: 1, m: 0.3048, cm: 30.48, mm: 304.8, in: 12 };

    function ensureStateStore() {
        if (typeof state === 'undefined') return [];
        if (!Array.isArray(state.modelingMeshes)) state.modelingMeshes = [];
        return state.modelingMeshes;
    }

    function getPrimaryObject() {
        const list = ensureStateStore();
        if (selectedObjIds.length === 0) return null;
        return list.find(o => o.id === selectedObjIds[0]) || null;
    }

    function pushUndoSnapshot() {
        const list = ensureStateStore();
        undoStack.push(JSON.stringify(list));
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack.length = 0;
    }

    function undo() {
        if (undoStack.length === 0) {
            if (typeof showToast === 'function') showToast('Nothing to undo', 'info');
            return;
        }
        redoStack.push(JSON.stringify(ensureStateStore()));
        state.modelingMeshes = JSON.parse(undoStack.pop());
        clearComponentSelection();
        rebuildSceneObjects();
        refreshUI();
    }

    function redo() {
        if (redoStack.length === 0) {
            if (typeof showToast === 'function') showToast('Nothing to redo', 'info');
            return;
        }
        undoStack.push(JSON.stringify(ensureStateStore()));
        state.modelingMeshes = JSON.parse(redoStack.pop());
        clearComponentSelection();
        rebuildSceneObjects();
        refreshUI();
    }

    function clearComponentSelection() {
        selectedVertIds = [];
        selectedEdgeKeys = [];
        selectedFaceIds = [];
    }

    function nextId(prefix = 'ms') {
        return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    }

    function createDefaultMeshRecord(topoMesh, opts = {}) {
        const bbox = topoMesh.computeBoundingBox();
        // Lift so bottom rests on y=0 by default if requested
        if (opts.restOnGround !== false) {
            const lift = -bbox.min.y;
            for (const v of topoMesh.vertices) v.y += lift;
        }
        return {
            id: nextId('mesh'),
            name: topoMesh.name || 'PolyObject',
            visible: true,
            locked: false,
            parentId: null,
            position: opts.position || { x: 0, y: 0, z: 0 },
            rotation: opts.rotation || { x: 0, y: 0, z: 0 },
            scale: opts.scale || { x: 1, y: 1, z: 1 },
            material: opts.material || { color: '#cbd5e1', roughness: 0.55, metalness: 0.1 },
            topo: topoMesh.serialize()
        };
    }

    function addPrimitive(kind) {
        if (typeof TopoMesh !== 'function') return;
        pushUndoSnapshot();
        let tm;
        if (kind === 'cube') tm = TopoMesh.fromCube(4, 4, 4, 1, 1, 1, 'PolyCube');
        else if (kind === 'wall') tm = TopoMesh.fromCube(12, 10, 0.75, 2, 2, 1, 'PolyWall');
        else if (kind === 'sphere') tm = TopoMesh.fromSphere(2.2, 16, 12, 'PolySphere');
        else if (kind === 'cylinder') tm = TopoMesh.fromCylinder(1.5, 4.5, 16, 2, true, 'PolyCylinder');
        else if (kind === 'plane') tm = TopoMesh.fromPlane(8, 8, 4, 4, 'PolyPlane');
        else if (kind === 'arch') {
            const c = new ModelingAdvanced.CurveObject('ArchProf', 'ep', [
                { x: 1.5, y: 0, z: 0 },
                { x: 1.5, y: 3, z: 0 },
                { x: 0.9, y: 4.5, z: 0 },
                { x: 0.2, y: 5, z: 0 }
            ]);
            tm = ModelingAdvanced.revolveCurve(c, { axis: 'y', segments: 16, angle: Math.PI });
            tm.name = 'ArchMesh';
        } else {
            tm = TopoMesh.fromCube(3, 3, 3, 1, 1, 1, 'PolyCube');
        }
        const rec = createDefaultMeshRecord(tm);
        ensureStateStore().push(rec);
        selectedObjIds = [rec.id];
        clearComponentSelection();
        rebuildSceneObjects();
        refreshUI();
        if (typeof showToast === 'function') showToast(`Created ${rec.name}`, 'success');
    }

    function createCurveSurfacePreset(op) {
        if (typeof ModelingAdvanced !== 'object') return;
        let tm;
        if (op === 'revolve') {
            const prof = new ModelingAdvanced.CurveObject('ColumnProfile', 'ep', [
                { x: 0.9, y: 0, z: 0 },
                { x: 0.65, y: 0.6, z: 0 },
                { x: 0.55, y: 4.5, z: 0 },
                { x: 0.85, y: 5.2, z: 0 }
            ]);
            tm = ModelingAdvanced.revolveCurve(prof, { axis: 'y', segments: 20 });
            tm.name = 'RevolvedColumn';
        } else if (op === 'extrude_curve') {
            const wave = new ModelingAdvanced.CurveObject('WaveWall', 'ep', [
                { x: -5, y: 0, z: 0 },
                { x: -1.5, y: 0, z: 1.8 },
                { x: 1.5, y: 0, z: -1.8 },
                { x: 5, y: 0, z: 0 }
            ]);
            tm = ModelingAdvanced.extrudeCurve(wave, { distance: 6, dir: { x: 0, y: 1, z: 0 }, uSegs: 24 });
            tm.name = 'WaveFacade';
        } else if (op === 'loft') {
            const c1 = new ModelingAdvanced.CurveObject('BottomArc', 'ep', [
                { x: -4, y: 0, z: 0 }, { x: 0, y: 0, z: 2.2 }, { x: 4, y: 0, z: 0 }
            ]);
            const c2 = new ModelingAdvanced.CurveObject('TopArc', 'ep', [
                { x: -4, y: 4, z: 0 }, { x: 0, y: 4, z: 0.5 }, { x: 4, y: 4, z: 0 }
            ]);
            tm = ModelingAdvanced.loftCurves(c1, c2, { uSegs: 20 });
            tm.name = 'LoftedFacade';
        } else if (op === 'sweep') {
            const path = new ModelingAdvanced.CurveObject('RailPath', 'ep', [
                { x: -4, y: 0, z: 0 }, { x: 0, y: 2.5, z: 2 }, { x: 4, y: 4, z: 0 }
            ]);
            const prof = new ModelingAdvanced.CurveObject('Profile', 'ep', [
                { x: -0.3, y: -0.3, z: 0 }, { x: 0.3, y: -0.3, z: 0 }, { x: 0.3, y: 0.3, z: 0 }, { x: -0.3, y: 0.3, z: 0 }
            ], true);
            tm = ModelingAdvanced.sweepMesh(prof, path, { pathSegs: 20, profileSegs: 8 });
            tm.name = 'SweptBeam';
        }
        if (tm) {
            pushUndoSnapshot();
            const rec = createDefaultMeshRecord(tm);
            ensureStateStore().push(rec);
            selectedObjIds = [rec.id];
            clearComponentSelection();
            rebuildSceneObjects();
            refreshUI();
        }
    }

    // ==================== MODELING COMMANDS ====================
    function runMeshOp(opName, params = {}) {
        const obj = getPrimaryObject();
        if (!obj) {
            if (typeof showToast === 'function') showToast('Select an object first', 'warning');
            return;
        }
        if (obj.locked) {
            if (typeof showToast === 'function') showToast('Object is locked', 'warning');
            return;
        }
        const tm = TopoMesh.deserialize(obj.topo);
        pushUndoSnapshot();

        if (opName === 'extrude') {
            if (componentMode === 'edge' && selectedEdgeKeys.length > 0) {
                TopoOps.extrudeEdges(tm, selectedEdgeKeys, { distance: params.distance || 1.0 });
            } else {
                const fids = selectedFaceIds.length > 0 ? selectedFaceIds : (tm.faces[0] ? [tm.faces[0].id] : []);
                const res = TopoOps.extrudeFaces(tm, fids, { distance: params.distance !== undefined ? params.distance : 1.0, offset: params.offset || 0 });
                selectedFaceIds = res.newFaceIds;
            }
        } else if (opName === 'inset') {
            const fids = selectedFaceIds.length > 0 ? selectedFaceIds : (tm.faces[0] ? [tm.faces[0].id] : []);
            const res = TopoOps.insetFaces(tm, fids, { inset: params.inset || 0.25 });
            selectedFaceIds = res.newFaceIds;
        } else if (opName === 'bevel') {
            const eks = selectedEdgeKeys.length > 0 ? selectedEdgeKeys : Array.from(tm.buildAdjacency().edges.keys()).slice(0, 1);
            TopoOps.bevelEdges(tm, eks, { width: params.width || 0.25, segments: params.segments || 2 });
            selectedEdgeKeys = [];
        } else if (opName === 'edge_loop') {
            const ek = selectedEdgeKeys[0] || Array.from(tm.buildAdjacency().edges.keys())[0];
            if (ek) {
                const res = TopoOps.insertEdgeLoop(tm, ek, 0.5);
                selectedEdgeKeys = res.newEdgeKeys;
            }
        } else if (opName === 'poke') {
            const fids = selectedFaceIds.length > 0 ? selectedFaceIds : tm.faces.map(f => f.id);
            const res = TopoOps.pokeFaces(tm, fids);
            selectedFaceIds = res.newFaceIds;
        } else if (opName === 'fill_hole') {
            const diag = tm.validateTopology();
            if (diag.boundaryEdges.length > 0) {
                TopoOps.fillHole(tm, selectedEdgeKeys[0] || diag.boundaryEdges[0]);
            }
        } else if (opName === 'merge_verts') {
            if (selectedVertIds.length >= 2) {
                const keep = TopoOps.mergeVertices(tm, selectedVertIds, 'center');
                selectedVertIds = keep ? [keep] : [];
            } else {
                TopoOps.mergeByDistance(tm, 1e-3);
            }
        } else if (opName === 'collapse') {
            if (selectedEdgeKeys.length > 0) {
                TopoOps.collapseEdges(tm, selectedEdgeKeys);
                selectedEdgeKeys = [];
            }
        } else if (opName === 'delete_comp') {
            TopoOps.deleteComponents(tm, { vertIds: selectedVertIds, edgeKeys: selectedEdgeKeys, faceIds: selectedFaceIds });
            clearComponentSelection();
        } else if (opName === 'reverse_normals') {
            const fids = selectedFaceIds.length > 0 ? selectedFaceIds : tm.faces.map(f => f.id);
            fids.forEach(fid => tm.reverseFaceNormal(fid));
        } else if (opName === 'recalc_normals') {
            tm.recalculateNormals();
        } else if (opName === 'subdivide') {
            const sub = ModelingAdvanced.catmullClarkSubdivide(tm, 1);
            obj.topo = sub.serialize();
            clearComponentSelection();
            rebuildSceneObjects();
            refreshUI();
            return;
        } else if (opName === 'cleanup') {
            ModelingAdvanced.cleanupMesh(tm);
        } else if (opName === 'mirror_x') {
            TopoOps.mirrorSymmetry(tm, 'x', 1e-3);
        } else if (opName === 'separate') {
            if (selectedFaceIds.length > 0 && selectedFaceIds.length < tm.faces.length) {
                const part = TopoOps.separateFaces(tm, selectedFaceIds, true);
                const newRec = createDefaultMeshRecord(part, {
                    restOnGround: false,
                    position: { ...obj.position },
                    rotation: { ...obj.rotation },
                    scale: { ...obj.scale },
                    material: { ...obj.material }
                });
                ensureStateStore().push(newRec);
                clearComponentSelection();
            }
        } else if (['bend', 'twist', 'flare', 'sine', 'squash'].includes(opName)) {
            ModelingAdvanced.applyDeformer(tm, { type: opName, strength: params.strength !== undefined ? params.strength : 0.65, axis: 'y' });
        }

        obj.topo = tm.serialize();
        rebuildSceneObjects();
        refreshUI();
    }

    function runBoolean(op) {
        const list = ensureStateStore();
        if (selectedObjIds.length < 2) {
            if (typeof showToast === 'function') showToast('Shift+Click 2 objects in viewport/Outliner for Boolean', 'warning');
            return;
        }
        const objA = list.find(o => o.id === selectedObjIds[0]);
        const objB = list.find(o => o.id === selectedObjIds[1]);
        if (!objA || !objB) return;

        pushUndoSnapshot();
        const bakeWorld = (rec) => {
            const tm = TopoMesh.deserialize(rec.topo);
            const rx = (rec.rotation.x || 0) * Math.PI / 180;
            const ry = (rec.rotation.y || 0) * Math.PI / 180;
            const rz = (rec.rotation.z || 0) * Math.PI / 180;
            const euler = new THREE.Euler(rx, ry, rz);
            const mat = new THREE.Matrix4().compose(
                new THREE.Vector3(rec.position.x, rec.position.y, rec.position.z),
                new THREE.Quaternion().setFromEuler(euler),
                new THREE.Vector3(rec.scale.x, rec.scale.y, rec.scale.z)
            );
            const v3 = new THREE.Vector3();
            for (const v of tm.vertices) {
                v3.set(v.x, v.y, v.z).applyMatrix4(mat);
                v.x = v3.x; v.y = v3.y; v.z = v3.z;
            }
            return tm;
        };

        const meshA = bakeWorld(objA);
        const meshB = bakeWorld(objB);
        const res = ModelingAdvanced.csgBoolean
            ? ModelingAdvanced.csgBoolean(meshA, meshB, op)
            : (op === 'union' ? ModelingAdvanced.csgUnion(meshA, meshB)
                : op === 'intersection' ? ModelingAdvanced.csgIntersection(meshA, meshB)
                    : op === 'slice' ? ModelingAdvanced.csgSlice(meshA, meshB)
                        : ModelingAdvanced.csgDifference(meshA, meshB));

        const newRec = createDefaultMeshRecord(res, { restOnGround: false, material: { ...objA.material } });
        // Replace A & B with result
        state.modelingMeshes = list.filter(o => o.id !== objA.id && o.id !== objB.id);
        state.modelingMeshes.push(newRec);
        selectedObjIds = [newRec.id];
        clearComponentSelection();
        rebuildSceneObjects();
        refreshUI();
        if (typeof showToast === 'function') showToast(`Boolean ${op} applied!`, 'success');
    }

    function combineSelected() {
        const list = ensureStateStore();
        if (selectedObjIds.length < 2) {
            if (typeof showToast === 'function') showToast('Select 2+ objects to combine', 'warning');
            return;
        }
        pushUndoSnapshot();
        const meshes = [];
        for (const id of selectedObjIds) {
            const rec = list.find(o => o.id === id);
            if (!rec) continue;
            const tm = TopoMesh.deserialize(rec.topo);
            for (const v of tm.vertices) {
                v.x = v.x * rec.scale.x + rec.position.x;
                v.y = v.y * rec.scale.y + rec.position.y;
                v.z = v.z * rec.scale.z + rec.position.z;
            }
            meshes.push(tm);
        }
        const combined = TopoOps.combineMeshes(meshes, 'CombinedObject');
        const newRec = createDefaultMeshRecord(combined, { restOnGround: false });
        state.modelingMeshes = list.filter(o => !selectedObjIds.includes(o.id));
        state.modelingMeshes.push(newRec);
        selectedObjIds = [newRec.id];
        clearComponentSelection();
        rebuildSceneObjects();
        refreshUI();
    }

    function freezeTransformations() {
        const obj = getPrimaryObject();
        if (!obj) return;
        pushUndoSnapshot();
        const tm = TopoMesh.deserialize(obj.topo);
        const mat = new THREE.Matrix4().compose(
            new THREE.Vector3(obj.position.x, obj.position.y, obj.position.z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(
                obj.rotation.x * Math.PI / 180,
                obj.rotation.y * Math.PI / 180,
                obj.rotation.z * Math.PI / 180
            )),
            new THREE.Vector3(obj.scale.x, obj.scale.y, obj.scale.z)
        );
        const v3 = new THREE.Vector3();
        for (const v of tm.vertices) {
            v3.set(v.x, v.y, v.z).applyMatrix4(mat);
            v.x = v3.x; v.y = v3.y; v.z = v3.z;
        }
        obj.position = { x: 0, y: 0, z: 0 };
        obj.rotation = { x: 0, y: 0, z: 0 };
        obj.scale = { x: 1, y: 1, z: 1 };
        obj.topo = tm.serialize();
        rebuildSceneObjects();
        refreshUI();
        if (typeof showToast === 'function') showToast('Transforms frozen to mesh vertices', 'success');
    }

    function duplicateSelected() {
        const obj = getPrimaryObject();
        if (!obj) return;
        pushUndoSnapshot();
        const copy = JSON.parse(JSON.stringify(obj));
        copy.id = nextId('mesh');
        copy.name = `${obj.name}_Copy`;
        copy.position.x += 2;
        ensureStateStore().push(copy);
        selectedObjIds = [copy.id];
        rebuildSceneObjects();
        refreshUI();
    }

    function deleteSelectedObjects() {
        if (selectedObjIds.length === 0) return;
        pushUndoSnapshot();
        state.modelingMeshes = ensureStateStore().filter(o => !selectedObjIds.includes(o.id));
        selectedObjIds = [];
        clearComponentSelection();
        rebuildSceneObjects();
        refreshUI();
    }

    // ==================== THREE.JS VIEWPORT & RENDERING ====================
    function initModelingStudio() {
        const host = document.getElementById('ms-viewport');
        if (!host || typeof THREE === 'undefined') return;
        if (msInitialized) {
            resizeModelingStudio();
            rebuildSceneObjects();
            refreshUI();
            return;
        }
        msInitialized = true;

        msScene = new THREE.Scene();
        msScene.background = new THREE.Color(0x0d141d);

        const w = host.clientWidth || 900;
        const h = host.clientHeight || 600;
        msPerspCam = new THREE.PerspectiveCamera(45, w / h, 0.1, 1000);
        msPerspCam.position.set(16, 12, 18);
        const asp = w / h;
        msOrthoCam = new THREE.OrthographicCamera(-14 * asp, 14 * asp, 14, -14, -200, 1000);
        msOrthoCam.position.set(0, 0, 30);
        msCamera = msPerspCam;

        msRenderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        msRenderer.setSize(w, h);
        msRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        msRenderer.shadowMap.enabled = true;
        host.innerHTML = '';
        host.appendChild(msRenderer.domElement);

        msOrbit = new THREE.OrbitControls(msCamera, msRenderer.domElement);
        msOrbit.enableDamping = true;
        msOrbit.dampingFactor = 0.08;

        // Lighting
        msScene.add(new THREE.HemisphereLight(0xeef6ff, 0x1e293b, 0.75));
        const keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
        keyLight.position.set(20, 35, 22);
        keyLight.castShadow = true;
        msScene.add(keyLight);
        const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.35);
        rimLight.position.set(-20, 14, -18);
        msScene.add(rimLight);

        msGridHelper = new THREE.GridHelper(60, 60, 0x334155, 0x1e293b);
        msScene.add(msGridHelper);
        msAxesHelper = new THREE.AxesHelper(3);
        msScene.add(msAxesHelper);

        msObjectGroup = new THREE.Group();
        msComponentOverlay = new THREE.Group();
        msGizmoGroup = new THREE.Group();
        msMeasureGroup = new THREE.Group();
        msRefGroup = new THREE.Group();
        msScene.add(msObjectGroup, msComponentOverlay, msGizmoGroup, msMeasureGroup, msRefGroup);

        buildUnityGizmo();
        bindViewportEvents(msRenderer.domElement);
        window.addEventListener('resize', resizeModelingStudio);

        // Seed default cube if Modeling Studio is completely empty
        if (ensureStateStore().length === 0) {
            const c = TopoMesh.fromCube(4, 4, 4, 1, 1, 1, 'StarterCube');
            const rec = createDefaultMeshRecord(c);
            ensureStateStore().push(rec);
            selectedObjIds = [rec.id];
        } else if (selectedObjIds.length === 0) {
            selectedObjIds = [ensureStateStore()[0].id];
        }

        rebuildSceneObjects();
        refreshUI();

        const animate = () => {
            msAnimId = requestAnimationFrame(animate);
            if (msOrbit) msOrbit.update();
            if (msRenderer && msScene && msCamera) msRenderer.render(msScene, msCamera);
        };
        animate();
    }

    function resizeModelingStudio() {
        const host = document.getElementById('ms-viewport');
        if (!host || !msRenderer || !msPerspCam || !msOrthoCam) return;
        const w = Math.max(100, host.clientWidth);
        const h = Math.max(100, host.clientHeight);
        msPerspCam.aspect = w / h;
        msPerspCam.updateProjectionMatrix();
        const asp = w / h;
        msOrthoCam.left = -14 * asp;
        msOrthoCam.right = 14 * asp;
        msOrthoCam.updateProjectionMatrix();
        msRenderer.setSize(w, h);
    }

    function buildUnityGizmo() {
        msGizmoGroup.clear();
        const makeAxis = (axis, color, rot) => {
            const g = new THREE.Group();
            const shaft = new THREE.Mesh(
                new THREE.CylinderGeometry(0.06, 0.06, 2.2, 10),
                new THREE.MeshBasicMaterial({ color, depthTest: false })
            );
            shaft.position.y = 1.1;
            const tip = new THREE.Mesh(
                new THREE.ConeGeometry(0.18, 0.5, 12),
                new THREE.MeshBasicMaterial({ color, depthTest: false })
            );
            tip.position.y = 2.35;
            g.add(shaft, tip);
            if (rot) g.rotation.set(rot[0], rot[1], rot[2]);
            g.userData = { gizmoAxis: axis };
            g.traverse(ch => { ch.userData = { gizmoAxis: axis }; ch.renderOrder = 999; });
            return g;
        };
        msGizmoGroup.add(makeAxis('x', 0xef4444, [0, 0, -Math.PI / 2]));
        msGizmoGroup.add(makeAxis('y', 0x22c55e, null));
        msGizmoGroup.add(makeAxis('z', 0x3b82f6, [Math.PI / 2, 0, 0]));
        msGizmoGroup.visible = false;
    }

    function rebuildSceneObjects() {
        if (!msObjectGroup) return;
        msObjectGroup.clear();
        runtimeObjects.clear();

        const list = ensureStateStore();
        for (const rec of list) {
            if (!rec.visible) continue;
            let tm = TopoMesh.deserialize(rec.topo);
            if (shadingMode === 'smooth') {
                tm = ModelingAdvanced.catmullClarkSubdivide(tm, 1);
            }
            const geom = tm.toBufferGeometry(THREE, { forceSmooth: shadingMode === 'smooth' });
            const isSelected = selectedObjIds.includes(rec.id);

            const mat = new THREE.MeshStandardMaterial({
                color: new THREE.Color((rec.material && rec.material.color) || '#cbd5e1'),
                roughness: rec.material && rec.material.roughness !== undefined ? rec.material.roughness : 0.55,
                metalness: rec.material && rec.material.metalness !== undefined ? rec.material.metalness : 0.1,
                wireframe: shadingMode === 'wireframe',
                transparent: shadingMode === 'xray',
                opacity: shadingMode === 'xray' ? 0.48 : 1.0,
                side: THREE.DoubleSide
            });

            const grp = new THREE.Group();
            grp.position.set(rec.position.x || 0, rec.position.y || 0, rec.position.z || 0);
            grp.rotation.set(
                (rec.rotation.x || 0) * Math.PI / 180,
                (rec.rotation.y || 0) * Math.PI / 180,
                (rec.rotation.z || 0) * Math.PI / 180
            );
            grp.scale.set(rec.scale.x || 1, rec.scale.y || 1, rec.scale.z || 1);

            const meshObj = new THREE.Mesh(geom, mat);
            meshObj.castShadow = true;
            meshObj.receiveShadow = true;
            meshObj.userData = { msObjId: rec.id };
            grp.add(meshObj);

            let wireObj = null;
            if (shadingMode === 'wire_shaded' || isSelected) {
                const segs = tm.toEdgeSegments();
                const eGeom = new THREE.BufferGeometry();
                eGeom.setAttribute('position', new THREE.Float32BufferAttribute(segs.positions, 3));
                wireObj = new THREE.LineSegments(eGeom, new THREE.LineBasicMaterial({
                    color: isSelected ? 0x08d5e8 : 0x475569,
                    transparent: true,
                    opacity: isSelected ? 0.85 : 0.45
                }));
                grp.add(wireObj);
            }

            msObjectGroup.add(grp);
            runtimeObjects.set(rec.id, { group: grp, meshObj, wireObj, rec, topo: tm });
        }

        rebuildComponentOverlay();
        updateGizmoTransform();
    }

    function rebuildComponentOverlay() {
        if (!msComponentOverlay) return;
        msComponentOverlay.clear();
        const obj = getPrimaryObject();
        if (!obj || componentMode === 'object') return;
        const rt = runtimeObjects.get(obj.id);
        if (!rt) return;
        const tm = TopoMesh.deserialize(obj.topo);
        rt.group.updateMatrixWorld(true);
        const wm = rt.group.matrixWorld;

        if (componentMode === 'vertex') {
            for (const v of tm.vertices) {
                const isSel = selectedVertIds.includes(v.id);
                const pt = new THREE.Vector3(v.x, v.y, v.z).applyMatrix4(wm);
                const dot = new THREE.Mesh(
                    new THREE.BoxGeometry(isSel ? 0.22 : 0.14, isSel ? 0.22 : 0.14, isSel ? 0.22 : 0.14),
                    new THREE.MeshBasicMaterial({ color: isSel ? 0xfacc15 : 0x38bdf8, depthTest: false })
                );
                dot.position.copy(pt);
                dot.renderOrder = 900;
                dot.userData = { compType: 'vertex', vertId: v.id };
                msComponentOverlay.add(dot);
            }
        } else if (componentMode === 'edge') {
            const adj = tm.buildAdjacency();
            for (const [ek, edge] of adj.edges.entries()) {
                if (!selectedEdgeKeys.includes(ek)) continue;
                const va = tm.getVertex(edge.vA), vb = tm.getVertex(edge.vB);
                if (!va || !vb) continue;
                const p1 = new THREE.Vector3(va.x, va.y, va.z).applyMatrix4(wm);
                const p2 = new THREE.Vector3(vb.x, vb.y, vb.z).applyMatrix4(wm);
                const g = new THREE.BufferGeometry().setFromPoints([p1, p2]);
                const ln = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xfacc15, depthTest: false }));
                ln.renderOrder = 901;
                msComponentOverlay.add(ln);
            }
        } else if (componentMode === 'face') {
            for (const fid of selectedFaceIds) {
                const f = tm.getFace(fid);
                if (!f || f.vertIds.length < 3) continue;
                const pts = f.vertIds.map(vid => {
                    const v = tm.getVertex(vid);
                    return new THREE.Vector3(v.x, v.y, v.z).applyMatrix4(wm);
                });
                const triPos = [];
                for (let i = 1; i < pts.length - 1; i++) {
                    triPos.push(pts[0].x, pts[0].y, pts[0].z, pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
                }
                const fg = new THREE.BufferGeometry();
                fg.setAttribute('position', new THREE.Float32BufferAttribute(triPos, 3));
                const fm = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({
                    color: 0xf97316, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthTest: false
                }));
                fm.renderOrder = 890;
                msComponentOverlay.add(fm);
            }
        }
    }

    function getSelectionWorldCenter() {
        const obj = getPrimaryObject();
        if (!obj) return null;
        const rt = runtimeObjects.get(obj.id);
        if (!rt) return new THREE.Vector3(obj.position.x, obj.position.y, obj.position.z);
        rt.group.updateMatrixWorld(true);
        const wm = rt.group.matrixWorld;
        const tm = TopoMesh.deserialize(obj.topo);

        if (componentMode === 'vertex' && selectedVertIds.length > 0) {
            const acc = new THREE.Vector3();
            let c = 0;
            for (const vid of selectedVertIds) {
                const v = tm.getVertex(vid);
                if (v) { acc.add(new THREE.Vector3(v.x, v.y, v.z).applyMatrix4(wm)); c++; }
            }
            return c > 0 ? acc.divideScalar(c) : null;
        }
        if (componentMode === 'edge' && selectedEdgeKeys.length > 0) {
            const acc = new THREE.Vector3();
            let c = 0;
            for (const ek of selectedEdgeKeys) {
                const [a, b] = TopoMesh.parseEdgeKey(ek);
                const va = tm.getVertex(a), vb = tm.getVertex(b);
                if (va && vb) {
                    acc.add(new THREE.Vector3((va.x + vb.x) * 0.5, (va.y + vb.y) * 0.5, (va.z + vb.z) * 0.5).applyMatrix4(wm));
                    c++;
                }
            }
            return c > 0 ? acc.divideScalar(c) : null;
        }
        if (componentMode === 'face' && selectedFaceIds.length > 0) {
            const acc = new THREE.Vector3();
            let c = 0;
            for (const fid of selectedFaceIds) {
                const f = tm.getFace(fid);
                if (f) {
                    const fc = tm.computeFaceCenter(f);
                    acc.add(new THREE.Vector3(fc.x, fc.y, fc.z).applyMatrix4(wm));
                    c++;
                }
            }
            return c > 0 ? acc.divideScalar(c) : null;
        }
        const bb = tm.computeBoundingBox();
        return new THREE.Vector3(bb.center.x, bb.center.y, bb.center.z).applyMatrix4(wm);
    }

    function updateGizmoTransform() {
        if (!msGizmoGroup) return;
        const obj = getPrimaryObject();
        if (!obj || obj.locked) {
            msGizmoGroup.visible = false;
            return;
        }
        const center = getSelectionWorldCenter();
        if (!center) {
            msGizmoGroup.visible = false;
            return;
        }
        msGizmoGroup.visible = true;
        msGizmoGroup.position.copy(center);
    }

    function bindViewportEvents(domEl) {
        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2();

        const getNDC = (ev) => {
            const r = domEl.getBoundingClientRect();
            mouse.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
            mouse.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
        };

        domEl.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0) return;
            getNDC(ev);
            raycaster.setFromCamera(mouse, msCamera);

            // 1. Check gizmo first
            if (msGizmoGroup.visible) {
                const gHits = raycaster.intersectObjects(msGizmoGroup.children, true);
                if (gHits.length > 0) {
                    activeGizmoAxis = gHits[0].object.userData.gizmoAxis;
                    isDraggingGizmo = true;
                    msOrbit.enabled = false;
                    pushUndoSnapshot();
                    const camDir = new THREE.Vector3();
                    msCamera.getWorldDirection(camDir);
                    dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, msGizmoGroup.position);
                    dragStartHit = new THREE.Vector3();
                    raycaster.ray.intersectPlane(dragPlane, dragStartHit);
                    const obj = getPrimaryObject();
                    dragSnapshot = obj ? JSON.parse(JSON.stringify(obj)) : null;
                    return;
                }
            }

            // 2. Measure tool
            if (measureActive) {
                const targets = Array.from(runtimeObjects.values()).map(rt => rt.meshObj);
                const hits = raycaster.intersectObjects(targets, false);
                if (hits.length > 0) {
                    measurePoints.push(hits[0].point.clone());
                    if (measurePoints.length === 2) {
                        const dist = measurePoints[0].distanceTo(measurePoints[1]);
                        const factor = UNIT_FACTORS[unitMode] || 1;
                        if (typeof showToast === 'function') showToast(`Distance: ${(dist * factor).toFixed(3)} ${unitMode}`, 'info');
                        measurePoints = [];
                    }
                }
                return;
            }

            // 3. Component picking
            const obj = getPrimaryObject();
            if (obj && componentMode === 'vertex') {
                const vHits = raycaster.intersectObjects(msComponentOverlay.children, false);
                if (vHits.length > 0 && vHits[0].object.userData.vertId) {
                    const vid = vHits[0].object.userData.vertId;
                    if (ev.shiftKey) {
                        if (selectedVertIds.includes(vid)) selectedVertIds = selectedVertIds.filter(x => x !== vid);
                        else selectedVertIds.push(vid);
                    } else {
                        selectedVertIds = [vid];
                    }
                    rebuildComponentOverlay();
                    updateGizmoTransform();
                    refreshUI();
                    return;
                }
            }

            // 4. Object / Face / Edge picking via mesh hit
            const targets = Array.from(runtimeObjects.values()).map(rt => rt.meshObj);
            const hits = raycaster.intersectObjects(targets, false);
            if (hits.length > 0) {
                const hit = hits[0];
                const hitObjId = hit.object.userData.msObjId;
                if (componentMode === 'object' || !selectedObjIds.includes(hitObjId)) {
                    if (ev.shiftKey) {
                        if (selectedObjIds.includes(hitObjId)) selectedObjIds = selectedObjIds.filter(x => x !== hitObjId);
                        else selectedObjIds.push(hitObjId);
                    } else {
                        selectedObjIds = [hitObjId];
                    }
                    clearComponentSelection();
                }

                if (componentMode === 'face' && hit.faceIndex != null) {
                    const rt = runtimeObjects.get(hitObjId);
                    const triMap = rt && rt.meshObj.geometry.userData.triToFaceId;
                    const fid = triMap && triMap[hit.faceIndex];
                    if (fid) {
                        if (ev.shiftKey) {
                            if (selectedFaceIds.includes(fid)) selectedFaceIds = selectedFaceIds.filter(x => x !== fid);
                            else selectedFaceIds.push(fid);
                        } else {
                            selectedFaceIds = [fid];
                        }
                    }
                } else if (componentMode === 'edge') {
                    const rt = runtimeObjects.get(hitObjId);
                    if (rt) {
                        const tm = TopoMesh.deserialize(rt.rec.topo);
                        rt.group.updateMatrixWorld(true);
                        const localPt = hit.point.clone().applyMatrix4(new THREE.Matrix4().copy(rt.group.matrixWorld).invert());
                        const adj = tm.buildAdjacency();
                        let bestEk = null, bestD = Infinity;
                        const seg = new THREE.Line3();
                        const closest = new THREE.Vector3();
                        for (const [ek, e] of adj.edges.entries()) {
                            const va = tm.getVertex(e.vA), vb = tm.getVertex(e.vB);
                            seg.set(new THREE.Vector3(va.x, va.y, va.z), new THREE.Vector3(vb.x, vb.y, vb.z));
                            seg.closestPointToPoint(localPt, true, closest);
                            const d = closest.distanceTo(localPt);
                            if (d < bestD) { bestD = d; bestEk = ek; }
                        }
                        if (bestEk) {
                            if (ev.shiftKey) {
                                if (selectedEdgeKeys.includes(bestEk)) selectedEdgeKeys = selectedEdgeKeys.filter(x => x !== bestEk);
                                else selectedEdgeKeys.push(bestEk);
                            } else {
                                selectedEdgeKeys = [bestEk];
                            }
                        }
                    }
                }
                rebuildSceneObjects();
                refreshUI();
            }
        });

        window.addEventListener('pointermove', (ev) => {
            if (!isDraggingGizmo || !dragSnapshot || !activeGizmoAxis) return;
            getNDC(ev);
            raycaster.setFromCamera(mouse, msCamera);
            const curHit = new THREE.Vector3();
            if (!raycaster.ray.intersectPlane(dragPlane, curHit)) return;

            let delta = curHit[activeGizmoAxis] - dragStartHit[activeGizmoAxis];
            if (snapGrid) delta = Math.round(delta * 4) / 4;

            const obj = getPrimaryObject();
            if (!obj) return;

            if (componentMode === 'object') {
                if (xformMode === 'move') {
                    obj.position[activeGizmoAxis] = dragSnapshot.position[activeGizmoAxis] + delta;
                } else if (xformMode === 'rotate') {
                    obj.rotation[activeGizmoAxis] = dragSnapshot.rotation[activeGizmoAxis] + delta * 30;
                } else if (xformMode === 'scale') {
                    obj.scale[activeGizmoAxis] = Math.max(0.1, dragSnapshot.scale[activeGizmoAxis] + delta * 0.5);
                }
            } else {
                // Component move on vertices/edges/faces
                const tm = TopoMesh.deserialize(dragSnapshot.topo);
                const targetVerts = new Set();
                if (componentMode === 'vertex') selectedVertIds.forEach(id => targetVerts.add(id));
                else if (componentMode === 'edge') {
                    selectedEdgeKeys.forEach(ek => {
                        const [a, b] = TopoMesh.parseEdgeKey(ek);
                        targetVerts.add(a); targetVerts.add(b);
                    });
                } else if (componentMode === 'face') {
                    selectedFaceIds.forEach(fid => {
                        const f = tm.getFace(fid);
                        if (f) f.vertIds.forEach(id => targetVerts.add(id));
                    });
                }

                if (softSelectEnabled && targetVerts.size > 0) {
                    const weights = TopoOps.computeSoftSelectionWeights(tm, Array.from(targetVerts), softSelectRadius, 'smooth');
                    for (const [vid, w] of weights.entries()) {
                        const v = tm.getVertex(vid);
                        if (v) v[activeGizmoAxis] += delta * w;
                    }
                } else {
                    for (const vid of targetVerts) {
                        const v = tm.getVertex(vid);
                        if (v) v[activeGizmoAxis] += delta;
                    }
                }
                obj.topo = tm.serialize();
            }

            rebuildSceneObjects();
            refreshUI();
        });

        window.addEventListener('pointerup', () => {
            if (isDraggingGizmo) {
                isDraggingGizmo = false;
                activeGizmoAxis = null;
                dragSnapshot = null;
                if (msOrbit) msOrbit.enabled = true;
            }
        });

        // Unity W/E/R + Delete shortcuts inside Modeling Studio
        window.addEventListener('keydown', (e) => {
            if (typeof state === 'undefined' || state.currentView !== 'modeling_studio') return;
            const tag = (e.target && e.target.tagName || '').toUpperCase();
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            const k = (e.key || '').toLowerCase();
            if (k === 'w') setTransformMode('move');
            else if (k === 'e') setTransformMode('rotate');
            else if (k === 'r') setTransformMode('scale');
            else if (k === 'f') setCameraView('focus');
            else if (k === 'delete' || k === 'backspace') {
                if (componentMode === 'object') deleteSelectedObjects();
                else runMeshOp('delete_comp');
            }
        });
    }

    function setComponentMode(mode) {
        componentMode = mode;
        clearComponentSelection();
        document.querySelectorAll('.ms-comp-btn').forEach(b => {
            const active = b.dataset.mode === mode;
            b.className = active
                ? 'ms-comp-btn px-2.5 py-1 rounded bg-cyan-500 text-[#050A0E] text-[10px] font-extrabold cursor-pointer'
                : 'ms-comp-btn px-2.5 py-1 rounded bg-slate-800 text-slate-300 hover:text-white text-[10px] font-bold cursor-pointer';
        });
        rebuildSceneObjects();
        refreshUI();
    }

    function setTransformMode(mode) {
        xformMode = mode;
        ['move', 'rotate', 'scale'].forEach(m => {
            const b = document.getElementById(`ms-xf-${m}`);
            if (!b) return;
            b.className = m === mode
                ? 'px-2 py-1 rounded bg-blue-600 text-white text-[10px] font-bold cursor-pointer'
                : 'px-2 py-1 rounded bg-slate-800 text-slate-300 hover:text-white text-[10px] font-semibold cursor-pointer';
        });
    }

    function setShadingMode(mode) {
        shadingMode = mode;
        rebuildSceneObjects();
    }

    function setCameraView(v) {
        if (!msOrbit) return;
        const useOrtho = ['front', 'back', 'left', 'right', 'top', 'bottom', 'ortho'].includes(v);
        msCamera = useOrtho ? msOrthoCam : msPerspCam;
        msOrbit.object = msCamera;
        if (v === 'front') msCamera.position.set(0, 3, 28);
        else if (v === 'back') msCamera.position.set(0, 3, -28);
        else if (v === 'left') msCamera.position.set(-28, 3, 0);
        else if (v === 'right') msCamera.position.set(28, 3, 0);
        else if (v === 'top') msCamera.position.set(0, 35, 0.01);
        else if (v === 'bottom') msCamera.position.set(0, -35, 0.01);
        else if (v === 'focus') {
            const c = getSelectionWorldCenter() || new THREE.Vector3(0, 2, 0);
            msOrbit.target.copy(c);
            msCamera.position.set(c.x + 10, c.y + 8, c.z + 12);
        } else {
            msOrbit.target.set(0, 2, 0);
            msCamera.position.set(16, 12, 18);
        }
        msCamera.lookAt(msOrbit.target);
        msOrbit.update();
    }

    function syncToMainOrbit() {
        const exec = () => {
            if (typeof saveCurrentProject === 'function') saveCurrentProject(true);
            if (typeof generate3D === 'function') generate3D(true);
            if (typeof switchView === 'function') switchView('3d');
            if (typeof showToast === 'function') showToast(`Synced ${ensureStateStore().length} Modeling Studio mesh(es) to 3D Orbit`, 'success');
        };
        if (typeof window.runWithVastuLoader === 'function') {
            window.runWithVastuLoader('Syncing Modeling Studio to 3D Orbit...', exec);
        } else exec();
    }

    // ==================== OUTLINER & ATTRIBUTE EDITOR ====================
    function refreshUI() {
        renderOutliner();
        renderAttributeEditor();
    }

    function renderOutliner() {
        const host = document.getElementById('ms-outliner-list');
        if (!host) return;
        const list = ensureStateStore();
        if (list.length === 0) {
            host.innerHTML = '<div class="text-[10px] text-slate-500 p-2">Scene is empty</div>';
            return;
        }
        host.innerHTML = list.map(o => {
            const sel = selectedObjIds.includes(o.id);
            return `<div onclick="ModelingStudio.selectObject('${o.id}', event.shiftKey)" class="flex items-center justify-between px-2 py-1.5 rounded-lg text-[11px] cursor-pointer ${sel ? 'bg-blue-600/30 border border-cyan-400/50 text-white font-bold' : 'text-slate-300 hover:bg-white/5'}">
                <span class="truncate flex items-center gap-1.5"><i class="fa-solid fa-cube text-[10px] text-cyan-400"></i>${o.name}</span>
                <span class="flex items-center gap-1 shrink-0">
                    <button type="button" onclick="event.stopPropagation(); ModelingStudio.toggleVis('${o.id}')" class="p-0.5 text-slate-400 hover:text-white" title="Hide/Show"><i class="fa-solid ${o.visible ? 'fa-eye' : 'fa-eye-slash'} text-[10px]"></i></button>
                    <button type="button" onclick="event.stopPropagation(); ModelingStudio.toggleLock('${o.id}')" class="p-0.5 ${o.locked ? 'text-amber-400' : 'text-slate-500'} hover:text-white" title="Lock/Unlock"><i class="fa-solid ${o.locked ? 'fa-lock' : 'fa-lock-open'} text-[10px]"></i></button>
                </span>
            </div>`;
        }).join('');
    }

    function renderAttributeEditor() {
        const host = document.getElementById('ms-attr-body');
        if (!host) return;
        const obj = getPrimaryObject();
        if (!obj) {
            host.innerHTML = '<div class="text-[11px] text-slate-400 p-2">Select an object in the viewport or Outliner to inspect its topology &amp; attributes.</div>';
            return;
        }
        const tm = TopoMesh.deserialize(obj.topo);
        const diag = tm.validateTopology();
        const f = UNIT_FACTORS[unitMode] || 1;

        let compHtml = '';
        if (componentMode === 'vertex' && selectedVertIds.length > 0) {
            const v = tm.getVertex(selectedVertIds[0]);
            if (v) {
                compHtml = `<div class="p-2.5 rounded-xl bg-slate-900/90 border border-cyan-500/30 space-y-2">
                    <div class="text-[10px] font-extrabold text-cyan-400 uppercase">Vertex #${v.id} (${selectedVertIds.length} sel)</div>
                    <div class="grid grid-cols-3 gap-1">
                        <label class="text-[9px] text-slate-400">X<input type="number" step="0.1" value="${(v.x * f).toFixed(2)}" onchange="ModelingStudio.setVertCoord(${v.id}, 'x', this.value)" class="w-full mt-0.5 bg-slate-800 border border-slate-700 rounded px-1 py-0.5 text-[11px] text-white"></label>
                        <label class="text-[9px] text-slate-400">Y<input type="number" step="0.1" value="${(v.y * f).toFixed(2)}" onchange="ModelingStudio.setVertCoord(${v.id}, 'y', this.value)" class="w-full mt-0.5 bg-slate-800 border border-slate-700 rounded px-1 py-0.5 text-[11px] text-white"></label>
                        <label class="text-[9px] text-slate-400">Z<input type="number" step="0.1" value="${(v.z * f).toFixed(2)}" onchange="ModelingStudio.setVertCoord(${v.id}, 'z', this.value)" class="w-full mt-0.5 bg-slate-800 border border-slate-700 rounded px-1 py-0.5 text-[11px] text-white"></label>
                    </div>
                </div>`;
            }
        } else if (componentMode === 'edge' && selectedEdgeKeys.length > 0) {
            const [a, b] = TopoMesh.parseEdgeKey(selectedEdgeKeys[0]);
            const va = tm.getVertex(a), vb = tm.getVertex(b);
            const len = va && vb ? Math.hypot(vb.x - va.x, vb.y - va.y, vb.z - va.z) * f : 0;
            const cr = tm.getEdgeCrease(a, b);
            compHtml = `<div class="p-2.5 rounded-xl bg-slate-900/90 border border-amber-500/30 space-y-2">
                <div class="text-[10px] font-extrabold text-amber-400 uppercase">Edge (${selectedEdgeKeys.length} sel)</div>
                <div class="text-[11px] text-slate-300">Length: <b>${len.toFixed(3)} ${unitMode}</b></div>
                <label class="block text-[10px] text-slate-400">Crease (${cr.toFixed(2)})
                    <input type="range" min="0" max="1" step="0.05" value="${cr}" onchange="ModelingStudio.setEdgeCrease(${a}, ${b}, this.value)" class="w-full accent-cyan-400">
                </label>
            </div>`;
        } else if (componentMode === 'face' && selectedFaceIds.length > 0) {
            const face = tm.getFace(selectedFaceIds[0]);
            const area = face ? tm.computeFaceArea(face) * f * f : 0;
            const n = face ? tm.computeFaceNormal(face) : { x: 0, y: 1, z: 0 };
            compHtml = `<div class="p-2.5 rounded-xl bg-slate-900/90 border border-orange-500/30 space-y-1.5">
                <div class="text-[10px] font-extrabold text-orange-400 uppercase">Face #${selectedFaceIds[0]} (${selectedFaceIds.length} sel)</div>
                <div class="text-[10px] text-slate-300">Area: <b>${area.toFixed(2)} ${unitMode}²</b></div>
                <div class="text-[10px] text-slate-400">Normal: (${n.x.toFixed(2)}, ${n.y.toFixed(2)}, ${n.z.toFixed(2)})</div>
                <div class="grid grid-cols-2 gap-1 pt-1">
                    <button type="button" onclick="ModelingStudio.runOp('extrude',{distance:1})" class="py-1 rounded bg-orange-600 hover:bg-orange-500 text-white text-[10px] font-bold cursor-pointer">Extrude +1</button>
                    <button type="button" onclick="ModelingStudio.runOp('reverse_normals')" class="py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold cursor-pointer">Flip Normal</button>
                </div>
            </div>`;
        }

        host.innerHTML = `
        <div class="space-y-3">
            ${compHtml}
            <div class="space-y-1.5">
                <label class="block text-[10px] text-slate-400 font-bold">Object Name</label>
                <input type="text" value="${obj.name}" onchange="ModelingStudio.renameObj('${obj.id}', this.value)" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-semibold">
            </div>
            <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                <div class="text-[10px] font-bold text-slate-400 uppercase">Transform (${unitMode})</div>
                <div class="grid grid-cols-3 gap-1">
                    ${['x', 'y', 'z'].map(ax => `<label class="text-[9px] text-slate-400">Pos ${ax.toUpperCase()}<input type="number" step="0.25" value="${(obj.position[ax] * f).toFixed(2)}" onchange="ModelingStudio.setObjTransform('position','${ax}',this.value)" class="w-full mt-0.5 bg-slate-800 border border-slate-700 rounded px-1 py-0.5 text-[11px] text-white"></label>`).join('')}
                    ${['x', 'y', 'z'].map(ax => `<label class="text-[9px] text-slate-400">Rot ${ax.toUpperCase()}<input type="number" step="5" value="${(obj.rotation[ax]).toFixed(1)}" onchange="ModelingStudio.setObjTransform('rotation','${ax}',this.value)" class="w-full mt-0.5 bg-slate-800 border border-slate-700 rounded px-1 py-0.5 text-[11px] text-white"></label>`).join('')}
                    ${['x', 'y', 'z'].map(ax => `<label class="text-[9px] text-slate-400">Scl ${ax.toUpperCase()}<input type="number" step="0.1" value="${(obj.scale[ax]).toFixed(2)}" onchange="ModelingStudio.setObjTransform('scale','${ax}',this.value)" class="w-full mt-0.5 bg-slate-800 border border-slate-700 rounded px-1 py-0.5 text-[11px] text-white"></label>`).join('')}
                </div>
                <button type="button" onclick="ModelingStudio.freezeTransforms()" class="w-full py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-cyan-300 cursor-pointer">Freeze Transformations</button>
            </div>
            <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                <div class="text-[10px] font-bold text-slate-400 uppercase">PBR Material</div>
                <div class="flex items-center justify-between text-[10px] text-slate-300">
                    <span>Base Color</span>
                    <input type="color" value="${(obj.material && obj.material.color) || '#cbd5e1'}" onchange="ModelingStudio.setMatProp('color', this.value)" class="w-7 h-5 rounded border border-slate-600 cursor-pointer bg-transparent">
                </div>
                <label class="block text-[10px] text-slate-400">Roughness (${(obj.material.roughness ?? 0.55).toFixed(2)})
                    <input type="range" min="0.05" max="1" step="0.05" value="${obj.material.roughness ?? 0.55}" onchange="ModelingStudio.setMatProp('roughness', this.value)" class="w-full accent-cyan-400">
                </label>
                <label class="block text-[10px] text-slate-400">Metalness (${(obj.material.metalness ?? 0.1).toFixed(2)})
                    <input type="range" min="0" max="1" step="0.05" value="${obj.material.metalness ?? 0.1}" onchange="ModelingStudio.setMatProp('metalness', this.value)" class="w-full accent-cyan-400">
                </label>
            </div>
            <div class="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1 text-[10px]">
                <div class="font-bold text-slate-400 uppercase mb-1">Topology Diagnostics</div>
                <div class="flex justify-between text-slate-300"><span>Vertices / Edges / Faces:</span><b>${diag.vertexCount} / ${diag.edgeCount} / ${diag.faceCount}</b></div>
                <div class="flex justify-between text-slate-300"><span>Triangles:</span><b>${diag.triangleCount}</b></div>
                <div class="flex justify-between"><span>Status:</span><b class="${diag.isWatertight ? 'text-emerald-400' : 'text-amber-400'}">${diag.isWatertight ? 'Watertight Solid' : `Open (${diag.boundaryEdges.length} boundary)`}</b></div>
            </div>
        </div>`;
    }

    // ==================== PUBLIC API ====================
    window.ModelingStudio = {
        init: initModelingStudio,
        resize: resizeModelingStudio,
        rebuild: rebuildSceneObjects,
        undo,
        redo,
        addPrimitive,
        createCurveSurfacePreset,
        runOp: runMeshOp,
        runBoolean,
        combineSelected,
        duplicateSelected,
        deleteSelectedObjects,
        freezeTransforms: freezeTransformations,
        setComponentMode,
        setTransformMode,
        setShadingMode,
        setCameraView,
        syncToMainOrbit,
        toggleSnap: () => {
            snapGrid = !snapGrid;
            const b = document.getElementById('ms-snap-btn');
            if (b) b.textContent = snapGrid ? 'Snap: ON' : 'Snap: OFF';
        },
        toggleSoftSelect: () => {
            softSelectEnabled = !softSelectEnabled;
            const b = document.getElementById('ms-soft-btn');
            if (b) b.textContent = softSelectEnabled ? 'SoftSel: ON' : 'SoftSel: OFF';
        },
        toggleMeasure: () => {
            measureActive = !measureActive;
            measurePoints = [];
            const b = document.getElementById('ms-meas-btn');
            if (b) b.className = measureActive
                ? 'px-2 py-1 rounded bg-amber-500 text-[#050A0E] text-[10px] font-extrabold cursor-pointer'
                : 'px-2 py-1 rounded bg-slate-800 text-slate-300 hover:text-white text-[10px] font-bold cursor-pointer';
            if (measureActive && typeof showToast === 'function') showToast('Click 2 points on any mesh to measure distance', 'info');
        },
        setUnit: (u) => { unitMode = u; refreshUI(); },
        selectObject: (id, multi) => {
            if (multi) {
                if (selectedObjIds.includes(id)) selectedObjIds = selectedObjIds.filter(x => x !== id);
                else selectedObjIds.push(id);
            } else {
                selectedObjIds = [id];
            }
            clearComponentSelection();
            rebuildSceneObjects();
            refreshUI();
        },
        toggleVis: (id) => {
            const o = ensureStateStore().find(x => x.id === id);
            if (o) { o.visible = !o.visible; rebuildSceneObjects(); refreshUI(); }
        },
        toggleLock: (id) => {
            const o = ensureStateStore().find(x => x.id === id);
            if (o) { o.locked = !o.locked; updateGizmoTransform(); refreshUI(); }
        },
        renameObj: (id, name) => {
            const o = ensureStateStore().find(x => x.id === id);
            if (o && name.trim()) { o.name = name.trim(); renderOutliner(); }
        },
        setObjTransform: (prop, ax, val) => {
            const o = getPrimaryObject();
            if (!o) return;
            pushUndoSnapshot();
            const f = prop === 'position' ? (UNIT_FACTORS[unitMode] || 1) : 1;
            o[prop][ax] = (parseFloat(val) || 0) / f;
            rebuildSceneObjects();
        },
        setVertCoord: (vid, ax, val) => {
            const o = getPrimaryObject();
            if (!o) return;
            pushUndoSnapshot();
            const tm = TopoMesh.deserialize(o.topo);
            const v = tm.getVertex(vid);
            if (v) {
                v[ax] = (parseFloat(val) || 0) / (UNIT_FACTORS[unitMode] || 1);
                o.topo = tm.serialize();
                rebuildSceneObjects();
            }
        },
        setEdgeCrease: (a, b, val) => {
            const o = getPrimaryObject();
            if (!o) return;
            pushUndoSnapshot();
            const tm = TopoMesh.deserialize(o.topo);
            tm.setEdgeCrease(a, b, parseFloat(val) || 0);
            o.topo = tm.serialize();
            rebuildSceneObjects();
        },
        setMatProp: (prop, val) => {
            const o = getPrimaryObject();
            if (!o) return;
            o.material[prop] = prop === 'color' ? val : parseFloat(val);
            rebuildSceneObjects();
        }
    };
})();
