/**
 * ============================================================================
 * assetLoader.js - Reusable GLB/GLTF Model Loader, Cache & 3D Preview Engine
 * Compatible with Three.js r128 (THREE.GLTFLoader + THREE.DRACOLoader)
 * ============================================================================
 */

(function () {
    const modelCache = new Map();
    const inFlight = new Map();
    const lastErrors = new Map();
    const topViewCache = new Map();
    let gltfLoaderInstance = null;
    let pending2DRedraw = false;

    function schedule2DRedraw() {
        if (pending2DRedraw || typeof draw2D !== 'function') return;
        pending2DRedraw = true;
        requestAnimationFrame(() => {
            pending2DRedraw = false;
            if (typeof draw2D === 'function') draw2D();
        });
    }

    /**
     * Generates a crisp 128x128 top-down 2D projection canvas directly from the
     * loaded GLB mesh geometry so 2D floor plans match the exact 3D top view.
     */
    function generateTopViewCanvas(modelPath, sourceGroup) {
        if (!modelPath || !sourceGroup || topViewCache.has(modelPath)) return;
        try {
            sourceGroup.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(sourceGroup);
            const size = new THREE.Vector3();
            box.getSize(size);
            if (size.x <= 0.0001 || size.z <= 0.0001) return;

            const W = 192, H = 192;
            const pad = 4;
            const drawW = W - pad * 2;
            const drawH = H - pad * 2;
            const tris = [];
            const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();

            sourceGroup.traverse(node => {
                if (!node.isMesh || !node.geometry) return;
                const pos = node.geometry.attributes ? node.geometry.attributes.position : null;
                if (!pos) return;
                const idx = node.geometry.index;
                const count = idx ? idx.count : pos.count;
                const mats = Array.isArray(node.material) ? node.material : [node.material];

                const getTriColor = (triIdx) => {
                    let mat = mats[0];
                    if (node.geometry.groups && node.geometry.groups.length > 0 && mats.length > 1) {
                        const vertStart = triIdx * 3;
                        const grp = node.geometry.groups.find(g => vertStart >= g.start && vertStart < g.start + g.count);
                        if (grp && mats[grp.materialIndex]) mat = mats[grp.materialIndex];
                    }
                    if (mat && mat.color) {
                        return {
                            r: Math.round(mat.color.r * 255),
                            g: Math.round(mat.color.g * 255),
                            b: Math.round(mat.color.b * 255)
                        };
                    }
                    return { r: 203, g: 213, b: 225 };
                };

                for (let i = 0; i < count; i += 3) {
                    const i0 = idx ? idx.getX(i) : i;
                    const i1 = idx ? idx.getX(i + 1) : i + 1;
                    const i2 = idx ? idx.getX(i + 2) : i + 2;
                    vA.fromBufferAttribute(pos, i0).applyMatrix4(node.matrixWorld);
                    vB.fromBufferAttribute(pos, i1).applyMatrix4(node.matrixWorld);
                    vC.fromBufferAttribute(pos, i2).applyMatrix4(node.matrixWorld);

                    const avgY = (vA.y + vB.y + vC.y) / 3;
                    const col = getTriColor(i / 3);
                    tris.push({
                        x0: pad + ((vA.x - box.min.x) / size.x) * drawW,
                        y0: pad + ((vA.z - box.min.z) / size.z) * drawH,
                        x1: pad + ((vB.x - box.min.x) / size.x) * drawW,
                        y1: pad + ((vB.z - box.min.z) / size.z) * drawH,
                        x2: pad + ((vC.x - box.min.x) / size.x) * drawW,
                        y2: pad + ((vC.z - box.min.z) / size.z) * drawH,
                        avgY,
                        col
                    });
                }
            });

            if (tris.length === 0) return;
            tris.sort((a, b) => a.avgY - b.avgY);

            const canvas = document.createElement('canvas');
            canvas.width = W;
            canvas.height = H;
            const ctx = canvas.getContext('2d');
            const ySpan = Math.max(0.0001, size.y);

            const useWire = tris.length <= 600;
            for (let i = 0; i < tris.length; i++) {
                const t = tris[i];
                const hFactor = 0.78 + 0.28 * Math.min(1, Math.max(0, (t.avgY - box.min.y) / ySpan));
                const r = Math.min(255, Math.round(t.col.r * hFactor));
                const g = Math.min(255, Math.round(t.col.g * hFactor));
                const b = Math.min(255, Math.round(t.col.b * hFactor));
                ctx.fillStyle = `rgb(${r},${g},${b})`;
                ctx.beginPath();
                ctx.moveTo(t.x0, t.y0);
                ctx.lineTo(t.x1, t.y1);
                ctx.lineTo(t.x2, t.y2);
                ctx.closePath();
                ctx.fill();
                if (useWire) {
                    ctx.strokeStyle = 'rgba(30,41,59,0.22)';
                    ctx.lineWidth = 0.6;
                    ctx.stroke();
                }
            }

            topViewCache.set(modelPath, canvas);
        } catch (e) {
            console.warn('Top-view 2D projection skipped:', e);
        }
    }

    function getTopViewCanvas(modelPath) {
        if (!modelPath) return null;
        if (topViewCache.has(modelPath)) return topViewCache.get(modelPath);
        if (modelCache.has(modelPath)) {
            generateTopViewCanvas(modelPath, modelCache.get(modelPath));
            return topViewCache.get(modelPath) || null;
        }
        return null;
    }

    function getLoader() {
        if (gltfLoaderInstance) return gltfLoaderInstance;
        if (typeof THREE === 'undefined' || typeof THREE.GLTFLoader === 'undefined') {
            return null;
        }
        const loader = new THREE.GLTFLoader();
        if (typeof THREE.DRACOLoader !== 'undefined') {
            try {
                const dracoLoader = new THREE.DRACOLoader();
                dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.4.1/');
                loader.setDRACOLoader(dracoLoader);
            } catch (e) {
                console.warn('DRACOLoader init skipped:', e);
            }
        }
        gltfLoaderInstance = loader;
        return gltfLoaderInstance;
    }

    /**
     * Normalizes a loaded GLTF scene so its pivot sits at bottom-center (0, 0, 0)
     * and scales it to match real-world target dimensions in Three.js scene units.
     */
    function normalizeAndScaleModel(sourceGroup, targetW, targetD, targetH) {
        const clone = sourceGroup.clone(true);
        let box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        box.getSize(size);

        if (size.x > 0.0001 && size.y > 0.0001 && size.z > 0.0001) {
            // Auto-align 90° Y-axis orientation when model length/width is swapped relative to targetW/targetD
            if (targetW && targetD) {
                const modelRatio = size.x / size.z;
                const targetRatio = targetW / targetD;
                if ((modelRatio > 1.25 && targetRatio < 0.8) || (modelRatio < 0.8 && targetRatio > 1.25)) {
                    clone.rotation.y += Math.PI / 2;
                    clone.updateMatrixWorld(true);
                    box = new THREE.Box3().setFromObject(clone);
                    box.getSize(size);
                }
            }

            const sx = targetW ? (targetW / size.x) : 1;
            const sy = targetH ? (targetH / size.y) : sx;
            const sz = targetD ? (targetD / size.z) : sx;

            const maxXZ = Math.max(sx, sz);
            const minXZ = Math.max(0.0001, Math.min(sx, sz));
            const ratioDiff = maxXZ / minXZ;

            if (ratioDiff > 1.65) {
                // Keep natural proportions using geometric mean instead of shrinking to min(sx, sz)
                const uXZ = Math.sqrt(sx * sz);
                const uY = targetH ? Math.max(uXZ * 0.75, Math.min(uXZ * 1.25, sy)) : uXZ;
                clone.scale.set(uXZ, uY, uXZ);
            } else {
                clone.scale.set(sx, sy, sz);
            }

            // Recompute after scaling to place bottom-center cleanly at (0, 0, 0)
            clone.updateMatrixWorld(true);
            const scaledBox = new THREE.Box3().setFromObject(clone);
            const scaledCenter = new THREE.Vector3();
            scaledBox.getCenter(scaledCenter);
            clone.position.x -= scaledCenter.x;
            clone.position.z -= scaledCenter.z;
            clone.position.y -= scaledBox.min.y;
        }

        clone.traverse(node => {
            if (node.isMesh) {
                node.castShadow = true;
                node.receiveShadow = true;
                if (node.material) {
                    const mats = Array.isArray(node.material) ? node.material : [node.material];
                    mats.forEach(m => {
                        if (!m) return;
                        if (m.map) {
                            m.map.encoding = THREE.sRGBEncoding;
                        } else if (typeof window.createProceduralPBRMaps === 'function' && m.isMeshStandardMaterial) {
                            // Auto-apply subtle PBR micro-grain normal & roughness maps to untextured meshes so they don't look like flat plastic
                            const pbr = window.createProceduralPBRMaps('plaster');
                            if (pbr && pbr.normalMap && !m.normalMap) {
                                m.normalMap = pbr.normalMap;
                                m.normalScale = new THREE.Vector2(0.35, 0.35);
                            }
                            if (pbr && pbr.roughnessMap && !m.roughnessMap) {
                                m.roughnessMap = pbr.roughnessMap;
                                m.roughness = Math.max(0.45, m.roughness ?? 0.65);
                            }
                        }
                        if (m.envMapIntensity === undefined || m.envMapIntensity < 0.85) m.envMapIntensity = 0.9;
                        m.needsUpdate = true;
                    });
                }
            }
        });

        const wrapper = new THREE.Group();
        wrapper.add(clone);
        return wrapper;
    }

    /**
     * Loads a GLB/GLTF model with caching, deduplication, and progress callback.
     * Resolves to a normalized THREE.Group, or null if unavailable/failed.
     */
    function loadModel(modelPath, targetDims = null, onProgress = null) {
        if (!modelPath) {
            return Promise.resolve(null);
        }

        const tw = targetDims && targetDims.w ? targetDims.w : null;
        const td = targetDims && targetDims.d ? targetDims.d : null;
        const th = targetDims && targetDims.h ? targetDims.h : null;

        if (modelCache.has(modelPath)) {
            lastErrors.delete(modelPath);
            return Promise.resolve(normalizeAndScaleModel(modelCache.get(modelPath), tw, td, th));
        }

        if (inFlight.has(modelPath)) {
            return inFlight.get(modelPath).then(base => base ? normalizeAndScaleModel(base, tw, td, th) : null);
        }

        const isObj = /\.(obj)(\?|#|$)/i.test(modelPath) || /^data:(model\/obj|text\/plain)/i.test(modelPath);
        const loader = isObj
            ? ((typeof THREE !== 'undefined' && typeof THREE.OBJLoader !== 'undefined') ? new THREE.OBJLoader() : null)
            : getLoader();
        if (!loader) {
            lastErrors.set(modelPath, isObj ? 'THREE.OBJLoader is not loaded.' : 'THREE.GLTFLoader is not loaded.');
            return Promise.resolve(null);
        }

        lastErrors.delete(modelPath);

        const promise = new Promise((resolve) => {
            loader.load(
                modelPath,
                (loaded) => {
                    inFlight.delete(modelPath);
                    const sceneObj = isObj ? loaded : (loaded && loaded.scene ? loaded.scene : null);
                    if (sceneObj) {
                        if (isObj) {
                            sceneObj.traverse(n => {
                                if (n.isMesh && !n.material) {
                                    n.material = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55, metalness: 0.1 });
                                }
                            });
                        }
                        lastErrors.delete(modelPath);
                        modelCache.set(modelPath, sceneObj);
                        generateTopViewCanvas(modelPath, sceneObj);
                        schedule2DRedraw();
                        resolve(sceneObj);
                    } else {
                        lastErrors.set(modelPath, 'Model file contained no 3D geometry.');
                        resolve(null);
                    }
                },
                (xhr) => {
                    if (onProgress && xhr && xhr.total > 0) {
                        onProgress(Math.round((xhr.loaded / xhr.total) * 100));
                    }
                },
                (err) => {
                    inFlight.delete(modelPath);
                    const msg = (err && err.message) ? err.message : String(err || 'Unknown load error');
                    lastErrors.set(modelPath, msg);
                    console.warn(`GLB model load failed (${modelPath}):`, msg);
                    resolve(null);
                }
            );
        });

        inFlight.set(modelPath, promise);
        return promise.then(base => base ? normalizeAndScaleModel(base, tw, td, th) : null);
    }

    function preloadModels(paths = []) {
        if (!Array.isArray(paths)) return Promise.resolve([]);
        return Promise.all(paths.filter(Boolean).map(p => loadModel(p)));
    }

    function clearCache() {
        modelCache.forEach(group => {
            group.traverse(node => {
                if (node.geometry) node.geometry.dispose();
                if (node.material) {
                    const mats = Array.isArray(node.material) ? node.material : [node.material];
                    mats.forEach(m => { if (m && m.dispose) m.dispose(); });
                }
            });
        });
        modelCache.clear();
        inFlight.clear();
        lastErrors.clear();
    }

    function getLastError(modelPath) {
        return lastErrors.get(modelPath) || null;
    }

    function getStats() {
        return {
            cachedModels: modelCache.size,
            pendingLoads: inFlight.size,
            failedPaths: lastErrors.size
        };
    }

    function getModelNaturalBounds(modelPath) {
        const base = modelCache.get(modelPath);
        if (!base || typeof THREE === 'undefined') return null;
        base.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(base);
        const size = new THREE.Vector3();
        box.getSize(size);
        if (size.x <= 0.0001 || size.y <= 0.0001 || size.z <= 0.0001) return null;
        return { x: size.x, y: size.y, z: size.z };
    }

    window.VastuAssetLoader = {
        loadModel,
        preloadModels,
        clearCache,
        getStats,
        getLastError,
        getTopViewCanvas,
        getModelNaturalBounds,
        normalizeAndScaleModel
    };
})();
