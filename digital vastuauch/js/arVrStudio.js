/**
 * ============================================================================
 * arVrStudio.js - Vastu Arc AR & VR Export Studio
 * - Real 1:1 meter-scale GLB export (via THREE.GLTFExporter)
 * - Genuine 64-byte aligned USDZ (USDA) export for iOS AR Quick Look
 * - Complete AR ZIP Package (GLB + USDZ + preview.png + metadata + README)
 * - WebXR immersive-vr walkthrough with wall collision & desktop fallback
 * - Mobile AR viewer launch & HTTPS QR code sharing
 * ============================================================================
 */
(function () {
    let activeExportScope = 'house';
    let lastExportStats = null;
    let vrSession = null;
    let vrRig = null;

    function getSceneMetersScale() {
        const ppf3D = (state && state.pixelsPerFoot ? state.pixelsPerFoot : 15) * 0.5;
        return 0.3048 / ppf3D; // Scene units -> real-world meters (1:1)
    }

    function getProjectSafeName() {
        const raw = (state && state.currentProjectName) ? state.currentProjectName : 'VastuArc_House';
        return raw.replace(/[^a-zA-Z0-9_-]/g, '_');
    }

    function setARVRStatus(msg, type = 'info') {
        const el = document.getElementById('arvr-status-banner');
        if (!el) return;
        const clsMap = {
            info: 'bg-blue-50 text-blue-800 border-blue-200',
            success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
            warn: 'bg-amber-50 text-amber-800 border-amber-200',
            error: 'bg-red-50 text-red-800 border-red-200'
        };
        el.className = `px-3 py-2 rounded-xl border text-xs font-semibold ${clsMap[type] || clsMap.info}`;
        el.textContent = msg;
        el.classList.remove('hidden');
    }

    function setARVRProgress(pct, label = '') {
        const wrap = document.getElementById('arvr-progress-wrap');
        const bar = document.getElementById('arvr-progress-bar');
        const txt = document.getElementById('arvr-progress-text');
        if (!wrap || !bar) return;
        if (pct <= 0 || pct >= 100) {
            if (pct >= 100) {
                bar.style.width = '100%';
                if (txt) txt.textContent = label || '100%';
                setTimeout(() => wrap.classList.add('hidden'), 1200);
            } else {
                wrap.classList.add('hidden');
            }
            return;
        }
        wrap.classList.remove('hidden');
        bar.style.width = `${Math.min(100, Math.max(5, pct))}%`;
        if (txt) txt.textContent = label || `${Math.round(pct)}%`;
    }

    function isExcludedFromExport(obj) {
        if (!obj) return true;
        if (obj.isLight) return true;
        if (obj.userData && (obj.userData.isInfiniteGround || obj.userData.entityType === 'ground')) return true;
        if (obj.name === 'InfiniteHorizonGround') return true;
        if (obj.isMesh && obj.geometry && obj.geometry.type === 'PlaneGeometry') {
            const p = obj.geometry.parameters;
            if (p && (p.width > 1000 || p.height > 1000)) return true;
        }
        return false;
    }

    function classifyEntityType(node) {
        const ud = (node && node.userData) ? node.userData : {};
        if (ud.isCollider || ud.entityType === 'wall_collider') return 'wall_collider';
        if (ud.isDoorPivot || ud.entityType === 'door' || ud.type === 'door') return 'door';
        if (ud.type === 'asset_stair' || ud.isStair || ud.entityType === 'stair') return 'stair';
        if (ud.isFloorSlab || ud.type === 'asset_base_slab' || ud.entityType === 'floor') return 'floor';
        if (ud.type === 'wall' || ud.type === 'balcony_wall' || ud.entityType === 'wall') return 'wall';
        if (ud.type === 'window' || ud.entityType === 'window') return 'window';
        if (ud.type === 'roof' || ud.isRoof || ud.entityType === 'roof') return 'roof';
        if (ud.type === 'road' || ud.isRoad || ud.entityType === 'road') return 'road';
        if (ud.type === 'mep' || ud.entityType === 'mep') return 'mep';
        if (ud.type === 'furniture' || ud.type === 'asset' || ud.type === 'asset_kitchen_slab' || ud.type === 'asset_pillar' || ud.type === 'asset_lift' || ud.entityType === 'furniture') return 'furniture';
        return 'other';
    }

    function cloneFilteredTree(src) {
        if (isExcludedFromExport(src)) return null;
        const clone = src.clone(false);
        clone.userData = Object.assign({}, src.userData || {});
        if (src.children && src.children.length) {
            src.children.forEach(ch => {
                const c = cloneFilteredTree(ch);
                if (c) clone.add(c);
            });
        }
        return clone;
    }

    /**
     * Clones the live houseGroup (or filtered floor/selected scope) at exact 1:1 meters,
     * centered on X/Z with base at Y = 0 (Y-up), with unique IDs, distinct metadata,
     * and separate wall collision geometry.
     */
    function buildNormalizedExportScene(scope = activeExportScope) {
        if (typeof houseGroup === 'undefined' || !houseGroup) {
            throw new Error('3D scene is not initialized yet. Switch to 3D view first.');
        }

        const exportRoot = new THREE.Group();
        exportRoot.name = `${getProjectSafeName()}_${scope}`;

        if (scope === 'selected') {
            if (typeof selected3DItem === 'undefined' || !selected3DItem) {
                throw new Error('No 3D object selected. Click an object in 3D view or choose Complete House.');
            }
            houseGroup.traverse(obj => {
                if (!isExcludedFromExport(obj) && obj.userData && obj.userData.item === selected3DItem && obj.isMesh) {
                    const cloned = obj.clone();
                    obj.updateWorldMatrix(true, false);
                    cloned.applyMatrix4(obj.matrixWorld);
                    exportRoot.add(cloned);
                }
            });
            if (exportRoot.children.length === 0) {
                throw new Error('Selected object has no exportable 3D geometry.');
            }
        } else if (scope === 'floor') {
            const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
            houseGroup.children.forEach(child => {
                if (isExcludedFromExport(child)) return;
                let matchesFloor = false;
                child.traverse(n => {
                    if (n.userData && n.userData.floor && curFloor && n.userData.floor === curFloor) {
                        matchesFloor = true;
                    }
                });
                if (matchesFloor) {
                    const c = cloneFilteredTree(child);
                    if (c) exportRoot.add(c);
                }
            });
            if (exportRoot.children.length === 0) {
                houseGroup.children.forEach(c => {
                    const cl = cloneFilteredTree(c);
                    if (cl) exportRoot.add(cl);
                });
            }
        } else {
            houseGroup.children.forEach(child => {
                const cl = cloneFilteredTree(child);
                if (cl) exportRoot.add(cl);
            });
        }

        const meterScale = getSceneMetersScale();
        exportRoot.scale.setScalar(meterScale);
        exportRoot.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(exportRoot);
        if (!box.isEmpty()) {
            const center = new THREE.Vector3();
            box.getCenter(center);
            exportRoot.position.x -= center.x;
            exportRoot.position.z -= center.z;
            exportRoot.position.y -= box.min.y;
            exportRoot.updateMatrixWorld(true);
        }

        const ox = exportRoot.position.x;
        const oy = exportRoot.position.y;
        const oz = exportRoot.position.z;

        // Assign unique IDs and distinct entityType metadata to every item in the export
        let uidCounter = 0;
        exportRoot.traverse(n => {
            if (n === exportRoot) return;
            const eType = classifyEntityType(n);
            const floorIdx = (n.userData && n.userData.floorIndex !== undefined)
                ? n.userData.floorIndex
                : (n.userData && n.userData.floor && state && Array.isArray(state.floors) ? Math.max(0, state.floors.indexOf(n.userData.floor)) : 0);
            const itemId = `vastu_${eType}_${++uidCounter}`;
            // Strip non-serializable object references (like floor/item refs) before GLTFExporter
            const cleanUd = {
                itemId,
                entityType: eType,
                floorIndex: floorIdx
            };
            if (n.userData && n.userData.isDoorPivot) {
                cleanUd.isDoorPivot = true;
                cleanUd.isSliding = !!n.userData.isSliding;
                cleanUd.hingeSide = n.userData.hingeSide || 'left';
                cleanUd.hingeDir = Number.isFinite(n.userData.hingeDir) ? n.userData.hingeDir : 1;
                cleanUd.swingAngle = Number.isFinite(n.userData.swingAngle) ? n.userData.swingAngle : (cleanUd.hingeDir * Math.PI * 0.48);
                if (Number.isFinite(n.userData.closedRotationY)) cleanUd.closedRotationY = n.userData.closedRotationY;
                if (Array.isArray(n.userData.gatePanelsMeta)) cleanUd.gatePanelsMeta = n.userData.gatePanelsMeta;
                cleanUd.closedX = n.userData.closedX || 0;
                cleanUd.openX = n.userData.openX || 0;
                cleanUd.subType = n.userData.subType || 'room';
            }
            if (n.userData && n.userData.isFloorSlab) cleanUd.isFloorSlab = true;
            n.userData = cleanUd;
            if (!n.name) n.name = itemId;
        });

        // Build separate Wall Collision Layer from actual wall collision geometry (never furniture)
        const collisionGroup = new THREE.Group();
        collisionGroup.name = 'VastuCollisionLayer';
        collisionGroup.userData = { itemId: 'vastu_collision_layer', entityType: 'collision_layer', isCollisionLayer: true };
        const colliderMat = new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.0, depthWrite: false });
        const wallColliderMeta = [];
        const srcWalls = (typeof collidableWalls !== 'undefined' && Array.isArray(collidableWalls)) ? collidableWalls : [];
        let colIdx = 0;
        srcWalls.forEach(w => {
            if (!w || w.isDoor || w.isStair) return;
            if (!Number.isFinite(w.x1) || !Number.isFinite(w.z1) || !Number.isFinite(w.x2) || !Number.isFinite(w.z2)) return;
            const wx1 = w.x1 * meterScale + ox;
            const wz1 = w.z1 * meterScale + oz;
            const wx2 = w.x2 * meterScale + ox;
            const wz2 = w.z2 * meterScale + oz;
            const baseYM = (w.baseY || 0) * meterScale + oy;
            const topYM = (w.topY || 0) * meterScale + oy;
            const thickM = Math.max(0.08, (w.thickness || 1.0) * meterScale);
            const hM = Math.max(0.2, topYM - baseYM);
            const lenM = Math.hypot(wx2 - wx1, wz2 - wz1);
            if (lenM < 0.05) return;

            const cId = `collider_wall_${++colIdx}`;
            const cMesh = new THREE.Mesh(new THREE.BoxGeometry(lenM, hM, thickM), colliderMat);
            cMesh.name = `WallCollider_${colIdx}`;
            cMesh.position.set((wx1 + wx2) * 0.5, baseYM + hM * 0.5, (wz1 + wz2) * 0.5);
            cMesh.rotation.y = -Math.atan2(wz2 - wz1, wx2 - wx1);
            cMesh.userData = {
                itemId: cId,
                entityType: 'wall_collider',
                isCollider: true,
                x1: +wx1.toFixed(4), z1: +wz1.toFixed(4),
                x2: +wx2.toFixed(4), z2: +wz2.toFixed(4),
                baseY: +baseYM.toFixed(4), topY: +topYM.toFixed(4),
                thickness: +thickM.toFixed(4)
            };
            collisionGroup.add(cMesh);
            wallColliderMeta.push(cMesh.userData);
        });
        if (collisionGroup.children.length > 0) {
            // Add in world/meter space by compensating exportRoot transform
            const invScale = 1 / meterScale;
            collisionGroup.scale.setScalar(invScale);
            collisionGroup.position.set(-ox * invScale, -oy * invScale, -oz * invScale);
            exportRoot.add(collisionGroup);
            exportRoot.updateMatrixWorld(true);
        }

        // Transform staircaseZones into meter-space descriptors for accurate step-by-step navigation
        const stairZonesMeta = [];
        const srcStairs = (typeof staircaseZones !== 'undefined' && Array.isArray(staircaseZones)) ? staircaseZones : [];
        srcStairs.forEach((z, idx) => {
            if (!z) return;
            const entry = {
                itemId: `stair_zone_${idx + 1}`,
                layout: z.layout || 'line',
                baseY: +((z.baseY || 0) * meterScale + oy).toFixed(4),
                totalHeight: +((z.totalHeight || 0) * meterScale).toFixed(4),
                floorIndex: z.floorIndex || 0,
                numSteps: z.numSteps || 18,
                flip: !!z.flip
            };
            if (z.layout === 'line') {
                entry.x1 = +((z.x1 || 0) * meterScale + ox).toFixed(4);
                entry.z1 = +((z.z1 || 0) * meterScale + oz).toFixed(4);
                entry.x2 = +((z.x2 || 0) * meterScale + ox).toFixed(4);
                entry.z2 = +((z.z2 || 0) * meterScale + oz).toFixed(4);
                entry.halfWidth = +((z.halfWidth || 10) * meterScale).toFixed(4);
            } else {
                entry.cx = +((z.cx || 0) * meterScale + ox).toFixed(4);
                entry.cz = +((z.cz || 0) * meterScale + oz).toFixed(4);
                entry.rotRad = z.rotRad || 0;
                entry.fw = +((z.fw || 0) * meterScale).toFixed(4);
                entry.totalLen = +((z.totalLen || 0) * meterScale).toFixed(4);
                entry.riseH = +((z.riseH || 0) * meterScale).toFixed(4);
                entry.treadD = +((z.treadD || 0) * meterScale).toFixed(4);
                entry.landingDepth = +((z.landingDepth || 0) * meterScale).toFixed(4);
                entry.n1 = z.n1 || 0;
                entry.n2 = z.n2 || 0;
                entry.l1 = z.l1 || 0;
                entry.l2 = z.l2 || 0;
                entry.flight1Steps = z.flight1Steps || 0;
                entry.flight2Steps = z.flight2Steps || 0;
                entry.landingSteps = z.landingSteps || 1;
                entry.armLen = +((z.armLen || 0) * meterScale).toFixed(4);
                entry.armW = +((z.armW || 0) * meterScale).toFixed(4);
                entry.dir = z.dir || 1;
                entry.leg1Len = +((z.leg1Len || 0) * meterScale).toFixed(4);
                entry.leg2Len = +((z.leg2Len || 0) * meterScale).toFixed(4);
            }
            stairZonesMeta.push(entry);
        });

        const finalBox = new THREE.Box3().setFromObject(exportRoot);
        const size = new THREE.Vector3();
        finalBox.getSize(size);

        let meshCount = 0;
        let triCount = 0;
        exportRoot.traverse(n => {
            if (n.isMesh && n.geometry && !(n.userData && n.userData.isCollider)) {
                meshCount++;
                const idx = n.geometry.index;
                const pos = n.geometry.attributes ? n.geometry.attributes.position : null;
                if (idx) triCount += Math.round(idx.count / 3);
                else if (pos) triCount += Math.round(pos.count / 3);
            }
        });

        let spawnMeters = null;
        try {
            const scale = 0.5;
            const ppf3D = (state && state.pixelsPerFoot ? state.pixelsPerFoot : 15) * scale;
            const curFloorIdx = (state && state.currentFloorIndex) ? state.currentFloorIndex : 0;
            const curFl = (state && state.floors && state.floors[curFloorIdx]) || state || {};
            let entX = 0, entZ = 0, outX = 0, outZ = 1;
            const poly = (state && state.boundaryPolygon) ? state.boundaryPolygon : [];
            if (poly.length >= 4) {
                const pCentX = (poly.reduce((s, p) => s + p.x, 0) / poly.length) * scale;
                const pCentZ = (poly.reduce((s, p) => s + p.y, 0) / poly.length) * scale;
                const dSide = (state && state.door) || 'front';
                let eA = poly[0], eB = poly[1];
                if (dSide === 'right') { eA = poly[1]; eB = poly[2]; }
                else if (dSide === 'back') { eA = poly[2]; eB = poly[3]; }
                else if (dSide === 'left') { eA = poly[3]; eB = poly[0]; }
                entX = ((eA.x + eB.x) * 0.5) * scale;
                entZ = ((eA.y + eB.y) * 0.5) * scale;
                const vx = entX - pCentX, vz = entZ - pCentZ;
                const vLen = Math.hypot(vx, vz) || 1;
                outX = vx / vLen;
                outZ = vz / vLen;
            }
            const allSegs = [...(curFl.outerWalls || []), ...(curFl.partitions || [])];
            const mainDoor = allSegs.find(w => w && w.type === 'door' && w.subType === 'entrance')
                || allSegs.find(w => w && w.type === 'door');
            if (mainDoor && Number.isFinite(mainDoor.x1) && Number.isFinite(mainDoor.x2)) {
                entX = ((mainDoor.x1 + mainDoor.x2) * 0.5) * scale;
                entZ = ((mainDoor.y1 + mainDoor.y2) * 0.5) * scale;
                // Compute outward normal perpendicular to the entrance door segment
                const ddx = mainDoor.x2 - mainDoor.x1, ddy = mainDoor.y2 - mainDoor.y1;
                const dLen = Math.hypot(ddx, ddy) || 1;
                let nx = -ddy / dLen, nz = ddx / dLen;
                if (poly.length >= 3) {
                    const pCentX = (poly.reduce((s, p) => s + p.x, 0) / poly.length) * scale;
                    const pCentZ = (poly.reduce((s, p) => s + p.y, 0) / poly.length) * scale;
                    if (nx * (entX - pCentX) + nz * (entZ - pCentZ) < 0) { nx = -nx; nz = -nz; }
                }
                outX = nx; outZ = nz;
            }
            const spawnDist = (state && state.compound && state.compound.enabled) ? ((state.compound.setbacks?.front || 5) + 6.0) * ppf3D : (6.5 * ppf3D);
            const rawSX = entX + outX * spawnDist;
            const rawSZ = entZ + outZ * spawnDist;
            const wallH = (state && state.wallHeightFt ? parseFloat(state.wallHeightFt) : 11) * ppf3D;
            const floorStep = wallH + 0.75 * ppf3D;
            const plinthY3D = Math.max(0, Number(state && state.plinthHeightFt) || 0) * ppf3D;
            const currentBaseY = curFloorIdx > 0 ? (plinthY3D + curFloorIdx * floorStep) : Math.max(0.25 * ppf3D, plinthY3D);
            const eyeY = currentBaseY + 5.4 * ppf3D;

            const sx = rawSX * meterScale + ox;
            const sy = eyeY * meterScale + oy;
            const sz = rawSZ * meterScale + oz;
            const ex = entX * meterScale + ox;
            const ez = entZ * meterScale + oz;
            spawnMeters = {
                x: +sx.toFixed(3),
                y: +sy.toFixed(3),
                z: +sz.toFixed(3),
                yaw: +Math.atan2(-(ex - sx), -(ez - sz)).toFixed(4)
            };
        } catch (spErr) {
            console.warn('Spawn calculation fallback:', spErr);
        }

        const interiorLightsMeta = [];
        const srcLights = (typeof interiorLights !== 'undefined' && Array.isArray(interiorLights)) ? interiorLights : [];
        const tmpLightPos = new THREE.Vector3();
        srcLights.forEach(l => {
            if (!l || !l.isLight) return;
            l.updateWorldMatrix(true, false);
            tmpLightPos.setFromMatrixPosition(l.matrixWorld);
            interiorLightsMeta.push({
                x: +(tmpLightPos.x * meterScale + ox).toFixed(3),
                y: +(tmpLightPos.y * meterScale + oy).toFixed(3),
                z: +(tmpLightPos.z * meterScale + oz).toFixed(3),
                color: l.color ? ('#' + l.color.getHexString()) : '#fff3e0',
                intensity: +(l.intensity || 0.85).toFixed(2)
            });
        });

        const metaNode = new THREE.Object3D();
        metaNode.name = 'VastuExportMetaNode';
        metaNode.userData = {
            itemId: `${getProjectSafeName()}_${scope}_meta`,
            entityType: 'export_meta',
            isVastuMetaNode: true,
            vastuExportMeta: {
                wallColliders: wallColliderMeta,
                stairZones: stairZonesMeta,
                interiorLights: interiorLightsMeta,
                spawnMeters
            }
        };
        exportRoot.add(metaNode);

        exportRoot.userData = {
            itemId: `${getProjectSafeName()}_${scope}_root`,
            entityType: 'scene_root',
            vastuExportMeta: {
                wallColliders: wallColliderMeta,
                stairZones: stairZonesMeta,
                spawnMeters
            }
        };

        lastExportStats = {
            scope,
            widthM: +size.x.toFixed(2),
            depthM: +size.z.toFixed(2),
            heightM: +size.y.toFixed(2),
            meshCount,
            triCount,
            spawnMeters,
            wallColliderCount: wallColliderMeta.length,
            stairZoneCount: stairZonesMeta.length
        };

        return { exportRoot, stats: lastExportStats };
    }

    function downscaleTextureForMobile(tex, maxDim = 256) {
        if (!tex || !tex.image) return tex;
        try {
            const img = tex.image;
            const w = img.width || img.videoWidth || 0;
            const h = img.height || img.videoHeight || 0;
            if (!w || !h || (w <= maxDim && h <= maxDim)) return tex;
            const scale = maxDim / Math.max(w, h);
            const c = document.createElement('canvas');
            c.width = Math.max(16, Math.round(w * scale));
            c.height = Math.max(16, Math.round(h * scale));
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0, c.width, c.height);
            const smallTex = new THREE.CanvasTexture(c);
            smallTex.encoding = tex.encoding;
            smallTex.flipY = tex.flipY;
            smallTex.wrapS = tex.wrapS;
            smallTex.wrapT = tex.wrapT;
            smallTex.repeat.copy(tex.repeat);
            smallTex.offset.copy(tex.offset);
            smallTex.center.copy(tex.center);
            smallTex.rotation = tex.rotation;
            smallTex.anisotropy = tex.anisotropy || 1;
            smallTex.needsUpdate = true;
            return smallTex;
        } catch (e) {
            return tex;
        }
    }

    function optimizeSceneForMobileAR(root) {
        const clonedMatMap = new Map();
        root.traverse(obj => {
            if (!obj.isMesh || !obj.material) return;
            const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
            const outMats = srcMats.map(m => {
                if (!m) return m;
                if (clonedMatMap.has(m)) return clonedMatMap.get(m);
                const cm = m.clone();
                // Strip heavy secondary PBR maps so mobile WebGL RAM stays tiny
                cm.bumpMap = null;
                cm.normalMap = null;
                cm.roughnessMap = null;
                cm.metalnessMap = null;
                cm.aoMap = null;
                cm.emissiveMap = null;
                if (cm.map) cm.map = downscaleTextureForMobile(cm.map, 512);
                cm.needsUpdate = true;
                clonedMatMap.set(m, cm);
                return cm;
            });
            obj.material = Array.isArray(obj.material) ? outMats : outMats[0];
        });
    }

    function generateGLBBuffer(scope = activeExportScope, opts = {}) {
        return new Promise((resolve, reject) => {
            if (typeof THREE === 'undefined' || typeof THREE.GLTFExporter === 'undefined') {
                reject(new Error('THREE.GLTFExporter is not loaded.'));
                return;
            }
            try {
                const { exportRoot, stats } = buildNormalizedExportScene(scope);
                if (opts.mobileOptimize) {
                    optimizeSceneForMobileAR(exportRoot);
                }
                const exporter = new THREE.GLTFExporter();
                exporter.parse(
                    exportRoot,
                    (result) => {
                        if (result instanceof ArrayBuffer) {
                            resolve({ buffer: result, stats });
                        } else {
                            const jsonStr = JSON.stringify(result);
                            const buf = new TextEncoder().encode(jsonStr).buffer;
                            resolve({ buffer: buf, stats });
                        }
                    },
                    (err) => reject(err || new Error('GLTFExporter failed.')),
                    {
                        binary: true,
                        onlyVisible: true,
                        embedImages: true,
                        maxTextureSize: opts.mobileOptimize ? 512 : 2048
                    }
                );
            } catch (err) {
                reject(err);
            }
        });
    }

    /**
     * Generates a genuine 64-byte-aligned uncompressed USDZ archive containing a valid USDA 1.0 scene.
     */
    function generateUSDZBuffer(scope = activeExportScope) {
        const { exportRoot, stats } = buildNormalizedExportScene(scope);
        const lines = [
            '#usda 1.0',
            '(',
            '    defaultPrim = "VastuArcHouse"',
            '    metersPerUnit = 1',
            '    upAxis = "Y"',
            ')',
            '',
            'def Xform "VastuArcHouse"',
            '{'
        ];

        let meshIdx = 0;
        let matIdx = 0;
        const matLines = ['    def Scope "Materials"', '    {'];

        function addUsdMaterial(mat) {
            const name = `Mat_${matIdx++}`;
            let r = 0.85, g = 0.85, b = 0.85;
            if (mat && mat.color) {
                r = +mat.color.r.toFixed(3);
                g = +mat.color.g.toFixed(3);
                b = +mat.color.b.toFixed(3);
            }
            const rough = (mat && mat.roughness !== undefined) ? +mat.roughness.toFixed(2) : 0.6;
            const metal = (mat && mat.metalness !== undefined) ? +mat.metalness.toFixed(2) : 0.05;
            const opacity = (mat && mat.transparent && mat.opacity !== undefined) ? +mat.opacity.toFixed(2) : 1.0;

            matLines.push(`        def Material "${name}"`);
            matLines.push('        {');
            matLines.push(`            token outputs:surface.connect = </VastuArcHouse/Materials/${name}/PBRShader.outputs:surface>`);
            matLines.push('            def Shader "PBRShader"');
            matLines.push('            {');
            matLines.push('                uniform token info:id = "UsdPreviewSurface"');
            matLines.push(`                color3f inputs:diffuseColor = (${r}, ${g}, ${b})`);
            matLines.push(`                float inputs:roughness = ${rough}`);
            matLines.push(`                float inputs:metallic = ${metal}`);
            matLines.push(`                float inputs:opacity = ${opacity}`);
            matLines.push('                token outputs:surface');
            matLines.push('            }');
            matLines.push('        }');
            return `/VastuArcHouse/Materials/${name}`;
        }

        exportRoot.updateMatrixWorld(true);
        const vTmp = new THREE.Vector3();

        exportRoot.traverse(node => {
            if (!node.isMesh || !node.geometry) return;
            const geo = node.geometry;
            const pos = geo.attributes ? geo.attributes.position : null;
            if (!pos || pos.count === 0) return;

            const mName = `Mesh_${meshIdx++}`;
            const pts = [];
            for (let i = 0; i < pos.count; i++) {
                vTmp.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
                pts.push(`(${vTmp.x.toFixed(4)}, ${vTmp.y.toFixed(4)}, ${vTmp.z.toFixed(4)})`);
            }

            const idxAttr = geo.index;
            const faceCounts = [];
            const faceIndices = [];
            if (idxAttr) {
                for (let i = 0; i < idxAttr.count; i += 3) {
                    faceCounts.push('3');
                    faceIndices.push(idxAttr.getX(i), idxAttr.getX(i + 1), idxAttr.getX(i + 2));
                }
            } else {
                for (let i = 0; i < pos.count; i += 3) {
                    faceCounts.push('3');
                    faceIndices.push(i, i + 1, i + 2);
                }
            }

            const primaryMat = Array.isArray(node.material) ? node.material[0] : node.material;
            const matPath = addUsdMaterial(primaryMat);

            lines.push(`    def Mesh "${mName}"`);
            lines.push('    {');
            lines.push(`        int[] faceVertexCounts = [${faceCounts.join(', ')}]`);
            lines.push(`        int[] faceVertexIndices = [${faceIndices.join(', ')}]`);
            lines.push(`        point3f[] points = [${pts.join(', ')}]`);
            lines.push(`        rel material:binding = <${matPath}>`);
            lines.push('    }');
        });

        matLines.push('    }');
        lines.push(...matLines);
        lines.push('}');

        const usdaBytes = new TextEncoder().encode(lines.join('\n'));
        const usdzBuffer = buildAlignedUncompressedZip('scene.usda', usdaBytes);
        return { buffer: usdzBuffer, stats };
    }

    /**
     * Minimal CRC32 + 64-byte aligned STORE ZIP builder required by Apple AR Quick Look (.usdz).
     */
    function buildAlignedUncompressedZip(fileName, dataBytes) {
        const nameBytes = new TextEncoder().encode(fileName);
        const crcTable = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
            let c = i;
            for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            crcTable[i] = c >>> 0;
        }
        let crc = 0xffffffff;
        for (let i = 0; i < dataBytes.length; i++) {
            crc = crcTable[(crc ^ dataBytes[i]) & 0xff] ^ (crc >>> 8);
        }
        crc = (crc ^ 0xffffffff) >>> 0;

        // Local file header = 30 + nameBytes.length; pad extra field so data starts on 64-byte boundary
        const baseHeaderLen = 30 + nameBytes.length;
        const padLen = (64 - (baseHeaderLen % 64)) % 64;
        const localHeaderLen = baseHeaderLen + padLen;
        const centralHeaderLen = 46 + nameBytes.length;
        const endRecordLen = 22;
        const totalLen = localHeaderLen + dataBytes.length + centralHeaderLen + endRecordLen;

        const out = new Uint8Array(totalLen);
        const dv = new DataView(out.buffer);

        // Local File Header
        dv.setUint32(0, 0x04034b50, true);
        dv.setUint16(4, 20, true);
        dv.setUint16(6, 0, true);
        dv.setUint16(8, 0, true); // STORE (no compression)
        dv.setUint16(10, 0, true);
        dv.setUint16(12, 0, true);
        dv.setUint32(14, crc, true);
        dv.setUint32(18, dataBytes.length, true);
        dv.setUint32(22, dataBytes.length, true);
        dv.setUint16(26, nameBytes.length, true);
        dv.setUint16(28, padLen, true);
        out.set(nameBytes, 30);

        // File Data
        const dataOffset = localHeaderLen;
        out.set(dataBytes, dataOffset);

        // Central Directory Header
        const cdOffset = dataOffset + dataBytes.length;
        dv.setUint32(cdOffset, 0x02014b50, true);
        dv.setUint16(cdOffset + 4, 20, true);
        dv.setUint16(cdOffset + 6, 20, true);
        dv.setUint16(cdOffset + 8, 0, true);
        dv.setUint16(cdOffset + 10, 0, true);
        dv.setUint16(cdOffset + 12, 0, true);
        dv.setUint16(cdOffset + 14, 0, true);
        dv.setUint32(cdOffset + 16, crc, true);
        dv.setUint32(cdOffset + 20, dataBytes.length, true);
        dv.setUint32(cdOffset + 24, dataBytes.length, true);
        dv.setUint16(cdOffset + 28, nameBytes.length, true);
        dv.setUint16(cdOffset + 30, 0, true);
        dv.setUint16(cdOffset + 32, 0, true);
        dv.setUint16(cdOffset + 34, 0, true);
        dv.setUint16(cdOffset + 36, 0, true);
        dv.setUint32(cdOffset + 38, 0, true);
        dv.setUint32(cdOffset + 42, 0, true);
        out.set(nameBytes, cdOffset + 46);

        // End of Central Directory
        const eocdOffset = cdOffset + centralHeaderLen;
        dv.setUint32(eocdOffset, 0x06054b50, true);
        dv.setUint16(eocdOffset + 4, 0, true);
        dv.setUint16(eocdOffset + 6, 0, true);
        dv.setUint16(eocdOffset + 8, 1, true);
        dv.setUint16(eocdOffset + 10, 1, true);
        dv.setUint32(eocdOffset + 12, centralHeaderLen, true);
        dv.setUint32(eocdOffset + 16, cdOffset, true);
        dv.setUint16(eocdOffset + 20, 0, true);

        return out.buffer;
    }

    function triggerBlobDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1000);
    }

    async function exportARGLB(scope = activeExportScope) {
        try {
            setARVRProgress(20, 'Building 1:1 meter scene...');
            const { buffer, stats } = await generateGLBBuffer(scope);
            setARVRProgress(85, 'Packaging GLB...');
            const blob = new Blob([buffer], { type: 'model/gltf-binary' });
            const filename = `${getProjectSafeName()}_${scope}_AR.glb`;
            triggerBlobDownload(blob, filename);
            updateExportPreviewStats(stats, buffer.byteLength);
            setARVRProgress(100, 'Done');
            setARVRStatus(`Exported ${filename} (${(buffer.byteLength / 1024).toFixed(1)} KB, ${stats.widthM}m × ${stats.depthM}m × ${stats.heightM}m).`, 'success');
        } catch (err) {
            setARVRProgress(0);
            setARVRStatus(`GLB export failed: ${err.message}`, 'error');
        }
    }

    async function exportARUSDZ(scope = activeExportScope) {
        try {
            setARVRProgress(25, 'Converting meshes to USDZ...');
            const { buffer, stats } = generateUSDZBuffer(scope);
            setARVRProgress(85, 'Writing USDZ archive...');
            const blob = new Blob([buffer], { type: 'model/vnd.usdz+zip' });
            const filename = `${getProjectSafeName()}_${scope}_AR.usdz`;
            triggerBlobDownload(blob, filename);
            updateExportPreviewStats(stats, buffer.byteLength);
            setARVRProgress(100, 'Done');
            setARVRStatus(`Exported ${filename} (${(buffer.byteLength / 1024).toFixed(1)} KB) for iOS AR Quick Look.`, 'success');
        } catch (err) {
            setARVRProgress(0);
            setARVRStatus(`USDZ export failed: ${err.message}`, 'error');
        }
    }

    async function exportARZipPackage(scope = activeExportScope) {
        try {
            if (typeof JSZip === 'undefined') {
                throw new Error('JSZip library is not loaded.');
            }
            setARVRProgress(15, 'Generating GLB...');
            const glbRes = await generateGLBBuffer(scope);
            setARVRProgress(45, 'Generating USDZ...');
            const usdzRes = generateUSDZBuffer(scope);
            setARVRProgress(70, 'Capturing preview & metadata...');

            const zip = new JSZip();
            const base = `${getProjectSafeName()}_${scope}`;
            zip.file(`${base}.glb`, glbRes.buffer);
            zip.file(`${base}.usdz`, usdzRes.buffer);

            if (typeof renderer !== 'undefined' && renderer && renderer.domElement) {
                try {
                    const dataUrl = renderer.domElement.toDataURL('image/png');
                    const b64 = dataUrl.split(',')[1];
                    if (b64) zip.file('preview.png', b64, { base64: true });
                } catch (e) {}
            }

            const metadata = {
                projectName: (state && state.currentProjectName) || 'VastuArc_House',
                scope,
                exportedAt: new Date().toISOString(),
                units: 'meters (1:1 real-world scale)',
                dimensionsMeters: {
                    width: glbRes.stats.widthM,
                    depth: glbRes.stats.depthM,
                    height: glbRes.stats.heightM
                },
                floors: (state && state.floors) ? state.floors.length : 1,
                meshCount: glbRes.stats.meshCount,
                triangleCount: glbRes.stats.triCount
            };
            zip.file('project-metadata.json', JSON.stringify(metadata, null, 2));
            zip.file('README.txt',
                `Vastu Arc AR Export Package (${metadata.projectName})\n` +
                `=====================================================\n` +
                `Scale: 1:1 Real-World Meters (${metadata.dimensionsMeters.width}m x ${metadata.dimensionsMeters.depth}m x ${metadata.dimensionsMeters.height}m)\n\n` +
                `1. Android AR: Open ${base}.glb in Google Scene Viewer or host via HTTPS with ar-viewer.html.\n` +
                `2. iPhone / iPad AR: Open ${base}.usdz directly in Safari / Files for Apple AR Quick Look.\n` +
                `3. Note: WebXR browser AR requires serving over HTTPS.\n`
            );

            setARVRProgress(90, 'Compressing ZIP...');
            const zipBlob = await zip.generateAsync({ type: 'blob' });
            triggerBlobDownload(zipBlob, `${base}_AR_Package.zip`);
            updateExportPreviewStats(glbRes.stats, zipBlob.size);
            setARVRProgress(100, 'Done');
            setARVRStatus(`Exported ${base}_AR_Package.zip (${(zipBlob.size / 1024).toFixed(1)} KB) with GLB, USDZ, preview & README.`, 'success');
        } catch (err) {
            setARVRProgress(0);
            setARVRStatus(`ZIP package export failed: ${err.message}`, 'error');
        }
    }

    function updateExportPreviewStats(stats, byteSize = null) {
        const dimsEl = document.getElementById('arvr-stats-dims');
        const sizeEl = document.getElementById('arvr-stats-size');
        if (dimsEl && stats) {
            dimsEl.textContent = `${stats.widthM}m × ${stats.depthM}m × ${stats.heightM}m (${stats.meshCount} meshes, ${stats.triCount.toLocaleString()} tris)`;
        }
        if (sizeEl && byteSize !== null) {
            sizeEl.textContent = `${(byteSize / 1024).toFixed(1)} KB`;
        }
    }

    // ========================================================================
    // WebXR VR Walkthrough (with Wall Collision & Desktop Fallback)
    // ========================================================================
    async function launchVRWalkthrough() {
        if (typeof renderer === 'undefined' || !renderer || typeof scene === 'undefined' || !scene) {
            setARVRStatus('3D engine is not ready. Switch to 3D Orbit first.', 'error');
            return;
        }
        if (!navigator.xr) {
            setARVRStatus('WebXR not supported in this browser — launching Desktop 3D Walkthrough fallback.', 'warn');
            closeARVRStudioModal();
            if (typeof switchView === 'function') switchView('walk');
            return;
        }

        try {
            const supported = await navigator.xr.isSessionSupported('immersive-vr');
            if (!supported) {
                setARVRStatus('No VR headset detected — launching Desktop 3D Walkthrough fallback.', 'warn');
                closeARVRStudioModal();
                if (typeof switchView === 'function') switchView('walk');
                return;
            }

            closeARVRStudioModal();
            renderer.xr.enabled = true;
            vrSession = await navigator.xr.requestSession('immersive-vr', {
                optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking']
            });

            if (!vrRig) {
                vrRig = new THREE.Group();
                scene.add(vrRig);
            }
            vrRig.position.set(0, 0, 0);
            vrRig.add(camera);
            camera.position.set(0, 1.6, 0);

            const exitBtn = document.getElementById('btn-exit-vr');
            if (exitBtn) exitBtn.classList.remove('hidden');

            vrSession.addEventListener('end', () => {
                vrSession = null;
                renderer.xr.enabled = false;
                if (vrRig) {
                    vrRig.remove(camera);
                    scene.add(camera);
                }
                if (exitBtn) exitBtn.classList.add('hidden');
            });

            await renderer.xr.setSession(vrSession);
            setARVRStatus('WebXR VR Session Active.', 'success');
        } catch (err) {
            setARVRStatus(`VR launch failed (${err.message}). Using Desktop 3D Walkthrough fallback.`, 'warn');
            if (typeof switchView === 'function') switchView('walk');
        }
    }

    function exitVRWalkthrough() {
        if (vrSession) {
            vrSession.end().catch(() => {});
        }
    }

    // ========================================================================
    // Mobile AR Preview & HTTPS QR Sharing
    // ========================================================================
    function getHostedViewerURL() {
        const inputEl = document.getElementById('arvr-share-url');
        const customUrl = inputEl ? inputEl.value.trim() : '';
        if (customUrl && /^https:\/\//i.test(customUrl)) {
            return `${customUrl.replace(/\/+$/, '')}/ar-viewer.html`;
        }
        if (window.location && window.location.protocol === 'https:') {
            const base = window.location.href.replace(/\/[^/]*$/, '');
            return `${base}/ar-viewer.html`;
        }
        return null;
    }

    function generateARQRCode() {
        const qrWrap = document.getElementById('arvr-qr-container');
        const urlLabel = document.getElementById('arvr-qr-url');
        if (!qrWrap) return;

        const viewerUrl = getHostedViewerURL();
        if (!viewerUrl) {
            qrWrap.innerHTML = '<div class="text-[11px] text-amber-700 font-semibold p-3 text-center">Mobile AR requires an <b>HTTPS</b> hosted URL. Enter your public HTTPS URL above (e.g., Cloudflare Tunnel / Vercel / Netlify) to generate a scannable QR code.</div>';
            if (urlLabel) urlLabel.textContent = 'Waiting for HTTPS hosted URL...';
            setARVRStatus('QR code requires an HTTPS URL (local file:// or http://localhost cannot be scanned by phones).', 'warn');
            return;
        }

        qrWrap.innerHTML = '';
        if (typeof QRCode !== 'undefined') {
            new QRCode(qrWrap, { text: viewerUrl, width: 140, height: 140, correctLevel: QRCode.CorrectLevel.M });
        } else {
            qrWrap.textContent = viewerUrl;
        }
        if (urlLabel) urlLabel.textContent = viewerUrl;
        setARVRStatus('Scannable HTTPS Mobile AR QR Code generated!', 'success');
    }

    async function openMobileARPreview() {
        try {
            setARVRProgress(20, 'Preparing lightweight GLB for AR Viewer...');
            const { buffer, stats } = await generateGLBBuffer(activeExportScope, { mobileOptimize: true });
            const blob = new Blob([buffer], { type: 'model/gltf-binary' });
            const blobUrl = URL.createObjectURL(blob);
            sessionStorage.setItem('vastu_ar_preview_stats', JSON.stringify(stats));
            setARVRProgress(100, 'Ready');
            window.open(`ar-viewer.html?blob=${encodeURIComponent(blobUrl)}&name=${encodeURIComponent(getProjectSafeName())}`, '_blank');
        } catch (err) {
            setARVRProgress(0);
            setARVRStatus(`Could not launch AR preview: ${err.message}`, 'error');
        }
    }

    function arrayBufferToBase64(buffer) {
        const bytes = new Uint8Array(buffer);
        const chunk = 0x8000;
        let bin = '';
        for (let i = 0; i < bytes.length; i += chunk) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return btoa(bin);
    }

    async function exportSelfContainedMobileARHTML() {
        try {
            setARVRProgress(15, 'Optimizing 3D model for Mobile AR...');
            const { buffer, stats } = await generateGLBBuffer(activeExportScope, { mobileOptimize: true });
            setARVRProgress(65, 'Packaging Floor-Detecting AR HTML...');
            const b64 = arrayBufferToBase64(buffer);
            const projName = getProjectSafeName();
            const sizeKB = Math.round(buffer.byteLength / 1024);
            const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0,user-scalable=no">
<title>${projName} — Mobile AR Floor Viewer</title>
<script type="module" src="https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js"><\/script>
<style>
  html,body{margin:0;height:100%;background:#0f172a;color:#fff;font-family:system-ui,sans-serif;overflow:hidden;display:flex;flex-direction:column}
  header{padding:10px 14px;background:#0f172a;border-bottom:1px solid #334155;display:flex;justify-content:space-between;align-items:center;gap:8px}
  model-viewer{flex:1;width:100%;height:100%;background:radial-gradient(circle,#1e293b,#0f172a)}
  .btn{padding:7px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:700;font-size:12px;cursor:pointer}
  .ar-btn{position:absolute;bottom:24px;left:50%;transform:translateX(-50%);padding:12px 22px;border-radius:999px;border:1px solid #818cf8;background:#4f46e5;color:#fff;font-weight:800;font-size:14px;box-shadow:0 10px 25px rgba(0,0,0,.4);cursor:pointer}
  #ar-warn{display:none;padding:8px 12px;background:#78350f;color:#fef3c7;font-size:11px;text-align:center}
</style>
</head>
<body>
<header>
  <div><div style="font-weight:800;font-size:13px">${projName} (AR · ${sizeKB} KB)</div><div style="font-size:11px;color:#34d399">${stats.widthM}m × ${stats.depthM}m × ${stats.heightM}m</div></div>
  <button id="scale-btn" class="btn" onclick="toggleScale()">Scale: Auto (Pinch)</button>
</header>
<div id="ar-warn"></div>
<model-viewer id="mv" ar ar-modes="webxr scene-viewer quick-look" ar-placement="floor" ar-scale="auto" camera-controls touch-action="pan-y" shadow-intensity="0.5" exposure="1.0" alt="${projName}">
  <button slot="ar-button" class="ar-btn">Detect Floor &amp; Place in AR</button>
</model-viewer>
<script id="glb-b64" type="text/plain">${b64}<\/script>
<script>
(function(){
  var w=document.getElementById('ar-warn');
  if(location.protocol==='file:'||(location.protocol==='http:'&&location.hostname!=='localhost'&&location.hostname!=='127.0.0.1')){
    w.style.display='block';
    w.innerHTML='Camera AR requires <b>HTTPS</b> (host this file via Netlify / Cloudflare Tunnel / Vercel). 3D preview works below.';
  }
  var b64=document.getElementById('glb-b64').textContent.trim();
  var bin=atob(b64),len=bin.length,u8=new Uint8Array(len);
  for(var i=0;i<len;i++)u8[i]=bin.charCodeAt(i);
  var blobUrl=URL.createObjectURL(new Blob([u8],{type:'model/gltf-binary'}));
  document.getElementById('mv').setAttribute('src',blobUrl);
})();
function toggleScale(){var mv=document.getElementById('mv'),b=document.getElementById('scale-btn');var n=(mv.getAttribute('ar-scale')==='fixed')?'auto':'fixed';mv.setAttribute('ar-scale',n);b.textContent=(n==='fixed')?'Scale: 1:1 Fixed':'Scale: Auto (Pinch)';}
<\/script>
</body>
</html>`;
            const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${projName}_${activeExportScope}_Mobile_AR.html`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            setARVRProgress(100, 'Downloaded!');
            setARVRStatus(`Downloaded lightweight Mobile AR (${sizeKB} KB GLB). Open over HTTPS on your phone for live camera floor detection.`, 'success');
        } catch (err) {
            setARVRProgress(0);
            setARVRStatus(`Mobile AR HTML export failed: ${err.message}`, 'error');
        }
    }

    async function exportMobileWalkthroughHTML() {
        /* All features visible in this image are to be considered defective; none are functioning correctly and all must be rebuilt properly. */
        try {
            setARVRProgress(15, 'Building High-Quality 3D Scene & Collision Layer...');
            const { buffer, stats } = await generateGLBBuffer(activeExportScope, { mobileOptimize: false });
            setARVRProgress(70, 'Packaging External GLB + Progressive Walkthrough HTML...');
            const projName = getProjectSafeName();
            const glbFilename = `${projName}_${activeExportScope}_Walkthrough.glb`;
            const htmlFilename = `${projName}_${activeExportScope}_Walkthrough.html`;
            const sizeMB = (buffer.byteLength / (1024 * 1024)).toFixed(2);
            const spawnFallback = stats.spawnMeters || { x: 0, y: 1.65, z: 6, yaw: 0 };

            const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no">
<title>${projName} — 3D Architectural Walkthrough</title>
<!-- All features visible in this image are to be considered defective; none are functioning correctly and all must be rebuilt properly. -->
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"><\/script>
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"><\/script>
<style>
  html,body{margin:0;height:100%;overflow:hidden;background:#0f172a;font-family:system-ui,sans-serif;touch-action:none;user-select:none}
  #hud{position:fixed;top:10px;left:10px;right:10px;display:flex;justify-content:space-between;align-items:center;pointer-events:none;z-index:10;gap:8px}
  .pill{background:rgba(15,23,42,.82);color:#fff;padding:7px 14px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid rgba(255,255,255,.18);pointer-events:auto;backdrop-filter:blur(6px)}
  #dpad{position:fixed;bottom:20px;left:18px;display:grid;grid-template-columns:repeat(3,52px);grid-template-rows:repeat(3,52px);gap:6px;z-index:10}
  .d-btn{border-radius:14px;border:1px solid rgba(255,255,255,.28);background:rgba(15,23,42,.82);color:#fff;font-size:18px;font-weight:800;display:flex;align-items:center;justify-content:center;cursor:pointer;touch-action:none}
  .d-btn:active,.d-btn.held{background:rgba(79,70,229,.92);border-color:#a5b4fc;transform:scale(.95)}
  #actions{position:fixed;bottom:22px;right:18px;display:flex;flex-direction:column;align-items:flex-end;gap:10px;z-index:10}
  #door-btn{padding:11px 16px;border-radius:999px;border:1px solid #fbbf24;background:rgba(217,119,6,.92);color:#fff;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.35)}
  #door-btn.near{background:#ea580c;animation:pulse 1.2s infinite}
  @keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
  #loading{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#0f172a;color:#fff;font-weight:700;z-index:20;padding:24px;text-align:center}
  #loading-bar-wrap{width:min(320px,80vw);height:10px;background:#1e293b;border-radius:999px;overflow:hidden;border:1px solid #334155}
  #loading-bar{width:0%;height:100%;background:linear-gradient(90deg,#4f46e5,#10b981);transition:width .15s ease}
  #loading-pct{font-size:22px;font-weight:800;color:#34d399}
  #glb-fallback{display:none;flex-direction:column;align-items:center;gap:8px;margin-top:8px}
  #glb-fallback label{padding:10px 18px;border-radius:10px;background:#4f46e5;color:#fff;cursor:pointer;font-size:13px}
</style>
</head>
<body>
<div id="loading">
  <div style="font-size:15px">${projName} (${sizeMB} MB External GLB)</div>
  <div id="loading-pct">0%</div>
  <div id="loading-bar-wrap"><div id="loading-bar"></div></div>
  <div id="loading-sub" style="font-size:12px;color:#94a3b8">Loading ${glbFilename}...</div>
  <div id="glb-fallback">
    <div style="font-size:11px;color:#fbbf24;max-width:340px">Browser blocked local file:// fetch for ${glbFilename}. Select the downloaded .glb file or host via HTTP/HTTPS:</div>
    <label>Select ${glbFilename}<input id="glb-file-input" type="file" accept=".glb,.gltf" style="display:none"></label>
  </div>
</div>
<div id="hud">
  <div class="pill">${projName} · WASD / D-Pad Walk · Drag to Look · E for Door</div>
  <button class="pill" style="cursor:pointer" onclick="this.blur();resetPlayer()">↺ Entrance</button>
</div>
<div id="dpad">
  <div></div><button class="d-btn" data-dir="fwd" title="Forward (W)">▲</button><div></div>
  <button class="d-btn" data-dir="left" title="Left (A)">◀</button><div></div><button class="d-btn" data-dir="right" title="Right (D)">▶</button>
  <div></div><button class="d-btn" data-dir="back" title="Backward (S)">▼</button><div></div>
</div>
<div id="actions">
  <button id="door-btn" onclick="this.blur();toggleNearestDoor()">🚪 Open / Close Door</button>
</div>
<script>
var EXTERNAL_GLB = ${JSON.stringify(glbFilename)};
var EYE_HEIGHT = 1.65;
var scene = new THREE.Scene();
scene.background = new THREE.Color(0xdbeafe);
scene.fog = new THREE.Fog(0xdbeafe, 35, 130);

var camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.08, 260);
var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.25));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.physicallyCorrectLights = true;
document.body.appendChild(renderer.domElement);

// Procedural PMREM environment map (zero external script dependency)
(function initEnv() {
  try {
    var pmrem = new THREE.PMREMGenerator(renderer);
    var envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0xe2e8f0);
    var skyHem = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.4);
    envScene.add(skyHem);
    var panelMat = new THREE.MeshBasicMaterial({ color: 0xfff7ed });
    var panel = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), panelMat);
    panel.position.set(0, 12, 0); panel.rotation.x = Math.PI / 2;
    envScene.add(panel);
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
  } catch (e) { console.warn('PMREM init skipped:', e); }
})();

scene.add(new THREE.HemisphereLight(0xf8fafc, 0x64748b, 0.9));
var sun = new THREE.DirectionalLight(0xfff7ed, 2.2);
sun.position.set(18, 32, 22);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 110;
sun.shadow.camera.left = -26; sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.06;
scene.add(sun);

// Clean viewer-side horizon ground plane (below road/plinth to avoid Z-fighting)
var horizonGround = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({ color: 0x4b8b65, roughness: 0.94, metalness: 0.02 })
);
horizonGround.rotation.x = -Math.PI / 2;
horizonGround.position.y = -0.05;
horizonGround.receiveShadow = true;
scene.add(horizonGround);

var houseRoot = null;
var spawnPos = new THREE.Vector3(${spawnFallback.x}, ${spawnFallback.y}, ${spawnFallback.z});
var spawnYaw = ${spawnFallback.yaw};
var yaw = spawnYaw, pitch = 0, keys = {}, heldDirs = { fwd: false, back: false, left: false, right: false };
var doors = [], wallColliderMeshes = [], wallColliderSegments = [], floorMeshes = [], stairMeshes = [], stairZones = [];
var ray = new THREE.Raycaster(), downDir = new THREE.Vector3(0, -1, 0);

function resetPlayer() { camera.position.copy(spawnPos); yaw = spawnYaw; pitch = 0; }

function toggleNearestDoor() {
  if (!doors.length) return;
  var best = null, bestD = 3.8, wp = new THREE.Vector3();
  doors.forEach(function (d) {
    d.node.getWorldPosition(wp);
    var dist = wp.distanceTo(camera.position);
    if (dist < bestD) { bestD = dist; best = d; }
  });
  if (best) {
    best.isOpen = !best.isOpen;
    if (Array.isArray(best.panels) && best.panels.length > 0) {
      best.panels.forEach(function (pn) {
        if (pn.mode === 'slide') pn.targetX = best.isOpen ? pn.openX : pn.closedX;
        else pn.targetAngle = best.isOpen ? pn.openAngle : pn.closedAngle;
      });
    } else if (best.isSliding) {
      best.targetSlideX = best.isOpen ? best.openX : best.closedX;
    } else {
      best.targetAngle = best.isOpen ? (best.baseY + best.swingAngle) : best.baseY;
    }
    renderer.shadowMap.needsUpdate = true;
  }
}

function setupLoadedScene(gltf) {
  if (houseRoot) { scene.remove(houseRoot); }
  doors = []; wallColliderMeshes = []; wallColliderSegments = []; floorMeshes = [horizonGround]; stairMeshes = []; stairZones = [];
  houseRoot = gltf.scene;
  scene.add(houseRoot);
  houseRoot.updateMatrixWorld(true);

  var meta = (houseRoot.userData && houseRoot.userData.vastuExportMeta) ? houseRoot.userData.vastuExportMeta : null;
  houseRoot.traverse(function (n) {
    if (!meta && n.userData && (n.userData.isVastuMetaNode || n.userData.vastuExportMeta)) {
      meta = n.userData.vastuExportMeta;
    }
  });
  if (meta) {
    if (Array.isArray(meta.wallColliders)) wallColliderSegments = meta.wallColliders.slice();
    if (Array.isArray(meta.stairZones)) stairZones = meta.stairZones.slice();
    if (Array.isArray(meta.interiorLights)) {
      meta.interiorLights.slice(0, 4).forEach(function (il) {
        var pl = new THREE.PointLight(il.color || '#fff3e0', Math.max(1.35, (il.intensity || 0.8) * 1.9), 13, 1.4);
        pl.position.set(il.x, il.y, il.z);
        scene.add(pl);
      });
    }
    if (meta.spawnMeters) {
      spawnPos.set(meta.spawnMeters.x, meta.spawnMeters.y, meta.spawnMeters.z);
      spawnYaw = meta.spawnMeters.yaw;
    }
  }

  var doorNodes = new Set(), fwdVec = new THREE.Vector3();
  houseRoot.traverse(function (n) {
    var ud = n.userData || {};
    if (ud.isDoorPivot || (n.name && n.name.indexOf('InteractiveDoorPivot') === 0)) {
      fwdVec.set(1, 0, 0).applyQuaternion(n.quaternion);
      var trueY = Math.atan2(-fwdVec.z, fwdVec.x);
      var swingAng = Number.isFinite(ud.swingAngle) ? ud.swingAngle : ((ud.hingeDir || 1) * Math.PI * 0.48);
      var closedRotY = Number.isFinite(ud.closedRotationY) ? ud.closedRotationY : trueY;
      n.rotation.set(0, closedRotY, 0);
      n.updateMatrixWorld(true);
      var resolvedPanels = null;
      if (Array.isArray(ud.gatePanelsMeta) && ud.gatePanelsMeta.length > 0) {
        resolvedPanels = [];
        ud.gatePanelsMeta.forEach(function (pm) {
          var pNode = n.getObjectByName(pm.panelName);
          if (pNode) {
            resolvedPanels.push({
              node: pNode,
              mode: pm.mode,
              closedAngle: pm.closedAngle || 0,
              openAngle: pm.openAngle || 0,
              curAngle: pm.closedAngle || 0,
              targetAngle: pm.closedAngle || 0,
              closedX: pm.closedX || 0,
              openX: pm.openX || 0,
              curX: pm.closedX || 0,
              targetX: pm.closedX || 0
            });
          }
        });
      }
      var dObj = {
        node: n,
        panels: (resolvedPanels && resolvedPanels.length > 0) ? resolvedPanels : null,
        baseY: closedRotY,
        curAngle: closedRotY,
        targetAngle: closedRotY,
        swingAngle: swingAng,
        isSliding: !!ud.isSliding,
        closedX: ud.closedX || 0,
        openX: ud.openX || 0,
        curSlideX: ud.closedX || 0,
        targetSlideX: ud.closedX || 0,
        isOpen: false,
        box: new THREE.Box3().setFromObject(n)
      };
      doors.push(dObj);
      n.traverse(function (dn) { doorNodes.add(dn); });
    }
  });

  // Strictly classify meshes by explicit metadata (furniture is NEVER added to wallColliders)
  houseRoot.traverse(function (n) {
    if (!n.isMesh) return;
    var ud = n.userData || {};
    if (ud.isCollider || ud.entityType === 'wall_collider') {
      n.visible = false;
      wallColliderMeshes.push({ mesh: n, box: new THREE.Box3().setFromObject(n), meta: ud });
      if (Number.isFinite(ud.x1) && Number.isFinite(ud.z1) && Number.isFinite(ud.x2) && Number.isFinite(ud.z2)) {
        wallColliderSegments.push(ud);
      }
      return;
    }
    n.castShadow = (ud.entityType === 'wall' || ud.entityType === 'roof' || ud.entityType === 'door' || ud.entityType === 'stair');
    n.receiveShadow = true;
    if (doorNodes.has(n)) return;
    if (ud.entityType === 'floor' || ud.entityType === 'road' || ud.isFloorSlab) {
      floorMeshes.push(n);
    } else if (ud.entityType === 'stair') {
      stairMeshes.push(n);
    }
  });

  // Fit shadow frustum to actual house bounds
  var hBox = new THREE.Box3().setFromObject(houseRoot);
  if (!hBox.isEmpty()) {
    var hSize = new THREE.Vector3(), hCent = new THREE.Vector3();
    hBox.getSize(hSize); hBox.getCenter(hCent);
    var halfSpan = Math.max(12, Math.max(hSize.x, hSize.z) * 0.65);
    sun.target.position.copy(hCent);
    scene.add(sun.target);
    sun.shadow.camera.left = -halfSpan; sun.shadow.camera.right = halfSpan;
    sun.shadow.camera.top = halfSpan; sun.shadow.camera.bottom = -halfSpan;
    sun.shadow.camera.updateProjectionMatrix();
  }
  renderer.shadowMap.needsUpdate = true;
  resetPlayer();
  document.getElementById('loading').style.display = 'none';
}

(function loadExternalGLB() {
  var loader = new THREE.GLTFLoader();
  var pctEl = document.getElementById('loading-pct');
  var barEl = document.getElementById('loading-bar');
  var subEl = document.getElementById('loading-sub');
  loader.load(
    EXTERNAL_GLB,
    setupLoadedScene,
    function (xhr) {
      if (xhr && xhr.lengthComputable && xhr.total > 0) {
        var pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
        pctEl.textContent = pct + '%';
        barEl.style.width = pct + '%';
        subEl.textContent = (xhr.loaded / 1048576).toFixed(2) + ' / ' + (xhr.total / 1048576).toFixed(2) + ' MB';
      } else if (xhr && xhr.loaded) {
        subEl.textContent = 'Loaded ' + (xhr.loaded / 1048576).toFixed(2) + ' MB...';
      }
    },
    function () {
      pctEl.textContent = 'Select External GLB';
      subEl.textContent = 'Local file:// security blocks auto-loading ' + EXTERNAL_GLB + '.';
      document.getElementById('glb-fallback').style.display = 'flex';
    }
  );
  var fInput = document.getElementById('glb-file-input');
  if (fInput) {
    fInput.addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      pctEl.textContent = '50%';
      barEl.style.width = '50%';
      subEl.textContent = 'Reading ' + file.name + '...';
      var reader = new FileReader();
      reader.onload = function (re) {
        pctEl.textContent = '90%';
        barEl.style.width = '90%';
        subEl.textContent = 'Parsing 3D scene...';
        loader.parse(re.target.result, '', function (gltf) {
          pctEl.textContent = '100%';
          barEl.style.width = '100%';
          setupLoadedScene(gltf);
        }, function (err) {
          pctEl.textContent = 'Parse Error';
          subEl.textContent = err && err.message ? err.message : 'Invalid GLB file';
        });
      };
      reader.onerror = function () {
        pctEl.textContent = 'Read Error';
        subEl.textContent = 'Could not read selected GLB file.';
      };
      reader.readAsArrayBuffer(file);
    });
  }
})();

document.querySelectorAll('.d-btn').forEach(function (btn) {
  var dir = btn.getAttribute('data-dir');
  var on = function (e) { e.preventDefault(); e.stopPropagation(); heldDirs[dir] = true; btn.classList.add('held'); };
  var off = function (e) { e.preventDefault(); e.stopPropagation(); heldDirs[dir] = false; btn.classList.remove('held'); };
  btn.addEventListener('touchstart', on, { passive: false });
  btn.addEventListener('touchend', off, { passive: false });
  btn.addEventListener('touchcancel', off, { passive: false });
  btn.addEventListener('mousedown', on);
  btn.addEventListener('mouseup', off);
  btn.addEventListener('mouseleave', off);
});

var lookId = null, lastLX = 0, lastLY = 0, mouseDown = false;
renderer.domElement.addEventListener('touchstart', function (e) { if (lookId === null && e.changedTouches.length) { var t = e.changedTouches[0]; lookId = t.identifier; lastLX = t.clientX; lastLY = t.clientY; } }, { passive: true });
renderer.domElement.addEventListener('touchmove', function (e) { for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i]; if (t.identifier === lookId) { yaw -= (t.clientX - lastLX) * 0.0045; pitch = Math.max(-1.3, Math.min(1.3, pitch - (t.clientY - lastLY) * 0.004)); lastLX = t.clientX; lastLY = t.clientY; } } }, { passive: true });
renderer.domElement.addEventListener('touchend', function (e) { for (var i = 0; i < e.changedTouches.length; i++) { if (e.changedTouches[i].identifier === lookId) lookId = null; } });
renderer.domElement.addEventListener('mousedown', function (e) { mouseDown = true; lastLX = e.clientX; lastLY = e.clientY; });
addEventListener('mousemove', function (e) { if (!mouseDown) return; yaw -= (e.clientX - lastLX) * 0.004; pitch = Math.max(-1.3, Math.min(1.3, pitch - (e.clientY - lastLY) * 0.0035)); lastLX = e.clientX; lastLY = e.clientY; });
addEventListener('mouseup', function () { mouseDown = false; });
addEventListener('keydown', function (e) {
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Space') e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'KeyE') toggleNearestDoor();
});
addEventListener('keyup', function (e) { keys[e.code] = false; });
addEventListener('resize', function () { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

function isBlockedAt(px, py, pz) {
  var r = 0.25, footY = py - EYE_HEIGHT + 0.14, headY = py - 0.1;
  // 1. Dedicated Wall Collision Geometry ONLY (segment narrow-phase)
  for (var i = 0; i < wallColliderSegments.length; i++) {
    var w = wallColliderSegments[i];
    if (headY < w.baseY || footY > w.topY) continue;
    var dx = w.x2 - w.x1, dz = w.z2 - w.z1, lenSq = dx * dx + dz * dz;
    var minDist = r + (w.thickness || 0.2) * 0.5;
    if (lenSq < 0.0001) {
      if (Math.hypot(px - w.x1, pz - w.z1) < minDist) return true;
    } else {
      var u = Math.max(0, Math.min(1, ((px - w.x1) * dx + (pz - w.z1) * dz) / lenSq));
      if (Math.hypot(px - (w.x1 + u * dx), pz - (w.z1 + u * dz)) < minDist) return true;
    }
  }
  if (wallColliderSegments.length === 0) {
    for (var k = 0; k < wallColliderMeshes.length; k++) {
      var b = wallColliderMeshes[k].box;
      if (headY > b.min.y && footY < b.max.y && px + r > b.min.x && px - r < b.max.x && pz + r > b.min.z && pz - r < b.max.z) return true;
    }
  }
  // 2. Dynamic Door Collision: block doorway when closed/nearly closed; allow passage when swung open
  for (var j = 0; j < doors.length; j++) {
    var d = doors[j];
    var openProg = 0;
    if (Array.isArray(d.panels) && d.panels.length > 0) {
      openProg = d.isOpen ? 1 : 0;
    } else if (d.isSliding) {
      openProg = Math.abs(d.curSlideX - d.closedX) / Math.max(0.01, Math.abs(d.openX - d.closedX));
    } else {
      openProg = Math.abs(d.curAngle - d.baseY) / Math.max(0.01, Math.abs(d.swingAngle));
    }
    if (openProg >= 0.65) continue;
    var db = d.box;
    if (headY > db.min.y && footY < db.max.y && px + r > db.min.x && px - r < db.max.x && pz + r > db.min.z && pz - r < db.max.z) {
      return true;
    }
  }
  return false;
}

var rayOriginTmp = new THREE.Vector3();
function updateStepElevation() {
  var supportTargets = stairMeshes.concat(floorMeshes);
  if (supportTargets.length === 0) return;
  var curFootY = camera.position.y - EYE_HEIGHT;
  rayOriginTmp.set(camera.position.x, curFootY + 0.7, camera.position.z);
  ray.set(rayOriginTmp, downDir);
  var hits = ray.intersectObjects(supportTargets, false);
  for (var i = 0; i < hits.length; i++) {
    var hitY = hits[i].point.y;
    var dy = hitY - curFootY;
    // Step-by-step constraint: step up stairs/plinths <= 0.65m and step down <= 0.95m
    if (dy <= 0.65 && dy >= -0.95) {
      var targetEyeY = hitY + EYE_HEIGHT;
      camera.position.y += (targetEyeY - camera.position.y) * 0.35;
      break;
    }
  }
}

var prevT = performance.now(), doorBtn = document.getElementById('door-btn'), wpTmp = new THREE.Vector3();
function animate(now) {
  requestAnimationFrame(animate);
  var dt = Math.min(0.05, (now - prevT) / 1000); prevT = now;
  camera.rotation.order = 'YXZ'; camera.rotation.y = yaw; camera.rotation.x = pitch;
  var fwd = (keys.KeyW || keys.ArrowUp || heldDirs.fwd ? 1 : 0) - (keys.KeyS || keys.ArrowDown || heldDirs.back ? 1 : 0);
  var str = (keys.KeyD || keys.ArrowRight || heldDirs.right ? 1 : 0) - (keys.KeyA || keys.ArrowLeft || heldDirs.left ? 1 : 0);
  if (fwd !== 0 || str !== 0) {
    var spd = 3.6 * dt, sinY = Math.sin(yaw), cosY = Math.cos(yaw);
    var mx = (-sinY * fwd + cosY * str) * spd;
    var mz = (-cosY * fwd - sinY * str) * spd;
    var cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    if (!isBlockedAt(cx + mx, cy, cz)) camera.position.x = cx + mx;
    if (!isBlockedAt(camera.position.x, cy, cz + mz)) camera.position.z = cz + mz;
    updateStepElevation();
  }
  var nearDoor = false;
  for (var i = 0; i < doors.length; i++) {
    var d = doors[i];
    var doorMoved = false;
    if (Array.isArray(d.panels) && d.panels.length > 0) {
      for (var p = 0; p < d.panels.length; p++) {
        var pn = d.panels[p];
        if (pn.mode === 'slide') {
          if (Math.abs(pn.targetX - pn.curX) > 0.001) {
            pn.curX += (pn.targetX - pn.curX) * Math.min(1, dt * 8);
            pn.node.position.x = pn.curX;
            doorMoved = true;
          }
        } else if (Math.abs(pn.targetAngle - pn.curAngle) > 0.001) {
          pn.curAngle += (pn.targetAngle - pn.curAngle) * Math.min(1, dt * 8);
          pn.node.rotation.set(0, pn.curAngle, 0);
          doorMoved = true;
        }
      }
    } else if (d.isSliding) {
      if (Math.abs(d.targetSlideX - d.curSlideX) > 0.001) {
        d.curSlideX += (d.targetSlideX - d.curSlideX) * Math.min(1, dt * 8);
        d.node.position.x = d.curSlideX;
        doorMoved = true;
      }
    } else if (Math.abs(d.targetAngle - d.curAngle) > 0.001) {
      d.curAngle += (d.targetAngle - d.curAngle) * Math.min(1, dt * 8);
      d.node.rotation.set(0, d.curAngle, 0);
      doorMoved = true;
    }
    if (doorMoved) {
      d.node.updateMatrixWorld(true);
      d.box.setFromObject(d.node);
    }
    d.node.getWorldPosition(wpTmp);
    if (wpTmp.distanceTo(camera.position) < 3.5) nearDoor = true;
  }
  if (doorBtn) doorBtn.classList.toggle('near', nearDoor);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
<\/script>
</body>
</html>`;

            triggerBlobDownload(new Blob([buffer], { type: 'model/gltf-binary' }), glbFilename);
            setTimeout(() => {
                triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), htmlFilename);
            }, 350);
            updateExportPreviewStats(stats, buffer.byteLength);
            setARVRProgress(100, 'Downloaded!');
            setARVRStatus(`Exported ${htmlFilename} + external ${glbFilename} (${sizeMB} MB, ${stats.wallColliderCount} wall colliders, ${stats.stairZoneCount} stair zones).`, 'success');
        } catch (err) {
            setARVRProgress(0);
            setARVRStatus(`Mobile Walkthrough export failed: ${err.message}`, 'error');
        }
    }

    function setARVRScope(scope) {
        activeExportScope = scope || 'house';
        ['house', 'floor', 'selected'].forEach(s => {
            const btn = document.getElementById(`arvr-scope-${s}`);
            if (btn) {
                btn.className = s === activeExportScope
                    ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white shadow-xs cursor-pointer'
                    : 'px-3 py-1.5 rounded-lg text-xs font-bold bg-gray-100 text-gray-700 hover:bg-indigo-50 cursor-pointer';
            }
        });
        try {
            const { stats } = buildNormalizedExportScene(activeExportScope);
            updateExportPreviewStats(stats, null);
        } catch (e) {}
    }

    async function checkARVRCompatibility() {
        const el = document.getElementById('arvr-compat-info');
        if (!el) return;
        const isHttps = window.location && window.location.protocol === 'https:';
        const isLocal = window.location && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
        let xrAR = false, xrVR = false;
        if (navigator.xr) {
            try { xrAR = await navigator.xr.isSessionSupported('immersive-ar'); } catch (e) {}
            try { xrVR = await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) {}
        }
        el.innerHTML = `
            <div>• <b>GLB / USDZ Export:</b> Ready (1:1 Real-World Meters)</div>
            <div>• <b>WebXR AR:</b> ${xrAR ? 'Supported' : 'Use Android Scene Viewer / iOS Quick Look'}</div>
            <div>• <b>WebXR VR:</b> ${xrVR ? 'Headset Ready' : 'Desktop 3D Walkthrough Fallback Active'}</div>
            <div>• <b>HTTPS Status:</b> ${isHttps ? 'Secure HTTPS (Mobile QR Ready)' : (isLocal ? 'Localhost (Host via HTTPS for Phone AR)' : 'Non-HTTPS')}</div>
        `;
    }

    function openARVRStudioModal() {
        const modal = document.getElementById('arvr-studio-modal');
        if (!modal) return;
        if (typeof switchView === 'function' && state && state.currentView !== '3d') {
            switchView('3d');
        }
        modal.classList.remove('hidden');
        setARVRScope(activeExportScope);
        checkARVRCompatibility();
    }

    function closeARVRStudioModal() {
        const modal = document.getElementById('arvr-studio-modal');
        if (modal) modal.classList.add('hidden');
    }

    window.openARVRStudioModal = openARVRStudioModal;
    window.closeARVRStudioModal = closeARVRStudioModal;
    window.setARVRScope = setARVRScope;
    window.exportARGLB = exportARGLB;
    window.exportARUSDZ = exportARUSDZ;
    window.exportARZipPackage = exportARZipPackage;
    window.launchVRWalkthrough = launchVRWalkthrough;
    window.exitVRWalkthrough = exitVRWalkthrough;
    window.generateARQRCode = generateARQRCode;
    window.openMobileARPreview = openMobileARPreview;
    window.exportSelfContainedMobileARHTML = exportSelfContainedMobileARHTML;
    window.exportMobileWalkthroughHTML = exportMobileWalkthroughHTML;
})();
