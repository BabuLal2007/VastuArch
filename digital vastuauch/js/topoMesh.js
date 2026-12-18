/**
 * ============================================================================
 * topoMesh.js - Editable Polygon Mesh Topology Engine (Stage 1)
 * ============================================================================
 * UMD module: works in browser (<script>) as window.TopoMesh and in Node.js.
 * Maintains persistent vertex IDs, n-gon face loops, edge creases, UVs,
 * material slots, adjacency queries, topology diagnostics, and Three.js
 * BufferGeometry conversion with triangle-to-face mapping for raycasting.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TopoMesh = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function edgeKey(a, b) {
        return a < b ? `${a}_${b}` : `${b}_${a}`;
    }

    function parseEdgeKey(key) {
        const parts = String(key).split('_');
        return [parseInt(parts[0], 10), parseInt(parts[1], 10)];
    }

    class TopoMesh {
        constructor(name = 'PolyMesh') {
            this.name = name;
            this.vertices = [];
            this.faces = [];
            this.edgeCreases = {};
            this.nextVertId = 1;
            this.nextFaceId = 1;
            this._vertMap = new Map();
            this._faceMap = new Map();
            this._adjCache = null;
        }

        _invalidate() {
            this._adjCache = null;
        }

        _rebuildMaps() {
            this._vertMap.clear();
            this._faceMap.clear();
            let maxV = 0;
            let maxF = 0;
            for (let i = 0; i < this.vertices.length; i++) {
                const v = this.vertices[i];
                this._vertMap.set(v.id, v);
                if (v.id > maxV) maxV = v.id;
            }
            for (let i = 0; i < this.faces.length; i++) {
                const f = this.faces[i];
                this._faceMap.set(f.id, f);
                if (f.id > maxF) maxF = f.id;
            }
            if (this.nextVertId <= maxV) this.nextVertId = maxV + 1;
            if (this.nextFaceId <= maxF) this.nextFaceId = maxF + 1;
            this._invalidate();
        }

        getVertex(id) {
            return this._vertMap.get(id) || null;
        }

        getFace(id) {
            return this._faceMap.get(id) || null;
        }

        addVertex(x, y, z, crease = 0, forcedId = null) {
            const id = forcedId != null ? forcedId : this.nextVertId++;
            if (id >= this.nextVertId) this.nextVertId = id + 1;
            const v = {
                id,
                x: Number(x) || 0,
                y: Number(y) || 0,
                z: Number(z) || 0,
                crease: Number(crease) || 0
            };
            this.vertices.push(v);
            this._vertMap.set(id, v);
            this._invalidate();
            return v;
        }

        addFace(vertIds, uvs = null, matId = 0, smooth = false, forcedId = null) {
            if (!Array.isArray(vertIds) || vertIds.length < 3) return null;
            // Deduplicate consecutive identical vertices
            const clean = [];
            const cleanUvs = [];
            for (let i = 0; i < vertIds.length; i++) {
                const vid = vertIds[i];
                const prev = clean[clean.length - 1];
                if (vid !== prev && this._vertMap.has(vid)) {
                    clean.push(vid);
                    if (uvs && uvs[i]) cleanUvs.push([Number(uvs[i][0]) || 0, Number(uvs[i][1]) || 0]);
                    else cleanUvs.push([i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0]);
                }
            }
            if (clean.length >= 2 && clean[0] === clean[clean.length - 1]) {
                clean.pop();
                cleanUvs.pop();
            }
            if (clean.length < 3) return null;

            const id = forcedId != null ? forcedId : this.nextFaceId++;
            if (id >= this.nextFaceId) this.nextFaceId = id + 1;
            const f = {
                id,
                vertIds: clean,
                uvs: cleanUvs,
                matId: matId || 0,
                smooth: !!smooth
            };
            this.faces.push(f);
            this._faceMap.set(id, f);
            this._invalidate();
            return f;
        }

        removeFace(faceId) {
            const idx = this.faces.findIndex(f => f.id === faceId);
            if (idx === -1) return false;
            this.faces.splice(idx, 1);
            this._faceMap.delete(faceId);
            this._invalidate();
            return true;
        }

        removeVertex(vertId) {
            const idx = this.vertices.findIndex(v => v.id === vertId);
            if (idx === -1) return false;
            this.vertices.splice(idx, 1);
            this._vertMap.delete(vertId);
            // Remove any face referencing this vertex or clean up edge creases
            for (let i = this.faces.length - 1; i >= 0; i--) {
                if (this.faces[i].vertIds.includes(vertId)) {
                    this._faceMap.delete(this.faces[i].id);
                    this.faces.splice(i, 1);
                }
            }
            for (const k of Object.keys(this.edgeCreases)) {
                const [a, b] = parseEdgeKey(k);
                if (a === vertId || b === vertId) delete this.edgeCreases[k];
            }
            this._invalidate();
            return true;
        }

        setEdgeCrease(vA, vB, value) {
            const k = edgeKey(vA, vB);
            const c = Math.max(0, Math.min(1, Number(value) || 0));
            if (c <= 0) delete this.edgeCreases[k];
            else this.edgeCreases[k] = c;
            this._invalidate();
        }

        getEdgeCrease(vA, vB) {
            return this.edgeCreases[edgeKey(vA, vB)] || 0;
        }

        buildAdjacency() {
            if (this._adjCache) return this._adjCache;
            const edges = new Map();
            const vertToFaces = new Map();
            const vertToEdges = new Map();

            for (const v of this.vertices) {
                vertToFaces.set(v.id, new Set());
                vertToEdges.set(v.id, new Set());
            }

            for (const f of this.faces) {
                const n = f.vertIds.length;
                for (let i = 0; i < n; i++) {
                    const a = f.vertIds[i];
                    const b = f.vertIds[(i + 1) % n];
                    if (vertToFaces.has(a)) vertToFaces.get(a).add(f.id);
                    const k = edgeKey(a, b);
                    let edge = edges.get(k);
                    if (!edge) {
                        edge = {
                            key: k,
                            vA: Math.min(a, b),
                            vB: Math.max(a, b),
                            faceIds: [],
                            directedPairs: [],
                            crease: this.edgeCreases[k] || 0
                        };
                        edges.set(k, edge);
                    }
                    edge.faceIds.push(f.id);
                    edge.directedPairs.push({ faceId: f.id, from: a, to: b });
                    if (vertToEdges.has(a)) vertToEdges.get(a).add(k);
                    if (vertToEdges.has(b)) vertToEdges.get(b).add(k);
                }
            }

            this._adjCache = { edges, vertToFaces, vertToEdges };
            return this._adjCache;
        }

        computeFaceNormal(face) {
            if (!face || face.vertIds.length < 3) return { x: 0, y: 1, z: 0 };
            let nx = 0, ny = 0, nz = 0;
            const n = face.vertIds.length;
            for (let i = 0; i < n; i++) {
                const curr = this.getVertex(face.vertIds[i]);
                const next = this.getVertex(face.vertIds[(i + 1) % n]);
                if (!curr || !next) continue;
                nx += (curr.y - next.y) * (curr.z + next.z);
                ny += (curr.z - next.z) * (curr.x + next.x);
                nz += (curr.x - next.x) * (curr.y + next.y);
            }
            const len = Math.hypot(nx, ny, nz);
            if (len < 1e-10) return { x: 0, y: 1, z: 0 };
            return { x: nx / len, y: ny / len, z: nz / len };
        }

        computeFaceArea(face) {
            if (!face || face.vertIds.length < 3) return 0;
            const v0 = this.getVertex(face.vertIds[0]);
            if (!v0) return 0;
            let area = 0;
            for (let i = 1; i < face.vertIds.length - 1; i++) {
                const v1 = this.getVertex(face.vertIds[i]);
                const v2 = this.getVertex(face.vertIds[i + 1]);
                if (!v1 || !v2) continue;
                const ax = v1.x - v0.x, ay = v1.y - v0.y, az = v1.z - v0.z;
                const bx = v2.x - v0.x, by = v2.y - v0.y, bz = v2.z - v0.z;
                const cx = ay * bz - az * by;
                const cy = az * bx - ax * bz;
                const cz = ax * by - ay * bx;
                area += 0.5 * Math.hypot(cx, cy, cz);
            }
            return area;
        }

        computeFaceCenter(face) {
            if (!face || face.vertIds.length === 0) return { x: 0, y: 0, z: 0 };
            let sx = 0, sy = 0, sz = 0, c = 0;
            for (const vid of face.vertIds) {
                const v = this.getVertex(vid);
                if (!v) continue;
                sx += v.x; sy += v.y; sz += v.z; c++;
            }
            if (c === 0) return { x: 0, y: 0, z: 0 };
            return { x: sx / c, y: sy / c, z: sz / c };
        }

        computeBoundingBox() {
            if (this.vertices.length === 0) {
                return { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 }, size: { x: 0, y: 0, z: 0 }, center: { x: 0, y: 0, z: 0 } };
            }
            let minX = Infinity, minY = Infinity, minZ = Infinity;
            let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
            for (const v of this.vertices) {
                if (v.x < minX) minX = v.x;
                if (v.y < minY) minY = v.y;
                if (v.z < minZ) minZ = v.z;
                if (v.x > maxX) maxX = v.x;
                if (v.y > maxY) maxY = v.y;
                if (v.z > maxZ) maxZ = v.z;
            }
            return {
                min: { x: minX, y: minY, z: minZ },
                max: { x: maxX, y: maxY, z: maxZ },
                size: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
                center: { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5, z: (minZ + maxZ) * 0.5 }
            };
        }

        computeVertexNormals() {
            const normals = new Map();
            for (const v of this.vertices) normals.set(v.id, { x: 0, y: 0, z: 0 });
            for (const f of this.faces) {
                const fn = this.computeFaceNormal(f);
                const area = Math.max(1e-6, this.computeFaceArea(f));
                for (const vid of f.vertIds) {
                    const acc = normals.get(vid);
                    if (acc) {
                        acc.x += fn.x * area;
                        acc.y += fn.y * area;
                        acc.z += fn.z * area;
                    }
                }
            }
            for (const [vid, n] of normals.entries()) {
                const len = Math.hypot(n.x, n.y, n.z);
                if (len > 1e-10) {
                    n.x /= len; n.y /= len; n.z /= len;
                } else {
                    n.y = 1;
                }
            }
            return normals;
        }

        reverseFaceNormal(faceId) {
            const f = this.getFace(faceId);
            if (!f) return false;
            f.vertIds.reverse();
            if (f.uvs && f.uvs.length === f.vertIds.length) f.uvs.reverse();
            this._invalidate();
            return true;
        }

        computeSignedVolume() {
            let vol = 0;
            for (const f of this.faces) {
                if (f.vertIds.length < 3) continue;
                const v0 = this.getVertex(f.vertIds[0]);
                if (!v0) continue;
                for (let i = 1; i < f.vertIds.length - 1; i++) {
                    const v1 = this.getVertex(f.vertIds[i]);
                    const v2 = this.getVertex(f.vertIds[i + 1]);
                    if (!v1 || !v2) continue;
                    vol += (
                        v0.x * (v1.y * v2.z - v1.z * v2.y) -
                        v0.y * (v1.x * v2.z - v1.z * v2.x) +
                        v0.z * (v1.x * v2.y - v1.y * v2.x)
                    ) / 6.0;
                }
            }
            return vol;
        }

        recalculateNormals() {
            // For closed/mostly-closed meshes, if signed volume is negative, flip all faces
            if (this.faces.length >= 4 && this.computeSignedVolume() < -1e-7) {
                for (const f of this.faces) {
                    f.vertIds.reverse();
                    if (f.uvs) f.uvs.reverse();
                }
                this._invalidate();
            }
        }

        validateTopology() {
            const adj = this.buildAdjacency();
            const nonManifoldEdges = [];
            const boundaryEdges = [];
            for (const [k, e] of adj.edges.entries()) {
                if (e.faceIds.length > 2) nonManifoldEdges.push(k);
                else if (e.faceIds.length === 1) boundaryEdges.push(k);
            }

            const degenerateFaces = [];
            let triangleCount = 0;
            for (const f of this.faces) {
                triangleCount += Math.max(0, f.vertIds.length - 2);
                if (f.vertIds.length < 3 || this.computeFaceArea(f) < 1e-8) {
                    degenerateFaces.push(f.id);
                }
            }

            const looseVertices = [];
            for (const v of this.vertices) {
                const fset = adj.vertToFaces.get(v.id);
                if (!fset || fset.size === 0) looseVertices.push(v.id);
            }

            const duplicateVertices = [];
            const posBuckets = new Map();
            for (const v of this.vertices) {
                const pk = `${Math.round(v.x * 1e4)}_${Math.round(v.y * 1e4)}_${Math.round(v.z * 1e4)}`;
                if (posBuckets.has(pk)) duplicateVertices.push([posBuckets.get(pk), v.id]);
                else posBuckets.set(pk, v.id);
            }

            return {
                valid: nonManifoldEdges.length === 0 && degenerateFaces.length === 0,
                vertexCount: this.vertices.length,
                edgeCount: adj.edges.size,
                faceCount: this.faces.length,
                triangleCount,
                nonManifoldEdges,
                boundaryEdges,
                degenerateFaces,
                duplicateVertices,
                looseVertices,
                isWatertight: nonManifoldEdges.length === 0 && boundaryEdges.length === 0 && this.faces.length > 0
            };
        }

        toBufferGeometry(THREE, options = {}) {
            const forceSmooth = !!options.forceSmooth;
            const vertNormals = this.computeVertexNormals();

            // Group faces by matId so multi-material meshes preserve material slots
            const sortedFaces = this.faces.slice().sort((a, b) => (a.matId || 0) - (b.matId || 0));
            const positions = [];
            const normals = [];
            const uvs = [];
            const triToFaceId = [];
            const groups = [];

            let curMat = null;
            let groupStart = 0;
            let vertCursor = 0;

            for (const f of sortedFaces) {
                if (f.vertIds.length < 3) continue;
                const matId = f.matId || 0;
                if (curMat === null) {
                    curMat = matId;
                    groupStart = 0;
                } else if (matId !== curMat) {
                    groups.push({ start: groupStart, count: vertCursor - groupStart, materialIndex: curMat });
                    curMat = matId;
                    groupStart = vertCursor;
                }

                const fn = this.computeFaceNormal(f);
                const useSmooth = forceSmooth || f.smooth;
                const v0 = this.getVertex(f.vertIds[0]);
                const uv0 = (f.uvs && f.uvs[0]) ? f.uvs[0] : [0, 0];
                if (!v0) continue;

                for (let i = 1; i < f.vertIds.length - 1; i++) {
                    const v1 = this.getVertex(f.vertIds[i]);
                    const v2 = this.getVertex(f.vertIds[i + 1]);
                    if (!v1 || !v2) continue;
                    const uv1 = (f.uvs && f.uvs[i]) ? f.uvs[i] : [1, 0];
                    const uv2 = (f.uvs && f.uvs[i + 1]) ? f.uvs[i + 1] : [1, 1];

                    const triVerts = [v0, v1, v2];
                    const triUvs = [uv0, uv1, uv2];
                    for (let k = 0; k < 3; k++) {
                        const tv = triVerts[k];
                        positions.push(tv.x, tv.y, tv.z);
                        const vn = useSmooth ? (vertNormals.get(tv.id) || fn) : fn;
                        normals.push(vn.x, vn.y, vn.z);
                        uvs.push(triUvs[k][0], triUvs[k][1]);
                        vertCursor++;
                    }
                    triToFaceId.push(f.id);
                }
            }

            if (curMat !== null && vertCursor > groupStart) {
                groups.push({ start: groupStart, count: vertCursor - groupStart, materialIndex: curMat });
            }

            const geom = new THREE.BufferGeometry();
            geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
            geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
            for (const g of groups) {
                geom.addGroup(g.start, g.count, g.materialIndex);
            }
            geom.computeBoundingBox();
            geom.computeBoundingSphere();
            geom.userData = { triToFaceId };
            return geom;
        }

        toEdgeSegments() {
            const adj = this.buildAdjacency();
            const positions = [];
            const keys = [];
            for (const [k, edge] of adj.edges.entries()) {
                const va = this.getVertex(edge.vA);
                const vb = this.getVertex(edge.vB);
                if (!va || !vb) continue;
                positions.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
                keys.push(k);
            }
            return { positions: new Float32Array(positions), keys };
        }

        clone() {
            return TopoMesh.deserialize(this.serialize());
        }

        serialize() {
            return {
                name: this.name,
                nextVertId: this.nextVertId,
                nextFaceId: this.nextFaceId,
                vertices: this.vertices.map(v => ({ id: v.id, x: v.x, y: v.y, z: v.z, crease: v.crease || 0 })),
                faces: this.faces.map(f => ({
                    id: f.id,
                    vertIds: f.vertIds.slice(),
                    uvs: f.uvs ? f.uvs.map(u => [u[0], u[1]]) : [],
                    matId: f.matId || 0,
                    smooth: !!f.smooth
                })),
                edgeCreases: { ...this.edgeCreases }
            };
        }

        static deserialize(data) {
            const m = new TopoMesh((data && data.name) || 'PolyMesh');
            if (!data) return m;
            m.nextVertId = data.nextVertId || 1;
            m.nextFaceId = data.nextFaceId || 1;
            m.vertices = Array.isArray(data.vertices) ? data.vertices.map(v => ({
                id: v.id, x: Number(v.x) || 0, y: Number(v.y) || 0, z: Number(v.z) || 0, crease: Number(v.crease) || 0
            })) : [];
            m.faces = Array.isArray(data.faces) ? data.faces.map(f => ({
                id: f.id,
                vertIds: Array.isArray(f.vertIds) ? f.vertIds.slice() : [],
                uvs: Array.isArray(f.uvs) ? f.uvs.map(u => [Number(u[0]) || 0, Number(u[1]) || 0]) : [],
                matId: f.matId || 0,
                smooth: !!f.smooth
            })) : [];
            m.edgeCreases = data.edgeCreases ? { ...data.edgeCreases } : {};
            m._rebuildMaps();
            return m;
        }

        // ==================== PRIMITIVES ====================

        static fromPlane(width = 4, depth = 4, segX = 1, segZ = 1, name = 'PolyPlane') {
            const mesh = new TopoMesh(name);
            const sx = Math.max(1, Math.min(32, Math.round(segX)));
            const sz = Math.max(1, Math.min(32, Math.round(segZ)));
            const grid = [];
            for (let iz = 0; iz <= sz; iz++) {
                const row = [];
                const v = iz / sz;
                const z = (v - 0.5) * depth;
                for (let ix = 0; ix <= sx; ix++) {
                    const u = ix / sx;
                    const x = (u - 0.5) * width;
                    row.push(mesh.addVertex(x, 0, z).id);
                }
                grid.push(row);
            }
            for (let iz = 0; iz < sz; iz++) {
                for (let ix = 0; ix < sx; ix++) {
                    // Counter-clockwise when viewed from +Y
                    const a = grid[iz][ix];
                    const b = grid[iz + 1][ix];
                    const c = grid[iz + 1][ix + 1];
                    const d = grid[iz][ix + 1];
                    mesh.addFace([a, b, c, d], [
                        [ix / sx, 1 - iz / sz],
                        [ix / sx, 1 - (iz + 1) / sz],
                        [(ix + 1) / sx, 1 - (iz + 1) / sz],
                        [(ix + 1) / sx, 1 - iz / sz]
                    ]);
                }
            }
            return mesh;
        }

        static fromCube(width = 2, height = 2, depth = 2, segX = 1, segY = 1, segZ = 1, name = 'PolyCube') {
            const mesh = new TopoMesh(name);
            const sx = Math.max(1, Math.min(16, Math.round(segX)));
            const sy = Math.max(1, Math.min(16, Math.round(segY)));
            const sz = Math.max(1, Math.min(16, Math.round(segZ)));
            const hw = width * 0.5, hh = height * 0.5, hd = depth * 0.5;
            const vertCache = new Map();

            function getOrAddVert(x, y, z) {
                const key = `${Math.round(x * 1e5)}_${Math.round(y * 1e5)}_${Math.round(z * 1e5)}`;
                if (vertCache.has(key)) return vertCache.get(key);
                const id = mesh.addVertex(x, y, z).id;
                vertCache.set(key, id);
                return id;
            }

            function buildSide(uSegs, vSegs, mapFn) {
                const grid = [];
                for (let iv = 0; iv <= vSegs; iv++) {
                    const row = [];
                    for (let iu = 0; iu <= uSegs; iu++) {
                        const p = mapFn(iu / uSegs, iv / vSegs);
                        row.push(getOrAddVert(p[0], p[1], p[2]));
                    }
                    grid.push(row);
                }
                for (let iv = 0; iv < vSegs; iv++) {
                    for (let iu = 0; iu < uSegs; iu++) {
                        const a = grid[iv][iu];
                        const b = grid[iv][iu + 1];
                        const c = grid[iv + 1][iu + 1];
                        const d = grid[iv + 1][iu];
                        mesh.addFace([a, b, c, d], [
                            [iu / uSegs, iv / vSegs],
                            [(iu + 1) / uSegs, iv / vSegs],
                            [(iu + 1) / uSegs, (iv + 1) / vSegs],
                            [iu / uSegs, (iv + 1) / vSegs]
                        ]);
                    }
                }
            }

            // +Z (Front)
            buildSide(sx, sy, (u, v) => [(u - 0.5) * width, (v - 0.5) * height, hd]);
            // -Z (Back)
            buildSide(sx, sy, (u, v) => [(0.5 - u) * width, (v - 0.5) * height, -hd]);
            // +X (Right)
            buildSide(sz, sy, (u, v) => [hw, (v - 0.5) * height, (0.5 - u) * depth]);
            // -X (Left)
            buildSide(sz, sy, (u, v) => [-hw, (v - 0.5) * height, (u - 0.5) * depth]);
            // +Y (Top)
            buildSide(sx, sz, (u, v) => [(u - 0.5) * width, hh, (0.5 - v) * depth]);
            // -Y (Bottom)
            buildSide(sx, sz, (u, v) => [(u - 0.5) * width, -hh, (v - 0.5) * depth]);

            return mesh;
        }

        static fromCylinder(radius = 1, height = 3, radialSegs = 16, heightSegs = 1, capped = true, name = 'PolyCylinder') {
            const mesh = new TopoMesh(name);
            const rSeg = Math.max(3, Math.min(64, Math.round(radialSegs)));
            const hSeg = Math.max(1, Math.min(16, Math.round(heightSegs)));
            const rings = [];
            for (let iy = 0; iy <= hSeg; iy++) {
                const y = (iy / hSeg - 0.5) * height;
                const ring = [];
                for (let ir = 0; ir < rSeg; ir++) {
                    const ang = (ir / rSeg) * Math.PI * 2;
                    ring.push(mesh.addVertex(Math.cos(ang) * radius, y, Math.sin(ang) * radius).id);
                }
                rings.push(ring);
            }
            for (let iy = 0; iy < hSeg; iy++) {
                for (let ir = 0; ir < rSeg; ir++) {
                    const next = (ir + 1) % rSeg;
                    const a = rings[iy][ir];
                    const b = rings[iy + 1][ir];
                    const c = rings[iy + 1][next];
                    const d = rings[iy][next];
                    mesh.addFace([a, b, c, d], [
                        [ir / rSeg, iy / hSeg],
                        [ir / rSeg, (iy + 1) / hSeg],
                        [(ir + 1) / rSeg, (iy + 1) / hSeg],
                        [(ir + 1) / rSeg, iy / hSeg]
                    ], 0, true);
                }
            }
            if (capped) {
                const topCenter = mesh.addVertex(0, height * 0.5, 0).id;
                const botCenter = mesh.addVertex(0, -height * 0.5, 0).id;
                const topRing = rings[hSeg];
                const botRing = rings[0];
                for (let ir = 0; ir < rSeg; ir++) {
                    const next = (ir + 1) % rSeg;
                    mesh.addFace([topCenter, topRing[next], topRing[ir]]);
                    mesh.addFace([botCenter, botRing[ir], botRing[next]]);
                }
            }
            return mesh;
        }

        static fromSphere(radius = 1.5, wSegs = 16, hSegs = 12, name = 'PolySphere') {
            const mesh = new TopoMesh(name);
            const ws = Math.max(6, Math.min(48, Math.round(wSegs)));
            const hs = Math.max(4, Math.min(32, Math.round(hSegs)));
            const topPole = mesh.addVertex(0, radius, 0).id;
            const botPole = mesh.addVertex(0, -radius, 0).id;
            const rings = [];

            for (let iy = 1; iy < hs; iy++) {
                const phi = (iy / hs) * Math.PI;
                const y = Math.cos(phi) * radius;
                const rr = Math.sin(phi) * radius;
                const ring = [];
                for (let ix = 0; ix < ws; ix++) {
                    const theta = (ix / ws) * Math.PI * 2;
                    ring.push(mesh.addVertex(Math.cos(theta) * rr, y, Math.sin(theta) * rr).id);
                }
                rings.push(ring);
            }

            // Top cap
            for (let ix = 0; ix < ws; ix++) {
                const next = (ix + 1) % ws;
                mesh.addFace([topPole, rings[0][next], rings[0][ix]], null, 0, true);
            }
            // Middle quads
            for (let iy = 0; iy < rings.length - 1; iy++) {
                for (let ix = 0; ix < ws; ix++) {
                    const next = (ix + 1) % ws;
                    mesh.addFace([rings[iy][ix], rings[iy][next], rings[iy + 1][next], rings[iy + 1][ix]], null, 0, true);
                }
            }
            // Bottom cap
            const lastRing = rings[rings.length - 1];
            for (let ix = 0; ix < ws; ix++) {
                const next = (ix + 1) % ws;
                mesh.addFace([botPole, lastRing[ix], lastRing[next]], null, 0, true);
            }
            return mesh;
        }
    }

    TopoMesh.edgeKey = edgeKey;
    TopoMesh.parseEdgeKey = parseEdgeKey;

    return TopoMesh;
}));
