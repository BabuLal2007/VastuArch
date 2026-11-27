/**
 * ============================================================================
 * blueprint.js - 2D Canvas Blueprint Drawing, Zoom/Pan & Object Manipulation
 * ============================================================================
 */

var canvas = null;
var ctx = null;
var container = null;
window.canvas = null;
window.ctx = null;

let isDrawing = false;
let startX = 0, startY = 0;
let currentX = 0, currentY = 0;
let offsetX = 0, offsetY = 0;

/**
 * Resets all temporary drawing, measuring, snapping and dragging coordinates.
 * Prevents active measurement or drag coordinates from leaking across tools or steps.
 */
function resetCanvasDrawingState() {
    isDrawing = false;
    startX = 0;
    startY = 0;
    currentX = 0;
    currentY = 0;
    if (typeof state !== 'undefined' && state) {
        state.dragState = null;
        state.isMarquee = false;
        state.activeSnapPoint = null;
        state.activeAngleGuide = null;
        state.activeSnapWall = null;
        state.hoverSnap = null;
        state.ghostOffsetWall = null;
        state.continuousSnap = null;
        state.drawingStartSnap = null;
        state.dragConnectedWalls = null;
        state.dragConnectedWallsStart = null;
        state.dragConnectedWallsEnd = null;
    }
}
window.resetCanvasDrawingState = resetCanvasDrawingState;

let isBlueprintInitialized = false;
let blueprintEventsSetup = false;
let resizeListenerAttached = false;

function initBlueprintCanvas() {
    if (isBlueprintInitialized && canvas && ctx) return;
    canvas = document.getElementById('blueprint-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    container = document.getElementById('canvas-container');
    window.canvas = canvas;
    window.ctx = ctx;
    window.container = container;
    isBlueprintInitialized = true;

    setupBlueprintEvents();

    if (!resizeListenerAttached) {
        window.addEventListener('resize', resizeCanvas);
        resizeListenerAttached = true;
    }
}

function resizeCanvas() {
    if (!canvas || !container) {
        initBlueprintCanvas();
    }
    if (!canvas || !container) return;

    canvas.width = container.clientWidth;
    canvas.height = container.clientHeight;
    offsetX = canvas.width / 2;
    offsetY = canvas.height / 2;
    draw2D();
}

// ----------------------------------------------------------------------------
// Zoom & Pan Navigation
// ----------------------------------------------------------------------------

function changeZoom(amount) {
    if (!canvas) return;
    let newZoom = Math.max(0.2, Math.min(5, state.zoom + amount));
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const logicalCenterBefore = {
        x: (centerX - offsetX - state.panX) / state.zoom,
        y: (centerY - offsetY - state.panY) / state.zoom
    };

    state.zoom = newZoom;
    state.panX = centerX - offsetX - (logicalCenterBefore.x * state.zoom);
    state.panY = centerY - offsetY - (logicalCenterBefore.y * state.zoom);
    draw2D();
}

function resetZoom() {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    draw2D();
}

function getMouseCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const rawX = (mouseX - offsetX - state.panX) / state.zoom;
    const rawY = (mouseY - offsetY - state.panY) / state.zoom;
    return { rawX, rawY, mouseX, mouseY };
}

// ----------------------------------------------------------------------------
// CAD Smart Snapping, Angle Ortho Guides & Topological Wall Engine
// ----------------------------------------------------------------------------

/**
 * Intelligent Wall Snapping: Detects magnetic CAD snapping for endpoints,
 * intersections, and perpendicular projections (T-junctions).
 */
function findWallEndpointOrIntersectionSnap(px, py, excludeWall = null) {
    const snapThreshold = 18 / state.zoom;
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const allWalls = [
        ...(curFloor && curFloor.outerWalls ? curFloor.outerWalls : state.outerWalls),
        ...(curFloor && curFloor.partitions ? curFloor.partitions : state.partitions)
    ];

    // 1. Check existing wall endpoints (Corner / L-junction snap)
    let bestEndpoint = null;
    let minEndDist = snapThreshold;

    for (let i = 0; i < allWalls.length; i++) {
        const w = allWalls[i];
        if (w === excludeWall || w.type === 'door' || w.type === 'window') continue;

        const d1 = Math.hypot(w.x1 - px, w.y1 - py);
        if (d1 < minEndDist) {
            minEndDist = d1;
            bestEndpoint = { x: w.x1, y: w.y1, type: 'endpoint', wall: w, which: 'start', dist: d1 };
        }
        const d2 = Math.hypot(w.x2 - px, w.y2 - py);
        if (d2 < minEndDist) {
            minEndDist = d2;
            bestEndpoint = { x: w.x2, y: w.y2, type: 'endpoint', wall: w, which: 'end', dist: d2 };
        }
    }
    if (bestEndpoint) return bestEndpoint;

    // 2. Check line projections (T-junction snapping)
    let bestEdge = null;
    let minEdgeDist = snapThreshold;

    for (let i = 0; i < allWalls.length; i++) {
        const w = allWalls[i];
        if (w === excludeWall || w.type === 'door' || w.type === 'window') continue;

        const res = pointToLineDistance(px, py, w.x1, w.y1, w.x2, w.y2);
        if (res.t > 0.02 && res.t < 0.98 && res.dist < minEdgeDist) {
            minEdgeDist = res.dist;
            bestEdge = { x: res.x, y: res.y, type: 't_junction', wall: w, t: res.t, dist: res.dist };
        }
    }
    if (bestEdge) return bestEdge;

    return null;
}

/**
 * Parallel & Perpendicular Drawing Tools: Snaps angles to 15°, 30°, 45°, 90°
 * and parallel / perpendicular to existing walls.
 */
function getAngleSnapGuide(startX, startY, rawX, rawY) {
    if (!state.angleSnap || state.angleSnap.enabled === false) {
        return { x: rawX, y: rawY, isSnapped: false };
    }

    const dx = rawX - startX;
    const dy = rawY - startY;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return { x: rawX, y: rawY, isSnapped: false };

    let currentAngleRad = Math.atan2(dy, dx);
    let currentAngleDeg = (currentAngleRad * 180) / Math.PI;
    if (currentAngleDeg < 0) currentAngleDeg += 360;

    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const allWalls = [
        ...(curFloor && curFloor.outerWalls ? curFloor.outerWalls : state.outerWalls),
        ...(curFloor && curFloor.partitions ? curFloor.partitions : state.partitions)
    ];

    // 1. Test Parallel / Perpendicular against existing walls
    for (let i = 0; i < allWalls.length; i++) {
        const w = allWalls[i];
        if (w.type === 'door' || w.type === 'window') continue;
        let wAngleDeg = (Math.atan2(w.y2 - w.y1, w.x2 - w.x1) * 180) / Math.PI;
        if (wAngleDeg < 0) wAngleDeg += 360;

        const testAngles = [
            { deg: wAngleDeg, label: '// Parallel', type: 'parallel' },
            { deg: (wAngleDeg + 180) % 360, label: '// Parallel', type: 'parallel' },
            { deg: (wAngleDeg + 90) % 360, label: '⟂ Perpendicular', type: 'perpendicular' },
            { deg: (wAngleDeg + 270) % 360, label: '⟂ Perpendicular', type: 'perpendicular' }
        ];

        for (const t of testAngles) {
            let diff = Math.abs(currentAngleDeg - t.deg);
            if (diff > 180) diff = 360 - diff;
            if (diff <= 3.8) {
                const snapRad = (t.deg * Math.PI) / 180;
                return {
                    x: startX + Math.cos(snapRad) * dist,
                    y: startY + Math.sin(snapRad) * dist,
                    isSnapped: true,
                    angleDeg: Math.round(t.deg * 10) / 10,
                    label: `${t.label} (${Math.round(t.deg)}°)`,
                    type: t.type
                };
            }
        }
    }

    // 2. Standard Angle Snapping (15°, 30°, 45°, 90°, etc.)
    const snapIncrements = [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225, 240, 255, 270, 285, 300, 315, 330, 345, 360];
    for (const snapDeg of snapIncrements) {
        let diff = Math.abs(currentAngleDeg - snapDeg);
        if (diff > 180) diff = 360 - diff;
        const tolerance = (snapDeg % 90 === 0) ? 6.0 : (snapDeg % 45 === 0 ? 4.5 : 3.0);
        if (diff <= tolerance) {
            const snapRad = (snapDeg * Math.PI) / 180;
            const orthoLabel = (snapDeg % 90 === 0) ? `Ortho (${snapDeg % 360}°)` : `${snapDeg % 360}°`;
            return {
                x: startX + Math.cos(snapRad) * dist,
                y: startY + Math.sin(snapRad) * dist,
                isSnapped: true,
                angleDeg: snapDeg % 360,
                label: orthoLabel,
                type: 'standard'
            };
        }
    }

    return { x: rawX, y: rawY, isSnapped: false };
}

/**
 * Finds all wall endpoints connected to a given coordinate vertex within epsilon.
 */
function findConnectedWalls(vx, vy, excludeWall = null, eps = 3.0) {
    const connected = [];
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const allWalls = [
        ...(curFloor && curFloor.outerWalls ? curFloor.outerWalls : state.outerWalls),
        ...(curFloor && curFloor.partitions ? curFloor.partitions : state.partitions)
    ];

    allWalls.forEach(w => {
        if (w === excludeWall || w.type === 'door' || w.type === 'window') return;
        if (Math.hypot(w.x1 - vx, w.y1 - vy) <= eps) {
            connected.push({ wall: w, which: 'start' });
        }
        if (Math.hypot(w.x2 - vx, w.y2 - vy) <= eps) {
            connected.push({ wall: w, which: 'end' });
        }
    });
    return connected;
}

/**
 * Splits an existing wall at a T-junction point into two continuous segments.
 */
function splitWallAtTIntersection(wall, targetList, splitX, splitY) {
    if (!wall || !targetList) return;
    const idx = targetList.indexOf(wall);
    if (idx === -1) return;

    const d1 = Math.hypot(splitX - wall.x1, splitY - wall.y1);
    const d2 = Math.hypot(wall.x2 - splitX, wall.y2 - splitY);
    if (d1 < 4 || d2 < 4) return; // Point too close to existing endpoint

    const seg1 = (typeof createWall === 'function')
        ? createWall(wall.x1, wall.y1, splitX, splitY, {
            type: wall.type,
            thickness: wall.thickness,
            thicknessInches: wall.thicknessInches,
            heightFt: wall.heightFt,
            baseElevationFt: wall.baseElevationFt,
            customMaterial: wall.customMaterial,
            classification: wall.classification,
            isLocked: false
        })
        : { x1: wall.x1, y1: wall.y1, x2: splitX, y2: splitY, type: wall.type, thickness: wall.thickness };

    const seg2 = (typeof createWall === 'function')
        ? createWall(splitX, splitY, wall.x2, wall.y2, {
            type: wall.type,
            thickness: wall.thickness,
            thicknessInches: wall.thicknessInches,
            heightFt: wall.heightFt,
            baseElevationFt: wall.baseElevationFt,
            customMaterial: wall.customMaterial,
            classification: wall.classification,
            isLocked: false
        })
        : { x1: splitX, y1: splitY, x2: wall.x2, y2: wall.y2, type: wall.type, thickness: wall.thickness };

    targetList.splice(idx, 1, seg1, seg2);
}

/**
 * Advanced Offset Tool: Generates a parallel wall at a precise custom distance.
 */
function applyWallOffset(sourceWall, mouseX, mouseY, distanceInches = 4.5) {
    if (!sourceWall) return;
    const ppf = state.pixelsPerFoot || 15;
    const dx = sourceWall.x2 - sourceWall.x1;
    const dy = sourceWall.y2 - sourceWall.y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;

    const nx = -dy / len;
    const ny = dx / len;

    const toMouseX = mouseX - sourceWall.x1;
    const toMouseY = mouseY - sourceWall.y1;
    const dot = toMouseX * nx + toMouseY * ny;
    const side = dot >= 0 ? 1 : -1;

    const offsetDistPx = (distanceInches / 12) * ppf;
    const offX = nx * offsetDistPx * side;
    const offY = ny * offsetDistPx * side;

    const p1x = Math.round(sourceWall.x1 + offX);
    const p1y = Math.round(sourceWall.y1 + offY);
    const p2x = Math.round(sourceWall.x2 + offX);
    const p2y = Math.round(sourceWall.y2 + offY);

    const newWall = (typeof createWall === 'function')
        ? createWall(p1x, p1y, p2x, p2y, {
            type: 'wall',
            thicknessInches: distanceInches,
            classification: 'interior',
            heightFt: sourceWall.heightFt || 11.0,
            baseElevationFt: sourceWall.baseElevationFt || 0.0
        })
        : { x1: p1x, y1: p1y, x2: p2x, y2: p2y, type: 'wall', thickness: distanceInches >= 8.5 ? 'thick' : 'thin' };

    saveHistory();
    state.partitions.push(newWall);
    state.selectedObj = { list: state.partitions, index: state.partitions.length - 1, item: newWall };
    state.selectedObjects = [state.selectedObj];
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
    if (typeof showToast === 'function') {
        showToast(`Offset wall created at ${distanceInches}" (${(distanceInches / 12).toFixed(2)} ft)!`, 'success');
    }
}

/**
 * Parametric Room Editing: Detects the 4 bounding walls enclosing a room.
 */
function getRoomBoundingData(room) {
    if (!room) return null;
    const ppf = state.pixelsPerFoot || 15;
    const rx = room.x;
    const ry = room.y;

    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const allWalls = [
        ...(curFloor && curFloor.outerWalls ? curFloor.outerWalls : state.outerWalls),
        ...(curFloor && curFloor.partitions ? curFloor.partitions : state.partitions)
    ];

    let northWall = null, southWall = null, westWall = null, eastWall = null;
    let minDistN = Infinity, minDistS = Infinity, minDistW = Infinity, minDistE = Infinity;

    allWalls.forEach(w => {
        if (w.type === 'door' || w.type === 'window') return;
        const minX = Math.min(w.x1, w.x2) - 10;
        const maxX = Math.max(w.x1, w.x2) + 10;
        if (rx >= minX && rx <= maxX) {
            const midY = (w.y1 + w.y2) / 2;
            if (midY < ry && (ry - midY) < minDistN) {
                minDistN = ry - midY;
                northWall = { wall: w, y: midY, dist: minDistN };
            } else if (midY > ry && (midY - ry) < minDistS) {
                minDistS = midY - ry;
                southWall = { wall: w, y: midY, dist: minDistS };
            }
        }

        const minY = Math.min(w.y1, w.y2) - 10;
        const maxY = Math.max(w.y1, w.y2) + 10;
        if (ry >= minY && ry <= maxY) {
            const midX = (w.x1 + w.x2) / 2;
            if (midX < rx && (rx - midX) < minDistW) {
                minDistW = rx - midX;
                westWall = { wall: w, x: midX, dist: minDistW };
            } else if (midX > rx && (midX - rx) < minDistE) {
                minDistE = midX - rx;
                eastWall = { wall: w, x: midX, dist: minDistE };
            }
        }
    });

    const widthFt = (eastWall && westWall) ? parseFloat(((eastWall.x - westWall.x) / ppf).toFixed(1)) : 12.0;
    const lengthFt = (southWall && northWall) ? parseFloat(((southWall.y - northWall.y) / ppf).toFixed(1)) : 14.0;

    return {
        room,
        widthFt,
        lengthFt,
        northWall: northWall ? northWall.wall : null,
        southWall: southWall ? southWall.wall : null,
        westWall: westWall ? westWall.wall : null,
        eastWall: eastWall ? eastWall.wall : null
    };
}

/**
 * Parametric Room Editing: Directly resizes room by target width/length,
 * shifting connected walls and maintaining closed geometry.
 */
function applyParametricRoomDimensions(targetW, targetL) {
    if (!state.selectedObj || !state.selectedObj.item || !state.selectedObj.item.vastuInfo) {
        if (typeof showToast === 'function') showToast('Please select a room zone first.', 'error');
        return;
    }
    const room = state.selectedObj.item;
    const data = getRoomBoundingData(room);
    if (!data) return;

    const ppf = state.pixelsPerFoot || 15;
    const curW = data.widthFt;
    const curL = data.lengthFt;
    const deltaW_px = (targetW - curW) * ppf;
    const deltaL_px = (targetL - curL) * ppf;

    saveHistory();

    // 1. Shift East wall (or West wall)
    if (Math.abs(deltaW_px) > 1 && data.eastWall) {
        const ew = data.eastWall;
        if (!ew.isLocked) {
            ew.x1 += deltaW_px;
            ew.x2 += deltaW_px;
            if (data.northWall) {
                if (Math.hypot(data.northWall.x1 - (ew.x1 - deltaW_px), data.northWall.y1 - ew.y1) < 20) data.northWall.x1 += deltaW_px;
                else if (Math.hypot(data.northWall.x2 - (ew.x1 - deltaW_px), data.northWall.y2 - ew.y1) < 20) data.northWall.x2 += deltaW_px;
            }
            if (data.southWall) {
                if (Math.hypot(data.southWall.x1 - (ew.x2 - deltaW_px), data.southWall.y1 - ew.y2) < 20) data.southWall.x1 += deltaW_px;
                else if (Math.hypot(data.southWall.x2 - (ew.x2 - deltaW_px), data.southWall.y2 - ew.y2) < 20) data.southWall.x2 += deltaW_px;
            }
            room.x += deltaW_px / 2;
        } else if (data.westWall && !data.westWall.isLocked) {
            data.westWall.x1 -= deltaW_px;
            data.westWall.x2 -= deltaW_px;
            room.x -= deltaW_px / 2;
        }
    }

    // 2. Shift South wall (or North wall)
    if (Math.abs(deltaL_px) > 1 && data.southWall) {
        const sw = data.southWall;
        if (!sw.isLocked) {
            sw.y1 += deltaL_px;
            sw.y2 += deltaL_px;
            if (data.westWall) {
                if (Math.hypot(data.westWall.x1 - sw.x1, data.westWall.y1 - (sw.y1 - deltaL_px)) < 20) data.westWall.x1 += deltaL_px;
                else if (Math.hypot(data.westWall.x2 - sw.x1, data.westWall.y2 - (sw.y1 - deltaL_px)) < 20) data.westWall.x2 += deltaL_px;
            }
            if (data.eastWall) {
                if (Math.hypot(data.eastWall.x1 - sw.x2, data.eastWall.y1 - (sw.y2 - deltaL_px)) < 20) data.eastWall.y1 += deltaL_px;
                else if (Math.hypot(data.eastWall.x2 - sw.x2, data.eastWall.y2 - (sw.y2 - deltaL_px)) < 20) data.eastWall.y2 += deltaL_px;
            }
            room.y += deltaL_px / 2;
        } else if (data.northWall && !data.northWall.isLocked) {
            data.northWall.y1 -= deltaL_px;
            data.northWall.y2 -= deltaL_px;
            room.y -= deltaL_px / 2;
        }
    }

    if (typeof evaluateVastu === 'function') {
        room.vastuInfo = evaluateVastu(room.type, room.x, room.y);
    }
    if (typeof updateVastuList === 'function') updateVastuList();
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
    if (typeof showToast === 'function') {
        showToast(`Room parametrically resized to ${targetW} ft × ${targetL} ft!`, 'success');
    }
}

// ----------------------------------------------------------------------------
// CAD Layer Manager Controls (Update 9)
// ----------------------------------------------------------------------------
function toggleLayerVisibility(layerId) {
    if (!state.layers || !state.layers[layerId]) return;
    state.layers[layerId].visible = !state.layers[layerId].visible;
    renderLayerManagerUI();
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

function toggleLayerLock(layerId) {
    if (!state.layers || !state.layers[layerId]) return;
    state.layers[layerId].locked = !state.layers[layerId].locked;
    renderLayerManagerUI();
    draw2D();
    if (typeof showToast === 'function') {
        showToast(`Layer "${state.layers[layerId].name}" ${state.layers[layerId].locked ? 'Locked' : 'Unlocked'}`, 'info');
    }
}

function toggleLayerManager(forceState = null) {
    const palette = document.getElementById('cad-layers-palette');
    if (!palette) return;
    const isHidden = palette.classList.contains('hidden');
    const newState = (forceState !== null) ? !forceState : isHidden;
    if (newState) {
        palette.classList.remove('hidden');
        renderLayerManagerUI();
    } else {
        palette.classList.add('hidden');
    }
}

function setAllLayersVisibility(visible) {
    if (!state.layers) return;
    Object.keys(state.layers).forEach(k => {
        state.layers[k].visible = visible;
    });
    renderLayerManagerUI();
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

function unlockAllLayers() {
    if (!state.layers) return;
    Object.keys(state.layers).forEach(k => {
        state.layers[k].locked = false;
    });
    renderLayerManagerUI();
    draw2D();
    if (typeof showToast === 'function') showToast('All CAD layers unlocked.', 'info');
}

function renderLayerManagerUI() {
    const listEl = document.getElementById('cad-layers-list');
    if (!listEl || !state.layers) return;

    listEl.innerHTML = Object.values(state.layers).map(layer => {
        const visIcon = layer.visible ? 'fa-eye text-blue-600' : 'fa-eye-slash text-gray-400';
        const lockIcon = layer.locked ? 'fa-lock text-red-600' : 'fa-lock-open text-gray-400';
        const opacityClass = layer.visible ? 'opacity-100' : 'opacity-50 bg-gray-50';

        return `
            <div class="flex items-center justify-between p-1.5 rounded-lg border border-gray-100 hover:bg-slate-50 transition text-xs ${opacityClass}">
                <div class="flex items-center gap-2 truncate">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${layer.color};"></span>
                    <i class="fa-solid ${layer.icon} text-slate-500 text-[11px] w-4 text-center"></i>
                    <span class="font-medium text-slate-700 truncate">${layer.name}</span>
                </div>
                <div class="flex items-center gap-1 shrink-0 ml-2">
                    <button type="button" onclick="toggleLayerVisibility('${layer.id}')" class="p-1 hover:bg-white rounded transition text-xs cursor-pointer" title="${layer.visible ? 'Hide Layer' : 'Show Layer'}">
                        <i class="fa-solid ${visIcon}"></i>
                    </button>
                    <button type="button" onclick="toggleLayerLock('${layer.id}')" class="p-1 hover:bg-white rounded transition text-xs cursor-pointer" title="${layer.locked ? 'Unlock Layer' : 'Lock Layer'}">
                        <i class="fa-solid ${lockIcon}"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// ----------------------------------------------------------------------------
// Advanced Wall Profile Editor Controls (Update 2 & Update 4)
// ----------------------------------------------------------------------------
function changeSelectedWallThickness(inches) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const w = state.selectedObj.item;
    saveHistory();
    const val = parseFloat(inches) || 4.5;
    w.thicknessInches = val;
    w.thickness = val >= 8.5 ? 'thick' : 'thin';
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

function changeSelectedWallHeight(heightFt) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const w = state.selectedObj.item;
    saveHistory();
    w.heightFt = parseFloat(heightFt) || 11.0;
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

function changeSelectedWallElevation(baseElevFt) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const w = state.selectedObj.item;
    saveHistory();
    w.baseElevationFt = parseFloat(baseElevFt) || 0.0;
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

function changeSelectedWallClassification(cls) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const w = state.selectedObj.item;
    saveHistory();
    w.classification = cls; // 'interior' | 'exterior'
    if (cls === 'exterior' && (!w.thicknessInches || w.thicknessInches <= 6)) {
        w.thicknessInches = 9.0;
        w.thickness = 'thick';
    }
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

function changeSelectedWallMaterial(matId) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const w = state.selectedObj.item;
    saveHistory();
    w.customMaterial = matId || null;
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

function toggleSelectedWallLock() {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const w = state.selectedObj.item;
    saveHistory();
    w.isLocked = !w.isLocked;
    if (w.isLocked) {
        w.lockedLength = (typeof getWallLengthFt === 'function') ? getWallLengthFt(w) : Math.round(Math.hypot(w.x2 - w.x1, w.y2 - w.y1) / 15 * 10) / 10;
    } else {
        w.lockedLength = null;
    }
    updateOverlayPos((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2);
    draw2D();
    if (typeof showToast === 'function') {
        showToast(w.isLocked ? `Wall length locked at ${w.lockedLength} ft!` : 'Wall dimension unlocked.', 'info');
    }
}

// ----------------------------------------------------------------------------
// Multiple Selection & Group Operations (Update 8)
// ----------------------------------------------------------------------------
function rotateSelectedGroup(deltaDeg = 90) {
    const list = state.selectedObjects && state.selectedObjects.length > 0 ? state.selectedObjects : (state.selectedObj ? [state.selectedObj] : []);
    if (list.length === 0) return;

    saveHistory();
    let cx = 0, cy = 0, count = 0;
    list.forEach(entry => {
        const item = entry.item;
        if (item.x1 !== undefined) {
            cx += (item.x1 + item.x2) / 2;
            cy += (item.y1 + item.y2) / 2;
            count++;
        } else if (item.x !== undefined) {
            cx += item.x;
            cy += item.y;
            count++;
        }
    });
    if (count > 0) {
        cx /= count;
        cy /= count;
    }

    const rad = (deltaDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);

    list.forEach(entry => {
        const item = entry.item;
        if (item.x1 !== undefined) {
            const rx1 = item.x1 - cx, ry1 = item.y1 - cy;
            const rx2 = item.x2 - cx, ry2 = item.y2 - cy;
            item.x1 = Math.round(cx + rx1 * cosA - ry1 * sinA);
            item.y1 = Math.round(cy + rx1 * sinA + ry1 * cosA);
            item.x2 = Math.round(cx + rx2 * cosA - ry2 * sinA);
            item.y2 = Math.round(cy + rx2 * sinA + ry2 * cosA);
        } else if (item.x !== undefined) {
            const rx = item.x - cx, ry = item.y - cy;
            item.x = Math.round(cx + rx * cosA - ry * sinA);
            item.y = Math.round(cy + rx * sinA + ry * cosA);
            item.rotation = ((item.rotation || 0) + deltaDeg) % 360;
        }
    });

    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

// ----------------------------------------------------------------------------
// Drawing Utilities & Architectural Wall Splitting / Healing
// ----------------------------------------------------------------------------

function drawDoor2D(wall) {
    const x1 = wall.x1, y1 = wall.y1;
    const x2 = wall.x2, y2 = wall.y2;
    const r = Math.hypot(x2 - x1, y2 - y1);
    if (r < 1) return;

    const wallAngle = Math.atan2(y2 - y1, x2 - x1);
    const swing = (wall.swing === -1) ? -1 : 1;
    const openAngle = wallAngle + (swing * Math.PI / 2);
    const leafEndX = x1 + Math.cos(openAngle) * r;
    const leafEndY = y1 + Math.sin(openAngle) * r;

    const wallThickFt = wall.thickness === 'thick' ? 0.75 : 0.5;
    const ht = (wallThickFt * state.pixelsPerFoot) / 2;
    const nx = -Math.sin(wallAngle);
    const ny = Math.cos(wallAngle);
    const ppf = state.pixelsPerFoot || 15;
    const chowkhatThick = 0.25 * ppf; // 3-inch wooden frame profile

    ctx.save();

    // 1. Threshold line across floor opening
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 1 / state.zoom;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // 2. Architectural Chowkhat (Wooden Jamb Frames on Left & Right)
    ctx.fillStyle = '#451a03'; // Rich Teak Frame
    ctx.strokeStyle = '#291002';
    ctx.lineWidth = 1 / state.zoom;

    // Left Jamb Block
    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(wallAngle);
    ctx.fillRect(-chowkhatThick / 2, -ht, chowkhatThick, ht * 2);
    ctx.strokeRect(-chowkhatThick / 2, -ht, chowkhatThick, ht * 2);
    ctx.restore();

    // Right Jamb Block
    ctx.save();
    ctx.translate(x2, y2);
    ctx.rotate(wallAngle);
    ctx.fillRect(-chowkhatThick / 2, -ht, chowkhatThick, ht * 2);
    ctx.strokeRect(-chowkhatThick / 2, -ht, chowkhatThick, ht * 2);
    ctx.restore();

    if (wall.subType === 'channel') {
        // Collapsible sliding iron gate track and folded bars
        ctx.strokeStyle = '#4b5563';
        ctx.lineWidth = 2 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        const barCount = 5;
        const gateFoldLen = r * 0.3;
        for (let i = 0; i <= barCount; i++) {
            const bx = x1 + Math.cos(wallAngle) * (gateFoldLen * (i / barCount));
            const by = y1 + Math.sin(wallAngle) * (gateFoldLen * (i / barCount));
            ctx.beginPath();
            ctx.moveTo(bx - nx * (ht * 0.8), by - ny * (ht * 0.8));
            ctx.lineTo(bx + nx * (ht * 0.8), by + ny * (ht * 0.8));
            ctx.stroke();
        }
        ctx.restore();
        return;
    }

    if (wall.subType === 'sliding') {
        // Sliding Double Bypass Door Panels
        const halfR = r / 2;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2.5 / state.zoom;
        // Track 1
        ctx.beginPath();
        ctx.moveTo(x1 + nx * (ht * 0.3), y1 + ny * (ht * 0.3));
        ctx.lineTo(x1 + Math.cos(wallAngle) * (halfR + 5) + nx * (ht * 0.3), y1 + Math.sin(wallAngle) * (halfR + 5) + ny * (ht * 0.3));
        ctx.stroke();
        // Track 2
        ctx.beginPath();
        ctx.moveTo(x1 + Math.cos(wallAngle) * halfR - nx * (ht * 0.3), y1 + Math.sin(wallAngle) * halfR - ny * (ht * 0.3));
        ctx.lineTo(x2 - nx * (ht * 0.3), y2 - ny * (ht * 0.3));
        ctx.stroke();
        ctx.restore();
        return;
    }

    // 3. Clearance zone indicator (warm amber wash)
    ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.arc(x1, y1, r, wallAngle, openAngle, swing === -1);
    ctx.closePath();
    ctx.fill();

    // 4. Standard 90-degree door swing arc (dashed line)
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5 / state.zoom;
    ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
    ctx.beginPath();
    ctx.arc(x1, y1, r, wallAngle, openAngle, swing === -1);
    ctx.stroke();
    ctx.setLineDash([]);

    // 5. Door leaf in open position
    ctx.strokeStyle = wall.subType === 'entrance' ? '#78350f' : '#b45309';
    ctx.lineWidth = (wall.subType === 'entrance' ? 3.5 : 2.5) / state.zoom;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(leafEndX, leafEndY);
    ctx.stroke();

    // 6. Door Handle & Kundi Latch on Shutter Face (positioned at 82% radius)
    const handleDist = r * 0.82;
    const hx = x1 + Math.cos(openAngle) * handleDist;
    const hy = y1 + Math.sin(openAngle) * handleDist;
    ctx.fillStyle = '#f59e0b'; // Polished Brass
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1 / state.zoom;
    ctx.beginPath();
    ctx.arc(hx, hy, 2.5 / state.zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 7. Door hinge indicator at (x1, y1)
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(x1, y1, 2.8 / state.zoom, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

function drawWindow2D(wall) {
    const x1 = wall.x1, y1 = wall.y1;
    const x2 = wall.x2, y2 = wall.y2;
    const wallAngle = Math.atan2(y2 - y1, x2 - x1);
    const wallThickFt = wall.thickness === 'thick' ? 0.75 : 0.5;
    const ht = (wallThickFt * state.pixelsPerFoot) / 2;
    const nx = -Math.sin(wallAngle);
    const ny = Math.cos(wallAngle);
    const ppf = state.pixelsPerFoot || 15;
    const chowkhatThick = 0.25 * ppf;

    ctx.save();

    // 1. Window sill background fill
    ctx.fillStyle = 'rgba(224, 242, 254, 0.55)';
    ctx.beginPath();
    ctx.moveTo(x1 + nx * ht, y1 + ny * ht);
    ctx.lineTo(x2 + nx * ht, y2 + ny * ht);
    ctx.lineTo(x2 - nx * ht, y2 - ny * ht);
    ctx.lineTo(x1 - nx * ht, y1 - ny * ht);
    ctx.closePath();
    ctx.fill();

    // 2. Projecting exterior sill ledge lines
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2 / state.zoom;
    ctx.beginPath();
    ctx.moveTo(x1 + nx * (ht + 2 / state.zoom), y1 + ny * (ht + 2 / state.zoom));
    ctx.lineTo(x2 + nx * (ht + 2 / state.zoom), y2 + ny * (ht + 2 / state.zoom));
    ctx.moveTo(x1 - nx * ht, y1 - ny * ht);
    ctx.lineTo(x2 - nx * ht, y2 - ny * ht);
    ctx.stroke();

    // 3. Chowkhat frame jambs at both ends
    ctx.fillStyle = '#334155';
    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(wallAngle);
    ctx.fillRect(-chowkhatThick / 2, -ht, chowkhatThick, ht * 2);
    ctx.restore();

    ctx.save();
    ctx.translate(x2, y2);
    ctx.rotate(wallAngle);
    ctx.fillRect(-chowkhatThick / 2, -ht, chowkhatThick, ht * 2);
    ctx.restore();

    // 4. Central cyan glass pane
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 2.5 / state.zoom;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // 5. Central Mullion Divider
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2 / state.zoom;
    ctx.beginPath();
    ctx.moveTo(midX - nx * ht, midY - ny * ht);
    ctx.lineTo(midX + nx * ht, midY + ny * ht);
    ctx.stroke();

    ctx.restore();
}

function splitWallWithOpening(wall, pStart, pEnd, type, subType, targetList) {
    if (!wall || !targetList) return null;
    const idx = targetList.indexOf(wall);
    if (idx === -1) return null;

    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;
    const wLen2 = dx * dx + dy * dy;
    const wLen = Math.sqrt(wLen2);
    if (wLen < 2) return null;

    let t1 = ((pStart.x - wall.x1) * dx + (pStart.y - wall.y1) * dy) / wLen2;
    let t2 = ((pEnd.x - wall.x1) * dx + (pEnd.y - wall.y1) * dy) / wLen2;

    let openingLen = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y);
    if (type === 'door') {
        let lenFt = openingLen / state.pixelsPerFoot;
        if (subType === 'room') lenFt = 3;
        else if (subType === 'entrance') lenFt = Math.max(4, Math.min(lenFt, 5));
        else if (subType === 'channel') lenFt = Math.min(lenFt, 15);
        openingLen = lenFt * state.pixelsPerFoot;
    } else if (type === 'window') {
        let lenFt = Math.max(2.5, openingLen / state.pixelsPerFoot);
        openingLen = lenFt * state.pixelsPerFoot;
    }

    const tSpan = Math.min(1, openingLen / wLen);
    const forward = (t2 >= t1);
    let tA, tB;
    if (forward) {
        tA = Math.max(0, Math.min(1 - tSpan, t1));
        tB = tA + tSpan;
    } else {
        tB = Math.min(1, Math.max(tSpan, t1));
        tA = tB - tSpan;
    }

    const cutA = { x: wall.x1 + tA * dx, y: wall.y1 + tA * dy };
    const cutB = { x: wall.x1 + tB * dx, y: wall.y1 + tB * dy };

    const doorP1 = forward ? cutA : cutB;
    const doorP2 = forward ? cutB : cutA;

    targetList.splice(idx, 1);

    // 1. Left Wall Segment
    if (Math.hypot(cutA.x - wall.x1, cutA.y - wall.y1) > 2) {
        targetList.push({
            x1: wall.x1,
            y1: wall.y1,
            x2: cutA.x,
            y2: cutA.y,
            type: wall.type || 'wall',
            thickness: wall.thickness || 'thin',
            customMaterial: wall.customMaterial || null
        });
    }

    // 2. Door/Window Opening Segment
    const openingItem = {
        x1: doorP1.x,
        y1: doorP1.y,
        x2: doorP2.x,
        y2: doorP2.y,
        type: type,
        subType: subType,
        thickness: wall.thickness || 'thin',
        swing: 1,
        customMaterial: wall.customMaterial || null
    };
    targetList.push(openingItem);

    // 3. Right Wall Segment
    if (Math.hypot(wall.x2 - cutB.x, wall.y2 - cutB.y) > 2) {
        targetList.push({
            x1: cutB.x,
            y1: cutB.y,
            x2: wall.x2,
            y2: wall.y2,
            type: wall.type || 'wall',
            thickness: wall.thickness || 'thin',
            customMaterial: wall.customMaterial || null
        });
    }

    return openingItem;
}

function healWallAt(item, list = null) {
    if (!item || (item.type !== 'door' && item.type !== 'window')) return;

    if (!list) {
        if (state.outerWalls.includes(item)) list = state.outerWalls;
        else if (state.partitions.includes(item)) list = state.partitions;
        else list = state.partitions;
    }

    const eps = 5;
    const p1 = { x: item.x1, y: item.y1 };
    const p2 = { x: item.x2, y: item.y2 };
    const doorAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);

    let segAtP1 = null;
    let segAtP2 = null;
    let p1OuterEnd = null;
    let p2OuterEnd = null;

    for (let i = 0; i < list.length; i++) {
        const w = list[i];
        if (w === item || w.type === 'door' || w.type === 'window') continue;

        const wAngle = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
        if (Math.abs(Math.sin(doorAngle - wAngle)) > 0.05) continue;

        const d11 = Math.hypot(w.x1 - p1.x, w.y1 - p1.y);
        const d12 = Math.hypot(w.x2 - p1.x, w.y2 - p1.y);
        const d21 = Math.hypot(w.x1 - p2.x, w.y1 - p2.y);
        const d22 = Math.hypot(w.x2 - p2.x, w.y2 - p2.y);

        if (!segAtP1 && d11 < eps) {
            segAtP1 = w;
            p1OuterEnd = { x: w.x2, y: w.y2 };
        } else if (!segAtP1 && d12 < eps) {
            segAtP1 = w;
            p1OuterEnd = { x: w.x1, y: w.y1 };
        } else if (!segAtP2 && d21 < eps) {
            segAtP2 = w;
            p2OuterEnd = { x: w.x2, y: w.y2 };
        } else if (!segAtP2 && d22 < eps) {
            segAtP2 = w;
            p2OuterEnd = { x: w.x1, y: w.y1 };
        }
    }

    if (segAtP1 && segAtP2 && segAtP1 !== segAtP2) {
        const mergedWall = {
            x1: p1OuterEnd.x,
            y1: p1OuterEnd.y,
            x2: p2OuterEnd.x,
            y2: p2OuterEnd.y,
            type: segAtP1.type || 'wall',
            thickness: item.thickness || segAtP1.thickness || 'thin'
        };
        const idx1 = list.indexOf(segAtP1);
        if (idx1 > -1) list.splice(idx1, 1);
        const idx2 = list.indexOf(segAtP2);
        if (idx2 > -1) list.splice(idx2, 1);
        list.push(mergedWall);
    } else if (segAtP1) {
        if (Math.hypot(segAtP1.x1 - p1OuterEnd.x, segAtP1.y1 - p1OuterEnd.y) < 1) {
            segAtP1.x2 = p2.x;
            segAtP1.y2 = p2.y;
        } else {
            segAtP1.x1 = p2.x;
            segAtP1.y1 = p2.y;
        }
    } else if (segAtP2) {
        if (Math.hypot(segAtP2.x1 - p2OuterEnd.x, segAtP2.y1 - p2OuterEnd.y) < 1) {
            segAtP2.x2 = p1.x;
            segAtP2.y2 = p1.y;
        } else {
            segAtP2.x1 = p1.x;
            segAtP2.y1 = p1.y;
        }
    } else {
        list.push({
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            type: 'wall',
            thickness: item.thickness || 'thin'
        });
    }
}

function drawRooms() {
    state.rooms.forEach((room) => {
        ctx.fillStyle = room.vastuInfo.color === 'green' ? '#16a34a' :
            (room.vastuInfo.color === 'red' ? '#dc2626' :
            (room.vastuInfo.color === 'blue' ? '#3b82f6' : '#ca8a04'));
        ctx.beginPath();
        ctx.arc(room.x, room.y, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(room.type.charAt(0), room.x, room.y);

        ctx.fillStyle = '#1f2937';
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillText(room.type, room.x, room.y + 22);
    });
}

function drawStaticDimensions() {
    if (state.layers && state.layers.dimensions && !state.layers.dimensions.visible) return;
    if (state.showDimensions === false) return;
    if (state.step === 1 && state.plotType === 'polygon') return; // Handled by drawPolygonPlotEditor2D with W1..Wn handles
    ctx.fillStyle = '#0f766e';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const drawDim = (x1, y1, x2, y2, offset, isLocked = false) => {
        if (!isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2)) return;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const dist = Math.hypot(dx, dy);
        const ppf = (state.pixelsPerFoot && isFinite(state.pixelsPerFoot) && state.pixelsPerFoot > 0) ? state.pixelsPerFoot : 15;
        const distFt = (dist / ppf).toFixed(1);
        if (distFt < 0.5) return;
        const midX = x1 + dx / 2;
        const midY = y1 + dy / 2;
        const angle = Math.atan2(dy, dx);

        const textX = midX - Math.sin(angle) * offset;
        const textY = midY + Math.cos(angle) * offset;

        ctx.save();
        ctx.translate(textX, textY);
        ctx.fillStyle = isLocked ? 'rgba(243, 232, 255, 0.95)' : 'rgba(255, 255, 255, 0.88)';
        const labelText = (isLocked ? '🔒 ' : '') + distFt + ' ft';
        const w = ctx.measureText(labelText).width + 12;
        ctx.fillRect(-w / 2, -10, w, 20);
        ctx.strokeStyle = isLocked ? '#9333ea' : '#0f766e';
        ctx.lineWidth = 1;
        ctx.strokeRect(-w / 2, -10, w, 20);
        ctx.fillStyle = isLocked ? '#7e22ce' : '#0f766e';
        ctx.fillText(labelText, 0, 0);
        ctx.restore();
    };

    if (state.boundaryPolygon && state.boundaryPolygon.length >= 3) {
        const p = state.boundaryPolygon;
        const n = p.length;
        for (let i = 0; i < n; i++) {
            const next = (i + 1) % n;
            drawDim(p[i].x, p[i].y, p[next].x, p[next].y, 25);
        }
    }
    if (state.partitions && Array.isArray(state.partitions)) {
        state.partitions.forEach(w => {
            if (!w || w.isDeleted) return;
            if (w.type === 'wall' || w.type === 'balcony_wall') {
                drawDim(w.x1, w.y1, w.x2, w.y2, 15, !!w.isLocked);
            }
        });
    }
}

function drawMeasurementLine(m, isLive = false) {
    if (!m || !ctx) return;
    if (state.layers && state.layers.dimensions && !state.layers.dimensions.visible && !isLive) return;
    const x1 = Number(m.x1), y1 = Number(m.y1);
    const x2 = Number(m.x2), y2 = Number(m.y2);
    if (!isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2)) return;
    const dist = Math.hypot(x2 - x1, y2 - y1);
    if (!isFinite(dist) || dist < 2) return;

    const zoom = (state.zoom && isFinite(state.zoom) && state.zoom > 0) ? state.zoom : 1;
    const ppf = (state.pixelsPerFoot && isFinite(state.pixelsPerFoot) && state.pixelsPerFoot > 0) ? state.pixelsPerFoot : 15;

    const ftVal = m.distFt || (dist / ppf).toFixed(1);
    const totalInches = Math.round((dist / ppf) * 12);
    const ftPart = Math.floor(totalInches / 12);
    const inPart = totalInches % 12;
    const formattedText = `${ftVal} ft (${ftPart}' ${inPart}")`;

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const tickLen = 7 / zoom;

    ctx.save();
    try {
        // Magenta / Pink dashed measurement dimension line
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.strokeStyle = isLive ? '#f43f5e' : '#db2777';
        ctx.lineWidth = 2 / zoom;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Perpendicular anchor tick bars at both endpoints
        ctx.setLineDash([]);
        ctx.lineWidth = 2 / zoom;
        ctx.beginPath();
        ctx.moveTo(x1 - nx * tickLen, y1 - ny * tickLen);
        ctx.lineTo(x1 + nx * tickLen, y1 + ny * tickLen);
        ctx.moveTo(x2 - nx * tickLen, y2 - ny * tickLen);
        ctx.lineTo(x2 + nx * tickLen, y2 + ny * tickLen);
        ctx.stroke();

        // Anchor endpoint dots
        const dotRadius = 3.5 / zoom;
        ctx.fillStyle = '#db2777';
        ctx.beginPath();
        ctx.arc(x1, y1, dotRadius, 0, Math.PI * 2);
        ctx.arc(x2, y2, dotRadius, 0, Math.PI * 2);
        ctx.fill();

        // Rounded rectangular badge pill at midpoint
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;

        const fontSize = Math.max(10, 11 / zoom);
        ctx.font = `bold ${fontSize}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const textMetrics = ctx.measureText(formattedText);
        const pillPadX = 8 / zoom;
        const pillPadY = 4 / zoom;
        const pillW = textMetrics.width + pillPadX * 2;
        const pillH = (14 / zoom) + pillPadY * 2;
        const radius = pillH / 2;

        ctx.save();
        try {
            ctx.translate(midX, midY);

            // Pill drop shadow
            ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
            ctx.shadowBlur = 6;
            ctx.shadowOffsetY = 2;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            if (ctx.roundRect) {
                ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, radius);
            } else {
                ctx.rect(-pillW / 2, -pillH / 2, pillW, pillH);
            }
            ctx.fill();

            // Magenta badge pill border
            ctx.shadowColor = 'transparent';
            ctx.strokeStyle = '#db2777';
            ctx.lineWidth = 1.4 / zoom;
            ctx.stroke();

            // Label text inside badge pill
            ctx.fillStyle = '#be185d';
            ctx.fillText(formattedText, 0, 0);
        } finally {
            ctx.restore();
        }
    } finally {
        ctx.restore();
    }
}

// ----------------------------------------------------------------------------
// Architectural Staircase 2D Rendering & Hit-Testing
// ----------------------------------------------------------------------------

function isPointInStair(px, py, stair) {
    if (!stair) return false;
    const ppf = state.pixelsPerFoot || 15;
    const cx = stair.x !== undefined ? stair.x : (stair.x1 + stair.x2) / 2;
    const cy = stair.y !== undefined ? stair.y : (stair.y1 + stair.y2) / 2;
    const w = (stair.widthFt || 6.5) * ppf;
    const l = (stair.lengthFt || 10.5) * ppf;

    // Transform point into local un-rotated stair coordinate space
    const rad = -((stair.rotation || 0) * Math.PI) / 180;
    const dx = px - cx;
    const dy = py - cy;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);

    const margin = 10 / state.zoom;
    return (lx >= -w / 2 - margin && lx <= w / 2 + margin &&
            ly >= -l / 2 - margin && ly <= l / 2 + margin);
}

function drawStaircase2D(asset, isGhost = false) {
    const ppf = state.pixelsPerFoot || 15;
    ctx.save();

    const cx = asset.x !== undefined ? asset.x : (asset.x1 + asset.x2) / 2;
    const cy = asset.y !== undefined ? asset.y : (asset.y1 + asset.y2) / 2;
    const rot = asset.rotation || 0;
    const isFlipped = !!asset.flip;
    const layout = asset.layout || 'u_shape';
    const numSteps = asset.numSteps || 20;
    const fwFt = asset.flightWidthFt || 3.0;
    const fw = fwFt * ppf;
    const isSelected = !isGhost && state.selectedObj && state.selectedObj.item === asset;

    ctx.translate(cx, cy);
    ctx.rotate((rot * Math.PI) / 180);
    if (isFlipped) ctx.scale(-1, 1);

    if (isGhost) {
        ctx.globalAlpha = 0.65;
    }

    if (layout === 'u_shape') {
        const wellGapFt = 0.5;
        const wellGap = wellGapFt * ppf;
        const totalW = fw * 2 + wellGap;
        const treadsPerFlight = Math.max(1, Math.floor(numSteps / 2) - 1);
        const treadFt = 10 / 12;
        const flightRun = treadsPerFlight * treadFt * ppf;
        const landingDepth = 3.0 * ppf;
        const totalL = landingDepth + flightRun;

        const leftX = -totalW / 2;
        const topY = -totalL / 2; // Mid-landing is at top (5'6" elevation)
        const flight1Left = leftX;
        const flight1Right = leftX + fw;
        const flight2Left = leftX + fw + wellGap;
        const flight2Right = leftX + totalW;

        // 1. Staircase Footprint Background
        ctx.fillStyle = isGhost ? 'rgba(251, 191, 36, 0.25)' : (isSelected ? 'rgba(217, 119, 6, 0.15)' : 'rgba(248, 250, 252, 0.95)');
        ctx.strokeStyle = isSelected ? '#2563eb' : (isGhost ? '#d97706' : '#78350f');
        ctx.lineWidth = (isSelected ? 2.5 : 1.8) / state.zoom;
        ctx.beginPath();
        ctx.rect(leftX, topY, totalW, totalL);
        ctx.fill();
        ctx.stroke();

        // 2. Mid-Landing Slab (at Top, 5'6" elevation)
        ctx.fillStyle = isSelected ? 'rgba(251, 191, 36, 0.35)' : '#fef3c7';
        ctx.beginPath();
        ctx.rect(leftX, topY, totalW, landingDepth);
        ctx.fill();
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.2 / state.zoom;
        ctx.stroke();

        // Landing label
        ctx.fillStyle = '#92400e';
        ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText("MID-LANDING (5'6\")", 0, topY + landingDepth / 2);

        // 3. Central Well Gap (Opening between flights)
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.rect(-wellGap / 2, topY + landingDepth, wellGap, flightRun);
        ctx.fill();
        ctx.strokeStyle = '#94a3b8';
        ctx.stroke();

        // 4. Flight 1 Treads (Going UP from bottom-left to mid-landing)
        const stepDy = flightRun / treadsPerFlight;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.2 / state.zoom;
        for (let i = 1; i <= treadsPerFlight; i++) {
            const sy = topY + landingDepth + (i - 1) * stepDy;
            ctx.beginPath();
            ctx.moveTo(flight1Left, sy);
            ctx.lineTo(flight1Right, sy);
            ctx.stroke();
        }

        // 5. Flight 2 Treads (Going UP from mid-landing to upper floor, right side)
        for (let i = 1; i <= treadsPerFlight; i++) {
            const sy = topY + landingDepth + (i - 1) * stepDy;
            ctx.beginPath();
            ctx.moveTo(flight2Left, sy);
            ctx.lineTo(flight2Right, sy);
            ctx.stroke();
        }

        // 6. Walking Direction Line & Arrow (Flight 1 UP -> Turn 180° -> Flight 2 UP)
        const f1MidX = flight1Left + fw / 2;
        const f2MidX = flight2Left + fw / 2;
        const startWalkY = topY + totalL - 4 / state.zoom;
        const turnWalkY = topY + landingDepth / 2;

        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.beginPath();
        ctx.moveTo(f1MidX, startWalkY);
        ctx.lineTo(f1MidX, turnWalkY);
        ctx.arc(0, turnWalkY, (wellGap + fw) / 2, Math.PI, 0, false);
        ctx.lineTo(f2MidX, startWalkY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Start circle at entrance
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.arc(f1MidX, startWalkY, 3.5 / state.zoom, 0, Math.PI * 2);
        ctx.fill();

        // Arrow head at exit
        const arrowSize = 6 / state.zoom;
        ctx.beginPath();
        ctx.moveTo(f2MidX, startWalkY);
        ctx.lineTo(f2MidX - arrowSize * 0.7, startWalkY - arrowSize);
        ctx.lineTo(f2MidX + arrowSize * 0.7, startWalkY - arrowSize);
        ctx.closePath();
        ctx.fill();

        // UP / 11' Text labels
        ctx.fillStyle = '#1e3a8a';
        ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('UP', f1MidX, startWalkY + 12 / state.zoom);
        ctx.fillText('11\'', f2MidX, startWalkY + 12 / state.zoom);

        // Ceiling Void Cutout Indicator
        if (asset.autoCutout !== false) {
            ctx.save();
            ctx.strokeStyle = '#f59e0b';
            ctx.setLineDash([5 / state.zoom, 3 / state.zoom]);
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(leftX - 3, topY - 3, totalW + 6, totalL + 6);
            ctx.restore();
        }

    } else if (layout === 'l_shape') {
        const treadsPerFlight = Math.max(1, Math.floor(numSteps / 2) - 1);
        const treadFt = 10 / 12;
        const flightRun = treadsPerFlight * treadFt * ppf;
        const totalW = fw + flightRun;
        const totalL = fw + flightRun;

        const leftX = -totalW / 2;
        const topY = -totalL / 2;

        // Background
        ctx.fillStyle = isGhost ? 'rgba(251, 191, 36, 0.25)' : (isSelected ? 'rgba(217, 119, 6, 0.15)' : 'rgba(248, 250, 252, 0.95)');
        ctx.strokeStyle = isSelected ? '#2563eb' : (isGhost ? '#d97706' : '#78350f');
        ctx.lineWidth = (isSelected ? 2.5 : 1.8) / state.zoom;

        // L-Shape polygon outline
        ctx.beginPath();
        ctx.moveTo(leftX, topY);
        ctx.lineTo(leftX + totalW, topY);
        ctx.lineTo(leftX + totalW, topY + fw);
        ctx.lineTo(leftX + fw, topY + fw);
        ctx.lineTo(leftX + fw, topY + totalL);
        ctx.lineTo(leftX, topY + totalL);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Corner Landing Slab at (leftX, topY) of size fw x fw
        ctx.fillStyle = isSelected ? 'rgba(251, 191, 36, 0.35)' : '#fef3c7';
        ctx.fillRect(leftX, topY, fw, fw);
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.2 / state.zoom;
        ctx.strokeRect(leftX, topY, fw, fw);

        ctx.fillStyle = '#92400e';
        ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('LANDING', leftX + fw / 2, topY + fw / 2);

        // Flight 1 Treads (Vertical from bottom to corner landing)
        const stepDy = flightRun / treadsPerFlight;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.2 / state.zoom;
        for (let i = 1; i <= treadsPerFlight; i++) {
            const sy = topY + fw + (i - 1) * stepDy;
            ctx.beginPath();
            ctx.moveTo(leftX, sy);
            ctx.lineTo(leftX + fw, sy);
            ctx.stroke();
        }

        // Flight 2 Treads (Horizontal from corner landing to right)
        const stepDx = flightRun / treadsPerFlight;
        for (let i = 1; i <= treadsPerFlight; i++) {
            const sx = leftX + fw + (i - 1) * stepDx;
            ctx.beginPath();
            ctx.moveTo(sx, topY);
            ctx.lineTo(sx, topY + fw);
            ctx.stroke();
        }

        // Walking Direction Arrow (UP along Flight 1, turn 90°, continue along Flight 2)
        const walkX1 = leftX + fw / 2;
        const walkY1 = topY + totalL - 4 / state.zoom;
        const walkTurnX = leftX + fw / 2;
        const walkTurnY = topY + fw / 2;
        const walkEndX = leftX + totalW - 4 / state.zoom;
        const walkEndY = topY + fw / 2;

        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.beginPath();
        ctx.moveTo(walkX1, walkY1);
        ctx.lineTo(walkTurnX, walkTurnY);
        ctx.lineTo(walkEndX, walkEndY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Start circle
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.arc(walkX1, walkY1, 3.5 / state.zoom, 0, Math.PI * 2);
        ctx.fill();

        // Arrowhead at end
        const arrowSize = 6 / state.zoom;
        ctx.beginPath();
        ctx.moveTo(walkEndX, walkEndY);
        ctx.lineTo(walkEndX - arrowSize, walkEndY - arrowSize * 0.7);
        ctx.lineTo(walkEndX - arrowSize, walkEndY + arrowSize * 0.7);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#1e3a8a';
        ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('UP', walkX1, walkY1 + 12 / state.zoom);

        // Ceiling Void Cutout Indicator
        if (asset.autoCutout !== false) {
            ctx.save();
            ctx.strokeStyle = '#f59e0b';
            ctx.setLineDash([5 / state.zoom, 3 / state.zoom]);
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(leftX - 3, topY - 3, totalW + 6, totalL + 6);
            ctx.restore();
        }

    } else if (layout === 'dog_legged') {
        const totalW = fw * 2; // Touching flights (zero well gap)
        const treadsPerFlight = Math.max(1, Math.floor(numSteps / 2) - 1);
        const treadFt = 10 / 12;
        const flightRun = treadsPerFlight * treadFt * ppf;
        const landingDepth = 3.0 * ppf;
        const totalL = landingDepth + flightRun;

        const leftX = -totalW / 2;
        const topY = -totalL / 2;
        const flight1Left = leftX;
        const flight1Right = leftX + fw;
        const flight2Left = leftX + fw;
        const flight2Right = leftX + totalW;

        // Footprint
        ctx.fillStyle = isGhost ? 'rgba(251, 191, 36, 0.25)' : (isSelected ? 'rgba(217, 119, 6, 0.15)' : 'rgba(248, 250, 252, 0.95)');
        ctx.strokeStyle = isSelected ? '#2563eb' : (isGhost ? '#d97706' : '#78350f');
        ctx.lineWidth = (isSelected ? 2.5 : 1.8) / state.zoom;
        ctx.fillRect(leftX, topY, totalW, totalL);
        ctx.strokeRect(leftX, topY, totalW, totalL);

        // Half-turn Landing Slab at top
        ctx.fillStyle = isSelected ? 'rgba(251, 191, 36, 0.35)' : '#fef3c7';
        ctx.fillRect(leftX, topY, totalW, landingDepth);
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.2 / state.zoom;
        ctx.strokeRect(leftX, topY, totalW, landingDepth);

        ctx.fillStyle = '#92400e';
        ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText("HALF-TURN LANDING (5'6\")", 0, topY + landingDepth / 2);

        // Central divider stringer between the 2 touching flights
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2 / state.zoom;
        ctx.beginPath();
        ctx.moveTo(0, topY + landingDepth);
        ctx.lineTo(0, topY + totalL);
        ctx.stroke();

        // Treads for Flight 1 (Left) and Flight 2 (Right)
        const stepDy = flightRun / treadsPerFlight;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.2 / state.zoom;
        for (let i = 1; i <= treadsPerFlight; i++) {
            const sy = topY + landingDepth + (i - 1) * stepDy;
            ctx.beginPath();
            ctx.moveTo(flight1Left, sy); ctx.lineTo(flight1Right, sy);
            ctx.moveTo(flight2Left, sy); ctx.lineTo(flight2Right, sy);
            ctx.stroke();
        }

        // Dog-legged 180° Walk Arrow
        const f1MidX = flight1Left + fw / 2;
        const f2MidX = flight2Left + fw / 2;
        const startWalkY = topY + totalL - 4 / state.zoom;
        const turnWalkY = topY + landingDepth / 2;

        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.beginPath();
        ctx.moveTo(f1MidX, startWalkY);
        ctx.lineTo(f1MidX, turnWalkY);
        ctx.arc(0, turnWalkY, fw / 2, Math.PI, 0, false);
        ctx.lineTo(f2MidX, startWalkY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#2563eb';
        ctx.beginPath(); ctx.arc(f1MidX, startWalkY, 3.5 / state.zoom, 0, Math.PI * 2); ctx.fill();
        const arrowSize = 6 / state.zoom;
        ctx.beginPath();
        ctx.moveTo(f2MidX, startWalkY);
        ctx.lineTo(f2MidX - arrowSize * 0.7, startWalkY - arrowSize);
        ctx.lineTo(f2MidX + arrowSize * 0.7, startWalkY - arrowSize);
        ctx.closePath(); ctx.fill();

        ctx.fillStyle = '#1e3a8a';
        ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('UP', f1MidX, startWalkY + 12 / state.zoom);
        ctx.fillText('11\'', f2MidX, startWalkY + 12 / state.zoom);

        if (asset.autoCutout !== false) {
            ctx.save();
            ctx.strokeStyle = '#f59e0b';
            ctx.setLineDash([5 / state.zoom, 3 / state.zoom]);
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(leftX - 3, topY - 3, totalW + 6, totalL + 6);
            ctx.restore();
        }

    } else if (layout === 'spiral') {
        const radius = fw;
        const poleRadius = 0.35 * ppf;

        // Circular footprint
        ctx.fillStyle = isGhost ? 'rgba(251, 191, 36, 0.25)' : (isSelected ? 'rgba(217, 119, 6, 0.15)' : 'rgba(248, 250, 252, 0.95)');
        ctx.strokeStyle = isSelected ? '#2563eb' : (isGhost ? '#d97706' : '#78350f');
        ctx.lineWidth = (isSelected ? 2.5 : 1.8) / state.zoom;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Radiating winder treads
        const spiralSteps = Math.min(18, numSteps || 16);
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.2 / state.zoom;
        for (let i = 0; i < spiralSteps; i++) {
            const th = (i / spiralSteps) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(th) * poleRadius, Math.sin(th) * poleRadius);
            ctx.lineTo(Math.cos(th) * radius, Math.sin(th) * radius);
            ctx.stroke();
        }

        // Center pole
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(0, 0, poleRadius, 0, Math.PI * 2);
        ctx.fill();

        // Spiral UP Arrow
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2 / state.zoom;
        ctx.setLineDash([3 / state.zoom, 3 / state.zoom]);
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.65, 0, Math.PI * 1.6, false);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#1e3a8a';
        ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('UP', radius * 0.65, 12 / state.zoom);

        if (asset.autoCutout !== false) {
            ctx.save();
            ctx.strokeStyle = '#f59e0b';
            ctx.setLineDash([5 / state.zoom, 3 / state.zoom]);
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.beginPath();
            ctx.arc(0, 0, radius + 4, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

    } else { // straight
        const treads = Math.max(1, numSteps - 1);
        const treadFt = 10 / 12;
        const totalL = treads * treadFt * ppf;
        const totalW = fw;

        const leftX = -totalW / 2;
        const topY = -totalL / 2;

        // Background
        ctx.fillStyle = isGhost ? 'rgba(251, 191, 36, 0.25)' : (isSelected ? 'rgba(217, 119, 6, 0.15)' : 'rgba(248, 250, 252, 0.95)');
        ctx.strokeStyle = isSelected ? '#2563eb' : (isGhost ? '#d97706' : '#78350f');
        ctx.lineWidth = (isSelected ? 2.5 : 1.8) / state.zoom;
        ctx.strokeRect(leftX, topY, totalW, totalL);
        ctx.fillRect(leftX, topY, totalW, totalL);

        // Treads
        const stepDy = totalL / treads;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.2 / state.zoom;
        for (let i = 1; i < treads; i++) {
            const sy = topY + i * stepDy;
            ctx.beginPath();
            ctx.moveTo(leftX, sy);
            ctx.lineTo(leftX + totalW, sy);
            ctx.stroke();
        }

        // Side stringers
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 2.5 / state.zoom;
        ctx.beginPath();
        ctx.moveTo(leftX, topY); ctx.lineTo(leftX, topY + totalL);
        ctx.moveTo(leftX + totalW, topY); ctx.lineTo(leftX + totalW, topY + totalL);
        ctx.stroke();

        // Walking arrow from bottom to top
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.beginPath();
        ctx.moveTo(0, topY + totalL - 4 / state.zoom);
        ctx.lineTo(0, topY + 6 / state.zoom);
        ctx.stroke();
        ctx.setLineDash([]);

        // Start circle
        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.arc(0, topY + totalL - 4 / state.zoom, 3.5 / state.zoom, 0, Math.PI * 2);
        ctx.fill();

        // Arrowhead
        const arrowSize = 6 / state.zoom;
        ctx.beginPath();
        ctx.moveTo(0, topY + 6 / state.zoom);
        ctx.lineTo(-arrowSize * 0.7, topY + 6 / state.zoom + arrowSize);
        ctx.lineTo(arrowSize * 0.7, topY + 6 / state.zoom + arrowSize);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#1e3a8a';
        ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('UP', 0, topY + totalL + 12 / state.zoom);

        // Ceiling Void Cutout Indicator
        if (asset.autoCutout !== false) {
            ctx.save();
            ctx.strokeStyle = '#f59e0b';
            ctx.setLineDash([5 / state.zoom, 3 / state.zoom]);
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(leftX - 3, topY - 3, totalW + 6, totalL + 6);
            ctx.restore();
        }
    }

    // Badge label showing Type and Steps
    const badgeText = `${layout.toUpperCase().replace('_', '-')} (${numSteps} Steps | 11')`;
    ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
    const bw = ctx.measureText(badgeText).width + 8;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillRect(-bw / 2, -10 / state.zoom, bw, 20 / state.zoom);
    ctx.fillStyle = '#78350f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 0, 0);

    ctx.restore();
}

// ----------------------------------------------------------------------------
// Structural Pillar / Column 2D Helpers & Snap Logic
// ----------------------------------------------------------------------------

function getPillarSnapPoint(rawX, rawY) {
    const ppf = state.pixelsPerFoot || 15;
    const threshold = 18 / state.zoom;

    // 1. Check Wall Corners / Endpoints (Highest Priority)
    const allWalls = [...(state.outerWalls || []), ...(state.partitions || [])];
    let bestCorner = null;
    let minCornerDist = threshold;

    allWalls.forEach(w => {
        const d1 = Math.hypot(rawX - w.x1, rawY - w.y1);
        if (d1 < minCornerDist) {
            minCornerDist = d1;
            bestCorner = { x: w.x1, y: w.y1 };
        }
        const d2 = Math.hypot(rawX - w.x2, rawY - w.y2);
        if (d2 < minCornerDist) {
            minCornerDist = d2;
            bestCorner = { x: w.x2, y: w.y2 };
        }
    });

    if (state.boundaryPolygon && state.boundaryPolygon.length === 4) {
        state.boundaryPolygon.forEach(pt => {
            const d = Math.hypot(rawX - pt.x, rawY - pt.y);
            if (d < minCornerDist) {
                minCornerDist = d;
                bestCorner = { x: pt.x, y: pt.y };
            }
        });
    }

    if (bestCorner) return { x: bestCorner.x, y: bestCorner.y, snapped: 'corner' };

    // 2. Check Wall Lines (Middle Snapping)
    const wallSnap = getClosestWall(rawX, rawY, 16);
    if (wallSnap) {
        return { x: wallSnap.projX, y: wallSnap.projY, snapped: 'wall' };
    }

    // 3. Grid Snapping (1-foot grid in pixels)
    const gridX = Math.round(rawX / ppf) * ppf;
    const gridY = Math.round(rawY / ppf) * ppf;
    return { x: gridX, y: gridY, snapped: 'grid' };
}

function drawPillar2D(pillar, isGhost = false) {
    const ppf = state.pixelsPerFoot || 15;
    const isQuad = (pillar.subType === 'quad');
    const rotRad = ((pillar.rotation || 0) * Math.PI) / 180;

    ctx.save();
    ctx.translate(pillar.x, pillar.y);
    ctx.rotate(rotRad);

    if (isQuad) {
        const wPx = (pillar.w || 1.0) * ppf;
        const dPx = (pillar.d || 2.0) * ppf;
        const halfW = wPx / 2;
        const halfD = dPx / 2;

        if (isGhost) {
            ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
            ctx.strokeStyle = '#6366f1';
            ctx.lineWidth = 2 / state.zoom;
            ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
            ctx.fillRect(-halfW, -halfD, wPx, dPx);
            ctx.strokeRect(-halfW, -halfD, wPx, dPx);
            ctx.setLineDash([]);
        } else {
            // Solid dark-slate rectangle
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(-halfW, -halfD, wPx, dPx);
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(-halfW, -halfD, wPx, dPx);

            // Structural Crosshatch ("X")
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 1.2 / state.zoom;
            ctx.beginPath();
            ctx.moveTo(-halfW, -halfD);
            ctx.lineTo(halfW, halfD);
            ctx.moveTo(halfW, -halfD);
            ctx.lineTo(-halfW, halfD);
            ctx.stroke();

            // Label badge
            if (state.showDimensions && state.zoom >= 0.75) {
                ctx.fillStyle = '#cbd5e1';
                ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const label = `${pillar.w || 1}x${pillar.d || 2}'`;
                ctx.fillText(label, 0, 0);
            }
        }
    } else {
        // Circular pillar
        const rPx = (pillar.radius || 0.75) * ppf;

        if (isGhost) {
            ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
            ctx.strokeStyle = '#6366f1';
            ctx.lineWidth = 2 / state.zoom;
            ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
            ctx.beginPath();
            ctx.arc(0, 0, rPx, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.setLineDash([]);
        } else {
            // Solid dark-slate circle
            ctx.fillStyle = '#1e293b';
            ctx.beginPath();
            ctx.arc(0, 0, rPx, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.stroke();

            // Center Crosshair
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 1.2 / state.zoom;
            ctx.beginPath();
            ctx.moveTo(-rPx * 0.75, 0);
            ctx.lineTo(rPx * 0.75, 0);
            ctx.moveTo(0, -rPx * 0.75);
            ctx.lineTo(0, rPx * 0.75);
            ctx.stroke();

            // Center small circle
            ctx.beginPath();
            ctx.arc(0, 0, Math.max(1.5, rPx * 0.15), 0, Math.PI * 2);
            ctx.fillStyle = '#f8fafc';
            ctx.fill();

            // Label badge
            if (state.showDimensions && state.zoom >= 0.75) {
                ctx.fillStyle = '#cbd5e1';
                ctx.font = `bold ${Math.max(7, 8 / state.zoom)}px Inter, sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const label = `ø${pillar.diameter || (pillar.radius * 2) || 1.5}'`;
                ctx.fillText(label, 0, -rPx - (6 / state.zoom));
            }
        }
    }

    ctx.restore();
}

function isPointInPillar(px, py, p) {
    const ppf = state.pixelsPerFoot || 15;
    const dx = px - p.x;
    const dy = py - p.y;
    const rotRad = (-(p.rotation || 0) * Math.PI) / 180;
    const lx = dx * Math.cos(rotRad) - dy * Math.sin(rotRad);
    const ly = dx * Math.sin(rotRad) + dy * Math.cos(rotRad);

    if (p.subType === 'circle') {
        const r = (p.radius || 0.75) * ppf + (6 / state.zoom);
        return Math.hypot(dx, dy) <= r;
    } else {
        const hw = ((p.w || 1.0) * ppf) / 2 + (6 / state.zoom);
        const hd = ((p.d || 2.0) * ppf) / 2 + (6 / state.zoom);
        return Math.abs(lx) <= hw && Math.abs(ly) <= hd;
    }
}

// ----------------------------------------------------------------------------
// MEP (Mechanical, Electrical, Plumbing & Sanitary) 2D CAD Engine
// ----------------------------------------------------------------------------

function isPointInMep(px, py, m) {
    const ppf = state.pixelsPerFoot || 15;
    const threshold = (m.type === 'mep_septic_tank' || m.type === 'mep_overhead_tank') ? (2.5 * ppf) : (1.6 * ppf);
    return Math.hypot(px - m.x, py - m.y) <= (threshold + 5 / state.zoom);
}

function rotateCurrentMep(deltaDeg = 90) {
    if (state.selectedObj && state.selectedObj.item && state.selectedObj.item.type && state.selectedObj.item.type.startsWith('mep_')) {
        saveHistory();
        state.selectedObj.item.rotation = ((state.selectedObj.item.rotation || 0) + deltaDeg) % 360;
        draw2D();
        if (state.step === 6 && typeof generate3D === 'function') generate3D();
    }
}
window.rotateCurrentMep = rotateCurrentMep;

function drawMepAsset2D(m, isGhost = false) {
    const ppf = state.pixelsPerFoot || 15;
    const rotRad = ((m.rotation || 0) * Math.PI) / 180;

    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(rotRad);

    const isSelected = (!isGhost && state.selectedObj && state.selectedObj.item === m);

    // If selected in edit mode, draw soft selection glow ring
    if (isSelected) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 2.2 * ppf, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(20, 184, 166, 0.15)';
        ctx.fill();
        ctx.strokeStyle = '#0d9488';
        ctx.lineWidth = 1.5 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.stroke();
        ctx.restore();
    }

    if (isGhost) {
        ctx.globalAlpha = 0.6;
    }

    switch (m.type) {
        case 'mep_ceiling_fan': {
            const sweepR = 1.8 * ppf;
            // Sweep circle dashed
            ctx.beginPath();
            ctx.arc(0, 0, sweepR, 0, Math.PI * 2);
            ctx.strokeStyle = isGhost ? '#60a5fa' : '#0284c7';
            ctx.lineWidth = 1 / state.zoom;
            ctx.setLineDash([3 / state.zoom, 2 / state.zoom]);
            ctx.stroke();
            ctx.setLineDash([]);

            // 3 Blades at 0, 120, 240 deg
            for (let i = 0; i < 3; i++) {
                const bAngle = (i * 120 * Math.PI) / 180;
                ctx.save();
                ctx.rotate(bAngle);
                ctx.beginPath();
                ctx.moveTo(0.3 * ppf, -0.15 * ppf);
                ctx.lineTo(sweepR - 0.1 * ppf, -0.22 * ppf);
                ctx.quadraticCurveTo(sweepR + 0.1 * ppf, 0, sweepR - 0.1 * ppf, 0.22 * ppf);
                ctx.lineTo(0.3 * ppf, 0.15 * ppf);
                ctx.closePath();
                ctx.fillStyle = isGhost ? '#93c5fd' : '#38bdf8';
                ctx.fill();
                ctx.strokeStyle = '#0284c7';
                ctx.lineWidth = 1 / state.zoom;
                ctx.stroke();
                ctx.restore();
            }

            // Motor Hub
            ctx.beginPath();
            ctx.arc(0, 0, 0.45 * ppf, 0, Math.PI * 2);
            ctx.fillStyle = '#0284c7';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.stroke();

            // Center Pin
            ctx.beginPath();
            ctx.arc(0, 0, 0.15 * ppf, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();

            // Label
            if (state.zoom >= 0.7) {
                ctx.fillStyle = '#0369a1';
                ctx.font = `bold ${Math.max(7, 8 / state.zoom)}px Inter, sans-serif`;
                ctx.textAlign = 'center';
                ctx.fillText('FAN', 0, -sweepR - 3 / state.zoom);
            }
            break;
        }

        case 'mep_wall_ac': {
            const w = 3.2 * ppf, h = 0.9 * ppf;
            ctx.fillStyle = '#f0fdf4';
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeStyle = '#16a34a';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(-w / 2, -h / 2, w, h);

            // Louvers
            ctx.strokeStyle = '#86efac';
            ctx.lineWidth = 1 / state.zoom;
            for (let lx = -w / 2 + 0.3 * ppf; lx < w / 2 - 0.2 * ppf; lx += 0.4 * ppf) {
                ctx.beginPath();
                ctx.moveTo(lx, -h / 4);
                ctx.lineTo(lx, h / 4);
                ctx.stroke();
            }

            // Green power LED
            ctx.beginPath();
            ctx.arc(w / 2 - 0.3 * ppf, 0, 2 / state.zoom, 0, Math.PI * 2);
            ctx.fillStyle = '#22c55e';
            ctx.fill();

            // Label
            ctx.fillStyle = '#15803d';
            ctx.font = `bold ${Math.max(7, 8 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('AC', 0, 0);
            break;
        }

        case 'mep_switchboard': {
            const w = 1.2 * ppf, h = 0.5 * ppf;
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeStyle = '#ca8a04';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(-w / 2, -h / 2, w, h);

            // Switches
            for (let i = 0; i < 3; i++) {
                const sx = -w / 2 + 0.25 * ppf + i * 0.25 * ppf;
                ctx.fillStyle = '#854d0e';
                ctx.fillRect(sx - 1 / state.zoom, -h / 4, 2 / state.zoom, h / 2);
            }

            // Red indicator
            ctx.beginPath();
            ctx.arc(w / 2 - 0.2 * ppf, 0, 1.8 / state.zoom, 0, Math.PI * 2);
            ctx.fillStyle = '#ef4444';
            ctx.fill();

            // Label
            ctx.fillStyle = '#713f12';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText('SB', 0, -h / 2 - 2 / state.zoom);
            break;
        }

        case 'mep_light_ceiling': {
            const r = 0.6 * ppf;
            // Halo glow
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
            ctx.fill();

            // Center fixture
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fillStyle = '#fef08a';
            ctx.fill();
            ctx.strokeStyle = '#eab308';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.stroke();

            // 4 Rays
            ctx.strokeStyle = '#eab308';
            ctx.lineWidth = 1 / state.zoom;
            for (let a = 0; a < 4; a++) {
                const rad = (a * Math.PI) / 2;
                ctx.beginPath();
                ctx.moveTo(Math.cos(rad) * r, Math.sin(rad) * r);
                ctx.lineTo(Math.cos(rad) * (r * 1.6), Math.sin(rad) * (r * 1.6));
                ctx.stroke();
            }

            ctx.fillStyle = '#854d0e';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('L', 0, 0);
            break;
        }

        case 'mep_mcb_box': {
            const s = 1.4 * ppf;
            ctx.fillStyle = '#fed7aa';
            ctx.fillRect(-s / 2, -s / 2, s, s);
            ctx.strokeStyle = '#c2410c';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(-s / 2, -s / 2, s, s);

            // Diagonal slash
            ctx.beginPath();
            ctx.moveTo(-s / 2, -s / 2);
            ctx.lineTo(s / 2, s / 2);
            ctx.strokeStyle = '#ea580c';
            ctx.stroke();

            ctx.fillStyle = '#9a3412';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('DB', 0, 0);
            break;
        }

        case 'mep_wc': {
            // Cistern
            const cw = 1.6 * ppf, ch = 0.7 * ppf;
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(-cw / 2, -ch, cw, ch);
            ctx.strokeStyle = '#0284c7';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(-cw / 2, -ch, cw, ch);

            // Oval Bowl
            const bw = 0.65 * ppf, bl = 1.0 * ppf;
            ctx.beginPath();
            ctx.ellipse(0, 0.4 * ppf, bw, bl, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.strokeStyle = '#0284c7';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.stroke();

            // Inner water cavity
            ctx.beginPath();
            ctx.ellipse(0, 0.45 * ppf, bw * 0.6, bl * 0.6, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#e0f2fe';
            ctx.fill();

            // Label
            ctx.fillStyle = '#0369a1';
            ctx.font = `bold ${Math.max(7, 8 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('WC', 0, 0.45 * ppf);
            break;
        }

        case 'mep_wash_basin': {
            const w = 1.8 * ppf, d = 1.3 * ppf;
            ctx.beginPath();
            ctx.roundRect(-w / 2, -d / 2, w, d, [4, 4, 12, 12]);
            ctx.fillStyle = '#f8fafc';
            ctx.fill();
            ctx.strokeStyle = '#0891b2';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.stroke();

            // Basin inner bowl
            ctx.beginPath();
            ctx.ellipse(0, 0.1 * ppf, 0.65 * ppf, 0.45 * ppf, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#e0f2fe';
            ctx.fill();
            ctx.strokeStyle = '#06b6d4';
            ctx.lineWidth = 1 / state.zoom;
            ctx.stroke();

            // Faucet node
            ctx.beginPath();
            ctx.arc(0, -d / 2 + 0.25 * ppf, 2.5 / state.zoom, 0, Math.PI * 2);
            ctx.fillStyle = '#64748b';
            ctx.fill();

            // Label
            ctx.fillStyle = '#0e7490';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('WB', 0, 0.1 * ppf);
            break;
        }

        case 'mep_shower': {
            const r = 0.65 * ppf;
            // Wall arm
            ctx.beginPath();
            ctx.moveTo(0, -1.0 * ppf);
            ctx.lineTo(0, 0);
            ctx.strokeStyle = '#0284c7';
            ctx.lineWidth = 2 / state.zoom;
            ctx.stroke();

            // Rose
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fillStyle = '#e0f2fe';
            ctx.fill();
            ctx.strokeStyle = '#0284c7';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.stroke();

            // Spray dots
            for (let a = 0; a < 6; a++) {
                const rad = (a * 60 * Math.PI) / 180;
                ctx.beginPath();
                ctx.arc(Math.cos(rad) * 0.4 * r, Math.sin(rad) * 0.4 * r, 1.2 / state.zoom, 0, Math.PI * 2);
                ctx.fillStyle = '#0284c7';
                ctx.fill();
            }

            ctx.fillStyle = '#0369a1';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText('SH', 0, r + 4 / state.zoom);
            break;
        }

        case 'mep_drain_trap': {
            const s = 0.9 * ppf;
            ctx.fillStyle = '#f1f5f9';
            ctx.fillRect(-s / 2, -s / 2, s, s);
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(-s / 2, -s / 2, s, s);

            // Circular grate
            ctx.beginPath();
            ctx.arc(0, 0, s * 0.38, 0, Math.PI * 2);
            ctx.fillStyle = '#e2e8f0';
            ctx.fill();
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 1 / state.zoom;
            ctx.stroke();

            // Cross
            ctx.beginPath();
            ctx.moveTo(-s * 0.35, 0); ctx.lineTo(s * 0.35, 0);
            ctx.moveTo(0, -s * 0.35); ctx.lineTo(0, s * 0.35);
            ctx.stroke();

            ctx.fillStyle = '#475569';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText('FD', 0, -s / 2 - 2 / state.zoom);
            break;
        }

        case 'mep_kitchen_sink': {
            const w = 3.0 * ppf, d = 1.6 * ppf;
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(-w / 2, -d / 2, w, d);
            ctx.strokeStyle = '#059669';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(-w / 2, -d / 2, w, d);

            // Double Bowl
            const bw = 1.2 * ppf, bd = 1.2 * ppf;
            [-w / 4, w / 4].forEach(bx => {
                ctx.fillStyle = '#e0f2fe';
                ctx.fillRect(bx - bw / 2, -bd / 2, bw, bd);
                ctx.strokeStyle = '#0284c7';
                ctx.lineWidth = 1 / state.zoom;
                ctx.strokeRect(bx - bw / 2, -bd / 2, bw, bd);

                // Drain
                ctx.beginPath();
                ctx.arc(bx, 0, 2 / state.zoom, 0, Math.PI * 2);
                ctx.fillStyle = '#64748b';
                ctx.fill();
            });

            // Tap
            ctx.beginPath();
            ctx.arc(0, -d / 2 + 0.25 * ppf, 2.5 / state.zoom, 0, Math.PI * 2);
            ctx.fillStyle = '#059669';
            ctx.fill();

            ctx.fillStyle = '#047857';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText('SINK', 0, d / 2 + 5 / state.zoom);
            break;
        }

        case 'mep_overhead_tank': {
            const r = 2.0 * ppf;
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fillStyle = '#dbeafe';
            ctx.fill();
            ctx.strokeStyle = '#1e3a8a';
            ctx.lineWidth = 2 / state.zoom;
            ctx.stroke();

            // Inner rib circle
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.stroke();

            // 4 Rib lines
            ctx.beginPath();
            ctx.moveTo(-r, 0); ctx.lineTo(r, 0);
            ctx.moveTo(0, -r); ctx.lineTo(0, r);
            ctx.stroke();

            ctx.fillStyle = '#1e3a8a';
            ctx.font = `bold ${Math.max(7, 8 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('OHT (1000L)', 0, 0);
            break;
        }

        case 'mep_septic_tank': {
            const w = 4.5 * ppf, h = 3.0 * ppf;
            ctx.fillStyle = '#f5f5f4';
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeStyle = '#44403c';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.setLineDash([5 / state.zoom, 3 / state.zoom]);
            ctx.strokeRect(-w / 2, -h / 2, w, h);
            ctx.setLineDash([]);

            // 2 Manholes
            [-w / 4, w / 4].forEach(mx => {
                ctx.beginPath();
                ctx.arc(mx, 0, 0.6 * ppf, 0, Math.PI * 2);
                ctx.fillStyle = '#e7e5e4';
                ctx.fill();
                ctx.strokeStyle = '#78716c';
                ctx.lineWidth = 1 / state.zoom;
                ctx.stroke();
            });

            ctx.fillStyle = '#44403c';
            ctx.font = `bold ${Math.max(7, 8 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('SEPTIC TANK', 0, 0);
            break;
        }
    }

    ctx.restore();
}

function drawMepSchematicConnections(mepList) {
    if (!mepList || mepList.length === 0) return;

    // 1. Electrical Wiring Runs (Switchboard to Lights & Fans)
    const switchboards = mepList.filter(m => m.type === 'mep_switchboard');
    const fixtures = mepList.filter(m => m.type === 'mep_light_ceiling' || m.type === 'mep_ceiling_fan' || m.type === 'mep_wall_ac');

    switchboards.forEach(sb => {
        fixtures.forEach(fix => {
            const dist = Math.hypot(fix.x - sb.x, fix.y - sb.y);
            if (dist < 25 * state.pixelsPerFoot) {
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(sb.x, sb.y);
                const midX = (sb.x + fix.x) / 2 + (fix.y - sb.y) * 0.15;
                const midY = (sb.y + fix.y) / 2 - (fix.x - sb.x) * 0.15;
                ctx.quadraticCurveTo(midX, midY, fix.x, fix.y);
                ctx.strokeStyle = '#10b981';
                ctx.lineWidth = 1.5 / state.zoom;
                ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(midX, midY, 2 / state.zoom, 0, Math.PI * 2);
                ctx.fillStyle = '#059669';
                ctx.fill();
                ctx.restore();
            }
        });
    });

    // 2. Plumbing Lines (Cold Water Inlet & Drainage Outlets)
    const plumbingFixtures = mepList.filter(m => ['mep_wc', 'mep_wash_basin', 'mep_kitchen_sink', 'mep_shower'].includes(m.type));
    const drains = mepList.filter(m => m.type === 'mep_drain_trap');

    plumbingFixtures.forEach(fix => {
        ctx.save();
        // Cyan cold water inlet stub
        ctx.beginPath();
        ctx.arc(fix.x - 6 / state.zoom, fix.y - 6 / state.zoom, 2.5 / state.zoom, 0, Math.PI * 2);
        ctx.fillStyle = '#0ea5e9';
        ctx.fill();

        // Drainage line to nearest floor drain
        if (drains.length > 0) {
            let nearestDrain = null;
            let minDist = Infinity;
            drains.forEach(d => {
                const dist = Math.hypot(d.x - fix.x, d.y - fix.y);
                if (dist < minDist && dist < 20 * state.pixelsPerFoot) {
                    minDist = dist;
                    nearestDrain = d;
                }
            });
            if (nearestDrain) {
                ctx.beginPath();
                ctx.moveTo(fix.x, fix.y);
                ctx.lineTo(nearestDrain.x, nearestDrain.y);
                ctx.strokeStyle = '#ea580c';
                ctx.lineWidth = 1.2 / state.zoom;
                ctx.setLineDash([3 / state.zoom, 3 / state.zoom]);
                ctx.stroke();
            }
        }
        ctx.restore();
    });
}

// ----------------------------------------------------------------------------
// Exterior Compound Wall, Main Gate & Car Ramp 2D CAD Blueprint Engine
// ----------------------------------------------------------------------------
function drawCompoundYardAndRamp2D(ctx, cp, p, ppf) {
    if (!cp || cp.length !== 4) return;
    const doorSide = state.door || 'front';
    const cSettings = state.compound || {};

    // 1. Property Yard Plinth Fill
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cp[0].x, cp[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(cp[i].x, cp[i].y);
    ctx.closePath();
    ctx.fillStyle = '#f8fafc'; // Clean yard paving
    ctx.fill();

    // Subtle setback boundary guideline
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // 2. Car Parking Ramp (connecting from main gate to road)
    if (cSettings.addRamp !== false) {
        let A, B, nx, ny;
        if (doorSide === 'front') { A = cp[0]; B = cp[1]; nx = 0; ny = 1; }
        else if (doorSide === 'right') { A = cp[1]; B = cp[2]; nx = 1; ny = 0; }
        else if (doorSide === 'back') { A = cp[2]; B = cp[3]; nx = 0; ny = -1; }
        else { A = cp[3]; B = cp[0]; nx = -1; ny = 0; }

        const dx = B.x - A.x, dy = B.y - A.y;
        const len = Math.hypot(dx, dy);
        if (len > 5) {
            const tx = dx / len, ty = dy / len;
            const gateW = Math.min((cSettings.gateWidthFt || 9) * ppf, len - 3 * ppf);
            const midX = (A.x + B.x) / 2, midY = (A.y + B.y) / 2;

            const gp1x = midX - (gateW / 2) * tx, gp1y = midY - (gateW / 2) * ty;
            const gp2x = midX + (gateW / 2) * tx, gp2y = midY + (gateW / 2) * ty;
            const rampLen = 4.5 * ppf; // 4.5 ft slope into road

            const r1 = { x: gp1x, y: gp1y };
            const r2 = { x: gp2x, y: gp2y };
            const r3 = { x: gp2x + nx * rampLen, y: gp2y + ny * rampLen };
            const r4 = { x: gp1x + nx * rampLen, y: gp1y + ny * rampLen };

            ctx.save();
            // Concrete ramp slab
            ctx.beginPath();
            ctx.moveTo(r1.x, r1.y);
            ctx.lineTo(r2.x, r2.y);
            ctx.lineTo(r3.x, r3.y);
            ctx.lineTo(r4.x, r4.y);
            ctx.closePath();
            ctx.fillStyle = '#94a3b8';
            ctx.fill();
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            // Ramp Hatching Chevrons pointing down towards road
            const midTop = { x: (r1.x + r2.x) / 2, y: (r1.y + r2.y) / 2 };
            const midBot = { x: (r3.x + r4.x) / 2, y: (r3.y + r4.y) / 2 };

            ctx.beginPath();
            ctx.moveTo(midTop.x, midTop.y);
            ctx.lineTo(midBot.x, midBot.y);
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 1.2;
            ctx.stroke();

            for (let k = 0.25; k <= 0.75; k += 0.25) {
                const px = midTop.x + (midBot.x - midTop.x) * k;
                const py = midTop.y + (midBot.y - midTop.y) * k;
                const wing = 0.8 * ppf;
                ctx.beginPath();
                ctx.moveTo(px - tx * wing - nx * 0.4 * ppf, py - ty * wing - ny * 0.4 * ppf);
                ctx.lineTo(px, py);
                ctx.lineTo(px + tx * wing - nx * 0.4 * ppf, py + ty * wing - ny * 0.4 * ppf);
                ctx.stroke();
            }

            // Ramp Text Label
            ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
            ctx.fillStyle = '#0f172a';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('RAMP (SLOPE)', (midTop.x + midBot.x) / 2, (midTop.y + midBot.y) / 2);
            ctx.restore();
        }
    }
}

function drawCompoundWall2D(ctx, cp, p, ppf) {
    if (!cp || cp.length !== 4) return;
    const doorSide = state.door || 'front';
    const cSettings = state.compound || {};
    const cThick = 0.65 * ppf; // 0.65 ft masonry wall
    const gateStyle = cSettings.gateStyle || 'sliding';

    const sides = [
        { name: 'front', p1: cp[0], p2: cp[1], nx: 0, ny: 1 },
        { name: 'right', p1: cp[1], p2: cp[2], nx: 1, ny: 0 },
        { name: 'back',  p1: cp[2], p2: cp[3], nx: 0, ny: -1 },
        { name: 'left',  p1: cp[3], p2: cp[0], nx: -1, ny: 0 }
    ];

    let gatePosts = null;

    sides.forEach(s => {
        const dx = s.p2.x - s.p1.x;
        const dy = s.p2.y - s.p1.y;
        const len = Math.hypot(dx, dy);
        if (len < 5) return;
        const tx = dx / len, ty = dy / len;

        if (s.name !== doorSide) {
            // Solid Wall Line
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(s.p1.x, s.p1.y);
            ctx.lineTo(s.p2.x, s.p2.y);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = cThick;
            ctx.lineCap = 'square';
            ctx.stroke();

            // Coping Cap Line
            ctx.beginPath();
            ctx.moveTo(s.p1.x, s.p1.y);
            ctx.lineTo(s.p2.x, s.p2.y);
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = cThick * 0.4;
            ctx.stroke();
            ctx.restore();
        } else {
            // Entrance Side with Gate Opening
            const gateW = Math.min((cSettings.gateWidthFt || 9) * ppf, len - 3.5 * ppf);
            const midX = (s.p1.x + s.p2.x) / 2;
            const midY = (s.p1.y + s.p2.y) / 2;

            const gp1x = midX - (gateW / 2) * tx;
            const gp1y = midY - (gateW / 2) * ty;
            const gp2x = midX + (gateW / 2) * tx;
            const gp2y = midY + (gateW / 2) * ty;

            ctx.save();
            // Wall Segment 1
            ctx.beginPath();
            ctx.moveTo(s.p1.x, s.p1.y);
            ctx.lineTo(gp1x - tx * (0.8 * ppf), gp1y - ty * (0.8 * ppf));
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = cThick;
            ctx.lineCap = 'square';
            ctx.stroke();

            // Wall Segment 2
            ctx.beginPath();
            ctx.moveTo(gp2x + tx * (0.8 * ppf), gp2y + ty * (0.8 * ppf));
            ctx.lineTo(s.p2.x, s.p2.y);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = cThick;
            ctx.lineCap = 'square';
            ctx.stroke();
            ctx.restore();

            gatePosts = {
                gp1: { x: gp1x, y: gp1y },
                gp2: { x: gp2x, y: gp2y },
                mid: { x: midX, y: midY },
                tx, ty, nx: s.nx, ny: s.ny,
                width: gateW
            };
        }
    });

    // Draw 4 Corner Pillars
    const pillarSize = 1.35 * ppf;
    cp.forEach(pt => {
        ctx.save();
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.5;
        ctx.fillRect(pt.x - pillarSize / 2, pt.y - pillarSize / 2, pillarSize, pillarSize);
        ctx.strokeRect(pt.x - pillarSize / 2, pt.y - pillarSize / 2, pillarSize, pillarSize);
        ctx.restore();
    });

    // Draw 2 Gate Post Pillars & Gate Symbol
    if (gatePosts) {
        const postSize = 1.6 * ppf;
        [gatePosts.gp1, gatePosts.gp2].forEach(gp => {
            ctx.save();
            ctx.fillStyle = '#0f172a';
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2;
            ctx.fillRect(gp.x - postSize / 2, gp.y - postSize / 2, postSize, postSize);
            ctx.strokeRect(gp.x - postSize / 2, gp.y - postSize / 2, postSize, postSize);

            // Gate-Post Night Lantern Indicator (Yellow circle)
            ctx.beginPath();
            ctx.arc(gp.x, gp.y, 0.35 * ppf, 0, Math.PI * 2);
            ctx.fillStyle = '#fbbf24';
            ctx.fill();
            ctx.restore();
        });

        // Main Gate CAD Blueprint Symbol
        ctx.save();
        const { gp1, gp2, tx, ty, width: gW } = gatePosts;

        if (gateStyle === 'sliding') {
            // Sliding Gate: Offset Line + Slide Direction Arrow
            const offsetDist = 0.4 * ppf;
            const sx1 = gp1.x - gatePosts.nx * offsetDist;
            const sy1 = gp1.y - gatePosts.ny * offsetDist;
            const sx2 = gp2.x - gatePosts.nx * offsetDist;
            const sy2 = gp2.y - gatePosts.ny * offsetDist;

            ctx.beginPath();
            ctx.moveTo(sx1, sy1);
            ctx.lineTo(sx2, sy2);
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 3;
            ctx.stroke();

            // Slide arrow symbol
            ctx.beginPath();
            ctx.moveTo(sx1 + tx * (gW * 0.3), sy1 + ty * (gW * 0.3));
            ctx.lineTo(sx1 + tx * (gW * 0.7), sy1 + ty * (gW * 0.7));
            ctx.strokeStyle = '#059669';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
            ctx.fillStyle = '#059669';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText('SLIDING GATE', gatePosts.mid.x - gatePosts.nx * 0.8 * ppf, gatePosts.mid.y - gatePosts.ny * 0.8 * ppf);

        } else if (gateStyle === 'double_leaf') {
            // Double Leaf Royal Gate: Two 45-degree angled leaves + dashed swing arcs
            const leafLen = (gW / 2) - 0.1 * ppf;
            const leafAngle = Math.atan2(ty, tx);

            // Left Leaf (swinging inward by 45 deg)
            const leftAng = leafAngle - Math.PI / 4;
            const lEnd = { x: gp1.x + Math.cos(leftAng) * leafLen, y: gp1.y + Math.sin(leftAng) * leafLen };

            ctx.beginPath();
            ctx.moveTo(gp1.x, gp1.y);
            ctx.lineTo(lEnd.x, lEnd.y);
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 2.5;
            ctx.stroke();

            // Right Leaf
            const rightAng = leafAngle + Math.PI - Math.PI / 4;
            const rEnd = { x: gp2.x + Math.cos(rightAng) * leafLen, y: gp2.y + Math.sin(rightAng) * leafLen };

            ctx.beginPath();
            ctx.moveTo(gp2.x, gp2.y);
            ctx.lineTo(rEnd.x, rEnd.y);
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 2.5;
            ctx.stroke();

            // Dashed Swing Arcs
            ctx.setLineDash([3, 3]);
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 1;

            ctx.beginPath();
            ctx.arc(gp1.x, gp1.y, leafLen, leafAngle, leftAng, true);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(gp2.x, gp2.y, leafLen, leafAngle + Math.PI, rightAng, false);
            ctx.stroke();

            ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
            ctx.fillStyle = '#1e293b';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText('ROYAL GATE', gatePosts.mid.x - gatePosts.nx * 0.8 * ppf, gatePosts.mid.y - gatePosts.ny * 0.8 * ppf);

        } else {
            // Open Entry: Dashed threshold line
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(gp1.x, gp1.y);
            ctx.lineTo(gp2.x, gp2.y);
            ctx.strokeStyle = '#059669';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
            ctx.fillStyle = '#059669';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText('OPEN ENTRY', gatePosts.mid.x, gatePosts.mid.y);
        }
        ctx.restore();
    }
}

/**
 * Multi-Point Polygon Plot Interactive CAD Editor (Step 1)
 * Renders corner vertex rings with labels (C1..Cn), interior angle arcs,
 * edge length pills with outward offsets, and midpoint "+" insertion handles.
 */
function drawPolygonPlotEditor2D(ctx, p, ppf) {
    if (!p || p.length < 3) return;
    const n = p.length;
    const zoom = state.zoom || 1;

    ctx.save();

    // 1. Draw Edge Length Badges and Midpoint Add-Vertex "+" Handles
    for (let i = 0; i < n; i++) {
        const p1 = p[i];
        const p2 = p[(i + 1) % n];
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.hypot(dx, dy);
        const distFt = (dist / ppf).toFixed(1);
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;

        const edgeAngle = Math.atan2(dy, dx);
        const nx = -Math.sin(edgeAngle);
        const ny = Math.cos(edgeAngle);

        // Midpoint "+" Insertion Handle
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.5 / zoom;
        ctx.beginPath();
        ctx.arc(midX, midY, 8 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.8 / zoom;
        ctx.beginPath();
        ctx.moveTo(midX - 4 / zoom, midY);
        ctx.lineTo(midX + 4 / zoom, midY);
        ctx.moveTo(midX, midY - 4 / zoom);
        ctx.lineTo(midX, midY + 4 / zoom);
        ctx.stroke();

        // Edge Length Badge
        const badgeDist = 20 / zoom;
        const bx = midX + nx * badgeDist;
        const by = midY + ny * badgeDist;

        const text = `W${i + 1}: ${distFt} ft`;
        ctx.font = `bold ${Math.max(9, 10 / zoom)}px Inter, sans-serif`;
        const textW = ctx.measureText(text).width;
        const padX = 5 / zoom;
        const padY = 3 / zoom;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(bx - textW / 2 - padX, by - 6 / zoom - padY, textW + padX * 2, 13 / zoom + padY * 2, 4 / zoom);
        } else {
            ctx.rect(bx - textW / 2 - padX, by - 6 / zoom - padY, textW + padX * 2, 13 / zoom + padY * 2);
        }
        ctx.fill();

        ctx.fillStyle = '#38bdf8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx, by);
    }

    // 2. Draw Corner Nodes & Interior Angle Indicators
    for (let i = 0; i < n; i++) {
        const pt = p[i];
        const isDragged = state.dragPolygonVertexIdx === i;
        const angle = (typeof getPolygonInteriorAngle === 'function') ? getPolygonInteriorAngle(p, i) : 90;

        const prev = p[(i - 1 + n) % n];
        const next = p[(i + 1) % n];
        const aPrev = Math.atan2(prev.y - pt.y, prev.x - pt.x);
        const aNext = Math.atan2(next.y - pt.y, next.x - pt.x);

        ctx.strokeStyle = 'rgba(245, 158, 11, 0.6)';
        ctx.lineWidth = 2 / zoom;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 22 / zoom, aPrev, aNext, false);
        ctx.stroke();

        // Corner Node Ring & Circle
        const nodeRadius = (isDragged ? 9 : 7) / zoom;
        ctx.fillStyle = isDragged ? '#f59e0b' : '#3b82f6';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2 / zoom;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, nodeRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Corner label badge
        const label = `C${i + 1}`;
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.max(7, 8 / zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, pt.x, pt.y);

        // Interior angle pill
        const midAngle = (aPrev + aNext) / 2;
        const angleDist = 34 / zoom;
        const ax = pt.x + Math.cos(midAngle) * angleDist;
        const ay = pt.y + Math.sin(midAngle) * angleDist;

        ctx.fillStyle = 'rgba(254, 243, 199, 0.95)';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1 / zoom;
        const angText = `${angle}°`;
        ctx.font = `bold ${Math.max(8, 9 / zoom)}px Inter, sans-serif`;
        const aTextW = ctx.measureText(angText).width;
        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(ax - aTextW / 2 - 3 / zoom, ay - 6 / zoom, aTextW + 6 / zoom, 12 / zoom, 3 / zoom);
        } else {
            ctx.rect(ax - aTextW / 2 - 3 / zoom, ay - 6 / zoom, aTextW + 6 / zoom, 12 / zoom);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#92400e';
        ctx.fillText(angText, ax, ay);
    }

    ctx.restore();
}

/**
 * Synchronizes state.boundaryPolygon from current outer walls when edited in 2D
 */
function syncBoundaryFromOuterWalls() {
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const walls = (curFloor && curFloor.outerWalls && curFloor.outerWalls.length >= 3) ? curFloor.outerWalls : state.outerWalls;
    if (!walls || walls.length < 3) return;
    const pts = walls.map(w => ({ x: Math.round(w.x1), y: Math.round(w.y1) }));
    state.boundaryPolygon = pts;
    if (state.plotType === 'polygon') {
        state.polygonVertices = pts.map(p => ({ x: p.x, y: p.y }));
    }
}

/**
 * Instantly clears active ruler measurement lines from state and current/all floors,
 * resets in-progress drag/preview coordinates, deselects measurements, and hides stale overlays.
 */
function clearMeasurements() {
    if (typeof saveHistory === 'function') saveHistory();
    state.measurements = [];
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    if (curFloor) curFloor.measurements = [];
    if (state.floors && Array.isArray(state.floors)) {
        state.floors.forEach(f => {
            if (f) f.measurements = [];
        });
    }

    // Completely reset drawing state and temporary coordinates
    resetCanvasDrawingState();

    // Deselect measurement if selected and dismiss stale overlay
    if (state.selectedObj && (
        state.selectedObj.list === state.measurements ||
        (curFloor && state.selectedObj.list === curFloor.measurements) ||
        (state.selectedObj.item && state.selectedObj.item.distFt !== undefined)
    )) {
        if (typeof deselectObject === 'function') deselectObject();
    }
    if (state.selectedObjects && state.selectedObjects.length > 0) {
        state.selectedObjects = state.selectedObjects.filter(s => s && s.list !== state.measurements && (!curFloor || s.list !== curFloor.measurements) && (!s.item || s.item.distFt === undefined));
        if (state.selectedObjects.length === 0 && typeof deselectObject === 'function') {
            deselectObject();
        }
    }

    const overlay = document.getElementById('edit-overlay');
    if (overlay && (!state.selectedObj || state.selectedObj.list === state.measurements)) {
        overlay.classList.add('hidden');
    }

    // Immediate synchronous redraw to clear all measurement lines and labels without leaving stale artifacts
    if (typeof draw2D === 'function') draw2D(true);
    if (typeof showToast === 'function') showToast('Cleared all ruler measurements', 'info');
}

let draw2DRAF = null;

/**
 * Debounced Canvas 2D Rendering Pipeline via requestAnimationFrame
 * Coalesces rapid mouse drags, wall additions, and property changes into a single render per frame.
 * Pass immediate=true for synchronous rendering (e.g. image downloads).
 */
function drawGhostFloors2D(ctx, opacity) {
    if (!state.floors || state.floors.length <= 1) return;
    const ppf = state.pixelsPerFoot || 15;

    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1.0, opacity));

    state.floors.forEach((fl, fIdx) => {
        if (!fl || fIdx === state.currentFloorIndex) return;

        // Draw ghosted walls & partitions
        const allWalls = [...(fl.outerWalls || []), ...(fl.partitions || [])];
        allWalls.forEach(w => {
            if (!w || !Number.isFinite(w.x1) || !Number.isFinite(w.y1) || !Number.isFinite(w.x2) || !Number.isFinite(w.y2)) return;
            const thickFt = (typeof getWallThicknessFt === 'function')
                ? getWallThicknessFt(w)
                : (w.thickness === 'thick' ? 0.75 : 0.5);
            ctx.save();
            ctx.lineCap = 'butt';
            if (w.type === 'door') {
                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 2 / (state.zoom || 1);
                ctx.setLineDash([4 / (state.zoom || 1), 3 / (state.zoom || 1)]);
            } else if (w.type === 'window') {
                ctx.strokeStyle = '#0ea5e9';
                ctx.lineWidth = 3 / (state.zoom || 1);
            } else {
                ctx.strokeStyle = '#6366f1';
                ctx.lineWidth = thickFt * ppf;
            }
            ctx.beginPath();
            ctx.moveTo(w.x1, w.y1);
            ctx.lineTo(w.x2, w.y2);
            ctx.stroke();
            ctx.restore();
        });

        // Draw ghosted structural & furniture assets
        (fl.assets || []).forEach(a => {
            if (!a) return;
            ctx.save();
            ctx.strokeStyle = '#6366f1';
            ctx.fillStyle = 'rgba(99, 102, 241, 0.25)';
            ctx.lineWidth = 1.5 / (state.zoom || 1);

            if (a.type === 'asset_pillar' && Number.isFinite(a.x) && Number.isFinite(a.y)) {
                if (a.subType === 'circle') {
                    const r = (a.radius || 0.75) * ppf;
                    ctx.beginPath();
                    ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                } else {
                    const w = (a.w || 1.0) * ppf;
                    const d = (a.d || 2.0) * ppf;
                    ctx.translate(a.x, a.y);
                    ctx.rotate(((a.rotation || 0) * Math.PI) / 180);
                    ctx.fillRect(-w / 2, -d / 2, w, d);
                    ctx.strokeRect(-w / 2, -d / 2, w, d);
                }
            } else if (a.type === 'asset_stair') {
                const cx = a.x !== undefined ? a.x : ((a.x1 + a.x2) / 2);
                const cy = a.y !== undefined ? a.y : ((a.y1 + a.y2) / 2);
                const w = (a.widthFt || 6) * ppf;
                const l = (a.lengthFt || 10) * ppf;
                if (Number.isFinite(cx) && Number.isFinite(cy)) {
                    ctx.translate(cx, cy);
                    ctx.rotate(((a.rotation || 0) * Math.PI) / 180);
                    ctx.fillRect(-w / 2, -l / 2, w, l);
                    ctx.strokeRect(-w / 2, -l / 2, w, l);
                }
            } else if (Number.isFinite(a.x1) && Number.isFinite(a.y1) && Number.isFinite(a.x2) && Number.isFinite(a.y2)) {
                const len = Math.hypot(a.x2 - a.x1, a.y2 - a.y1);
                const angle = Math.atan2(a.y2 - a.y1, a.x2 - a.x1);
                const depth = a.type === 'furn_bed' ? 6 * ppf : (a.type === 'furn_sofa' ? 2.8 * ppf : (a.type === 'furn_dining' ? 3 * ppf : 2 * ppf));
                ctx.translate(a.x1, a.y1);
                ctx.rotate(angle);
                ctx.fillRect(0, 0, len, depth);
                ctx.strokeRect(0, 0, len, depth);
            }
            ctx.restore();
        });
    });

    ctx.restore();
}

function draw2D(immediate = false) {
    if (immediate) {
        if (draw2DRAF) {
            cancelAnimationFrame(draw2DRAF);
            draw2DRAF = null;
        }
        render2DInternal();
        return;
    }

    if (draw2DRAF) return;
    draw2DRAF = requestAnimationFrame(() => {
        draw2DRAF = null;
        render2DInternal();
    });
}

function render2DInternal() {
    if (!ctx || !canvas) return;
    try {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const zoom = (state.zoom && isFinite(state.zoom) && state.zoom > 0) ? state.zoom : 1;
        const gridScale = 20 * zoom;
        const px = isFinite(state.panX) ? state.panX : 0;
        const py = isFinite(state.panY) ? state.panY : 0;
        const ox = isFinite(offsetX) ? offsetX : canvas.width / 2;
        const oy = isFinite(offsetY) ? offsetY : canvas.height / 2;

        canvas.style.backgroundPosition = `${ox + px}px ${oy + py}px`;
        canvas.style.backgroundSize = `${gridScale}px ${gridScale}px`;

        ctx.save();
        try {
            ctx.translate(ox + px, oy + py);
            ctx.scale(zoom, zoom);

    if (state.boundaryPolygon && state.boundaryPolygon.length >= 3) {
        const p = state.boundaryPolygon;
        const ppf = state.pixelsPerFoot || 15;
        const roadThick = 45;

        // Outer Compound Wall Boundary (if enabled and landscape layer visible)
        const isCompound = !!(state.compound && state.compound.enabled);
        const cp = isCompound && typeof getCompoundBoundaryPolygon === 'function' ? getCompoundBoundaryPolygon() : p;

        if (!state.layers || !state.layers.landscape || state.layers.landscape.visible !== false) {
            ctx.fillStyle = '#6b7280';
            if (p.length === 4) {
                if (state.roads.front) ctx.fillRect(cp[0].x - roadThick, cp[0].y, (cp[1].x - cp[0].x) + roadThick * 2, roadThick);
                if (state.roads.back) ctx.fillRect(cp[3].x - roadThick, cp[3].y - roadThick, (cp[2].x - cp[3].x) + roadThick * 2, roadThick);
                if (state.roads.left) ctx.fillRect(cp[3].x - roadThick, cp[3].y, roadThick, (cp[0].y - cp[3].y));
                if (state.roads.right) ctx.fillRect(cp[1].x, cp[2].y, roadThick, (cp[1].y - cp[2].y));
            }

            // If Compound Wall is enabled: Draw Property Yard Plinth & Car Ramp
            if (isCompound && p.length === 4) {
                drawCompoundYardAndRamp2D(ctx, cp, p, ppf);
            }
        }

        // Draw Plot Boundary Fill (controlled by Plot layer)
        if (!state.layers || !state.layers.plot || state.layers.plot.visible !== false) {
            ctx.beginPath();
            ctx.moveTo(p[0].x, p[0].y);
            for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
            ctx.closePath();
            let floorFillColor = '#ffffff';
            const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
            const curFloorMatId = (curFloor && curFloor.floorMaterial) || state.floorMaterial;
            if (curFloorMatId && typeof MATERIAL_CATALOG !== 'undefined' && MATERIAL_CATALOG[curFloorMatId]) {
                const def = MATERIAL_CATALOG[curFloorMatId];
                floorFillColor = def.colorHex || '#ffffff';
            }
            ctx.fillStyle = floorFillColor;
            ctx.fill();

            // Step 1: Multi-Point Polygon Plot Interactive CAD Editor (Update 3)
            if (state.step === 1 && state.plotType === 'polygon') {
                drawPolygonPlotEditor2D(ctx, p, ppf);
            }
        }

        // Multi-Floor Ghosting Underlay in 2D (reflects Lower Flr opacity slider)
        if (state.floors && state.floors.length > 1 && state.floorGhostingOpacity !== undefined && state.floorGhostingOpacity < 0.99) {
            drawGhostFloors2D(ctx, state.floorGhostingOpacity);
        }

        // Draw Assets (Slabs, Stairs, Furniture) - controlled by Structural & Furniture layers
        const structVis = !state.layers || !state.layers.structural || state.layers.structural.visible !== false;
        const furnVis = !state.layers || !state.layers.furniture || state.layers.furniture.visible !== false;

        state.assets.forEach(asset => {
            if (asset.type === 'asset_slab' && structVis) {
                const angle = Math.atan2(asset.y2 - asset.y1, asset.x2 - asset.x1);
                const len = Math.hypot(asset.x2 - asset.x1, asset.y2 - asset.y1);
                const ppf = state.pixelsPerFoot || 15;
                if (len > 1) {
                    const slabDepthPx = 2 * ppf;

                    ctx.save();
                    ctx.translate(asset.x1, asset.y1);
                    ctx.rotate(angle);

                    ctx.fillStyle = '#334155'; // Dark slate granite slab
                    ctx.strokeStyle = '#1e293b';
                    ctx.lineWidth = 1.5 / state.zoom;
                    ctx.fillRect(0, 0, len, slabDepthPx);
                    ctx.strokeRect(0, 0, len, slabDepthPx);

                    // Granite sheen highlight line
                    ctx.strokeStyle = '#94a3b8';
                    ctx.lineWidth = 1 / state.zoom;
                    ctx.beginPath();
                    ctx.moveTo(0, slabDepthPx * 0.9);
                    ctx.lineTo(len, slabDepthPx * 0.9);
                    ctx.stroke();

                    // Stainless Steel Sink (if slab is at least 4.5 ft long)
                    if (len >= 4.5 * ppf) {
                        const sinkW = 1.8 * ppf;
                        const sinkD = 1.3 * ppf;
                        const sinkX = 0.8 * ppf;
                        const sinkY = 0.25 * ppf;
                        ctx.fillStyle = '#0f172a';
                        ctx.strokeStyle = '#cbd5e1';
                        ctx.lineWidth = 1 / state.zoom;
                        ctx.fillRect(sinkX, sinkY, sinkW, sinkD);
                        ctx.strokeRect(sinkX, sinkY, sinkW, sinkD);
                        // Faucet circle
                        ctx.fillStyle = '#e2e8f0';
                        ctx.beginPath();
                        ctx.arc(sinkX + sinkW / 2, sinkY, 2.5 / state.zoom, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.restore();
                }
            } else if (asset.type === 'asset_stair' && structVis) {
                if (asset.layout || asset.x !== undefined) {
                    drawStaircase2D(asset, false);
                } else {
                    ctx.strokeStyle = asset.subType === 'main' ? '#d97706' : '#64748b';
                    ctx.lineWidth = 3 * state.pixelsPerFoot;
                    ctx.lineCap = 'square';
                    ctx.beginPath();
                    ctx.moveTo(asset.x1, asset.y1);
                    ctx.lineTo(asset.x2, asset.y2);
                    ctx.stroke();

                    const len = Math.hypot(asset.x2 - asset.x1, asset.y2 - asset.y1);
                    const steps = Math.max(1, Math.round(len / ((10 / 12) * state.pixelsPerFoot)));
                    const dx = (asset.x2 - asset.x1) / steps;
                    const dy = (asset.y2 - asset.y1) / steps;
                    const angle = Math.atan2(asset.y2 - asset.y1, asset.x2 - asset.x1);
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = 1;
                    for (let i = 1; i < steps; i++) {
                        let sx = asset.x1 + dx * i;
                        let sy = asset.y1 + dy * i;
                        let p1x = sx - Math.sin(angle) * (1.5 * state.pixelsPerFoot);
                        let p1y = sy + Math.cos(angle) * (1.5 * state.pixelsPerFoot);
                        let p2x = sx + Math.sin(angle) * (1.5 * state.pixelsPerFoot);
                        let p2y = sy - Math.cos(angle) * (1.5 * state.pixelsPerFoot);
                        ctx.beginPath();
                        ctx.moveTo(p1x, p1y);
                        ctx.lineTo(p2x, p2y);
                        ctx.stroke();
                    }
                }
            } else if (asset.type.startsWith('furn_') && furnVis) {
                const angle = Math.atan2(asset.y2 - asset.y1, asset.x2 - asset.x1);
                const len = Math.hypot(asset.x2 - asset.x1, asset.y2 - asset.y1);
                const ppf = state.pixelsPerFoot || 15;
                let depth = 2 * ppf;

                ctx.save();
                ctx.translate(asset.x1, asset.y1);
                ctx.rotate(angle);

                if (asset.type === 'furn_bed') {
                    depth = (asset.subType === 'single' ? 6.0 : (asset.subType === 'king' ? 6.5 : 6.5)) * ppf;
                    // Bed base & mattress
                    ctx.fillStyle = '#e0f2fe';
                    ctx.strokeStyle = '#0284c7';
                    ctx.lineWidth = 1.5 / state.zoom;
                    ctx.fillRect(0, 0, len, depth);
                    ctx.strokeRect(0, 0, len, depth);

                    // Wooden Headboard at top
                    ctx.fillStyle = '#78350f';
                    ctx.fillRect(0, 0, len, 0.4 * ppf);

                    // Pillows
                    ctx.fillStyle = '#ffffff';
                    ctx.strokeStyle = '#38bdf8';
                    ctx.lineWidth = 1 / state.zoom;
                    const pillowDepth = 1.3 * ppf;
                    if (asset.subType === 'single') {
                        const pilW = len * 0.7;
                        ctx.fillRect((len - pilW) / 2, 0.5 * ppf, pilW, pillowDepth);
                        ctx.strokeRect((len - pilW) / 2, 0.5 * ppf, pilW, pillowDepth);
                    } else {
                        const pilW = (len * 0.8) / 2 - 4;
                        ctx.fillRect(len * 0.08, 0.5 * ppf, pilW, pillowDepth);
                        ctx.strokeRect(len * 0.08, 0.5 * ppf, pilW, pillowDepth);
                        ctx.fillRect(len * 0.52, 0.5 * ppf, pilW, pillowDepth);
                        ctx.strokeRect(len * 0.52, 0.5 * ppf, pilW, pillowDepth);
                    }

                    // Quilt / Blanket fold line
                    ctx.strokeStyle = '#0284c7';
                    ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
                    ctx.beginPath();
                    ctx.moveTo(0, depth * 0.42);
                    ctx.lineTo(len, depth * 0.42);
                    ctx.stroke();
                    ctx.setLineDash([]);

                } else if (asset.type === 'furn_almira') {
                    depth = 2 * ppf;
                    ctx.fillStyle = '#fef3c7';
                    ctx.strokeStyle = '#92400e';
                    ctx.lineWidth = 1.5 / state.zoom;
                    ctx.fillRect(0, 0, len, depth);
                    ctx.strokeRect(0, 0, len, depth);

                    const sub = asset.subType || '2_door';
                    if (sub === '3_door_sliding') {
                        // 3 panels with center mirror hatch
                        const panelW = len / 3;
                        ctx.strokeStyle = '#b45309';
                        ctx.beginPath();
                        ctx.moveTo(panelW, 0); ctx.lineTo(panelW, depth);
                        ctx.moveTo(panelW * 2, 0); ctx.lineTo(panelW * 2, depth);
                        ctx.stroke();

                        // Mirror hatch in middle panel
                        ctx.strokeStyle = '#0284c7';
                        ctx.lineWidth = 0.8 / state.zoom;
                        for (let k = 0; k < depth; k += 8 / state.zoom) {
                            ctx.beginPath();
                            ctx.moveTo(panelW + 2, k);
                            ctx.lineTo(panelW + 10, k + 8 / state.zoom);
                            ctx.stroke();
                        }
                    } else if (sub === '4_door_loft') {
                        // 4 doors
                        const panelW = len / 4;
                        ctx.strokeStyle = '#b45309';
                        for (let pIdx = 1; pIdx < 4; pIdx++) {
                            ctx.beginPath();
                            ctx.moveTo(panelW * pIdx, 0); ctx.lineTo(panelW * pIdx, depth);
                            ctx.stroke();
                        }
                    } else {
                        // Standard 2-door wardrobe
                        ctx.strokeStyle = '#b45309';
                        ctx.beginPath();
                        ctx.moveTo(len / 2, 0); ctx.lineTo(len / 2, depth);
                        ctx.stroke();
                    }

                    // Handles
                    ctx.fillStyle = '#78350f';
                    ctx.fillRect(len / 2 - 4 / state.zoom, depth - 5 / state.zoom, 2 / state.zoom, 3 / state.zoom);
                    ctx.fillRect(len / 2 + 2 / state.zoom, depth - 5 / state.zoom, 2 / state.zoom, 3 / state.zoom);

                } else if (asset.type === 'furn_sofa') {
                    const sub = asset.subType || '3_seater';
                    ctx.fillStyle = '#fce7f3';
                    ctx.strokeStyle = '#be185d';
                    ctx.lineWidth = 1.5 / state.zoom;

                    if (sub === 'l_shape') {
                        depth = 5.5 * ppf;
                        const mainD = 2.8 * ppf;
                        // L-shaped footprint
                        ctx.beginPath();
                        ctx.moveTo(0, 0);
                        ctx.lineTo(len, 0);
                        ctx.lineTo(len, mainD);
                        ctx.lineTo(len * 0.45, mainD);
                        ctx.lineTo(len * 0.45, depth);
                        ctx.lineTo(0, depth);
                        ctx.closePath();
                        ctx.fill();
                        ctx.stroke();

                        // Backrest along top and left
                        ctx.fillStyle = '#db2777';
                        ctx.fillRect(0, 0, len, 0.5 * ppf);
                        ctx.fillRect(0, 0, 0.5 * ppf, depth);
                    } else if (sub === 'curved') {
                        depth = 3.5 * ppf;
                        ctx.beginPath();
                        ctx.moveTo(0, 0);
                        ctx.lineTo(len, 0);
                        ctx.quadraticCurveTo(len, depth, len / 2, depth);
                        ctx.quadraticCurveTo(0, depth, 0, 0);
                        ctx.closePath();
                        ctx.fill();
                        ctx.stroke();
                    } else if (sub === 'armchair') {
                        depth = 2.8 * ppf;
                        ctx.fillRect(0, 0, len, depth);
                        ctx.strokeRect(0, 0, len, depth);
                        // Arms
                        ctx.fillStyle = '#db2777';
                        ctx.fillRect(0, 0, 0.45 * ppf, depth);
                        ctx.fillRect(len - 0.45 * ppf, 0, 0.45 * ppf, depth);
                        ctx.fillRect(0, 0, len, 0.5 * ppf);
                    } else {
                        // Standard 3-seater
                        depth = 2.8 * ppf;
                        ctx.fillRect(0, 0, len, depth);
                        ctx.strokeRect(0, 0, len, depth);
                        // Backrest & Armrests
                        ctx.fillStyle = '#db2777';
                        ctx.fillRect(0, 0, len, 0.5 * ppf);
                        ctx.fillRect(0, 0, 0.45 * ppf, depth);
                        ctx.fillRect(len - 0.45 * ppf, 0, 0.45 * ppf, depth);

                        // 3 Seat Cushions
                        const seatW = (len - 0.9 * ppf) / 3;
                        ctx.strokeStyle = '#be185d';
                        ctx.lineWidth = 1 / state.zoom;
                        for (let k = 1; k < 3; k++) {
                            const sx = 0.45 * ppf + k * seatW;
                            ctx.beginPath();
                            ctx.moveTo(sx, 0.5 * ppf);
                            ctx.lineTo(sx, depth);
                            ctx.stroke();
                        }
                    }

                } else if (asset.type === 'furn_dining') {
                    const sub = asset.subType || '4_seater';
                    ctx.fillStyle = '#fef3c7';
                    ctx.strokeStyle = '#b45309';
                    ctx.lineWidth = 1.5 / state.zoom;

                    if (sub === 'round') {
                        const dia = len;
                        const rad = dia / 2;
                        depth = dia;
                        // Round table
                        ctx.beginPath();
                        ctx.arc(rad, rad, rad, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.stroke();

                        // 4 chairs around table
                        ctx.fillStyle = '#d97706';
                        [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach(ang => {
                            const cx = rad + Math.cos(ang) * (rad + 0.3 * ppf);
                            const cy = rad + Math.sin(ang) * (rad + 0.3 * ppf);
                            ctx.beginPath();
                            ctx.arc(cx, cy, 0.45 * ppf, 0, Math.PI * 2);
                            ctx.fill();
                        });
                    } else {
                        depth = 3.2 * ppf;
                        ctx.fillRect(0, 0, len, depth);
                        ctx.strokeRect(0, 0, len, depth);

                        // Chairs on sides
                        const numChairs = sub === '6_seater' ? 3 : 2;
                        const chSpacing = len / numChairs;
                        const chW = 1.2 * ppf;
                        const chD = 0.5 * ppf;
                        ctx.fillStyle = '#d97706';
                        for (let i = 0; i < numChairs; i++) {
                            const chX = i * chSpacing + (chSpacing - chW) / 2;
                            // Top chair
                            ctx.fillRect(chX, -chD - 2, chW, chD);
                            // Bottom chair
                            ctx.fillRect(chX, depth + 2, chW, chD);
                        }
                    }
                }

                ctx.restore();
            } else if (asset.type === 'asset_pillar' && structVis) {
                drawPillar2D(asset, false);
            }
        });

        // Draw Wall Segments (Outer and Partitions) with Architectural Doors & Windows
        const drawSegments = (list) => {
            if (!list || !Array.isArray(list)) return;
            const wallsVis = !state.layers || !state.layers.walls || state.layers.walls.visible !== false;
            const openingsVis = !state.layers || !state.layers.openings || state.layers.openings.visible !== false;

            list.forEach(wall => {
                if (!wall) return;
                if (wall.type === 'door') {
                    if (openingsVis) drawDoor2D(wall);
                } else if (wall.type === 'window') {
                    if (openingsVis) drawWindow2D(wall);
                } else if (wall.type === 'balcony_wall') {
                    if (!wallsVis) return;
                    const hVal = wall.heightFt || 3;
                    ctx.save();
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(wall.x1, wall.y1);
                    ctx.lineTo(wall.x2, wall.y2);
                    ctx.strokeStyle = '#0284c7';
                    ctx.lineWidth = 0.45 * state.pixelsPerFoot;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.moveTo(wall.x1, wall.y1);
                    ctx.lineTo(wall.x2, wall.y2);
                    ctx.strokeStyle = '#e0f2fe';
                    ctx.lineWidth = 0.15 * state.pixelsPerFoot;
                    ctx.stroke();

                    const midX = (wall.x1 + wall.x2) / 2;
                    const midY = (wall.y1 + wall.y2) / 2;
                    ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
                    ctx.fillStyle = '#0369a1';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    ctx.fillText(`Balcony (${hVal}ft)`, midX, midY - 3 / state.zoom);
                    ctx.restore();
                } else {
                    if (!wallsVis) return;
                    const thickFt = (typeof getWallThicknessFt === 'function')
                        ? getWallThicknessFt(wall)
                        : (wall.thickness === 'thick' ? 0.75 : 0.5);

                    let wallStroke = '#374151';
                    if (wall.customMaterial && typeof MATERIAL_CATALOG !== 'undefined' && MATERIAL_CATALOG[wall.customMaterial]) {
                        wallStroke = MATERIAL_CATALOG[wall.customMaterial].colorHex || '#374151';
                    }

                    ctx.save();
                    ctx.lineCap = 'butt';
                    ctx.lineJoin = 'miter';
                    ctx.miterLimit = 4;
                    ctx.strokeStyle = wallStroke;
                    ctx.lineWidth = thickFt * state.pixelsPerFoot;

                    // Clean T-intersection check (Update 7): trim branch wall to header wall face
                    let renderP1 = { x: wall.x1, y: wall.y1 };
                    let renderP2 = { x: wall.x2, y: wall.y2 };
                    const dx = wall.x2 - wall.x1;
                    const dy = wall.y2 - wall.y1;
                    const wLen = Math.hypot(dx, dy);

                    if (wLen > 2) {
                        const ux = dx / wLen;
                        const uy = dy / wLen;
                        const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
                        const allOther = [
                            ...(curFloor && curFloor.outerWalls ? curFloor.outerWalls : state.outerWalls),
                            ...(curFloor && curFloor.partitions ? curFloor.partitions : state.partitions)
                        ];

                        const trimJunction = (pt, isStart) => {
                            for (let k = 0; k < allOther.length; k++) {
                                const ow = allOther[k];
                                if (ow === wall || ow.type === 'door' || ow.type === 'window') continue;
                                const res = pointToLineDistance(pt.x, pt.y, ow.x1, ow.y1, ow.x2, ow.y2);
                                if (res.t > 0.04 && res.t < 0.96 && res.dist < 3.0) {
                                    const otherThick = (typeof getWallThicknessFt === 'function') ? getWallThicknessFt(ow) : 0.5;
                                    const trimDist = (otherThick * state.pixelsPerFoot) / 2;
                                    return isStart
                                        ? { x: pt.x + ux * trimDist, y: pt.y + uy * trimDist }
                                        : { x: pt.x - ux * trimDist, y: pt.y - uy * trimDist };
                                }
                            }
                            return pt;
                        };
                        renderP1 = trimJunction(renderP1, true);
                        renderP2 = trimJunction(renderP2, false);
                    }

                    ctx.beginPath();
                    ctx.moveTo(renderP1.x, renderP1.y);
                    ctx.lineTo(renderP2.x, renderP2.y);
                    ctx.stroke();

                    // Locked Wall Dimension Indicator Accent (Update 4)
                    if (wall.isLocked) {
                        ctx.strokeStyle = '#9333ea';
                        ctx.lineWidth = 1.5 / state.zoom;
                        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
                        ctx.beginPath();
                        ctx.moveTo(renderP1.x, renderP1.y);
                        ctx.lineTo(renderP2.x, renderP2.y);
                        ctx.stroke();
                        ctx.setLineDash([]);
                    }
                    ctx.restore();
                }
            });
        };
        drawSegments(state.outerWalls);
        drawSegments(state.partitions);

        // Draw Exterior Chajjas / Overhangs (Architectural Dashed Projection)
        if (state.chajjas && state.chajjas.length > 0 && state.boundaryPolygon.length === 4) {
            const p = state.boundaryPolygon;
            state.chajjas.forEach(ch => {
                let A, B;
                if (ch.side === 'front') { A = p[0]; B = p[1]; }
                else if (ch.side === 'right') { A = p[1]; B = p[2]; }
                else if (ch.side === 'back') { A = p[2]; B = p[3]; }
                else if (ch.side === 'left') { A = p[3]; B = p[0]; }
                if (!A || !B) return;

                const dx = B.x - A.x, dy = B.y - A.y;
                const len = Math.hypot(dx, dy);
                if (len < 1) return;
                const tx = dx / len, ty = dy / len;
                const nx = -ty, ny = tx;
                const ext = (ch.depth || 3) * state.pixelsPerFoot;

                const p1 = { x: A.x, y: A.y };
                const p2 = { x: B.x, y: B.y };
                const p3 = { x: B.x + nx * ext, y: B.y + ny * ext };
                const p4 = { x: A.x + nx * ext, y: A.y + ny * ext };

                ctx.save();
                ctx.beginPath();
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(p2.x, p2.y);
                ctx.lineTo(p3.x, p3.y);
                ctx.lineTo(p4.x, p4.y);
                ctx.closePath();
                ctx.fillStyle = ch.level === 'roof' ? 'rgba(59, 130, 246, 0.18)' : 'rgba(245, 158, 11, 0.18)';
                ctx.fill();

                ctx.setLineDash([6, 4]);
                ctx.strokeStyle = ch.level === 'roof' ? '#2563eb' : '#d97706';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(p4.x, p4.y);
                ctx.lineTo(p3.x, p3.y);
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(p4.x, p4.y);
                ctx.moveTo(p2.x, p2.y);
                ctx.lineTo(p3.x, p3.y);
                ctx.stroke();

                const midX = (p3.x + p4.x) / 2;
                const midY = (p3.y + p4.y) / 2;
                ctx.setLineDash([]);
                ctx.fillStyle = ch.level === 'roof' ? '#1d4ed8' : '#b45309';
                ctx.font = 'bold 9px Inter, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const labelText = `Chajja (${ch.depth}' ${ch.level === 'roof' ? 'Roof' : 'Lintel'})`;
                ctx.fillText(labelText, midX, midY);

                ctx.restore();
            });
        }

        // Draw Exterior Compound Wall, Pillars & Main Gate in 2D
        if (isCompound) {
            drawCompoundWall2D(ctx, cp, p, ppf);
        }

        // Draw Placed Ruler Measurements (Pink/Magenta Dashed with Rounded Badge Pills)
        if (state.measurements && Array.isArray(state.measurements) && state.measurements.length > 0) {
            state.measurements.forEach(m => {
                if (m && isFinite(m.x1) && isFinite(m.y1) && isFinite(m.x2) && isFinite(m.y2)) {
                    drawMeasurementLine(m, false);
                }
            });
        }

        // Draw Live Measurement in Progress (strictly only when Measure mode is actively selected)
        if (isDrawing && state.drawMode === 'measure') {
            if (isFinite(startX) && isFinite(startY) && isFinite(currentX) && isFinite(currentY)) {
                drawMeasurementLine({ x1: startX, y1: startY, x2: currentX, y2: currentY }, true);
            }
        }

        // Live Architectural Ghost Preview for Staircase placement in Step 4
        if (state.step === 4 && state.drawMode === 'asset_stair' && !isDrawing) {
            const sSet = state.stairSettings || { layout: 'u_shape', numSteps: 20, flightWidthFt: 3.0, autoCutout: true, rotation: 0, flip: false };
            const gx = isFinite(currentX) ? currentX : 0;
            const gy = isFinite(currentY) ? currentY : 0;
            const ghostStair = createStaircaseAsset(gx, gy, sSet.layout || 'u_shape', sSet);
            if (ghostStair) drawStaircase2D(ghostStair, true);
        }

        // Live Structural Ghost Preview for Pillar / Column in Step 4
        if (state.step === 4 && state.drawMode === 'asset_pillar' && !isDrawing) {
            const gx = isFinite(currentX) ? currentX : 0;
            const gy = isFinite(currentY) ? currentY : 0;
            const snap = getPillarSnapPoint(gx, gy);
            if (snap && isFinite(snap.x) && isFinite(snap.y)) {
                const pSet = state.pillarSettings || { shape: 'quad', w: 1.0, d: 2.0, diameter: 1.5, radius: 0.75, rotation: 0 };
                const ghostPillar = createPillarAsset(snap.x, snap.y, pSet);
                if (ghostPillar) drawPillar2D(ghostPillar, true);

                // Snap indicator badge
                ctx.save();
                ctx.beginPath();
                ctx.arc(snap.x, snap.y, 5 / state.zoom, 0, Math.PI * 2);
                ctx.fillStyle = snap.snapped === 'corner' ? '#ef4444' : (snap.snapped === 'wall' ? '#3b82f6' : '#6366f1');
                ctx.fill();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.5 / state.zoom;
                ctx.stroke();
                ctx.restore();
            }
        }

        // Render Placed MEP Layer (Electrical & Plumbing Layout)
        if (state.showMepLayer || (state.drawMode && state.drawMode.startsWith('mep_'))) {
            const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
            const mepList = (curFloor && curFloor.mepAssets) || state.mepAssets || [];
            drawMepSchematicConnections(mepList);
            mepList.forEach(m => drawMepAsset2D(m, false));
        }

        // Live Ghost Preview for MEP Placement
        if (state.drawMode && state.drawMode.startsWith('mep_') && !isDrawing) {
            drawMepAsset2D({ type: state.drawMode, x: currentX || 0, y: currentY || 0, rotation: 0 }, true);
        }

        // Active Drawing Line & Snap Helpers
        if (state.step === 3 || state.step === 4 || state.step === 5) {
            if (!isDrawing && (state.drawMode === 'door' || state.drawMode === 'window') && state.hoverSnap && state.hoverSnap.wall) {
                const snap = state.hoverSnap;
                const wall = snap.wall;
                ctx.save();
                // 1. Highlight target wall segment with clean soft glow
                ctx.strokeStyle = state.drawMode === 'door' ? 'rgba(234, 179, 8, 0.45)' : 'rgba(56, 189, 248, 0.45)';
                const wThick = (wall.thickness === 'thick' ? 0.75 : 0.5) * (state.pixelsPerFoot || 15);
                ctx.lineWidth = Math.max(6 / state.zoom, wThick + 4 / state.zoom);
                ctx.beginPath();
                ctx.moveTo(wall.x1, wall.y1);
                ctx.lineTo(wall.x2, wall.y2);
                ctx.stroke();

                // 2. Compute opening span along wall
                const wDx = wall.x2 - wall.x1;
                const wDy = wall.y2 - wall.y1;
                const wLen = Math.hypot(wDx, wDy);
                if (wLen > 2) {
                    const ux = wDx / wLen;
                    const uy = wDy / wLen;
                    const ppf = (state.pixelsPerFoot && isFinite(state.pixelsPerFoot) && state.pixelsPerFoot > 0) ? state.pixelsPerFoot : 15;
                    let openFt = 3.0;
                    if (state.drawMode === 'door') {
                        const dSub = document.getElementById('door-sub-type')?.value || 'room';
                        openFt = dSub === 'entrance' ? 4.0 : (dSub === 'channel' ? 6.0 : 3.0);
                    } else {
                        openFt = 4.0;
                    }
                    const openPx = openFt * ppf;
                    const halfPx = openPx / 2;
                    const pA = { x: snap.projX - ux * halfPx, y: snap.projY - uy * halfPx };
                    const pB = { x: snap.projX + ux * halfPx, y: snap.projY + uy * halfPx };

                    // Opening accent line
                    ctx.strokeStyle = state.drawMode === 'door' ? '#eab308' : '#0284c7';
                    ctx.lineWidth = 3 / state.zoom;
                    ctx.beginPath();
                    ctx.moveTo(pA.x, pA.y);
                    ctx.lineTo(pB.x, pB.y);
                    ctx.stroke();

                    // Jamb frame ticks
                    const wallAngle = Math.atan2(wDy, wDx);
                    const nx = -Math.sin(wallAngle);
                    const ny = Math.cos(wallAngle);
                    const jambTick = 5 / state.zoom;
                    ctx.lineWidth = 2 / state.zoom;
                    ctx.beginPath();
                    ctx.moveTo(pA.x - nx * jambTick, pA.y - ny * jambTick);
                    ctx.lineTo(pA.x + nx * jambTick, pA.y + ny * jambTick);
                    ctx.moveTo(pB.x - nx * jambTick, pB.y - ny * jambTick);
                    ctx.lineTo(pB.x + nx * jambTick, pB.y + ny * jambTick);
                    ctx.stroke();

                    // If door, draw dashed swing arc preview
                    if (state.drawMode === 'door') {
                        ctx.strokeStyle = '#ca8a04';
                        ctx.setLineDash([3 / state.zoom, 3 / state.zoom]);
                        ctx.beginPath();
                        ctx.arc(pA.x, pA.y, openPx, wallAngle, wallAngle + Math.PI / 2);
                        ctx.stroke();
                        ctx.setLineDash([]);
                    }

                    // Snapping indicator pill badge
                    const badgeTxt = (state.drawMode === 'door' ? '🚪 Door: ' : '🪟 Window: ') + openFt.toFixed(1) + ' ft';
                    ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
                    const bW = ctx.measureText(badgeTxt).width + 12 / state.zoom;
                    const bH = 18 / state.zoom;
                    const bX = snap.projX - bW / 2;
                    const bY = snap.projY - (22 / state.zoom);
                    ctx.fillStyle = state.drawMode === 'door' ? '#ca8a04' : '#0284c7';
                    if (ctx.roundRect) ctx.roundRect(bX, bY, bW, bH, 4 / state.zoom);
                    else ctx.rect(bX, bY, bW, bH);
                    ctx.fill();
                    ctx.fillStyle = '#ffffff';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(badgeTxt, snap.projX, bY + bH / 2);
                }
                ctx.restore();
            }

            if (isDrawing && ['wall', 'balcony_wall', 'door', 'window', 'asset_slab', 'furn_bed', 'furn_almira', 'furn_sofa', 'furn_dining'].includes(state.drawMode)) {
                ctx.strokeStyle = (state.drawMode === 'door') ? '#f59e0b' :
                    ((state.drawMode === 'window') ? '#0ea5e9' :
                    ((state.drawMode === 'balcony_wall') ? '#0284c7' :
                    ((state.drawMode === 'asset_stair') ? '#d97706' : '#ef4444')));

                if (state.drawMode === 'balcony_wall') {
                    ctx.lineWidth = 0.45 * state.pixelsPerFoot;
                } else if (state.drawMode === 'asset_stair') {
                    ctx.lineWidth = 3 * state.pixelsPerFoot;
                } else if (state.drawMode === 'asset_slab' || state.drawMode.startsWith('furn_')) {
                    const angle = Math.atan2(currentY - startY, currentX - startX);
                    const len = Math.hypot(currentX - startX, currentY - startY);
                    let depth = 2 * state.pixelsPerFoot;
                    if (state.drawMode === 'furn_bed') depth = 6 * state.pixelsPerFoot;
                    if (state.drawMode === 'furn_sofa') depth = 2.5 * state.pixelsPerFoot;
                    if (state.drawMode === 'furn_dining') depth = 3 * state.pixelsPerFoot;

                    ctx.save();
                    ctx.translate(startX, startY);
                    ctx.rotate(angle);
                    ctx.strokeStyle = state.drawMode === 'asset_slab' ? '#334155' : '#3b82f6';
                    ctx.setLineDash([4 / state.zoom, 4 / state.zoom]);
                    ctx.lineWidth = 1.5 / state.zoom;
                    ctx.strokeRect(0, 0, len, depth);
                    ctx.restore();
                    ctx.setLineDash([]);
                } else {
                    ctx.setLineDash([5 / state.zoom, 5 / state.zoom]);
                    ctx.lineWidth = 2 / state.zoom;
                }

                if (state.drawMode !== 'asset_slab' && !state.drawMode.startsWith('furn_')) {
                    ctx.beginPath();
                    ctx.moveTo(startX, startY);
                    ctx.lineTo(currentX, currentY);
                    ctx.stroke();
                    ctx.setLineDash([]);
                }

                const lineLen = (Math.hypot(currentX - startX, currentY - startY) / state.pixelsPerFoot).toFixed(1);
                ctx.font = `bold ${11 / state.zoom}px Inter, sans-serif`;
                const w = ctx.measureText(lineLen + ' ft').width + (12 / state.zoom);
                ctx.fillStyle = '#ef4444';
                ctx.fillRect((startX + currentX) / 2 - w / 2, (startY + currentY) / 2 - (25 / state.zoom), w, (20 / state.zoom));
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(lineLen + ' ft', (startX + currentX) / 2, (startY + currentY) / 2 - (15 / state.zoom));
            }

            // Active Angle Snapping Guide Ray & Pill Badge (Update 5)
            if (isDrawing && state.activeAngleGuide && state.activeAngleGuide.isSnapped) {
                ctx.save();
                ctx.setLineDash([5 / state.zoom, 4 / state.zoom]);
                ctx.strokeStyle = state.activeAngleGuide.type === 'parallel' ? '#059669' : (state.activeAngleGuide.type === 'perpendicular' ? '#2563eb' : '#d97706');
                ctx.lineWidth = 1.5 / state.zoom;

                const rayRad = (state.activeAngleGuide.angleDeg * Math.PI) / 180;
                const rayLen = 2000;
                ctx.beginPath();
                ctx.moveTo(startX - Math.cos(rayRad) * rayLen, startY - Math.sin(rayRad) * rayLen);
                ctx.lineTo(startX + Math.cos(rayRad) * rayLen, startY + Math.sin(rayRad) * rayLen);
                ctx.stroke();
                ctx.setLineDash([]);

                const badgeTxt = state.activeAngleGuide.label || `${state.activeAngleGuide.angleDeg}°`;
                ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
                const bw = ctx.measureText(badgeTxt).width + (12 / state.zoom);
                const bh = 18 / state.zoom;
                const bx = currentX + (12 / state.zoom);
                const by = currentY - (22 / state.zoom);

                ctx.fillStyle = state.activeAngleGuide.type === 'parallel' ? '#059669' : (state.activeAngleGuide.type === 'perpendicular' ? '#2563eb' : '#d97706');
                ctx.fillRect(bx, by, bw, bh);
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(badgeTxt, bx + bw / 2, by + bh / 2);
                ctx.restore();
            }

            // Magnetic CAD Snap Indicator (Update 1)
            if (state.activeSnapPoint) {
                ctx.save();
                const sp = state.activeSnapPoint;
                if (sp.type === 'endpoint') {
                    // Corner / Endpoint snap (Green circle with inner dot)
                    ctx.beginPath();
                    ctx.arc(sp.x, sp.y, 6 / state.zoom, 0, Math.PI * 2);
                    ctx.strokeStyle = '#10b981';
                    ctx.lineWidth = 2.5 / state.zoom;
                    ctx.stroke();
                    ctx.fillStyle = '#ffffff';
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(sp.x, sp.y, 2.5 / state.zoom, 0, Math.PI * 2);
                    ctx.fillStyle = '#059669';
                    ctx.fill();
                } else if (sp.type === 't_junction') {
                    // T-junction snap (Blue diamond)
                    const s = 6 / state.zoom;
                    ctx.beginPath();
                    ctx.moveTo(sp.x, sp.y - s);
                    ctx.lineTo(sp.x + s, sp.y);
                    ctx.lineTo(sp.x, sp.y + s);
                    ctx.lineTo(sp.x - s, sp.y);
                    ctx.closePath();
                    ctx.fillStyle = '#0284c7';
                    ctx.fill();
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = 1.5 / state.zoom;
                    ctx.stroke();
                }
                ctx.restore();
            }
        }
    }

    // Vastu 9-Zone Grid & Interactive Overlay (Item 3)
    if (state.showVastu && state.boundaryPolygon && state.boundaryPolygon.length >= 3) {
        const p = state.boundaryPolygon;
        const minX = Math.min(...p.map(pt => pt.x));
        const maxX = Math.max(...p.map(pt => pt.x));
        const minY = Math.min(...p.map(pt => pt.y));
        const maxY = Math.max(...p.map(pt => pt.y));
        const w = maxX - minX;
        const h = maxY - minY;

        const cellW = w / 3;
        const cellH = h / 3;

        const zoneGrid = [
            ['NW', 'N', 'NE'],
            ['W', 'Brahmasthan', 'E'],
            ['SW', 'S', 'SE']
        ];

        // 1. Zone backgrounds and border outlines
        ctx.save();
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                const zKey = zoneGrid[r][c];
                const zx = minX + c * cellW;
                const zy = minY + r * cellH;
                const isSelected = state.selectedVastuZone === zKey;
                const zData = (typeof VASTU_ZONES_DATA !== 'undefined') ? VASTU_ZONES_DATA[zKey] : null;

                // Soft background tint
                ctx.fillStyle = isSelected ? 'rgba(245, 158, 11, 0.22)' : 'rgba(147, 51, 234, 0.05)';
                ctx.fillRect(zx, zy, cellW, cellH);

                if (isSelected) {
                    ctx.strokeStyle = '#f59e0b';
                    ctx.lineWidth = 2.5 / state.zoom;
                    ctx.strokeRect(zx + 1, zy + 1, cellW - 2, cellH - 2);
                }

                // Zone label badge
                const label = zKey === 'Brahmasthan' ? 'Brahma' : zKey;
                ctx.fillStyle = isSelected ? '#b45309' : (zData ? zData.color : '#6b21a8');
                ctx.font = `bold ${Math.max(10, 13 / state.zoom)}px Inter, sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, zx + cellW / 2, zy + cellH / 2 - 5 / state.zoom);

                if (zData) {
                    ctx.font = `${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
                    ctx.fillStyle = 'rgba(75, 85, 99, 0.85)';
                    ctx.fillText(zData.element.split(' ')[0], zx + cellW / 2, zy + cellH / 2 + 8 / state.zoom);
                }
            }
        }

        // 2. Grid lines
        ctx.strokeStyle = 'rgba(147, 51, 234, 0.4)';
        ctx.lineWidth = 1.5 / state.zoom;
        ctx.setLineDash([6 / state.zoom, 4 / state.zoom]);

        ctx.beginPath();
        ctx.moveTo(minX + cellW, minY); ctx.lineTo(minX + cellW, maxY);
        ctx.moveTo(minX + cellW * 2, minY); ctx.lineTo(minX + cellW * 2, maxY);
        ctx.moveTo(minX, minY + cellH); ctx.lineTo(maxX, minY + cellH);
        ctx.moveTo(minX, minY + cellH * 2); ctx.lineTo(maxX, minY + cellH * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
    }

    drawRooms();
    if (state.showDimensions) drawStaticDimensions();

    // Advanced Offset Tool Ghost Preview (Update 6)
    if (state.drawMode === 'offset' && state.ghostOffsetWall) {
        ctx.save();
        const gw = state.ghostOffsetWall;
        ctx.setLineDash([5 / state.zoom, 4 / state.zoom]);
        ctx.strokeStyle = '#2563eb';
        const offInches = (state.offsetSettings && state.offsetSettings.distanceInches) || 4.5;
        const thickFt = offInches / 12;
        ctx.lineWidth = Math.max(2 / state.zoom, thickFt * state.pixelsPerFoot);
        ctx.beginPath();
        ctx.moveTo(gw.x1, gw.y1);
        ctx.lineTo(gw.x2, gw.y2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Center distance pill badge
        const gMidX = (gw.x1 + gw.x2) / 2;
        const gMidY = (gw.y1 + gw.y2) / 2;
        const badgeTxt = `Offset: ${offInches}" (${thickFt.toFixed(2)} ft)`;
        ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
        const gbw = ctx.measureText(badgeTxt).width + (12 / state.zoom);
        const gbh = 18 / state.zoom;
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(gMidX - gbw / 2, gMidY - gbh / 2, gbw, gbh);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeTxt, gMidX, gMidY);
        ctx.restore();
    }

    // Marquee Box Selection Preview (Update 8)
    if (state.isMarquee) {
        ctx.save();
        const mMinX = Math.min(state.marqueeStartX, state.marqueeCurrentX);
        const mMaxX = Math.max(state.marqueeStartX, state.marqueeCurrentX);
        const mMinY = Math.min(state.marqueeStartY, state.marqueeCurrentY);
        const mMaxY = Math.max(state.marqueeStartY, state.marqueeCurrentY);
        const mW = mMaxX - mMinX;
        const mH = mMaxY - mMinY;

        ctx.fillStyle = 'rgba(59, 130, 246, 0.15)';
        ctx.fillRect(mMinX, mMinY, mW, mH);
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.5 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.strokeRect(mMinX, mMinY, mW, mH);
        ctx.setLineDash([]);
        ctx.restore();
    }

    // Multiple Selection Highlight & Group Bounds (Update 8)
    if (state.selectedObjects && state.selectedObjects.length > 1) {
        ctx.save();
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        state.selectedObjects.forEach(sel => {
            const item = sel.item;
            if (!item) return;
            if (item.x1 !== undefined) {
                minX = Math.min(minX, item.x1, item.x2);
                maxX = Math.max(maxX, item.x1, item.x2);
                minY = Math.min(minY, item.y1, item.y2);
                maxY = Math.max(maxY, item.y1, item.y2);

                ctx.strokeStyle = '#3b82f6';
                ctx.lineWidth = 8 / state.zoom;
                ctx.globalAlpha = 0.25;
                ctx.beginPath();
                ctx.moveTo(item.x1, item.y1);
                ctx.lineTo(item.x2, item.y2);
                ctx.stroke();
                ctx.globalAlpha = 1.0;
            } else if (item.x !== undefined) {
                const rad = 25 / state.zoom;
                minX = Math.min(minX, item.x - rad);
                maxX = Math.max(maxX, item.x + rad);
                minY = Math.min(minY, item.y - rad);
                maxY = Math.max(maxY, item.y + rad);

                ctx.beginPath();
                ctx.arc(item.x, item.y, rad, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(59, 130, 246, 0.2)';
                ctx.fill();
            }
        });

        if (minX !== Infinity) {
            const pad = 12 / state.zoom;
            const bX = minX - pad;
            const bY = minY - pad;
            const bW = (maxX - minX) + pad * 2;
            const bH = (maxY - minY) + pad * 2;

            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 2 / state.zoom;
            ctx.setLineDash([5 / state.zoom, 4 / state.zoom]);
            ctx.strokeRect(bX, bY, bW, bH);
            ctx.setLineDash([]);

            // Multi-select Pill badge
            const badgeText = `${state.selectedObjects.length} Objects Selected`;
            ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
            const tw = ctx.measureText(badgeText).width + (14 / state.zoom);
            const th = 20 / state.zoom;
            ctx.fillStyle = '#2563eb';
            ctx.fillRect(bX + bW / 2 - tw / 2, bY - th - (4 / state.zoom), tw, th);
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(badgeText, bX + bW / 2, bY - th / 2 - (4 / state.zoom));

            updateOverlayPos(bX + bW / 2, bY + bH / 2);
        }
        ctx.restore();
    }

    // Continuous Snap Point
    if (state.continuousSnap && (state.step === 3 || state.step === 4)) {
        ctx.beginPath();
        ctx.arc(state.continuousSnap.x, state.continuousSnap.y, 7 / state.zoom, 0, Math.PI * 2);
        ctx.fillStyle = state.continuousSnap.active ? '#1e3a8a' : (state.continuousSnap.hover ? '#3b82f6' : '#9ca3af');
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2 / state.zoom;
        ctx.stroke();
    }

    // Selected Object Highlight Handles
    if (state.selectedObj) {
        const item = state.selectedObj.item;
        ctx.save();
        if (item.type === 'asset_stair') {
            const ppf = state.pixelsPerFoot || 15;
            const cx = item.x !== undefined ? item.x : (item.x1 + item.x2) / 2;
            const cy = item.y !== undefined ? item.y : (item.y1 + item.y2) / 2;
            const w = (item.widthFt || 6.5) * ppf;
            const l = (item.lengthFt || 10.5) * ppf;

            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(((item.rotation || 0) * Math.PI) / 180);
            if (item.flip) ctx.scale(-1, 1);

            // Glowing selection bounding box
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 2.5 / state.zoom;
            ctx.setLineDash([6 / state.zoom, 4 / state.zoom]);
            ctx.strokeRect(-w / 2 - 4 / state.zoom, -l / 2 - 4 / state.zoom, w + 8 / state.zoom, l + 8 / state.zoom);
            ctx.setLineDash([]);

            // Corner drag handles
            const hw = w / 2 + 4 / state.zoom;
            const hl = l / 2 + 4 / state.zoom;
            const corners = [
                { x: -hw, y: -hl }, { x: hw, y: -hl },
                { x: hw, y: hl }, { x: -hw, y: hl }
            ];
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 2 / state.zoom;
            corners.forEach(c => {
                ctx.beginPath();
                ctx.arc(c.x, c.y, 4.5 / state.zoom, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            });
            ctx.restore();

            updateOverlayPos(cx, cy);
        } else if (item.type === 'asset_pillar') {
            const ppf = state.pixelsPerFoot || 15;
            const cx = item.x;
            const cy = item.y;
            const rotRad = ((item.rotation || 0) * Math.PI) / 180;

            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(rotRad);

            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 2.5 / state.zoom;
            ctx.setLineDash([5 / state.zoom, 4 / state.zoom]);

            if (item.subType === 'circle') {
                const r = (item.radius || 0.75) * ppf + 4 / state.zoom;
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, Math.PI * 2);
                ctx.stroke();
            } else {
                const hw = ((item.w || 1.0) * ppf) / 2 + 4 / state.zoom;
                const hd = ((item.d || 2.0) * ppf) / 2 + 4 / state.zoom;
                ctx.strokeRect(-hw, -hd, hw * 2, hd * 2);

                const corners = [
                    { x: -hw, y: -hd }, { x: hw, y: -hd },
                    { x: hw, y: hd }, { x: -hw, y: hd }
                ];
                ctx.fillStyle = '#ffffff';
                ctx.strokeStyle = '#2563eb';
                ctx.lineWidth = 2 / state.zoom;
                corners.forEach(c => {
                    ctx.beginPath();
                    ctx.arc(c.x, c.y, 4 / state.zoom, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                });
            }
            ctx.setLineDash([]);
            ctx.restore();

            updateOverlayPos(cx, cy);
        } else if (item.x1 !== undefined) {
            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 15 / state.zoom;
            ctx.lineCap = 'round';
            ctx.globalAlpha = 0.3;
            ctx.beginPath();
            ctx.moveTo(item.x1, item.y1);
            ctx.lineTo(item.x2, item.y2);
            ctx.stroke();

            ctx.globalAlpha = 1.0;
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 2.5 / state.zoom;
            ctx.beginPath(); ctx.arc(item.x1, item.y1, 7 / state.zoom, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.arc(item.x2, item.y2, 7 / state.zoom, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            updateOverlayPos((item.x1 + item.x2) / 2, (item.y1 + item.y2) / 2);
        } else if (item.x !== undefined) {
            ctx.beginPath();
            ctx.arc(item.x, item.y, 22, 0, Math.PI * 2);
            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 3 / state.zoom;
            ctx.setLineDash([5 / state.zoom, 5 / state.zoom]);
            ctx.stroke();
            updateOverlayPos(item.x, item.y - 25);
        }
        ctx.restore();
    } else {
        const overlay = document.getElementById('edit-overlay');
        if (overlay) overlay.classList.add('hidden');
    }
        } finally {
            ctx.restore();
        }
    } catch (err) {
        console.error('render2DInternal caught error:', err);
    }
}

// ----------------------------------------------------------------------------
// Edit Overlay & Object Picking
// ----------------------------------------------------------------------------

function updateOverlayPos(cx, cy) {
    if (!isFinite(cx) || !isFinite(cy)) return;
    const overlay = document.getElementById('edit-overlay');
    if (!overlay) return;
    overlay.classList.remove('hidden');
    const zoom = (state.zoom && isFinite(state.zoom) && state.zoom > 0) ? state.zoom : 1;
    const px = isFinite(state.panX) ? state.panX : 0;
    const py = isFinite(state.panY) ? state.panY : 0;
    const ox = isFinite(offsetX) ? offsetX : 0;
    const oy = isFinite(offsetY) ? offsetY : 0;
    const screenX = cx * zoom + ox + px;
    const screenY = cy * zoom + oy + py;
    overlay.style.left = (screenX - 40) + 'px';
    overlay.style.top = (screenY - 45) + 'px';

    const flipBtn = document.getElementById('btn-flip-swing');
    const flipDiv = document.getElementById('flip-divider');
    const balconyHControl = document.getElementById('balcony-height-control');
    const editBalconyH = document.getElementById('edit-balcony-height');
    const stairControl = document.getElementById('stair-edit-control');
    const stairTitle = document.getElementById('edit-stair-title');
    const stairVoidBtn = document.getElementById('btn-edit-stair-void');
    const pillarControl = document.getElementById('pillar-edit-control');
    const pillarTitle = document.getElementById('edit-pillar-title');
    const wallProfileControl = document.getElementById('wall-profile-control');
    const roomEditControl = document.getElementById('room-edit-control');
    const multiSelectControl = document.getElementById('multi-select-control');

    // 1. Multiple Selection Active (Update 8)
    if (state.selectedObjects && state.selectedObjects.length > 1) {
        if (multiSelectControl) {
            multiSelectControl.classList.remove('hidden');
            const countEl = document.getElementById('multi-select-count');
            if (countEl) countEl.innerText = `${state.selectedObjects.length} Items`;
        }
        if (wallProfileControl) wallProfileControl.classList.add('hidden');
        if (roomEditControl) roomEditControl.classList.add('hidden');
        if (flipBtn) flipBtn.classList.add('hidden');
        if (flipDiv) flipDiv.classList.add('hidden');
        if (balconyHControl) balconyHControl.classList.add('hidden');
        if (stairControl) stairControl.classList.add('hidden');
        if (pillarControl) pillarControl.classList.add('hidden');
        return;
    } else {
        if (multiSelectControl) multiSelectControl.classList.add('hidden');
    }

    if (!state.selectedObj || !state.selectedObj.item) return;
    const item = state.selectedObj.item;

    // 2. Door Flip Swing
    if (flipBtn && flipDiv) {
        if (item.type === 'door') {
            flipBtn.classList.remove('hidden');
            flipDiv.classList.remove('hidden');
        } else {
            flipBtn.classList.add('hidden');
            flipDiv.classList.add('hidden');
        }
    }

    // 3. Wall Profile Editor (Updates 2 & 4)
    if (wallProfileControl) {
        const isWall = (item.type === 'wall' || item.type === 'balcony_wall' || (!item.type && item.x1 !== undefined && state.selectedObj.list !== state.assets && state.selectedObj.list !== state.measurements));
        if (isWall) {
            wallProfileControl.classList.remove('hidden');
            const thickEl = document.getElementById('edit-wall-thickness');
            const heightEl = document.getElementById('edit-wall-height');
            const elevEl = document.getElementById('edit-wall-elevation');
            const classEl = document.getElementById('edit-wall-classification');
            const lockBtn = document.getElementById('btn-edit-wall-lock');

            if (thickEl) thickEl.value = String(item.thicknessInches || (item.thickness === 'thick' ? 9.0 : 4.5));
            if (heightEl) heightEl.value = String(item.heightFt || (item.type === 'balcony_wall' ? 3.0 : 11.0));
            if (elevEl) elevEl.value = String(item.baseElevationFt || 0.0);
            if (classEl) classEl.value = item.classification || 'interior';
            if (lockBtn) {
                lockBtn.innerHTML = item.isLocked
                    ? '<i class="fa-solid fa-lock text-purple-700"></i> Locked'
                    : '<i class="fa-solid fa-lock-open text-slate-400"></i> Lock';
                lockBtn.className = item.isLocked
                    ? 'px-2 py-1 rounded bg-purple-600 text-white font-bold text-xs border border-purple-700 transition flex items-center gap-1 cursor-pointer'
                    : 'px-2 py-1 rounded bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs border border-purple-200 transition flex items-center gap-1 cursor-pointer';
            }
        } else {
            wallProfileControl.classList.add('hidden');
        }
    }

    // 4. Room Parametric Editor (Update 10)
    if (roomEditControl) {
        if (state.selectedObj.list === state.rooms || (item.type && item.vastuInfo)) {
            roomEditControl.classList.remove('hidden');
            const rNameBadge = document.getElementById('edit-room-name-badge');
            const wInput = document.getElementById('edit-room-width');
            const lInput = document.getElementById('edit-room-length');
            if (rNameBadge) rNameBadge.innerText = (item.type || 'Room').toUpperCase();
            const bData = (typeof getRoomBoundingData === 'function') ? getRoomBoundingData(item) : null;
            if (wInput && bData) wInput.value = bData.widthFt;
            if (lInput && bData) lInput.value = bData.lengthFt;
        } else {
            roomEditControl.classList.add('hidden');
        }
    }

    // 5. Balcony Wall Height Control
    if (balconyHControl) {
        if (item.type === 'balcony_wall') {
            balconyHControl.classList.remove('hidden');
            if (editBalconyH) editBalconyH.value = String(item.heightFt || 3);
        } else {
            balconyHControl.classList.add('hidden');
        }
    }

    // 6. Staircase Control
    if (stairControl) {
        if (item.type === 'asset_stair') {
            stairControl.classList.remove('hidden');
            const lName = (item.layout || 'u_shape').toUpperCase().replace('_', '-');
            if (stairTitle) stairTitle.innerHTML = `<i class="fa-solid fa-stairs text-amber-600"></i> ${lName}`;
            if (stairVoidBtn) stairVoidBtn.innerText = item.autoCutout !== false ? 'Void: ON' : 'Void: OFF';
        } else {
            stairControl.classList.add('hidden');
        }
    }

    // 7. Pillar Control
    if (pillarControl) {
        if (item.type === 'asset_pillar') {
            pillarControl.classList.remove('hidden');
            const pName = item.subType === 'circle' ? `Circle (ø${item.diameter || 1.5}')` : `Quad (${item.w || 1}x${item.d || 2}')`;
            if (pillarTitle) pillarTitle.innerHTML = `<i class="fa-solid fa-monument text-indigo-600"></i> ${pName}`;
        } else {
            pillarControl.classList.add('hidden');
        }
    }
}

function toggleDoorSwing() {
    if (state.selectedObj && state.selectedObj.item && state.selectedObj.item.type === 'door') {
        saveHistory();
        state.selectedObj.item.swing = (state.selectedObj.item.swing === -1) ? 1 : -1;
        draw2D();
    }
}

function getClickedObject(px, py) {
    const isLayerLocked = (layerKey) => {
        return !!(state.layers && state.layers[layerKey] && state.layers[layerKey].locked);
    };

    // 1. Structural layer: Pillars & Stairs
    if (!isLayerLocked('structural')) {
        for (let i = 0; i < state.assets.length; i++) {
            const a = state.assets[i];
            if (a.type === 'asset_pillar' && isPointInPillar(px, py, a)) {
                return { list: state.assets, index: i, item: a };
            }
            if (a.type === 'asset_stair' && isPointInStair(px, py, a)) {
                return { list: state.assets, index: i, item: a };
            }
        }
    }

    // 2. MEP layer: Electrical & Plumbing
    if (!isLayerLocked('mep')) {
        const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
        const mepList = (curFloor && curFloor.mepAssets) || state.mepAssets || [];
        for (let i = 0; i < mepList.length; i++) {
            const m = mepList[i];
            if (isPointInMep(px, py, m)) {
                return { list: mepList, index: i, item: m };
            }
        }
    }

    // 3. Furniture layer
    if (!isLayerLocked('furniture')) {
        for (let i = 0; i < state.assets.length; i++) {
            const a = state.assets[i];
            if (a.type && a.type.startsWith('furn_')) {
                const res = pointToLineDistance(px, py, a.x1, a.y1, a.x2, a.y2);
                if (res.dist < 18 / state.zoom) {
                    return { list: state.assets, index: i, item: a };
                }
            }
        }
    }

    // 4. Rooms (Zones)
    let bestDist = 18 / state.zoom;
    let bestObj = null;
    state.rooms.forEach((r, i) => {
        const d = Math.hypot(r.x - px, r.y - py);
        if (d < bestDist) {
            bestDist = d;
            bestObj = { list: state.rooms, index: i, item: r };
        }
    });
    if (bestObj) return bestObj;

    // 5. Openings & Walls layers
    const wallsLocked = isLayerLocked('walls');
    const openingsLocked = isLayerLocked('openings');

    const checkLines = (list, isWallList) => {
        list.forEach((w, i) => {
            if (!w) return;
            const isOpening = (w.type === 'door' || w.type === 'window');
            if (isOpening && openingsLocked) return;
            if (!isOpening && isWallList && wallsLocked) return;

            const res = pointToLineDistance(px, py, w.x1, w.y1, w.x2, w.y2);
            if (res.dist < bestDist) {
                bestDist = res.dist;
                bestObj = { list: list, index: i, item: w };
            }
        });
    };

    checkLines(state.outerWalls, true);
    checkLines(state.partitions, true);
    if (!isLayerLocked('structural')) {
        for (let i = 0; i < state.assets.length; i++) {
            const a = state.assets[i];
            if (a && a.type === 'asset_slab') {
                const res = pointToLineDistance(px, py, a.x1, a.y1, a.x2, a.y2);
                if (res.dist < bestDist) {
                    bestDist = res.dist;
                    bestObj = { list: state.assets, index: i, item: a };
                }
            }
        }
    }
    // Note: Placed ruler measurements are visual dimension lines and are excluded from object selection
    // so they never block selecting, moving, or editing walls, doors, windows, rooms, or furniture.
    return bestObj;
}

function getHandleClicked(px, py, item) {
    if (!item) return 'move';
    if (item.x1 === undefined) return 'move';
    if (item.type === 'door' || item.type === 'window' || item.type === 'asset_stair' || item.type === 'asset_pillar' || (item.type && item.type.startsWith('mep_'))) return 'move';
    const zoom = (state.zoom && isFinite(state.zoom) && state.zoom > 0) ? state.zoom : 1;
    const r = 12 / zoom;
    if (isFinite(item.x1) && isFinite(item.y1) && Math.hypot(item.x1 - px, item.y1 - py) <= r) return 'start';
    if (isFinite(item.x2) && isFinite(item.y2) && Math.hypot(item.x2 - px, item.y2 - py) <= r) return 'end';
    return 'move';
}

function deselectObject() {
    state.selectedObj = null;
    const overlay = document.getElementById('edit-overlay');
    if (overlay) overlay.classList.add('hidden');
    if (state.step !== 6) draw2D();
}

function deleteSelected() {
    saveHistory();
    if (state.selectedObjects && state.selectedObjects.length > 0) {
        state.selectedObjects.forEach(sel => {
            const item = sel.item;
            const arr = sel.list;
            if (arr && Array.isArray(arr) && item) {
                const idx = arr.indexOf(item);
                if (idx > -1) arr.splice(idx, 1);
                if (item.type === 'door' || item.type === 'window') {
                    healWallAt(item, arr);
                }
            }
        });
        state.selectedObjects = [];
        state.selectedObj = null;
    } else if (state.selectedObj) {
        const item = state.selectedObj.item;
        const arr = state.selectedObj.list;
        if (arr && Array.isArray(arr) && item) {
            const idx = arr.indexOf(item);
            if (idx > -1) arr.splice(idx, 1);
            if (item.type === 'door' || item.type === 'window') {
                healWallAt(item, arr);
            }
        }
        state.selectedObj = null;
    }

    deselectObject();
    if (typeof updateVastuList === 'function') updateVastuList();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else {
        draw2D();
        if (state.step === 6 && typeof generate3D === 'function') generate3D();
    }
}

function downloadPlan() {
    if (!canvas) return;
    draw2D(true);
    const floorName = (state.floors && state.floors[state.currentFloorIndex]) ? state.floors[state.currentFloorIndex].name : 'Ground';
    
    // Create high-resolution export canvas with crisp solid background and title block
    const expCanvas = document.createElement('canvas');
    expCanvas.width = canvas.width;
    expCanvas.height = canvas.height;
    const expCtx = expCanvas.getContext('2d');
    
    // 1. Solid pure white background
    expCtx.fillStyle = '#ffffff';
    expCtx.fillRect(0, 0, expCanvas.width, expCanvas.height);
    
    // 2. Draw current blueprint canvas contents
    expCtx.drawImage(canvas, 0, 0);
    
    // 3. Professional architectural title bar at the bottom
    const barHeight = 40;
    expCtx.fillStyle = 'rgba(15, 23, 42, 0.9)'; // Dark slate
    expCtx.fillRect(0, expCanvas.height - barHeight, expCanvas.width, barHeight);
    
    expCtx.fillStyle = '#ffffff';
    expCtx.font = 'bold 13px system-ui, sans-serif';
    expCtx.textAlign = 'left';
    expCtx.textBaseline = 'middle';
    expCtx.fillText(`Smart Vastu Architectural Plan — ${floorName} Floor`, 16, expCanvas.height - barHeight / 2);
    
    expCtx.fillStyle = '#94a3b8';
    expCtx.font = '11px system-ui, sans-serif';
    expCtx.textAlign = 'right';
    const scaleText = `Scale: 1 ft = ${state.pixelsPerFoot || 15} px  |  Vastu Compliant`;
    expCtx.fillText(scaleText, expCanvas.width - 16, expCanvas.height - barHeight / 2);

    const link = document.createElement('a');
    link.download = `Smart_Floor_Plan_${floorName}_Floor.png`;
    link.href = expCanvas.toDataURL('image/png');
    link.click();
    if (typeof showToast === 'function') showToast(`Downloaded 2D ${floorName} Floor Plan (PNG)`, 'success');
}

// ----------------------------------------------------------------------------
// Canvas Mouse & Keyboard Event Bindings
// ----------------------------------------------------------------------------

function setupBlueprintEvents() {
    if (blueprintEventsSetup || !canvas) return;
    blueprintEventsSetup = true;

    window.addEventListener('keydown', (e) => {
        if (state.selectedObj && (e.key === 'Delete' || e.key === 'Backspace')) deleteSelected();
        if (e.key === 'Escape') {
            resetCanvasDrawingState();
            deselectObject();
            if (typeof triggerActiveRenderers === 'function') {
                triggerActiveRenderers();
            } else {
                draw2D();
            }
        }
        if (e.key === 'r' || e.key === 'R') {
            if (state.selectedObjects && state.selectedObjects.length > 1) {
                rotateSelectedGroup(90);
                return;
            }
            if (state.selectedObj && state.selectedObj.item && state.selectedObj.item.type === 'asset_stair') {
                rotateCurrentStair(90);
            } else if (state.drawMode === 'asset_stair') {
                rotateCurrentStair(90);
            } else if (state.selectedObj && state.selectedObj.item && state.selectedObj.item.type === 'asset_pillar') {
                rotateCurrentPillar(90);
            } else if (state.drawMode === 'asset_pillar') {
                rotateCurrentPillar(90);
            } else if (state.selectedObj && state.selectedObj.item && state.selectedObj.item.type && state.selectedObj.item.type.startsWith('mep_')) {
                rotateCurrentMep(90);
            }
        }
    });

    canvas.addEventListener('contextmenu', e => e.preventDefault());

    canvas.addEventListener('mousedown', (e) => {
        // Step 1: Multi-Point Polygon Plot Point Dragging (Update 3)
        if (state.step === 1 && state.plotType === 'polygon') {
            if (e.button === 2 || e.button === 1) {
                state.isPanning = true;
                state.panStartX = e.clientX - state.panX;
                state.panStartY = e.clientY - state.panY;
                canvas.style.cursor = 'grabbing';
                return;
            }
            const { rawX, rawY } = getMouseCoords(e);
            const pts = state.polygonVertices || state.boundaryPolygon || [];
            const hitRadius = 16 / state.zoom;

            // 1. Check corner vertices for dragging
            for (let i = 0; i < pts.length; i++) {
                if (Math.hypot(pts[i].x - rawX, pts[i].y - rawY) <= hitRadius) {
                    state.dragPolygonVertexIdx = i;
                    saveHistory();
                    return;
                }
            }

            // 2. Check midpoint "+" handles for adding vertex
            for (let i = 0; i < pts.length; i++) {
                const p1 = pts[i];
                const p2 = pts[(i + 1) % pts.length];
                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;
                if (Math.hypot(midX - rawX, midY - rawY) <= hitRadius) {
                    addPolygonVertex(i);
                    if (typeof renderPolygonEdgeInputs === 'function') renderPolygonEdgeInputs();
                    draw2D();
                    return;
                }
            }
            return;
        }

        if (state.step < 3 || state.step > 5) return;
        if (e.button === 2 || e.button === 1) {
            state.isPanning = true;
            state.panStartX = e.clientX - state.panX;
            state.panStartY = e.clientY - state.panY;
            canvas.style.cursor = 'grabbing';
            return;
        }

        const { rawX, rawY } = getMouseCoords(e);

        // Paint Mode: Direct 2D Wall and Floor Painting
        if (state.activeMaterial) {
            const clicked = getClickedObject(rawX, rawY);
            if (clicked && clicked.item) {
                if (clicked.list === state.outerWalls || clicked.list === state.partitions || clicked.item.type === 'wall' || clicked.item.type === 'balcony_wall' || clicked.item.type === 'door' || clicked.item.type === 'window') {
                    if (state.activeMaterial.category !== 'wall') {
                        if (typeof showToast === 'function') showToast('Selected finish is for flooring! Please choose a wall finish.', 'error');
                        return;
                    }
                    clicked.item.customMaterial = state.activeMaterial.id;
                    saveHistory();
                    draw2D();
                    if (state.step === 6 && typeof generate3D === 'function') generate3D();
                    if (typeof showToast === 'function') showToast(`Painted wall with ${state.activeMaterial.name}!`, 'success');
                    return;
                }
            }

            if (pointInPolygon({ x: rawX, y: rawY }, state.boundaryPolygon)) {
                if (state.activeMaterial.category !== 'floor') {
                    if (typeof showToast === 'function') showToast('Selected finish is for walls! Please choose a flooring finish.', 'error');
                    return;
                }
                const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
                if (curFloor) curFloor.floorMaterial = state.activeMaterial.id;
                if (state.currentFloorIndex === 0) {
                    state.floorMaterial = state.activeMaterial.id;
                }
                saveHistory();
                draw2D();
                if (state.step === 6 && typeof generate3D === 'function') generate3D();
                if (typeof showToast === 'function') showToast(`Applied ${state.activeMaterial.name} to floor!`, 'success');
                return;
            }
        }

        // Advanced Offset Tool Click (Update 6)
        if (state.drawMode === 'offset') {
            const snap = getClosestWall(rawX, rawY, 35);
            if (snap && snap.wall) {
                const distInches = (state.offsetSettings && state.offsetSettings.distanceInches) || 4.5;
                applyWallOffset(snap.wall, rawX, rawY, distInches);
            } else {
                if (typeof showToast === 'function') showToast('Click near an existing wall to create a parallel offset.', 'info');
            }
            return;
        }

        // Edit Mode: Single & Multi-Selection (Update 8)
        if (state.drawMode === 'edit') {
            // Shift-Click for Multi-Selection
            if (e.shiftKey) {
                const clicked = getClickedObject(rawX, rawY);
                if (clicked) {
                    if (!state.selectedObjects) state.selectedObjects = [];
                    const existingIdx = state.selectedObjects.findIndex(s => s.item === clicked.item);
                    if (existingIdx > -1) {
                        state.selectedObjects.splice(existingIdx, 1);
                    } else {
                        state.selectedObjects.push(clicked);
                    }
                    state.selectedObj = state.selectedObjects.length === 1 ? state.selectedObjects[0] : null;
                    draw2D();
                    return;
                }
            }

            // Drag handle of selected object
            if (state.selectedObj && (!state.selectedObjects || state.selectedObjects.length <= 1)) {
                const handle = getHandleClicked(rawX, rawY, state.selectedObj.item);
                if (handle) {
                    state.dragState = handle;
                    state.dragStartX = rawX;
                    state.dragStartY = rawY;
                    state.origItem = JSON.parse(JSON.stringify(state.selectedObj.item));
                    state.origList = state.selectedObj.list;

                    // Intelligent Wall Connection (Update 1): Capture connected walls
                    const item = state.selectedObj.item;
                    if (item.x1 !== undefined) {
                        if (handle === 'start') {
                            state.dragConnectedWalls = findConnectedWalls(item.x1, item.y1, item);
                        } else if (handle === 'end') {
                            state.dragConnectedWalls = findConnectedWalls(item.x2, item.y2, item);
                        } else if (handle === 'move') {
                            state.dragConnectedWallsStart = findConnectedWalls(item.x1, item.y1, item);
                            state.dragConnectedWallsEnd = findConnectedWalls(item.x2, item.y2, item);
                        }
                    }
                    saveHistory();
                    return;
                }
            }

            // Click single object
            const clicked = getClickedObject(rawX, rawY);
            if (clicked) {
                state.selectedObj = clicked;
                state.selectedObjects = [clicked];
                const handle = getHandleClicked(rawX, rawY, state.selectedObj.item);
                if (handle) {
                    state.dragState = handle;
                    state.dragStartX = rawX;
                    state.dragStartY = rawY;
                    state.origItem = JSON.parse(JSON.stringify(state.selectedObj.item));
                    state.origList = state.selectedObj.list;

                    const item = state.selectedObj.item;
                    if (item.x1 !== undefined) {
                        if (handle === 'start') {
                            state.dragConnectedWalls = findConnectedWalls(item.x1, item.y1, item);
                        } else if (handle === 'end') {
                            state.dragConnectedWalls = findConnectedWalls(item.x2, item.y2, item);
                        } else if (handle === 'move') {
                            state.dragConnectedWallsStart = findConnectedWalls(item.x1, item.y1, item);
                            state.dragConnectedWallsEnd = findConnectedWalls(item.x2, item.y2, item);
                        }
                    }
                    saveHistory();
                }
            } else {
                // Interactive Vastu Zone Details Card on Canvas Click (Item 3)
                if (state.showVastu && state.boundaryPolygon && state.boundaryPolygon.length >= 3) {
                    const p = state.boundaryPolygon;
                    const minX = Math.min(...p.map(pt => pt.x));
                    const maxX = Math.max(...p.map(pt => pt.x));
                    const minY = Math.min(...p.map(pt => pt.y));
                    const maxY = Math.max(...p.map(pt => pt.y));
                    if (rawX >= minX && rawX <= maxX && rawY >= minY && rawY <= maxY) {
                        const col = Math.min(2, Math.max(0, Math.floor((rawX - minX) / ((maxX - minX) / 3))));
                        const row = Math.min(2, Math.max(0, Math.floor((rawY - minY) / ((maxY - minY) / 3))));
                        const zoneGrid = [
                            ['NW', 'N', 'NE'],
                            ['W', 'Brahmasthan', 'E'],
                            ['SW', 'S', 'SE']
                        ];
                        const zoneKey = zoneGrid[row][col];
                        if (typeof showVastuZoneDetails === 'function') {
                            showVastuZoneDetails(zoneKey);
                            deselectObject();
                            draw2D();
                            return;
                        }
                    }
                }

                // Clicked on empty canvas: Start Marquee Selection (Update 8)
                deselectObject();
                state.selectedObjects = [];
                state.isMarquee = true;
                state.marqueeStartX = rawX;
                state.marqueeStartY = rawY;
                state.marqueeCurrentX = rawX;
                state.marqueeCurrentY = rawY;
            }
            draw2D();
            return;
        }

        if (state.drawMode === 'asset_stair') {
            saveHistory();
            const sSet = state.stairSettings || { layout: 'u_shape', numSteps: 20, flightWidthFt: 3.0, autoCutout: true, rotation: 0, flip: false };
            const newStair = createStaircaseAsset(rawX, rawY, sSet.layout || 'u_shape', sSet);
            state.assets.push(newStair);
            state.selectedObj = { list: state.assets, index: state.assets.length - 1, item: newStair };
            setDrawMode('edit');
            draw2D();
            if (state.step === 6 && typeof generate3D === 'function') generate3D();
            return;
        }

        if (state.drawMode === 'asset_pillar') {
            saveHistory();
            const snap = getPillarSnapPoint(rawX, rawY);
            const pSet = state.pillarSettings || { shape: 'quad', w: 1.0, d: 2.0, diameter: 1.5, radius: 0.75, rotation: 0 };
            const newPillar = createPillarAsset(snap.x, snap.y, pSet);
            state.assets.push(newPillar);
            state.selectedObj = { list: state.assets, index: state.assets.length - 1, item: newPillar };
            setDrawMode('edit');
            draw2D();
            if (state.step === 6 && typeof generate3D === 'function') generate3D();
            return;
        }

        if (state.drawMode && state.drawMode.startsWith('mep_')) {
            saveHistory();
            const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
            if (!curFloor) return;
            if (!curFloor.mepAssets) curFloor.mepAssets = [];

            const newMep = {
                id: 'mep_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
                type: state.drawMode,
                x: Math.round(rawX),
                y: Math.round(rawY),
                rotation: 0
            };
            curFloor.mepAssets.push(newMep);
            state.selectedObj = { list: curFloor.mepAssets, index: curFloor.mepAssets.length - 1, item: newMep };
            setDrawMode('edit');
            draw2D();
            if (state.step === 6 && typeof generate3D === 'function') generate3D();
            if (typeof showToast === 'function') {
                showToast(`Placed ${getMepAssetLabel(newMep.type)}. Drag to move, press 'R' to rotate.`, 'success');
            }
            return;
        }

        if (e.shiftKey && state.continuousSnap && ['asset_slab', 'wall'].includes(state.drawMode)) {
            if (Math.hypot(rawX - state.continuousSnap.x, rawY - state.continuousSnap.y) < 20 / state.zoom) {
                state.continuousSnap.active = true;
                startX = state.continuousSnap.x;
                startY = state.continuousSnap.y;
                currentX = startX;
                currentY = startY;
                isDrawing = true;
                draw2D();
                return;
            }
        }

        // Wall & Architectural Element Drawing Start
        if (['wall', 'balcony_wall', 'door', 'window', 'asset_slab', 'furn_bed', 'furn_almira', 'furn_sofa', 'furn_dining'].includes(state.drawMode)) {
            // Intelligent CAD Snap for Wall Start Point (Update 1)
            if (['wall', 'balcony_wall'].includes(state.drawMode)) {
                const snap = findWallEndpointOrIntersectionSnap(rawX, rawY);
                if (snap) {
                    startX = snap.x;
                    startY = snap.y;
                    state.drawingStartSnap = snap;
                } else {
                    startX = rawX;
                    startY = rawY;
                    state.drawingStartSnap = null;
                }
            } else {
                startX = rawX;
                startY = rawY;
                state.drawingStartSnap = null;
            }

            currentX = startX;
            currentY = startY;
            isDrawing = true;

            if (state.drawMode === 'door' || state.drawMode === 'window') {
                const snap = state.hoverSnap || (typeof getClosestWall === 'function' ? getClosestWall(rawX, rawY, 25) : null);
                if (snap) {
                    startX = snap.projX;
                    startY = snap.projY;
                    currentX = startX;
                    currentY = startY;
                    state.activeSnapWall = snap;
                }
            }
        } else if (state.drawMode === 'measure') {
            const snap = getClosestWall(rawX, rawY, 20);
            startX = snap ? snap.projX : rawX;
            startY = snap ? snap.projY : rawY;
            currentX = startX;
            currentY = startY;
            isDrawing = true;
            draw2D();
        } else if (state.drawMode === 'room') {
            saveHistory();
            const type = document.getElementById('room-type').value;
            state.rooms.push({ type, x: rawX, y: rawY, vastuInfo: evaluateVastu(type, rawX, rawY) });
            updateVastuList();
            draw2D();
            if (state.step === 6 && typeof generate3D === 'function') generate3D();
        }
    });

    canvas.addEventListener('mousemove', (e) => {
        // Step 1: Multi-Point Polygon Plot Point Dragging (Update 3)
        if (state.step === 1 && state.plotType === 'polygon' && state.dragPolygonVertexIdx !== null && state.dragPolygonVertexIdx !== undefined) {
            const { rawX, rawY } = getMouseCoords(e);
            const pts = state.polygonVertices || state.boundaryPolygon;
            const idx = state.dragPolygonVertexIdx;
            if (pts && pts[idx]) {
                pts[idx].x = Math.round(rawX);
                pts[idx].y = Math.round(rawY);
                state.polygonVertices = pts;
                state.boundaryPolygon = pts.map(p => ({ x: p.x, y: p.y }));
                if (typeof renderPolygonEdgeInputs === 'function') renderPolygonEdgeInputs();
                draw2D();
            }
            return;
        }

        if (state.step < 3 || state.step > 5) return;
        if (state.isPanning) {
            state.panX = e.clientX - state.panStartX;
            state.panY = e.clientY - state.panStartY;
            draw2D();
            return;
        }

        const { rawX, rawY } = getMouseCoords(e);

        if (state.activeMaterial) {
            canvas.style.cursor = 'crosshair';
            return;
        }

        // Advanced Offset Tool Ghost Preview (Update 6)
        if (state.drawMode === 'offset') {
            const snap = getClosestWall(rawX, rawY, 35);
            if (snap && snap.wall) {
                const sw = snap.wall;
                const ppf = state.pixelsPerFoot || 15;
                const dx = sw.x2 - sw.x1;
                const dy = sw.y2 - sw.y1;
                const len = Math.hypot(dx, dy);
                if (len > 1) {
                    const nx = -dy / len;
                    const ny = dx / len;
                    const dot = (rawX - sw.x1) * nx + (rawY - sw.y1) * ny;
                    const side = dot >= 0 ? 1 : -1;
                    const distInches = (state.offsetSettings && state.offsetSettings.distanceInches) || 4.5;
                    const offDist = (distInches / 12) * ppf;
                    state.ghostOffsetWall = {
                        x1: Math.round(sw.x1 + nx * offDist * side),
                        y1: Math.round(sw.y1 + ny * offDist * side),
                        x2: Math.round(sw.x2 + nx * offDist * side),
                        y2: Math.round(sw.y2 + ny * offDist * side)
                    };
                }
            } else {
                state.ghostOffsetWall = null;
            }
            draw2D();
            return;
        }

        // Edit Mode: Marquee or Dragging
        if (state.drawMode === 'edit') {
            if (state.isMarquee) {
                state.marqueeCurrentX = rawX;
                state.marqueeCurrentY = rawY;
                draw2D();
                return;
            }

            if (state.dragState && state.selectedObj) {
                let endX = rawX, endY = rawY;
                const item = state.selectedObj.item;

                if (e.shiftKey && (state.dragState === 'start' || state.dragState === 'end')) {
                    const anchorX = state.dragState === 'start' ? state.origItem.x2 : state.origItem.x1;
                    const anchorY = state.dragState === 'start' ? state.origItem.y2 : state.origItem.y1;
                    if (Math.abs(endX - anchorX) > Math.abs(endY - anchorY)) endY = anchorY; else endX = anchorX;
                }

                // Magnetic Endpoint Snapping when Dragging (Update 1)
                if (state.dragState === 'start' || state.dragState === 'end') {
                    const snap = findWallEndpointOrIntersectionSnap(endX, endY, item);
                    if (snap) {
                        endX = snap.x;
                        endY = snap.y;
                        state.activeSnapPoint = snap;
                    } else {
                        state.activeSnapPoint = null;
                    }
                }

                if (state.dragState === 'start') {
                    // Dimension Constraint System (Update 4): Preserves locked length
                    if (item.isLocked && item.lockedLength) {
                        const targetLenPx = item.lockedLength * (state.pixelsPerFoot || 15);
                        const curDx = endX - item.x2;
                        const curDy = endY - item.y2;
                        const curLen = Math.hypot(curDx, curDy);
                        if (curLen > 1) {
                            endX = Math.round(item.x2 + (curDx / curLen) * targetLenPx);
                            endY = Math.round(item.y2 + (curDy / curLen) * targetLenPx);
                        }
                    }

                    item.x1 = endX;
                    item.y1 = endY;

                    // Intelligent Wall Connection (Update 1): dynamically adjust joined walls
                    if (state.dragConnectedWalls && state.dragConnectedWalls.length > 0) {
                        state.dragConnectedWalls.forEach(c => {
                            if (c.which === 'start') { c.wall.x1 = endX; c.wall.y1 = endY; }
                            else if (c.which === 'end') { c.wall.x2 = endX; c.wall.y2 = endY; }
                        });
                    }
                } else if (state.dragState === 'end') {
                    // Dimension Constraint System (Update 4): Preserves locked length
                    if (item.isLocked && item.lockedLength) {
                        const targetLenPx = item.lockedLength * (state.pixelsPerFoot || 15);
                        const curDx = endX - item.x1;
                        const curDy = endY - item.y1;
                        const curLen = Math.hypot(curDx, curDy);
                        if (curLen > 1) {
                            endX = Math.round(item.x1 + (curDx / curLen) * targetLenPx);
                            endY = Math.round(item.y1 + (curDy / curLen) * targetLenPx);
                        }
                    }

                    item.x2 = endX;
                    item.y2 = endY;

                    // Intelligent Wall Connection (Update 1): dynamically adjust joined walls
                    if (state.dragConnectedWalls && state.dragConnectedWalls.length > 0) {
                        state.dragConnectedWalls.forEach(c => {
                            if (c.which === 'start') { c.wall.x1 = endX; c.wall.y1 = endY; }
                            else if (c.which === 'end') { c.wall.x2 = endX; c.wall.y2 = endY; }
                        });
                    }
                } else if (state.dragState === 'move') {
                    let dx = rawX - state.dragStartX;
                    let dy = rawY - state.dragStartY;

                    if (item.type === 'asset_pillar') {
                        const ox = state.origItem.x !== undefined ? state.origItem.x : 0;
                        const oy = state.origItem.y !== undefined ? state.origItem.y : 0;
                        const snap = getPillarSnapPoint(ox + dx, oy + dy);
                        item.x = Math.round(snap.x);
                        item.y = Math.round(snap.y);
                    } else if (item.type === 'asset_stair') {
                        const ox = state.origItem.x !== undefined ? state.origItem.x : (state.origItem.x1 + state.origItem.x2) / 2;
                        const oy = state.origItem.y !== undefined ? state.origItem.y : (state.origItem.y1 + state.origItem.y2) / 2;
                        item.x = Math.round(ox + dx);
                        item.y = Math.round(oy + dy);
                        if (state.origItem.x1 !== undefined) {
                            item.x1 = Math.round(state.origItem.x1 + dx);
                            item.y1 = Math.round(state.origItem.y1 + dy);
                            item.x2 = Math.round(state.origItem.x2 + dx);
                            item.y2 = Math.round(state.origItem.y2 + dy);
                        }
                    } else if (item.x1 !== undefined) {
                        item.x1 = Math.round(state.origItem.x1 + dx);
                        item.y1 = Math.round(state.origItem.y1 + dy);
                        item.x2 = Math.round(state.origItem.x2 + dx);
                        item.y2 = Math.round(state.origItem.y2 + dy);

                        // Intelligent Wall Connection (Update 1): dynamically adjust joined walls at both endpoints
                        if (state.dragConnectedWallsStart && state.dragConnectedWallsStart.length > 0) {
                            state.dragConnectedWallsStart.forEach(c => {
                                if (c.which === 'start') { c.wall.x1 = item.x1; c.wall.y1 = item.y1; }
                                else if (c.which === 'end') { c.wall.x2 = item.x1; c.wall.y2 = item.y1; }
                            });
                        }
                        if (state.dragConnectedWallsEnd && state.dragConnectedWallsEnd.length > 0) {
                            state.dragConnectedWallsEnd.forEach(c => {
                                if (c.which === 'start') { c.wall.x1 = item.x2; c.wall.y1 = item.y2; }
                                else if (c.which === 'end') { c.wall.x2 = item.x2; c.wall.y2 = item.y2; }
                            });
                        }
                    } else {
                        item.x = Math.round(state.origItem.x + dx);
                        item.y = Math.round(state.origItem.y + dy);
                    }
                }
                draw2D();
            }
            return;
        }

        if (!isDrawing) {
            currentX = rawX;
            currentY = rawY;
            if (!e.shiftKey && state.continuousSnap) state.continuousSnap = null;
            if (state.drawMode === 'door' || state.drawMode === 'window') state.hoverSnap = getClosestWall(rawX, rawY, 20);
            else state.hoverSnap = null;

            if (e.shiftKey && state.continuousSnap && !state.continuousSnap.active) {
                state.continuousSnap.hover = Math.hypot(rawX - state.continuousSnap.x, rawY - state.continuousSnap.y) < 20 / state.zoom;
            }
            draw2D();
            return;
        }

        // Active Wall Drawing Snapping (Updates 1 & 5)
        if (isDrawing && ['wall', 'balcony_wall'].includes(state.drawMode)) {
            let candX = rawX, candY = rawY;

            // Angle Snapping: 15°, 30°, 45°, 90°, Parallel, Perpendicular (Update 5)
            if (!state.angleSnap || state.angleSnap.enabled !== false || e.shiftKey) {
                const guide = getAngleSnapGuide(startX, startY, rawX, rawY);
                if (guide.isSnapped) {
                    candX = guide.x;
                    candY = guide.y;
                    state.activeAngleGuide = guide;
                } else {
                    state.activeAngleGuide = null;
                }
            } else {
                state.activeAngleGuide = null;
            }

            // Magnetic Snapping for Endpoints & Intersections (Update 1)
            const snap = findWallEndpointOrIntersectionSnap(candX, candY);
            if (snap) {
                candX = snap.x;
                candY = snap.y;
                state.activeSnapPoint = snap;
            } else {
                state.activeSnapPoint = null;
            }

            currentX = candX;
            currentY = candY;
            draw2D();
            return;
        }

        let endX = rawX, endY = rawY;
        if ((state.drawMode === 'door' || state.drawMode === 'window') && state.activeSnapWall) {
            const proj = pointToLineDistance(rawX, rawY, state.activeSnapWall.wall.x1, state.activeSnapWall.wall.y1, state.activeSnapWall.wall.x2, state.activeSnapWall.wall.y2);
            endX = proj.x;
            endY = proj.y;
        } else if (state.drawMode === 'measure') {
            const snap = getClosestWall(rawX, rawY, 20);
            if (snap) {
                endX = snap.projX;
                endY = snap.projY;
            } else if (e.shiftKey) {
                if (Math.abs(endX - startX) > Math.abs(endY - startY)) endY = startY; else endX = startX;
            }
        } else if (e.shiftKey && ['asset_slab', 'asset_stair'].includes(state.drawMode)) {
            if (Math.abs(endX - startX) > Math.abs(endY - startY)) endY = startY; else endX = startX;
        } else if (state.drawMode === 'furn_bed') {
            let angle = Math.atan2(rawY - startY, rawX - startX);
            if (e.shiftKey) angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            const bVal = document.getElementById('bed-type') ? document.getElementById('bed-type').value : 'double';
            let forcedFt = bVal === 'single' ? 3.0 : (bVal === 'king' ? 6.5 : 5.0);
            endX = startX + Math.cos(angle) * (forcedFt * state.pixelsPerFoot);
            endY = startY + Math.sin(angle) * (forcedFt * state.pixelsPerFoot);
        } else if (state.drawMode === 'furn_sofa') {
            let angle = Math.atan2(rawY - startY, rawX - startX);
            if (e.shiftKey) angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            const sVal = document.getElementById('sofa-type') ? document.getElementById('sofa-type').value : '3_seater';
            let forcedFt = sVal === 'armchair' ? 3.0 : (sVal === 'l_shape' ? 7.5 : (sVal === 'curved' ? 7.0 : 6.5));
            endX = startX + Math.cos(angle) * (forcedFt * state.pixelsPerFoot);
            endY = startY + Math.sin(angle) * (forcedFt * state.pixelsPerFoot);
        } else if (state.drawMode === 'furn_almira') {
            let angle = Math.atan2(rawY - startY, rawX - startX);
            if (e.shiftKey) angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            const aVal = document.getElementById('almira-type') ? document.getElementById('almira-type').value : '2_door';
            let forcedFt = aVal === '4_door_loft' ? 7.0 : (aVal === '3_door_sliding' ? 6.0 : 4.0);
            endX = startX + Math.cos(angle) * (forcedFt * state.pixelsPerFoot);
            endY = startY + Math.sin(angle) * (forcedFt * state.pixelsPerFoot);
        } else if (state.drawMode === 'furn_dining') {
            let angle = Math.atan2(rawY - startY, rawX - startX);
            if (e.shiftKey) angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            const dVal = document.getElementById('dining-type') ? document.getElementById('dining-type').value : '4_seater';
            let forcedFt = dVal === '6_seater' ? 6.0 : (dVal === 'round' ? 4.5 : 4.5);
            endX = startX + Math.cos(angle) * (forcedFt * state.pixelsPerFoot);
            endY = startY + Math.sin(angle) * (forcedFt * state.pixelsPerFoot);
        }
        currentX = endX;
        currentY = endY;
        draw2D();
    });

    canvas.addEventListener('mouseup', (e) => {
        // Step 1: Multi-Point Polygon Plot Point Dragging End (Update 3)
        if (state.step === 1 && state.plotType === 'polygon' && state.dragPolygonVertexIdx !== null && state.dragPolygonVertexIdx !== undefined) {
            state.dragPolygonVertexIdx = null;
            calculateBoundary();
            saveHistory();
            if (typeof renderPolygonEdgeInputs === 'function') renderPolygonEdgeInputs();
            draw2D();
            return;
        }

        if (state.isPanning) {
            state.isPanning = false;
            canvas.style.cursor = state.drawMode === 'edit' ? 'default' : (state.drawMode === 'room' ? 'pointer' : 'crosshair');
            return;
        }

        // Edit Mode: Marquee Resolution or Drag Drop
        if (state.drawMode === 'edit') {
            if (state.isMarquee) {
                state.isMarquee = false;
                const minX = Math.min(state.marqueeStartX, state.marqueeCurrentX);
                const maxX = Math.max(state.marqueeStartX, state.marqueeCurrentX);
                const minY = Math.min(state.marqueeStartY, state.marqueeCurrentY);
                const maxY = Math.max(state.marqueeStartY, state.marqueeCurrentY);

                if (Math.hypot(maxX - minX, maxY - minY) > 8) {
                    const selected = [];
                    const checkItemInBox = (list) => {
                        list.forEach((item, i) => {
                            if (!item) return;
                            if (item.x1 !== undefined) {
                                const midX = (item.x1 + item.x2) / 2;
                                const midY = (item.y1 + item.y2) / 2;
                                if ((item.x1 >= minX && item.x1 <= maxX && item.y1 >= minY && item.y1 <= maxY) ||
                                    (item.x2 >= minX && item.x2 <= maxX && item.y2 >= minY && item.y2 <= maxY) ||
                                    (midX >= minX && midX <= maxX && midY >= minY && midY <= maxY)) {
                                    selected.push({ list, index: i, item });
                                }
                            } else if (item.x !== undefined) {
                                if (item.x >= minX && item.x <= maxX && item.y >= minY && item.y <= maxY) {
                                    selected.push({ list, index: i, item });
                                }
                            }
                        });
                    };

                    checkItemInBox(state.outerWalls);
                    checkItemInBox(state.partitions);
                    checkItemInBox(state.assets);
                    checkItemInBox(state.rooms);

                    state.selectedObjects = selected;
                    state.selectedObj = selected.length === 1 ? selected[0] : null;
                }
                draw2D();
                return;
            }

            if (state.dragState && state.selectedObj) {
                const item = state.selectedObj.item;
                const isDoorOrWindow = (item.type === 'door' || item.type === 'window');

                if (isDoorOrWindow && state.origItem) {
                    const distMoved = Math.hypot(item.x1 - state.origItem.x1, item.y1 - state.origItem.y1);
                    if (distMoved < 3) {
                        // Clicked without moving: toggle door swing direction
                        if (item.type === 'door') {
                            item.swing = (item.swing === -1) ? 1 : -1;
                        }
                    } else {
                        // Dragged/moved: dynamically heal the old wall and cleanly cut the new wall
                        const midX = (item.x1 + item.x2) / 2;
                        const midY = (item.y1 + item.y2) / 2;

                        // Remove item from its current list
                        const currentList = state.selectedObj.list;
                        const currIdx = currentList.indexOf(item);
                        if (currIdx > -1) currentList.splice(currIdx, 1);

                        // Heal the wall segments where the door was originally located
                        healWallAt(state.origItem, state.origList);

                        // Find the closest wall at new drop position
                        const snap = getClosestWall(midX, midY, 35);
                        if (snap) {
                            const doorLen = Math.hypot(state.origItem.x2 - state.origItem.x1, state.origItem.y2 - state.origItem.y1);
                            const proj = pointToLineDistance(midX, midY, snap.wall.x1, snap.wall.y1, snap.wall.x2, snap.wall.y2);
                            const wDx = snap.wall.x2 - snap.wall.x1;
                            const wDy = snap.wall.y2 - snap.wall.y1;
                            const wLen = Math.hypot(wDx, wDy);
                            const halfT = (doorLen / 2) / (wLen || 1);
                            let tA = Math.max(0, proj.t - halfT);
                            let tB = Math.min(1, proj.t + halfT);
                            if (tA === 0 && wLen >= doorLen) tB = Math.min(1, doorLen / wLen);
                            if (tB === 1 && wLen >= doorLen) tA = Math.max(0, 1 - (doorLen / wLen));

                            const pA = { x: snap.wall.x1 + tA * wDx, y: snap.wall.y1 + tA * wDy };
                            const pB = { x: snap.wall.x1 + tB * wDx, y: snap.wall.y1 + tB * wDy };

                            const newOpening = splitWallWithOpening(
                                snap.wall,
                                pA,
                                pB,
                                state.origItem.type,
                                state.origItem.subType,
                                snap.list
                            );
                            if (newOpening) {
                                newOpening.swing = state.origItem.swing || 1;
                                state.selectedObj = { list: snap.list, index: snap.list.indexOf(newOpening), item: newOpening };
                            }
                        } else {
                            // Revert if dropped in empty space
                            const revertSnap = getClosestWall((state.origItem.x1 + state.origItem.x2) / 2, (state.origItem.y1 + state.origItem.y2) / 2, 35);
                            if (revertSnap) {
                                const restored = splitWallWithOpening(
                                    revertSnap.wall,
                                    { x: state.origItem.x1, y: state.origItem.y1 },
                                    { x: state.origItem.x2, y: state.origItem.y2 },
                                    state.origItem.type,
                                    state.origItem.subType,
                                    revertSnap.list
                                );
                                if (restored) {
                                    restored.swing = state.origItem.swing || 1;
                                    state.selectedObj = { list: revertSnap.list, index: revertSnap.list.indexOf(restored), item: restored };
                                }
                            } else {
                                state.origList.push(state.origItem);
                                state.selectedObj = { list: state.origList, index: state.origList.indexOf(state.origItem), item: state.origItem };
                            }
                        }
                    }
                }

                if (state.selectedObj && (state.selectedObj.list === state.outerWalls || state.selectedObj.item.type === 'wall')) {
                    if (typeof syncBoundaryFromOuterWalls === 'function') syncBoundaryFromOuterWalls();
                }
                saveHistory();
                state.dragState = null;
                state.dragConnectedWalls = null;
                state.dragConnectedWallsStart = null;
                state.dragConnectedWallsEnd = null;
                state.activeSnapPoint = null;
                draw2D();
                if (state.selectedObj && state.selectedObj.item.x !== undefined) updateVastuList();
                if (state.step === 6 && typeof generate3D === 'function') generate3D();
            }
            return;
        }

        if (!isDrawing || (state.step < 3 || state.step > 5)) return;
        isDrawing = false;
        const dist = Math.hypot(currentX - startX, currentY - startY);

        // Commit Drawn Wall & T-Junction Cleanup (Updates 1 & 7)
        if (['wall', 'balcony_wall'].includes(state.drawMode) && dist > 10) {
            saveHistory();

            // 1. Resolve T-junction at start point if snapped to wall line
            if (state.drawingStartSnap && state.drawingStartSnap.type === 't_junction' && state.drawingStartSnap.wall) {
                const targetList = state.outerWalls.includes(state.drawingStartSnap.wall) ? state.outerWalls : state.partitions;
                splitWallAtTIntersection(state.drawingStartSnap.wall, targetList, startX, startY);
            }

            // 2. Resolve T-junction at end point if snapped to wall line
            if (state.activeSnapPoint && state.activeSnapPoint.type === 't_junction' && state.activeSnapPoint.wall) {
                const targetList = state.outerWalls.includes(state.activeSnapPoint.wall) ? state.outerWalls : state.partitions;
                splitWallAtTIntersection(state.activeSnapPoint.wall, targetList, currentX, currentY);
            }

            const wSet = state.wallSettings || { thicknessInches: 4.5, heightFt: 11.0, baseElevationFt: 0.0, classification: 'interior' };

            if (state.drawMode === 'wall') {
                const newWall = (typeof createWall === 'function')
                    ? createWall(startX, startY, currentX, currentY, {
                        type: 'wall',
                        thicknessInches: wSet.thicknessInches || 4.5,
                        heightFt: wSet.heightFt || 11.0,
                        baseElevationFt: wSet.baseElevationFt || 0.0,
                        classification: wSet.classification || 'interior'
                    })
                    : { x1: startX, y1: startY, x2: currentX, y2: currentY, type: 'wall', thickness: (wSet.thicknessInches >= 8.5 ? 'thick' : 'thin') };
                state.partitions.push(newWall);
            } else if (state.drawMode === 'balcony_wall') {
                const bHeight = document.getElementById('balcony-height');
                const hVal = bHeight ? (parseFloat(bHeight.value) || 3) : 3;
                const newWall = (typeof createWall === 'function')
                    ? createWall(startX, startY, currentX, currentY, {
                        type: 'balcony_wall',
                        heightFt: hVal,
                        thicknessInches: 4.5,
                        classification: 'interior'
                    })
                    : { x1: startX, y1: startY, x2: currentX, y2: currentY, type: 'balcony_wall', heightFt: hVal, thickness: 'thin' };
                state.partitions.push(newWall);
            }

            if (e && e.shiftKey) {
                state.continuousSnap = { x: currentX, y: currentY, active: false, hover: false };
            } else {
                state.continuousSnap = null;
            }

            state.activeSnapPoint = null;
            state.activeAngleGuide = null;
            state.drawingStartSnap = null;
            draw2D();
            if (state.step === 6 && typeof generate3D === 'function') generate3D();
            return;
        }

        if (state.drawMode === 'door' || state.drawMode === 'window') {
            const snapWall = state.activeSnapWall || state.hoverSnap || (typeof getClosestWall === 'function' ? getClosestWall(currentX, currentY, 25) : null);
            if (snapWall && snapWall.wall) {
                saveHistory();
                const doorSubType = state.drawMode === 'door' ? (document.getElementById('door-sub-type')?.value || 'room') : null;
                const targetList = snapWall.isOuter ? state.outerWalls : state.partitions;
                const ppf = (state.pixelsPerFoot && isFinite(state.pixelsPerFoot) && state.pixelsPerFoot > 0) ? state.pixelsPerFoot : 15;

                let pStart, pEnd;
                if (dist > 5) {
                    pStart = { x: startX, y: startY };
                    pEnd = { x: currentX, y: currentY };
                } else {
                    const w = snapWall.wall;
                    const wDx = w.x2 - w.x1;
                    const wDy = w.y2 - w.y1;
                    const wLen = Math.hypot(wDx, wDy);
                    if (wLen > 2) {
                        const ux = wDx / wLen;
                        const uy = wDy / wLen;
                        let openFt = 3.0;
                        if (state.drawMode === 'door') {
                            openFt = doorSubType === 'entrance' ? 4.0 : (doorSubType === 'channel' ? 6.0 : 3.0);
                        } else {
                            openFt = 4.0;
                        }
                        const halfPx = (openFt * ppf) / 2;
                        const centerX = snapWall.projX !== undefined ? snapWall.projX : startX;
                        const centerY = snapWall.projY !== undefined ? snapWall.projY : startY;
                        pStart = { x: centerX - ux * halfPx, y: centerY - uy * halfPx };
                        pEnd = { x: centerX + ux * halfPx, y: centerY + uy * halfPx };
                    } else {
                        pStart = { x: startX, y: startY };
                        pEnd = { x: currentX, y: currentY };
                    }
                }

                splitWallWithOpening(
                    snapWall.wall,
                    pStart,
                    pEnd,
                    state.drawMode,
                    doorSubType,
                    targetList
                );

                if (typeof showToast === 'function') {
                    showToast(`Placed ${state.drawMode === 'door' ? 'Door' : 'Window'} successfully!`, 'success');
                }
            }
            state.activeSnapWall = null;
            isDrawing = false;
        } else if (state.drawMode === 'measure') {
            if (dist > 5) {
                saveHistory();
                if (!state.measurements) state.measurements = [];
                const ppf = (state.pixelsPerFoot && isFinite(state.pixelsPerFoot) && state.pixelsPerFoot > 0) ? state.pixelsPerFoot : 15;
                const distFt = (dist / ppf).toFixed(1);
                state.measurements.push({
                    id: 'meas_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                    x1: Math.round(startX),
                    y1: Math.round(startY),
                    x2: Math.round(currentX),
                    y2: Math.round(currentY),
                    distFt: distFt
                });
                if (typeof showToast === 'function') showToast(`Measured: ${distFt} ft`, 'info');
            } else {
                // Clicking without dragging in measure mode selects clicked object without blocking
                const clicked = getClickedObject(rawX, rawY);
                if (clicked) {
                    state.selectedObj = clicked;
                    state.selectedObjects = [clicked];
                }
            }
        } else if (state.drawMode.startsWith('furn_')) {
            saveHistory();
            let sub = null;
            let forcedFt = 5.0;
            const ppf = state.pixelsPerFoot || 15;
            if (state.drawMode === 'furn_bed') {
                const bEl = document.getElementById('bed-type');
                sub = bEl ? bEl.value : 'double';
                forcedFt = sub === 'single' ? 3.0 : (sub === 'king' ? 6.5 : 5.0);
            } else if (state.drawMode === 'furn_almira') {
                const aEl = document.getElementById('almira-type');
                sub = aEl ? aEl.value : '2_door';
                forcedFt = sub === '4_door_loft' ? 7.0 : (sub === '3_door_sliding' ? 6.0 : 4.0);
            } else if (state.drawMode === 'furn_sofa') {
                const sEl = document.getElementById('sofa-type');
                sub = sEl ? sEl.value : '3_seater';
                forcedFt = sub === 'armchair' ? 3.0 : (sub === 'l_shape' ? 7.5 : (sub === 'curved' ? 7.0 : 6.5));
            } else if (state.drawMode === 'furn_dining') {
                const dEl = document.getElementById('dining-type');
                sub = dEl ? dEl.value : '4_seater';
                forcedFt = sub === '6_seater' ? 6.0 : (sub === 'round' ? 4.5 : 4.5);
            }

            let x1 = startX, y1 = startY, x2 = currentX, y2 = currentY;
            if (dist <= 10) {
                const halfLen = (forcedFt * ppf) / 2;
                x1 = rawX - halfLen;
                y1 = rawY;
                x2 = rawX + halfLen;
                y2 = rawY;
            }
            const newFurn = { x1, y1, x2, y2, type: state.drawMode, subType: sub };
            state.assets.push(newFurn);
            state.selectedObj = { list: state.assets, index: state.assets.length - 1, item: newFurn };
            setDrawMode('edit');
        } else if (['asset_slab', 'asset_stair'].includes(state.drawMode) && dist > 10) {
            saveHistory();
            if (state.drawMode === 'asset_slab') {
                state.assets.push({ x1: startX, y1: startY, x2: currentX, y2: currentY, type: 'asset_slab' });
            } else if (state.drawMode === 'asset_stair') {
                const sSet = state.stairSettings || { layout: 'u_shape', numSteps: 20, flightWidthFt: 3.0, autoCutout: true, rotation: 0, flip: false };
                const newStair = createStaircaseAsset((startX + currentX) / 2, (startY + currentY) / 2, sSet.layout || 'u_shape', sSet);
                state.assets.push(newStair);
                state.selectedObj = { list: state.assets, index: state.assets.length - 1, item: newStair };
                setDrawMode('edit');
            }

            if (e && e.shiftKey) {
                state.continuousSnap = { x: currentX, y: currentY, active: false, hover: false };
            } else {
                state.continuousSnap = null;
            }
        } else {
            if (e && e.shiftKey) state.continuousSnap = null;
        }

        state.activeSnapPoint = null;
        state.activeAngleGuide = null;
        state.drawingStartSnap = null;
        startX = 0;
        startY = 0;
        currentX = 0;
        currentY = 0;
        isDrawing = false;
        if (typeof triggerActiveRenderers === 'function') {
            triggerActiveRenderers();
        } else {
            draw2D();
            if (state.step === 6 && typeof generate3D === 'function') generate3D();
        }
    });

    canvas.addEventListener('wheel', (e) => {
        if (state.currentView && state.currentView !== '2d') return;
        e.preventDefault();
        const delta = e.deltaY * 0.001;
        const { rawX, rawY } = getMouseCoords(e);
        let newZoom = Math.max(0.2, Math.min(5, state.zoom - delta));
        state.panX -= rawX * (newZoom - state.zoom);
        state.panY -= rawY * (newZoom - state.zoom);
        state.zoom = newZoom;
        draw2D();
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
        if (e.key === 'Shift' && state.continuousSnap) {
            state.continuousSnap = null;
            draw2D();
        }
    });
}

// Global Exports
window.initBlueprintCanvas = initBlueprintCanvas;
window.resizeCanvas = resizeCanvas;
window.changeZoom = changeZoom;
window.resetZoom = resetZoom;
window.draw2D = draw2D;
window.deselectObject = deselectObject;
window.deleteSelected = deleteSelected;
window.downloadPlan = downloadPlan;
window.toggleDoorSwing = toggleDoorSwing;
window.rotateCurrentMep = rotateCurrentMep;
window.toggleLayerVisibility = toggleLayerVisibility;
window.toggleLayerLock = toggleLayerLock;
window.toggleLayerManager = toggleLayerManager;
window.setAllLayersVisibility = setAllLayersVisibility;
window.unlockAllLayers = unlockAllLayers;
window.changeSelectedWallThickness = changeSelectedWallThickness;
window.changeSelectedWallHeight = changeSelectedWallHeight;
window.changeSelectedWallElevation = changeSelectedWallElevation;
window.changeSelectedWallClassification = changeSelectedWallClassification;
window.changeSelectedWallMaterial = changeSelectedWallMaterial;
window.toggleSelectedWallLock = toggleSelectedWallLock;
window.rotateSelectedGroup = rotateSelectedGroup;
window.applyParametricRoomDimensions = applyParametricRoomDimensions;
window.applyWallOffset = applyWallOffset;
window.findWallEndpointOrIntersectionSnap = findWallEndpointOrIntersectionSnap;
window.getAngleSnapGuide = getAngleSnapGuide;
window.findConnectedWalls = findConnectedWalls;
window.splitWallAtTIntersection = splitWallAtTIntersection;
window.getRoomBoundingData = getRoomBoundingData;
window.drawPolygonPlotEditor2D = drawPolygonPlotEditor2D;
window.syncBoundaryFromOuterWalls = syncBoundaryFromOuterWalls;
window.clearMeasurements = clearMeasurements;


