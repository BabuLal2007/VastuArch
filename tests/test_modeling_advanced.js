const assert = require('assert');
const TopoMesh = require('../digital vastuauch/js/topoMesh.js');
const Adv = require('../digital vastuauch/js/modelingAdvanced.js');

console.log('--- Running Stages 4-6: Curves, Surfaces, CSG Booleans, Subdivision & Deformers ---');

// 1. Curve sampling, reverse, offset, rebuild
const c1 = new Adv.CurveObject('ArchCurve', 'ep', [
    { x: -2, y: 0, z: 0 },
    { x: -1, y: 1.5, z: 0 },
    { x: 1, y: 1.5, z: 0 },
    { x: 2, y: 0, z: 0 }
]);
const pts = c1.samplePoints(16);
assert.strictEqual(pts.length, 17);
assert(c1.length() > 4.0, 'Curve arc length must exceed chord length 4');
const off = c1.offset(0.5);
assert.strictEqual(off.points.length, 4);

// 2. Loft, Extrude, Revolve, Planar, Sweep
const c2 = new Adv.CurveObject('ArchCurve2', 'ep', [
    { x: -2, y: 0, z: 2 },
    { x: -1, y: 1.5, z: 2 },
    { x: 1, y: 1.5, z: 2 },
    { x: 2, y: 0, z: 2 }
]);
const loft = Adv.loftCurves(c1, c2, { uSegs: 12 });
assert.strictEqual(loft.faces.length, 12);

const rev = Adv.revolveCurve(new Adv.CurveObject('Vase', 'ep', [
    { x: 0.5, y: 0, z: 0 },
    { x: 1.2, y: 1, z: 0 },
    { x: 0.7, y: 2, z: 0 }
]), { axis: 'y', segments: 12 });
assert(rev.faces.length >= 100, 'Revolved surface must generate full quad grid');
assert.strictEqual(rev.validateTopology().valid, true);

const path = new Adv.CurveObject('Path', 'ep', [{ x: 0, y: 0, z: 0 }, { x: 0, y: 2, z: 2 }, { x: 0, y: 4, z: 4 }]);
const prof = new Adv.CurveObject('Prof', 'ep', [{ x: -0.5, y: -0.5, z: 0 }, { x: 0.5, y: -0.5, z: 0 }, { x: 0.5, y: 0.5, z: 0 }]);
const sw = Adv.sweepMesh(prof, path, { pathSegs: 8, profileSegs: 4 });
assert(sw.faces.length >= 16);

// 3. Real CSG Booleans (Difference: cut hole in wall cube with smaller cube/cylinder)
const wall = TopoMesh.fromCube(6, 4, 1);
const cutter = TopoMesh.fromCube(2, 2, 3);
const diff = Adv.csgDifference(wall, cutter);
assert(diff.faces.length > wall.faces.length, 'Boolean difference must produce real cut geometry');
const volDiff = diff.computeSignedVolume();
// Wall volume = 24, cutter overlap = 2*2*1 = 4 -> expected ~20
assert(volDiff > 19.5 && volDiff < 20.5, `Expected boolean difference volume ~20, got ${volDiff}`);

const union = Adv.csgUnion(wall, cutter);
const volUnion = union.computeSignedVolume();
// Wall (24) + cutter (12) - overlap (4) = 32
assert(volUnion > 31.5 && volUnion < 32.5, `Expected boolean union volume ~32, got ${volUnion}`);

const inter = Adv.csgIntersection(wall, cutter);
const volInter = inter.computeSignedVolume();
assert(volInter > 3.5 && volInter < 4.5, `Expected boolean intersection volume ~4, got ${volInter}`);

// 4. Catmull-Clark Subdivision
const cube = TopoMesh.fromCube(2, 2, 2);
const sub = Adv.catmullClarkSubdivide(cube, 1);
assert.strictEqual(sub.faces.length, 24, '1 level of Catmull-Clark on cube yields 24 quads');
assert.strictEqual(sub.validateTopology().isWatertight, true, 'Subdivided cube must be watertight');

// 5. Cleanup & Quad Draw
const qMesh = new TopoMesh('QuadDraw');
Adv.quadDrawAddQuad(qMesh, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }, { x: 0, y: 0, z: 1 });
Adv.quadDrawAddQuad(qMesh, { x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 2, y: 0, z: 1 }, { x: 1, y: 0, z: 1 }, 0.05);
assert.strictEqual(qMesh.faces.length, 2);
assert.strictEqual(qMesh.vertices.length, 6, 'Adjacent Quad Draw must snap shared edge vertices');

// 6. Deformers
const col = TopoMesh.fromCube(1, 6, 1, 1, 6, 1);
Adv.applyDeformer(col, { type: 'twist', strength: Math.PI / 2, axis: 'y' });
Adv.applyDeformer(col, { type: 'bend', strength: 0.4, axis: 'y' });
assert.strictEqual(col.validateTopology().valid, true, 'Deformed mesh must remain valid');

console.log('ALL STAGES 4-6 ADVANCED MODELING TESTS PASSED!');
