/**
 * ============================================================================
 * elevationStudio.js - Vastu Arc Professional 3D Elevation Studio
 * Procedural CAD Geometry, Curves, Arches, Balconies, Facades, PBR & Lighting
 * ============================================================================
 */
(function () {
    'use strict';

    let esRenderer = null;
    let esScene = null;
    let esPerspCam = null;
    let esOrthoCam = null;
    let esActiveCam = null;
    let esControls = null;
    let esRootGroup = null;
    let esBaseRefGroup = null;
    let esGridHelper = null;
    let esAxesHelper = null;
    let esSelectionBox = null;
    let esLightGroup = null;
    let esAmbLight = null;
    let esHemiLight = null;
    let esDirLight = null;
    let esInitialized = false;
    let esRAF = null;

    let activeTool = 'select';
    let transformMode = 'move'; // 'move' | 'rotate' | 'scale'
    let snapEnabled = true;
    let gridSizeFt = 0.5;
    let showGrid = true;
    let showMeasure = true;
    let cameraMode = 'perspective'; // 'perspective' | 'orthographic'
    let lightingPreset = 'daylight'; // 'daylight' | 'evening' | 'night'

    let selectedIds = [];
    let isDraggingObject = false;
    let activeGizmoAxis = null; // 'x' | 'y' | 'z' | 'xz'
    let dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    let dragOffset = new THREE.Vector3();
    let dragStartMouse = { x: 0, y: 0 };
    let dragStartTransform = { pos: { x: 0, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } };
    let esGizmoGroup = null;
    let esRaycaster = new THREE.Raycaster();
    let esPointer = new THREE.Vector2();
    let esUndoStack = [];
    let esRedoStack = [];

    const meshByElementId = new Map();

    function clampNum(val, min, max, fallback) {
        const n = parseFloat(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, n));
    }

    function snapVal(v) {
        if (!snapEnabled) return v;
        return Math.round(v / gridSizeFt) * gridSizeFt;
    }

    function getElements() {
        if (typeof state === 'undefined') return [];
        if (!Array.isArray(state.elevationElements)) state.elevationElements = [];
        return state.elevationElements;
    }

    function pushElevationUndo() {
        const snap = JSON.stringify(getElements());
        esUndoStack.push(snap);
        if (esUndoStack.length > 40) esUndoStack.shift();
        esRedoStack = [];
    }

    function elevationUndo() {
        if (esUndoStack.length === 0) return;
        esRedoStack.push(JSON.stringify(getElements()));
        state.elevationElements = JSON.parse(esUndoStack.pop());
        selectedIds = [];
        rebuildElevationScene();
        renderElevationProperties();
    }

    function elevationRedo() {
        if (esRedoStack.length === 0) return;
        esUndoStack.push(JSON.stringify(getElements()));
        state.elevationElements = JSON.parse(esRedoStack.pop());
        selectedIds = [];
        rebuildElevationScene();
        renderElevationProperties();
    }

    function makeElevationMaterial(matCfg = {}, defaultColor = '#f4f1eb', defaultRough = 0.55, defaultMetal = 0.05) {
        const color = matCfg.color || defaultColor;
        const roughness = clampNum(matCfg.roughness, 0.02, 1.0, defaultRough);
        const metalness = clampNum(matCfg.metalness, 0.0, 1.0, defaultMetal);
        const opacity = matCfg.opacity !== undefined ? clampNum(matCfg.opacity, 0.05, 1.0, 1.0) : 1.0;

        if (matCfg.materialId && typeof getThreeMaterial === 'function') {
            const m = getThreeMaterial(matCfg.materialId, 8, 8, {
                color,
                roughness,
                metalness,
                textureScale: matCfg.scale || 1,
                textureRotation: matCfg.rotation || 0
            });
            if (m) {
                m.side = THREE.DoubleSide;
                return m;
            }
        }

        const cfg = {
            color: new THREE.Color(color),
            roughness,
            metalness,
            side: THREE.DoubleSide
        };
        if (opacity < 1.0) {
            cfg.transparent = true;
            cfg.opacity = opacity;
        }
        return new THREE.MeshStandardMaterial(cfg);
    }

    function normalizeShapeUVs(geo, tileFeet = 6) {
        if (!geo || !geo.attributes || !geo.attributes.uv || !geo.attributes.position) return;
        const pos = geo.attributes.position;
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
            uv.setXY(i, (pos.getX(i) + pos.getZ(i)) / tileFeet, pos.getY(i) / tileFeet);
        }
        uv.needsUpdate = true;
    }

    function buildRailingForCurve(pts, height, style, mat) {
        const group = new THREE.Group();
        if (!pts || pts.length < 2) return group;
        const h = clampNum(height, 1.5, 6, 3.2);
        const railMat = mat || new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.8 });
        const glassMat = new THREE.MeshStandardMaterial({
            color: 0xbae6fd,
            roughness: 0.08,
            metalness: 0.1,
            transparent: true,
            opacity: 0.35,
            side: THREE.DoubleSide
        });

        // Top handrail along points
        const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p.x, h, p.y)));
        const topRailGeo = new THREE.TubeGeometry(curve, Math.max(12, pts.length * 4), 0.09, 10, false);
        group.add(new THREE.Mesh(topRailGeo, railMat));

        // Vertical balusters + glass infill panels
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (i % 2 === 0 || i === pts.length - 1 || style === 'balusters') {
                const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h, 8), railMat);
                post.position.set(p.x, h / 2, p.y);
                group.add(post);
            }
            if (i < pts.length - 1) {
                const n = pts[i + 1];
                const segLen = Math.hypot(n.x - p.x, n.y - p.y);
                if (segLen < 0.05) continue;
                const ang = Math.atan2(n.y - p.y, n.x - p.x);
                if (style === 'glass' || style === 'ss_glass') {
                    const pane = new THREE.Mesh(new THREE.BoxGeometry(segLen, h * 0.86, 0.05), glassMat);
                    pane.position.set((p.x + n.x) / 2, h * 0.46, (p.y + n.y) / 2);
                    pane.rotation.y = -ang;
                    group.add(pane);
                } else if (style === 'horizontal') {
                    [0.33, 0.66].forEach(frac => {
                        const bar = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.05, 0.05), railMat);
                        bar.position.set((p.x + n.x) / 2, h * frac, (p.y + n.y) / 2);
                        bar.rotation.y = -ang;
                        group.add(bar);
                    });
                }
            }
        }
        return group;
    }

    function buildCurvedBoxShape(w, d, p) {
        const hw = w / 2, hd = d / 2;
        const rad = clampNum(p.radius, 0, Math.min(w, d) * 0.45, 0);
        const ef = clampNum(p.edgeFront, -12, 12, 0);
        const eb = clampNum(p.edgeBack, -12, 12, 0);
        const el = clampNum(p.edgeLeft, -12, 12, 0);
        const er = clampNum(p.edgeRight, -12, 12, 0);
        const s = new THREE.Shape();
        if (rad > 0.05 && ef === 0 && eb === 0 && el === 0 && er === 0) {
            s.moveTo(-hw + rad, -hd);
            s.lineTo(hw - rad, -hd);
            s.quadraticCurveTo(hw, -hd, hw, -hd + rad);
            s.lineTo(hw, hd - rad);
            s.quadraticCurveTo(hw, hd, hw - rad, hd);
            s.lineTo(-hw + rad, hd);
            s.quadraticCurveTo(-hw, hd, -hw, hd - rad);
            s.lineTo(-hw, -hd + rad);
            s.quadraticCurveTo(-hw, -hd, -hw + rad, -hd);
        } else {
            s.moveTo(-hw, -hd);
            if (Math.abs(eb) > 0.02) s.quadraticCurveTo(0, -hd - eb, hw, -hd);
            else s.lineTo(hw, -hd);
            if (Math.abs(er) > 0.02) s.quadraticCurveTo(hw + er, 0, hw, hd);
            else s.lineTo(hw, hd);
            if (Math.abs(ef) > 0.02) s.quadraticCurveTo(0, hd + ef, -hw, hd);
            else s.lineTo(-hw, hd);
            if (Math.abs(el) > 0.02) s.quadraticCurveTo(-hw - el, 0, -hw, -hd);
            else s.lineTo(-hw, -hd);
            s.closePath();
        }
        return s;
    }

    function applyTopTaper(geo, taperFactor, height) {
        const tf = clampNum(taperFactor, 0.2, 2.0, 1.0);
        if (Math.abs(tf - 1.0) < 0.01 || !geo || !geo.attributes || !geo.attributes.position) return;
        const pos = geo.attributes.position;
        const maxH = Math.max(0.1, height);
        for (let i = 0; i < pos.count; i++) {
            const py = pos.getY(i);
            const t = Math.max(0, Math.min(1, py / maxH));
            const s = 1 + (tf - 1) * t;
            pos.setX(i, pos.getX(i) * s);
            pos.setZ(i, pos.getZ(i) * s);
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
    }

    // ========================================================================
    // PROCEDURAL ARCHITECTURAL GEOMETRY ENGINE
    // ========================================================================
    function buildElementMesh(el) {
        const p = el.params || {};
        const group = new THREE.Group();
        const primaryMat = makeElevationMaterial(el.materials && el.materials.primary, '#f4f1eb', 0.55, 0.05);
        const accentMat = makeElevationMaterial(el.materials && el.materials.accent, '#334155', 0.35, 0.65);

        if (el.type === 'cube') {
            const w = clampNum(p.width, 0.3, 120, 6);
            const h = clampNum(p.height, 0.3, 60, 6);
            const d = clampNum(p.depth, 0.3, 120, 6);
            const bev = clampNum(p.bevelSize, 0, Math.min(w, d, h) * 0.25, 0);
            const s = buildCurvedBoxShape(w, d, p);
            const geo = new THREE.ExtrudeGeometry(s, {
                depth: Math.max(0.1, h - bev * 2),
                bevelEnabled: bev > 0.01,
                bevelThickness: bev,
                bevelSize: bev,
                bevelSegments: 3,
                curveSegments: 24
            });
            geo.rotateX(-Math.PI / 2);
            if (bev > 0.01) geo.translate(0, bev, 0);
            applyTopTaper(geo, p.taperTop, h);
            normalizeShapeUVs(geo, 6);
            group.add(new THREE.Mesh(geo, primaryMat));
        } else if (el.type === 'wall') {
            const w = clampNum(p.width, 0.5, 120, 12);
            const h = clampNum(p.height, 0.5, 40, 11);
            const th = clampNum(p.thickness, 0.2, 4, 0.75);
            const sub = p.subType || 'straight';

            if (sub === 'curved' || sub === 'rounded_corner') {
                const rad = clampNum(p.radius, 1.5, 60, 8);
                const segs = Math.round(clampNum(p.segments, 8, 64, 24));
                const arcDeg = sub === 'rounded_corner' ? 90 : clampNum(p.arcAngle, 20, 270, 120);
                const arcRad = (arcDeg * Math.PI) / 180;
                const shape = new THREE.Shape();
                const rOut = rad + th / 2;
                const rIn = Math.max(0.4, rad - th / 2);
                for (let i = 0; i <= segs; i++) {
                    const a = -arcRad / 2 + (i / segs) * arcRad;
                    const x = Math.sin(a) * rOut;
                    const y = Math.cos(a) * rOut - rad;
                    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
                }
                for (let i = segs; i >= 0; i--) {
                    const a = -arcRad / 2 + (i / segs) * arcRad;
                    shape.lineTo(Math.sin(a) * rIn, Math.cos(a) * rIn - rad);
                }
                shape.closePath();
                const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
                geo.rotateX(-Math.PI / 2);
                normalizeShapeUVs(geo, 6);
                const mesh = new THREE.Mesh(geo, primaryMat);
                group.add(mesh);
            } else if (sub === 'l_shape' || sub === 'u_shape') {
                const arm = clampNum(p.depth, 2, 60, 8);
                const shape = new THREE.Shape();
                if (sub === 'l_shape') {
                    shape.moveTo(-w / 2, -th / 2);
                    shape.lineTo(w / 2, -th / 2);
                    shape.lineTo(w / 2, th / 2);
                    shape.lineTo(-w / 2 + th, th / 2);
                    shape.lineTo(-w / 2 + th, arm);
                    shape.lineTo(-w / 2, arm);
                } else {
                    shape.moveTo(-w / 2, arm);
                    shape.lineTo(-w / 2, -th / 2);
                    shape.lineTo(w / 2, -th / 2);
                    shape.lineTo(w / 2, arm);
                    shape.lineTo(w / 2 - th, arm);
                    shape.lineTo(w / 2 - th, th / 2);
                    shape.lineTo(-w / 2 + th, th / 2);
                    shape.lineTo(-w / 2 + th, arm);
                }
                shape.closePath();
                const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
                geo.rotateX(-Math.PI / 2);
                normalizeShapeUVs(geo, 6);
                group.add(new THREE.Mesh(geo, primaryMat));
            } else {
                // Straight wall with optional real pierced opening cutout
                const shape = new THREE.Shape();
                shape.moveTo(-w / 2, 0);
                shape.lineTo(w / 2, 0);
                shape.lineTo(w / 2, h);
                shape.lineTo(-w / 2, h);
                shape.closePath();

                if (p.hasOpening) {
                    const ow = clampNum(p.openWidth, 1, w - 0.6, Math.min(4, w * 0.5));
                    const oh = clampNum(p.openHeight, 1, h - 0.6, Math.min(5, h * 0.6));
                    const oy = clampNum(p.openSill, 0.2, h - oh - 0.2, 3);
                    const hole = new THREE.Path();
                    hole.moveTo(-ow / 2, oy);
                    hole.lineTo(ow / 2, oy);
                    hole.lineTo(ow / 2, oy + oh);
                    hole.lineTo(-ow / 2, oy + oh);
                    hole.closePath();
                    shape.holes.push(hole);
                }

                const geo = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false });
                geo.translate(0, 0, -th / 2);
                normalizeShapeUVs(geo, 6);
                group.add(new THREE.Mesh(geo, primaryMat));
            }
        } else if (el.type === 'slab' || el.type === 'roof') {
            const w = clampNum(p.width, 1, 150, 14);
            const d = clampNum(p.depth, 1, 150, 10);
            const th = clampNum(p.thickness, 0.15, 4, 0.65);
            const rad = clampNum(p.radius, 0, Math.min(w, d) * 0.48, p.subType === 'rounded' ? 2.5 : 0);
            const sub = p.subType || 'straight';

            if (sub === 'pergola') {
                const beamCount = Math.max(3, Math.round(w / 1.5));
                const frame1 = new THREE.Mesh(new THREE.BoxGeometry(w, th, 0.4), accentMat);
                frame1.position.set(0, th / 2, -d / 2 + 0.2);
                const frame2 = frame1.clone();
                frame2.position.z = d / 2 - 0.2;
                group.add(frame1, frame2);
                for (let i = 0; i < beamCount; i++) {
                    const bx = -w / 2 + (i / Math.max(1, beamCount - 1)) * w;
                    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.25, th * 0.8, d), primaryMat);
                    slat.position.set(bx, th / 2, 0);
                    group.add(slat);
                }
            } else if (sub === 'sloped') {
                const slopeH = clampNum(p.height, 0.5, 20, 3.5);
                const s = new THREE.Shape();
                s.moveTo(-d / 2, 0);
                s.lineTo(d / 2, 0);
                s.lineTo(0, slopeH);
                s.closePath();
                const geo = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
                geo.translate(0, 0, -w / 2);
                geo.rotateY(Math.PI / 2);
                normalizeShapeUVs(geo, 6);
                group.add(new THREE.Mesh(geo, primaryMat));
            } else {
                const s = buildCurvedBoxShape(w, d, p);
                const bev = clampNum(p.bevelSize, 0, Math.min(w, d, th) * 0.25, 0);
                const geo = new THREE.ExtrudeGeometry(s, {
                    depth: Math.max(0.1, th - bev * 2),
                    bevelEnabled: bev > 0.01,
                    bevelThickness: bev,
                    bevelSize: bev,
                    bevelSegments: 3,
                    curveSegments: 24
                });
                geo.rotateX(-Math.PI / 2);
                if (bev > 0.01) geo.translate(0, bev, 0);
                applyTopTaper(geo, p.taperTop, th);
                normalizeShapeUVs(geo, 6);
                group.add(new THREE.Mesh(geo, primaryMat));
            }
        } else if (el.type === 'column') {
            const w = clampNum(p.width, 0.3, 10, 1.2);
            const d = clampNum(p.depth, 0.3, 10, 1.2);
            const h = clampNum(p.height, 1, 50, 11);
            const sub = p.subType || 'square';
            const baseH = Math.min(0.6, h * 0.08);
            const capH = Math.min(0.5, h * 0.07);
            const shaftH = Math.max(0.4, h - baseH - capH);
            if (sub === 'circular') {
                const plinth = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.62, w * 0.65, baseH, 28), accentMat);
                plinth.position.y = baseH / 2;
                const shaft = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, shaftH, 28), primaryMat);
                shaft.position.y = baseH + shaftH / 2;
                const cap = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.64, w * 0.52, capH, 28), accentMat);
                cap.position.y = baseH + shaftH + capH / 2;
                group.add(plinth, shaft, cap);
            } else if (sub === 'fluted_facade') {
                const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
                base.position.y = h / 2;
                const plinth = new THREE.Mesh(new THREE.BoxGeometry(w * 1.15, baseH, d * 1.15), accentMat);
                plinth.position.y = baseH / 2;
                const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 1.15, capH, d * 1.15), accentMat);
                cap.position.y = h - capH / 2;
                group.add(base, plinth, cap);
                const flutes = 4;
                for (let i = 0; i < flutes; i++) {
                    const fx = -w * 0.36 + (i / (flutes - 1)) * (w * 0.72);
                    const rib = new THREE.Mesh(new THREE.BoxGeometry(w * 0.1, shaftH, 0.1), accentMat);
                    rib.position.set(fx, baseH + shaftH / 2, d / 2 + 0.05);
                    group.add(rib);
                }
            } else {
                const cw = w;
                const cd = sub === 'square' ? w : d;
                const plinth = new THREE.Mesh(new THREE.BoxGeometry(cw * 1.16, baseH, cd * 1.16), accentMat);
                plinth.position.y = baseH / 2;
                const shaft = new THREE.Mesh(new THREE.BoxGeometry(cw, shaftH, cd), primaryMat);
                shaft.position.y = baseH + shaftH / 2;
                const cap = new THREE.Mesh(new THREE.BoxGeometry(cw * 1.16, capH, cd * 1.16), accentMat);
                cap.position.y = baseH + shaftH + capH / 2;
                group.add(plinth, shaft, cap);
            }
        } else if (el.type === 'balcony') {
            const w = clampNum(p.width, 2, 80, 12);
            const d = clampNum(p.depth, 1.5, 25, 4.5);
            const th = clampNum(p.thickness, 0.2, 2.5, 0.65);
            const segs = Math.round(clampNum(p.segments, 12, 64, 28));
            const sub = p.subType || 'semicircular';
            const rOut = clampNum(p.radius, 2, 40, w / 2);
            const rIn = clampNum(p.innerRadius, 0, rOut - 0.8, 0);

            const shape = new THREE.Shape();
            const railPts = [];

            if (sub === 'quarter_circle') {
                for (let i = 0; i <= segs; i++) {
                    const a = (i / segs) * (Math.PI / 2);
                    const x = -w / 2 + Math.cos(a) * rOut;
                    const y = Math.sin(a) * rOut;
                    if (i === 0) shape.moveTo(-w / 2, 0);
                    shape.lineTo(x, y);
                    railPts.push({ x, y });
                }
                shape.lineTo(-w / 2, rOut);
                shape.closePath();
            } else if (sub === 's_shaped') {
                shape.moveTo(-w / 2, 0);
                shape.lineTo(w / 2, 0);
                for (let i = segs; i >= 0; i--) {
                    const t = i / segs;
                    const x = -w / 2 + t * w;
                    const y = d + Math.sin(t * Math.PI * 2) * (d * 0.38);
                    shape.lineTo(x, y);
                    railPts.push({ x, y });
                }
                shape.closePath();
            } else {
                // Semicircular / Full Arc solid slab with optional inner cutout radius
                const arcAngle = sub === 'full_arc' ? Math.PI * 1.25 : Math.PI;
                for (let i = 0; i <= segs; i++) {
                    const a = -arcAngle / 2 + (i / segs) * arcAngle;
                    const x = Math.sin(a) * rOut;
                    const y = Math.cos(a) * rOut;
                    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
                    railPts.push({ x, y });
                }
                if (rIn > 0.2) {
                    for (let i = segs; i >= 0; i--) {
                        const a = -arcAngle / 2 + (i / segs) * arcAngle;
                        shape.lineTo(Math.sin(a) * rIn, Math.cos(a) * rIn);
                    }
                } else {
                    shape.lineTo(Math.sin(arcAngle / 2) * rOut, 0);
                    shape.lineTo(Math.sin(-arcAngle / 2) * rOut, 0);
                }
                shape.closePath();
            }

            const geo = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false });
            geo.rotateX(Math.PI / 2);
            geo.translate(0, th, 0);
            normalizeShapeUVs(geo, 6);
            group.add(new THREE.Mesh(geo, primaryMat));

            if (p.railing !== 'none') {
                const railGroup = buildRailingForCurve(railPts, clampNum(p.railingHeight, 2, 5, 3.2), p.railing || 'glass', accentMat);
                railGroup.position.y = th;
                group.add(railGroup);
            }
        } else if (el.type === 'arch') {
            const ow = clampNum(p.width, 2, 40, 8);
            const oh = clampNum(p.height, 3, 40, 10);
            const th = clampNum(p.thickness, 0.2, 4, 0.85);
            const archThick = clampNum(p.archThickness, 0.3, 4, 1.0);
            const sub = p.subType || 'semicircular';
            const outerW = ow + archThick * 2;
            const outerH = oh + archThick;

            const shape = new THREE.Shape();
            shape.moveTo(-outerW / 2, 0);
            shape.lineTo(outerW / 2, 0);
            shape.lineTo(outerW / 2, outerH);
            shape.lineTo(-outerW / 2, outerH);
            shape.closePath();

            const hole = new THREE.Path();
            const r = ow / 2;
            const springY = Math.max(0.5, oh - (sub === 'segmental' ? r * 0.45 : (sub === 'elliptical' ? r * 0.65 : r)));
            hole.moveTo(-r, 0);
            hole.lineTo(-r, springY);
            if (sub === 'pointed') {
                hole.quadraticCurveTo(-r * 0.85, oh * 0.85, 0, oh);
                hole.quadraticCurveTo(r * 0.85, oh * 0.85, r, springY);
            } else {
                const segs = 24;
                const ry = oh - springY;
                for (let i = 0; i <= segs; i++) {
                    const a = Math.PI - (i / segs) * Math.PI;
                    hole.lineTo(Math.cos(a) * r, springY + Math.sin(a) * ry);
                }
            }
            hole.lineTo(r, 0);
            hole.closePath();
            shape.holes.push(hole);

            const geo = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false });
            geo.translate(0, 0, -th / 2);
            normalizeShapeUVs(geo, 6);
            group.add(new THREE.Mesh(geo, primaryMat));
        } else if (el.type === 'curve') {
            const rawPts = Array.isArray(p.controlPoints) && p.controlPoints.length >= 2
                ? p.controlPoints
                : [{ x: -8, y: 0 }, { x: -3, y: 3 }, { x: 3, y: -3 }, { x: 8, y: 0 }];
            // Deduplicate consecutive identical points to guarantee valid spline normals
            const cleanPts = [];
            rawPts.forEach(pt => {
                const x = Number(pt.x) || 0, y = Number(pt.y) || 0;
                const prev = cleanPts[cleanPts.length - 1];
                if (!prev || Math.hypot(x - prev.x, y - prev.y) > 0.05) {
                    cleanPts.push({ x, y });
                }
            });
            if (cleanPts.length >= 2) {
                const h = clampNum(p.height, 0.3, 40, 10);
                const th = clampNum(p.thickness, 0.15, 6, 0.6);
                const segs = Math.round(clampNum(p.segments, 12, 96, 36));
                const closed = !!p.closed;
                const curve = new THREE.CatmullRomCurve3(cleanPts.map(pt => new THREE.Vector3(pt.x, pt.y, 0)), closed);
                const sampled = curve.getPoints(segs);

                const shape = new THREE.Shape();
                if (closed) {
                    sampled.forEach((pt, idx) => idx === 0 ? shape.moveTo(pt.x, pt.y) : shape.lineTo(pt.x, pt.y));
                    shape.closePath();
                } else {
                    const halfT = th / 2;
                    const leftPts = [], rightPts = [];
                    for (let i = 0; i < sampled.length; i++) {
                        const prev = sampled[Math.max(0, i - 1)];
                        const next = sampled[Math.min(sampled.length - 1, i + 1)];
                        const dx = next.x - prev.x, dy = next.y - prev.y;
                        const l = Math.hypot(dx, dy) || 1;
                        const nx = -dy / l, ny = dx / l;
                        leftPts.push({ x: sampled[i].x + nx * halfT, y: sampled[i].y + ny * halfT });
                        rightPts.push({ x: sampled[i].x - nx * halfT, y: sampled[i].y - ny * halfT });
                    }
                    leftPts.forEach((pt, idx) => idx === 0 ? shape.moveTo(pt.x, pt.y) : shape.lineTo(pt.x, pt.y));
                    for (let i = rightPts.length - 1; i >= 0; i--) shape.lineTo(rightPts[i].x, rightPts[i].y);
                    shape.closePath();
                }

                const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
                geo.rotateX(-Math.PI / 2);
                normalizeShapeUVs(geo, 6);
                group.add(new THREE.Mesh(geo, primaryMat));
            }
        } else if (el.type === 'projection' || el.type === 'panel' || el.type === 'louver') {
            const w = clampNum(p.width, 0.5, 100, 10);
            const h = clampNum(p.height, 0.3, 40, 2.5);
            const d = clampNum(p.depth, 0.1, 15, 1.2);
            const sub = p.subType || 'horizontal_band';
            if (el.type === 'louver' || sub === 'vertical_fins') {
                const count = Math.max(3, Math.round(w / 0.8));
                for (let i = 0; i < count; i++) {
                    const lx = -w / 2 + (i / Math.max(1, count - 1)) * w;
                    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, h, d), primaryMat);
                    fin.position.set(lx, h / 2, 0);
                    group.add(fin);
                }
            } else if (sub === 'curved_band') {
                const rad = clampNum(p.radius, 2, 50, 8);
                const shape = new THREE.Shape();
                const segs = 24;
                for (let i = 0; i <= segs; i++) {
                    const a = -Math.PI / 3 + (i / segs) * (Math.PI * 2 / 3);
                    const x = Math.sin(a) * (rad + d);
                    const y = Math.cos(a) * (rad + d) - rad;
                    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
                }
                for (let i = segs; i >= 0; i--) {
                    const a = -Math.PI / 3 + (i / segs) * (Math.PI * 2 / 3);
                    shape.lineTo(Math.sin(a) * rad, Math.cos(a) * rad - rad);
                }
                shape.closePath();
                const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
                geo.rotateX(-Math.PI / 2);
                group.add(new THREE.Mesh(geo, primaryMat));
            } else if (sub === 'facade_frame') {
                const border = 0.45;
                const s = new THREE.Shape();
                s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
                const hole = new THREE.Path();
                hole.moveTo(-w / 2 + border, border);
                hole.lineTo(w / 2 - border, border);
                hole.lineTo(w / 2 - border, h - border);
                hole.lineTo(-w / 2 + border, h - border);
                hole.closePath();
                s.holes.push(hole);
                const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
                geo.translate(0, 0, -d / 2);
                group.add(new THREE.Mesh(geo, primaryMat));
            } else {
                const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
                m.position.y = h / 2;
                group.add(m);
            }
        } else if (el.type === 'window' || el.type === 'door') {
            const w = clampNum(p.width, 1, 30, el.type === 'door' ? 4 : 5);
            const h = clampNum(p.height, 1, 25, el.type === 'door' ? 7.5 : 5);
            const th = clampNum(p.thickness, 0.15, 2, 0.35);
            const fThick = clampNum(p.frameThickness, 0.08, 0.8, 0.2);
            const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.42 });

            if (p.subType === 'circular' && el.type === 'window') {
                const rad = w / 2;
                const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, fThick * 0.5, 12, 32), accentMat);
                ring.position.y = rad;
                const disc = new THREE.Mesh(new THREE.CylinderGeometry(rad - fThick * 0.4, rad - fThick * 0.4, 0.06, 28), glassMat);
                disc.rotation.x = Math.PI / 2;
                disc.position.y = rad;
                group.add(ring, disc);
            } else {
                const topF = new THREE.Mesh(new THREE.BoxGeometry(w, fThick, th), accentMat);
                topF.position.y = h - fThick / 2;
                const botF = new THREE.Mesh(new THREE.BoxGeometry(w, fThick, th), accentMat);
                botF.position.y = fThick / 2;
                const leftF = new THREE.Mesh(new THREE.BoxGeometry(fThick, h, th), accentMat);
                leftF.position.set(-w / 2 + fThick / 2, h / 2, 0);
                const rightF = leftF.clone();
                rightF.position.x = w / 2 - fThick / 2;
                group.add(topF, botF, leftF, rightF);

                if (el.type === 'window') {
                    const glass = new THREE.Mesh(new THREE.BoxGeometry(w - fThick * 2, h - fThick * 2, 0.06), glassMat);
                    glass.position.y = h / 2;
                    const mullion = new THREE.Mesh(new THREE.BoxGeometry(fThick * 0.6, h - fThick * 2, th * 0.7), accentMat);
                    mullion.position.y = h / 2;
                    group.add(glass, mullion);
                } else {
                    const leaf = new THREE.Mesh(new THREE.BoxGeometry(w - fThick * 2, h - fThick, th * 0.5), primaryMat);
                    leaf.position.y = (h - fThick) / 2;
                    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.14), accentMat);
                    handle.position.set(w * 0.3, h * 0.45, th * 0.35);
                    group.add(leaf, handle);
                }
            }
        } else if (el.type === 'light') {
            const sub = p.subType || 'led_strip';
            const intensity = clampNum(p.intensity, 0.1, 10, 1.8);
            const range = clampNum(p.range, 2, 80, 22);
            const col = p.color || '#ffe4b5';
            const bulbMat = new THREE.MeshBasicMaterial({ color: col });

            if (sub === 'led_strip') {
                const w = clampNum(p.width, 1, 60, 8);
                const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.12), bulbMat);
                group.add(strip);
            } else {
                const fix = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 14), bulbMat);
                group.add(fix);
            }
            const ptLight = new THREE.PointLight(col, intensity, range, 1.4);
            group.add(ptLight);
        }

        group.traverse(ch => {
            if (ch.isMesh) {
                ch.castShadow = true;
                ch.receiveShadow = true;
                ch.userData.elevationElementId = el.id;
            }
        });
        group.userData.elevationElementId = el.id;
        group.position.set(el.position?.x || 0, el.position?.y || 0, el.position?.z || 0);
        group.rotation.set(
            ((el.rotation?.x || 0) * Math.PI) / 180,
            ((el.rotation?.y || 0) * Math.PI) / 180,
            ((el.rotation?.z || 0) * Math.PI) / 180
        );
        group.scale.set(el.scale?.x || 1, el.scale?.y || 1, el.scale?.z || 1);
        group.visible = el.visible !== false;
        return group;
    }

    function disposeElevationGroup(grp) {
        if (!grp) return;
        const children = [...grp.children];
        children.forEach(ch => {
            grp.remove(ch);
            ch.traverse(obj => {
                if (obj.geometry) obj.geometry.dispose();
                if (obj.material) {
                    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                    mats.forEach(m => { if (m && m.dispose) m.dispose(); });
                }
            });
        });
    }

    function syncBaseBuildingReference() {
        if (!esBaseRefGroup) return;
        disposeElevationGroup(esBaseRefGroup);

        // Clone real main building geometry (walls, slabs, openings, roofs) scaled into feet
        const ppf3D = ((typeof state !== 'undefined' && state.pixelsPerFoot) || 15) * 0.5;
        if (typeof houseGroup !== 'undefined' && houseGroup && houseGroup.children.length > 0) {
            houseGroup.children.forEach(ch => {
                if (!ch || ch.userData && (ch.userData.isInfiniteGround || ch.userData.isElevationStudioMirror)) return;
                if (ch.name === 'InfiniteHorizonGround') return;
                const cloned = ch.clone(true);
                cloned.scale.multiplyScalar(1 / ppf3D);
                cloned.position.multiplyScalar(1 / ppf3D);
                cloned.traverse(obj => {
                    if (obj.userData) delete obj.userData.elevationElementId;
                });
                esBaseRefGroup.add(cloned);
            });
            if (esBaseRefGroup.children.length > 0) return;
        }

        const dims = (typeof state !== 'undefined' && state.dimensions) ? state.dimensions : { w: 30, l: 50 };
        const w = clampNum(dims.w, 10, 200, 30);
        const l = clampNum(dims.l, 10, 200, 50);
        const floors = (typeof state !== 'undefined' && Array.isArray(state.floors) && state.floors.length) ? state.floors.length : 1;
        const totalH = floors * ((typeof state !== 'undefined' && Number(state.wallHeightFt)) || 11);
        const refMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85, transparent: true, opacity: 0.35, depthWrite: false });
        const box = new THREE.Mesh(new THREE.BoxGeometry(w, totalH, l), refMat);
        box.position.y = totalH / 2;
        esBaseRefGroup.add(box);
    }

    function buildUnityGizmo() {
        if (esGizmoGroup) {
            esScene.remove(esGizmoGroup);
            esGizmoGroup = null;
        }
        esGizmoGroup = new THREE.Group();
        esGizmoGroup.visible = false;

        const makeAxis = (axis, color, dir) => {
            const g = new THREE.Group();
            const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 });
            const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 4.2, 10), mat);
            shaft.position.y = 2.1;
            const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 12), mat);
            cone.position.y = 4.65;
            shaft.userData.esGizmoAxis = axis;
            cone.userData.esGizmoAxis = axis;
            shaft.renderOrder = 999;
            cone.renderOrder = 999;
            g.add(shaft, cone);
            if (dir === 'x') g.rotation.z = -Math.PI / 2;
            if (dir === 'z') g.rotation.x = Math.PI / 2;
            return g;
        };

        esGizmoGroup.add(makeAxis('x', 0xef4444, 'x')); // Red X
        esGizmoGroup.add(makeAxis('y', 0x22c55e, 'y')); // Green Y (Up/Down)
        esGizmoGroup.add(makeAxis('z', 0x3b82f6, 'z')); // Blue Z
        esScene.add(esGizmoGroup);
    }

    function rebuildElevationScene() {
        if (!esRootGroup) return;
        disposeElevationGroup(esRootGroup);
        meshByElementId.clear();

        const list = getElements();
        list.forEach(el => {
            try {
                const grp = buildElementMesh(el);
                esRootGroup.add(grp);
                meshByElementId.set(el.id, grp);
            } catch (err) {
                console.warn('Elevation Studio element build failed:', el.id, err);
            }
        });
        updateSelectionVisual();
    }

    function updateSelectionVisual() {
        if (!esScene) return;
        if (esSelectionBox) {
            esScene.remove(esSelectionBox);
            if (esSelectionBox.geometry) esSelectionBox.geometry.dispose();
            if (esSelectionBox.material) esSelectionBox.material.dispose();
            esSelectionBox = null;
        }
        if (selectedIds.length === 1) {
            const obj = meshByElementId.get(selectedIds[0]);
            if (obj) {
                esSelectionBox = new THREE.BoxHelper(obj, 0x08d5e8);
                esSelectionBox.raycast = () => {};
                esScene.add(esSelectionBox);
                if (esGizmoGroup) {
                    const box = new THREE.Box3().setFromObject(obj);
                    const c = box.getCenter(new THREE.Vector3());
                    esGizmoGroup.position.copy(c);
                    esGizmoGroup.visible = true;
                }
                return;
            }
        }
        if (esGizmoGroup) esGizmoGroup.visible = false;
    }

    function selectElevationElement(id, additive = false) {
        if (!id) {
            selectedIds = [];
        } else if (additive) {
            const idx = selectedIds.indexOf(id);
            if (idx >= 0) selectedIds.splice(idx, 1);
            else selectedIds.push(id);
        } else {
            selectedIds = [id];
        }
        updateSelectionVisual();
        renderElevationProperties();
    }

    function createElevationElement(type, overrides = {}) {
        pushElevationUndo();
        const id = 'elev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
        const dims = (typeof state !== 'undefined' && state.dimensions) ? state.dimensions : { w: 30, l: 50 };
        const frontZ = Math.round(((dims.l || 50) / 2) + 2);
        const staggerX = (getElements().length % 4) * 3 - 4.5;
        const defaults = {
            cube: { name: 'Modeling Cube', params: { width: 6, height: 6, depth: 6, bevelSize: 0, taperTop: 1.0, edgeFront: 0, edgeBack: 0, edgeLeft: 0, edgeRight: 0 }, position: { x: staggerX, y: 0, z: frontZ } },
            wall: { name: 'Facade Wall', params: { width: 14, height: 11, thickness: 0.75, subType: 'straight', hasOpening: false }, position: { x: 0, y: 0, z: frontZ } },
            slab: { name: 'Elevation Slab', params: { width: 16, depth: 10, thickness: 0.65, subType: 'rounded', radius: 2.5, bevelSize: 0, edgeFront: 0, edgeBack: 0, edgeLeft: 0, edgeRight: 0 }, position: { x: 0, y: 11, z: frontZ } },
            column: { name: 'Facade Column', params: { width: 1.5, depth: 1.5, height: 11, subType: 'circular' }, position: { x: staggerX, y: 0, z: frontZ } },
            balcony: { name: 'Curved Balcony', params: { width: 12, depth: 4.5, radius: 6, innerRadius: 0, thickness: 0.65, subType: 'semicircular', railing: 'glass', railingHeight: 3.2 }, position: { x: 0, y: 11, z: frontZ } },
            curve: { name: 'Freeform Facade Curve', params: { height: 11, thickness: 0.6, segments: 36, closed: false, controlPoints: [{ x: -8, y: 0 }, { x: -3, y: 2.5 }, { x: 3, y: -2.5 }, { x: 8, y: 0 }] }, position: { x: 0, y: 0, z: frontZ } },
            arch: { name: 'Architectural Arch', params: { width: 8, height: 10, thickness: 0.85, archThickness: 1.2, subType: 'semicircular' }, position: { x: 0, y: 0, z: frontZ } },
            window: { name: 'Facade Window', params: { width: 6, height: 5, thickness: 0.35, frameThickness: 0.2, subType: 'sliding' }, position: { x: staggerX, y: 3.5, z: frontZ } },
            door: { name: 'Entrance Door', params: { width: 4.5, height: 8, thickness: 0.4, frameThickness: 0.22, subType: 'pivot' }, position: { x: 0, y: 0, z: frontZ } },
            roof: { name: 'Roof Canopy / Pergola', params: { width: 18, depth: 12, thickness: 0.6, height: 3.5, subType: 'pergola', edgeFront: 0, edgeBack: 0, edgeLeft: 0, edgeRight: 0 }, position: { x: 0, y: 11, z: 0 } },
            projection: { name: 'Curved Band Projection', params: { width: 14, height: 1.5, depth: 2.2, radius: 10, subType: 'curved_band' }, position: { x: 0, y: 10.5, z: frontZ } },
            panel: { name: 'Facade Cladding Panel', params: { width: 8, height: 11, depth: 0.4, subType: 'marble_panel' }, position: { x: staggerX, y: 0, z: frontZ } },
            louver: { name: 'Vertical Facade Louvers', params: { width: 8, height: 11, depth: 0.6, subType: 'wooden_louvers' }, position: { x: staggerX, y: 0, z: frontZ } },
            light: { name: 'Facade Light', params: { width: 8, intensity: 2.0, range: 24, color: '#ffe4b5', subType: 'led_strip' }, position: { x: 0, y: 10.2, z: frontZ } }
        };
        const def = defaults[type] || defaults.wall;
        const el = {
            id,
            type,
            name: overrides.name || def.name,
            groupId: null,
            visible: true,
            locked: false,
            position: { x: 0, y: 0, z: 0, ...(def.position || {}), ...(overrides.position || {}) },
            rotation: { x: 0, y: 0, z: 0, ...(overrides.rotation || {}) },
            scale: { x: 1, y: 1, z: 1, ...(overrides.scale || {}) },
            params: { ...(def.params || {}), ...(overrides.params || {}) },
            materials: { primary: { color: type === 'louver' ? '#8b5a2b' : '#f4f1eb', roughness: 0.5, metalness: 0.05 }, accent: { color: '#1e293b', roughness: 0.35, metalness: 0.75 } },
            metadata: {}
        };
        getElements().push(el);
        rebuildElevationScene();
        selectElevationElement(id);
        return el;
    }

    function setElevationTool(tool) {
        activeTool = tool || 'select';
        document.querySelectorAll('.es-tool-btn').forEach(btn => {
            const isAct = btn.dataset.tool === activeTool;
            btn.className = isAct
                ? 'es-tool-btn w-full px-2.5 py-2 rounded-xl bg-blue-600 text-white text-[11px] font-bold flex items-center gap-2 shadow-sm cursor-pointer'
                : 'es-tool-btn w-full px-2.5 py-2 rounded-xl text-slate-300 hover:bg-white/10 hover:text-white text-[11px] font-semibold flex items-center gap-2 cursor-pointer transition';
        });

        const creatable = ['cube', 'wall', 'slab', 'column', 'balcony', 'curve', 'arch', 'window', 'door', 'roof', 'projection', 'panel', 'louver', 'light'];
        if (creatable.includes(activeTool)) {
            createElevationElement(activeTool);
            activeTool = 'select';
            setTimeout(() => setElevationTool('select'), 80);
        } else if (activeTool === 'material' && typeof openMaterialLibraryModal === 'function') {
            openMaterialLibraryModal();
        } else if (activeTool === 'lighting') {
            cycleElevationLighting();
        }
    }

    function setElevationTransformMode(mode) {
        transformMode = mode;
        ['move', 'rotate', 'scale'].forEach(m => {
            const b = document.getElementById(`es-xform-${m}`);
            if (b) b.className = m === mode
                ? 'px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold cursor-pointer'
                : 'px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white text-[11px] font-semibold cursor-pointer';
        });
    }

    function setElevationView(preset) {
        if (!esActiveCam || !esControls) return;
        const target = esControls.target.clone();
        const dist = 55;
        const map = {
            front: [0, 12, dist],
            back: [0, 12, -dist],
            left: [-dist, 12, 0],
            right: [dist, 12, 0],
            top: [0, dist * 1.2, 0.01],
            perspective: [36, 26, 44]
        };
        if (preset === 'orthographic' || preset === 'perspective') {
            cameraMode = preset;
            const vp = document.getElementById('es-viewport');
            const w = (vp && vp.clientWidth) || 900;
            const h = (vp && vp.clientHeight) || 600;
            const aspect = w / Math.max(1, h);
            if (preset === 'orthographic') {
                const frustum = 48;
                esOrthoCam.left = -frustum * aspect / 2;
                esOrthoCam.right = frustum * aspect / 2;
                esOrthoCam.top = frustum / 2;
                esOrthoCam.bottom = -frustum / 2;
                esOrthoCam.position.copy(esPerspCam.position);
                esOrthoCam.updateProjectionMatrix();
                esActiveCam = esOrthoCam;
            } else {
                esPerspCam.position.copy(esOrthoCam.position);
                esActiveCam = esPerspCam;
            }
            esControls.object = esActiveCam;
            esControls.update();
            return;
        }
        if (preset === 'focus' && selectedIds.length > 0) {
            const obj = meshByElementId.get(selectedIds[0]);
            if (obj) {
                const box = new THREE.Box3().setFromObject(obj);
                const center = box.getCenter(new THREE.Vector3());
                esControls.target.copy(center);
                esActiveCam.position.set(center.x + 18, center.y + 12, center.z + 22);
                esControls.update();
                return;
            }
        }
        if (preset === 'fit') {
            esControls.target.set(0, 6, 0);
            esActiveCam.position.set(38, 28, 48);
            esControls.update();
            return;
        }
        const coords = map[preset];
        if (coords) {
            esActiveCam.position.set(target.x + coords[0], coords[1], target.z + coords[2]);
            esControls.update();
        }
    }

    function cycleElevationLighting(presetOverride) {
        const order = ['daylight', 'evening', 'night'];
        lightingPreset = presetOverride || order[(order.indexOf(lightingPreset) + 1) % order.length];
        if (!esScene || !esDirLight || !esHemiLight || !esAmbLight) return;

        if (lightingPreset === 'night') {
            esScene.background = new THREE.Color(0x0b1220);
            esAmbLight.intensity = 0.16;
            esHemiLight.intensity = 0.28;
            esDirLight.intensity = 0.35;
            esDirLight.color.set(0x93c5fd);
        } else if (lightingPreset === 'evening') {
            esScene.background = new THREE.Color(0x1e293b);
            esAmbLight.intensity = 0.24;
            esHemiLight.intensity = 0.48;
            esDirLight.intensity = 1.05;
            esDirLight.color.set(0xfdba74);
        } else {
            esScene.background = new THREE.Color(0xdbeafe);
            esAmbLight.intensity = 0.28;
            esHemiLight.intensity = 0.72;
            esDirLight.intensity = 1.35;
            esDirLight.color.set(0xfff6e5);
        }
        const lbl = document.getElementById('es-light-label');
        if (lbl) lbl.textContent = lightingPreset.charAt(0).toUpperCase() + lightingPreset.slice(1);
    }

    function updateSelectedParam(key, val) {
        if (selectedIds.length === 0) return;
        const el = getElements().find(x => x.id === selectedIds[0]);
        if (!el || el.locked) return;
        pushElevationUndo();
        if (key.startsWith('pos.')) el.position[key.split('.')[1]] = parseFloat(val) || 0;
        else if (key.startsWith('rot.')) el.rotation[key.split('.')[1]] = parseFloat(val) || 0;
        else if (key.startsWith('scale.')) el.scale[key.split('.')[1]] = Math.max(0.1, parseFloat(val) || 1);
        else if (key.startsWith('mat.')) {
            if (!el.materials) el.materials = { primary: {} };
            if (!el.materials.primary) el.materials.primary = {};
            el.materials.primary[key.split('.')[1]] = val;
        } else if (key === 'name') {
            el.name = String(val || el.name);
        } else {
            el.params[key] = val;
        }
        rebuildElevationScene();
    }

    function duplicateSelectedElevation() {
        if (selectedIds.length === 0) return;
        const src = getElements().find(x => x.id === selectedIds[0]);
        if (!src) return;
        pushElevationUndo();
        const clone = JSON.parse(JSON.stringify(src));
        clone.id = 'elev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
        clone.name = src.name + ' (Copy)';
        clone.position.x = (clone.position.x || 0) + 3;
        getElements().push(clone);
        rebuildElevationScene();
        selectElevationElement(clone.id);
    }

    function deleteSelectedElevation() {
        if (selectedIds.length === 0) return;
        pushElevationUndo();
        state.elevationElements = getElements().filter(x => !selectedIds.includes(x.id));
        selectedIds = [];
        rebuildElevationScene();
        renderElevationProperties();
    }

    function addCurveControlPoint() {
        const el = getElements().find(x => x.id === selectedIds[0]);
        if (!el || el.type !== 'curve') return;
        pushElevationUndo();
        const pts = el.params.controlPoints || [];
        const last = pts[pts.length - 1] || { x: 0, y: 0 };
        pts.push({ x: last.x + 4, y: last.y });
        el.params.controlPoints = pts;
        rebuildElevationScene();
        renderElevationProperties();
    }

    function updateCurvePoint(idx, axis, val) {
        const el = getElements().find(x => x.id === selectedIds[0]);
        if (!el || !el.params.controlPoints || !el.params.controlPoints[idx]) return;
        el.params.controlPoints[idx][axis] = parseFloat(val) || 0;
        rebuildElevationScene();
    }

    function extrudeSelected(deltaH = 2.0) {
        if (selectedIds.length === 0) return;
        const el = getElements().find(x => x.id === selectedIds[0]);
        if (!el || el.locked) return;
        pushElevationUndo();
        if (el.params.height !== undefined) el.params.height = clampNum((el.params.height || 6) + deltaH, 0.3, 60, 6);
        else if (el.params.thickness !== undefined) el.params.thickness = clampNum((el.params.thickness || 0.65) + deltaH * 0.25, 0.15, 10, 0.65);
        rebuildElevationScene();
        renderElevationProperties();
    }

    function resetSelectedEdges() {
        if (selectedIds.length === 0) return;
        const el = getElements().find(x => x.id === selectedIds[0]);
        if (!el || el.locked) return;
        pushElevationUndo();
        ['edgeFront', 'edgeBack', 'edgeLeft', 'edgeRight', 'bevelSize', 'radius'].forEach(k => { el.params[k] = 0; });
        el.params.taperTop = 1.0;
        rebuildElevationScene();
        renderElevationProperties();
    }

    function toggleVisibility(id) {
        const el = getElements().find(x => x.id === id);
        if (!el) return;
        el.visible = (el.visible === false);
        rebuildElevationScene();
        renderElevationProperties();
    }

    function toggleLock(id) {
        const el = getElements().find(x => x.id === id);
        if (!el) return;
        el.locked = !el.locked;
        renderElevationProperties();
    }

    function renderElevationProperties() {
        const panel = document.getElementById('es-properties-body');
        if (!panel) return;
        const allEls = getElements();
        const outlinerHtml = `
            <div class="mb-3 p-2 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1 max-h-36 overflow-y-auto">
                <div class="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center justify-between px-1 pb-1">
                    <span>Scene Objects (${allEls.length})</span>
                    <span class="text-cyan-400">W/E/R</span>
                </div>
                ${allEls.length === 0 ? '<div class="text-[10px] text-slate-500 px-1 py-1">No objects yet. Pick a tool on the left.</div>' : allEls.map(item => `
                    <div class="flex items-center justify-between gap-1 px-1.5 py-1 rounded-lg ${selectedIds.includes(item.id) ? 'bg-blue-600/30 border border-cyan-500/40' : 'hover:bg-white/5'} text-[10px]">
                        <button type="button" onclick="ElevationStudio.selectElement('${item.id}')" class="flex-1 text-left truncate font-semibold ${selectedIds.includes(item.id) ? 'text-white' : 'text-slate-300'} cursor-pointer">${String(item.name || item.type).replace(/</g, '&lt;')}</button>
                        <button type="button" onclick="ElevationStudio.toggleVisibility('${item.id}')" class="text-slate-400 hover:text-cyan-300 px-1 cursor-pointer" title="Show / Hide"><i class="fa-regular ${item.visible === false ? 'fa-eye-slash text-amber-400' : 'fa-eye'}"></i></button>
                        <button type="button" onclick="ElevationStudio.toggleLock('${item.id}')" class="text-slate-400 hover:text-amber-300 px-1 cursor-pointer" title="Lock / Unlock"><i class="fa-solid ${item.locked ? 'fa-lock text-amber-400' : 'fa-lock-open'}"></i></button>
                    </div>
                `).join('')}
            </div>`;

        if (selectedIds.length === 0) {
            panel.innerHTML = outlinerHtml + `
                <div class="text-center py-6 text-slate-400 space-y-2">
                    <i class="fa-solid fa-cubes text-2xl text-cyan-400"></i>
                    <div class="text-xs font-bold text-slate-200">No Object Selected</div>
                    <p class="text-[11px]">Start with a <b>Cube</b>, <b>Wall</b>, <b>Balcony</b>, <b>Curve</b>, or <b>Arch</b>, then use <b>W</b> (Move / Up-Down), <b>E</b> (Rotate), <b>R</b> (Scale), and <b>4-Edge Curvature</b>.</p>
                </div>`;
            return;
        }

        const el = getElements().find(x => x.id === selectedIds[0]);
        if (!el) return;
        const p = el.params || {};
        const mat = (el.materials && el.materials.primary) || {};
        const inp = 'w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-bold outline-none focus:border-cyan-400';
        const lbl = 'block text-[10px] font-bold text-slate-400 uppercase mb-0.5';

        const subOptions = {
            wall: ['straight', 'l_shape', 'u_shape', 'rounded_corner', 'curved'],
            slab: ['straight', 'rounded', 'pergola', 'sloped'],
            roof: ['pergola', 'sloped', 'straight', 'rounded'],
            column: ['circular', 'square', 'rectangular', 'fluted_facade'],
            balcony: ['semicircular', 'quarter_circle', 'full_arc', 's_shaped'],
            arch: ['semicircular', 'segmental', 'pointed', 'elliptical'],
            projection: ['curved_band', 'facade_frame', 'horizontal_band', 'vertical_fins'],
            window: ['sliding', 'fixed', 'casement', 'circular'],
            door: ['pivot', 'main', 'double', 'sliding'],
            light: ['led_strip', 'wall_sconce', 'spotlight', 'landscape']
        }[el.type];

        panel.innerHTML = outlinerHtml + `
            <div class="space-y-3 text-xs">
                <div>
                    <label class="${lbl}">Element Name</label>
                    <input type="text" value="${el.name || el.type}" onchange="ElevationStudio.updateParam('name', this.value)" class="${inp}">
                </div>
                ${subOptions ? `
                <div>
                    <label class="${lbl}">Style / Variant</label>
                    <select onchange="ElevationStudio.updateParam('subType', this.value)" class="${inp}">
                        ${subOptions.map(s => `<option value="${s}" ${p.subType === s ? 'selected' : ''}>${s.replace('_', ' ').toUpperCase()}</option>`).join('')}
                    </select>
                </div>` : ''}
                <div class="grid grid-cols-3 gap-1.5">
                    <div><label class="${lbl}">Pos X</label><input type="number" step="0.5" value="${el.position.x || 0}" onchange="ElevationStudio.updateParam('pos.x', this.value)" class="${inp}"></div>
                    <div><label class="${lbl}">Pos Y</label><input type="number" step="0.5" value="${el.position.y || 0}" onchange="ElevationStudio.updateParam('pos.y', this.value)" class="${inp}"></div>
                    <div><label class="${lbl}">Pos Z</label><input type="number" step="0.5" value="${el.position.z || 0}" onchange="ElevationStudio.updateParam('pos.z', this.value)" class="${inp}"></div>
                </div>
                <div class="grid grid-cols-3 gap-1.5">
                    <div><label class="${lbl}">Rot Y°</label><input type="number" step="15" value="${el.rotation.y || 0}" onchange="ElevationStudio.updateParam('rot.y', this.value)" class="${inp}"></div>
                    <div><label class="${lbl}">Width</label><input type="number" step="0.5" min="0.5" value="${p.width || 8}" onchange="ElevationStudio.updateParam('width', parseFloat(this.value))" class="${inp}"></div>
                    <div><label class="${lbl}">Height</label><input type="number" step="0.5" min="0.3" value="${p.height || 11}" onchange="ElevationStudio.updateParam('height', parseFloat(this.value))" class="${inp}"></div>
                </div>
                <div class="grid grid-cols-2 gap-1.5">
                    <div><label class="${lbl}">Depth / Thick</label><input type="number" step="0.2" min="0.15" value="${p.depth || p.thickness || 0.75}" onchange="ElevationStudio.updateParam('${p.depth !== undefined ? 'depth' : 'thickness'}', parseFloat(this.value))" class="${inp}"></div>
                    <div><label class="${lbl}">Curve Radius</label><input type="number" step="0.5" min="0" value="${p.radius || 6}" onchange="ElevationStudio.updateParam('radius', parseFloat(this.value))" class="${inp}"></div>
                </div>
                ${['cube', 'slab', 'roof', 'panel'].includes(el.type) ? `
                <div class="p-2 rounded-xl bg-slate-800/80 border border-cyan-500/30 space-y-2">
                    <div class="flex items-center justify-between">
                        <span class="${lbl} text-cyan-300">Edge Shaping &amp; Extrude</span>
                        <button type="button" onclick="ElevationStudio.resetEdges()" class="text-[10px] text-slate-300 hover:text-white underline cursor-pointer">Reset</button>
                    </div>
                    <div class="grid grid-cols-2 gap-1.5">
                        <div><label class="${lbl}">Front Edge</label><input type="number" step="0.5" min="-12" max="12" value="${p.edgeFront || 0}" onchange="ElevationStudio.updateParam('edgeFront', parseFloat(this.value))" class="${inp}"></div>
                        <div><label class="${lbl}">Back Edge</label><input type="number" step="0.5" min="-12" max="12" value="${p.edgeBack || 0}" onchange="ElevationStudio.updateParam('edgeBack', parseFloat(this.value))" class="${inp}"></div>
                        <div><label class="${lbl}">Left Edge</label><input type="number" step="0.5" min="-12" max="12" value="${p.edgeLeft || 0}" onchange="ElevationStudio.updateParam('edgeLeft', parseFloat(this.value))" class="${inp}"></div>
                        <div><label class="${lbl}">Right Edge</label><input type="number" step="0.5" min="-12" max="12" value="${p.edgeRight || 0}" onchange="ElevationStudio.updateParam('edgeRight', parseFloat(this.value))" class="${inp}"></div>
                        <div><label class="${lbl}">Bevel</label><input type="number" step="0.1" min="0" max="2" value="${p.bevelSize || 0}" onchange="ElevationStudio.updateParam('bevelSize', parseFloat(this.value))" class="${inp}"></div>
                        <div><label class="${lbl}">Top Taper</label><input type="number" step="0.1" min="0.2" max="2" value="${p.taperTop !== undefined ? p.taperTop : 1.0}" onchange="ElevationStudio.updateParam('taperTop', parseFloat(this.value))" class="${inp}"></div>
                    </div>
                    <div class="grid grid-cols-2 gap-1.5">
                        <button type="button" onclick="ElevationStudio.extrudeSelected(2)" class="py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-bold cursor-pointer">Extrude +2'</button>
                        <button type="button" onclick="ElevationStudio.extrudeSelected(-1)" class="py-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 text-[10px] font-bold cursor-pointer">Extrude -1'</button>
                    </div>
                </div>` : ''}
                ${el.type === 'balcony' ? `
                <div>
                    <label class="${lbl}">Railing Style</label>
                    <select onchange="ElevationStudio.updateParam('railing', this.value)" class="${inp}">
                        <option value="glass" ${p.railing === 'glass' ? 'selected' : ''}>Glass Railing</option>
                        <option value="horizontal" ${p.railing === 'horizontal' ? 'selected' : ''}>Horizontal Metal</option>
                        <option value="balusters" ${p.railing === 'balusters' ? 'selected' : ''}>Vertical Balusters</option>
                        <option value="none" ${p.railing === 'none' ? 'selected' : ''}>None</option>
                    </select>
                </div>` : ''}
                ${el.type === 'curve' ? `
                <div class="p-2 rounded-xl bg-slate-800/80 border border-slate-700 space-y-1.5">
                    <div class="flex items-center justify-between">
                        <span class="${lbl}">Spline Control Points</span>
                        <button type="button" onclick="ElevationStudio.addCurvePoint()" class="px-2 py-0.5 bg-cyan-600 text-white rounded text-[10px] font-bold cursor-pointer">+ Point</button>
                    </div>
                    ${(p.controlPoints || []).map((pt, idx) => `
                        <div class="grid grid-cols-2 gap-1">
                            <input type="number" step="0.5" value="${pt.x}" onchange="ElevationStudio.updateCurvePoint(${idx}, 'x', this.value)" class="${inp}">
                            <input type="number" step="0.5" value="${pt.y}" onchange="ElevationStudio.updateCurvePoint(${idx}, 'y', this.value)" class="${inp}">
                        </div>`).join('')}
                    <label class="flex items-center gap-2 text-[11px] font-semibold text-slate-300 cursor-pointer pt-1">
                        <input type="checkbox" ${p.closed ? 'checked' : ''} onchange="ElevationStudio.updateParam('closed', this.checked)"> Closed Solid Spline
                    </label>
                </div>` : ''}
                <div class="p-2 rounded-xl bg-slate-800/80 border border-slate-700 space-y-2">
                    <div class="${lbl} text-cyan-300">PBR Material</div>
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-[11px] text-slate-300">Base Color</span>
                        <input type="color" value="${mat.color || '#f4f1eb'}" onchange="ElevationStudio.updateParam('mat.color', this.value)" class="w-8 h-6 rounded border border-slate-600 cursor-pointer">
                    </div>
                    <label class="block text-[10px] text-slate-400">Roughness (${mat.roughness !== undefined ? mat.roughness : 0.55})
                        <input type="range" min="0.05" max="1" step="0.05" value="${mat.roughness !== undefined ? mat.roughness : 0.55}" oninput="ElevationStudio.updateParam('mat.roughness', this.value)" class="w-full accent-cyan-400">
                    </label>
                    <label class="block text-[10px] text-slate-400">Metalness (${mat.metalness !== undefined ? mat.metalness : 0.05})
                        <input type="range" min="0" max="1" step="0.05" value="${mat.metalness !== undefined ? mat.metalness : 0.05}" oninput="ElevationStudio.updateParam('mat.metalness', this.value)" class="w-full accent-cyan-400">
                    </label>
                </div>
                <div class="grid grid-cols-2 gap-1.5 pt-1">
                    <button type="button" onclick="ElevationStudio.duplicateSelected()" class="py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg font-bold text-slate-200 cursor-pointer">Duplicate</button>
                    <button type="button" onclick="ElevationStudio.deleteSelected()" class="py-1.5 bg-red-900/50 hover:bg-red-700 border border-red-700 rounded-lg font-bold text-red-200 cursor-pointer">Delete</button>
                </div>
            </div>`;
    }

    function initElevationStudio() {
        const vp = document.getElementById('es-viewport');
        if (!vp || typeof THREE === 'undefined') return;
        if (!esInitialized) {
            esInitialized = true;
            const w = vp.clientWidth || 900;
            const h = vp.clientHeight || 600;

            esScene = new THREE.Scene();
            esScene.background = new THREE.Color(0xdbeafe);

            esPerspCam = new THREE.PerspectiveCamera(55, w / Math.max(1, h), 0.2, 2000);
            esPerspCam.position.set(36, 26, 44);
            esOrthoCam = new THREE.OrthographicCamera(-24, 24, 18, -18, 0.2, 2000);
            esActiveCam = esPerspCam;

            esRenderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
            esRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
            esRenderer.setSize(w, h);
            esRenderer.shadowMap.enabled = true;
            esRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
            esRenderer.outputEncoding = THREE.sRGBEncoding;
            esRenderer.toneMapping = THREE.ACESFilmicToneMapping;
            esRenderer.toneMappingExposure = 1.02;
            vp.appendChild(esRenderer.domElement);

            esAmbLight = new THREE.AmbientLight(0xfffdf8, 0.28);
            esHemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x9a8f82, 0.72);
            esDirLight = new THREE.DirectionalLight(0xfff6e5, 1.35);
            esDirLight.position.set(45, 70, 50);
            esDirLight.castShadow = true;
            esDirLight.shadow.mapSize.set(2048, 2048);
            esDirLight.shadow.camera.near = 5;
            esDirLight.shadow.camera.far = 250;
            esDirLight.shadow.camera.left = -70;
            esDirLight.shadow.camera.right = 70;
            esDirLight.shadow.camera.top = 70;
            esDirLight.shadow.camera.bottom = -70;
            esDirLight.shadow.bias = -0.00015;
            esDirLight.shadow.normalBias = 0.04;
            esScene.add(esAmbLight, esHemiLight, esDirLight);

            const esGround = new THREE.Mesh(
                new THREE.PlaneGeometry(400, 400),
                new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.92, metalness: 0.0 })
            );
            esGround.rotation.x = -Math.PI / 2;
            esGround.position.y = -0.05;
            esGround.receiveShadow = true;
            esScene.add(esGround);

            esGridHelper = new THREE.GridHelper(160, 80, 0x64748b, 0xcbd5e1);
            esAxesHelper = new THREE.AxesHelper(12);
            esRootGroup = new THREE.Group();
            esBaseRefGroup = new THREE.Group();
            esLightGroup = new THREE.Group();
            esScene.add(esGridHelper, esAxesHelper, esBaseRefGroup, esRootGroup, esLightGroup);

            esControls = new THREE.OrbitControls(esActiveCam, esRenderer.domElement);
            esControls.enableDamping = true;
            esControls.dampingFactor = 0.06;
            esControls.maxPolarAngle = Math.PI / 2 - 0.02;
            buildUnityGizmo();
            window.addEventListener('resize', resizeElevationStudio);

            esRenderer.domElement.addEventListener('pointerdown', (e) => {
                const rect = esRenderer.domElement.getBoundingClientRect();
                esPointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                esPointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
                esRaycaster.setFromCamera(esPointer, esActiveCam);

                // 1. Check Unity Gizmo X/Y/Z handles first
                if (esGizmoGroup && esGizmoGroup.visible && selectedIds.length > 0) {
                    const gHits = esRaycaster.intersectObjects(esGizmoGroup.children, true);
                    if (gHits.length > 0 && gHits[0].object.userData.esGizmoAxis) {
                        const el = getElements().find(x => x.id === selectedIds[0]);
                        if (el && !el.locked) {
                            pushElevationUndo();
                            activeGizmoAxis = gHits[0].object.userData.esGizmoAxis;
                            isDraggingObject = true;
                            esControls.enabled = false;
                            dragStartMouse = { x: e.clientX, y: e.clientY };
                            dragStartTransform = {
                                pos: { ...(el.position || { x: 0, y: 0, z: 0 }) },
                                rot: { ...(el.rotation || { x: 0, y: 0, z: 0 }) },
                                scale: { ...(el.scale || { x: 1, y: 1, z: 1 }) }
                            };
                            return;
                        }
                    }
                }

                const hits = esRaycaster.intersectObjects(esRootGroup.children, true);
                if (hits.length > 0) {
                    const id = hits[0].object.userData.elevationElementId;
                    if (id) {
                        selectElevationElement(id, e.shiftKey);
                        const el = getElements().find(x => x.id === id);
                        if (el && !el.locked) {
                            pushElevationUndo();
                            activeGizmoAxis = 'xz';
                            isDraggingObject = true;
                            esControls.enabled = false;
                            dragStartMouse = { x: e.clientX, y: e.clientY };
                            dragStartTransform = {
                                pos: { ...(el.position || { x: 0, y: 0, z: 0 }) },
                                rot: { ...(el.rotation || { x: 0, y: 0, z: 0 }) },
                                scale: { ...(el.scale || { x: 1, y: 1, z: 1 }) }
                            };
                            dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), hits[0].point);
                            dragOffset.set(hits[0].point.x - (el.position.x || 0), 0, hits[0].point.z - (el.position.z || 0));
                        }
                    }
                } else if (!e.shiftKey) {
                    selectElevationElement(null);
                }
            });

            esRenderer.domElement.addEventListener('pointermove', (e) => {
                if (!isDraggingObject || selectedIds.length === 0) return;
                const el = getElements().find(x => x.id === selectedIds[0]);
                if (!el) return;
                const dxPx = e.clientX - dragStartMouse.x;
                const dyPx = e.clientY - dragStartMouse.y;

                if (transformMode === 'rotate') {
                    const deltaDeg = snapEnabled ? Math.round((dxPx * 0.5) / 15) * 15 : (dxPx * 0.5);
                    if (activeGizmoAxis === 'x') el.rotation.x = dragStartTransform.rot.x + deltaDeg;
                    else if (activeGizmoAxis === 'z') el.rotation.z = dragStartTransform.rot.z + deltaDeg;
                    else el.rotation.y = dragStartTransform.rot.y + deltaDeg;
                } else if (transformMode === 'scale') {
                    const factor = Math.max(0.15, 1 + (dxPx - dyPx) * 0.006);
                    if (activeGizmoAxis === 'x') el.scale.x = Number((dragStartTransform.scale.x * factor).toFixed(2));
                    else if (activeGizmoAxis === 'y') el.scale.y = Number((dragStartTransform.scale.y * factor).toFixed(2));
                    else if (activeGizmoAxis === 'z') el.scale.z = Number((dragStartTransform.scale.z * factor).toFixed(2));
                    else {
                        el.scale.x = Number((dragStartTransform.scale.x * factor).toFixed(2));
                        el.scale.y = Number((dragStartTransform.scale.y * factor).toFixed(2));
                        el.scale.z = Number((dragStartTransform.scale.z * factor).toFixed(2));
                    }
                } else {
                    // Move (W): Y-axis moves UP/DOWN vertically; X/Z move along respective axes; XZ drags on ground plane
                    if (activeGizmoAxis === 'y') {
                        el.position.y = snapVal(Math.max(-2, dragStartTransform.pos.y - dyPx * 0.08));
                    } else if (activeGizmoAxis === 'x') {
                        el.position.x = snapVal(dragStartTransform.pos.x + dxPx * 0.08);
                    } else if (activeGizmoAxis === 'z') {
                        el.position.z = snapVal(dragStartTransform.pos.z + dyPx * 0.08);
                    } else {
                        const rect = esRenderer.domElement.getBoundingClientRect();
                        esPointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                        esPointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
                        esRaycaster.setFromCamera(esPointer, esActiveCam);
                        const pt = new THREE.Vector3();
                        if (esRaycaster.ray.intersectPlane(dragPlane, pt)) {
                            el.position.x = snapVal(pt.x - dragOffset.x);
                            el.position.z = snapVal(pt.z - dragOffset.z);
                        }
                    }
                }

                const grp = meshByElementId.get(el.id);
                if (grp) {
                    grp.position.set(el.position.x || 0, el.position.y || 0, el.position.z || 0);
                    grp.rotation.set(((el.rotation.x || 0) * Math.PI) / 180, ((el.rotation.y || 0) * Math.PI) / 180, ((el.rotation.z || 0) * Math.PI) / 180);
                    grp.scale.set(el.scale.x || 1, el.scale.y || 1, el.scale.z || 1);
                }
                updateSelectionVisual();
            });

            window.addEventListener('pointerup', () => {
                if (isDraggingObject) {
                    isDraggingObject = false;
                    activeGizmoAxis = null;
                    if (esControls) esControls.enabled = true;
                    renderElevationProperties();
                }
            });

            // Unity-standard W (Move), E (Rotate), R (Scale), F (Focus), Delete, Ctrl+Z/Y shortcuts when 3D Studio is active
            window.addEventListener('keydown', (e) => {
                const viewEl = document.getElementById('elevation-studio-view');
                if (!viewEl || viewEl.classList.contains('hidden')) return;
                const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
                const k = (e.key || '').toLowerCase();
                if ((e.ctrlKey || e.metaKey) && k === 'z') {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    if (e.shiftKey) elevationRedo(); else elevationUndo();
                    return;
                }
                if ((e.ctrlKey || e.metaKey) && k === 'y') {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    elevationRedo();
                    return;
                }
                if (k === 'w') { e.preventDefault(); setElevationTransformMode('move'); }
                else if (k === 'e') { e.preventDefault(); setElevationTransformMode('rotate'); }
                else if (k === 'r') { e.preventDefault(); setElevationTransformMode('scale'); }
                else if (k === 'f') { e.preventDefault(); setElevationView('focus'); }
                else if (k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSelectedElevation(); }
            }, true);

            const loop = () => {
                esRAF = requestAnimationFrame(loop);
                const viewEl = document.getElementById('elevation-studio-view');
                if (!viewEl || viewEl.classList.contains('hidden')) return;
                if (esControls) esControls.update();
                if (esRenderer && esScene && esActiveCam) esRenderer.render(esScene, esActiveCam);
            };
            loop();
        }

        resizeElevationStudio();
        syncBaseBuildingReference();
        rebuildElevationScene();
        renderElevationProperties();
    }

    function resizeElevationStudio() {
        const vp = document.getElementById('es-viewport');
        if (!vp || !esRenderer || !esActiveCam) return;
        const w = vp.clientWidth || 900;
        const h = vp.clientHeight || 600;
        const aspect = w / Math.max(1, h);
        esRenderer.setSize(w, h);
        if (esPerspCam) {
            esPerspCam.aspect = aspect;
            esPerspCam.updateProjectionMatrix();
        }
        if (esOrthoCam) {
            const frustum = 48;
            esOrthoCam.left = -frustum * aspect / 2;
            esOrthoCam.right = frustum * aspect / 2;
            esOrthoCam.top = frustum / 2;
            esOrthoCam.bottom = -frustum / 2;
            esOrthoCam.updateProjectionMatrix();
        }
    }

    function exportElevationPNG() {
        if (!esRenderer || !esScene || !esActiveCam) return;
        const prevGrid = esGridHelper ? esGridHelper.visible : false;
        const prevAxes = esAxesHelper ? esAxesHelper.visible : false;
        const prevGizmo = esGizmoGroup ? esGizmoGroup.visible : false;
        const prevBox = esSelectionBox ? esSelectionBox.visible : false;
        if (esGridHelper) esGridHelper.visible = false;
        if (esAxesHelper) esAxesHelper.visible = false;
        if (esGizmoGroup) esGizmoGroup.visible = false;
        if (esSelectionBox) esSelectionBox.visible = false;
        esRenderer.render(esScene, esActiveCam);
        const url = esRenderer.domElement.toDataURL('image/png');
        if (esGridHelper) esGridHelper.visible = prevGrid;
        if (esAxesHelper) esAxesHelper.visible = prevAxes;
        if (esGizmoGroup) esGizmoGroup.visible = prevGizmo;
        if (esSelectionBox) esSelectionBox.visible = prevBox;
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(state.currentProjectName || 'Vastu_Arc').replace(/\s+/g, '_')}_Elevation_Studio.png`;
        a.click();
    }

    function importToMainHouse() {
        const exec = () => {
            if (typeof saveCurrentProject === 'function') saveCurrentProject(true);
            if (typeof generate3D === 'function') generate3D(true);
            if (typeof switchView === 'function') switchView('3d');
            if (typeof showToast === 'function') {
                showToast(`Imported ${getElements().length} Elevation Studio model(s) into main 3D house!`, 'success');
            }
        };
        if (typeof window.runWithVastuLoader === 'function') {
            window.runWithVastuLoader('Syncing 3D Studio to 3D Orbit...', exec);
        } else {
            exec();
        }
    }

    window.buildElevationStudioElementMesh = buildElementMesh;
    window.ElevationStudio = {
        init: initElevationStudio,
        resize: resizeElevationStudio,
        setTool: setElevationTool,
        setTransformMode: setElevationTransformMode,
        setView: setElevationView,
        cycleLighting: cycleElevationLighting,
        importToMain: importToMainHouse,
        toggleGrid: () => { showGrid = !showGrid; if (esGridHelper) esGridHelper.visible = showGrid; },
        toggleSnap: () => {
            snapEnabled = !snapEnabled;
            const b = document.getElementById('es-snap-btn');
            if (b) b.textContent = snapEnabled ? 'Snap: ON' : 'Snap: OFF';
        },
        undo: elevationUndo,
        redo: elevationRedo,
        createElement: createElevationElement,
        selectElement: selectElevationElement,
        updateParam: updateSelectedParam,
        duplicateSelected: duplicateSelectedElevation,
        deleteSelected: deleteSelectedElevation,
        addCurvePoint: addCurveControlPoint,
        updateCurvePoint: updateCurvePoint,
        extrudeSelected: extrudeSelected,
        resetEdges: resetSelectedEdges,
        toggleVisibility: toggleVisibility,
        toggleLock: toggleLock,
        rebuild: rebuildElevationScene,
        exportPNG: exportElevationPNG,
        getElements
    };
})();
