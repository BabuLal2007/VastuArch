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
        if (typeof ResizeObserver !== 'undefined' && container) {
            const ro = new ResizeObserver(() => resizeCanvas());
            ro.observe(container);
        }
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
    const pt = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
    const mouseX = (pt.clientX || 0) - rect.left;
    const mouseY = (pt.clientY || 0) - rect.top;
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
    const newState = (forceState !== null) ? forceState : isHidden;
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
    delete w.heightStartFt;
    delete w.heightEndFt;
    draw2D();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

function changeSelectedWallEndHeights(startFt, endFt) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const w = state.selectedObj.item;
    saveHistory();
    const baseH = parseFloat(w.heightFt) || 11.0;
    if (startFt !== null && startFt !== undefined) {
        w.heightStartFt = Math.max(1, Math.min(30, parseFloat(startFt) || baseH));
    } else if (w.heightStartFt === undefined) {
        w.heightStartFt = baseH;
    }
    if (endFt !== null && endFt !== undefined) {
        w.heightEndFt = Math.max(1, Math.min(30, parseFloat(endFt) || baseH));
    } else if (w.heightEndFt === undefined) {
        w.heightEndFt = baseH;
    }
    draw2D();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof generate3D === 'function') generate3D();
}

function applySelectedWallSlant(mode) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const w = state.selectedObj.item;
    const baseH = parseFloat(w.heightFt) || 11.0;
    if (mode === 'up') {
        changeSelectedWallEndHeights(Math.max(2, baseH - 2.5), baseH + 2.5);
    } else if (mode === 'down') {
        changeSelectedWallEndHeights(baseH + 2.5, Math.max(2, baseH - 2.5));
    } else {
        changeSelectedWallHeight(baseH);
    }
    if (typeof showObjectInspector === 'function') showObjectInspector();
}

window.changeSelectedWallEndHeights = changeSelectedWallEndHeights;
window.applySelectedWallSlant = applySelectedWallSlant;

function update3DElevationElementProp(id, key, val) {
    if (!Array.isArray(state.elevationElements)) return;
    const el = state.elevationElements.find(x => x && x.id === id);
    if (!el) return;
    if (key.startsWith('pos.')) el.position[key.split('.')[1]] = parseFloat(val) || 0;
    else if (key.startsWith('rot.')) el.rotation[key.split('.')[1]] = parseFloat(val) || 0;
    else if (key.startsWith('mat.')) {
        if (!el.materials) el.materials = { primary: {} };
        if (!el.materials.primary) el.materials.primary = {};
        el.materials.primary[key.split('.')[1]] = val;
    } else {
        if (!el.params) el.params = {};
        el.params[key] = val;
    }
    if (typeof saveCurrentProject === 'function') saveCurrentProject(true);
    if (typeof generate3D === 'function') generate3D(true);
}

function delete3DElevationElement(id) {
    if (!Array.isArray(state.elevationElements)) return;
    state.elevationElements = state.elevationElements.filter(x => x && x.id !== id);
    if (typeof deselect3DObject === 'function') deselect3DObject();
    if (typeof saveCurrentProject === 'function') saveCurrentProject(true);
    if (typeof generate3D === 'function') generate3D(true);
}

window.update3DElevationElementProp = update3DElevationElementProp;
window.delete3DElevationElement = delete3DElevationElement;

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
        // Collapsible sliding iron channel gate track and lattice bars
        ctx.strokeStyle = '#4b5563';
        ctx.lineWidth = 2 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        const gateFoldLen = Math.min(r * 0.45, Math.max(1.5 * (state.pixelsPerFoot || 15), r * 0.35));
        const barCount = Math.max(5, Math.round(gateFoldLen / (0.4 * (state.pixelsPerFoot || 15))));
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

    if (wall.subType === 'sliding' || (wall.gateOpenType && wall.gateOpenType.includes('slide') || wall.gateOpenType && wall.gateOpenType.startsWith('telescopic_'))) {
        const openMode = wall.gateOpenType || 'sliding';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2.5 / state.zoom;
        const panels = openMode === 'telescopic_3' ? 3 : (openMode === 'telescopic_2' || openMode === 'biparting_slide' || wall.subType === 'sliding' ? 2 : 1);
        for (let p = 0; p < panels; p++) {
            const off = (p - (panels - 1) / 2) * (ht * 0.45);
            const tStart = openMode === 'biparting_slide' ? (p === 0 ? 0 : 0.5) : (p / panels) * 0.92;
            const tEnd = openMode === 'biparting_slide' ? (p === 0 ? 0.5 : 1) : Math.min(1, tStart + (1 / panels) + 0.05);
            ctx.beginPath();
            ctx.moveTo(x1 + Math.cos(wallAngle) * (r * tStart) + nx * off, y1 + Math.sin(wallAngle) * (r * tStart) + ny * off);
            ctx.lineTo(x1 + Math.cos(wallAngle) * (r * tEnd) + nx * off, y1 + Math.sin(wallAngle) * (r * tEnd) + ny * off);
            ctx.stroke();
        }
        // Dashed retract pocket indicator
        ctx.strokeStyle = '#0ea5e9';
        ctx.lineWidth = 1.4 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        const dirSign = openMode === 'single_slide_right' ? 1 : -1;
        if (openMode === 'biparting_slide') {
            ctx.beginPath();
            ctx.moveTo(x1, y1 + ny * (ht * 0.5)); ctx.lineTo(x1 - Math.cos(wallAngle) * (r * 0.48), y1 - Math.sin(wallAngle) * (r * 0.48) + ny * (ht * 0.5));
            ctx.moveTo(x2, y2 + ny * (ht * 0.5)); ctx.lineTo(x2 + Math.cos(wallAngle) * (r * 0.48), y2 + Math.sin(wallAngle) * (r * 0.48) + ny * (ht * 0.5));
            ctx.stroke();
        } else {
            const retractLen = openMode === 'telescopic_3' ? r * 0.36 : (openMode === 'telescopic_2' ? r * 0.52 : r * 0.95);
            const basePt = dirSign < 0 ? { x: x1, y: y1 } : { x: x2, y: y2 };
            ctx.beginPath();
            ctx.moveTo(basePt.x + nx * (ht * 0.5), basePt.y + ny * (ht * 0.5));
            ctx.lineTo(basePt.x + dirSign * Math.cos(wallAngle) * retractLen + nx * (ht * 0.5), basePt.y + dirSign * Math.sin(wallAngle) * retractLen + ny * (ht * 0.5));
            ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
        return;
    }

    if (wall.gateOpenType === 'double_swing_inward' || wall.gateOpenType === 'three_section_wicket') {
        const isThreeSec = wall.gateOpenType === 'three_section_wicket';
        const sections = isThreeSec
            ? [{ t0: 0, t1: 0.28, hingeAtStart: true }, { t0: 0.28, t1: 0.64, hingeAtStart: true }, { t0: 0.64, t1: 1.0, hingeAtStart: false }]
            : [{ t0: 0, t1: 0.5, hingeAtStart: true }, { t0: 0.5, t1: 1.0, hingeAtStart: false }];
        sections.forEach(sec => {
            const secLen = r * (sec.t1 - sec.t0);
            const hx = x1 + Math.cos(wallAngle) * (r * (sec.hingeAtStart ? sec.t0 : sec.t1));
            const hy = y1 + Math.sin(wallAngle) * (r * (sec.hingeAtStart ? sec.t0 : sec.t1));
            const baseA = sec.hingeAtStart ? wallAngle : wallAngle + Math.PI;
            const sDir = sec.hingeAtStart ? swing : -swing;
            const endA = baseA + sDir * (Math.PI / 2);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
            ctx.beginPath();
            ctx.moveTo(hx, hy);
            ctx.arc(hx, hy, secLen, baseA, endA, sDir === -1);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 1.4 / state.zoom;
            ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
            ctx.beginPath();
            ctx.arc(hx, hy, secLen, baseA, endA, sDir === -1);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 3 / state.zoom;
            ctx.beginPath();
            ctx.moveTo(hx, hy);
            ctx.lineTo(hx + Math.cos(endA) * secLen, hy + Math.sin(endA) * secLen);
            ctx.stroke();
        });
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

function getDoorOpeningWidthFt(subType, rawFt) {
    const hasCustom = Number.isFinite(rawFt) && rawFt > 0;
    if (subType === 'entrance') return hasCustom ? Math.max(4, Math.min(5, rawFt)) : 4.0;
    if (subType && subType.startsWith('steel_gate_')) return hasCustom ? Math.max(4, Math.min(16, rawFt)) : 10.0;
    if (subType === 'channel') return hasCustom ? Math.max(3, Math.min(15, rawFt)) : 6.0;
    if (subType === 'double_panel') return hasCustom ? Math.max(4, Math.min(7, rawFt)) : 5.0;
    if (subType === 'glass_sliding') return hasCustom ? Math.max(5, Math.min(12, rawFt)) : 6.0;
    if (subType === 'french_glass') return hasCustom ? Math.max(3, Math.min(6, rawFt)) : 4.0;
    if (subType === 'louvered') return hasCustom ? Math.max(2.25, Math.min(3.5, rawFt)) : 2.5;
    return hasCustom ? Math.max(2.5, Math.min(4, rawFt)) : 3.0;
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
        const lenFt = getDoorOpeningWidthFt(subType, openingLen / state.pixelsPerFoot);
        openingLen = lenFt * state.pixelsPerFoot;
    } else if (type === 'window') {
        let lenFt = Math.max(1.5, Math.min(12, openingLen / state.pixelsPerFoot));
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
        const leftSeg = {
            x1: wall.x1,
            y1: wall.y1,
            x2: cutA.x,
            y2: cutA.y,
            type: wall.type || 'wall',
            thickness: wall.thickness || 'thin',
            customMaterial: wall.customMaterial || null
        };
        if (wall.heightFt !== undefined) leftSeg.heightFt = wall.heightFt;
        if (wall.isOuterBoundary) leftSeg.isOuterBoundary = true;
        if (wall.classification) leftSeg.classification = wall.classification;
        targetList.push(leftSeg);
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
    if (wall.heightFt !== undefined) openingItem.heightFt = wall.heightFt;
    if (wall.isOuterBoundary) openingItem.isOuterBoundary = true;
    if (wall.classification) openingItem.classification = wall.classification;
    if (type === 'door' && ((subType && subType.startsWith('steel_gate_')) || wall.isOuterBoundary)) {
        const gH = (state.outerBoundary && Number(state.outerBoundary.gateHeightFt)) || Number(wall.heightFt) || 5;
        openingItem.gateHeightFt = Math.max(4, Math.min(6, gH));
        openingItem.gateOpenType = (state.outerBoundary && state.outerBoundary.gateOpenType) || 'double_swing_inward';
        // Force inward swing relative to plot centroid so gates never swing onto the road
        if (state.boundaryPolygon && state.boundaryPolygon.length >= 3) {
            const pcx = state.boundaryPolygon.reduce((s, pt) => s + pt.x, 0) / state.boundaryPolygon.length;
            const pcy = state.boundaryPolygon.reduce((s, pt) => s + pt.y, 0) / state.boundaryPolygon.length;
            const mx = (doorP1.x + doorP2.x) * 0.5, my = (doorP1.y + doorP2.y) * 0.5;
            const wa = Math.atan2(doorP2.y - doorP1.y, doorP2.x - doorP1.x);
            const dotInward = (-Math.sin(wa)) * (pcx - mx) + Math.cos(wa) * (pcy - my);
            openingItem.swing = dotInward >= 0 ? 1 : -1;
        }
    }
    targetList.push(openingItem);

    // 3. Right Wall Segment
    if (Math.hypot(wall.x2 - cutB.x, wall.y2 - cutB.y) > 2) {
        const rightSeg = {
            x1: cutB.x,
            y1: cutB.y,
            x2: wall.x2,
            y2: wall.y2,
            type: wall.type || 'wall',
            thickness: wall.thickness || 'thin',
            customMaterial: wall.customMaterial || null
        };
        if (wall.heightFt !== undefined) rightSeg.heightFt = wall.heightFt;
        if (wall.isOuterBoundary) rightSeg.isOuterBoundary = true;
        if (wall.classification) rightSeg.classification = wall.classification;
        targetList.push(rightSeg);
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
    if (!Array.isArray(state.rooms)) return;
    const z = (state.zoom && isFinite(state.zoom) && state.zoom > 0) ? state.zoom : 1;
    const r = 13 / z;

    state.rooms.forEach((room) => {
        if (!room || !Number.isFinite(room.x) || !Number.isFinite(room.y)) return;
        const label = room.name || room.type || 'Room';
        const vInfo = room.vastuInfo || (typeof evaluateVastu === 'function' ? evaluateVastu(label, room.x, room.y) : { color: 'gray' });
        const vColor = vInfo.color || 'gray';
        const isSel = !!(state.selectedObj && state.selectedObj.item === room);

        ctx.save();
        ctx.fillStyle = vColor === 'green' ? '#16a34a' :
            (vColor === 'red' ? '#dc2626' :
                (vColor === 'blue' ? '#3b82f6' :
                    (vColor === 'yellow' ? '#ca8a04' : '#64748b')));
        ctx.beginPath();
        ctx.arc(room.x, room.y, r, 0, Math.PI * 2);
        ctx.fill();

        if (isSel) {
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 2.5 / z;
            ctx.stroke();
        }

        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${11 / z}px Inter, Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label.charAt(0).toUpperCase(), room.x, room.y);

        // Crisp pill background behind room label so it stays readable over walls/furniture
        ctx.font = `bold ${11 / z}px Inter, sans-serif`;
        const textW = ctx.measureText(label).width + (10 / z);
        const pillH = 16 / z;
        const labelY = room.y + (22 / z);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fillRect(room.x - textW / 2, labelY - pillH / 2, textW, pillH);
        ctx.strokeStyle = isSel ? '#2563eb' : 'rgba(148, 163, 184, 0.6)';
        ctx.lineWidth = 1 / z;
        ctx.strokeRect(room.x - textW / 2, labelY - pillH / 2, textW, pillH);

        ctx.fillStyle = '#1f2937';
        ctx.fillText(label, room.x, labelY);
        ctx.restore();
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
    const treadFt = (asset.treadIn || 10) / 12;
    const splitLanding = !!asset.splitLanding;
    const landingSteps = splitLanding ? 2 : 1;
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
        const treadsPerFlight = Math.max(1, Math.floor((numSteps - landingSteps) / 2));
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

        if (splitLanding) {
            ctx.beginPath();
            ctx.moveTo(0, topY);
            ctx.lineTo(0, topY + landingDepth);
            ctx.stroke();
        }

        // Landing label
        ctx.fillStyle = '#92400e';
        ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(splitLanding ? "SPLIT LANDING (2 HALVES)" : "MID-LANDING (5'6\")", 0, topY + landingDepth / 2);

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

    } else if (layout === 'u_lift') {
        // 3-Sided Wrap-Around Staircase with Central Lift Shaft (doors open to +X lobby)
        const hasCenterLift = (asset.hasCenterLift !== false);
        const centerWFt = Math.max(1.0, Math.min(12.0, Number(asset.centerWidthFt !== undefined ? asset.centerWidthFt : 5.5) || 5.5));
        const centerDFt = Math.max(3.0, Math.min(10.0, Number(asset.centerDepthFt !== undefined ? asset.centerDepthFt : 5.5) || 5.5));
        const rearSteps = Math.max(2, Math.min(10, parseInt(asset.rearSteps !== undefined ? asset.rearSteps : 5, 10) || 5));
        const remSteps = Math.max(2, numSteps - rearSteps - landingSteps * 2);
        const f1Steps = Math.max(1, Math.ceil(remSteps / 2));
        const f3Steps = Math.max(1, remSteps - f1Steps);

        const centerW = centerWFt * ppf;
        const centerD = centerDFt * ppf;
        const sideRun = Math.max(centerW, Math.max(f1Steps, f3Steps) * treadFt * ppf);
        const rearRun = Math.max(centerD, rearSteps * treadFt * ppf);
        const totalW = fw + sideRun;
        const totalL = fw * 2 + rearRun;

        const leftX = -totalW / 2;
        const topY = -totalL / 2;
        const rightX = totalW / 2;
        const bottomY = totalL / 2;

        // 1. Outer U-Wrap Footprint Background (excluding open lobby recess if any)
        ctx.fillStyle = isGhost ? 'rgba(251, 191, 36, 0.25)' : (isSelected ? 'rgba(217, 119, 6, 0.15)' : 'rgba(248, 250, 252, 0.95)');
        ctx.strokeStyle = isSelected ? '#2563eb' : (isGhost ? '#d97706' : '#78350f');
        ctx.lineWidth = (isSelected ? 2.5 : 1.8) / state.zoom;
        ctx.beginPath();
        ctx.rect(leftX, topY, totalW, totalL);
        ctx.fill();
        ctx.stroke();

        // 2. Corner Landing 1 (Bottom-Left) & Corner Landing 2 (Top-Left)
        ctx.fillStyle = isSelected ? 'rgba(251, 191, 36, 0.35)' : '#fef3c7';
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.2 / state.zoom;
        // Landing 1 (Bottom-Left)
        ctx.beginPath();
        ctx.rect(leftX, bottomY - fw, fw, fw);
        ctx.fill();
        ctx.stroke();
        // Landing 2 (Top-Left)
        ctx.beginPath();
        ctx.rect(leftX, topY, fw, fw);
        ctx.fill();
        ctx.stroke();

        if (splitLanding) {
            ctx.beginPath();
            ctx.moveTo(leftX, bottomY - fw);
            ctx.lineTo(leftX + fw, bottomY);
            ctx.moveTo(leftX, topY + fw);
            ctx.lineTo(leftX + fw, topY);
            ctx.stroke();
        }

        // 3. Central Lift Shaft / Open Well (between Flight 1, Rear Flight 2, Flight 3)
        const liftX = leftX + fw;
        const liftY = topY + fw + (rearRun - centerD) / 2;
        if (hasCenterLift) {
            ctx.fillStyle = isGhost ? 'rgba(14, 165, 233, 0.18)' : 'rgba(224, 242, 254, 0.92)';
            ctx.strokeStyle = '#0284c7';
            ctx.lineWidth = 1.8 / state.zoom;
            ctx.beginPath();
            ctx.rect(liftX, liftY, centerW, centerD);
            ctx.fill();
            ctx.stroke();

            const pad = Math.min(centerW, centerD) * 0.1;
            ctx.strokeStyle = 'rgba(2, 132, 199, 0.45)';
            ctx.lineWidth = 1 / state.zoom;
            ctx.strokeRect(liftX + pad, liftY + pad, centerW - pad * 2, centerD - pad * 2);
            ctx.beginPath();
            ctx.moveTo(liftX + pad, liftY + pad);
            ctx.lineTo(liftX + centerW - pad, liftY + centerD - pad);
            ctx.moveTo(liftX + centerW - pad, liftY + pad);
            ctx.lineTo(liftX + pad, liftY + centerD - pad);
            ctx.stroke();

            // Lift Sliding Door Bar on Right (+X lobby) side
            ctx.fillStyle = '#0369a1';
            ctx.fillRect(liftX + centerW - 3.5 / state.zoom, liftY + centerD * 0.16, 4 / state.zoom, centerD * 0.68);

            ctx.fillStyle = '#0c4a6e';
            ctx.font = `bold ${Math.max(8, 9.5 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('LIFT', liftX + centerW / 2, liftY + centerD / 2 - 5 / state.zoom);
            ctx.font = `600 ${Math.max(7, 8 / state.zoom)}px Inter, sans-serif`;
            ctx.fillText(`${centerWFt.toFixed(1)}'×${centerDFt.toFixed(1)}'`, liftX + centerW / 2, liftY + centerD / 2 + 6 / state.zoom);
        } else {
            ctx.fillStyle = '#e2e8f0';
            ctx.beginPath();
            ctx.rect(liftX, topY + fw, sideRun, rearRun);
            ctx.fill();
            ctx.strokeStyle = '#94a3b8';
            ctx.stroke();
            ctx.fillStyle = '#475569';
            ctx.font = `bold ${Math.max(7, 8.5 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`OPEN WELL (${centerWFt.toFixed(1)}'×${centerDFt.toFixed(1)}')`, liftX + sideRun / 2, topY + fw + rearRun / 2);
        }

        // 4. Flight 1 Treads (Bottom: Right -> Left into Corner Landing 1)
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.2 / state.zoom;
        const f1Tread = sideRun / f1Steps;
        for (let i = 0; i < f1Steps; i++) {
            const sx = rightX - i * f1Tread;
            ctx.beginPath();
            ctx.moveTo(sx, bottomY - fw);
            ctx.lineTo(sx, bottomY);
            ctx.stroke();
        }

        // 5. Rear Flight 2 Treads (Back/Left: Bottom-Left Landing -> Top-Left Landing, rearSteps = 4-5)
        const rearTread = rearRun / rearSteps;
        for (let i = 0; i < rearSteps; i++) {
            const sy = bottomY - fw - i * rearTread;
            ctx.beginPath();
            ctx.moveTo(leftX, sy);
            ctx.lineTo(leftX + fw, sy);
            ctx.stroke();
        }

        // 6. Flight 3 Treads (Top: Left -> Right to upper floor)
        const f3Tread = sideRun / f3Steps;
        for (let i = 0; i < f3Steps; i++) {
            const sx = leftX + fw + i * f3Tread;
            ctx.beginPath();
            ctx.moveTo(sx, topY);
            ctx.lineTo(sx, topY + fw);
            ctx.stroke();
        }

        // 7. Walking Direction Line & Arrow (UP Bottom-Right -> Left -> Up Rear -> Right to 11')
        const f1MidY = bottomY - fw / 2;
        const rearMidX = leftX + fw / 2;
        const f3MidY = topY + fw / 2;
        const startX = rightX - 4 / state.zoom;
        const endX = rightX - 4 / state.zoom;

        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.beginPath();
        ctx.moveTo(startX, f1MidY);
        ctx.lineTo(rearMidX, f1MidY);
        ctx.lineTo(rearMidX, f3MidY);
        ctx.lineTo(endX, f3MidY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#2563eb';
        ctx.beginPath();
        ctx.arc(startX, f1MidY, 3.5 / state.zoom, 0, Math.PI * 2);
        ctx.fill();

        const arrowSize = 6 / state.zoom;
        ctx.beginPath();
        ctx.moveTo(endX, f3MidY);
        ctx.lineTo(endX - arrowSize, f3MidY - arrowSize * 0.7);
        ctx.lineTo(endX - arrowSize, f3MidY + arrowSize * 0.7);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#1e3a8a';
        ctx.font = `bold ${Math.max(8, 9.5 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('UP', rightX + 12 / state.zoom, f1MidY);
        ctx.fillText('11\'', rightX + 12 / state.zoom, f3MidY);
        ctx.fillStyle = '#92400e';
        ctx.font = `bold ${Math.max(7, 8 / state.zoom)}px Inter, sans-serif`;
        ctx.fillText(`${rearSteps}R`, rearMidX, topY + fw + rearRun / 2);

        if (asset.autoCutout !== false) {
            ctx.save();
            ctx.strokeStyle = '#f59e0b';
            ctx.setLineDash([5 / state.zoom, 3 / state.zoom]);
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.strokeRect(leftX - 3, topY - 3, totalW + 6, totalL + 6);
            ctx.restore();
        }

    } else if (layout === 'l_shape') {
        const f2Steps = asset.lArmSteps ? Math.max(1, Math.min(numSteps - landingSteps - 1, parseInt(asset.lArmSteps, 10))) : Math.max(1, Math.floor((numSteps - landingSteps) / 2));
        const f1Steps = Math.max(1, numSteps - landingSteps - f2Steps);
        const flight1Run = f1Steps * treadFt * ppf;
        const flight2Run = f2Steps * treadFt * ppf;
        const totalW = fw + flight2Run;
        const totalL = fw + flight1Run;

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

        if (splitLanding) {
            ctx.beginPath();
            ctx.moveTo(leftX, topY);
            ctx.lineTo(leftX + fw, topY + fw);
            ctx.stroke();
        }

        ctx.fillStyle = '#92400e';
        ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(splitLanding ? '2 HALVES' : 'LANDING', leftX + fw / 2, topY + fw / 2);

        // Flight 1 Treads (Vertical from bottom to corner landing)
        const stepDy = flight1Run / f1Steps;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.2 / state.zoom;
        for (let i = 1; i <= f1Steps; i++) {
            const sy = topY + fw + (i - 1) * stepDy;
            ctx.beginPath();
            ctx.moveTo(leftX, sy);
            ctx.lineTo(leftX + fw, sy);
            ctx.stroke();
        }

        // Flight 2 Treads (Horizontal from corner landing to right)
        const stepDx = flight2Run / f2Steps;
        for (let i = 1; i <= f2Steps; i++) {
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
        const treadsPerFlight = Math.max(1, Math.floor((numSteps - landingSteps) / 2));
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

function clampPillarToOuterFrame(px, py, pillarRef = null) {
    const ppf = state.pixelsPerFoot || 15;
    const pSet = pillarRef || state.pillarSettings || { shape: 'quad', w: 1.0, d: 2.0, diameter: 1.5, radius: 0.75, rotation: 0 };
    const isCircle = (pSet.subType === 'circle' || pSet.shape === 'circle');
    let effHalfW, effHalfD;
    if (isCircle) {
        const rPx = (pSet.radius || ((pSet.diameter || 1.5) / 2) || 0.75) * ppf;
        effHalfW = rPx;
        effHalfD = rPx;
    } else {
        const hw = ((pSet.w || 1.0) * ppf) / 2;
        const hd = ((pSet.d || 2.0) * ppf) / 2;
        const rot = ((pSet.rotation || 0) * Math.PI) / 180;
        const c = Math.abs(Math.cos(rot));
        const s = Math.abs(Math.sin(rot));
        effHalfW = hw * c + hd * s;
        effHalfD = hw * s + hd * c;
    }

    const walls = (state.outerWalls && state.outerWalls.length > 0) ? state.outerWalls : null;
    let fMinX = Infinity, fMaxX = -Infinity, fMinY = Infinity, fMaxY = -Infinity;
    if (walls) {
        walls.forEach(w => {
            if (!w || !Number.isFinite(w.x1) || !Number.isFinite(w.y1) || !Number.isFinite(w.x2) || !Number.isFinite(w.y2)) return;
            const halfT = (typeof getWallThicknessFt === 'function' ? getWallThicknessFt(w) : (w.thickness === 'thick' ? 0.75 : 0.45)) * ppf * 0.5;
            fMinX = Math.min(fMinX, w.x1 - halfT, w.x2 - halfT);
            fMaxX = Math.max(fMaxX, w.x1 + halfT, w.x2 + halfT);
            fMinY = Math.min(fMinY, w.y1 - halfT, w.y2 - halfT);
            fMaxY = Math.max(fMaxY, w.y1 + halfT, w.y2 + halfT);
        });
    } else if (state.boundaryPolygon && state.boundaryPolygon.length >= 3) {
        state.boundaryPolygon.forEach(pt => {
            fMinX = Math.min(fMinX, pt.x); fMaxX = Math.max(fMaxX, pt.x);
            fMinY = Math.min(fMinY, pt.y); fMaxY = Math.max(fMaxY, pt.y);
        });
    }

    if (!Number.isFinite(fMinX) || (fMaxX - fMinX) < effHalfW * 2 || (fMaxY - fMinY) < effHalfD * 2) {
        return { x: px, y: py };
    }
    return {
        x: Math.max(fMinX + effHalfW, Math.min(fMaxX - effHalfW, px)),
        y: Math.max(fMinY + effHalfD, Math.min(fMaxY - effHalfD, py))
    };
}

function getPillarSnapPoint(rawX, rawY, smoothFree = false, pillarRef = null) {
    const ppf = state.pixelsPerFoot || 15;
    const threshold = (smoothFree ? 10 : 18) / (state.zoom || 1);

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

    if (bestCorner) {
        const clamped = clampPillarToOuterFrame(bestCorner.x, bestCorner.y, pillarRef);
        return { x: clamped.x, y: clamped.y, snapped: 'corner' };
    }

    // 2. Check Wall Lines (Middle Snapping)
    const wallSnap = getClosestWall(rawX, rawY, smoothFree ? 9 : 16);
    if (wallSnap) {
        const clamped = clampPillarToOuterFrame(wallSnap.projX, wallSnap.projY, pillarRef);
        return { x: clamped.x, y: clamped.y, snapped: 'wall' };
    }

    // 3. Smooth free movement when dragging (no coarse 1-ft jump)
    if (smoothFree) {
        const clamped = clampPillarToOuterFrame(rawX, rawY, pillarRef);
        return { x: clamped.x, y: clamped.y, snapped: 'none' };
    }

    // 4. Grid Snapping (1-foot grid in pixels for initial placement)
    const gridX = Math.round(rawX / ppf) * ppf;
    const gridY = Math.round(rawY / ppf) * ppf;
    const clamped = clampPillarToOuterFrame(gridX, gridY, pillarRef);
    return { x: clamped.x, y: clamped.y, snapped: 'grid' };
}

function setSelectedPillarColor(colorHex) {
    const p2d = (state.selectedObj && state.selectedObj.item && state.selectedObj.item.type === 'asset_pillar') ? state.selectedObj.item : null;
    const p3d = (typeof selected3DItem !== 'undefined' && selected3DItem && selected3DItem.type === 'asset_pillar') ? selected3DItem : null;
    const target = p3d || p2d;
    if (!target || !colorHex) return;
    target.customColor = colorHex;
    const p2 = document.getElementById('p-color-picker');
    const g2 = document.getElementById('g-pillar-color');
    if (p2) p2.value = colorHex;
    if (g2) g2.value = colorHex;
    if (typeof saveHistory === 'function') saveHistory();
    if (typeof draw2D === 'function') draw2D();
    if (typeof generate3D === 'function') generate3D();
}
window.setSelectedPillarColor = setSelectedPillarColor;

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
            // Solid colored/slate rectangle
            ctx.fillStyle = pillar.customColor || '#1e293b';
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

function getMepFootprint(m, ppf) {
    switch (m.type) {
        case 'mep_switchboard': return { shape: 'rect', w: 1.2 * ppf, h: 0.5 * ppf };
        case 'mep_power_socket': return { shape: 'rect', w: 0.75 * ppf, h: 0.45 * ppf };
        case 'mep_wall_ac': return { shape: 'rect', w: 3.2 * ppf, h: 0.8 * ppf };
        case 'mep_mcb_box': return { shape: 'rect', w: 1.4 * ppf, h: 1.4 * ppf };
        case 'mep_exhaust_fan': return { shape: 'rect', w: 1.1 * ppf, h: 1.1 * ppf };
        case 'mep_inverter_ups': return { shape: 'rect', w: 1.5 * ppf, h: 1.1 * ppf };
        case 'mep_washing_machine': return { shape: 'rect', w: 2.0 * ppf, h: 2.0 * ppf };
        case 'mep_water_purifier': return { shape: 'rect', w: 1.2 * ppf, h: 0.7 * ppf };
        case 'mep_wash_basin': return { shape: 'rect', w: 1.8 * ppf, h: 1.3 * ppf };
        case 'mep_kitchen_sink': return { shape: 'rect', w: 2.3 * ppf, h: 1.7 * ppf };
        case 'mep_septic_tank': return { shape: 'rect', w: 4.5 * ppf, h: 3.0 * ppf };
        case 'mep_wc': return { shape: 'rect', w: 1.6 * ppf, h: 2.1 * ppf };
        case 'mep_shower': return { shape: 'rect', w: 1.6 * ppf, h: 1.6 * ppf };
        case 'mep_light_ceiling': return { shape: 'circle', r: 0.65 * ppf };
        case 'mep_geyser': return { shape: 'circle', r: 0.65 * ppf };
        case 'mep_drain_trap': return { shape: 'circle', r: 0.55 * ppf };
        case 'mep_ceiling_fan': return { shape: 'circle', r: 1.8 * ppf };
        case 'mep_overhead_tank': return { shape: 'circle', r: 1.6 * ppf };
        default: return { shape: 'circle', r: 1.0 * ppf };
    }
}

function isPointInMep(px, py, m) {
    const ppf = state.pixelsPerFoot || 15;
    const fp = getMepFootprint(m, ppf);
    const pad = 3 / (state.zoom || 1);
    const dx = px - m.x;
    const dy = py - m.y;
    if (fp.shape === 'circle') {
        return Math.hypot(dx, dy) <= (fp.r + pad);
    }
    const rotRad = -((m.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rotRad), sin = Math.sin(rotRad);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    return Math.abs(lx) <= (fp.w / 2 + pad) && Math.abs(ly) <= (fp.h / 2 + pad);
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

    // If selected in edit mode, draw tight selection outline matching the item's footprint
    if (isSelected) {
        const fp = getMepFootprint(m, ppf);
        const pad = 4 / (state.zoom || 1);
        ctx.save();
        ctx.fillStyle = 'rgba(20, 184, 166, 0.14)';
        ctx.strokeStyle = '#0d9488';
        ctx.lineWidth = 1.5 / state.zoom;
        ctx.setLineDash([4 / state.zoom, 3 / state.zoom]);
        ctx.beginPath();
        if (fp.shape === 'circle') {
            ctx.arc(0, 0, fp.r + pad, 0, Math.PI * 2);
        } else {
            ctx.rect(-fp.w / 2 - pad, -fp.h / 2 - pad, fp.w + pad * 2, fp.h + pad * 2);
        }
        ctx.fill();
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

        case 'mep_exhaust_fan': {
            const s = 1.1 * ppf;
            ctx.fillStyle = '#ecfeff';
            ctx.strokeStyle = '#0891b2';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.fillRect(-s / 2, -s / 2, s, s);
            ctx.strokeRect(-s / 2, -s / 2, s, s);
            ctx.beginPath();
            ctx.arc(0, 0, s * 0.38, 0, Math.PI * 2);
            ctx.stroke();
            for (let i = 0; i < 4; i++) {
                const a = (i * Math.PI) / 2;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(a) * s * 0.34, Math.sin(a) * s * 0.34);
                ctx.stroke();
            }
            ctx.fillStyle = '#155e75';
            ctx.font = `bold ${Math.max(5.5, 6.5 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText('EXH', 0, -s / 2 - 2 / state.zoom);
            break;
        }

        case 'mep_power_socket': {
            const w = 0.75 * ppf, h = 0.45 * ppf;
            ctx.fillStyle = '#fef3c7';
            ctx.strokeStyle = '#d97706';
            ctx.lineWidth = 1.4 / state.zoom;
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeRect(-w / 2, -h / 2, w, h);
            ctx.fillStyle = '#92400e';
            [[-w * 0.18, h * 0.08], [w * 0.18, h * 0.08], [0, -h * 0.14]].forEach(([px, py]) => {
                ctx.beginPath();
                ctx.arc(px, py, 1.4 / state.zoom, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.font = `bold ${Math.max(5.5, 6.5 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText('16A', 0, -h / 2 - 2 / state.zoom);
            break;
        }

        case 'mep_geyser': {
            const r = 0.65 * ppf;
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fillStyle = '#ffe4e6';
            ctx.fill();
            ctx.strokeStyle = '#e11d48';
            ctx.lineWidth = 1.6 / state.zoom;
            ctx.stroke();
            ctx.fillStyle = '#0ea5e9';
            ctx.beginPath();
            ctx.arc(-r * 0.45, r * 0.7, 2 / state.zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.arc(r * 0.45, r * 0.7, 2 / state.zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#9f1239';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('GY', 0, 0);
            break;
        }

        case 'mep_inverter_ups': {
            const w = 1.5 * ppf, h = 1.1 * ppf;
            ctx.fillStyle = '#f5f3ff';
            ctx.strokeStyle = '#7c3aed';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeRect(-w / 2, -h / 2, w, h);
            ctx.fillStyle = '#5b21b6';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('UPS', 0, 0);
            break;
        }

        case 'mep_washing_machine': {
            const s = 2.0 * ppf;
            ctx.fillStyle = '#f8fafc';
            ctx.strokeStyle = '#0284c7';
            ctx.lineWidth = 1.6 / state.zoom;
            ctx.fillRect(-s / 2, -s / 2, s, s);
            ctx.strokeRect(-s / 2, -s / 2, s, s);
            ctx.beginPath();
            ctx.arc(0, 0, s * 0.34, 0, Math.PI * 2);
            ctx.fillStyle = '#bae6fd';
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#0369a1';
            ctx.font = `bold ${Math.max(6.5, 7.5 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('WM', 0, 0);
            break;
        }

        case 'mep_water_purifier': {
            const w = 1.2 * ppf, h = 0.7 * ppf;
            ctx.fillStyle = '#f0fdfa';
            ctx.strokeStyle = '#0d9488';
            ctx.lineWidth = 1.5 / state.zoom;
            ctx.fillRect(-w / 2, -h / 2, w, h);
            ctx.strokeRect(-w / 2, -h / 2, w, h);
            ctx.fillStyle = '#115e59';
            ctx.font = `bold ${Math.max(6, 7 / state.zoom)}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('RO', 0, 0);
            break;
        }
    }

    ctx.restore();
}

function drawMepSchematicConnections(mepList) {
    if (!mepList || mepList.length === 0) return;

    const ppf = state.pixelsPerFoot || 15;
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const allWalls = [
        ...((curFloor && curFloor.outerWalls) || state.outerWalls || []),
        ...((curFloor && curFloor.partitions) || state.partitions || [])
    ].filter(w => w && w.type !== 'door' && w.type !== 'window');

    const segsCross = (ax, ay, bx, by, cx, cy, dx, dy) => {
        const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
        const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
        const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
        return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
    };

    const countWallCrossings = (x1, y1, x2, y2) => {
        let count = 0;
        for (let i = 0; i < allWalls.length; i++) {
            const w = allWalls[i];
            if (segsCross(x1, y1, x2, y2, w.x1, w.y1, w.x2, w.y2)) count++;
        }
        return count;
    };

    // Draw an orthogonal 90-degree conduit pipe with a smooth elbow bend
    const drawConduitPipe = (x1, y1, x2, y2, color, widthPx, dashArr, drawJunction = false) => {
        const dx = Math.abs(x2 - x1);
        const dy = Math.abs(y2 - y1);
        if (dx < 0.5 && dy < 0.5) return;

        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = widthPx / state.zoom;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (dashArr) ctx.setLineDash(dashArr.map(v => v / state.zoom));

        ctx.beginPath();
        ctx.moveTo(x1, y1);

        if (dx < 2 / state.zoom || dy < 2 / state.zoom) {
            ctx.lineTo(x2, y2);
        } else {
            // Choose L-bend orientation that minimizes wall crossings
            const cHV = countWallCrossings(x1, y1, x2, y1) + countWallCrossings(x2, y1, x2, y2);
            const cVH = countWallCrossings(x1, y1, x1, y2) + countWallCrossings(x1, y2, x2, y2);
            const cornerX = (cHV <= cVH) ? x2 : x1;
            const cornerY = (cHV <= cVH) ? y1 : y2;
            const r = Math.min(6 / state.zoom, dx * 0.4, dy * 0.4);
            ctx.arcTo(cornerX, cornerY, x2, y2, r);
            ctx.lineTo(x2, y2);
        }
        ctx.stroke();

        if (drawJunction) {
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.arc(x2, y2, 2.2 / state.zoom, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
        }
        ctx.restore();
    };

    // 1. Main Feeder Conduits: MCB Distribution Panel -> Switchboards & High-Load ACs
    const mcbBoxes = mepList.filter(m => m.type === 'mep_mcb_box');
    const switchboards = mepList.filter(m => m.type === 'mep_switchboard');
    const powerLoads = mepList.filter(m => ['mep_wall_ac', 'mep_geyser', 'mep_power_socket', 'mep_inverter_ups'].includes(m.type));

    if (mcbBoxes.length > 0) {
        const mainMcb = mcbBoxes[0];
        switchboards.forEach(sb => {
            drawConduitPipe(mainMcb.x, mainMcb.y, sb.x, sb.y, '#7c3aed', 2.0, [8, 4], false);
        });
        powerLoads.forEach(load => {
            let src = mainMcb;
            let bestD = Math.hypot(load.x - mainMcb.x, load.y - mainMcb.y);
            if (load.type !== 'mep_inverter_ups') {
                switchboards.forEach(sb => {
                    const d = Math.hypot(load.x - sb.x, load.y - sb.y);
                    if (d < bestD && countWallCrossings(sb.x, sb.y, load.x, load.y) === 0) {
                        bestD = d;
                        src = sb;
                    }
                });
            }
            const col = (load.type === 'mep_inverter_ups') ? '#7c3aed' : '#dc2626';
            drawConduitPipe(src.x, src.y, load.x, load.y, col, 1.6, [6, 3], false);
        });
    } else {
        powerLoads.forEach(load => {
            let bestSb = null;
            let bestScore = Infinity;
            switchboards.forEach(sb => {
                const d = Math.hypot(load.x - sb.x, load.y - sb.y);
                const score = d + countWallCrossings(sb.x, sb.y, load.x, load.y) * 20 * ppf;
                if (score < bestScore && d < 30 * ppf) { bestScore = score; bestSb = sb; }
            });
            if (bestSb) drawConduitPipe(bestSb.x, bestSb.y, load.x, load.y, '#dc2626', 1.6, [6, 3], false);
        });
    }

    // 2. Room-Organized Lighting & Fan Conduit Runs (Trunk-and-Branch MST)
    // Assign each ceiling light / fan / exhaust to ONE best switchboard (preferring same-room / fewest wall crossings)
    const lightAndFanFixtures = mepList.filter(m => m.type === 'mep_light_ceiling' || m.type === 'mep_ceiling_fan' || m.type === 'mep_exhaust_fan');
    const sbGroups = new Map();
    switchboards.forEach(sb => sbGroups.set(sb, []));

    lightAndFanFixtures.forEach(fix => {
        let bestSb = null;
        let bestScore = Infinity;
        switchboards.forEach(sb => {
            const d = Math.hypot(fix.x - sb.x, fix.y - sb.y);
            if (d > 35 * ppf) return;
            const crossings = countWallCrossings(sb.x, sb.y, fix.x, fix.y);
            const score = d + crossings * 18 * ppf;
            if (score < bestScore) {
                bestScore = score;
                bestSb = sb;
            }
        });
        if (bestSb) sbGroups.get(bestSb).push(fix);
    });

    // For each switchboard, route a single trunk conduit to the central hub (fan or nearest light),
    // then branch orthogonally through fixtures via Minimum Spanning Tree (standard slab-conduit looping)
    sbGroups.forEach((groupFixtures, sb) => {
        if (!groupFixtures || groupFixtures.length === 0) return;

        // Prefer a ceiling fan in the same room as the primary ceiling junction box, else nearest light
        let firstHub = null;
        let bestHubScore = Infinity;
        groupFixtures.forEach(f => {
            const d = Math.hypot(f.x - sb.x, f.y - sb.y);
            const crossings = countWallCrossings(sb.x, sb.y, f.x, f.y);
            const fanBonus = (f.type === 'mep_ceiling_fan' && crossings === 0) ? -4 * ppf : 0;
            const score = d + crossings * 18 * ppf + fanBonus;
            if (score < bestHubScore) {
                bestHubScore = score;
                firstHub = f;
            }
        });
        if (!firstHub) return;

        // Draw primary conduit from switchboard to the first ceiling junction/fan box
        drawConduitPipe(sb.x, sb.y, firstHub.x, firstHub.y, '#0d9488', 1.8, null, false);

        // Prim's MST over groupFixtures starting from firstHub using orthogonal Manhattan cost
        const connected = [firstHub];
        const remaining = groupFixtures.filter(f => f !== firstHub);

        while (remaining.length > 0) {
            let bestFrom = null;
            let bestToIdx = -1;
            let bestCost = Infinity;

            for (let ci = 0; ci < connected.length; ci++) {
                const a = connected[ci];
                for (let ri = 0; ri < remaining.length; ri++) {
                    const b = remaining[ri];
                    const manhattan = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
                    const crossings = countWallCrossings(a.x, a.y, b.x, b.y);
                    const cost = manhattan + crossings * 22 * ppf;
                    if (cost < bestCost) {
                        bestCost = cost;
                        bestFrom = a;
                        bestToIdx = ri;
                    }
                }
            }

            if (bestToIdx < 0) break;
            const nextNode = remaining.splice(bestToIdx, 1)[0];
            drawConduitPipe(bestFrom.x, bestFrom.y, nextNode.x, nextNode.y, '#10b981', 1.4, [6, 3], true);
            connected.push(nextNode);
        }
    });

    // 3. Plumbing Lines (Cold Water Inlet & Orthogonal Drainage Outlets)
    const plumbingFixtures = mepList.filter(m => ['mep_wc', 'mep_wash_basin', 'mep_kitchen_sink', 'mep_shower', 'mep_washing_machine', 'mep_water_purifier', 'mep_geyser'].includes(m.type));
    const drains = mepList.filter(m => m.type === 'mep_drain_trap');

    plumbingFixtures.forEach(fix => {
        ctx.save();
        // Cyan cold water inlet stub
        ctx.beginPath();
        ctx.arc(fix.x - 6 / state.zoom, fix.y - 6 / state.zoom, 2.5 / state.zoom, 0, Math.PI * 2);
        ctx.fillStyle = '#0ea5e9';
        ctx.fill();
        ctx.restore();

        // Orthogonal drainage pipe to nearest floor drain
        if (drains.length > 0) {
            let nearestDrain = null;
            let minDist = Infinity;
            drains.forEach(d => {
                const dist = Math.hypot(d.x - fix.x, d.y - fix.y);
                if (dist < minDist && dist < 20 * ppf) {
                    minDist = dist;
                    nearestDrain = d;
                }
            });
            if (nearestDrain) {
                drawConduitPipe(fix.x, fix.y, nearestDrain.x, nearestDrain.y, '#ea580c', 1.3, [4, 3], false);
            }
        }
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
            const rampLen = 3.5 * ppf; // Extends inward from the gate into the 4 ft yard, never onto the road

            const r1 = { x: gp1x, y: gp1y };
            const r2 = { x: gp2x, y: gp2y };
            const r3 = { x: gp2x - nx * rampLen, y: gp2y - ny * rampLen };
            const r4 = { x: gp1x - nx * rampLen, y: gp1y - ny * rampLen };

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
        { name: 'back', p1: cp[2], p2: cp[3], nx: 0, ny: -1 },
        { name: 'left', p1: cp[3], p2: cp[0], nx: -1, ny: 0 }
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
    if (curFloor) curFloor._outerWallsEdited = true;
    // Only Ground floor full perimeter edits should sync the global plot boundaryPolygon;
    // upper floor / terrace edits must never corrupt the plot boundary or floor below.
    if ((state.currentFloorIndex || 0) !== 0) return;
    const walls = (curFloor && curFloor.outerWalls && curFloor.outerWalls.length >= 3) ? curFloor.outerWalls : state.outerWalls;
    if (!walls || walls.length < 4) return;
    // Do not scramble boundaryPolygon when outerWalls has been split by doors or windows
    if (walls.some(w => w && (w.type === 'door' || w.type === 'window'))) return;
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
                const depth = a.depthFt ? a.depthFt * ppf : (a.type === 'furn_bed' ? 6 * ppf : (a.type === 'furn_sofa' ? 2.8 * ppf : (a.type === 'furn_dining' ? 3 * ppf : (a.type === 'furn_car' ? 16.44 * ppf : 2 * ppf))));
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
                const roadWidthFt = Math.max(10, Number(state.roadWidthFt) || 30);
                const roadThick = roadWidthFt * ppf;

                // Outer Compound Wall Boundary (if enabled and landscape layer visible)
                const isCompound = !!(state.compound && state.compound.enabled);
                const cp = isCompound && typeof getCompoundBoundaryPolygon === 'function' ? getCompoundBoundaryPolygon() : p;

                if (!state.layers || !state.layers.landscape || state.layers.landscape.visible !== false) {
                    ctx.fillStyle = '#6b7280';
                    if (p.length === 4) {
                        if (state.roads.front) ctx.fillRect(p[0].x - roadThick, p[0].y, (p[1].x - p[0].x) + roadThick * 2, roadThick);
                        if (state.roads.back) ctx.fillRect(p[3].x - roadThick, p[3].y - roadThick, (p[2].x - p[3].x) + roadThick * 2, roadThick);
                        if (state.roads.left) ctx.fillRect(p[3].x - roadThick, p[3].y, roadThick, (p[0].y - p[3].y));
                        if (state.roads.right) ctx.fillRect(p[1].x, p[2].y, roadThick, (p[1].y - p[2].y));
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
                            const isL = (asset.subType === 'l_shape');
                            const lArmPx = Math.max(slabDepthPx + ppf, (asset.lArmFt || 6) * ppf);

                            ctx.save();
                            ctx.translate(asset.x1, asset.y1);
                            ctx.rotate(angle);

                            ctx.fillStyle = asset.topColor || '#334155'; // Countertop color
                            ctx.strokeStyle = '#1e293b';
                            ctx.lineWidth = 1.5 / state.zoom;

                            if (isL) {
                                ctx.beginPath();
                                ctx.moveTo(0, 0);
                                ctx.lineTo(len, 0);
                                ctx.lineTo(len, slabDepthPx);
                                ctx.lineTo(slabDepthPx, slabDepthPx);
                                ctx.lineTo(slabDepthPx, lArmPx);
                                ctx.lineTo(0, lArmPx);
                                ctx.closePath();
                                ctx.fill();
                                ctx.stroke();

                                // Inner bevel highlight line
                                ctx.strokeStyle = '#94a3b8';
                                ctx.lineWidth = 1 / state.zoom;
                                ctx.beginPath();
                                ctx.moveTo(slabDepthPx * 0.9, lArmPx);
                                ctx.lineTo(slabDepthPx * 0.9, slabDepthPx * 0.9);
                                ctx.lineTo(len, slabDepthPx * 0.9);
                                ctx.stroke();
                            } else {
                                ctx.fillRect(0, 0, len, slabDepthPx);
                                ctx.strokeRect(0, 0, len, slabDepthPx);
                                ctx.strokeStyle = '#94a3b8';
                                ctx.lineWidth = 1 / state.zoom;
                                ctx.beginPath();
                                ctx.moveTo(0, slabDepthPx * 0.9);
                                ctx.lineTo(len, slabDepthPx * 0.9);
                                ctx.stroke();
                            }

                            const drawSink2D = (sx, sy, rotated, sinkObj) => {
                                const sc = (sinkObj && sinkObj._scaleMult) || 1.0;
                                const sinkW = 1.8 * ppf * sc;
                                const sinkD = 1.3 * ppf * sc;
                                ctx.save();
                                ctx.translate(sx, sy);
                                const extraRot = ((sinkObj && sinkObj.rotation) || 0) * Math.PI / 180;
                                ctx.rotate((rotated ? Math.PI / 2 : 0) + extraRot);
                                ctx.fillStyle = '#0f172a';
                                ctx.strokeStyle = '#cbd5e1';
                                ctx.lineWidth = 1.2 / state.zoom;
                                ctx.fillRect(-sinkW / 2, -sinkD / 2, sinkW, sinkD);
                                ctx.strokeRect(-sinkW / 2, -sinkD / 2, sinkW, sinkD);
                                // Drain & Faucet
                                ctx.strokeStyle = '#64748b';
                                ctx.beginPath();
                                ctx.arc(0, 0, 0.14 * ppf * sc, 0, Math.PI * 2);
                                ctx.stroke();
                                ctx.fillStyle = '#e2e8f0';
                                ctx.beginPath();
                                ctx.arc(0, -sinkD / 2, 2.8 / state.zoom, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.restore();
                            };

                            const drawHob2D = (hx, hy, rotated, hobObj) => {
                                const sc = (hobObj && hobObj._scaleMult) || 1.0;
                                const hobW = 2.0 * ppf * sc;
                                const hobD = 1.5 * ppf * sc;
                                ctx.save();
                                ctx.translate(hx, hy);
                                const extraRot = ((hobObj && hobObj.rotation) || 0) * Math.PI / 180;
                                ctx.rotate((rotated ? Math.PI / 2 : 0) + extraRot);
                                ctx.fillStyle = '#090d16';
                                ctx.strokeStyle = '#94a3b8';
                                ctx.lineWidth = 1.1 / state.zoom;
                                ctx.fillRect(-hobW / 2, -hobD / 2, hobW, hobD);
                                ctx.strokeRect(-hobW / 2, -hobD / 2, hobW, hobD);
                                // 4 Gas Burners
                                ctx.strokeStyle = '#f97316';
                                ctx.lineWidth = 1 / state.zoom;
                                [[-hobW * 0.25, -hobD * 0.24], [hobW * 0.25, -hobD * 0.24], [-hobW * 0.25, hobD * 0.24], [hobW * 0.25, hobD * 0.24]].forEach(([bx, by]) => {
                                    ctx.beginPath();
                                    ctx.arc(bx, by, 0.22 * ppf * sc, 0, Math.PI * 2);
                                    ctx.stroke();
                                });
                                ctx.restore();
                            };

                            // Draw Integrated Sink (user-placed or default single sink on straight slab >= 4.5ft)
                            if (asset.sink) {
                                const sOff = asset.sink.offsetPx || 0;
                                if (asset.sink.arm === 'armB' && isL) {
                                    drawSink2D(slabDepthPx * 0.5 + sOff, asset.sink.posPx, true, asset.sink);
                                } else {
                                    drawSink2D(asset.sink.posPx, slabDepthPx * 0.5 + sOff, false, asset.sink);
                                }
                            } else if (asset.sink === undefined && len >= 4.5 * ppf) {
                                drawSink2D(1.7 * ppf, slabDepthPx * 0.5, false, null);
                            }

                            // Draw Integrated 4-Burner Gas Hob
                            if (asset.hob) {
                                const hOff = asset.hob.offsetPx || 0;
                                if (asset.hob.arm === 'armB' && isL) {
                                    drawHob2D(slabDepthPx * 0.5 + hOff, asset.hob.posPx, true, asset.hob);
                                } else {
                                    drawHob2D(asset.hob.posPx, slabDepthPx * 0.5 + hOff, false, asset.hob);
                                }
                            } else if (asset.hob === undefined) {
                                if (isL && lArmPx >= slabDepthPx + 2.5 * ppf) {
                                    drawHob2D(slabDepthPx * 0.5, (slabDepthPx + lArmPx) * 0.5, true, null);
                                } else if (len >= 5.0 * ppf) {
                                    drawHob2D(len - 1.7 * ppf, slabDepthPx * 0.5, false, null);
                                }
                            }

                            ctx.restore();
                        }
                    } else if (asset.type === 'asset_base_slab' && structVis) {
                        const bx = Math.min(asset.x1, asset.x2);
                        const by = Math.min(asset.y1, asset.y2);
                        const bw = Math.abs(asset.x2 - asset.x1);
                        const bh = Math.abs(asset.y2 - asset.y1);
                        const ppf = state.pixelsPerFoot || 15;
                        if (bw > 2 && bh > 2) {
                            ctx.save();
                            ctx.fillStyle = 'rgba(217, 119, 6, 0.16)';
                            ctx.strokeStyle = '#b45309';
                            ctx.lineWidth = 2 / state.zoom;
                            ctx.setLineDash([7 / state.zoom, 4 / state.zoom]);
                            ctx.fillRect(bx, by, bw, bh);
                            ctx.strokeRect(bx, by, bw, bh);
                            ctx.setLineDash([]);

                            const wFt = (bw / ppf).toFixed(1);
                            const hFt = (bh / ppf).toFixed(1);
                            const elevFt = (Number(asset.heightFt) || 2).toFixed(1);
                            ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
                            ctx.fillStyle = '#92400e';
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(`BASE SLAB +${elevFt}' (${wFt}'×${hFt}')`, bx + bw / 2, by + bh / 2);
                            ctx.restore();
                        }
                    } else if (asset.type === 'asset_roof' && structVis) {
                        const rx = Math.min(asset.x1, asset.x2);
                        const ry = Math.min(asset.y1, asset.y2);
                        const rw = Math.abs(asset.x2 - asset.x1);
                        const rh = Math.abs(asset.y2 - asset.y1);
                        const ppf = state.pixelsPerFoot || 15;
                        if (rw > 2 && rh > 2) {
                            ctx.save();
                            ctx.fillStyle = 'rgba(99, 102, 241, 0.14)';
                            ctx.strokeStyle = '#4f46e5';
                            ctx.lineWidth = 2 / state.zoom;
                            ctx.setLineDash([8 / state.zoom, 4 / state.zoom]);
                            ctx.fillRect(rx, ry, rw, rh);
                            ctx.strokeRect(rx, ry, rw, rh);
                            ctx.setLineDash([]);

                            const wFt = (rw / ppf).toFixed(1);
                            const hFt = (rh / ppf).toFixed(1);
                            ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
                            ctx.fillStyle = '#3730a3';
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(`ROOF SLAB (${wFt}'×${hFt}')`, rx + rw / 2, ry + rh / 2);
                            ctx.restore();
                        }
                    } else if (asset.type === 'asset_void' && structVis) {
                        const vx = Math.min(asset.x1, asset.x2);
                        const vy = Math.min(asset.y1, asset.y2);
                        const vw = Math.abs(asset.x2 - asset.x1);
                        const vh = Math.abs(asset.y2 - asset.y1);
                        const ppf = state.pixelsPerFoot || 15;
                        if (vw > 2 && vh > 2) {
                            ctx.save();
                            ctx.fillStyle = 'rgba(20, 184, 166, 0.12)';
                            ctx.strokeStyle = '#0d9488';
                            ctx.lineWidth = 2 / state.zoom;
                            ctx.setLineDash([6 / state.zoom, 4 / state.zoom]);
                            ctx.fillRect(vx, vy, vw, vh);
                            ctx.strokeRect(vx, vy, vw, vh);
                            ctx.setLineDash([]);

                            // Ventilation grille / cross lines
                            ctx.strokeStyle = 'rgba(13, 148, 136, 0.45)';
                            ctx.lineWidth = 1 / state.zoom;
                            if (asset.subType !== 'open') {
                                const step = 0.8 * ppf;
                                for (let gx = vx + step; gx < vx + vw; gx += step) {
                                    ctx.beginPath();
                                    ctx.moveTo(gx, vy);
                                    ctx.lineTo(gx, vy + vh);
                                    ctx.stroke();
                                }
                            } else {
                                ctx.beginPath();
                                ctx.moveTo(vx, vy); ctx.lineTo(vx + vw, vy + vh);
                                ctx.moveTo(vx + vw, vy); ctx.lineTo(vx, vy + vh);
                                ctx.stroke();
                            }

                            const wFt = (vw / ppf).toFixed(1);
                            const hFt = (vh / ppf).toFixed(1);
                            ctx.font = `bold ${Math.max(9, 10 / state.zoom)}px Inter, sans-serif`;
                            ctx.fillStyle = '#0f766e';
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(`VENT VOID (${wFt}'×${hFt}')`, vx + vw / 2, vy + vh / 2);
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

                        let glbTopDrawn = false;
                        if (asset.modelPath && window.VastuAssetLoader) {
                            const catDef = (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[asset.type]) ? FURNITURE_CATALOG[asset.type] : null;
                            const effDepthFt = asset.depthFt || (catDef && catDef.depthFt) || (asset.type === 'furn_sofa' && asset.subType === 'l_shape' ? 5.5 : (asset.type === 'furn_bed' ? 6.5 : 2.8));
                            depth = effDepthFt * ppf;
                            const topCanvas = window.VastuAssetLoader.getTopViewCanvas ? window.VastuAssetLoader.getTopViewCanvas(asset.modelPath) : null;
                            if (topCanvas) {
                                ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
                                ctx.fillRect(0, 0, len, depth);
                                ctx.drawImage(topCanvas, 0, 0, len, depth);
                                ctx.strokeStyle = '#334155';
                                ctx.lineWidth = 1.3 / state.zoom;
                                ctx.strokeRect(0, 0, len, depth);
                                // Front-facing notch for clear orientation in 2D
                                ctx.fillStyle = '#0284c7';
                                ctx.beginPath();
                                ctx.moveTo(len * 0.5, depth + 3 / state.zoom);
                                ctx.lineTo(len * 0.5 - 4 / state.zoom, depth - 2 / state.zoom);
                                ctx.lineTo(len * 0.5 + 4 / state.zoom, depth - 2 / state.zoom);
                                ctx.closePath();
                                ctx.fill();
                                glbTopDrawn = true;
                            } else {
                                window.VastuAssetLoader.loadModel(asset.modelPath);
                            }
                        }

                        if (glbTopDrawn) {
                            // Exact 3D top-view projection drawn; skip procedural fallback
                        } else if (asset.type === 'furn_bed') {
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

                            const sub = asset.subType || 'sliding';
                            const isSliding = (sub === 'sliding' || sub === '3_door_sliding');
                            const lenFt2D = len / (ppf || 15);
                            const doorCount2D = isSliding ? Math.max(2, Math.round(lenFt2D / 2.0)) : Math.max(1, Math.round(lenFt2D / 2.0));
                            const panelW = len / doorCount2D;

                            ctx.strokeStyle = '#b45309';
                            for (let pIdx = 1; pIdx < doorCount2D; pIdx++) {
                                ctx.beginPath();
                                ctx.moveTo(panelW * pIdx, 0); ctx.lineTo(panelW * pIdx, depth);
                                ctx.stroke();
                            }

                            if (isSliding && doorCount2D >= 3) {
                                const midIdx = Math.floor(doorCount2D / 2);
                                ctx.strokeStyle = '#0284c7';
                                ctx.lineWidth = 0.8 / state.zoom;
                                for (let k = 0; k < depth; k += 8 / state.zoom) {
                                    ctx.beginPath();
                                    ctx.moveTo(panelW * midIdx + 2, k);
                                    ctx.lineTo(panelW * midIdx + 10, k + 8 / state.zoom);
                                    ctx.stroke();
                                }
                            }

                            // Handles per responsive panel
                            ctx.fillStyle = '#78350f';
                            for (let hIdx = 0; hIdx < doorCount2D; hIdx++) {
                                const hx = panelW * hIdx + (hIdx % 2 === 0 ? panelW * 0.8 : panelW * 0.2);
                                ctx.fillRect(hx - 1 / state.zoom, depth - 5 / state.zoom, 2 / state.zoom, 3 / state.zoom);
                            }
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
                        } else if (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[asset.type]) {
                            const def = FURNITURE_CATALOG[asset.type];
                            const carDef = (asset.type === 'furn_car' && asset.subType && window.CAR_MODELS_CATALOG) ? window.CAR_MODELS_CATALOG[asset.subType] : null;
                            depth = (asset.depthFt || (carDef && carDef.depthFt) || def.depthFt || 2.0) * ppf;
                            const fillCol = (carDef && carDef.accentHex) || def.accentHex || '#f1f5f9';
                            const strokeCol = (carDef && carDef.colorHex) || def.colorHex || '#334155';
                            const displayName = (carDef && carDef.name) || def.name;
                            ctx.fillStyle = fillCol;
                            ctx.strokeStyle = strokeCol;
                            ctx.lineWidth = 1.5 / state.zoom;

                            if (def.shape === 'car') {
                                // Top-down vehicle silhouette fallback while GLB top projection loads
                                const padX = len * 0.08;
                                const padY = depth * 0.04;
                                const bw = len - padX * 2;
                                const bh = depth - padY * 2;
                                // 4 Wheels
                                ctx.fillStyle = '#0f172a';
                                const ww = len * 0.11, wh = depth * 0.14;
                                ctx.fillRect(0, depth * 0.16, ww, wh);
                                ctx.fillRect(len - ww, depth * 0.16, ww, wh);
                                ctx.fillRect(0, depth * 0.70, ww, wh);
                                ctx.fillRect(len - ww, depth * 0.70, ww, wh);
                                // Body & roof cabin
                                ctx.fillStyle = fillCol;
                                ctx.fillRect(padX, padY, bw, bh);
                                ctx.strokeRect(padX, padY, bw, bh);
                                ctx.fillStyle = '#bfdbfe';
                                ctx.fillRect(padX + bw * 0.12, padY + bh * 0.24, bw * 0.76, bh * 0.16);
                                ctx.fillRect(padX + bw * 0.14, padY + bh * 0.64, bw * 0.72, bh * 0.12);
                                ctx.strokeRect(padX + bw * 0.12, padY + bh * 0.24, bw * 0.76, bh * 0.52);
                            } else if (def.shape === 'stool') {
                                const r = Math.min(len, depth) / 2;
                                ctx.beginPath();
                                ctx.arc(len / 2, depth / 2, r, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.stroke();
                            } else if (def.shape === 'chair') {
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.fillStyle = def.colorHex;
                                ctx.fillRect(0, 0, len, 0.35 * ppf); // Backrest
                                ctx.fillRect(0, 0, 0.25 * ppf, depth); // Left arm
                                ctx.fillRect(len - 0.25 * ppf, 0, 0.25 * ppf, depth); // Right arm
                            } else if (def.shape === 'bunk_bed') {
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.fillStyle = def.colorHex;
                                ctx.fillRect(0, 0, 0.35 * ppf, depth); // Headboard
                                ctx.fillStyle = '#ffffff';
                                ctx.fillRect(0.45 * ppf, depth * 0.15, 1.1 * ppf, depth * 0.7); // Pillow
                                // Ladder rungs on side
                                ctx.strokeStyle = def.colorHex;
                                for (let r = 0.25; r <= 0.75; r += 0.25) {
                                    ctx.beginPath();
                                    ctx.moveTo(len * r, depth - 0.3 * ppf);
                                    ctx.lineTo(len * r, depth + 0.15 * ppf);
                                    ctx.stroke();
                                }
                            } else if (def.shape === 'cabinet' || def.shape === 'tv_unit' || def.shape === 'prayer') {
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.fillStyle = def.colorHex;
                                ctx.fillRect(0, 0, len, depth * 0.22);
                                if (def.shape === 'tv_unit') {
                                    ctx.fillStyle = '#0f172a';
                                    ctx.fillRect(len * 0.15, depth * 0.35, len * 0.7, depth * 0.35);
                                } else if (def.shape === 'prayer') {
                                    // Top-down open Pooja Mandir: rear altar step, 4 corner pillars, central shikhara kalash ring
                                    ctx.strokeStyle = def.colorHex;
                                    ctx.lineWidth = 1.2 / state.zoom;
                                    ctx.strokeRect(len * 0.14, depth * 0.2, len * 0.72, depth * 0.56);
                                    const pr = Math.max(2 / state.zoom, Math.min(len, depth) * 0.06);
                                    [[len * 0.12, depth * 0.16], [len * 0.88, depth * 0.16], [len * 0.12, depth * 0.84], [len * 0.88, depth * 0.84]].forEach(([px, py]) => {
                                        ctx.beginPath();
                                        ctx.arc(px, py, pr, 0, Math.PI * 2);
                                        ctx.fill();
                                    });
                                    ctx.beginPath();
                                    ctx.arc(len / 2, depth * 0.5, Math.min(len, depth) * 0.2, 0, Math.PI * 2);
                                    ctx.stroke();
                                    ctx.beginPath();
                                    ctx.arc(len / 2, depth * 0.5, Math.min(len, depth) * 0.08, 0, Math.PI * 2);
                                    ctx.fill();
                                }
                            } else {
                                // table, bench, island, cradle, swing
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.strokeStyle = def.colorHex;
                                ctx.lineWidth = 0.8 / state.zoom;
                                ctx.strokeRect(len * 0.08, depth * 0.12, len * 0.84, depth * 0.76);
                            }

                            // Compact readable label
                            ctx.fillStyle = strokeCol;
                            ctx.font = `bold ${Math.max(7, 8 / state.zoom)}px Inter, sans-serif`;
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(displayName, len / 2, depth / 2);
                        } else {
                            const libDef = (asset.libraryId && Array.isArray(window.VASTU_ASSET_LIBRARY))
                                ? window.VASTU_ASSET_LIBRARY.find(x => x.id === asset.libraryId)
                                : null;
                            depth = (asset.depthFt || (libDef && libDef.depthFt) || 2.0) * ppf;
                            const strokeCol = (libDef && libDef.colorHex) || '#334155';
                            const fillCol = (libDef && libDef.accentHex) || '#f1f5f9';
                            const shapeHint = ((libDef && libDef.shape) || '').toLowerCase();
                            const nameHint = ((libDef && libDef.name) || asset.type || '').toLowerCase();

                            ctx.fillStyle = fillCol;
                            ctx.strokeStyle = strokeCol;
                            ctx.lineWidth = 1.5 / state.zoom;

                            if (shapeHint === 'bed' || nameHint.includes('bed')) {
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.fillStyle = strokeCol;
                                ctx.fillRect(0, 0, len, depth * 0.09); // Headboard
                                ctx.fillStyle = '#ffffff';
                                ctx.fillRect(len * 0.1, depth * 0.12, len * 0.35, depth * 0.18);
                                ctx.fillRect(len * 0.55, depth * 0.12, len * 0.35, depth * 0.18);
                                ctx.strokeRect(len * 0.1, depth * 0.12, len * 0.35, depth * 0.18);
                                ctx.strokeRect(len * 0.55, depth * 0.12, len * 0.35, depth * 0.18);
                            } else if (shapeHint === 'sofa' || nameHint.includes('sofa') || nameHint.includes('couch')) {
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.fillStyle = strokeCol;
                                ctx.fillRect(0, 0, len, depth * 0.22); // Backrest
                                ctx.fillRect(0, 0, len * 0.1, depth); // Left arm
                                ctx.fillRect(len * 0.9, 0, len * 0.1, depth); // Right arm
                            } else if (shapeHint === 'chair' || nameHint.includes('chair') || nameHint.includes('stool')) {
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.fillStyle = strokeCol;
                                ctx.fillRect(0, 0, len, depth * 0.2);
                            } else if (shapeHint === 'plant' || nameHint.includes('plant')) {
                                const r = Math.min(len, depth) * 0.45;
                                ctx.fillStyle = '#bbf7d0';
                                ctx.beginPath();
                                ctx.arc(len / 2, depth / 2, r, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.stroke();
                                ctx.fillStyle = '#15803d';
                                ctx.beginPath();
                                ctx.arc(len / 2, depth / 2, r * 0.45, 0, Math.PI * 2);
                                ctx.fill();
                            } else if (shapeHint === 'rug' || nameHint.includes('rug')) {
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.strokeRect(len * 0.08, depth * 0.08, len * 0.84, depth * 0.84);
                            } else if (nameHint.includes('toilet') || nameHint.includes('wc')) {
                                ctx.fillRect(len * 0.15, 0, len * 0.7, depth * 0.28);
                                ctx.strokeRect(len * 0.15, 0, len * 0.7, depth * 0.28);
                                ctx.beginPath();
                                ctx.ellipse(len / 2, depth * 0.62, len * 0.36, depth * 0.34, 0, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.stroke();
                            } else if (nameHint.includes('sink') || nameHint.includes('basin')) {
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.beginPath();
                                ctx.ellipse(len / 2, depth * 0.55, len * 0.34, depth * 0.3, 0, 0, Math.PI * 2);
                                ctx.stroke();
                            } else {
                                ctx.fillRect(0, 0, len, depth);
                                ctx.strokeRect(0, 0, len, depth);
                                ctx.strokeStyle = strokeCol;
                                ctx.lineWidth = 0.9 / state.zoom;
                                ctx.strokeRect(len * 0.08, depth * 0.1, len * 0.84, depth * 0.8);
                            }

                            // Front-facing orientation notch so placement direction is clear in 2D
                            if (shapeHint !== 'rug' && shapeHint !== 'plant') {
                                ctx.fillStyle = strokeCol;
                                ctx.beginPath();
                                ctx.moveTo(len * 0.5, depth + 3 / state.zoom);
                                ctx.lineTo(len * 0.5 - 4 / state.zoom, depth - 2 / state.zoom);
                                ctx.lineTo(len * 0.5 + 4 / state.zoom, depth - 2 / state.zoom);
                                ctx.closePath();
                                ctx.fill();
                            }

                            const label = (libDef && libDef.name ? libDef.name.replace(/\s*\(GLB\)\s*$/i, '') : asset.type.replace(/^furn_/, ''));
                            ctx.fillStyle = '#0f172a';
                            ctx.font = `bold ${Math.max(6.5, 7.5 / state.zoom)}px Inter, sans-serif`;
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(label, len / 2, depth / 2);
                        }

                        ctx.restore();
                    } else if (asset.type === 'asset_pillar' && structVis) {
                        drawPillar2D(asset, false);
                    } else if (asset.type === 'asset_lift' && structVis) {
                        drawLift2D(asset, false);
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

                            // Join wall-to-wall corners cleanly without notched outer gaps
                            if (wLen > 2) {
                                const curFl = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
                                const peerWalls = [
                                    ...(curFl && curFl.outerWalls ? curFl.outerWalls : state.outerWalls),
                                    ...(curFl && curFl.partitions ? curFl.partitions : state.partitions)
                                ];
                                const halfT = (thickFt * state.pixelsPerFoot) / 2;
                                ctx.fillStyle = wallStroke;
                                [renderP1, renderP2].forEach(pt => {
                                    const hasCornerJoin = peerWalls.some(ow => {
                                        if (!ow || ow === wall || ow.type === 'door' || ow.type === 'window') return false;
                                        return Math.hypot(ow.x1 - pt.x, ow.y1 - pt.y) < 3 || Math.hypot(ow.x2 - pt.x, ow.y2 - pt.y) < 3;
                                    });
                                    if (hasCornerJoin) {
                                        ctx.fillRect(pt.x - halfT, pt.y - halfT, halfT * 2, halfT * 2);
                                    }
                                });
                            }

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

                // Live Structural Ghost Preview for Lift in Step 4
                if (state.step === 4 && state.drawMode === 'asset_lift' && !isDrawing) {
                    const gx = isFinite(currentX) ? currentX : 0;
                    const gy = isFinite(currentY) ? currentY : 0;
                    drawLift2D({ type: 'asset_lift', x: gx, y: gy, widthFt: 5.5, depthFt: 5.5, rotation: 0 }, true);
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

                // Render 2D Cameras & Point-to-Point Walkthrough Path
                if (typeof drawCameraPath2D === 'function') {
                    drawCameraPath2D();
                }

                // Live Ghost Preview for MEP Placement
                if (state.drawMode && state.drawMode.startsWith('mep_') && !isDrawing) {
                    drawMepAsset2D({ type: state.drawMode, x: currentX || 0, y: currentY || 0, rotation: 0 }, true);
                }

                // Active Drawing Line & Snap Helpers
                if (state.step >= 2 && state.step <= 5) {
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
                                const customW = parseFloat(document.getElementById('door-custom-width')?.value);
                                openFt = getDoorOpeningWidthFt(dSub, customW);
                            } else {
                                const wSub = document.getElementById('window-sub-type')?.value || 'casement';
                                const customWinW = parseFloat(document.getElementById('window-custom-width')?.value);
                                openFt = Number.isFinite(customWinW) ? Math.max(1.5, Math.min(12, customWinW)) : (wSub === 'washroom' ? 2.0 : 4.0);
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

                    if (isDrawing && (['wall', 'balcony_wall', 'door', 'window', 'asset_slab', 'asset_void', 'asset_roof', 'asset_base_slab'].includes(state.drawMode) || (state.drawMode && state.drawMode.startsWith('furn_')))) {
                        ctx.strokeStyle = (state.drawMode === 'door') ? '#f59e0b' :
                            ((state.drawMode === 'window') ? '#0ea5e9' :
                                ((state.drawMode === 'balcony_wall') ? '#0284c7' :
                                    ((state.drawMode === 'asset_stair') ? '#d97706' : '#ef4444')));

                        if (state.drawMode === 'balcony_wall') {
                            ctx.lineWidth = 0.45 * state.pixelsPerFoot;
                        } else if (state.drawMode === 'asset_void' || state.drawMode === 'asset_roof' || state.drawMode === 'asset_base_slab') {
                            const isRoof = (state.drawMode === 'asset_roof');
                            const isBase = (state.drawMode === 'asset_base_slab');
                            const vx = Math.min(startX, currentX);
                            const vy = Math.min(startY, currentY);
                            const vw = Math.abs(currentX - startX);
                            const vh = Math.abs(currentY - startY);
                            ctx.save();
                            ctx.fillStyle = isBase ? 'rgba(217, 119, 6, 0.16)' : (isRoof ? 'rgba(99, 102, 241, 0.16)' : 'rgba(20, 184, 166, 0.15)');
                            ctx.strokeStyle = isBase ? '#b45309' : (isRoof ? '#4f46e5' : '#0d9488');
                            ctx.setLineDash([5 / state.zoom, 4 / state.zoom]);
                            ctx.lineWidth = 2 / state.zoom;
                            ctx.fillRect(vx, vy, vw, vh);
                            ctx.strokeRect(vx, vy, vw, vh);
                            ctx.restore();
                            ctx.setLineDash([]);
                        } else if (state.drawMode === 'asset_stair') {
                            ctx.lineWidth = 3 * state.pixelsPerFoot;
                        } else if (state.drawMode === 'asset_slab' || state.drawMode.startsWith('furn_')) {
                            const angle = Math.atan2(currentY - startY, currentX - startX);
                            const len = Math.hypot(currentX - startX, currentY - startY);
                            let depth = 2 * state.pixelsPerFoot;
                            if (state.pendingLibraryAsset && state.pendingLibraryAsset.drawMode === state.drawMode && state.pendingLibraryAsset.depthFt) {
                                depth = state.pendingLibraryAsset.depthFt * state.pixelsPerFoot;
                            } else if (state.drawMode === 'furn_bed') depth = 6 * state.pixelsPerFoot;
                            else if (state.drawMode === 'furn_sofa') depth = 2.5 * state.pixelsPerFoot;
                            else if (state.drawMode === 'furn_dining') depth = 3 * state.pixelsPerFoot;
                            else if (state.drawMode === 'furn_car') {
                                const cSlug = document.getElementById('car-type') ? document.getElementById('car-type').value : 'executive-sedan';
                                const cDef = (window.CAR_MODELS_CATALOG && window.CAR_MODELS_CATALOG[cSlug]) || null;
                                depth = ((cDef && cDef.depthFt) || 16.44) * state.pixelsPerFoot;
                            }
                            else if (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[state.drawMode]) {
                                depth = (FURNITURE_CATALOG[state.drawMode].depthFt || 2.0) * state.pixelsPerFoot;
                            }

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

                        if (state.drawMode !== 'asset_slab' && state.drawMode !== 'asset_void' && state.drawMode !== 'asset_roof' && !state.drawMode.startsWith('furn_')) {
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
                    const isMepItem = !!(item.type && item.type.startsWith('mep_'));
                    if (!isMepItem) {
                        ctx.beginPath();
                        ctx.arc(item.x, item.y, 16 / (state.zoom || 1), 0, Math.PI * 2);
                        ctx.strokeStyle = '#3b82f6';
                        ctx.lineWidth = 2.5 / state.zoom;
                        ctx.setLineDash([5 / state.zoom, 5 / state.zoom]);
                        ctx.stroke();
                    }
                    updateOverlayPos(item.x, item.y - 20 / (state.zoom || 1));
                }

                // Draw Unity-style 2D X/Y directional move arrows at the selected object's center
                if (typeof get2DGizmoCenter === 'function' && typeof draw2DGizmoArrows === 'function') {
                    const gc = get2DGizmoCenter(item);
                    if (gc) draw2DGizmoArrows(gc.x, gc.y);
                }
                ctx.restore();
            } else {
                const overlay = document.getElementById('edit-overlay');
                if (overlay) overlay.classList.add('hidden');
                const psPanel = document.getElementById('photoshop-inspector-panel');
                if (psPanel) psPanel.classList.add('hidden');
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

function updatePhotoshopToolOptions(mode) {
    const panel = document.getElementById('ps-tool-options-panel');
    const titleEl = document.getElementById('ps-tool-title');
    const subEl = document.getElementById('ps-tool-subtitle');
    const iconEl = document.getElementById('ps-tool-icon');
    const bodyEl = document.getElementById('ps-tool-body');
    if (!panel || !bodyEl) return;

    const page3Modes = ['wall', 'offset', 'balcony_wall', 'door', 'window', 'room'];
    if (!page3Modes.includes(mode) || state.showMepLayer) {
        panel.classList.add('hidden');
        return;
    }

    panel.classList.remove('hidden');
    const lblCls = 'block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1';
    const inpCls = 'w-full bg-slate-800 border border-slate-600 rounded-lg px-2 py-1.5 text-xs font-bold text-white outline-none focus:border-blue-400';

    if (mode === 'wall') {
        if (!state.wallSettings) state.wallSettings = { thicknessInches: 4.5, heightFt: 11.0, baseElevationFt: 0.0, classification: 'interior' };
        const ws = state.wallSettings;
        if (titleEl) titleEl.textContent = 'Wall Tool';
        if (subEl) subEl.textContent = 'Free-Form • Hold Shift = 90° Straight';
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-bars-progress"></i>';
        bodyEl.innerHTML = `
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="${lblCls}">Thickness</label>
                    <select onchange="state.wallSettings.thicknessInches=parseFloat(this.value);" class="${inpCls} cursor-pointer">
                        <option value="4.5" ${Number(ws.thicknessInches) === 4.5 ? 'selected' : ''}>4.5" Partition</option>
                        <option value="6" ${Number(ws.thicknessInches) === 6 ? 'selected' : ''}>6.0" Demising</option>
                        <option value="9" ${Number(ws.thicknessInches) === 9 ? 'selected' : ''}>9.0" Outer</option>
                        <option value="13.5" ${Number(ws.thicknessInches) === 13.5 ? 'selected' : ''}>13.5" Masonry</option>
                    </select>
                </div>
                <div>
                    <label class="${lblCls}">Class</label>
                    <select onchange="state.wallSettings.classification=this.value;" class="${inpCls} cursor-pointer">
                        <option value="interior" ${ws.classification === 'interior' ? 'selected' : ''}>Interior</option>
                        <option value="exterior" ${ws.classification === 'exterior' ? 'selected' : ''}>Exterior</option>
                    </select>
                </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="${lblCls}">Height (ft)</label>
                    <input type="number" value="${ws.heightFt || 11}" step="0.5" min="2" max="25" onchange="state.wallSettings.heightFt=Math.max(2,parseFloat(this.value)||11);" class="${inpCls}">
                </div>
                <div>
                    <label class="${lblCls}">Base Elev (ft)</label>
                    <input type="number" value="${ws.baseElevationFt || 0}" step="0.5" min="0" max="15" onchange="state.wallSettings.baseElevationFt=Math.max(0,parseFloat(this.value)||0);" class="${inpCls}">
                </div>
            </div>
            <div class="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/30 text-[11px] text-blue-200 leading-snug">
                <div><strong class="text-white">Click &amp; Drag:</strong> Free-form wall angle</div>
                <div class="mt-0.5"><strong class="text-white">Hold Shift:</strong> Perpendicular (90° straight)</div>
            </div>
        `;
    } else if (mode === 'offset') {
        const curIn = document.getElementById('offset-custom-input')?.value || '4.5';
        if (titleEl) titleEl.textContent = 'Offset Wall Tool';
        if (subEl) subEl.textContent = 'Parallel Wall Generator';
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-arrows-split-up-and-left"></i>';
        bodyEl.innerHTML = `
            <div>
                <label class="${lblCls}">Quick Offset Presets</label>
                <div class="grid grid-cols-4 gap-1.5">
                    ${[[4.5, '4.5"'], [9, '9.0"'], [36, '3 ft'], [60, '5 ft']].map(([v, lbl]) => `
                        <button type="button" onclick="if(typeof setOffsetPreset==='function') setOffsetPreset(${v}); updatePhotoshopToolOptions('offset');" class="py-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600 border border-slate-600 text-white font-bold transition cursor-pointer">${lbl}</button>
                    `).join('')}
                </div>
            </div>
            <div>
                <label class="${lblCls}">Custom Distance (Inches)</label>
                <input type="number" value="${curIn}" step="0.5" min="1" max="240" oninput="if(typeof setOffsetCustom==='function') setOffsetCustom(this.value);" class="${inpCls}">
            </div>
            <div class="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-[11px] text-indigo-200">
                Hover near any wall on the canvas to preview parallel placement, then click to create.
            </div>
        `;
    } else if (mode === 'balcony_wall') {
        const styleVal = document.getElementById('balcony-style')?.value || 'solid_parapet';
        const hVal = document.getElementById('balcony-height')?.value || '3';
        if (titleEl) titleEl.textContent = 'Balcony / Parapet';
        if (subEl) subEl.textContent = 'Free-Form • Hold Shift = 90° Straight';
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-border-top-left"></i>';
        bodyEl.innerHTML = `
            <div>
                <label class="${lblCls}">Railing / Parapet Style</label>
                <select onchange="const el=document.getElementById('balcony-style'); if(el) el.value=this.value;" class="${inpCls} cursor-pointer">
                    <option value="solid_parapet" ${styleVal === 'solid_parapet' ? 'selected' : ''}>Solid Masonry Parapet</option>
                    <option value="glass_steel" ${styleVal === 'glass_steel' ? 'selected' : ''}>Toughened Glass &amp; SS</option>
                    <option value="ms_grille" ${styleVal === 'ms_grille' ? 'selected' : ''}>MS Vertical Grille</option>
                    <option value="cnc_jaali" ${styleVal === 'cnc_jaali' ? 'selected' : ''}>Designer CNC Jaali</option>
                    <option value="wood_louvers" ${styleVal === 'wood_louvers' ? 'selected' : ''}>Teak Wood &amp; Glass</option>
                </select>
            </div>
            <div>
                <label class="${lblCls}">Parapet Height</label>
                <select onchange="const el=document.getElementById('balcony-height'); if(el){el.value=this.value; const b=document.getElementById('balcony-height-badge'); if(b) b.innerText=this.value+' ft';}" class="${inpCls} cursor-pointer">
                    ${['2', '2.5', '3', '3.5', '4'].map(h => `<option value="${h}" ${String(hVal) === h ? 'selected' : ''}>${h} ft</option>`).join('')}
                </select>
            </div>
        `;
    } else if (mode === 'door') {
        const subVal = document.getElementById('door-sub-type')?.value || 'room';
        const wEl = document.getElementById('door-custom-width');
        const wVal = wEl ? wEl.value : '3';
        if (titleEl) titleEl.textContent = 'Door Tool';
        if (subEl) subEl.textContent = 'Click any wall to place door';
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-door-open"></i>';
        bodyEl.innerHTML = `
            <div>
                <label class="${lblCls}">Door Style</label>
                <select onchange="const el=document.getElementById('door-sub-type'); if(el){el.value=this.value; if(typeof onDoorSubTypeChange==='function') onDoorSubTypeChange(this.value);} updatePhotoshopToolOptions('door');" class="${inpCls} cursor-pointer">
                    <option value="room" ${subVal === 'room' ? 'selected' : ''}>Flush Wood Door</option>
                    <option value="double_panel" ${subVal === 'double_panel' ? 'selected' : ''}>Double Leaf Panel</option>
                    <option value="entrance" ${subVal === 'entrance' ? 'selected' : ''}>Teak Carved Entrance</option>
                    <option value="glass_sliding" ${subVal === 'glass_sliding' ? 'selected' : ''}>Sliding Glass Patio</option>
                    <option value="french_glass" ${subVal === 'french_glass' ? 'selected' : ''}>French Glass &amp; Wood</option>
                    <option value="louvered" ${subVal === 'louvered' ? 'selected' : ''}>Washroom Louvered</option>
                    <option value="steel_gate_royal_gold" ${subVal === 'steel_gate_royal_gold' ? 'selected' : ''}>Steel Gate — Royal Black &amp; Gold</option>
                    <option value="steel_gate_wood_cnc" ${subVal === 'steel_gate_wood_cnc' ? 'selected' : ''}>Steel Gate — Walnut &amp; Brass CNC</option>
                    <option value="steel_gate_slatted" ${subVal === 'steel_gate_slatted' ? 'selected' : ''}>Steel Gate — Modern Matte Slatted</option>
                    <option value="channel" ${subVal === 'channel' ? 'selected' : ''}>Collapsible Channel Gate</option>
                </select>
            </div>
            <div>
                <label class="${lblCls}">Width (${wVal} ft)</label>
                <div class="flex items-center gap-2">
                    <input type="range" min="${wEl ? wEl.min : 2.5}" max="${wEl ? wEl.max : 12}" step="0.25" value="${wVal}" oninput="if(typeof syncDoorWidthInput==='function') syncDoorWidthInput(this.value); this.nextElementSibling.value=this.value; this.parentElement.previousElementSibling.innerText='Width ('+this.value+' ft)';" class="flex-1 accent-amber-400 cursor-pointer">
                    <input type="number" min="${wEl ? wEl.min : 2.5}" max="${wEl ? wEl.max : 12}" step="0.25" value="${wVal}" oninput="if(typeof syncDoorWidthInput==='function') syncDoorWidthInput(this.value); this.previousElementSibling.value=this.value;" class="w-16 bg-slate-800 border border-slate-600 rounded-lg px-1.5 py-1 text-center font-bold text-white outline-none">
                </div>
            </div>
        `;
    } else if (mode === 'window') {
        const subVal = document.getElementById('window-sub-type')?.value || 'casement';
        const wEl = document.getElementById('window-custom-width');
        const wVal = wEl ? wEl.value : '4';
        if (titleEl) titleEl.textContent = 'Window Tool';
        if (subEl) subEl.textContent = 'Click any wall to place window';
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-border-all"></i>';
        bodyEl.innerHTML = `
            <div>
                <label class="${lblCls}">Window Style</label>
                <select onchange="const el=document.getElementById('window-sub-type'); if(el){el.value=this.value; if(typeof onWindowSubTypeChange==='function') onWindowSubTypeChange(this.value);} updatePhotoshopToolOptions('window');" class="${inpCls} cursor-pointer">
                    <option value="casement" ${subVal === 'casement' ? 'selected' : ''}>Casement Window (2-Panel)</option>
                    <option value="sliding_2" ${subVal === 'sliding_2' ? 'selected' : ''}>Sliding 2-Track Aluminum</option>
                    <option value="bay_3" ${subVal === 'bay_3' ? 'selected' : ''}>3-Panel Wide / Bay</option>
                    <option value="washroom" ${subVal === 'washroom' ? 'selected' : ''}>Washroom Ventilator</option>
                    <option value="french_full" ${subVal === 'french_full' ? 'selected' : ''}>Tall French Picture</option>
                    <option value="arch" ${subVal === 'arch' ? 'selected' : ''}>Designer Arch Window</option>
                </select>
            </div>
            <div>
                <label class="${lblCls}">Width (${wVal} ft)</label>
                <div class="flex items-center gap-2">
                    <input type="range" min="${wEl ? wEl.min : 1.5}" max="${wEl ? wEl.max : 12}" step="0.5" value="${wVal}" oninput="if(typeof syncWindowWidthInput==='function') syncWindowWidthInput(this.value); this.nextElementSibling.value=this.value; this.parentElement.previousElementSibling.innerText='Width ('+this.value+' ft)';" class="flex-1 accent-sky-400 cursor-pointer">
                    <input type="number" min="${wEl ? wEl.min : 1.5}" max="${wEl ? wEl.max : 12}" step="0.5" value="${wVal}" oninput="if(typeof syncWindowWidthInput==='function') syncWindowWidthInput(this.value); this.previousElementSibling.value=this.value;" class="w-16 bg-slate-800 border border-slate-600 rounded-lg px-1.5 py-1 text-center font-bold text-white outline-none">
                </div>
            </div>
        `;
    } else if (mode === 'room') {
        const curRoom = document.getElementById('room-type')?.value || 'Living Room';
        if (titleEl) titleEl.textContent = 'Room Zone Tool';
        if (subEl) subEl.textContent = 'Click inside a room to label';
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-tags"></i>';
        const roomTypes = ['Entrance', 'Open Space', 'Living Room', 'Kitchen', 'Master Bedroom', 'Bedroom', 'Bathroom', 'Pooja Room', 'Stairs', 'Ventilation'];
        bodyEl.innerHTML = `
            <div>
                <label class="${lblCls}">Select Room Label</label>
                <div class="grid grid-cols-2 gap-1.5">
                    ${roomTypes.map(rt => {
            const act = curRoom === rt;
            return `<button type="button" onclick="const el=document.getElementById('room-type'); if(el) el.value='${rt}'; updatePhotoshopToolOptions('room');" class="px-2 py-1.5 rounded-lg text-[11px] font-bold text-left truncate transition cursor-pointer ${act ? 'bg-orange-500 text-white shadow-sm' : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'}">${rt}</button>`;
        }).join('')}
                </div>
            </div>
        `;
    }
}
window.updatePhotoshopToolOptions = updatePhotoshopToolOptions;

function updatePhotoshopInspector() {
    const panel = document.getElementById('photoshop-inspector-panel');
    const titleEl = document.getElementById('ps-inspector-title');
    const subEl = document.getElementById('ps-inspector-subtitle');
    const iconEl = document.getElementById('ps-inspector-icon');
    const bodyEl = document.getElementById('ps-inspector-body');
    if (!panel || !bodyEl) return;

    const multi = Array.isArray(state.selectedObjs) && state.selectedObjs.length > 1;
    const sel = state.selectedObj && state.selectedObj.item ? state.selectedObj.item : null;
    if (!multi && !sel) {
        panel.classList.add('hidden');
        return;
    }

    panel.classList.remove('hidden');
    const ppf = state.pixelsPerFoot || 15;
    const lblCls = 'block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1';
    const inpCls = 'w-full bg-slate-800 border border-slate-600 rounded-lg px-2 py-1.5 text-xs font-bold text-white outline-none focus:border-indigo-400';

    if (multi) {
        if (titleEl) titleEl.textContent = 'Multi-Selection';
        if (subEl) subEl.textContent = `${state.selectedObjs.length} objects selected`;
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-object-group"></i>';
        bodyEl.innerHTML = `
            <div class="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-300">
                Use the actions below to rotate, copy, or delete all <strong class="text-white">${state.selectedObjs.length}</strong> selected objects together.
            </div>
            <button type="button" onclick="rotateSelectedGroup(90)" class="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition cursor-pointer">
                <i class="fa-solid fa-rotate-right mr-1.5"></i> Rotate Group 90°
            </button>
        `;
        return;
    }

    const t = sel.type || 'wall';
    const isLine = sel.x1 !== undefined && sel.x2 !== undefined;
    const lenFt = isLine ? (Math.hypot(sel.x2 - sel.x1, sel.y2 - sel.y1) / ppf).toFixed(1) : null;

    if (t === 'door' || t === 'window') {
        const isDoor = t === 'door';
        if (titleEl) titleEl.textContent = isDoor ? 'Door Properties' : 'Window Properties';
        if (subEl) subEl.textContent = `Width: ${lenFt || '3.0'} ft · ${sel.subType || 'Standard'}`;
        if (iconEl) iconEl.innerHTML = `<i class="fa-solid ${isDoor ? 'fa-door-open' : 'fa-window-maximize'}"></i>`;
        bodyEl.innerHTML = `
            <div>
                <label class="${lblCls}">Opening Width (ft)</label>
                <input type="number" value="${lenFt || 3}" step="0.25" min="2" max="15" onchange="changeSelectedDoorWidth(this.value)" class="${inpCls}">
            </div>
            ${isDoor ? `
            <button type="button" onclick="toggleDoorSwing()" class="w-full py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold transition cursor-pointer">
                <i class="fa-solid fa-arrows-rotate mr-1.5"></i> Flip Door Swing
            </button>` : ''}
        `;
    } else if (t === 'balcony_wall') {
        if (titleEl) titleEl.textContent = 'Balcony / Parapet Wall';
        if (subEl) subEl.textContent = `Length: ${lenFt} ft · Height: ${sel.heightFt || 3} ft`;
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-shield-halved"></i>';
        const curH = String(sel.heightFt || 3);
        bodyEl.innerHTML = `
            <div>
                <label class="${lblCls}">Parapet Height</label>
                <select onchange="changeSelectedBalconyHeight(this.value)" class="${inpCls} cursor-pointer">
                    ${['2', '2.5', '3', '3.5', '4'].map(h => `<option value="${h}" ${curH === h ? 'selected' : ''}>${h} ft</option>`).join('')}
                </select>
            </div>
        `;
    } else if (t === 'wall' || (!sel.type && isLine)) {
        if (titleEl) titleEl.textContent = 'Wall Properties';
        if (subEl) subEl.textContent = `Length: ${lenFt} ft · ${sel.locked ? 'Locked' : 'Editable'}`;
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-border-all"></i>';
        const thickIn = String(sel.thicknessInches || (sel.thickness === 'thick' ? 9 : 4.5));
        const hFt = sel.heightFt || 11;
        const elevFt = sel.baseElevationFt || 0;
        const cls = sel.classification || (sel.thickness === 'thick' ? 'exterior' : 'interior');
        bodyEl.innerHTML = `
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="${lblCls}">Thickness</label>
                    <select onchange="changeSelectedWallThickness(this.value)" class="${inpCls} cursor-pointer">
                        <option value="4.5" ${thickIn === '4.5' ? 'selected' : ''}>4.5" Partition</option>
                        <option value="6" ${thickIn === '6' ? 'selected' : ''}>6.0" Demising</option>
                        <option value="9" ${thickIn === '9' ? 'selected' : ''}>9.0" Outer</option>
                        <option value="13.5" ${thickIn === '13.5' ? 'selected' : ''}>13.5" Masonry</option>
                    </select>
                </div>
                <div>
                    <label class="${lblCls}">Type</label>
                    <select onchange="changeSelectedWallClassification(this.value)" class="${inpCls} cursor-pointer">
                        <option value="interior" ${cls === 'interior' ? 'selected' : ''}>Interior</option>
                        <option value="exterior" ${cls === 'exterior' ? 'selected' : ''}>Exterior</option>
                    </select>
                </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="${lblCls}">Height (ft)</label>
                    <input type="number" value="${hFt}" step="0.5" min="2" max="25" onchange="changeSelectedWallHeight(this.value)" class="${inpCls}">
                </div>
                <div>
                    <label class="${lblCls}">Base Elev (ft)</label>
                    <input type="number" value="${elevFt}" step="0.5" min="0" max="15" onchange="changeSelectedWallElevation(this.value)" class="${inpCls}">
                </div>
            </div>
            <div class="p-2 rounded-lg bg-slate-800/80 border border-slate-700 space-y-1.5">
                <div class="${lblCls} text-cyan-300"><i class="fa-solid fa-shapes mr-1"></i> Angled / Slanted Top Edge</div>
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <label class="${lblCls}">Start H (ft)</label>
                        <input type="number" value="${sel.heightStartFt || hFt}" step="0.5" min="1" max="30" onchange="changeSelectedWallEndHeights(this.value, null)" class="${inpCls}">
                    </div>
                    <div>
                        <label class="${lblCls}">End H (ft)</label>
                        <input type="number" value="${sel.heightEndFt || hFt}" step="0.5" min="1" max="30" onchange="changeSelectedWallEndHeights(null, this.value)" class="${inpCls}">
                    </div>
                </div>
                <div class="grid grid-cols-3 gap-1">
                    <button type="button" onclick="applySelectedWallSlant('up')" class="py-1 rounded bg-slate-700 hover:bg-cyan-600 text-[10px] font-bold text-white cursor-pointer">Slant ↗</button>
                    <button type="button" onclick="applySelectedWallSlant('down')" class="py-1 rounded bg-slate-700 hover:bg-cyan-600 text-[10px] font-bold text-white cursor-pointer">Slant ↘</button>
                    <button type="button" onclick="applySelectedWallSlant('flat')" class="py-1 rounded bg-slate-700 hover:bg-slate-600 text-[10px] font-bold text-slate-300 cursor-pointer">Flat</button>
                </div>
            </div>
            <button type="button" onclick="toggleSelectedWallLock()" class="w-full py-2 rounded-lg ${sel.locked ? 'bg-purple-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-purple-300 border border-purple-500/40'} font-bold transition cursor-pointer">
                <i class="fa-solid ${sel.locked ? 'fa-lock' : 'fa-lock-open'} mr-1.5"></i> ${sel.locked ? 'Unlock Wall Length' : 'Lock Wall Length'}
            </button>
        `;
    } else if (t === 'elevation_element') {
        if (titleEl) titleEl.textContent = sel.name || '3D Elevation Model';
        if (subEl) subEl.textContent = `3D Studio · ${(sel.type || 'element').toUpperCase()}`;
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-compass-drafting"></i>';
        const p = sel.params || {};
        const pos = sel.position || { x: 0, y: 0, z: 0 };
        const rot = sel.rotation || { x: 0, y: 0, z: 0 };
        const mat = (sel.materials && sel.materials.primary) || {};
        const sid = String(sel.id).replace(/'/g, '');
        bodyEl.innerHTML = `
            <div class="grid grid-cols-3 gap-1.5">
                <div><label class="${lblCls}">Pos X</label><input type="number" step="0.5" value="${pos.x || 0}" onchange="update3DElevationElementProp('${sid}','pos.x',this.value)" class="${inpCls}"></div>
                <div><label class="${lblCls}">Pos Y (Up)</label><input type="number" step="0.5" value="${pos.y || 0}" onchange="update3DElevationElementProp('${sid}','pos.y',this.value)" class="${inpCls}"></div>
                <div><label class="${lblCls}">Pos Z</label><input type="number" step="0.5" value="${pos.z || 0}" onchange="update3DElevationElementProp('${sid}','pos.z',this.value)" class="${inpCls}"></div>
            </div>
            <div class="grid grid-cols-3 gap-1.5">
                <div><label class="${lblCls}">Rot Y°</label><input type="number" step="15" value="${rot.y || 0}" onchange="update3DElevationElementProp('${sid}','rot.y',this.value)" class="${inpCls}"></div>
                <div><label class="${lblCls}">Width</label><input type="number" step="0.5" min="0.5" value="${p.width || 8}" onchange="update3DElevationElementProp('${sid}','width',parseFloat(this.value))" class="${inpCls}"></div>
                <div><label class="${lblCls}">Height</label><input type="number" step="0.5" min="0.3" value="${p.height || 11}" onchange="update3DElevationElementProp('${sid}','height',parseFloat(this.value))" class="${inpCls}"></div>
            </div>
            ${['cube', 'slab', 'roof', 'panel'].includes(sel.type) ? `
            <div class="grid grid-cols-2 gap-1.5 p-2 rounded-lg bg-slate-800/80 border border-slate-700">
                <div><label class="${lblCls}">Front Edge</label><input type="number" step="0.5" value="${p.edgeFront || 0}" onchange="update3DElevationElementProp('${sid}','edgeFront',parseFloat(this.value))" class="${inpCls}"></div>
                <div><label class="${lblCls}">Back Edge</label><input type="number" step="0.5" value="${p.edgeBack || 0}" onchange="update3DElevationElementProp('${sid}','edgeBack',parseFloat(this.value))" class="${inpCls}"></div>
                <div><label class="${lblCls}">Left Edge</label><input type="number" step="0.5" value="${p.edgeLeft || 0}" onchange="update3DElevationElementProp('${sid}','edgeLeft',parseFloat(this.value))" class="${inpCls}"></div>
                <div><label class="${lblCls}">Right Edge</label><input type="number" step="0.5" value="${p.edgeRight || 0}" onchange="update3DElevationElementProp('${sid}','edgeRight',parseFloat(this.value))" class="${inpCls}"></div>
            </div>` : ''}
            <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-800 border border-slate-700">
                <span class="font-bold text-slate-300">Primary Color</span>
                <input type="color" value="${mat.color || '#f4f1eb'}" onchange="update3DElevationElementProp('${sid}','mat.color',this.value)" class="w-8 h-6 rounded border border-slate-600 cursor-pointer">
            </div>
            <div class="grid grid-cols-2 gap-2">
                <button type="button" onclick="if(typeof switchView==='function') switchView('elevation_studio'); if(window.ElevationStudio) ElevationStudio.selectElement('${sid}');" class="py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold transition cursor-pointer">Edit in 3D Studio</button>
                <button type="button" onclick="delete3DElevationElement('${sid}')" class="py-2 rounded-lg bg-red-600/80 hover:bg-red-600 text-white font-bold transition cursor-pointer">Delete</button>
            </div>
        `;
    } else if (sel.name && !sel.type && sel.x !== undefined) {
        if (titleEl) titleEl.textContent = `Room: ${sel.name}`;
        if (subEl) subEl.textContent = 'Parametric Zone Dimensions';
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-vector-square"></i>';
        const wEl = document.getElementById('edit-room-width');
        const lEl = document.getElementById('edit-room-length');
        bodyEl.innerHTML = `
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="${lblCls}">Width (ft)</label>
                    <input type="number" value="${wEl ? wEl.value : 12}" step="0.5" min="4" max="80" oninput="const el=document.getElementById('edit-room-width'); if(el) el.value=this.value;" class="${inpCls}">
                </div>
                <div>
                    <label class="${lblCls}">Length (ft)</label>
                    <input type="number" value="${lEl ? lEl.value : 14}" step="0.5" min="4" max="80" oninput="const el=document.getElementById('edit-room-length'); if(el) el.value=this.value;" class="${inpCls}">
                </div>
            </div>
            <button type="button" onclick="applyParametricRoomInputs()" class="w-full py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold transition cursor-pointer">
                <i class="fa-solid fa-arrows-up-down-left-right mr-1.5"></i> Apply Room Size
            </button>
        `;
    } else if (t === 'asset_stair') {
        if (titleEl) titleEl.textContent = 'Staircase Properties';
        const lay = sel.layout || sel.subType || 'u_shape';
        if (subEl) subEl.textContent = `Layout: ${lay.toUpperCase()} · ${sel.numSteps || 20} Steps`;
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-stairs"></i>';
        const voidOn = sel.autoCutout !== false;
        const splitOn = !!sel.splitLanding;
        const centerLiftOn = sel.hasCenterLift !== false;
        bodyEl.innerHTML = `
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="${lblCls}">Total Steps</label>
                    <input type="number" value="${sel.numSteps || 20}" min="8" max="36" step="1" onchange="if(typeof setStairSteps==='function') setStairSteps(this.value);" class="${inpCls}">
                </div>
                <div>
                    <label class="${lblCls}">Flight Width (ft)</label>
                    <input type="number" value="${sel.flightWidthFt || 3}" min="2" max="8" step="0.25" onchange="if(typeof changeStairFlightWidth==='function') changeStairFlightWidth(this.value);" class="${inpCls}">
                </div>
                <div>
                    <label class="${lblCls}">Tread Depth (in)</label>
                    <input type="number" value="${sel.treadIn || 10}" min="7" max="15" step="0.5" onchange="if(typeof changeStairTreadDepth==='function') changeStairTreadDepth(this.value);" class="${inpCls}">
                </div>
                ${lay === 'l_shape' ? `
                <div>
                    <label class="${lblCls}">L-Section Steps</label>
                    <input type="number" value="${sel.lArmSteps || Math.max(1, Math.floor(((sel.numSteps || 20) - (splitOn ? 2 : 1)) / 2))}" min="1" max="24" step="1" onchange="if(typeof changeStairLArmSteps==='function') changeStairLArmSteps(this.value);" class="${inpCls}">
                </div>` : ''}
            </div>
            ${lay === 'u_lift' ? `
            <div class="p-2 rounded-lg bg-sky-950/60 border border-sky-500/40 space-y-2">
                <label class="flex items-center justify-between cursor-pointer">
                    <span class="font-bold text-sky-200"><i class="fa-solid fa-elevator mr-1"></i> Install Center Lift</span>
                    <input type="checkbox" ${centerLiftOn ? 'checked' : ''} onchange="if(typeof toggleStairCenterLift==='function') toggleStairCenterLift(this.checked);" class="h-4 w-4 accent-sky-500">
                </label>
                <div class="grid grid-cols-3 gap-1.5">
                    <div>
                        <label class="${lblCls} text-sky-300">Center W (ft)</label>
                        <input type="number" value="${sel.centerWidthFt !== undefined ? sel.centerWidthFt : 5.5}" min="1.0" max="12.0" step="0.25" onchange="if(typeof changeStairCenterWidth==='function') changeStairCenterWidth(this.value);" class="${inpCls}">
                    </div>
                    <div>
                        <label class="${lblCls} text-sky-300">Lift D (ft)</label>
                        <input type="number" value="${sel.centerDepthFt !== undefined ? sel.centerDepthFt : 5.5}" min="3.0" max="10.0" step="0.25" onchange="if(typeof changeStairCenterDepth==='function') changeStairCenterDepth(this.value);" class="${inpCls}">
                    </div>
                    <div>
                        <label class="${lblCls} text-sky-300">Rear Steps</label>
                        <input type="number" value="${sel.rearSteps !== undefined ? sel.rearSteps : 5}" min="2" max="10" step="1" onchange="if(typeof changeStairRearSteps==='function') changeStairRearSteps(this.value);" class="${inpCls}">
                    </div>
                </div>
            </div>` : ''}
            <label class="flex items-center justify-between p-2 rounded-lg bg-slate-800 border border-slate-700 cursor-pointer">
                <span class="font-bold text-slate-200">Split Central Step (2 Halves)</span>
                <input type="checkbox" ${splitOn ? 'checked' : ''} onchange="if(typeof toggleStairSplitLanding==='function') toggleStairSplitLanding(this.checked);" class="h-4 w-4 accent-amber-500">
            </label>
            <div class="grid grid-cols-2 gap-2">
                <button type="button" onclick="rotateCurrentStair(90)" class="py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold transition cursor-pointer">
                    <i class="fa-solid fa-rotate-right mr-1"></i> Rotate 90°
                </button>
                <button type="button" onclick="toggleSelectedStairVoid()" class="py-2 rounded-lg ${voidOn ? 'bg-emerald-600/25 border-emerald-500/40 text-emerald-300' : 'bg-slate-800 border-slate-600 text-slate-300'} border font-bold transition cursor-pointer">
                    Void: ${voidOn ? 'ON' : 'OFF'}
                </button>
            </div>
            <div class="pt-2 border-t border-slate-700/80 space-y-2">
                <div class="${lblCls} text-amber-300"><i class="fa-solid fa-swatchbook mr-1"></i> Part Materials (Wood / Marble / Stone)</div>
                ${(() => {
                const sm = sel.stairMaterials || {};
                const cat = (typeof MATERIAL_CATALOG !== 'undefined') ? MATERIAL_CATALOG : {};
                const matOpts = Object.keys(cat).map(id => ({ id, name: cat[id].name || id }));
                const parts = [
                    { key: 'tread', label: 'Treads', defCol: '#a16207' },
                    { key: 'riser', label: 'Base / Risers', defCol: '#334155' },
                    { key: 'landing', label: 'Landing', defCol: '#b45309' },
                    { key: 'rail', label: 'Railing', defCol: '#1e293b' }
                ];
                return parts.map(p => {
                    const cfg = sm[p.key] || {};
                    const curMat = cfg.materialId || '';
                    const curCol = cfg.color || (curMat && cat[curMat] ? cat[curMat].colorHex : p.defCol) || p.defCol;
                    return `
                        <div class="flex items-center gap-1.5">
                            <span class="w-20 text-[10px] font-semibold text-slate-300 shrink-0">${p.label}</span>
                            <select onchange="setStairPartMaterial('${p.key}', this.value, null)" class="flex-1 min-w-0 bg-slate-800 border border-slate-600 rounded px-1.5 py-1 text-[10px] font-semibold text-white outline-none">
                                <option value="">Custom Color</option>
                                ${matOpts.map(o => `<option value="${o.id}" ${curMat === o.id ? 'selected' : ''}>${o.name}</option>`).join('')}
                            </select>
                            <input type="color" value="${curCol}" onchange="setStairPartMaterial('${p.key}', '', this.value)" title="Pick ${p.label} color" class="w-6 h-6 rounded border border-slate-600 bg-transparent cursor-pointer shrink-0">
                        </div>`;
                }).join('');
            })()}
            </div>
        `;
    } else if (t === 'asset_lift') {
        if (titleEl) titleEl.textContent = 'Passenger Lift';
        if (subEl) subEl.textContent = `Shaft: ${sel.widthFt || 5.5}' × ${sel.depthFt || 5.5}'`;
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-elevator"></i>';
        const voidOn = sel.autoCutout !== false;
        bodyEl.innerHTML = `
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="${lblCls}">Width (ft)</label>
                    <input type="number" value="${sel.widthFt || 5.5}" step="0.5" min="3.5" max="12" onchange="saveHistory(); state.selectedObj.item.widthFt=Math.max(3.5,parseFloat(this.value)||5.5); draw2D(); if(state.step===6&&typeof generate3D==='function') generate3D();" class="${inpCls}">
                </div>
                <div>
                    <label class="${lblCls}">Depth (ft)</label>
                    <input type="number" value="${sel.depthFt || 5.5}" step="0.5" min="3.5" max="12" onchange="saveHistory(); state.selectedObj.item.depthFt=Math.max(3.5,parseFloat(this.value)||5.5); draw2D(); if(state.step===6&&typeof generate3D==='function') generate3D();" class="${inpCls}">
                </div>
            </div>
            <button type="button" onclick="saveHistory(); state.selectedObj.item.autoCutout=(state.selectedObj.item.autoCutout===false); draw2D(); if(state.step===6&&typeof generate3D==='function') generate3D();" class="w-full py-2 rounded-lg ${voidOn ? 'bg-emerald-600/25 border-emerald-500/40 text-emerald-300' : 'bg-slate-800 border-slate-600 text-slate-300'} border font-bold transition cursor-pointer">
                Roof / Slab Shaft Cutout: ${voidOn ? 'ON' : 'OFF'}
            </button>
        `;
    } else if (t === 'asset_pillar') {
        if (titleEl) titleEl.textContent = 'Structural Pillar';
        if (subEl) subEl.textContent = `Size: ${sel.widthFt || 1.2}' × ${sel.depthFt || 1.2}'`;
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-monument"></i>';
        bodyEl.innerHTML = `
            <div class="flex items-center justify-between gap-3">
                <label class="${lblCls} mb-0">Pillar Color</label>
                <input type="color" value="${sel.color || '#64748b'}" onchange="setSelectedPillarColor(this.value)" class="w-10 h-7 rounded border border-slate-600 bg-slate-800 cursor-pointer">
            </div>
        `;
    } else if (t === 'asset_base_slab' || t === 'asset_roof' || t === 'asset_void' || t === 'asset_slab') {
        const names = { asset_base_slab: 'Base Slab', asset_roof: 'Roof Slab', asset_void: 'Cutout Void', asset_slab: 'Kitchen Counter' };
        if (titleEl) titleEl.textContent = names[t] || 'Slab';
        const wFt = (Math.abs((sel.x2 || 0) - (sel.x1 || 0)) / ppf).toFixed(1);
        const lFt = (Math.abs((sel.y2 || 0) - (sel.y1 || 0)) / ppf).toFixed(1);
        if (subEl) subEl.textContent = isLine ? `${wFt}' × ${lFt}'` : 'Structural Extent';
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-layer-group"></i>';
        bodyEl.innerHTML = (t === 'asset_base_slab') ? `
            <div>
                <label class="${lblCls}">Raised Slab Height (ft)</label>
                <input type="number" value="${sel.heightFt !== undefined ? sel.heightFt : 2}" step="0.5" min="0.5" max="10" onchange="setSelectedBaseSlabHeight(this.value)" class="${inpCls}">
            </div>
        ` : (t === 'asset_slab') ? `
            <label class="flex items-center justify-between p-2 rounded-lg bg-slate-800 border border-slate-700 cursor-pointer">
                <span class="font-bold text-slate-200">Upper Wall Cabinets</span>
                <input type="checkbox" ${sel.hasUpperCabinets ? 'checked' : ''} onchange="setKitchenUpperCabinetProp('hasUpperCabinets', this.checked)" class="h-4 w-4 accent-indigo-400">
            </label>
            <div class="grid grid-cols-2 gap-1.5">
                <div>
                    <label class="${lblCls}">Mount (ft)</label>
                    <input type="number" value="${sel.upperCabMountFt || 5.0}" step="0.25" min="4.0" max="7.0" onchange="setKitchenUpperCabinetProp('upperCabMountFt', this.value)" class="${inpCls}">
                </div>
                <div>
                    <label class="${lblCls}">Height (ft)</label>
                    <input type="number" value="${sel.upperCabHeightFt || 2.5}" step="0.25" min="1.5" max="4.0" onchange="setKitchenUpperCabinetProp('upperCabHeightFt', this.value)" class="${inpCls}">
                </div>
            </div>
            <div>
                <label class="${lblCls}">Upper Door Style</label>
                <select onchange="setKitchenUpperCabinetProp('upperCabStyle', this.value)" class="${inpCls} cursor-pointer">
                    <option value="solid" ${(sel.upperCabStyle || 'solid') === 'solid' ? 'selected' : ''}>Solid Shutters</option>
                    <option value="frosted_glass" ${sel.upperCabStyle === 'frosted_glass' ? 'selected' : ''}>Frosted Glass</option>
                </select>
            </div>
            <label class="flex items-center justify-between p-2 rounded-lg bg-slate-800 border border-slate-700 cursor-pointer">
                <span class="font-bold text-slate-200">Chimney Hood over Hob</span>
                <input type="checkbox" ${sel.hasChimneyHood !== false ? 'checked' : ''} onchange="setKitchenUpperCabinetProp('hasChimneyHood', this.checked)" class="h-4 w-4 accent-indigo-400">
            </label>
            <button type="button" onclick="if(typeof toggleKitchenCabinets==='function') toggleKitchenCabinets();" class="w-full py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold transition cursor-pointer">
                <i class="fa-solid fa-door-open mr-1"></i> Open / Close Cabinets
            </button>
        ` : `<div class="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-300">Drag corners or edges on the 2D canvas to resize, or use the actions below.</div>`;
    } else if (t.startsWith('mep_')) {
        const mepLabel = t.replace(/^mep_/, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        if (titleEl) titleEl.textContent = mepLabel;
        if (subEl) subEl.textContent = `MEP Fixture · Rot ${sel.rotation || 0}°`;
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-bolt-lightning"></i>';
        if (t === 'mep_light_ceiling') {
            const isOn = sel.lightOn !== false;
            const curSub = sel.subType || 'recessed_spot';
            bodyEl.innerHTML = `
                <div>
                    <label class="${lblCls}">Ceiling Light Style</label>
                    <select onchange="setSelectedMepLightProp('subType', this.value)" class="${inpCls} cursor-pointer">
                        <option value="recessed_spot" ${curSub === 'recessed_spot' ? 'selected' : ''}>Recessed LED Downlight</option>
                        <option value="flush_dome" ${curSub === 'flush_dome' ? 'selected' : ''}>Flush Glass Dome</option>
                        <option value="pendant_drop" ${curSub === 'pendant_drop' ? 'selected' : ''}>Pendant Drop Light</option>
                        <option value="chandelier" ${curSub === 'chandelier' ? 'selected' : ''}>Ring Chandelier (6-Bulb)</option>
                        <option value="linear_cove" ${curSub === 'linear_cove' ? 'selected' : ''}>Linear LED Batten</option>
                    </select>
                </div>
                <div class="flex items-center justify-between">
                    <span class="font-bold text-slate-300">Light Power</span>
                    <button type="button" onclick="setSelectedMepLightProp('lightOn', ${!isOn})" class="px-3 py-1 rounded-lg font-bold cursor-pointer ${isOn ? 'bg-amber-500 text-slate-900' : 'bg-slate-700 text-slate-300'}">${isOn ? 'ON' : 'OFF'}</button>
                </div>
                <div class="flex items-center justify-between">
                    <span class="font-bold text-slate-300">Light Color</span>
                    <input type="color" value="${sel.lightColor || '#ffedd5'}" onchange="setSelectedMepLightProp('lightColor', this.value)" class="w-10 h-7 rounded border border-slate-600 bg-slate-800 cursor-pointer">
                </div>
                <div>
                    <label class="${lblCls}">Intensity (${sel.lightIntensity !== undefined ? sel.lightIntensity : 0.75})</label>
                    <input type="range" min="0.1" max="2.0" step="0.05" value="${sel.lightIntensity !== undefined ? sel.lightIntensity : 0.75}" oninput="setSelectedMepLightProp('lightIntensity', parseFloat(this.value))" class="w-full accent-amber-400 cursor-pointer">
                </div>
            `;
        } else {
            bodyEl.innerHTML = `<div class="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-300">Drag to reposition on the 2D plan, or rotate/copy/delete below.</div>`;
        }
    } else {
        const catDef = (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[t]) ? FURNITURE_CATALOG[t] : null;
        const libDef = (sel.libraryId && Array.isArray(window.VASTU_ASSET_LIBRARY)) ? window.VASTU_ASSET_LIBRARY.find(x => x.id === sel.libraryId) : null;
        if (titleEl) titleEl.textContent = sel.name || (libDef && libDef.name) || (catDef && catDef.name) || '3D Asset';
        if (subEl) subEl.textContent = lenFt ? `W: ${lenFt} ft · D: ${(sel.depthFt || (libDef && libDef.depthFt) || (catDef && catDef.depthFt) || 2.5).toFixed(1)} ft` : 'Placed Object';
        if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-couch"></i>';
        const curW = parseFloat(lenFt) || (libDef && libDef.widthFt) || (catDef && catDef.widthFt) || 3.0;
        const curD = sel.depthFt || (libDef && libDef.depthFt) || (catDef && catDef.depthFt) || 2.5;
        const curH = sel.heightFt || (libDef && libDef.heightFt) || (catDef && catDef.heightFt) || 3.0;
        const curScale = sel._scaleMult || 1.0;
        bodyEl.innerHTML = `
            <div>
                <label class="${lblCls}">Uniform Scale X/Y/Z (${curScale.toFixed(2)}x)</label>
                <input type="range" min="0.3" max="3.0" step="0.05" value="${curScale}" onchange="setSelectedAssetUniformScale(this.value)" class="w-full accent-indigo-400 cursor-pointer">
            </div>
            <div class="grid grid-cols-3 gap-1.5">
                <div>
                    <label class="${lblCls}">W (ft)</label>
                    <input type="number" value="${curW.toFixed(1)}" step="0.25" min="0.5" max="40" onchange="setSelectedAssetDimension('w', this.value)" class="${inpCls}">
                </div>
                <div>
                    <label class="${lblCls}">D (ft)</label>
                    <input type="number" value="${curD.toFixed(1)}" step="0.25" min="0.5" max="40" onchange="setSelectedAssetDimension('d', this.value)" class="${inpCls}">
                </div>
                <div>
                    <label class="${lblCls}">H (ft)</label>
                    <input type="number" value="${curH.toFixed(1)}" step="0.25" min="0.2" max="30" onchange="setSelectedAssetDimension('h', this.value)" class="${inpCls}">
                </div>
            </div>
            <div>
                <label class="${lblCls}">Height Above Floor (ft)</label>
                <div class="flex gap-1 mb-1.5">
                    ${[0, 3, 4, 5, 7].map(h => `<button type="button" onclick="setSelectedAssetElevation(${h})" class="flex-1 py-1 rounded text-[10px] font-bold cursor-pointer ${(Number(sel.elevationFt) || 0) === h ? 'bg-indigo-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600'}">${h}'</button>`).join('')}
                </div>
                <input type="number" value="${sel.elevationFt || 0}" step="0.5" min="0" max="20" onchange="setSelectedAssetElevation(this.value)" class="${inpCls}">
            </div>
        `;
    }
}

function setSelectedBaseSlabHeight(val) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const h = Math.max(0.5, Math.min(10, parseFloat(val) || 2));
    saveHistory();
    state.selectedObj.item.heightFt = h;
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}
window.setSelectedBaseSlabHeight = setSelectedBaseSlabHeight;

function setSelectedAssetElevation(val) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const e = Math.max(0, Math.min(20, parseFloat(val) || 0));
    saveHistory();
    state.selectedObj.item.elevationFt = e;
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}
window.setSelectedAssetElevation = setSelectedAssetElevation;

function setSelectedMepLightProp(prop, val) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    saveHistory();
    state.selectedObj.item[prop] = val;
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}
window.setSelectedMepLightProp = setSelectedMepLightProp;

function updateOverlayPos(cx, cy) {
    updatePhotoshopInspector();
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
    overlay.style.top = Math.max(8, screenY - 72) + 'px';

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

    // 2. Door Flip Swing & Width
    const doorWidthEdit = document.getElementById('door-width-edit-control');
    const editDoorWInput = document.getElementById('edit-door-width');
    if (flipBtn && flipDiv) {
        if (item.type === 'door' || item.type === 'window') {
            const isDoor = item.type === 'door';
            flipBtn.classList.toggle('hidden', !isDoor);
            flipDiv.classList.toggle('hidden', !isDoor);
            if (doorWidthEdit && editDoorWInput) {
                doorWidthEdit.classList.remove('hidden');
                const ppf = state.pixelsPerFoot || 15;
                const curFt = Math.hypot(item.x2 - item.x1, item.y2 - item.y1) / ppf;
                const sub = item.subType || (isDoor ? 'room' : 'casement');
                if (isDoor) {
                    editDoorWInput.min = sub === 'entrance' ? '4' : (sub === 'channel' ? '3' : (sub === 'double_panel' ? '4' : (sub === 'glass_sliding' ? '5' : (sub === 'french_glass' ? '3' : (sub === 'louvered' ? '2.25' : '2.5')))));
                    editDoorWInput.max = sub === 'entrance' ? '5' : (sub === 'channel' ? '15' : (sub === 'double_panel' ? '7' : (sub === 'glass_sliding' ? '12' : (sub === 'french_glass' ? '6' : (sub === 'louvered' ? '3.5' : '4')))));
                    editDoorWInput.step = (sub === 'entrance' || sub === 'louvered') ? '0.25' : '0.5';
                } else {
                    editDoorWInput.min = '1.5';
                    editDoorWInput.max = '12';
                    editDoorWInput.step = '0.5';
                }
                editDoorWInput.value = curFt.toFixed(2).replace(/\.00$/, '');
            }
        } else {
            flipBtn.classList.add('hidden');
            flipDiv.classList.add('hidden');
            if (doorWidthEdit) doorWidthEdit.classList.add('hidden');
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
            const pColInp = document.getElementById('p-color-picker');
            if (pColInp) pColInp.value = item.customColor || '#64748b';
        } else {
            pillarControl.classList.add('hidden');
        }
    }
}

function onDoorSubTypeChange(subType) {
    const slider = document.getElementById('door-custom-width-slider');
    const numInput = document.getElementById('door-custom-width');
    if (!slider || !numInput) return;

    slider.disabled = false;
    numInput.disabled = false;
    const ranges = {
        room: { min: '2.5', max: '4', step: '0.25', val: '3' },
        double_panel: { min: '4', max: '7', step: '0.5', val: '5' },
        entrance: { min: '4', max: '5', step: '0.25', val: '4' },
        glass_sliding: { min: '5', max: '12', step: '0.5', val: '6' },
        french_glass: { min: '3', max: '6', step: '0.5', val: '4' },
        louvered: { min: '2.25', max: '3.5', step: '0.25', val: '2.5' },
        steel_gate_royal_gold: { min: '4', max: '16', step: '0.5', val: '10' },
        steel_gate_wood_cnc: { min: '4', max: '16', step: '0.5', val: '10' },
        steel_gate_slatted: { min: '4', max: '16', step: '0.5', val: '10' },
        channel: { min: '3', max: '15', step: '0.5', val: '6' }
    };
    const r = ranges[subType] || ranges.room;
    slider.min = r.min; slider.max = r.max; slider.step = r.step;
    numInput.min = r.min; numInput.max = r.max; numInput.step = r.step;
    slider.value = r.val; numInput.value = r.val;
}

function onWindowSubTypeChange(subType) {
    const slider = document.getElementById('window-custom-width-slider');
    const numInput = document.getElementById('window-custom-width');
    if (!slider || !numInput) return;
    const defW = subType === 'washroom' ? '2' : (subType === 'bay_3' ? '6' : (subType === 'sliding_2' ? '5' : '4'));
    slider.value = defW;
    numInput.value = defW;
}

function syncWindowWidthInput(val) {
    const slider = document.getElementById('window-custom-width-slider');
    const numInput = document.getElementById('window-custom-width');
    if (slider) slider.value = val;
    if (numInput) numInput.value = val;
}
window.onWindowSubTypeChange = onWindowSubTypeChange;
window.syncWindowWidthInput = syncWindowWidthInput;

function syncDoorWidthInput(val) {
    const slider = document.getElementById('door-custom-width-slider');
    const numInput = document.getElementById('door-custom-width');
    if (slider) slider.value = val;
    if (numInput) numInput.value = val;
}

function changeSelectedDoorWidth(val) {
    if (!state.selectedObj || !state.selectedObj.item || (state.selectedObj.item.type !== 'door' && state.selectedObj.item.type !== 'window')) return;
    const item = state.selectedObj.item;
    const list = state.selectedObj.list || state.outerWalls;
    const ppf = state.pixelsPerFoot || 15;
    const sub = item.subType || (item.type === 'door' ? 'room' : 'casement');
    let targetFt = parseFloat(val);
    if (!Number.isFinite(targetFt)) return;
    if (item.type === 'window') {
        targetFt = Math.max(1.5, Math.min(12, targetFt));
    } else if (sub === 'entrance') targetFt = Math.max(4, Math.min(5, targetFt));
    else if (sub === 'channel') targetFt = Math.max(3, Math.min(15, targetFt));
    else if (sub === 'double_panel') targetFt = Math.max(4, Math.min(7, targetFt));
    else if (sub === 'glass_sliding') targetFt = Math.max(5, Math.min(12, targetFt));
    else if (sub === 'french_glass') targetFt = Math.max(3, Math.min(6, targetFt));
    else if (sub === 'louvered') targetFt = Math.max(2.25, Math.min(3.5, targetFt));
    else targetFt = Math.max(2.5, Math.min(4, targetFt));

    const dx = item.x2 - item.x1;
    const dy = item.y2 - item.y1;
    const curLen = Math.hypot(dx, dy);
    if (curLen < 1) return;
    const ux = dx / curLen;
    const uy = dy / curLen;

    const oldP1 = { x: item.x1, y: item.y1 };
    const oldP2 = { x: item.x2, y: item.y2 };
    const midX = (item.x1 + item.x2) / 2;
    const midY = (item.y1 + item.y2) / 2;

    // Find collinear adjacent wall segments connected to oldP1 and oldP2 so we never cross a corner
    let leftWall = null, leftEndKey = null;
    let rightWall = null, rightEndKey = null;
    let sMin = -Infinity, sMax = Infinity;

    if (Array.isArray(list)) {
        list.forEach(w => {
            if (!w || w === item || w.type === 'door' || w.type === 'window') return;
            const wLen = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
            if (wLen < 0.5) return;
            const wux = (w.x2 - w.x1) / wLen;
            const wuy = (w.y2 - w.y1) / wLen;
            const isCollinear = Math.abs(wux * ux + wuy * uy) > 0.96;
            if (!isCollinear) return;

            if (!leftWall && Math.hypot(w.x2 - oldP1.x, w.y2 - oldP1.y) < 3) {
                leftWall = w; leftEndKey = '2';
                sMin = (w.x1 - midX) * ux + (w.y1 - midY) * uy + 0.3 * ppf;
            } else if (!leftWall && Math.hypot(w.x1 - oldP1.x, w.y1 - oldP1.y) < 3) {
                leftWall = w; leftEndKey = '1';
                sMin = (w.x2 - midX) * ux + (w.y2 - midY) * uy + 0.3 * ppf;
            }
            if (!rightWall && Math.hypot(w.x1 - oldP2.x, w.y1 - oldP2.y) < 3) {
                rightWall = w; rightEndKey = '1';
                sMax = (w.x2 - midX) * ux + (w.y2 - midY) * uy - 0.3 * ppf;
            } else if (!rightWall && Math.hypot(w.x2 - oldP2.x, w.y2 - oldP2.y) < 3) {
                rightWall = w; rightEndKey = '2';
                sMax = (w.x1 - midX) * ux + (w.y1 - midY) * uy - 0.3 * ppf;
            }
        });
    }

    if (Number.isFinite(sMin) && Number.isFinite(sMax)) {
        const maxAvailFt = Math.max(2.5, (sMax - sMin) / ppf);
        targetFt = Math.min(targetFt, maxAvailFt);
    }

    const halfNew = (targetFt * ppf) / 2;
    let s1 = -halfNew;
    let s2 = halfNew;
    if (Number.isFinite(sMin) && s1 < sMin) {
        s1 = sMin;
        s2 = sMin + 2 * halfNew;
    }
    if (Number.isFinite(sMax) && s2 > sMax) {
        s2 = sMax;
        s1 = sMax - 2 * halfNew;
        if (Number.isFinite(sMin) && s1 < sMin) s1 = sMin;
    }

    const newP1 = { x: midX + ux * s1, y: midY + uy * s1 };
    const newP2 = { x: midX + ux * s2, y: midY + uy * s2 };

    saveHistory();
    item.x1 = newP1.x;
    item.y1 = newP1.y;
    item.x2 = newP2.x;
    item.y2 = newP2.y;

    if (leftWall) {
        if (leftEndKey === '2') { leftWall.x2 = newP1.x; leftWall.y2 = newP1.y; }
        else { leftWall.x1 = newP1.x; leftWall.y1 = newP1.y; }
    }
    if (rightWall) {
        if (rightEndKey === '1') { rightWall.x1 = newP2.x; rightWall.y1 = newP2.y; }
        else { rightWall.x2 = newP2.x; rightWall.y2 = newP2.y; }
    }

    const finalFt = Math.hypot(item.x2 - item.x1, item.y2 - item.y1) / ppf;
    const editInput = document.getElementById('edit-door-width');
    if (editInput) editInput.value = finalFt.toFixed(2).replace(/\.00$/, '');
    draw2D();
    if (state.step === 6 && typeof generate3D === 'function') generate3D();
}

window.onDoorSubTypeChange = onDoorSubTypeChange;
window.syncDoorWidthInput = syncDoorWidthInput;
window.changeSelectedDoorWidth = changeSelectedDoorWidth;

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
            if (!a || a.locked) continue;
            if (a.type === 'asset_pillar' && isPointInPillar(px, py, a)) {
                return { list: state.assets, index: i, item: a };
            }
            if (a.type === 'asset_lift' && isPointInLift(px, py, a)) {
                return { list: state.assets, index: i, item: a };
            }
            if (a.type === 'asset_stair' && isPointInStair(px, py, a)) {
                return { list: state.assets, index: i, item: a };
            }
        }
    }

    // 2. MEP layer: Electrical & Plumbing (only clickable when MEP layer is visible or actively drawing MEP)
    if (!isLayerLocked('mep') && (state.showMepLayer || (state.drawMode && state.drawMode.startsWith('mep_')))) {
        const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
        const mepList = (curFloor && curFloor.mepAssets) || state.mepAssets || [];
        let bestMep = null;
        let bestMepDist = Infinity;
        for (let i = 0; i < mepList.length; i++) {
            const m = mepList[i];
            if (!m || m.locked) continue;
            if (isPointInMep(px, py, m)) {
                const d = Math.hypot(px - m.x, py - m.y);
                if (d < bestMepDist) {
                    bestMepDist = d;
                    bestMep = { list: mepList, index: i, item: m };
                }
            }
        }
        if (bestMep) return bestMep;
    }

    // 3. Furniture layer
    if (!isLayerLocked('furniture')) {
        const ppf = state.pixelsPerFoot || 15;
        for (let i = 0; i < state.assets.length; i++) {
            const a = state.assets[i];
            if (!a || a.locked) continue;
            if (a.type && a.type.startsWith('furn_')) {
                const res = pointToLineDistance(px, py, a.x1, a.y1, a.x2, a.y2);
                if (res.dist < 18 / state.zoom) {
                    return { list: state.assets, index: i, item: a };
                }
                // Also hit-test inside the extruded furniture footprint
                const len = Math.hypot(a.x2 - a.x1, a.y2 - a.y1);
                const ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1);
                const dx = px - a.x1, dy = py - a.y1;
                const lx = dx * Math.cos(-ang) - dy * Math.sin(-ang);
                const ly = dx * Math.sin(-ang) + dy * Math.cos(-ang);
                let depth = (a.depthFt || 2.5) * ppf;
                if (!a.depthFt) {
                    if (a.type === 'furn_bed') depth = 6.5 * ppf;
                    else if (a.type === 'furn_sofa') depth = a.subType === 'l_shape' ? 5.5 * ppf : 2.8 * ppf;
                    else if (a.type === 'furn_dining') depth = 3.2 * ppf;
                    else if (a.type === 'furn_car') depth = ((window.CAR_MODELS_CATALOG && window.CAR_MODELS_CATALOG[a.subType] && window.CAR_MODELS_CATALOG[a.subType].depthFt) || 16.44) * ppf;
                    else if (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[a.type]) {
                        depth = (FURNITURE_CATALOG[a.type].depthFt || 2.0) * ppf;
                    }
                }
                if (lx >= -6 && lx <= len + 6 && ly >= -6 && ly <= depth + 6) {
                    return { list: state.assets, index: i, item: a };
                }
            }
        }
    }

    // 4. Rooms (Zones)
    let bestDist = 18 / state.zoom;
    let bestObj = null;
    state.rooms.forEach((r, i) => {
        if (!r || r.locked) return;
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
            if (!w || w.locked) return;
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
            if (a && !a.locked && a.type === 'asset_slab') {
                const res = pointToLineDistance(px, py, a.x1, a.y1, a.x2, a.y2);
                if (res.dist < bestDist) {
                    bestDist = res.dist;
                    bestObj = { list: state.assets, index: i, item: a };
                } else {
                    const ppf = state.pixelsPerFoot || 15;
                    const slabD = 2 * ppf;
                    const len = Math.hypot(a.x2 - a.x1, a.y2 - a.y1);
                    const ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1);
                    const dx = px - a.x1, dy = py - a.y1;
                    const lx = dx * Math.cos(-ang) - dy * Math.sin(-ang);
                    const ly = dx * Math.sin(-ang) + dy * Math.cos(-ang);
                    const lArmPx = Math.max(slabD + ppf, (a.lArmFt || 6) * ppf);
                    if ((lx >= 0 && lx <= len && ly >= 0 && ly <= slabD) || (a.subType === 'l_shape' && lx >= 0 && lx <= slabD && ly >= 0 && ly <= lArmPx)) {
                        return { list: state.assets, index: i, item: a };
                    }
                }
            }
        }
    }
    // 6. Extent / background structural rectangles (void, roof, base slab) last so interior items take priority
    if (!bestObj && !isLayerLocked('structural')) {
        for (let i = 0; i < state.assets.length; i++) {
            const a = state.assets[i];
            if (a.type === 'asset_void' || a.type === 'asset_roof' || a.type === 'asset_base_slab') {
                const vx1 = Math.min(a.x1, a.x2), vx2 = Math.max(a.x1, a.x2);
                const vy1 = Math.min(a.y1, a.y2), vy2 = Math.max(a.y1, a.y2);
                if (px >= vx1 - 6 && px <= vx2 + 6 && py >= vy1 - 6 && py <= vy2 + 6) {
                    return { list: state.assets, index: i, item: a };
                }
            }
        }
    }
    // Note: Placed ruler measurements are visual dimension lines and are excluded from object selection
    // so they never block selecting, moving, or editing walls, doors, windows, rooms, or furniture.
    return bestObj;
}

function get2DGizmoCenter(item) {
    if (!item) return null;
    if (item.x1 !== undefined && item.x2 !== undefined) {
        return { x: (item.x1 + item.x2) / 2, y: (item.y1 + item.y2) / 2 };
    }
    if (item.x !== undefined && item.y !== undefined) {
        return { x: item.x, y: item.y };
    }
    return null;
}

function draw2DGizmoArrows(cx, cy) {
    const z = (state.zoom && isFinite(state.zoom) && state.zoom > 0) ? state.zoom : 1;
    const len = 34 / z;
    const head = 8 / z;
    const hw = 4.5 / z;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // X-Axis Arrow (Right, Red)
    ctx.strokeStyle = '#ef4444';
    ctx.fillStyle = '#ef4444';
    ctx.lineWidth = 2.4 / z;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + len, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + len + head, cy);
    ctx.lineTo(cx + len - head * 0.2, cy - hw);
    ctx.lineTo(cx + len - head * 0.2, cy + hw);
    ctx.closePath();
    ctx.fill();

    // Y-Axis Arrow (Up, Green)
    ctx.strokeStyle = '#16a34a';
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - len);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - len - head);
    ctx.lineTo(cx - hw, cy - len + head * 0.2);
    ctx.lineTo(cx + hw, cy - len + head * 0.2);
    ctx.closePath();
    ctx.fill();

    // Center pivot ring
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6 / z;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5 / z, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
}

function get2DGizmoAxisHit(px, py, item) {
    const c = get2DGizmoCenter(item);
    if (!c) return null;
    const z = (state.zoom && isFinite(state.zoom) && state.zoom > 0) ? state.zoom : 1;
    const len = 42 / z;
    const tol = 10 / z;
    // Check X-axis segment [c.x, c.x + len]
    if (Math.abs(py - c.y) <= tol && px >= c.x + 6 / z && px <= c.x + len) {
        return 'move_x';
    }
    // Check Y-axis segment [c.y - len, c.y]
    if (Math.abs(px - c.x) <= tol && py >= c.y - len && py <= c.y - 6 / z) {
        return 'move_y';
    }
    return null;
}

function getHandleClicked(px, py, item) {
    if (!item) return null;
    const axisHit = get2DGizmoAxisHit(px, py, item);
    if (axisHit) return axisHit;
    if (item.x1 !== undefined && item.type !== 'door' && item.type !== 'window' && item.type !== 'asset_stair' && item.type !== 'asset_pillar' && !(item.type && item.type.startsWith('mep_'))) {
        const zoom = (state.zoom && isFinite(state.zoom) && state.zoom > 0) ? state.zoom : 1;
        const r = (window._isTouchInput ? 24 : 12) / zoom;
        if (isFinite(item.x1) && isFinite(item.y1) && Math.hypot(item.x1 - px, item.y1 - py) <= r) return 'start';
        if (isFinite(item.x2) && isFinite(item.y2) && Math.hypot(item.x2 - px, item.y2 - py) <= r) return 'end';
    }
    const hit = getClickedObject(px, py);
    return (hit && hit.item === item) ? 'move' : null;
}

function initOpeningDragState(item, list) {
    state.dragConnectedWallsStart = [];
    state.dragConnectedWallsEnd = [];
    state.dragOpeningMinProj = 0;
    state.dragOpeningMaxProj = 0;
    if (!item || item.x1 === undefined) return;

    const dx = item.x2 - item.x1;
    const dy = item.y2 - item.y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const ux = dx / len;
    const uy = dy / len;
    const ppf = state.pixelsPerFoot || 15;
    const margin = 0.3 * ppf;

    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const searchLists = Array.isArray(list)
        ? [list]
        : [
            (curFloor && curFloor.outerWalls) ? curFloor.outerWalls : state.outerWalls,
            (curFloor && curFloor.partitions) ? curFloor.partitions : state.partitions
        ];

    let minP = 0;
    let maxP = 0;
    searchLists.forEach(arr => {
        if (!Array.isArray(arr)) return;
        arr.forEach(w => {
            if (!w || w === item || w.type === 'door' || w.type === 'window') return;
            const wLen = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
            if (wLen < 0.5) return;
            const wux = (w.x2 - w.x1) / wLen;
            const wuy = (w.y2 - w.y1) / wLen;
            if (Math.abs(wux * ux + wuy * uy) <= 0.96) return;

            if (Math.hypot(w.x2 - item.x1, w.y2 - item.y1) <= 3.0) {
                state.dragConnectedWallsStart.push({ wall: w, which: 'end' });
                const farProj = (w.x1 - item.x1) * ux + (w.y1 - item.y1) * uy;
                minP = Math.min(minP, farProj + margin);
            } else if (Math.hypot(w.x1 - item.x1, w.y1 - item.y1) <= 3.0) {
                state.dragConnectedWallsStart.push({ wall: w, which: 'start' });
                const farProj = (w.x2 - item.x1) * ux + (w.y2 - item.y1) * uy;
                minP = Math.min(minP, farProj + margin);
            }

            if (Math.hypot(w.x1 - item.x2, w.y1 - item.y2) <= 3.0) {
                state.dragConnectedWallsEnd.push({ wall: w, which: 'start' });
                const farProj = (w.x2 - item.x1) * ux + (w.y2 - item.y1) * uy;
                maxP = Math.max(maxP, farProj - len - margin);
            } else if (Math.hypot(w.x2 - item.x2, w.y2 - item.y2) <= 3.0) {
                state.dragConnectedWallsEnd.push({ wall: w, which: 'end' });
                const farProj = (w.x1 - item.x1) * ux + (w.y1 - item.y1) * uy;
                maxP = Math.max(maxP, farProj - len - margin);
            }
        });
    });

    state.dragOpeningMinProj = Math.min(0, minP);
    state.dragOpeningMaxProj = Math.max(0, maxP);
}

function deselectObject() {
    state.selectedObj = null;
    const overlay = document.getElementById('edit-overlay');
    if (overlay) overlay.classList.add('hidden');
    if (state.step !== 6) draw2D();
}

function copySelected2D() {
    const entries = [];
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const getListKey = (arr) => {
        if (curFloor) {
            if (arr === curFloor.mepAssets) return 'mepAssets';
            if (arr === curFloor.partitions) return 'partitions';
            if (arr === curFloor.outerWalls) return 'outerWalls';
        }
        return 'assets';
    };

    if (state.selectedObjects && state.selectedObjects.length > 0) {
        state.selectedObjects.forEach(sel => {
            if (sel && sel.item) entries.push({ item: JSON.parse(JSON.stringify(sel.item)), listKey: getListKey(sel.list) });
        });
    } else if (state.selectedObj && state.selectedObj.item) {
        entries.push({ item: JSON.parse(JSON.stringify(state.selectedObj.item)), listKey: getListKey(state.selectedObj.list) });
    }
    if (entries.length === 0) return;
    window._clipboard2D = entries;
    if (typeof showToast === 'function') showToast(`Copied ${entries.length} item${entries.length > 1 ? 's' : ''}! Click Paste or press Ctrl+V.`, 'success');
}

function pasteClipboard2D() {
    if (!Array.isArray(window._clipboard2D) || window._clipboard2D.length === 0) {
        if (typeof showToast === 'function') showToast('Nothing copied yet. Select an object and click Copy first.', 'warning');
        return;
    }
    saveHistory();
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : state;
    const ppf = state.pixelsPerFoot || 15;
    const offsetPx = 2.0 * ppf;
    const newSelections = [];

    window._clipboard2D.forEach(entry => {
        const key = entry.listKey || 'assets';
        if (!Array.isArray(curFloor[key])) curFloor[key] = [];
        const pasted = JSON.parse(JSON.stringify(entry.item));
        if (pasted.x1 !== undefined && pasted.x2 !== undefined) {
            pasted.x1 += offsetPx; pasted.x2 += offsetPx;
            pasted.y1 += offsetPx; pasted.y2 += offsetPx;
        }
        if (pasted.x !== undefined && pasted.y !== undefined) {
            pasted.x += offsetPx; pasted.y += offsetPx;
        }
        entry.item = JSON.parse(JSON.stringify(pasted));
        curFloor[key].push(pasted);
        newSelections.push({ list: curFloor[key], index: curFloor[key].length - 1, item: pasted });
    });

    if (typeof syncStateFloorRefs === 'function') syncStateFloorRefs();
    if (newSelections.length === 1) {
        state.selectedObj = newSelections[0];
        state.selectedObjects = [];
    } else if (newSelections.length > 1) {
        state.selectedObjects = newSelections;
        state.selectedObj = newSelections[0];
    }
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else {
        draw2D();
        if (typeof generate3D === 'function') generate3D();
    }
    if (typeof showToast === 'function') showToast('Pasted copy!', 'success');
}

function rotateSelected2D(angleDeg = 90) {
    if (state.selectedObjects && state.selectedObjects.length > 1 && typeof rotateSelectedGroup === 'function') {
        rotateSelectedGroup(angleDeg);
        return;
    }
    if (!state.selectedObj || !state.selectedObj.item) return;
    const item = state.selectedObj.item;
    if (item.type === 'asset_stair' && typeof rotateCurrentStair === 'function') { rotateCurrentStair(angleDeg); return; }
    if (item.type === 'asset_pillar' && typeof rotateCurrentPillar === 'function') { rotateCurrentPillar(angleDeg); return; }
    if (item.type && item.type.startsWith('mep_') && typeof rotateCurrentMep === 'function') { rotateCurrentMep(angleDeg); return; }

    saveHistory();
    if (item.x !== undefined && item.y !== undefined) {
        item.rotation = ((item.rotation || 0) + angleDeg) % 360;
    } else if (item.x1 !== undefined && item.x2 !== undefined) {
        const cx = (item.x1 + item.x2) / 2;
        const cy = (item.y1 + item.y2) / 2;
        const rad = (angleDeg * Math.PI) / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);
        const nx1 = cx + (item.x1 - cx) * cos - (item.y1 - cy) * sin;
        const ny1 = cy + (item.x1 - cx) * sin + (item.y1 - cy) * cos;
        const nx2 = cx + (item.x2 - cx) * cos - (item.y2 - cy) * sin;
        const ny2 = cy + (item.x2 - cx) * sin + (item.y2 - cy) * cos;
        item.x1 = Math.round(nx1); item.y1 = Math.round(ny1);
        item.x2 = Math.round(nx2); item.y2 = Math.round(ny2);
    }
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else {
        draw2D();
        if (typeof generate3D === 'function') generate3D();
    }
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
            const curFl = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
            if (curFl && arr === curFl.outerWalls && arr.length === 0) {
                curFl._outerWallsCleared = true;
            }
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
    if (state.currentView === '3d' || state.currentView === 'walk') {
        if (typeof capture3DScreenshot === 'function') capture3DScreenshot();
        return;
    }
    if (!canvas) return;
    const floorName = (state.floors && state.floors[state.currentFloorIndex]) ? state.floors[state.currentFloorIndex].name : 'Ground';
    const ppf = state.pixelsPerFoot || 15;
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;

    // 1. Compute exact world bounding box of the entire floor plan (never clipped by viewport zoom/pan)
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const expandPt = (x, y) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
    };

    (state.boundaryPolygon || []).forEach(pt => { if (pt) expandPt(pt.x, pt.y); });
    const allSegs = [
        ...((curFloor && curFloor.outerWalls) || state.outerWalls || []),
        ...((curFloor && curFloor.partitions) || state.partitions || [])
    ];
    allSegs.forEach(w => { if (w) { expandPt(w.x1, w.y1); expandPt(w.x2, w.y2); } });
    ((curFloor && curFloor.assets) || state.assets || []).forEach(a => {
        if (!a) return;
        if (a.x !== undefined && a.y !== undefined) {
            const hw = ((a.widthFt || 6) * ppf) * 0.6;
            const hl = ((a.lengthFt || a.depthFt || 6) * ppf) * 0.6;
            expandPt(a.x - hw, a.y - hl);
            expandPt(a.x + hw, a.y + hl);
        } else {
            expandPt(a.x1, a.y1);
            expandPt(a.x2, a.y2);
        }
    });
    ((curFloor && curFloor.rooms) || state.rooms || []).forEach(r => { if (r) expandPt(r.x, r.y); });

    if (!isFinite(minX) || !isFinite(maxX)) {
        minX = -300; minY = -300; maxX = 300; maxY = 300;
    }

    // Generous architectural margin so outer dimension badges & labels are never clipped
    const padPx = 6.5 * ppf;
    minX -= padPx; minY -= padPx;
    maxX += padPx; maxY += padPx;

    const planW = Math.max(120, maxX - minX);
    const planH = Math.max(120, maxY - minY);
    const aspect = planW / planH;

    // High-resolution export dimensions (2600px on longest side, minimum 1500px on shorter side)
    let expPlanW, expPlanH;
    if (aspect >= 1) {
        expPlanW = 2600;
        expPlanH = Math.max(1400, Math.round(2600 / aspect));
    } else {
        expPlanH = 2600;
        expPlanW = Math.max(1400, Math.round(2600 * aspect));
    }

    const exportZoom = Math.min(expPlanW / planW, expPlanH / planH) * 0.96;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;

    // 2. Save live viewport state & temporarily render crisp high-DPI plan
    const origW = canvas.width, origH = canvas.height;
    const origOx = offsetX, origOy = offsetY;
    const origZoom = state.zoom, origPanX = state.panX, origPanY = state.panY;
    const origSel = state.selectedObj, origSels = state.selectedObjects;

    try {
        state.selectedObj = null;
        state.selectedObjects = [];
        canvas.width = expPlanW;
        canvas.height = expPlanH;
        offsetX = expPlanW / 2;
        offsetY = expPlanH / 2;
        state.zoom = exportZoom;
        state.panX = -cx * exportZoom;
        state.panY = -cy * exportZoom;

        draw2D(true);

        const barHeight = 68;
        const expCanvas = document.createElement('canvas');
        expCanvas.width = expPlanW;
        expCanvas.height = expPlanH + barHeight;
        const expCtx = expCanvas.getContext('2d');

        // Pure white background + rendered blueprint above the title bar
        expCtx.fillStyle = '#ffffff';
        expCtx.fillRect(0, 0, expCanvas.width, expCanvas.height);
        expCtx.drawImage(canvas, 0, 0);

        // Professional architectural title bar at bottom (never overlaps plan)
        expCtx.fillStyle = '#0f172a';
        expCtx.fillRect(0, expPlanH, expCanvas.width, barHeight);

        expCtx.fillStyle = '#ffffff';
        expCtx.font = 'bold 22px system-ui, sans-serif';
        expCtx.textAlign = 'left';
        expCtx.textBaseline = 'middle';
        expCtx.fillText(`Smart Vastu Architectural Plan — ${floorName} Floor`, 28, expPlanH + barHeight / 2);

        expCtx.fillStyle = '#94a3b8';
        expCtx.font = '16px system-ui, sans-serif';
        expCtx.textAlign = 'right';
        const plotWft = Math.round((maxX - minX - padPx * 2) / ppf);
        const plotHft = Math.round((maxY - minY - padPx * 2) / ppf);
        const scaleText = `Plot: ${plotWft}' × ${plotHft}'  |  High-Res (${expCanvas.width}×${expCanvas.height})  |  Vastu Compliant`;
        expCtx.fillText(scaleText, expCanvas.width - 28, expPlanH + barHeight / 2);

        const link = document.createElement('a');
        link.download = `Smart_Floor_Plan_${floorName}_Floor_HD.png`;
        link.href = expCanvas.toDataURL('image/png');
        link.click();
        if (typeof showToast === 'function') showToast(`Downloaded High-Res 2D ${floorName} Floor Plan (${expCanvas.width}×${expCanvas.height} PNG)`, 'success');
    } finally {
        // 3. Restore live viewport state cleanly
        canvas.width = origW;
        canvas.height = origH;
        offsetX = origOx;
        offsetY = origOy;
        state.zoom = origZoom;
        state.panX = origPanX;
        state.panY = origPanY;
        state.selectedObj = origSel;
        state.selectedObjects = origSels;
        draw2D(true);
    }
}

// ----------------------------------------------------------------------------
// Canvas Mouse & Keyboard Event Bindings
// ----------------------------------------------------------------------------

function drawLift2D(a, isGhost = false) {
    const ppf = state.pixelsPerFoot || 15;
    const w = (a.widthFt || 5.5) * ppf;
    const d = (a.depthFt || 5.5) * ppf;
    const rot = ((a.rotation || 0) * Math.PI) / 180;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(rot);
    if (isGhost) ctx.globalAlpha = 0.55;

    ctx.fillStyle = '#ecfeff';
    ctx.strokeStyle = '#0e7490';
    ctx.lineWidth = 2 / state.zoom;
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.strokeRect(-w / 2, -d / 2, w, d);

    ctx.strokeStyle = 'rgba(14, 116, 144, 0.45)';
    ctx.lineWidth = 1 / state.zoom;
    ctx.beginPath();
    ctx.moveTo(-w / 2, -d / 2); ctx.lineTo(w / 2, d / 2);
    ctx.moveTo(w / 2, -d / 2); ctx.lineTo(-w / 2, d / 2);
    ctx.stroke();

    ctx.fillStyle = '#0891b2';
    ctx.fillRect(-w * 0.34, d / 2 - 3 / state.zoom, w * 0.68, 4 / state.zoom);

    ctx.fillStyle = '#155e75';
    ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LIFT', 0, 0);
    ctx.restore();
}

function isPointInLift(px, py, a) {
    const ppf = state.pixelsPerFoot || 15;
    const w = (a.widthFt || 5.5) * ppf;
    const d = (a.depthFt || 5.5) * ppf;
    const rot = -((a.rotation || 0) * Math.PI) / 180;
    const dx = px - a.x, dy = py - a.y;
    const lx = dx * Math.cos(rot) - dy * Math.sin(rot);
    const ly = dx * Math.sin(rot) + dy * Math.cos(rot);
    const pad = 4 / (state.zoom || 1);
    return Math.abs(lx) <= (w / 2 + pad) && Math.abs(ly) <= (d / 2 + pad);
}

function setupBlueprintEvents() {
    if (blueprintEventsSetup || !canvas) return;
    blueprintEventsSetup = true;

    window.addEventListener('keydown', (e) => {
        const activeTag = document.activeElement ? document.activeElement.tagName : '';
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
        if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C') && state.currentView === '2d' && (state.selectedObj || (state.selectedObjects && state.selectedObjects.length > 0))) {
            e.preventDefault();
            copySelected2D();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V') && state.currentView === '2d' && window._clipboard2D) {
            e.preventDefault();
            pasteClipboard2D();
            return;
        }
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
            } else if (state.selectedObj && state.selectedObj.item) {
                rotateSelected2D(90);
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

        if (state.step < 2 || state.step > 5) return;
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
                    clicked.item.customMaterial = state.activeMaterial.id;
                    if (clicked.item.surfaces) delete clicked.item.surfaces;
                    saveHistory();
                    draw2D();
                    if (state.step === 6 && typeof generate3D === 'function') generate3D();
                    if (typeof showToast === 'function') showToast(`Painted wall with ${state.activeMaterial.name}!`, 'success');
                    return;
                }
            }

            if (pointInPolygon({ x: rawX, y: rawY }, state.boundaryPolygon)) {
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
                // Check if user clicked on a 2D Camera marker to select & drag it
                const curFlIdxCam = state.currentFloorIndex || 0;
                const hitCam = (state.cameras || []).find(c => (c.floorIndex || 0) === curFlIdxCam && Math.hypot(rawX - c.x, rawY - c.y) <= (12 / state.zoom));
                if (hitCam) {
                    state.activeCameraId = hitCam.id;
                    state._draggingCamera = hitCam;
                    state._camDragLastX = rawX;
                    state._camDragLastY = rawY;
                    if (typeof refreshCameraStudioUI === 'function') refreshCameraStudioUI();
                    draw2D();
                    return;
                }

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
                        if (item.type === 'door' || item.type === 'window') {
                            initOpeningDragState(item, state.selectedObj.list);
                        } else if (handle === 'start') {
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

            // Check 2D Axis Gizmo Arrow drag on currently selected object first
            if (state.selectedObj && state.selectedObj.item) {
                const axisHit = get2DGizmoAxisHit(rawX, rawY, state.selectedObj.item);
                if (axisHit) {
                    state.dragState = axisHit;
                    state.dragStartX = rawX;
                    state.dragStartY = rawY;
                    state.origItem = JSON.parse(JSON.stringify(state.selectedObj.item));
                    state.origList = state.selectedObj.list;
                    if (state.selectedObj.item.x1 !== undefined) {
                        if (state.selectedObj.item.type === 'door' || state.selectedObj.item.type === 'window') {
                            initOpeningDragState(state.selectedObj.item, state.selectedObj.list);
                        } else {
                            state.dragConnectedWallsStart = findConnectedWalls(state.selectedObj.item.x1, state.selectedObj.item.y1, state.selectedObj.item);
                            state.dragConnectedWallsEnd = findConnectedWalls(state.selectedObj.item.x2, state.selectedObj.item.y2, state.selectedObj.item);
                        }
                    }
                    saveHistory();
                    return;
                }
            }

            // Click single object
            const clicked = getClickedObject(rawX, rawY);
            // Check if user clicked on a 2D Camera marker to select & drag it
            const curFlIdxCam = state.currentFloorIndex || 0;
            const hitCam = (state.cameras || []).find(c => (c.floorIndex || 0) === curFlIdxCam && Math.hypot(rawX - c.x, rawY - c.y) <= (12 / state.zoom));
            if (hitCam) {
                state.activeCameraId = hitCam.id;
                state._draggingCamera = hitCam;
                state._camDragLastX = rawX;
                state._camDragLastY = rawY;
                if (typeof refreshCameraStudioUI === 'function') refreshCameraStudioUI();
                draw2D();
                return;
            }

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
                        if (item.type === 'door' || item.type === 'window') {
                            initOpeningDragState(item, state.selectedObj.list);
                        } else if (handle === 'start') {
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

        if (state.drawMode === 'asset_lift') {
            saveHistory();
            const newLift = { type: 'asset_lift', x: rawX, y: rawY, widthFt: 5.5, depthFt: 5.5, rotation: 0 };
            state.assets.push(newLift);
            state.selectedObj = { list: state.assets, index: state.assets.length - 1, item: newLift };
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

        if (state.drawMode === 'camera_path') {
            if (typeof addCameraWaypointFrom2D === 'function') {
                addCameraWaypointFrom2D(rawX, rawY);
            }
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

        if (state.drawMode === 'slab_sink' || state.drawMode === 'slab_hob') {
            const ppf = state.pixelsPerFoot || 15;
            const slabD = 2 * ppf;
            let placed = false;
            for (let i = state.assets.length - 1; i >= 0; i--) {
                const slab = state.assets[i];
                if (!slab || slab.type !== 'asset_slab') continue;
                const len = Math.hypot(slab.x2 - slab.x1, slab.y2 - slab.y1);
                const ang = Math.atan2(slab.y2 - slab.y1, slab.x2 - slab.x1);
                const dx = rawX - slab.x1, dy = rawY - slab.y1;
                const lx = dx * Math.cos(-ang) - dy * Math.sin(-ang);
                const ly = dx * Math.sin(-ang) + dy * Math.cos(-ang);
                const lArmPx = Math.max(slabD + ppf, (slab.lArmFt || 6) * ppf);
                const pad = 1.0 * ppf;

                let hitData = null;
                if (lx >= 0 && lx <= len && ly >= -4 && ly <= slabD + 4) {
                    hitData = { arm: 'main', posPx: Math.max(pad, Math.min(len - pad, lx)) };
                } else if (slab.subType === 'l_shape' && lx >= -4 && lx <= slabD + 4 && ly >= slabD && ly <= lArmPx) {
                    hitData = { arm: 'armB', posPx: Math.max(slabD + pad, Math.min(lArmPx - pad, ly)) };
                }

                if (hitData) {
                    saveHistory();
                    const kind = state.drawMode === 'slab_sink' ? 'sink' : 'hob';
                    hitData._kind = kind;
                    Object.defineProperty(hitData, '_parentSlab', { value: slab, configurable: true, writable: true, enumerable: false });
                    hitData.offsetPx = 0;
                    if (typeof window.clampKitchenApplianceToSlab === 'function') {
                        window.clampKitchenApplianceToSlab(slab, kind, hitData);
                    }
                    if (kind === 'sink') slab.sink = hitData;
                    else slab.hob = hitData;
                    placed = true;
                    draw2D();
                    if (typeof generate3D === 'function') generate3D();
                    if (typeof showToast === 'function') {
                        showToast(`Placed ${state.drawMode === 'slab_sink' ? 'Sink' : 'Gas Hob'} on kitchen slab!`, 'success');
                    }
                    break;
                }
            }
            if (!placed && typeof showToast === 'function') {
                showToast('Click directly on a Kitchen Slab to place it.', 'warn');
            }
            return;
        }

        // Wall & Architectural Element Drawing Start
        if (['wall', 'balcony_wall', 'door', 'window', 'asset_slab', 'asset_void', 'asset_roof', 'asset_base_slab'].includes(state.drawMode) || (state.drawMode && state.drawMode.startsWith('furn_'))) {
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
            const roomTypeEl = document.getElementById('room-type');
            const type = roomTypeEl ? roomTypeEl.value : 'Living Room';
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

        if (state.step < 2 || state.step > 5) return;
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
            if (state._draggingCamera) {
                const dx = rawX - state._camDragLastX;
                const dy = rawY - state._camDragLastY;
                state._camDragLastX = rawX;
                state._camDragLastY = rawY;
                const c = state._draggingCamera;
                c.x = Math.round(c.x + dx);
                c.y = Math.round(c.y + dy);
                c.targetX = Math.round((c.targetX ?? c.x) + dx);
                c.targetY = Math.round((c.targetY ?? c.y) + dy);
                const pPt = (state.cameraPath || []).find(p => p.cameraId === c.id);
                if (pPt) { pPt.x = c.x; pPt.y = c.y; }
                draw2D();
                return;
            }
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
                } else if (state.dragState === 'move' || state.dragState === 'move_x' || state.dragState === 'move_y') {
                    let dx = state.dragState === 'move_y' ? 0 : (rawX - state.dragStartX);
                    let dy = state.dragState === 'move_x' ? 0 : (rawY - state.dragStartY);

                    if (item.type === 'asset_pillar') {
                        const ox = state.origItem.x !== undefined ? state.origItem.x : 0;
                        const oy = state.origItem.y !== undefined ? state.origItem.y : 0;
                        if (e.shiftKey) {
                            const clamped = clampPillarToOuterFrame(ox + dx, oy + dy, item);
                            item.x = clamped.x;
                            item.y = clamped.y;
                        } else {
                            const snap = getPillarSnapPoint(ox + dx, oy + dy, true, item);
                            item.x = snap.x;
                            item.y = snap.y;
                        }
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
                    } else if ((item.type === 'door' || item.type === 'window') && state.origItem) {
                        // Slide doors/windows strictly along their host wall axis so they never detach or pull walls diagonally
                        const oDx = state.origItem.x2 - state.origItem.x1;
                        const oDy = state.origItem.y2 - state.origItem.y1;
                        const oLen = Math.hypot(oDx, oDy);
                        if (oLen > 1) {
                            const ux = oDx / oLen;
                            const uy = oDy / oLen;
                            let proj = dx * ux + dy * uy;
                            if (Number.isFinite(state.dragOpeningMinProj) && Number.isFinite(state.dragOpeningMaxProj)) {
                                proj = Math.max(state.dragOpeningMinProj, Math.min(state.dragOpeningMaxProj, proj));
                            }
                            item.x1 = state.origItem.x1 + ux * proj;
                            item.y1 = state.origItem.y1 + uy * proj;
                            item.x2 = state.origItem.x2 + ux * proj;
                            item.y2 = state.origItem.y2 + uy * proj;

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
            const hadSnap = !!(state.continuousSnap || state.hoverSnap);
            if (!e.shiftKey && state.continuousSnap) state.continuousSnap = null;
            if (state.drawMode === 'door' || state.drawMode === 'window') state.hoverSnap = getClosestWall(rawX, rawY, 20);
            else state.hoverSnap = null;

            if (e.shiftKey && state.continuousSnap && !state.continuousSnap.active) {
                state.continuousSnap.hover = Math.hypot(rawX - state.continuousSnap.x, rawY - state.continuousSnap.y) < 20 / state.zoom;
            }
            const needsHoverDraw = hadSnap || !!(state.hoverSnap || state.continuousSnap) || (state.drawMode !== 'edit' && state.drawMode !== 'measure');
            if (needsHoverDraw) draw2D();
            return;
        }

        // Active Wall Drawing Snapping: Standard click = Free-Form, Hold Shift = Perpendicular (90° Straight Line)
        if (isDrawing && ['wall', 'balcony_wall'].includes(state.drawMode)) {
            let candX = rawX, candY = rawY;

            if (e.shiftKey) {
                const dx = rawX - startX;
                const dy = rawY - startY;
                if (Math.abs(dx) >= Math.abs(dy)) {
                    candX = rawX;
                    candY = startY;
                } else {
                    candX = startX;
                    candY = rawY;
                }
                state.activeAngleGuide = { isSnapped: true, x: candX, y: candY, label: '90° Ortho (Shift)' };
            } else {
                state.activeAngleGuide = null;
            }

            // Magnetic Snapping for Endpoints & Intersections (Update 1)
            const snap = findWallEndpointOrIntersectionSnap(candX, candY);
            if (snap) {
                if (e.shiftKey) {
                    const dx = rawX - startX;
                    const dy = rawY - startY;
                    if (Math.abs(dx) >= Math.abs(dy)) {
                        candX = snap.x;
                        candY = startY;
                    } else {
                        candX = startX;
                        candY = snap.y;
                    }
                } else {
                    candX = snap.x;
                    candY = snap.y;
                }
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
        } else if (state.pendingLibraryAsset && state.pendingLibraryAsset.drawMode === state.drawMode) {
            let angle = Math.atan2(rawY - startY, rawX - startX);
            if (e.shiftKey) angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            const forcedFt = state.pendingLibraryAsset.widthFt || 3.0;
            endX = startX + Math.cos(angle) * (forcedFt * state.pixelsPerFoot);
            endY = startY + Math.sin(angle) * (forcedFt * state.pixelsPerFoot);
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
        } else if (state.drawMode === 'furn_car') {
            let angle = Math.atan2(rawY - startY, rawX - startX);
            if (e.shiftKey) angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            const cVal = document.getElementById('car-type') ? document.getElementById('car-type').value : 'executive-sedan';
            const cDef = (window.CAR_MODELS_CATALOG && window.CAR_MODELS_CATALOG[cVal]) || null;
            const forcedFt = (cDef && cDef.widthFt) || 7.12;
            endX = startX + Math.cos(angle) * (forcedFt * state.pixelsPerFoot);
            endY = startY + Math.sin(angle) * (forcedFt * state.pixelsPerFoot);
        } else if (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[state.drawMode]) {
            let angle = Math.atan2(rawY - startY, rawX - startX);
            if (e.shiftKey) angle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            const forcedFt = FURNITURE_CATALOG[state.drawMode].lengthFt || 3.0;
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
            if (state._draggingCamera) {
                state._draggingCamera = null;
                if (typeof refreshCameraStudioUI === 'function') refreshCameraStudioUI();
                draw2D();
                return;
            }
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
                    }
                    // When distMoved >= 3, mousemove already slid the opening along its host wall
                    // and updated the collinear adjacent wall endpoints without leaving gaps.
                }

                if (state.selectedObj && (state.selectedObj.list === state.outerWalls || state.selectedObj.item.type === 'wall')) {
                    if (typeof syncBoundaryFromOuterWalls === 'function') syncBoundaryFromOuterWalls();
                }
                saveHistory();
                state.dragState = null;
                state.dragConnectedWalls = null;
                state.dragConnectedWallsStart = null;
                state.dragConnectedWallsEnd = null;
                state.dragOpeningMinProj = null;
                state.dragOpeningMaxProj = null;
                state.activeSnapPoint = null;
                draw2D();
                if (state.selectedObj && state.selectedObj.item.x !== undefined) updateVastuList();
                if (state.step === 6 && typeof generate3D === 'function') generate3D();
            }
            return;
        }

        if (!isDrawing || state.step < 2 || state.step > 5) return;
        isDrawing = false;
        const { rawX, rawY } = getMouseCoords(e);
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
                const bStyle = document.getElementById('balcony-style');
                const hVal = bHeight ? (parseFloat(bHeight.value) || 3) : 3;
                const styleVal = bStyle ? bStyle.value : 'solid_parapet';
                const newWall = (typeof createWall === 'function')
                    ? createWall(startX, startY, currentX, currentY, {
                        type: 'balcony_wall',
                        heightFt: hVal,
                        style: styleVal,
                        thicknessInches: 4.5,
                        classification: 'interior'
                    })
                    : { x1: startX, y1: startY, x2: currentX, y2: currentY, type: 'balcony_wall', heightFt: hVal, style: styleVal, thickness: 'thin' };
                newWall.style = styleVal;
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
                const doorSubType = state.drawMode === 'door'
                    ? (document.getElementById('door-sub-type')?.value || 'room')
                    : (document.getElementById('window-sub-type')?.value || 'casement');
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
                            const customW = parseFloat(document.getElementById('door-custom-width')?.value);
                            openFt = getDoorOpeningWidthFt(doorSubType, customW);
                        } else {
                            const customWinW = parseFloat(document.getElementById('window-custom-width')?.value);
                            openFt = Number.isFinite(customWinW) ? Math.max(1.5, Math.min(12, customWinW)) : (doorSubType === 'washroom' ? 2.0 : 4.0);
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
                // Check if user clicked on a 2D Camera marker to select & drag it
                const curFlIdxCam = state.currentFloorIndex || 0;
                const hitCam = (state.cameras || []).find(c => (c.floorIndex || 0) === curFlIdxCam && Math.hypot(rawX - c.x, rawY - c.y) <= (12 / state.zoom));
                if (hitCam) {
                    state.activeCameraId = hitCam.id;
                    state._draggingCamera = hitCam;
                    state._camDragLastX = rawX;
                    state._camDragLastY = rawY;
                    if (typeof refreshCameraStudioUI === 'function') refreshCameraStudioUI();
                    draw2D();
                    return;
                }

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
            if (state.pendingLibraryAsset && state.pendingLibraryAsset.drawMode === state.drawMode) {
                forcedFt = state.pendingLibraryAsset.widthFt || 3.0;
                sub = state.pendingLibraryAsset.subType || 'catalog';
            } else if (state.drawMode === 'furn_bed') {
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
            } else if (state.drawMode === 'furn_car') {
                const cEl = document.getElementById('car-type');
                sub = cEl ? cEl.value : 'executive-sedan';
                const cDef = (window.CAR_MODELS_CATALOG && window.CAR_MODELS_CATALOG[sub]) || null;
                forcedFt = (cDef && cDef.widthFt) || 7.12;
            } else if (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[state.drawMode]) {
                forcedFt = FURNITURE_CATALOG[state.drawMode].lengthFt || 3.0;
                sub = 'catalog';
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
            if (state.drawMode === 'furn_almira') {
                const finEl = document.getElementById('almira-finish');
                const colEl = document.getElementById('almira-color');
                newFurn.almiraFinish = (finEl && finEl.value) || (state.almiraPrefs && state.almiraPrefs.almiraFinish) || 'teak_wood';
                if (newFurn.almiraFinish.includes('paint') && colEl) newFurn.customColor = colEl.value;
            }
            if (state.drawMode === 'furn_car' && !(state.pendingLibraryAsset && state.pendingLibraryAsset.drawMode === 'furn_car')) {
                const cDef = (window.CAR_MODELS_CATALOG && window.CAR_MODELS_CATALOG[sub]) || null;
                if (cDef) {
                    newFurn.modelPath = cDef.modelPath;
                    newFurn.depthFt = cDef.depthFt;
                    newFurn.heightFt = cDef.heightFt;
                    newFurn.libraryId = cDef.id;
                }
            }
            if (state.pendingLibraryAsset && state.pendingLibraryAsset.drawMode === state.drawMode) {
                const pa = state.pendingLibraryAsset;
                if (pa.modelPath) newFurn.modelPath = pa.modelPath;
                if (pa.subType) newFurn.subType = pa.subType;
                if (pa.depthFt) newFurn.depthFt = pa.depthFt;
                if (pa.heightFt) newFurn.heightFt = pa.heightFt;
                if (pa.ceilingMount) newFurn.ceilingMount = true;
                if (pa.mountYFt) newFurn.mountYFt = pa.mountYFt;
                if (pa.elevationFt !== undefined) newFurn.elevationFt = pa.elevationFt;
                newFurn.libraryId = pa.id;
                state.pendingLibraryAsset = null;
            }
            state.assets.push(newFurn);
            state.selectedObj = { list: state.assets, index: state.assets.length - 1, item: newFurn };
            setDrawMode('edit');
        } else if (state.drawMode === 'asset_base_slab') {
            saveHistory();
            const ppf = state.pixelsPerFoot || 15;
            let x1 = Math.min(startX, currentX), y1 = Math.min(startY, currentY);
            let x2 = Math.max(startX, currentX), y2 = Math.max(startY, currentY);
            if (dist <= 10 || Math.abs(x2 - x1) < ppf || Math.abs(y2 - y1) < ppf) {
                const half = 5 * ppf;
                x1 = rawX - half; y1 = rawY - half;
                x2 = rawX + half; y2 = rawY + half;
            }
            const hEl = document.getElementById('base-slab-item-height');
            const heightFt = hEl ? Math.max(0.5, parseFloat(hEl.value) || 2) : 2;
            const newBase = { x1, y1, x2, y2, type: 'asset_base_slab', heightFt };
            state.assets.push(newBase);
            state.selectedObj = { list: state.assets, index: state.assets.length - 1, item: newBase };
            setDrawMode('edit');
            if (typeof showToast === 'function') showToast(`Added raised Base Slab (+${heightFt} ft). Walls & furniture inside elevate automatically.`, 'success');
        } else if (state.drawMode === 'asset_roof') {
            saveHistory();
            const ppf = state.pixelsPerFoot || 15;
            let x1 = Math.min(startX, currentX), y1 = Math.min(startY, currentY);
            let x2 = Math.max(startX, currentX), y2 = Math.max(startY, currentY);
            if (dist <= 10 || Math.abs(x2 - x1) < ppf || Math.abs(y2 - y1) < ppf) {
                const half = 5 * ppf; // Default 10x10 ft roof slab area
                x1 = rawX - half; y1 = rawY - half;
                x2 = rawX + half; y2 = rawY + half;
            }
            const newRoof = { x1, y1, x2, y2, type: 'asset_roof' };
            state.assets.push(newRoof);
            state.showRoof = true;
            state.selectedObj = { list: state.assets, index: state.assets.length - 1, item: newRoof };
            setDrawMode('edit');
            if (typeof showToast === 'function') showToast('Added editable roof slab extent. Drag corners in Edit mode to resize.', 'success');
        } else if (state.drawMode === 'asset_void') {
            saveHistory();
            const ppf = state.pixelsPerFoot || 15;
            const styleEl = document.getElementById('void-style-select');
            const sub = styleEl ? styleEl.value : 'grille';
            let x1 = Math.min(startX, currentX), y1 = Math.min(startY, currentY);
            let x2 = Math.max(startX, currentX), y2 = Math.max(startY, currentY);
            if (dist <= 10 || Math.abs(x2 - x1) < ppf || Math.abs(y2 - y1) < ppf) {
                const half = 2 * ppf; // Default 4x4 ft ventilation cutout
                x1 = rawX - half; y1 = rawY - half;
                x2 = rawX + half; y2 = rawY + half;
            }
            const newVoid = { x1, y1, x2, y2, type: 'asset_void', subType: sub };
            state.assets.push(newVoid);
            state.selectedObj = { list: state.assets, index: state.assets.length - 1, item: newVoid };
            if (typeof showToast === 'function') showToast('Added roof ventilation cutout', 'success');
        } else if (['asset_slab', 'asset_stair'].includes(state.drawMode) && dist > 10) {
            saveHistory();
            if (state.drawMode === 'asset_slab') {
                const lType = document.getElementById('slab-layout-type')?.value || 'straight';
                const lArmFt = parseFloat(document.getElementById('slab-l-arm-len')?.value) || 6;
                const prefs = state.slabPrefs || {};
                state.assets.push({ x1: startX, y1: startY, x2: currentX, y2: currentY, type: 'asset_slab', subType: lType, lArmFt, ...prefs });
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

    // Touch Gestures for Mobile & Tablet 2D Floor Planning (1-finger edit/draw, 2-finger pinch-zoom & pan)
    canvas.style.touchAction = 'none';
    let touchPinch = null;
    let suppressTouchCommit = false;
    let lastSingleTouchClient = null;

    function dispatchTouchMouse(type, clientX, clientY) {
        canvas.dispatchEvent(new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX,
            clientY,
            button: 0,
            buttons: type === 'mouseup' ? 0 : 1
        }));
    }

    canvas.addEventListener('touchstart', (e) => {
        if (!e.touches || e.touches.length === 0) return;
        if (e.cancelable) e.preventDefault();
        window._isTouchInput = true;

        if (e.touches.length >= 2) {
            // Cancel any in-progress 1-finger draw/drag before entering 2-finger pinch/pan
            isDrawing = false;
            state.dragState = null;
            state.isMarquee = false;
            state.isPanning = false;
            suppressTouchCommit = true;

            const t0 = e.touches[0], t1 = e.touches[1];
            const midX = (t0.clientX + t1.clientX) / 2;
            const midY = (t0.clientY + t1.clientY) / 2;
            const rect = canvas.getBoundingClientRect();
            const localX = midX - rect.left;
            const localY = midY - rect.top;
            touchPinch = {
                startDist: Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)),
                startZoom: state.zoom,
                anchorRawX: (localX - offsetX - state.panX) / state.zoom,
                anchorRawY: (localY - offsetY - state.panY) / state.zoom,
                lastMidX: midX,
                lastMidY: midY
            };
            draw2D();
            return;
        }

        suppressTouchCommit = false;
        const t = e.touches[0];
        lastSingleTouchClient = { x: t.clientX, y: t.clientY };
        dispatchTouchMouse('mousedown', t.clientX, t.clientY);
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
        if (!e.touches || e.touches.length === 0) return;
        if (e.cancelable) e.preventDefault();

        if (e.touches.length >= 2 && touchPinch) {
            const t0 = e.touches[0], t1 = e.touches[1];
            const curDist = Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
            const midX = (t0.clientX + t1.clientX) / 2;
            const midY = (t0.clientY + t1.clientY) / 2;
            const rect = canvas.getBoundingClientRect();
            const localX = midX - rect.left;
            const localY = midY - rect.top;

            const scaleRatio = curDist / touchPinch.startDist;
            const nextZoom = Math.max(0.2, Math.min(5.0, touchPinch.startZoom * scaleRatio));
            state.zoom = nextZoom;
            state.panX = localX - offsetX - (touchPinch.anchorRawX * nextZoom);
            state.panY = localY - offsetY - (touchPinch.anchorRawY * nextZoom);
            touchPinch.lastMidX = midX;
            touchPinch.lastMidY = midY;
            draw2D();
            return;
        }

        if (e.touches.length === 1 && !suppressTouchCommit) {
            const t = e.touches[0];
            lastSingleTouchClient = { x: t.clientX, y: t.clientY };
            dispatchTouchMouse('mousemove', t.clientX, t.clientY);
        }
    }, { passive: false });

    canvas.addEventListener('touchend', (e) => {
        if (e.cancelable) e.preventDefault();
        if (e.touches && e.touches.length >= 2) return;
        if (e.touches && e.touches.length === 1) {
            touchPinch = null;
            return;
        }
        touchPinch = null;
        if (!suppressTouchCommit) {
            const t = (e.changedTouches && e.changedTouches[0]) || null;
            const cx = t ? t.clientX : (lastSingleTouchClient ? lastSingleTouchClient.x : 0);
            const cy = t ? t.clientY : (lastSingleTouchClient ? lastSingleTouchClient.y : 0);
            dispatchTouchMouse('mouseup', cx, cy);
        }
        suppressTouchCommit = false;
        lastSingleTouchClient = null;
    }, { passive: false });

    canvas.addEventListener('touchcancel', () => {
        touchPinch = null;
        suppressTouchCommit = false;
        lastSingleTouchClient = null;
        isDrawing = false;
        state.dragState = null;
        state.isMarquee = false;
        state.isPanning = false;
        draw2D();
    });
}

function setStairPartMaterial(partKey, materialId, customColor) {
    const sel = (state.selectedObj && state.selectedObj.item && state.selectedObj.item.type === 'asset_stair')
        ? state.selectedObj.item
        : ((window.selected3DItem && window.selected3DItem.type === 'asset_stair') ? window.selected3DItem : null);
    if (!sel) return;
    if (typeof saveHistory === 'function') saveHistory();
    if (!sel.stairMaterials) sel.stairMaterials = {};
    const cat = (typeof MATERIAL_CATALOG !== 'undefined') ? MATERIAL_CATALOG : {};
    const matDef = materialId ? cat[materialId] : null;
    if (customColor) {
        sel.stairMaterials[partKey] = {
            materialId: '',
            color: customColor,
            roughness: partKey === 'rail' ? 0.3 : 0.45,
            metalness: partKey === 'rail' ? 0.7 : 0.05
        };
    } else if (matDef) {
        sel.stairMaterials[partKey] = {
            materialId: matDef.id,
            color: matDef.maps ? '#ffffff' : (matDef.colorHex || '#a16207'),
            roughness: matDef.roughness !== undefined ? matDef.roughness : 0.45,
            metalness: matDef.metalness !== undefined ? matDef.metalness : 0.05
        };
    } else {
        delete sel.stairMaterials[partKey];
    }
    updatePhotoshopInspector();
    if (typeof draw2D === 'function') draw2D();
    if (typeof generate3D === 'function') generate3D(state.currentView === '3d' || state.currentView === 'walk');
    if (typeof showToast === 'function') showToast(`Updated staircase ${partKey} material`, 'success');
}

function drawCameraPath2D() {
    const cams = state.cameras || [];
    const pathPts = state.cameraPath || [];
    if (cams.length === 0 && pathPts.length === 0) return;

    const curFlIdx = state.currentFloorIndex || 0;
    ctx.save();

    // 1. Draw point-to-point walkthrough path
    const flPath = pathPts.filter(p => (p.floorIndex || 0) === curFlIdx);
    if (flPath.length >= 2) {
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2.5 / state.zoom;
        ctx.setLineDash([8 / state.zoom, 5 / state.zoom]);
        ctx.beginPath();
        ctx.moveTo(flPath[0].x, flPath[0].y);
        for (let i = 1; i < flPath.length; i++) {
            ctx.lineTo(flPath[i].x, flPath[i].y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Direction arrows between consecutive points
        for (let i = 0; i < flPath.length - 1; i++) {
            const a = flPath[i], b = flPath[i + 1];
            const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
            const ang = Math.atan2(b.y - a.y, b.x - a.x);
            const sz = 6 / state.zoom;
            ctx.save();
            ctx.translate(mx, my);
            ctx.rotate(ang);
            ctx.fillStyle = '#0284c7';
            ctx.beginPath();
            ctx.moveTo(sz, 0);
            ctx.lineTo(-sz, -sz * 0.65);
            ctx.lineTo(-sz, sz * 0.65);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
    }

    // 2. Draw camera markers & frustum cones
    cams.filter(c => (c.floorIndex || 0) === curFlIdx).forEach((c, idx) => {
        const isSel = state.activeCameraId === c.id;
        const r = 8 / state.zoom;
        const ang = Math.atan2((c.targetY ?? c.y) - c.y, (c.targetX ?? c.x + 40) - c.x);

        // Frustum cone
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(ang);
        ctx.fillStyle = isSel ? 'rgba(14, 165, 233, 0.28)' : 'rgba(56, 189, 248, 0.16)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r * 3.2, -0.42, 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Camera badge circle
        ctx.fillStyle = isSel ? '#0284c7' : '#0f172a';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2 / state.zoom;
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.max(8, 9 / state.zoom)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`C${idx + 1}`, c.x, c.y);
    });

    ctx.restore();
}

function addCameraWaypointFrom2D(wx, wy) {
    if (!Array.isArray(state.cameras)) state.cameras = [];
    if (!Array.isArray(state.cameraPath)) state.cameraPath = [];

    const curFlIdx = state.currentFloorIndex || 0;
    const camNum = state.cameras.length + 1;
    const prev = state.cameraPath[state.cameraPath.length - 1];
    // Aim previous camera toward this new point, and aim new point toward origin/center
    if (prev) {
        const prevCam = state.cameras.find(c => c.id === prev.cameraId);
        if (prevCam) {
            prevCam.targetX = wx;
            prevCam.targetY = wy;
        }
    }

    const camId = 'cam_' + Date.now() + '_' + camNum;
    const cam = {
        id: camId,
        name: `Camera ${camNum}`,
        x: Math.round(wx),
        y: Math.round(wy),
        floorIndex: curFlIdx,
        eyeHeightFt: 5.5,
        targetX: 0,
        targetY: 0,
        targetHeightFt: 5.0,
        fov: 60
    };
    state.cameras.push(cam);
    state.activeCameraId = camId;
    state.cameraPath.push({
        cameraId: camId,
        x: cam.x,
        y: cam.y,
        floorIndex: curFlIdx,
        eyeHeightFt: 5.5
    });

    draw2D();
    if (typeof refreshCameraStudioUI === 'function') refreshCameraStudioUI();
    if (typeof showToast === 'function') showToast(`Added ${cam.name} to 2D walkthrough path`, 'success');
}

function setSelectedAssetUniformScale(val) {
    const sel = (state.selectedObj && state.selectedObj.item) || window.selected3DItem;
    if (!sel) return;
    const newScale = Math.max(0.25, Math.min(4.0, parseFloat(val) || 1.0));
    const oldScale = sel._scaleMult || 1.0;
    const factor = newScale / oldScale;
    saveHistory();
    if (sel.x1 !== undefined && sel.x2 !== undefined) {
        const cx = (sel.x1 + sel.x2) / 2, cy = (sel.y1 + sel.y2) / 2;
        sel.x1 = Math.round(cx + (sel.x1 - cx) * factor);
        sel.y1 = Math.round(cy + (sel.y1 - cy) * factor);
        sel.x2 = Math.round(cx + (sel.x2 - cx) * factor);
        sel.y2 = Math.round(cy + (sel.y2 - cy) * factor);
    }
    const libDef = (sel.libraryId && Array.isArray(window.VASTU_ASSET_LIBRARY)) ? window.VASTU_ASSET_LIBRARY.find(x => x.id === sel.libraryId) : null;
    const catDef = (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[sel.type]) ? FURNITURE_CATALOG[sel.type] : null;
    const curD = sel.depthFt || (libDef && libDef.depthFt) || (catDef && catDef.depthFt) || 2.5;
    const curH = sel.heightFt || (libDef && libDef.heightFt) || (catDef && catDef.heightFt) || 3.0;
    sel.depthFt = Math.max(0.3, +(curD * factor).toFixed(2));
    sel.heightFt = Math.max(0.2, +(curH * factor).toFixed(2));
    sel._scaleMult = newScale;
    updatePhotoshopInspector();
    triggerActiveRenderers();
}

function setSelectedAssetDimension(axis, val) {
    const sel = (state.selectedObj && state.selectedObj.item) || window.selected3DItem;
    if (!sel) return;
    const num = Math.max(0.25, Math.min(50, parseFloat(val) || 1.0));
    saveHistory();
    const ppf = state.pixelsPerFoot || 15;
    if (axis === 'w' && sel.x1 !== undefined && sel.x2 !== undefined) {
        const cx = (sel.x1 + sel.x2) / 2, cy = (sel.y1 + sel.y2) / 2;
        const ang = Math.atan2(sel.y2 - sel.y1, sel.x2 - sel.x1);
        const halfPx = (num * ppf) * 0.5;
        sel.x1 = Math.round(cx - Math.cos(ang) * halfPx);
        sel.y1 = Math.round(cy - Math.sin(ang) * halfPx);
        sel.x2 = Math.round(cx + Math.cos(ang) * halfPx);
        sel.y2 = Math.round(cy + Math.sin(ang) * halfPx);
    } else if (axis === 'd') {
        sel.depthFt = num;
    } else if (axis === 'h') {
        sel.heightFt = num;
    }
    updatePhotoshopInspector();
    triggerActiveRenderers();
}

function updateLockedModelsBadge() {
    const btn = document.getElementById('btn-unlock-models');
    const cntEl = document.getElementById('locked-models-count');
    if (!btn || !cntEl) return;
    const allItems = [
        ...(state.assets || []),
        ...(state.mepAssets || []),
        ...(state.outerWalls || []),
        ...(state.partitions || []),
        ...(state.rooms || [])
    ];
    const count = allItems.filter(it => it && it.locked).length;
    cntEl.textContent = String(count);
    btn.classList.toggle('hidden', count === 0);
}

function toggleSelectedObjectLock() {
    const sel = (state.selectedObj && state.selectedObj.item) || window.selected3DItem;
    if (!sel) return;
    if (typeof saveHistory === 'function') saveHistory();
    sel.locked = !sel.locked;
    if (sel.locked) {
        if (typeof deselectObject === 'function') deselectObject();
        if (typeof deselect3DObject === 'function') deselect3DObject();
    }
    updateLockedModelsBadge();
    if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') {
        showToast(sel.locked ? 'Model locked — it will no longer be detected by clicks. Use "Unlock" in top bar to unlock.' : 'Model unlocked', 'info');
    }
}

function unlockAllLockedModels() {
    const lists = [state.assets, state.mepAssets, state.outerWalls, state.partitions, state.rooms];
    let unlocked = 0;
    lists.forEach(list => {
        if (!Array.isArray(list)) return;
        list.forEach(it => {
            if (it && it.locked) {
                it.locked = false;
                unlocked++;
            }
        });
    });
    updateLockedModelsBadge();
    if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') showToast(`Unlocked ${unlocked} locked model(s)`, 'success');
}

function setKitchenUpperCabinetProp(prop, val) {
    const sel = (state.selectedObj && state.selectedObj.item && state.selectedObj.item.type === 'asset_slab')
        ? state.selectedObj.item
        : ((window.selected3DItem && window.selected3DItem.type === 'asset_slab')
            ? window.selected3DItem
            : (state.assets || []).find(a => a && a.type === 'asset_slab'));
    if (!sel) {
        if (typeof showToast === 'function') showToast('Place or select a Kitchen Counter slab first.', 'warning');
        return;
    }
    if (typeof saveHistory === 'function') saveHistory();
    if (prop === 'hasUpperCabinets' || prop === 'hasChimneyHood') {
        sel[prop] = Boolean(val);
    } else if (prop === 'upperCabStyle') {
        sel[prop] = String(val || 'solid');
    } else {
        sel[prop] = parseFloat(val) || 2.5;
    }
    updatePhotoshopInspector();
    if (typeof generate3D === 'function') generate3D(true);
    if (typeof saveStateData === 'function') saveStateData();
}

// Global Exports
window.setKitchenUpperCabinetProp = setKitchenUpperCabinetProp;
window.updateLockedModelsBadge = updateLockedModelsBadge;
window.toggleSelectedObjectLock = toggleSelectedObjectLock;
window.unlockAllLockedModels = unlockAllLockedModels;
window.setSelectedAssetUniformScale = setSelectedAssetUniformScale;
window.setSelectedAssetDimension = setSelectedAssetDimension;
window.drawCameraPath2D = drawCameraPath2D;
window.addCameraWaypointFrom2D = addCameraWaypointFrom2D;
window.setStairPartMaterial = setStairPartMaterial;
window.initBlueprintCanvas = initBlueprintCanvas;
window.resizeCanvas = resizeCanvas;
window.changeZoom = changeZoom;
window.resetZoom = resetZoom;
window.draw2D = draw2D;
window.deselectObject = deselectObject;
window.copySelected2D = copySelected2D;
window.pasteClipboard2D = pasteClipboard2D;
window.rotateSelected2D = rotateSelected2D;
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


