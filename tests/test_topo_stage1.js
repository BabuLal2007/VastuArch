const assert = require('assert');
const TopoMesh = require('../digital vastuauch/js/topoMesh.js');

console.log('--- Running Stage 1: TopoMesh Unit Tests ---');

// 1. Cube topology & Euler invariant (V - E + F = 2)
const cube = TopoMesh.fromCube(2, 3, 4, 1, 1, 1);
const cubeDiag = cube.validateTopology();
assert.strictEqual(cubeDiag.vertexCount, 8, 'Cube should have 8 vertices');
assert.strictEqual(cubeDiag.edgeCount, 12, 'Cube should have 12 edges');
assert.strictEqual(cubeDiag.faceCount, 6, 'Cube should have 6 faces');
assert.strictEqual(cubeDiag.triangleCount, 12, 'Cube should triangulate to 12 triangles');
assert.strictEqual(cubeDiag.isWatertight, true, 'Cube must be watertight');
assert.strictEqual(cubeDiag.valid, true, 'Cube must be valid');
assert(cube.computeSignedVolume() > 23.9 && cube.computeSignedVolume() < 24.1, 'Cube 2x3x4 signed volume should be ~24');

// 2. Subdivided cube
const subCube = TopoMesh.fromCube(2, 2, 2, 2, 2, 2);
const subDiag = subCube.validateTopology();
assert.strictEqual(subDiag.faceCount, 24, '2x2x2 cube should have 24 quad faces');
assert.strictEqual(subDiag.isWatertight, true, 'Subdivided cube must be watertight');

// 3. Cylinder & Sphere
const cyl = TopoMesh.fromCylinder(1, 3, 12, 2, true);
const cylDiag = cyl.validateTopology();
assert.strictEqual(cylDiag.isWatertight, true, 'Capped cylinder must be watertight');

const sph = TopoMesh.fromSphere(2, 12, 8);
const sphDiag = sph.validateTopology();
assert.strictEqual(sphDiag.isWatertight, true, 'Sphere must be watertight');

// 4. Plane boundary edges
const plane = TopoMesh.fromPlane(4, 4, 2, 2);
const planeDiag = plane.validateTopology();
assert.strictEqual(planeDiag.faceCount, 4);
assert.strictEqual(planeDiag.boundaryEdges.length, 8);
assert.strictEqual(planeDiag.isWatertight, false);

// 5. Serialization round-trip
cube.setEdgeCrease(1, 2, 0.85);
const json = JSON.stringify(cube.serialize());
const restored = TopoMesh.deserialize(JSON.parse(json));
assert.strictEqual(restored.vertices.length, 8);
assert.strictEqual(restored.faces.length, 6);
assert.strictEqual(restored.getEdgeCrease(1, 2), 0.85);

// 6. BufferGeometry conversion with mock THREE.BufferGeometry
class MockAttr { constructor(arr, size) { this.array = new Float32Array(arr); this.itemSize = size; this.count = arr.length / size; } }
class MockGeom {
    constructor() { this.attrs = {}; this.groups = []; }
    setAttribute(n, a) { this.attrs[n] = a; }
    addGroup(s, c, m) { this.groups.push({ start: s, count: c, materialIndex: m }); }
    computeBoundingBox() {}
    computeBoundingSphere() {}
}
const mockTHREE = { BufferGeometry: MockGeom, Float32BufferAttribute: MockAttr };
const bg = cube.toBufferGeometry(mockTHREE);
assert.strictEqual(bg.attrs.position.count, 36, '12 triangles = 36 vertices');
assert.strictEqual(bg.userData.triToFaceId.length, 12, 'triToFaceId maps all 12 triangles');

console.log('ALL STAGE 1 TOPOMESH TESTS PASSED!');
