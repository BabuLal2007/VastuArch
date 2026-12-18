const assert = require('assert');
const TopoMesh = require('../digital vastuauch/js/topoMesh.js');
const TopoOps = require('../digital vastuauch/js/topoOps.js');

console.log('--- Running Stages 2-3: TopoOps Geometry & Stress Tests ---');

// 1. Extrude top face of cube -> watertight, 10 faces
const cube = TopoMesh.fromCube(2, 2, 2);
const topFace = cube.faces.find(f => cube.computeFaceNormal(f).y > 0.9);
assert(topFace, 'Must find top face');
const ext = TopoOps.extrudeFaces(cube, [topFace.id], { distance: 1.5 });
assert.strictEqual(ext.newFaceIds.length, 1);
const diagExt = cube.validateTopology();
assert.strictEqual(diagExt.faceCount, 10, 'Extruded cube must have 10 faces');
assert.strictEqual(diagExt.isWatertight, true, 'Extruded cube must stay watertight');

// 2. Inset face
const insetRes = TopoOps.insetFaces(cube, ext.newFaceIds, { inset: 0.25 });
assert.strictEqual(insetRes.newFaceIds.length, 1);
assert.strictEqual(cube.validateTopology().isWatertight, true, 'Inset cube must stay watertight');

// 3. Insert Edge Loop on subdivided cube
const c2 = TopoMesh.fromCube(2, 2, 2, 1, 1, 1);
const adj2 = c2.buildAdjacency();
const firstEdge = Array.from(adj2.edges.keys())[0];
const loopRes = TopoOps.insertEdgeLoop(c2, firstEdge, 0.5);
assert(loopRes.newEdgeKeys.length >= 4, 'Edge loop on cube must split 4 quad faces');
assert.strictEqual(c2.validateTopology().faceCount, 10, 'Cube + 1 edge loop = 10 faces');
assert.strictEqual(c2.validateTopology().isWatertight, true, 'Edge-looped cube must stay watertight');

// 4. Bevel Edge
const c3 = TopoMesh.fromCube(2, 2, 2);
const ek3 = Array.from(c3.buildAdjacency().edges.keys())[0];
const bev = TopoOps.bevelEdges(c3, [ek3], { width: 0.25, segments: 2 });
assert.strictEqual(bev.newFaceIds.length, 2, '2-segment bevel should add 2 ribbon faces');

// 5. Poke Face + Multi-Cut
const c4 = TopoMesh.fromCube(2, 2, 2);
const fid4 = c4.faces[0].id;
const poke = TopoOps.pokeFaces(c4, [fid4]);
assert.strictEqual(poke.newFaceIds.length, 4, 'Poking a quad produces 4 triangles');
assert.strictEqual(c4.validateTopology().isWatertight, true, 'Poked cube must stay watertight');

// 6. Delete Face + Fill Hole
const c5 = TopoMesh.fromCube(2, 2, 2);
const f5 = c5.faces[0];
c5.removeFace(f5.id);
assert.strictEqual(c5.validateTopology().isWatertight, false);
const bEdge = c5.validateTopology().boundaryEdges[0];
const filled = TopoOps.fillHole(c5, bEdge);
assert(filled, 'fillHole should close the open boundary');
assert.strictEqual(c5.validateTopology().isWatertight, true, 'Cube after fillHole must be watertight again');

// 7. Bridge two planes
const pA = TopoMesh.fromPlane(2, 2, 1, 1);
const pB = TopoMesh.fromPlane(2, 2, 1, 1);
for (const v of pB.vertices) v.y += 3;
const combined = TopoOps.combineMeshes([pA, pB]);
const loopA = combined.faces[0].vertIds.slice();
const loopB = combined.faces[1].vertIds.slice().reverse();
const bridged = TopoOps.bridgeEdgeLoops(combined, loopA, loopB, { divisions: 2 });
assert.strictEqual(bridged.newFaceIds.length, 8, 'Bridge with 2 divisions on 4-vert loop creates 8 quads');

// 8. Merge & Target Weld
const mMesh = TopoMesh.fromPlane(2, 2, 1, 1);
const vCountBefore = mMesh.vertices.length;
TopoOps.targetWeld(mMesh, mMesh.vertices[0].id, mMesh.vertices[1].id);
assert.strictEqual(mMesh.vertices.length, vCountBefore - 1, 'Target weld reduces vertex count by 1');

// 9. Mirror Symmetry
const half = TopoMesh.fromPlane(2, 2, 1, 1);
for (const v of half.vertices) v.x += 1; // x in [0, 2]
TopoOps.mirrorSymmetry(half, 'x', 1e-3);
assert.strictEqual(half.faces.length, 2);

// 10. Soft Selection weights
const planeGrid = TopoMesh.fromPlane(10, 10, 4, 4);
const weights = TopoOps.computeSoftSelectionWeights(planeGrid, [planeGrid.vertices[0].id], 5.0, 'smooth');
assert(weights.size > 1, 'Soft selection should cover multiple vertices within radius');

console.log('ALL STAGES 2-3 TOPOOPS TESTS PASSED!');
