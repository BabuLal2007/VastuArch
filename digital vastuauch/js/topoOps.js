/**
 * ============================================================================
 * topoOps.js - Polygon Edit Mesh & Component Operations (Stages 2 & 3)
 * ============================================================================
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        const TopoMesh = require('./topoMesh.js');
        module.exports = factory(TopoMesh);
    } else {
        root.TopoOps = factory(root.TopoMesh);
    }
}(typeof self !== 'undefined' ? self : this, function (TopoMesh) {
    'use strict';

    const edgeKey = TopoMesh.edgeKey;
    const parseEdgeKey = TopoMesh.parseEdgeKey;

    function extrudeFaces(mesh, faceIds, opts = {}) {
        const distance = opts.distance !== undefined ? Number(opts.distance) : 0.5;
        const offset = opts.offset !== undefined ? Number(opts.offset) : 0;
        const individual = !!opts.individual;
        const selectedSet = new Set(faceIds.filter(id => mesh.getFace(id)));
        if (selectedSet.size === 0) return { newFaceIds: [], createdVertIds: [] };

        const newFaceIds = [];
        const createdVertIds = [];

        if (individual) {
            for (const fid of Array.from(selectedSet)) {
                const f = mesh.getFace(fid);
                if (!f) continue;
                const n = mesh.computeFaceNormal(f);
                const center = mesh.computeFaceCenter(f);
                const origVerts = f.vertIds.slice();
                const origUvs = f.uvs ? f.uvs.map(u => u.slice()) : [];
                const matId = f.matId || 0;
                const smooth = f.smooth;
                mesh.removeFace(fid);

                const newVerts = origVerts.map(vid => {
                    const v = mesh.getVertex(vid);
                    let nx = v.x + n.x * distance;
                    let ny = v.y + n.y * distance;
                    let nz = v.z + n.z * distance;
                    if (offset !== 0) {
                        const dx = v.x - center.x, dy = v.y - center.y, dz = v.z - center.z;
                        const len = Math.hypot(dx, dy, dz) || 1;
                        nx += (dx / len) * offset;
                        ny += (dy / len) * offset;
                        nz += (dz / len) * offset;
                    }
                    const nv = mesh.addVertex(nx, ny, nz);
                    createdVertIds.push(nv.id);
                    return nv.id;
                });

                const cap = mesh.addFace(newVerts, origUvs, matId, smooth);
                if (cap) newFaceIds.push(cap.id);

                for (let i = 0; i < origVerts.length; i++) {
                    const next = (i + 1) % origVerts.length;
                    mesh.addFace([origVerts[i], origVerts[next], newVerts[next], newVerts[i]], null, matId, false);
                }
            }
            return { newFaceIds, createdVertIds };
        }

        // Group extrusion: find boundary edges (edges belonging to 1 selected face)
        const dirEdgeCounts = new Map();
        const faceNormals = [];
        let avgN = { x: 0, y: 0, z: 0 };
        const regionVerts = new Set();

        for (const fid of selectedSet) {
            const f = mesh.getFace(fid);
            const fn = mesh.computeFaceNormal(f);
            faceNormals.push(fn);
            avgN.x += fn.x; avgN.y += fn.y; avgN.z += fn.z;
            for (let i = 0; i < f.vertIds.length; i++) {
                const a = f.vertIds[i];
                const b = f.vertIds[(i + 1) % f.vertIds.length];
                regionVerts.add(a);
                const k = edgeKey(a, b);
                if (!dirEdgeCounts.has(k)) dirEdgeCounts.set(k, []);
                dirEdgeCounts.get(k).push({ a, b, faceId: fid });
            }
        }
        const nLen = Math.hypot(avgN.x, avgN.y, avgN.z) || 1;
        avgN = { x: avgN.x / nLen, y: avgN.y / nLen, z: avgN.z / nLen };

        // Compute per-vertex normal inside selected region
        const vertNormalMap = new Map();
        for (const vid of regionVerts) vertNormalMap.set(vid, { x: 0, y: 0, z: 0 });
        for (const fid of selectedSet) {
            const f = mesh.getFace(fid);
            const fn = mesh.computeFaceNormal(f);
            for (const vid of f.vertIds) {
                const acc = vertNormalMap.get(vid);
                acc.x += fn.x; acc.y += fn.y; acc.z += fn.z;
            }
        }

        // Duplicate region vertices
        const oldToNew = new Map();
        let rx = 0, ry = 0, rz = 0, rc = 0;
        for (const vid of regionVerts) {
            const v = mesh.getVertex(vid);
            rx += v.x; ry += v.y; rz += v.z; rc++;
        }
        const rCenter = { x: rx / (rc || 1), y: ry / (rc || 1), z: rz / (rc || 1) };

        for (const vid of regionVerts) {
            const v = mesh.getVertex(vid);
            const vn = vertNormalMap.get(vid);
            const vl = Math.hypot(vn.x, vn.y, vn.z) || 1;
            const nxDir = vn.x / vl, nyDir = vn.y / vl, nzDir = vn.z / vl;
            let px = v.x + nxDir * distance;
            let py = v.y + nyDir * distance;
            let pz = v.z + nzDir * distance;
            if (offset !== 0) {
                const dx = v.x - rCenter.x, dy = v.y - rCenter.y, dz = v.z - rCenter.z;
                const dl = Math.hypot(dx, dy, dz) || 1;
                px += (dx / dl) * offset;
                py += (dy / dl) * offset;
                pz += (dz / dl) * offset;
            }
            const nv = mesh.addVertex(px, py, pz);
            oldToNew.set(vid, nv.id);
            createdVertIds.push(nv.id);
        }

        // Replace selected faces with new cap faces
        const oldFaces = Array.from(selectedSet).map(fid => {
            const f = mesh.getFace(fid);
            return { vertIds: f.vertIds.slice(), uvs: f.uvs ? f.uvs.map(u => u.slice()) : [], matId: f.matId || 0, smooth: f.smooth };
        });
        for (const fid of selectedSet) mesh.removeFace(fid);

        for (const oface of oldFaces) {
            const capVerts = oface.vertIds.map(vid => oldToNew.get(vid));
            const cap = mesh.addFace(capVerts, oface.uvs, oface.matId, oface.smooth);
            if (cap) newFaceIds.push(cap.id);
        }

        // Add side walls for boundary edges of the selected region
        for (const [, list] of dirEdgeCounts.entries()) {
            if (list.length === 1) {
                const { a, b } = list[0];
                const na = oldToNew.get(a);
                const nb = oldToNew.get(b);
                mesh.addFace([a, b, nb, na], null, 0, false);
            }
        }

        // Clean up any old region vertices that are no longer referenced by any face
        const adj = mesh.buildAdjacency();
        for (const vid of regionVerts) {
            const fset = adj.vertToFaces.get(vid);
            if (!fset || fset.size === 0) mesh.removeVertex(vid);
        }

        return { newFaceIds, createdVertIds };
    }

    function insetFaces(mesh, faceIds, opts = {}) {
        const inset = Math.max(0.01, Math.min(0.95, Number(opts.inset ?? 0.2)));
        const newFaceIds = [];
        for (const fid of faceIds.slice()) {
            const f = mesh.getFace(fid);
            if (!f) continue;
            const c = mesh.computeFaceCenter(f);
            const origVerts = f.vertIds.slice();
            const matId = f.matId || 0;
            const smooth = f.smooth;
            mesh.removeFace(fid);

            const innerVerts = origVerts.map(vid => {
                const v = mesh.getVertex(vid);
                return mesh.addVertex(
                    v.x + (c.x - v.x) * inset,
                    v.y + (c.y - v.y) * inset,
                    v.z + (c.z - v.z) * inset
                ).id;
            });

            const centerFace = mesh.addFace(innerVerts, null, matId, smooth);
            if (centerFace) newFaceIds.push(centerFace.id);

            for (let i = 0; i < origVerts.length; i++) {
                const next = (i + 1) % origVerts.length;
                mesh.addFace([origVerts[i], origVerts[next], innerVerts[next], innerVerts[i]], null, matId, false);
            }
        }
        return { newFaceIds };
    }

    function extrudeEdges(mesh, edgeKeys, opts = {}) {
        const distance = opts.distance !== undefined ? Number(opts.distance) : 0.5;
        const dir = opts.direction || { x: 0, y: 1, z: 0 };
        const dl = Math.hypot(dir.x, dir.y, dir.z) || 1;
        const dx = (dir.x / dl) * distance;
        const dy = (dir.y / dl) * distance;
        const dz = (dir.z / dl) * distance;

        const oldToNew = new Map();
        const createdFaces = [];
        for (const k of edgeKeys) {
            const [a, b] = parseEdgeKey(k);
            const va = mesh.getVertex(a);
            const vb = mesh.getVertex(b);
            if (!va || !vb) continue;
            if (!oldToNew.has(a)) oldToNew.set(a, mesh.addVertex(va.x + dx, va.y + dy, va.z + dz).id);
            if (!oldToNew.has(b)) oldToNew.set(b, mesh.addVertex(vb.x + dx, vb.y + dy, vb.z + dz).id);
            const na = oldToNew.get(a);
            const nb = oldToNew.get(b);
            const nf = mesh.addFace([a, b, nb, na]);
            if (nf) createdFaces.push(nf.id);
        }
        return { newFaceIds: createdFaces, createdVertIds: Array.from(oldToNew.values()) };
    }

    function pokeFaces(mesh, faceIds) {
        const newFaceIds = [];
        for (const fid of faceIds.slice()) {
            const f = mesh.getFace(fid);
            if (!f || f.vertIds.length < 3) continue;
            const c = mesh.computeFaceCenter(f);
            const origVerts = f.vertIds.slice();
            const matId = f.matId || 0;
            const smooth = f.smooth;
            mesh.removeFace(fid);
            const cv = mesh.addVertex(c.x, c.y, c.z).id;
            for (let i = 0; i < origVerts.length; i++) {
                const next = (i + 1) % origVerts.length;
                const nf = mesh.addFace([origVerts[i], origVerts[next], cv], null, matId, smooth);
                if (nf) newFaceIds.push(nf.id);
            }
        }
        return { newFaceIds };
    }

    function connectFaceVertices(mesh, faceId, vA, vB) {
        const f = mesh.getFace(faceId);
        if (!f) return null;
        const idxA = f.vertIds.indexOf(vA);
        const idxB = f.vertIds.indexOf(vB);
        if (idxA === -1 || idxB === -1 || idxA === idxB) return null;
        const n = f.vertIds.length;
        if ((idxA + 1) % n === idxB || (idxB + 1) % n === idxA) return null; // already adjacent

        const loop1 = [];
        let cur = idxA;
        while (true) {
            loop1.push(f.vertIds[cur]);
            if (cur === idxB) break;
            cur = (cur + 1) % n;
        }
        const loop2 = [];
        cur = idxB;
        while (true) {
            loop2.push(f.vertIds[cur]);
            if (cur === idxA) break;
            cur = (cur + 1) % n;
        }

        const matId = f.matId || 0;
        const smooth = f.smooth;
        mesh.removeFace(faceId);
        const f1 = mesh.addFace(loop1, null, matId, smooth);
        const f2 = mesh.addFace(loop2, null, matId, smooth);
        return { newFaceIds: [f1 && f1.id, f2 && f2.id].filter(Boolean) };
    }

    function splitEdgeInMesh(mesh, vA, vB, t = 0.5) {
        const va = mesh.getVertex(vA);
        const vb = mesh.getVertex(vB);
        if (!va || !vb) return null;
        const newV = mesh.addVertex(
            va.x + (vb.x - va.x) * t,
            va.y + (vb.y - va.y) * t,
            va.z + (vb.z - va.z) * t
        );
        const adj = mesh.buildAdjacency();
        const e = adj.edges.get(edgeKey(vA, vB));
        if (e) {
            for (const fid of e.faceIds.slice()) {
                const f = mesh.getFace(fid);
                if (!f) continue;
                const n = f.vertIds.length;
                for (let i = 0; i < n; i++) {
                    const c = f.vertIds[i];
                    const nx = f.vertIds[(i + 1) % n];
                    if ((c === vA && nx === vB) || (c === vB && nx === vA)) {
                        f.vertIds.splice(i + 1, 0, newV.id);
                        if (f.uvs && f.uvs.length === n) {
                            const u0 = f.uvs[i], u1 = f.uvs[(i + 1) % n];
                            f.uvs.splice(i + 1, 0, [u0[0] + (u1[0] - u0[0]) * t, u0[1] + (u1[1] - u0[1]) * t]);
                        }
                        break;
                    }
                }
            }
            mesh._invalidate();
        }
        return newV;
    }

    function multiCutFace(mesh, faceId, e1Key, t1, e2Key, t2) {
        const f = mesh.getFace(faceId);
        if (!f) return null;
        const [a1, b1] = parseEdgeKey(e1Key);
        const [a2, b2] = parseEdgeKey(e2Key);
        const nv1 = splitEdgeInMesh(mesh, a1, b1, t1);
        const nv2 = splitEdgeInMesh(mesh, a2, b2, t2);
        if (!nv1 || !nv2) return null;
        return connectFaceVertices(mesh, faceId, nv1.id, nv2.id);
    }

    function selectEdgeRing(mesh, startEdgeKey) {
        const adj = mesh.buildAdjacency();
        if (!adj.edges.has(startEdgeKey)) return [];
        const visited = new Set([startEdgeKey]);
        const queue = [startEdgeKey];

        while (queue.length > 0) {
            const curKey = queue.shift();
            const edge = adj.edges.get(curKey);
            if (!edge) continue;
            for (const fid of edge.faceIds) {
                const f = mesh.getFace(fid);
                if (!f || f.vertIds.length !== 4) continue; // edge ring defined cleanly on quads
                const n = 4;
                for (let i = 0; i < n; i++) {
                    const a = f.vertIds[i];
                    const b = f.vertIds[(i + 1) % n];
                    if (edgeKey(a, b) === curKey) {
                        const oppA = f.vertIds[(i + 2) % n];
                        const oppB = f.vertIds[(i + 3) % n];
                        const oppKey = edgeKey(oppA, oppB);
                        if (!visited.has(oppKey)) {
                            visited.add(oppKey);
                            queue.push(oppKey);
                        }
                        break;
                    }
                }
            }
        }
        return Array.from(visited);
    }

    function selectEdgeLoop(mesh, startEdgeKey) {
        const adj = mesh.buildAdjacency();
        if (!adj.edges.has(startEdgeKey)) return [];
        const visited = new Set([startEdgeKey]);
        const [sA, sB] = parseEdgeKey(startEdgeKey);

        function walk(prevV, curV) {
            let p = prevV, c = curV;
            for (let step = 0; step < 500; step++) {
                const incEdges = adj.vertToEdges.get(c);
                if (!incEdges || incEdges.size !== 4) break; // valence-4 quad vertex rule
                const prevFaces = new Set((adj.edges.get(edgeKey(p, c)) || {}).faceIds || []);
                let nextV = null;
                for (const ek of incEdges) {
                    if (visited.has(ek)) continue;
                    const e = adj.edges.get(ek);
                    if (!e) continue;
                    const sharesFace = e.faceIds.some(fid => prevFaces.has(fid));
                    if (!sharesFace) {
                        nextV = e.vA === c ? e.vB : e.vA;
                        visited.add(ek);
                        break;
                    }
                }
                if (nextV == null) break;
                p = c; c = nextV;
            }
        }
        walk(sA, sB);
        walk(sB, sA);
        return Array.from(visited);
    }

    function insertEdgeLoop(mesh, startEdgeKey, t = 0.5) {
        const ring = selectEdgeRing(mesh, startEdgeKey);
        if (ring.length === 0) return { newEdgeKeys: [] };

        // Gather quad faces touched by ring BEFORE splitting
        const adj = mesh.buildAdjacency();
        const touchedQuads = new Set();
        for (const ek of ring) {
            const e = adj.edges.get(ek);
            if (e) e.faceIds.forEach(fid => {
                const f = mesh.getFace(fid);
                if (f && f.vertIds.length === 4) touchedQuads.add(fid);
            });
        }

        const edgeToMidVert = new Map();
        for (const ek of ring) {
            const [a, b] = parseEdgeKey(ek);
            const nv = splitEdgeInMesh(mesh, a, b, t);
            if (nv) edgeToMidVert.set(ek, nv.id);
        }

        const newEdgeKeys = [];
        for (const fid of touchedQuads) {
            const f = mesh.getFace(fid);
            if (!f) continue;
            // Find the two newly inserted vertices in this face
            const inserted = f.vertIds.filter(vid => {
                for (const mv of edgeToMidVert.values()) if (mv === vid) return true;
                return false;
            });
            if (inserted.length === 2) {
                connectFaceVertices(mesh, fid, inserted[0], inserted[1]);
                newEdgeKeys.push(edgeKey(inserted[0], inserted[1]));
            }
        }

        return { newEdgeKeys };
    }

    function bevelEdges(mesh, edgeKeys, opts = {}) {
        const width = Math.max(0.01, Number(opts.width ?? 0.2));
        const segments = Math.max(1, Math.min(4, Math.round(opts.segments ?? 1)));
        const adj = mesh.buildAdjacency();
        const targetEdges = edgeKeys.filter(k => adj.edges.has(k));
        if (targetEdges.length === 0) return { newFaceIds: [] };

        const bevelFaces = [];
        for (const ek of targetEdges) {
            const e = mesh.buildAdjacency ? mesh.buildAdjacency().edges.get(ek) : adj.edges.get(ek);
            if (!e || e.faceIds.length < 1) continue;
            const va = mesh.getVertex(e.vA);
            const vb = mesh.getVertex(e.vB);
            if (!va || !vb) continue;

            // Compute two offset vertices on each adjacent face by inset along perpendicular face vector
            const stripVerts = [];
            for (const fid of e.faceIds.slice(0, 2)) {
                const f = mesh.getFace(fid);
                if (!f) continue;
                const c = mesh.computeFaceCenter(f);
                const dirA = { x: c.x - va.x, y: c.y - va.y, z: c.z - va.z };
                const lenA = Math.hypot(dirA.x, dirA.y, dirA.z) || 1;
                const dirB = { x: c.x - vb.x, y: c.y - vb.y, z: c.z - vb.z };
                const lenB = Math.hypot(dirB.x, dirB.y, dirB.z) || 1;

                const offA = mesh.addVertex(va.x + (dirA.x / lenA) * width, va.y + (dirA.y / lenA) * width, va.z + (dirA.z / lenA) * width).id;
                const offB = mesh.addVertex(vb.x + (dirB.x / lenB) * width, vb.y + (dirB.y / lenB) * width, vb.z + (dirB.z / lenB) * width).id;

                // Update face to use offA / offB instead of e.vA / e.vB
                f.vertIds = f.vertIds.map(vid => (vid === e.vA ? offA : vid === e.vB ? offB : vid));
                stripVerts.push({ offA, offB, faceId: fid });
            }

            if (stripVerts.length === 2) {
                const s0 = stripVerts[0], s1 = stripVerts[1];
                if (segments === 1) {
                    const bf = mesh.addFace([s0.offA, s0.offB, s1.offB, s1.offA]);
                    if (bf) bevelFaces.push(bf.id);
                } else {
                    let prevA = s0.offA, prevB = s0.offB;
                    const v0a = mesh.getVertex(s0.offA), v0b = mesh.getVertex(s0.offB);
                    const v1a = mesh.getVertex(s1.offA), v1b = mesh.getVertex(s1.offB);
                    for (let s = 1; s <= segments; s++) {
                        let curA, curB;
                        if (s === segments) {
                            curA = s1.offA; curB = s1.offB;
                        } else {
                            const t = s / segments;
                            curA = mesh.addVertex(v0a.x + (v1a.x - v0a.x) * t, v0a.y + (v1a.y - v0a.y) * t, v0a.z + (v1a.z - v0a.z) * t).id;
                            curB = mesh.addVertex(v0b.x + (v1b.x - v0b.x) * t, v0b.y + (v1b.y - v0b.y) * t, v0b.z + (v1b.z - v0b.z) * t).id;
                        }
                        const bf = mesh.addFace([prevA, prevB, curB, curA]);
                        if (bf) bevelFaces.push(bf.id);
                        prevA = curA; prevB = curB;
                    }
                }
                // Fill triangular end caps at va and vb if corner faces exist
                mesh.removeVertex(e.vA);
                mesh.removeVertex(e.vB);
            }
            mesh._invalidate();
        }
        return { newFaceIds: bevelFaces };
    }

    function mergeVertices(mesh, vertIds, mode = 'center') {
        const valid = vertIds.filter(id => mesh.getVertex(id));
        if (valid.length < 2) return null;

        let tx = 0, ty = 0, tz = 0;
        if (mode === 'first') {
            const v0 = mesh.getVertex(valid[0]);
            tx = v0.x; ty = v0.y; tz = v0.z;
        } else {
            for (const id of valid) {
                const v = mesh.getVertex(id);
                tx += v.x; ty += v.y; tz += v.z;
            }
            tx /= valid.length; ty /= valid.length; tz /= valid.length;
        }

        const keepId = valid[0];
        const keepV = mesh.getVertex(keepId);
        keepV.x = tx; keepV.y = ty; keepV.z = tz;
        const mergeSet = new Set(valid.slice(1));

        for (let i = mesh.faces.length - 1; i >= 0; i--) {
            const f = mesh.faces[i];
            const mapped = [];
            for (const vid of f.vertIds) {
                const nv = mergeSet.has(vid) ? keepId : vid;
                if (mapped[mapped.length - 1] !== nv) mapped.push(nv);
            }
            if (mapped.length > 1 && mapped[0] === mapped[mapped.length - 1]) mapped.pop();
            if (mapped.length < 3) {
                mesh._faceMap.delete(f.id);
                mesh.faces.splice(i, 1);
            } else {
                f.vertIds = mapped;
            }
        }

        for (const id of mergeSet) {
            const idx = mesh.vertices.findIndex(v => v.id === id);
            if (idx !== -1) mesh.vertices.splice(idx, 1);
            mesh._vertMap.delete(id);
        }
        mesh._invalidate();
        return keepId;
    }

    function targetWeld(mesh, srcVertId, dstVertId) {
        if (srcVertId === dstVertId) return null;
        return mergeVertices(mesh, [dstVertId, srcVertId], 'first');
    }

    function mergeByDistance(mesh, threshold = 1e-3) {
        const buckets = new Map();
        const inv = 1 / Math.max(1e-6, threshold);
        for (const v of mesh.vertices) {
            const k = `${Math.round(v.x * inv)}_${Math.round(v.y * inv)}_${Math.round(v.z * inv)}`;
            if (!buckets.has(k)) buckets.set(k, []);
            buckets.get(k).push(v.id);
        }
        let mergedCount = 0;
        for (const group of buckets.values()) {
            if (group.length > 1) {
                mergeVertices(mesh, group, 'center');
                mergedCount += group.length - 1;
            }
        }
        return mergedCount;
    }

    function collapseEdges(mesh, edgeKeys) {
        let count = 0;
        for (const ek of edgeKeys) {
            const [a, b] = parseEdgeKey(ek);
            if (mesh.getVertex(a) && mesh.getVertex(b)) {
                mergeVertices(mesh, [a, b], 'center');
                count++;
            }
        }
        return count;
    }

    function fillHole(mesh, startEdgeKey) {
        const adj = mesh.buildAdjacency();
        const startEdge = adj.edges.get(startEdgeKey);
        if (!startEdge || startEdge.faceIds.length !== 1) return null;

        // Trace boundary edges
        const boundaryVertNext = new Map();
        for (const e of adj.edges.values()) {
            if (e.faceIds.length === 1) {
                const dp = e.directedPairs[0];
                // Hole face runs in opposite direction: from dp.to -> dp.from
                boundaryVertNext.set(dp.to, dp.from);
            }
        }

        const dp0 = startEdge.directedPairs[0];
        const loop = [dp0.to];
        let cur = boundaryVertNext.get(dp0.to);
        let guard = 0;
        while (cur != null && cur !== loop[0] && guard < 1000) {
            loop.push(cur);
            cur = boundaryVertNext.get(cur);
            guard++;
        }
        if (loop.length < 3 || cur !== loop[0]) return null;
        return mesh.addFace(loop);
    }

    function bridgeEdgeLoops(mesh, loopA, loopB, opts = {}) {
        const divisions = Math.max(1, Math.min(16, Math.round(opts.divisions ?? 1)));
        if (!Array.isArray(loopA) || !Array.isArray(loopB) || loopA.length < 2 || loopB.length < 2) return { newFaceIds: [] };
        const n = Math.min(loopA.length, loopB.length);
        const rings = [loopA.slice(0, n)];
        for (let d = 1; d < divisions; d++) {
            const t = d / divisions;
            const ring = [];
            for (let i = 0; i < n; i++) {
                const va = mesh.getVertex(loopA[i]);
                const vb = mesh.getVertex(loopB[i]);
                ring.push(mesh.addVertex(va.x + (vb.x - va.x) * t, va.y + (vb.y - va.y) * t, va.z + (vb.z - va.z) * t).id);
            }
            rings.push(ring);
        }
        rings.push(loopB.slice(0, n));

        const newFaceIds = [];
        for (let r = 0; r < rings.length - 1; r++) {
            const r0 = rings[r], r1 = rings[r + 1];
            for (let i = 0; i < n; i++) {
                const nx = (i + 1) % n;
                if (i === n - 1 && n === 2) continue;
                const f = mesh.addFace([r0[i], r0[nx], r1[nx], r1[i]]);
                if (f) newFaceIds.push(f.id);
            }
        }
        return { newFaceIds };
    }

    function duplicateFaces(mesh, faceIds, offset = { x: 0, y: 0, z: 0 }) {
        const vMap = new Map();
        const newFaceIds = [];
        for (const fid of faceIds) {
            const f = mesh.getFace(fid);
            if (!f) continue;
            const nVerts = f.vertIds.map(vid => {
                if (vMap.has(vid)) return vMap.get(vid);
                const v = mesh.getVertex(vid);
                const nv = mesh.addVertex(v.x + (offset.x || 0), v.y + (offset.y || 0), v.z + (offset.z || 0)).id;
                vMap.set(vid, nv);
                return nv;
            });
            const nf = mesh.addFace(nVerts, f.uvs, f.matId, f.smooth);
            if (nf) newFaceIds.push(nf.id);
        }
        return { newFaceIds };
    }

    function separateFaces(mesh, faceIds, removeSource = true) {
        const newMesh = new TopoMesh(`${mesh.name}_Part`);
        const vMap = new Map();
        for (const fid of faceIds.slice()) {
            const f = mesh.getFace(fid);
            if (!f) continue;
            const nVerts = f.vertIds.map(vid => {
                if (vMap.has(vid)) return vMap.get(vid);
                const v = mesh.getVertex(vid);
                const nv = newMesh.addVertex(v.x, v.y, v.z, v.crease).id;
                vMap.set(vid, nv);
                return nv;
            });
            newMesh.addFace(nVerts, f.uvs, f.matId, f.smooth);
            if (removeSource) mesh.removeFace(fid);
        }
        if (removeSource) {
            const adj = mesh.buildAdjacency();
            for (const v of mesh.vertices.slice()) {
                const fset = adj.vertToFaces.get(v.id);
                if (!fset || fset.size === 0) mesh.removeVertex(v.id);
            }
        }
        return newMesh;
    }

    function combineMeshes(meshes, name = 'CombinedMesh') {
        const out = new TopoMesh(name);
        for (const m of meshes) {
            const vMap = new Map();
            for (const v of m.vertices) {
                vMap.set(v.id, out.addVertex(v.x, v.y, v.z, v.crease).id);
            }
            for (const f of m.faces) {
                out.addFace(f.vertIds.map(id => vMap.get(id)), f.uvs, f.matId, f.smooth);
            }
        }
        return out;
    }

    function deleteComponents(mesh, { vertIds = [], edgeKeys = [], faceIds = [] }) {
        for (const fid of faceIds) mesh.removeFace(fid);
        const adj = mesh.buildAdjacency();
        for (const ek of edgeKeys) {
            const e = adj.edges.get(ek);
            if (e) e.faceIds.slice().forEach(fid => mesh.removeFace(fid));
        }
        for (const vid of vertIds) mesh.removeVertex(vid);
        // Clean orphaned vertices
        const adj2 = mesh.buildAdjacency();
        for (const v of mesh.vertices.slice()) {
            const fset = adj2.vertToFaces.get(v.id);
            if (!fset || fset.size === 0) mesh.removeVertex(v.id);
        }
    }

    function growFaceSelection(mesh, faceIds) {
        const adj = mesh.buildAdjacency();
        const out = new Set(faceIds);
        for (const fid of faceIds) {
            const f = mesh.getFace(fid);
            if (!f) continue;
            for (const vid of f.vertIds) {
                const fset = adj.vertToFaces.get(vid);
                if (fset) fset.forEach(nf => out.add(nf));
            }
        }
        return Array.from(out);
    }

    function shrinkFaceSelection(mesh, faceIds) {
        const sel = new Set(faceIds);
        const adj = mesh.buildAdjacency();
        return faceIds.filter(fid => {
            const f = mesh.getFace(fid);
            if (!f) return false;
            for (const vid of f.vertIds) {
                const fset = adj.vertToFaces.get(vid);
                if (fset) {
                    for (const nf of fset) if (!sel.has(nf)) return false;
                }
            }
            return true;
        });
    }

    function computeSoftSelectionWeights(mesh, seedVertIds, radius = 2.0, curve = 'smooth') {
        const weights = new Map();
        if (seedVertIds.length === 0 || radius <= 0) return weights;
        const seeds = seedVertIds.map(id => mesh.getVertex(id)).filter(Boolean);
        for (const v of mesh.vertices) {
            let minDist = Infinity;
            for (const s of seeds) {
                const d = Math.hypot(v.x - s.x, v.y - s.y, v.z - s.z);
                if (d < minDist) minDist = d;
            }
            if (minDist <= radius) {
                const t = 1 - minDist / radius;
                let w = t;
                if (curve === 'smooth') w = t * t * (3 - 2 * t);
                else if (curve === 'sharp') w = t * t;
                weights.set(v.id, w);
            }
        }
        return weights;
    }

    function mirrorSymmetry(mesh, axis = 'x', mergeThreshold = 1e-3) {
        const vMap = new Map();
        for (const v of mesh.vertices.slice()) {
            const nx = axis === 'x' ? -v.x : v.x;
            const ny = axis === 'y' ? -v.y : v.y;
            const nz = axis === 'z' ? -v.z : v.z;
            if (Math.hypot(nx - v.x, ny - v.y, nz - v.z) <= mergeThreshold) {
                vMap.set(v.id, v.id);
            } else {
                vMap.set(v.id, mesh.addVertex(nx, ny, nz, v.crease).id);
            }
        }
        for (const f of mesh.faces.slice()) {
            const mirroredVerts = f.vertIds.map(id => vMap.get(id)).reverse();
            mesh.addFace(mirroredVerts, f.uvs ? f.uvs.slice().reverse() : null, f.matId, f.smooth);
        }
        mergeByDistance(mesh, mergeThreshold);
        return mesh;
    }

    return {
        extrudeFaces,
        insetFaces,
        extrudeEdges,
        bevelEdges,
        insertEdgeLoop,
        multiCutFace,
        connectFaceVertices,
        bridgeEdgeLoops,
        mergeVertices,
        targetWeld,
        mergeByDistance,
        collapseEdges,
        pokeFaces,
        fillHole,
        duplicateFaces,
        separateFaces,
        extractFaces: (m, ids) => separateFaces(m, ids, true),
        combineMeshes,
        deleteComponents,
        selectEdgeLoop,
        selectEdgeRing,
        growFaceSelection,
        shrinkFaceSelection,
        computeSoftSelectionWeights,
        mirrorSymmetry
    };
}));
