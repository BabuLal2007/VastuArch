/**
 * ============================================================================
 * modelingAdvanced.js - Curves, Surfaces, CSG Booleans, Subdivision & Deformers
 * (Stages 4, 5 & 6)
 * ============================================================================
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        const TopoMesh = require('./topoMesh.js');
        const TopoOps = require('./topoOps.js');
        module.exports = factory(TopoMesh, TopoOps);
    } else {
        root.ModelingAdvanced = factory(root.TopoMesh, root.TopoOps);
    }
}(typeof self !== 'undefined' ? self : this, function (TopoMesh, TopoOps) {
    'use strict';

    // ==================== 1. CURVE MODELING ====================
    function catmullRomPoint(p0, p1, p2, p3, t) {
        const t2 = t * t;
        const t3 = t2 * t;
        return {
            x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
            y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
            z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3)
        };
    }

    class CurveObject {
        constructor(name = 'Curve', type = 'ep', points = [], closed = false) {
            this.name = name;
            this.type = type; // 'cv' | 'ep' | 'bezier' | 'pencil'
            this.points = points.map(p => ({ x: Number(p.x) || 0, y: Number(p.y) || 0, z: Number(p.z) || 0 }));
            this.closed = !!closed;
        }

        samplePoints(segments = 24) {
            const pts = this.points;
            if (pts.length < 2) return pts.map(p => ({ ...p }));
            if (this.type === 'pencil' && pts.length <= 2) return pts.map(p => ({ ...p }));

            const out = [];
            const n = pts.length;
            const segCount = Math.max(4, segments);

            if (this.type === 'bezier' && n >= 4) {
                const spanCount = Math.floor((n - 1) / 3);
                for (let s = 0; s < spanCount; s++) {
                    const p0 = pts[s * 3], p1 = pts[s * 3 + 1], p2 = pts[s * 3 + 2], p3 = pts[s * 3 + 3];
                    const steps = Math.max(4, Math.round(segCount / spanCount));
                    for (let i = 0; i <= (s === spanCount - 1 ? steps : steps - 1); i++) {
                        const t = i / steps;
                        const mt = 1 - t;
                        out.push({
                            x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
                            y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y,
                            z: mt * mt * mt * p0.z + 3 * mt * mt * t * p1.z + 3 * mt * t * t * p2.z + t * t * t * p3.z
                        });
                    }
                }
                return out;
            }

            // Catmull-Rom spline for EP / CV / Pencil
            const totalSpans = this.closed ? n : n - 1;
            for (let i = 0; i <= segCount; i++) {
                const u = (i / segCount) * totalSpans;
                const idx = Math.min(totalSpans - 1, Math.floor(u));
                const t = u - idx;
                const getP = (k) => {
                    if (this.closed) return pts[((k % n) + n) % n];
                    return pts[Math.max(0, Math.min(n - 1, k))];
                };
                out.push(catmullRomPoint(getP(idx - 1), getP(idx), getP(idx + 1), getP(idx + 2), t));
            }
            return out;
        }

        reverse() {
            this.points.reverse();
            return this;
        }

        length(segments = 32) {
            const s = this.samplePoints(segments);
            let len = 0;
            for (let i = 1; i < s.length; i++) {
                len += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y, s[i].z - s[i - 1].z);
            }
            return len;
        }

        offset(distance = 0.5) {
            const out = new CurveObject(`${this.name}_Offset`, this.type, [], this.closed);
            const n = this.points.length;
            for (let i = 0; i < n; i++) {
                const prev = this.points[Math.max(0, i - 1)];
                const next = this.points[Math.min(n - 1, i + 1)];
                const tx = next.x - prev.x, tz = next.z - prev.z;
                const tl = Math.hypot(tx, tz) || 1;
                const nx = -tz / tl, nz = tx / tl;
                out.points.push({ x: this.points[i].x + nx * distance, y: this.points[i].y, z: this.points[i].z + nz * distance });
            }
            return out;
        }

        rebuild(newCount = 8) {
            const sampled = this.samplePoints(Math.max(2, newCount - 1));
            this.points = sampled;
            return this;
        }

        serialize() {
            return { name: this.name, type: this.type, closed: this.closed, points: this.points.map(p => ({ ...p })) };
        }

        static deserialize(d) {
            return new CurveObject(d.name, d.type, d.points || [], d.closed);
        }
    }

    // ==================== 2. SURFACE MODELING ====================
    function loftCurves(curveA, curveB, opts = {}) {
        const segs = Math.max(4, Math.min(64, opts.uSegs || 24));
        const ptsA = curveA.samplePoints(segs);
        const ptsB = curveB.samplePoints(segs);
        const n = Math.min(ptsA.length, ptsB.length);
        const mesh = new TopoMesh(`${curveA.name}_Loft`);
        const rowA = ptsA.slice(0, n).map(p => mesh.addVertex(p.x, p.y, p.z).id);
        const rowB = ptsB.slice(0, n).map(p => mesh.addVertex(p.x, p.y, p.z).id);
        for (let i = 0; i < n - 1; i++) {
            mesh.addFace([rowA[i], rowA[i + 1], rowB[i + 1], rowB[i]], [
                [i / (n - 1), 0], [(i + 1) / (n - 1), 0], [(i + 1) / (n - 1), 1], [i / (n - 1), 1]
            ]);
        }
        return mesh;
    }

    function extrudeCurve(curve, opts = {}) {
        const dist = opts.distance !== undefined ? opts.distance : 3.0;
        const dir = opts.dir || { x: 0, y: 1, z: 0 };
        const dl = Math.hypot(dir.x, dir.y, dir.z) || 1;
        const dx = (dir.x / dl) * dist, dy = (dir.y / dl) * dist, dz = (dir.z / dl) * dist;
        const offsetCurve = new CurveObject(`${curve.name}_Top`, curve.type, curve.points.map(p => ({
            x: p.x + dx, y: p.y + dy, z: p.z + dz
        })), curve.closed);
        return loftCurves(curve, offsetCurve, opts);
    }

    function revolveCurve(curve, opts = {}) {
        const axis = opts.axis || 'y';
        const segs = Math.max(4, Math.min(64, opts.segments || 20));
        const angle = opts.angle !== undefined ? opts.angle : Math.PI * 2;
        const profile = curve.samplePoints(opts.profileSegs || 16);
        const mesh = new TopoMesh(`${curve.name}_Revolve`);
        const isFull = Math.abs(angle - Math.PI * 2) < 1e-3;
        const rings = [];

        const ringCount = isFull ? segs : segs + 1;
        for (let s = 0; s < ringCount; s++) {
            const a = (s / segs) * angle;
            const cosA = Math.cos(a), sinA = Math.sin(a);
            const ring = [];
            for (const p of profile) {
                let x = p.x, y = p.y, z = p.z;
                if (axis === 'y') {
                    x = p.x * cosA - p.z * sinA;
                    z = p.x * sinA + p.z * cosA;
                } else if (axis === 'x') {
                    y = p.y * cosA - p.z * sinA;
                    z = p.y * sinA + p.z * cosA;
                } else {
                    x = p.x * cosA - p.y * sinA;
                    y = p.x * sinA + p.y * cosA;
                }
                ring.push(mesh.addVertex(x, y, z).id);
            }
            rings.push(ring);
        }

        const stepLimit = isFull ? segs : segs;
        for (let s = 0; s < stepLimit; s++) {
            const nextS = isFull ? (s + 1) % segs : s + 1;
            for (let i = 0; i < profile.length - 1; i++) {
                mesh.addFace([rings[s][i], rings[nextS][i], rings[nextS][i + 1], rings[s][i + 1]], null, 0, true);
            }
        }
        TopoOps.mergeByDistance(mesh, 1e-4);
        return mesh;
    }

    function planarFromCurve(curve, opts = {}) {
        const pts = curve.samplePoints(opts.segments || 24);
        const mesh = new TopoMesh(`${curve.name}_Planar`);
        if (pts.length < 3) return mesh;
        // Remove closing duplicate if present
        const last = pts[pts.length - 1];
        if (Math.hypot(pts[0].x - last.x, pts[0].y - last.y, pts[0].z - last.z) < 1e-4) pts.pop();
        const vids = pts.map(p => mesh.addVertex(p.x, p.y, p.z).id);
        mesh.addFace(vids);
        return mesh;
    }

    function sweepMesh(profileCurve, pathCurve, opts = {}) {
        const pathSegs = Math.max(4, opts.pathSegs || 20);
        const profSegs = Math.max(3, opts.profileSegs || 12);
        const twist = opts.twist || 0;
        const taper = opts.taper !== undefined ? opts.taper : 1.0;

        const pathPts = pathCurve.samplePoints(pathSegs);
        const profPts = profileCurve.samplePoints(profSegs);
        const mesh = new TopoMesh(`${pathCurve.name}_Sweep`);
        const rings = [];

        for (let i = 0; i < pathPts.length; i++) {
            const t = i / Math.max(1, pathPts.length - 1);
            const cur = pathPts[i];
            const prev = pathPts[Math.max(0, i - 1)];
            const next = pathPts[Math.min(pathPts.length - 1, i + 1)];
            let tx = next.x - prev.x, ty = next.y - prev.y, tz = next.z - prev.z;
            const tl = Math.hypot(tx, ty, tz) || 1;
            tx /= tl; ty /= tl; tz /= tl;

            // Compute orthonormal frame (tangent, normal, binormal)
            const up = Math.abs(ty) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
            let bx = ty * up.z - tz * up.y, by = tz * up.x - tx * up.z, bz = tx * up.y - ty * up.x;
            const bl = Math.hypot(bx, by, bz) || 1;
            bx /= bl; by /= bl; bz /= bl;
            const nx = by * tz - bz * ty, ny = bz * tx - bx * tz, nz = bx * ty - by * tx;

            const curScale = 1 + (taper - 1) * t;
            const tw = twist * t;
            const cosTw = Math.cos(tw), sinTw = Math.sin(tw);

            const ring = [];
            for (const pp of profPts) {
                const px = (pp.x * cosTw - pp.y * sinTw) * curScale;
                const py = (pp.x * sinTw + pp.y * cosTw) * curScale;
                ring.push(mesh.addVertex(
                    cur.x + bx * px + nx * py,
                    cur.y + by * px + ny * py,
                    cur.z + bz * px + nz * py
                ).id);
            }
            rings.push(ring);
        }

        for (let i = 0; i < rings.length - 1; i++) {
            for (let j = 0; j < profPts.length - 1; j++) {
                mesh.addFace([rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]], null, 0, true);
            }
        }
        return mesh;
    }

    // ==================== 3. REAL BSP / CSG BOOLEAN ENGINE ====================
    const EPSILON = 1e-5;
    function vSub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
    function vAdd(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
    function vScale(a, s) { return { x: a.x * s, y: a.y * s, z: a.z * s }; }
    function vDot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
    function vCross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
    function vNorm(a) { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; }

    class CSGPlane {
        constructor(normal, w) { this.normal = normal; this.w = w; }
        clone() { return new CSGPlane({ ...this.normal }, this.w); }
        flip() { this.normal = { x: -this.normal.x, y: -this.normal.y, z: -this.normal.z }; this.w = -this.w; }
        static fromPoints(a, b, c) {
            const n = vNorm(vCross(vSub(b, a), vSub(c, a)));
            return new CSGPlane(n, vDot(n, a));
        }
        splitPolygon(polygon, coplanarFront, coplanarBack, front, back) {
            const COPLANAR = 0, FRONT = 1, BACK = 2, SPANNING = 3;
            let polygonType = 0;
            const types = [];
            for (let i = 0; i < polygon.vertices.length; i++) {
                const t = vDot(this.normal, polygon.vertices[i]) - this.w;
                const type = (t < -EPSILON) ? BACK : (t > EPSILON) ? FRONT : COPLANAR;
                polygonType |= type;
                types.push(type);
            }
            switch (polygonType) {
                case COPLANAR:
                    (vDot(this.normal, polygon.plane.normal) > 0 ? coplanarFront : coplanarBack).push(polygon);
                    break;
                case FRONT:
                    front.push(polygon);
                    break;
                case BACK:
                    back.push(polygon);
                    break;
                case SPANNING: {
                    const f = [], b = [];
                    for (let i = 0; i < polygon.vertices.length; i++) {
                        const j = (i + 1) % polygon.vertices.length;
                        const ti = types[i], tj = types[j];
                        const vi = polygon.vertices[i], vj = polygon.vertices[j];
                        if (ti !== BACK) f.push(vi);
                        if (ti !== FRONT) b.push(vi);
                        if ((ti | tj) === SPANNING) {
                            const t = (this.w - vDot(this.normal, vi)) / vDot(this.normal, vSub(vj, vi));
                            const v = vAdd(vi, vScale(vSub(vj, vi), t));
                            f.push(v); b.push({ ...v });
                        }
                    }
                    if (f.length >= 3) front.push(new CSGPolygon(f, polygon.matId));
                    if (b.length >= 3) back.push(new CSGPolygon(b, polygon.matId));
                    break;
                }
            }
        }
    }

    class CSGPolygon {
        constructor(vertices, matId = 0) {
            this.vertices = vertices.map(v => ({ x: v.x, y: v.y, z: v.z }));
            this.matId = matId;
            this.plane = CSGPlane.fromPoints(this.vertices[0], this.vertices[1], this.vertices[2]);
        }
        clone() { return new CSGPolygon(this.vertices, this.matId); }
        flip() {
            this.vertices.reverse();
            this.plane.flip();
        }
    }

    class CSGNode {
        constructor(polygons) {
            this.plane = null;
            this.front = null;
            this.back = null;
            this.polygons = [];
            if (polygons && polygons.length) this.build(polygons);
        }
        clone() {
            const node = new CSGNode();
            node.plane = this.plane && this.plane.clone();
            node.front = this.front && this.front.clone();
            node.back = this.back && this.back.clone();
            node.polygons = this.polygons.map(p => p.clone());
            return node;
        }
        invert() {
            for (const p of this.polygons) p.flip();
            if (this.plane) this.plane.flip();
            if (this.front) this.front.invert();
            if (this.back) this.back.invert();
            const tmp = this.front; this.front = this.back; this.back = tmp;
        }
        clipPolygons(polygons) {
            if (!this.plane) return polygons.slice();
            let front = [], back = [];
            for (const p of polygons) {
                this.plane.splitPolygon(p, front, back, front, back);
            }
            if (this.front) front = this.front.clipPolygons(front);
            if (this.back) back = this.back.clipPolygons(back);
            else back = [];
            return front.concat(back);
        }
        clipTo(bsp) {
            this.polygons = bsp.clipPolygons(this.polygons);
            if (this.front) this.front.clipTo(bsp);
            if (this.back) this.back.clipTo(bsp);
        }
        allPolygons() {
            let polys = this.polygons.slice();
            if (this.front) polys = polys.concat(this.front.allPolygons());
            if (this.back) polys = polys.concat(this.back.allPolygons());
            return polys;
        }
        build(polygons) {
            if (!polygons.length) return;
            if (!this.plane) this.plane = polygons[0].plane.clone();
            const front = [], back = [];
            for (const p of polygons) {
                this.plane.splitPolygon(p, this.polygons, this.polygons, front, back);
            }
            if (front.length) {
                if (!this.front) this.front = new CSGNode();
                this.front.build(front);
            }
            if (back.length) {
                if (!this.back) this.back = new CSGNode();
                this.back.build(back);
            }
        }
    }

    function topoToCSGPolys(mesh) {
        const polys = [];
        for (const f of mesh.faces) {
            if (f.vertIds.length < 3) continue;
            // Triangulate to avoid non-planar BSP issues
            const v0 = mesh.getVertex(f.vertIds[0]);
            for (let i = 1; i < f.vertIds.length - 1; i++) {
                const v1 = mesh.getVertex(f.vertIds[i]);
                const v2 = mesh.getVertex(f.vertIds[i + 1]);
                if (!v0 || !v1 || !v2) continue;
                const p = new CSGPolygon([v0, v1, v2], f.matId || 0);
                if (Math.hypot(p.plane.normal.x, p.plane.normal.y, p.plane.normal.z) > 0.5) {
                    polys.push(p);
                }
            }
        }
        return polys;
    }

    function csgPolysToTopo(polys, name = 'BooleanMesh') {
        const mesh = new TopoMesh(name);
        const vCache = new Map();
        const getV = (pt) => {
            const k = `${Math.round(pt.x * 1e4)}_${Math.round(pt.y * 1e4)}_${Math.round(pt.z * 1e4)}`;
            if (vCache.has(k)) return vCache.get(k);
            const id = mesh.addVertex(pt.x, pt.y, pt.z).id;
            vCache.set(k, id);
            return id;
        };
        for (const p of polys) {
            const vids = p.vertices.map(getV);
            mesh.addFace(vids, null, p.matId || 0, false);
        }
        return mesh;
    }

    function csgBoolean(meshA, meshB, op = 'difference') {
        const a = new CSGNode(topoToCSGPolys(meshA));
        const b = new CSGNode(topoToCSGPolys(meshB));
        if (op === 'union') {
            a.clipTo(b);
            b.clipTo(a);
            b.invert();
            b.clipTo(a);
            b.invert();
            a.build(b.allPolygons());
            return csgPolysToTopo(a.allPolygons(), `${meshA.name}_Union`);
        } else if (op === 'difference') {
            a.invert();
            a.clipTo(b);
            b.clipTo(a);
            b.invert();
            b.clipTo(a);
            b.invert();
            a.build(b.allPolygons());
            a.invert();
            return csgPolysToTopo(a.allPolygons(), `${meshA.name}_Diff`);
        } else if (op === 'intersection') {
            a.invert();
            b.clipTo(a);
            b.invert();
            a.clipTo(b);
            b.clipTo(a);
            a.build(b.allPolygons());
            a.invert();
            return csgPolysToTopo(a.allPolygons(), `${meshA.name}_Intersect`);
        } else if (op === 'slice') {
            const diff = csgBoolean(meshA, meshB, 'difference');
            const inter = csgBoolean(meshA, meshB, 'intersection');
            return TopoOps.combineMeshes([diff, inter], `${meshA.name}_Sliced`);
        }
        return meshA.clone();
    }

    // ==================== 4. CATMULL-CLARK SUBDIVISION & CLEANUP ====================
    function catmullClarkSubdivide(mesh, levels = 1) {
        let cur = mesh.clone();
        const lv = Math.max(1, Math.min(3, Math.round(levels)));
        for (let step = 0; step < lv; step++) {
            const next = new TopoMesh(cur.name);
            const adj = cur.buildAdjacency();

            // Face points
            const facePtIds = new Map();
            for (const f of cur.faces) {
                const c = cur.computeFaceCenter(f);
                facePtIds.set(f.id, next.addVertex(c.x, c.y, c.z).id);
            }

            // Edge points
            const edgePtIds = new Map();
            for (const [ek, edge] of adj.edges.entries()) {
                const va = cur.getVertex(edge.vA);
                const vb = cur.getVertex(edge.vB);
                const crease = cur.getEdgeCrease(edge.vA, edge.vB);
                if (edge.faceIds.length === 2 && crease < 0.8) {
                    const fc0 = cur.computeFaceCenter(cur.getFace(edge.faceIds[0]));
                    const fc1 = cur.computeFaceCenter(cur.getFace(edge.faceIds[1]));
                    const mx = (va.x + vb.x) * 0.5, my = (va.y + vb.y) * 0.5, mz = (va.z + vb.z) * 0.5;
                    const sx = (va.x + vb.x + fc0.x + fc1.x) * 0.25;
                    const sy = (va.y + vb.y + fc0.y + fc1.y) * 0.25;
                    const sz = (va.z + vb.z + fc0.z + fc1.z) * 0.25;
                    edgePtIds.set(ek, next.addVertex(
                        sx * (1 - crease) + mx * crease,
                        sy * (1 - crease) + my * crease,
                        sz * (1 - crease) + mz * crease
                    ).id);
                } else {
                    edgePtIds.set(ek, next.addVertex((va.x + vb.x) * 0.5, (va.y + vb.y) * 0.5, (va.z + vb.z) * 0.5).id);
                }
            }

            // Updated original vertex points
            const newOrigIds = new Map();
            for (const v of cur.vertices) {
                const incFaces = Array.from(adj.vertToFaces.get(v.id) || []);
                const incEdges = Array.from(adj.vertToEdges.get(v.id) || []);
                const boundaryEdges = incEdges.filter(ek => (adj.edges.get(ek) || {}).faceIds?.length === 1);
                const sharpCreases = incEdges.filter(ek => {
                    const e = adj.edges.get(ek);
                    return e && cur.getEdgeCrease(e.vA, e.vB) >= 0.8;
                });

                if (boundaryEdges.length >= 2 || sharpCreases.length >= 2) {
                    newOrigIds.set(v.id, next.addVertex(v.x, v.y, v.z, v.crease).id);
                } else if (incFaces.length > 0 && incEdges.length > 0) {
                    const n = incFaces.length;
                    let fx = 0, fy = 0, fz = 0;
                    for (const fid of incFaces) {
                        const fc = cur.computeFaceCenter(cur.getFace(fid));
                        fx += fc.x; fy += fc.y; fz += fc.z;
                    }
                    fx /= n; fy /= n; fz /= n;

                    let rx = 0, ry = 0, rz = 0;
                    for (const ek of incEdges) {
                        const e = adj.edges.get(ek);
                        const va = cur.getVertex(e.vA), vb = cur.getVertex(e.vB);
                        rx += (va.x + vb.x) * 0.5;
                        ry += (va.y + vb.y) * 0.5;
                        rz += (va.z + vb.z) * 0.5;
                    }
                    rx /= incEdges.length; ry /= incEdges.length; rz /= incEdges.length;

                    const px = (fx + 2 * rx + (n - 3) * v.x) / n;
                    const py = (fy + 2 * ry + (n - 3) * v.y) / n;
                    const pz = (fz + 2 * rz + (n - 3) * v.z) / n;
                    newOrigIds.set(v.id, next.addVertex(px, py, pz, v.crease).id);
                } else {
                    newOrigIds.set(v.id, next.addVertex(v.x, v.y, v.z, v.crease).id);
                }
            }

            // Build subdivided quad faces
            for (const f of cur.faces) {
                const n = f.vertIds.length;
                const fp = facePtIds.get(f.id);
                for (let i = 0; i < n; i++) {
                    const vPrev = f.vertIds[(i - 1 + n) % n];
                    const vCurr = f.vertIds[i];
                    const vNext = f.vertIds[(i + 1) % n];
                    const ePrev = edgePtIds.get(TopoMesh.edgeKey(vPrev, vCurr));
                    const eNext = edgePtIds.get(TopoMesh.edgeKey(vCurr, vNext));
                    const vo = newOrigIds.get(vCurr);
                    next.addFace([vo, eNext, fp, ePrev], null, f.matId, true);
                }
            }
            cur = next;
        }
        return cur;
    }

    function cleanupMesh(mesh) {
        TopoOps.mergeByDistance(mesh, 1e-4);
        for (let i = mesh.faces.length - 1; i >= 0; i--) {
            const f = mesh.faces[i];
            if (f.vertIds.length < 3 || mesh.computeFaceArea(f) < 1e-7) {
                mesh.removeFace(f.id);
            }
        }
        const adj = mesh.buildAdjacency();
        for (const v of mesh.vertices.slice()) {
            const fs = adj.vertToFaces.get(v.id);
            if (!fs || fs.size === 0) mesh.removeVertex(v.id);
        }
        return mesh;
    }

    function quadDrawAddQuad(mesh, p1, p2, p3, p4, snapDist = 0.15) {
        const findOrAdd = (pt) => {
            for (const v of mesh.vertices) {
                if (Math.hypot(v.x - pt.x, v.y - pt.y, v.z - pt.z) <= snapDist) return v.id;
            }
            return mesh.addVertex(pt.x, pt.y, pt.z).id;
        };
        const ids = [findOrAdd(p1), findOrAdd(p2), findOrAdd(p3), findOrAdd(p4)];
        return mesh.addFace(ids);
    }

    // ==================== 5. NON-DESTRUCTIVE DEFORMERS ====================
    function applyDeformer(mesh, def = {}) {
        const type = def.type || 'bend';
        const strength = Number(def.strength !== undefined ? def.strength : 1.0);
        const axis = def.axis || 'y';
        const bbox = mesh.computeBoundingBox();
        const h = Math.max(0.01, bbox.size[axis]);
        const minV = bbox.min[axis];

        for (const v of mesh.vertices) {
            const t = (v[axis] - minV) / h; // 0..1 along axis
            if (type === 'bend') {
                const angle = strength * (t - 0.5);
                const c = Math.cos(angle), s = Math.sin(angle);
                if (axis === 'y') {
                    const nx = v.x * c - (v.y - bbox.center.y) * s;
                    const ny = v.x * s + (v.y - bbox.center.y) * c + bbox.center.y;
                    v.x = nx; v.y = ny;
                } else {
                    const ny = v.y * c - (v.x - bbox.center.x) * s;
                    const nx = v.y * s + (v.x - bbox.center.x) * c + bbox.center.x;
                    v.x = nx; v.y = ny;
                }
            } else if (type === 'twist') {
                const ang = strength * t;
                const c = Math.cos(ang), s = Math.sin(ang);
                if (axis === 'y') {
                    const nx = v.x * c - v.z * s;
                    const nz = v.x * s + v.z * c;
                    v.x = nx; v.z = nz;
                } else if (axis === 'x') {
                    const ny = v.y * c - v.z * s;
                    const nz = v.y * s + v.z * c;
                    v.y = ny; v.z = nz;
                } else {
                    const nx = v.x * c - v.y * s;
                    const ny = v.x * s + v.y * c;
                    v.x = nx; v.y = ny;
                }
            } else if (type === 'flare') {
                const scale = 1 + strength * (t - 0.5);
                if (axis !== 'x') v.x *= scale;
                if (axis !== 'y') v.y *= scale;
                if (axis !== 'z') v.z *= scale;
            } else if (type === 'sine') {
                const freq = Number(def.frequency || 2.0);
                const wave = Math.sin(t * Math.PI * freq) * strength;
                v.x += wave;
            } else if (type === 'squash') {
                const sq = 1 + strength * 0.5;
                const rad = 1 / Math.sqrt(Math.max(0.2, sq));
                v[axis] = bbox.center[axis] + (v[axis] - bbox.center[axis]) * sq;
                if (axis !== 'x') v.x *= rad;
                if (axis !== 'y') v.y *= rad;
                if (axis !== 'z') v.z *= rad;
            } else if (type === 'sculpt' || type === 'cluster') {
                const center = def.center || bbox.center;
                const radius = Number(def.radius || 2.0);
                const d = Math.hypot(v.x - center.x, v.y - center.y, v.z - center.z);
                if (d < radius) {
                    const w = Math.pow(1 - d / radius, 2);
                    const dir = def.dir || { x: 0, y: 1, z: 0 };
                    v.x += dir.x * strength * w;
                    v.y += dir.y * strength * w;
                    v.z += dir.z * strength * w;
                }
            }
        }
        mesh._invalidate();
        return mesh;
    }

    return {
        CurveObject,
        loftCurves,
        extrudeCurve,
        revolveCurve,
        planarFromCurve,
        sweepMesh,
        csgUnion: (a, b) => csgBoolean(a, b, 'union'),
        csgDifference: (a, b) => csgBoolean(a, b, 'difference'),
        csgIntersection: (a, b) => csgBoolean(a, b, 'intersection'),
        csgSlice: (a, b) => csgBoolean(a, b, 'slice'),
        catmullClarkSubdivide,
        cleanupMesh,
        quadDrawAddQuad,
        applyDeformer
    };
}));
