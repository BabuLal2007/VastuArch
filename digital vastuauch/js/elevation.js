/**
 * ============================================================================
 * elevation.js - Architectural 2D Elevation & Cross-Section View Generator
 * ============================================================================
 */

const elevationState = {
    tab: 'front', // 'front' | 'back' | 'left' | 'right' | 'section'
    zoom: 1.0,
    panX: 0,
    panY: 0,
    isPanning: false,
    startX: 0,
    startY: 0
};

let isElevationInitialized = false;

/**
 * Initializes the elevation view canvas and binds mouse pan/zoom listeners.
 */
function initElevationView() {
    if (isElevationInitialized) return;
    const canvas = document.getElementById('elevation-canvas');
    const wrapper = document.getElementById('elevation-canvas-wrapper');
    if (!canvas || !wrapper) return;
    isElevationInitialized = true;

    // Mouse drag-pan
    wrapper.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return; // Left click only
        elevationState.isPanning = true;
        elevationState.startX = e.clientX - elevationState.panX;
        elevationState.startY = e.clientY - elevationState.panY;
        wrapper.style.cursor = 'grabbing';
    });

    window.addEventListener('mousemove', (e) => {
        if (!elevationState.isPanning) return;
        elevationState.panX = e.clientX - elevationState.startX;
        elevationState.panY = e.clientY - elevationState.startY;
        renderActiveElevation();
    });

    window.addEventListener('mouseup', () => {
        if (elevationState.isPanning) {
            elevationState.isPanning = false;
            wrapper.style.cursor = 'grab';
        }
    });

    // Mouse wheel zoom
    wrapper.addEventListener('wheel', (e) => {
        e.preventDefault();
        const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
        const newZoom = Math.min(3.5, Math.max(0.4, elevationState.zoom * zoomFactor));

        // Zoom relative to center
        const rect = canvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        elevationState.panX = mouseX - (mouseX - elevationState.panX) * (newZoom / elevationState.zoom);
        elevationState.panY = mouseY - (mouseY - elevationState.panY) * (newZoom / elevationState.zoom);
        elevationState.zoom = newZoom;

        renderActiveElevation();
    }, { passive: false });

    window.addEventListener('resize', () => {
        const elevCont = document.getElementById('elevation-container');
        if (elevCont && elevCont.style.display !== 'none') {
            renderActiveElevation();
        }
    });
}

/**
 * Resets pan and zoom to default auto-fit view.
 */
function resetElevationView() {
    elevationState.panX = 0;
    elevationState.panY = 0;
    elevationState.zoom = 1.0;
    renderActiveElevation();
}

/**
 * Switches the active elevation sub-tab: 'front', 'back', 'left', 'right', 'section'.
 */
function switchElevationTab(tab) {
    elevationState.tab = tab;

    // Update sub-tab styling
    ['front', 'back', 'left', 'right', 'section'].forEach(t => {
        const btn = document.getElementById(`elev-tab-${t}`);
        if (btn) {
            if (t === tab) {
                btn.className = "px-3 py-1.5 text-xs font-bold rounded-lg transition-all bg-indigo-600 text-white shadow-xs flex items-center gap-1.5 cursor-pointer";
            } else if (t === 'section') {
                btn.className = "px-3 py-1.5 text-xs font-bold rounded-lg transition-all text-purple-700 hover:text-purple-900 hover:bg-purple-50 flex items-center gap-1.5 cursor-pointer";
            } else {
                btn.className = "px-3 py-1.5 text-xs font-bold rounded-lg transition-all text-gray-600 hover:text-gray-900 hover:bg-white/60 flex items-center gap-1.5 cursor-pointer";
            }
        }
    });

    renderActiveElevation();
}

let renderElevationRAF = null;

/**
 * Debounced Primary rendering pipeline for the active 2D architectural elevation or cross-section.
 */
function renderActiveElevation(targetCtx = null, targetWidth = null, targetHeight = null) {
    if (targetCtx) {
        executeRenderElevation(targetCtx, targetWidth, targetHeight);
        return;
    }

    const elevCont = document.getElementById('elevation-container');
    if (elevCont && elevCont.style.display === 'none') return;

    if (renderElevationRAF) return;
    renderElevationRAF = requestAnimationFrame(() => {
        renderElevationRAF = null;
        executeRenderElevation(null, null, null);
    });
}

function executeRenderElevation(targetCtx = null, targetWidth = null, targetHeight = null) {
    const canvas = document.getElementById('elevation-canvas');
    const wrapper = document.getElementById('elevation-canvas-wrapper');
    if (!canvas && !targetCtx) return;

    let ctx = targetCtx;
    let cw = targetWidth;
    let ch = targetHeight;

    if (!targetCtx) {
        if (!wrapper) return;
        cw = wrapper.clientWidth || 1000;
        ch = wrapper.clientHeight || 700;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = cw * dpr;
        canvas.height = ch * dpr;
        ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
    }

    // Clean background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);

    // Architectural subtle blueprint grid
    ctx.save();
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    const gridStep = 25;
    for (let x = 0; x < cw; x += gridStep) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ch); ctx.stroke();
    }
    for (let y = 0; y < ch; y += gridStep) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke();
    }
    ctx.restore();

    // Dimensional Parameters derived from actual building geometry
    const ppf = (typeof state !== 'undefined' && state.pixelsPerFoot) ? state.pixelsPerFoot : 15;
    const bounds = getElevationBounds(ppf);
    const wFt = Math.max(1, (bounds.maxX - bounds.minX) / ppf);
    const lFt = Math.max(1, (bounds.maxY - bounds.minY) / ppf);
    const numFloors = Math.max(1, state.floors ? state.floors.length : 1);

    const plinthFt = Math.max(0, (typeof state !== 'undefined' && state.plinthHeightFt !== undefined) ? Number(state.plinthHeightFt) : 0);
    const floorHtFt = (typeof state !== 'undefined' && Number(state.wallHeightFt) > 0) ? Number(state.wallHeightFt) : 11.0;
    const slabThickFt = 0.75; // 9-inch solid concrete slab
    const parapetFt = 3.0;

    const isSideView = (elevationState.tab === 'left' || elevationState.tab === 'right');
    const facadeWidthFt = isSideView ? lFt : wFt;
    const totalHeightFt = plinthFt + (numFloors * floorHtFt) + parapetFt;

    // View Transformation & Scale
    let scaleBase = Math.min((cw * 0.44) / facadeWidthFt, (ch * 0.54) / totalHeightFt);
    let scale = scaleBase * (targetCtx ? 1.0 : elevationState.zoom);

    let cx = targetCtx ? (cw * 0.40) : (cw * 0.40 + elevationState.panX);
    let gy = targetCtx ? (ch * 0.74) : (ch * 0.74 + elevationState.panY);

    const bLeftX = cx - (facadeWidthFt / 2) * scale;
    const bRightX = cx + (facadeWidthFt / 2) * scale;
    const plinthY = gy - (plinthFt * scale);

    // 0. Soft Architectural Sky Backdrop
    const skyGrad = ctx.createLinearGradient(0, 0, 0, gy);
    skyGrad.addColorStop(0, 'rgba(186, 230, 253, 0.36)');
    skyGrad.addColorStop(0.65, 'rgba(241, 245, 249, 0.22)');
    skyGrad.addColorStop(1, 'rgba(248, 250, 252, 0.05)');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, cw, gy);

    // 1. Ground Baseline & Soil Earth Hatching
    drawGroundAndEarth(ctx, gy, cw, scale);

    // 2. Plinth Foundation Beam (Stone Base)
    drawPlinthFoundation(ctx, bLeftX, bRightX, plinthY, gy, scale);

    // 3. Render Elevation Facade OR Cross-Section A-A
    if (elevationState.tab === 'section') {
        drawCrossSectionView(ctx, bLeftX, bRightX, plinthY, gy, facadeWidthFt, numFloors, floorHtFt, slabThickFt, parapetFt, scale);
    } else {
        drawFacadeElevation(ctx, bLeftX, bRightX, plinthY, facadeWidthFt, numFloors, floorHtFt, slabThickFt, parapetFt, scale, elevationState.tab, bounds, ppf);
    }

    // 4. Vertical Dimension Strings & Level Datum Flags
    drawDimensionsAndDatums(ctx, bLeftX, bRightX, gy, plinthY, numFloors, floorHtFt, slabThickFt, parapetFt, totalHeightFt, scale);

    // 5. Formal Architectural Title Block
    drawTitleBlock(ctx, cw, ch, elevationState.tab, wFt, lFt, numFloors, totalHeightFt);
}

/**
 * Draws the ground level baseline and geological soil earth hatch.
 */
function drawGroundAndEarth(ctx, gy, cw, scale) {
    ctx.save();
    // Heavy Natural Ground Line
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(cw, gy);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Standard CAD Earth Hatch (Groups of 3 diagonal lines with dots)
    const hatchH = 35;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    for (let x = 10; x < cw - 20; x += 30) {
        for (let i = 0; i < 3; i++) {
            const hx = x + i * 5;
            ctx.beginPath();
            ctx.moveTo(hx, gy + 3);
            ctx.lineTo(hx + 12, gy + hatchH);
            ctx.stroke();
        }
        // Soil compact dots
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(x + 18, gy + 15, 1.2, 0, Math.PI * 2);
        ctx.arc(x + 8, gy + 26, 1.2, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

/**
 * Draws the elevated plinth foundation with chamfered ashlar stone texture.
 */
function drawPlinthFoundation(ctx, bLeftX, bRightX, plinthY, gy, scale) {
    ctx.save();
    const plinthOffset = 0.3 * scale;
    const px1 = bLeftX - plinthOffset;
    const px2 = bRightX + plinthOffset;
    const ph = gy - plinthY;

    // Plinth stone block fill
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(px1, plinthY, px2 - px1, ph);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.strokeRect(px1, plinthY, px2 - px1, ph);

    // Horizontal plinth drip moulding groove
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px1, plinthY + ph * 0.5);
    ctx.lineTo(px2, plinthY + ph * 0.5);
    ctx.stroke();

    // Chamfered stone blocks
    const blockStep = 4 * scale;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    for (let bx = px1 + blockStep; bx < px2; bx += blockStep) {
        ctx.beginPath();
        ctx.moveTo(bx, plinthY);
        ctx.lineTo(bx, gy);
        ctx.stroke();
    }
    ctx.restore();
}

/**
 * Computes the bounding box of the actual building footprint in canvas pixels.
 */
function getElevationBounds(ppf) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const expand = (x, y) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
    };

    if (typeof state !== 'undefined') {
        if (Array.isArray(state.boundaryPolygon) && state.boundaryPolygon.length >= 3) {
            state.boundaryPolygon.forEach(p => expand(p.x, p.y));
        }
        (state.floors || []).forEach(fl => {
            (fl.outerWalls || []).forEach(w => {
                expand(w.x1, w.y1);
                expand(w.x2, w.y2);
            });
        });
    }

    if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) {
        const w = ((typeof state !== 'undefined' && state.dimensions && state.dimensions.w) || 30) * ppf;
        const l = ((typeof state !== 'undefined' && state.dimensions && state.dimensions.l) || 50) * ppf;
        return { minX: -w / 2, maxX: w / 2, minY: -l / 2, maxY: l / 2 };
    }
    return { minX, maxX, minY, maxY };
}

/**
 * Projects a 2D plan point (px, py) onto the active elevation plane (uFt, depthFt).
 */
function projectPointToFacade(px, py, side, bounds, ppf) {
    if (side === 'front') {
        return { uFt: (px - bounds.minX) / ppf, depthFt: (bounds.maxY - py) / ppf };
    } else if (side === 'back') {
        return { uFt: (bounds.maxX - px) / ppf, depthFt: (py - bounds.minY) / ppf };
    } else if (side === 'left') {
        return { uFt: (py - bounds.minY) / ppf, depthFt: (px - bounds.minX) / ppf };
    } else { // 'right'
        return { uFt: (bounds.maxY - py) / ppf, depthFt: (bounds.maxX - px) / ppf };
    }
}

/**
 * Resolves a wall/floor material hex color from MATERIAL_CATALOG.
 */
function getElevationMaterialColor(matId, fallback = '#fafaf9') {
    if (matId && typeof MATERIAL_CATALOG !== 'undefined' && MATERIAL_CATALOG[matId]) {
        return MATERIAL_CATALOG[matId].colorHex || fallback;
    }
    return fallback;
}

/**
 * Draws the external architectural facade for Front, Back, Left, or Right elevations
 * using the actual placed outer walls, doors, windows, balcony walls, and materials.
 */
function drawFacadeElevation(ctx, bLeftX, bRightX, plinthY, facadeWidthFt, numFloors, floorHtFt, slabThickFt, parapetFt, scale, side, bounds, ppf) {
    const widthPx = bRightX - bLeftX;
    let firstFloorFrontDoorCenterX = null;
    const floorSpans = [];

    for (let f = 0; f < numFloors; f++) {
        const floorObj = (state.floors && state.floors[f]) ? state.floors[f] : null;
        const fWallFt = (floorObj && Number(floorObj.wallHeightFt) > 0) ? Number(floorObj.wallHeightFt) : floorHtFt;
        const floorBaseY = plinthY - (f * floorHtFt) * scale;
        const floorCeilY = floorBaseY - (fWallFt * scale);

        // Collect actual outer walls & balcony walls on this floor
        const rawSegments = [];
        if (floorObj && Array.isArray(floorObj.outerWalls)) {
            floorObj.outerWalls.forEach(w => { if (w) rawSegments.push(w); });
        }
        if (floorObj && Array.isArray(floorObj.partitions)) {
            floorObj.partitions.forEach(w => {
                if (w && w.type === 'balcony_wall') rawSegments.push(w);
            });
        }

        let spanLeft = bLeftX, spanRight = bRightX;
        if (rawSegments.length === 0) {
            if (f === 0) {
                ctx.save();
                ctx.fillStyle = '#fafaf9';
                ctx.fillRect(bLeftX, floorCeilY, widthPx, fWallFt * scale);
                ctx.strokeStyle = '#334155';
                ctx.lineWidth = 2;
                ctx.strokeRect(bLeftX, floorCeilY, widthPx, fWallFt * scale);
                ctx.restore();
            } else {
                floorSpans.push(null);
                continue;
            }
        } else {
            // Project segments onto the facade plane and sort back-to-front (painter's algorithm)
            const projected = [];
            let roofUMin = Infinity, roofUMax = -Infinity;
            rawSegments.forEach(w => {
                if (!Number.isFinite(w.x1) || !Number.isFinite(w.y1) || !Number.isFinite(w.x2) || !Number.isFinite(w.y2)) return;
                const p1 = projectPointToFacade(w.x1, w.y1, side, bounds, ppf);
                const p2 = projectPointToFacade(w.x2, w.y2, side, bounds, ppf);
                const uMin = Math.min(p1.uFt, p2.uFt);
                const uMax = Math.max(p1.uFt, p2.uFt);
                if (uMax - uMin < 0.08) return; // Skip edge-on perpendicular walls
                projected.push({
                    wall: w,
                    uMin,
                    uMax,
                    avgDepth: (p1.depthFt + p2.depthFt) / 2
                });
                if (!w.isOuterBoundary && w.type !== 'balcony_wall') {
                    if (uMin < roofUMin) roofUMin = uMin;
                    if (uMax > roofUMax) roofUMax = uMax;
                }
            });

            if (Number.isFinite(roofUMin) && Number.isFinite(roofUMax) && roofUMax > roofUMin) {
                spanLeft = bLeftX + roofUMin * scale;
                spanRight = bLeftX + roofUMax * scale;
            } else if (projected.length > 0) {
                spanLeft = bLeftX + Math.min(...projected.map(p => p.uMin)) * scale;
                spanRight = bLeftX + Math.max(...projected.map(p => p.uMax)) * scale;
            }

            projected.sort((a, b) => b.avgDepth - a.avgDepth);

            projected.forEach(seg => {
                const w = seg.wall;
                const sx = bLeftX + seg.uMin * scale;
                const sw = (seg.uMax - seg.uMin) * scale;
                const wallColor = getElevationMaterialColor(w.customMaterial, '#fafaf9');

                if (w.type === 'door') {
                    const isGate = (w.subType && w.subType.startsWith('steel_gate_')) || w.isOuterBoundary;
                    const dH = isGate
                        ? Math.max(4, Math.min(6, Number(w.gateHeightFt) || Number(state.outerBoundary && state.outerBoundary.gateHeightFt) || 5)) * scale
                        : Math.min(7.0, fWallFt) * scale;
                    const dy = floorBaseY - dH;
                    if (!isGate && fWallFt > 7.0) {
                        const headerH = (fWallFt - 7.0) * scale;
                        ctx.save();
                        ctx.fillStyle = wallColor;
                        ctx.fillRect(sx, floorCeilY, sw, headerH);
                        ctx.restore();
                    }
                    drawElevationDoor(ctx, sx, dy, sw, dH, scale, w.subType || 'single');
                    if (f === 0 && side === 'front' && seg.avgDepth < 1.5 && firstFloorFrontDoorCenterX === null) {
                        firstFloorFrontDoorCenterX = sx + sw / 2;
                    }
                } else if (w.type === 'window') {
                    const sillFt = 3.0;
                    const winFt = 4.0;
                    const lintelFt = sillFt + winFt;
                    const sillH = sillFt * scale;
                    const winH = winFt * scale;
                    const winY = floorBaseY - lintelFt * scale;

                    ctx.save();
                    ctx.fillStyle = wallColor;
                    ctx.fillRect(sx, floorBaseY - sillH, sw, sillH);
                    if (fWallFt > lintelFt) {
                        ctx.fillRect(sx, floorCeilY, sw, (fWallFt - lintelFt) * scale);
                    }
                    ctx.restore();

                    drawElevationWindow(ctx, sx, winY, sw, winH, floorBaseY - sillH, scale);
                } else if (w.type === 'balcony_wall') {
                    const bH = (w.heightFt || 3.0) * scale;
                    const by = floorBaseY - bH;
                    ctx.save();
                    ctx.fillStyle = wallColor === '#fafaf9' ? '#f1f5f9' : wallColor;
                    ctx.fillRect(sx, by, sw, bH);
                    ctx.strokeStyle = '#334155';
                    ctx.lineWidth = 1.8;
                    ctx.strokeRect(sx, by, sw, bH);
                    ctx.fillStyle = '#475569';
                    ctx.fillRect(sx - 0.08 * scale, by - 0.15 * scale, sw + 0.16 * scale, 0.15 * scale);
                    ctx.restore();
                } else {
                    const wH = (w.heightFt || fWallFt) * scale;
                    const wBaseY = floorBaseY - (w.baseElevationFt || 0) * scale;
                    const wTopY = wBaseY - wH;

                    ctx.save();
                    const wGrad = ctx.createLinearGradient(sx, wTopY, sx, wBaseY);
                    wGrad.addColorStop(0, wallColor);
                    wGrad.addColorStop(1, '#e2e8f0');
                    ctx.fillStyle = wallColor === '#fafaf9' ? wGrad : wallColor;
                    ctx.fillRect(sx, wTopY, sw, wH);
                    ctx.strokeStyle = '#334155';
                    ctx.lineWidth = 1.8;
                    ctx.strokeRect(sx, wTopY, sw, wH);

                    // Subtle horizontal plaster/ashlar reveal lines
                    ctx.strokeStyle = 'rgba(100, 116, 139, 0.14)';
                    ctx.lineWidth = 0.8;
                    const grooveStep = 2.5 * scale;
                    for (let gy = wTopY + grooveStep; gy < wBaseY; gy += grooveStep) {
                        ctx.beginPath();
                        ctx.moveTo(sx, gy);
                        ctx.lineTo(sx + sw, gy);
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            });
        }

        floorSpans.push({ left: spanLeft, right: spanRight, ceilY: floorCeilY, hasRoof: !(floorObj && floorObj.hasRoof === false) });

        // 3. Exterior Chajjas / Cantilever Overhangs on this floor
        if (floorObj && floorObj.chajjas && floorObj.chajjas.length > 0) {
            floorObj.chajjas.forEach(ch => {
                if (ch.side === side || (!ch.side && side === 'front')) {
                    const extPx = (ch.depth || 3.0) * scale;
                    const chH = 0.3 * scale;
                    const chY = (ch.level === 'roof') ? floorCeilY : (floorBaseY - 7.0 * scale);
                    const chW = spanRight - spanLeft;

                    ctx.save();
                    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
                    ctx.fillRect(spanLeft - extPx * 0.25, chY, chW + extPx * 0.5, 0.35 * scale);
                    ctx.fillStyle = '#e2e8f0';
                    ctx.fillRect(spanLeft - extPx * 0.3, chY - chH, chW + extPx * 0.6, chH);
                    ctx.strokeStyle = '#475569';
                    ctx.lineWidth = 1.5;
                    ctx.strokeRect(spanLeft - extPx * 0.3, chY - chH, chW + extPx * 0.6, chH);
                    ctx.fillStyle = '#64748b';
                    ctx.fillRect(spanLeft - extPx * 0.3, chY - 0.08 * scale, chW + extPx * 0.6, 0.08 * scale);
                    ctx.restore();
                }
            });
        }

        // 4. Floor Intermediate Slabs (only across the actual floor span)
        if (f > 0) {
            const slabY = floorBaseY;
            const slabH = slabThickFt * scale;
            const prevSpan = floorSpans[f - 1] || { left: spanLeft, right: spanRight };
            const sL = Math.min(spanLeft, prevSpan.left);
            const sR = Math.max(spanRight, prevSpan.right);
            ctx.save();
            ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
            ctx.fillRect(sL - 0.15 * scale, slabY, (sR - sL) + 0.3 * scale, 0.32 * scale);
            ctx.fillStyle = '#cbd5e1';
            ctx.fillRect(sL - 0.15 * scale, slabY - slabH, (sR - sL) + 0.3 * scale, slabH);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 2;
            ctx.strokeRect(sL - 0.15 * scale, slabY - slabH, (sR - sL) + 0.3 * scale, slabH);
            ctx.restore();
        }
    }

    // 5. Top Roof Slab & Parapet (drawn strictly over the top roofed span, never floating over empty air)
    let topIdx = floorSpans.length - 1;
    while (topIdx > 0 && (!floorSpans[topIdx] || !floorSpans[topIdx].hasRoof)) topIdx--;
    const topSpan = floorSpans[topIdx] || { left: bLeftX, right: bRightX, ceilY: plinthY - (numFloors * floorHtFt) * scale };
    const topLeft = topSpan.left;
    const topRight = topSpan.right;
    const topWidth = Math.max(10, topRight - topLeft);
    const roofSlabY = topSpan.ceilY;
    const roofSlabH = slabThickFt * scale;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.fillRect(topLeft - 0.35 * scale, roofSlabY, topWidth + 0.7 * scale, 0.35 * scale);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(topLeft - 0.35 * scale, roofSlabY - roofSlabH, topWidth + 0.7 * scale, roofSlabH);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(topLeft - 0.35 * scale, roofSlabY - roofSlabH, topWidth + 0.7 * scale, roofSlabH);
    ctx.restore();

    // 6. Parapet / Barandi Terrace Wall (3.0 ft) over top roof span
    const parapetY = roofSlabY - roofSlabH - (parapetFt * scale);
    ctx.save();
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(topLeft, parapetY, topWidth, (parapetFt * scale));
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(topLeft, parapetY, topWidth, (parapetFt * scale));

    const capH = 0.22 * scale;
    ctx.fillStyle = '#475569';
    ctx.fillRect(topLeft - 0.15 * scale, parapetY - capH, topWidth + 0.3 * scale, capH);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(topLeft - 0.15 * scale, parapetY - capH, topWidth + 0.3 * scale, capH);

    const scupperStep = 6 * scale;
    for (let sx = topLeft + scupperStep; sx < topRight - scupperStep * 0.5; sx += scupperStep) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(sx, parapetY + (parapetFt * scale) - 0.4 * scale, 0.4 * scale, 0.2 * scale);
    }
    ctx.restore();

    // 7. Staircase Mumty / Headroom Tower (at actual staircase location)
    let stairAsset = null;
    for (const fl of (state.floors || [])) {
        const found = (fl.assets || []).find(a => a && a.type === 'asset_stair');
        if (found) { stairAsset = found; break; }
    }
    if (stairAsset) {
        const stX = stairAsset.x !== undefined ? stairAsset.x : ((stairAsset.x1 + stairAsset.x2) / 2);
        const stY = stairAsset.y !== undefined ? stairAsset.y : ((stairAsset.y1 + stairAsset.y2) / 2);
        const stProj = Number.isFinite(stX) && Number.isFinite(stY) ? projectPointToFacade(stX, stY, side, bounds, ppf) : { uFt: facadeWidthFt * 0.25 };
        const mumtyW = Math.min(10 * scale, widthPx * 0.45);
        const mumtyH = 8.5 * scale;
        const mumtyX = Math.max(bLeftX, Math.min(bRightX - mumtyW, bLeftX + stProj.uFt * scale - mumtyW / 2));
        const mumtyY = parapetY - (mumtyH - parapetFt * scale);

        ctx.save();
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(mumtyX, mumtyY, mumtyW, mumtyH);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2;
        ctx.strokeRect(mumtyX, mumtyY, mumtyW, mumtyH);

        // Mumty top slab & coping
        ctx.fillStyle = '#475569';
        ctx.fillRect(mumtyX - 0.2 * scale, mumtyY - 0.2 * scale, mumtyW + 0.4 * scale, 0.2 * scale);

        // Mumty Terrace Door
        const mDoorW = Math.min(3.0 * scale, mumtyW * 0.4);
        const mDoorH = 6.8 * scale;
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(mumtyX + (mumtyW - mDoorW) / 2, mumtyY + mumtyH - mDoorH, mDoorW, mDoorH);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(mumtyX + (mumtyW - mDoorW) / 2, mumtyY + mumtyH - mDoorH, mDoorW, mDoorH);
        ctx.restore();
    }

    // 8. Overhead Water Tank (at actual placed tank location)
    let tankAsset = null;
    for (const fl of (state.floors || [])) {
        const found = (fl.mepAssets || []).find(m => m && m.type === 'mep_overhead_tank');
        if (found) { tankAsset = found; break; }
    }
    if (tankAsset) {
        const tProj = Number.isFinite(tankAsset.x) && Number.isFinite(tankAsset.y)
            ? projectPointToFacade(tankAsset.x, tankAsset.y, side, bounds, ppf)
            : { uFt: facadeWidthFt * 0.75 };
        const tankR = 1.6 * scale;
        const tankX = Math.max(bLeftX + tankR, Math.min(bRightX - tankR, bLeftX + tProj.uFt * scale));
        const tankBaseY = parapetY - capH;
        const legH = 1.5 * scale;
        const tankH = 3.5 * scale;

        ctx.save();
        // Steel dunnage legs
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tankX - tankR * 0.7, tankBaseY); ctx.lineTo(tankX - tankR * 0.7, tankBaseY - legH);
        ctx.moveTo(tankX + tankR * 0.7, tankBaseY); ctx.lineTo(tankX + tankR * 0.7, tankBaseY - legH);
        ctx.moveTo(tankX - tankR * 0.7, tankBaseY); ctx.lineTo(tankX + tankR * 0.7, tankBaseY - legH);
        ctx.stroke();

        // Sintex blue tank body
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(tankX - tankR, tankBaseY - legH - tankH, tankR * 2, tankH);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(tankX - tankR, tankBaseY - legH - tankH, tankR * 2, tankH);

        // Rib rings
        for (let r = 1; r < 4; r++) {
            const ry = tankBaseY - legH - (r * tankH / 4);
            ctx.beginPath(); ctx.moveTo(tankX - tankR, ry); ctx.lineTo(tankX + tankR, ry); ctx.stroke();
        }

        // Conical lid
        ctx.beginPath();
        ctx.moveTo(tankX - tankR, tankBaseY - legH - tankH);
        ctx.lineTo(tankX, tankBaseY - legH - tankH - 0.6 * scale);
        ctx.lineTo(tankX + tankR, tankBaseY - legH - tankH);
        ctx.closePath();
        ctx.fillStyle = '#1e3a8a';
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    // 9. Foreground Compound Wall & Main Gate (on Front Elevation)
    if (side === 'front' && state.compound && state.compound.enabled) {
        drawForegroundCompoundWall(ctx, bLeftX, bRightX, plinthY, scale, firstFloorFrontDoorCenterX);
    }
}

/**
 * Draws an architectural door on the elevation facade matching its actual width & subType.
 */
function drawElevationDoor(ctx, dx, dy, doorW, doorH, scale, subType = 'single') {
    ctx.save();
    if (subType && subType.startsWith('steel_gate_')) {
        // Flanking stone gate pillars with caps & warm lamps
        const pilW = Math.max(0.55 * scale, doorW * 0.065);
        const pilH = doorH + 0.5 * scale;
        const pilY = dy - 0.5 * scale;
        [dx, dx + doorW - pilW].forEach(px => {
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(px, pilY, pilW, pilH);
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(px, pilY, pilW, pilH);
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(px - 0.08 * scale, pilY - 0.18 * scale, pilW + 0.16 * scale, 0.18 * scale);
            ctx.fillStyle = '#fde68a';
            ctx.fillRect(px + pilW * 0.25, pilY - 0.5 * scale, pilW * 0.5, 0.32 * scale);
        });

        const gx = dx + pilW;
        const gw = Math.max(4, doorW - pilW * 2);
        if (subType === 'steel_gate_wood_cnc') {
            ctx.fillStyle = '#6b3e1f';
            ctx.fillRect(gx, dy + 0.1 * scale, gw * 0.56, doorH - 0.1 * scale);
            ctx.fillStyle = '#334155';
            ctx.fillRect(gx + gw * 0.56, dy + 0.1 * scale, gw * 0.44, doorH - 0.1 * scale);
            ctx.fillStyle = '#d4a454';
            ctx.beginPath();
            ctx.arc(gx + gw * 0.5, dy + doorH * 0.5, Math.min(doorH, gw) * 0.28, 0, Math.PI * 2);
            ctx.fill();
        } else if (subType === 'steel_gate_slatted') {
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(gx, dy + 0.1 * scale, gw, doorH - 0.1 * scale);
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 1.2;
            for (let sy = dy + 0.4 * scale; sy < dy + doorH - 0.2 * scale; sy += 0.45 * scale) {
                ctx.beginPath(); ctx.moveTo(gx, sy); ctx.lineTo(gx + gw, sy); ctx.stroke();
            }
        } else {
            // steel_gate_royal_gold
            ctx.fillStyle = '#26292e';
            ctx.fillRect(gx, dy + 0.1 * scale, gw, doorH - 0.1 * scale);
            ctx.strokeStyle = '#3f3f46';
            ctx.lineWidth = 1;
            const ribStep = Math.max(6, gw / 14);
            for (let rx = gx + ribStep; rx < gx + gw; rx += ribStep) {
                ctx.beginPath(); ctx.moveTo(rx, dy + 0.1 * scale); ctx.lineTo(rx, dy + doorH); ctx.stroke();
            }
            ctx.fillStyle = '#d4a454';
            ctx.fillRect(gx, dy + doorH * 0.44, gw, doorH * 0.12);
            ctx.beginPath();
            ctx.arc(gx + gw * 0.5, dy + doorH * 0.5, Math.min(doorH * 0.24, gw * 0.18), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(gx, dy + 0.1 * scale, gw, doorH - 0.1 * scale);
        ctx.restore();
        return;
    }

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(dx, dy, doorW, doorH);

    if (subType === 'sliding') {
        const paneW = (doorW - 0.16 * scale) / 2;
        for (let i = 0; i < 2; i++) {
            const px = dx + 0.08 * scale + i * paneW;
            const glassGrad = ctx.createLinearGradient(px, dy, px, dy + doorH);
            glassGrad.addColorStop(0, '#bae6fd');
            glassGrad.addColorStop(1, '#e0f2fe');
            ctx.fillStyle = glassGrad;
            ctx.fillRect(px, dy + 0.1 * scale, paneW, doorH - 0.15 * scale);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(px, dy + 0.1 * scale, paneW, doorH - 0.15 * scale);
        }
    } else if (subType === 'double' || doorW >= 4.0 * scale) {
        const leafW = (doorW - 0.2 * scale) / 2;
        [0, 1].forEach((lIdx) => {
            const lx = dx + 0.08 * scale + lIdx * (leafW + 0.04 * scale);
            ctx.fillStyle = '#92400e';
            ctx.fillRect(lx, dy + 0.08 * scale, leafW, doorH - 0.08 * scale);
            ctx.strokeStyle = '#451a03';
            ctx.lineWidth = 1;
            ctx.strokeRect(lx, dy + 0.08 * scale, leafW, doorH - 0.08 * scale);

            const pBoxH = (doorH - 1.2 * scale) / 3;
            for (let k = 0; k < 3; k++) {
                ctx.fillStyle = '#78350f';
                ctx.fillRect(lx + 0.12 * scale, dy + 0.25 * scale + k * (pBoxH + 0.2 * scale), Math.max(0.1 * scale, leafW - 0.24 * scale), pBoxH);
            }

            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.arc(lx + (lIdx === 0 ? leafW - 0.2 * scale : 0.2 * scale), dy + doorH * 0.55, 0.08 * scale, 0, Math.PI * 2);
            ctx.fill();
        });
    } else {
        const leafW = doorW - 0.16 * scale;
        const lx = dx + 0.08 * scale;
        ctx.fillStyle = '#92400e';
        ctx.fillRect(lx, dy + 0.08 * scale, leafW, doorH - 0.08 * scale);
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 1;
        ctx.strokeRect(lx, dy + 0.08 * scale, leafW, doorH - 0.08 * scale);

        const pBoxH = (doorH - 1.2 * scale) / 3;
        for (let k = 0; k < 3; k++) {
            ctx.fillStyle = '#78350f';
            ctx.fillRect(lx + 0.15 * scale, dy + 0.25 * scale + k * (pBoxH + 0.2 * scale), Math.max(0.1 * scale, leafW - 0.3 * scale), pBoxH);
        }

        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(lx + leafW - 0.22 * scale, dy + doorH * 0.55, 0.08 * scale, 0, Math.PI * 2);
        ctx.fill();
    }

    // Transom highlight stone architrave
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(dx - 0.12 * scale, dy - 0.22 * scale, doorW + 0.24 * scale, 0.22 * scale);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(dx - 0.12 * scale, dy - 0.22 * scale, doorW + 0.24 * scale, 0.22 * scale);
    ctx.restore();
}

/**
 * Draws an architectural window on the elevation facade matching its actual width.
 */
function drawElevationWindow(ctx, wx, winY, winW, winH, sillY, scale) {
    ctx.save();
    // Projecting Stone Sill Ledge
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(wx - 0.2 * scale, sillY, winW + 0.4 * scale, 0.22 * scale);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(wx - 0.2 * scale, sillY, winW + 0.4 * scale, 0.22 * scale);

    // Window Casing Frame
    ctx.fillStyle = '#334155';
    ctx.fillRect(wx, winY, winW, winH);

    // Architectural Glass Panes (Sky reflection + Glare lines)
    const paneGap = Math.min(0.15 * scale, winW * 0.06);
    const numPanes = winW >= 5.5 * scale ? 3 : 2;
    const paneW = (winW - paneGap * (numPanes + 1)) / numPanes;
    const paneH = winH - paneGap * 2;

    for (let pIdx = 0; pIdx < numPanes; pIdx++) {
        const px = wx + paneGap + pIdx * (paneW + paneGap);
        const py = winY + paneGap;

        const glassGrad = ctx.createLinearGradient(px, py, px, py + paneH);
        glassGrad.addColorStop(0, '#bae6fd');
        glassGrad.addColorStop(1, '#e0f2fe');
        ctx.fillStyle = glassGrad;
        ctx.fillRect(px, py, paneW, paneH);

        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(px, py, paneW, paneH);

        // Diagonal reflection glare lines
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px + paneW * 0.2, py + paneH * 0.8);
        ctx.lineTo(px + paneW * 0.8, py + paneH * 0.2);
        ctx.moveTo(px + paneW * 0.35, py + paneH * 0.85);
        ctx.lineTo(px + paneW * 0.85, py + paneH * 0.35);
        ctx.stroke();
    }

    // Lintel Head Stone
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(wx - 0.16 * scale, winY - 0.22 * scale, winW + 0.32 * scale, 0.22 * scale);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(wx - 0.16 * scale, winY - 0.22 * scale, winW + 0.32 * scale, 0.22 * scale);
    ctx.restore();
}

/**
 * Draws the foreground compound boundary wall, gate posts with lanterns, main gate, and car ramp.
 */
function drawForegroundCompoundWall(ctx, bLeftX, bRightX, plinthY, scale, gateAlignX = null) {
    const cSettings = state.compound || {};
    const cWallHFt = cSettings.heightFt || 5.0;
    const cWallHPx = cWallHFt * scale;

    const sLeftPx = (cSettings.setbacks && cSettings.setbacks.left !== undefined ? cSettings.setbacks.left : 3) * scale;
    const sRightPx = (cSettings.setbacks && cSettings.setbacks.right !== undefined ? cSettings.setbacks.right : 3) * scale;

    const cpLeftX = bLeftX - sLeftPx;
    const cpRightX = bRightX + sRightPx;
    const cpWidth = cpRightX - cpLeftX;
    const groundY = plinthY + (1.5 * scale);

    const gateWPx = Math.min((cSettings.gateWidthFt || 9.0) * scale, cpWidth * 0.65);
    const defaultCenter = (cpLeftX + cpRightX) / 2;
    const gateCenterX = gateAlignX !== null
        ? Math.max(cpLeftX + gateWPx / 2 + scale, Math.min(cpRightX - gateWPx / 2 - scale, gateAlignX))
        : defaultCenter;
    const gp1x = gateCenterX - gateWPx / 2;
    const gp2x = gateCenterX + gateWPx / 2;

    const wallTopY = groundY - cWallHPx;

    ctx.save();
    // 1. Masonry Wall Segments (Left & Right of gate)
    ctx.fillStyle = 'rgba(241, 245, 249, 0.95)';
    ctx.fillRect(cpLeftX, wallTopY, gp1x - cpLeftX, cWallHPx);
    ctx.fillRect(gp2x, wallTopY, cpRightX - gp2x, cWallHPx);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(cpLeftX, wallTopY, gp1x - cpLeftX, cWallHPx);
    ctx.strokeRect(gp2x, wallTopY, cpRightX - gp2x, cWallHPx);

    // Stone Coping Cap on Compound Wall
    const cCapH = 0.18 * scale;
    ctx.fillStyle = '#475569';
    ctx.fillRect(cpLeftX - 0.1 * scale, wallTopY - cCapH, (gp1x - cpLeftX) + 0.1 * scale, cCapH);
    ctx.fillRect(gp2x, wallTopY - cCapH, (cpRightX - gp2x) + 0.1 * scale, cCapH);

    // 2. Gate Posts with Lanterns
    const postWPx = 1.6 * scale;
    const postHPx = cWallHPx + 0.85 * scale;

    [gp1x, gp2x].forEach(gx => {
        const px = gx - postWPx / 2;
        const py = groundY - postHPx;

        // Pillar shaft
        ctx.fillStyle = '#334155';
        ctx.fillRect(px, py, postWPx, postHPx);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2;
        ctx.strokeRect(px, py, postWPx, postHPx);

        // Stepped capital
        ctx.fillStyle = '#475569';
        ctx.fillRect(px - 0.15 * scale, py - 0.22 * scale, postWPx + 0.3 * scale, 0.22 * scale);

        // Gate Lantern Fixture (Glowing Warm Amber)
        const lBoxW = 0.55 * scale;
        const lBoxH = 0.7 * scale;
        const lx = gx - lBoxW / 2;
        const ly = py - 0.22 * scale - lBoxH;

        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(lx, ly, lBoxW, lBoxH);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(lx, ly, lBoxW, lBoxH);

        // Lantern pyramid cap
        ctx.beginPath();
        ctx.moveTo(lx - 0.05 * scale, ly);
        ctx.lineTo(gx, ly - 0.35 * scale);
        ctx.lineTo(lx + lBoxW + 0.05 * scale, ly);
        ctx.closePath();
        ctx.fillStyle = '#1e293b';
        ctx.fill();
        ctx.stroke();
    });

    // 3. Main Gate Mesh (Sliding or Double Leaf)
    const gateStyle = cSettings.gateStyle || 'sliding';
    if (gateStyle !== 'open') {
        const gateHPx = cWallHPx * 0.92;
        const gy = groundY - gateHPx;

        ctx.fillStyle = '#1e293b'; // Dark metallic iron
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;

        if (gateStyle === 'sliding') {
            // Horizontal louvres with gold bars
            ctx.fillRect(gp1x, gy, gateWPx, gateHPx);
            ctx.strokeRect(gp1x, gy, gateWPx, gateHPx);

            // Horizontal slats
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 1;
            const slatCount = 8;
            for (let s = 1; s < slatCount; s++) {
                const sy = gy + (s * gateHPx / slatCount);
                ctx.beginPath(); ctx.moveTo(gp1x, sy); ctx.lineTo(gp2x, sy); ctx.stroke();
            }

            // 3 Vertical Polished Gold Accents
            [-0.25, 0, 0.25].forEach(k => {
                const gx = gateCenterX + k * gateWPx;
                ctx.fillStyle = '#d97706';
                ctx.fillRect(gx - 0.08 * scale, gy + 0.1 * scale, 0.16 * scale, gateHPx - 0.2 * scale);
            });

        } else {
            // Double leaf royal gate with spearhead pickets
            const halfW = gateWPx / 2;
            ctx.strokeRect(gp1x, gy, halfW, gateHPx);
            ctx.strokeRect(gateCenterX, gy, halfW, gateHPx);

            // Vertical pickets with golden finials
            const numP = 10;
            ctx.fillStyle = '#d97706';
            for (let p = 1; p < numP; p++) {
                const px = gp1x + (p * gateWPx / numP);
                ctx.strokeStyle = '#1e293b';
                ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.moveTo(px, groundY); ctx.lineTo(px, gy); ctx.stroke();

                // Gold spear
                ctx.beginPath();
                ctx.moveTo(px - 0.08 * scale, gy);
                ctx.lineTo(px, gy - 0.25 * scale);
                ctx.lineTo(px + 0.08 * scale, gy);
                ctx.closePath();
                ctx.fill();
            }
        }
    }

    // 4. Car Parking Ramp (Concrete Slope to Road)
    if (cSettings.addRamp !== false) {
        const rampHPx = 0.25 * scale;
        const rampWPx = gateWPx - 0.2 * scale;
        const rx = gateCenterX - rampWPx / 2;

        ctx.beginPath();
        ctx.moveTo(rx, groundY);
        ctx.lineTo(rx + rampWPx, groundY);
        ctx.lineTo(rx + rampWPx + 0.4 * scale, groundY + 0.4 * scale);
        ctx.lineTo(rx - 0.4 * scale, groundY + 0.4 * scale);
        ctx.closePath();
        ctx.fillStyle = '#94a3b8';
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.font = `bold ${Math.max(8, 9 * scale / 15)}px Inter, sans-serif`;
        ctx.fillStyle = '#1e293b';
        ctx.textAlign = 'center';
        ctx.fillText('CAR RAMP (SLOPE)', gateCenterX, groundY + 0.3 * scale);
    }
    ctx.restore();
}

/**
 * Draws the architectural Vertical Cross-Section (Section A-A).
 */
function drawCrossSectionView(ctx, bLeftX, bRightX, plinthY, gy, facadeWidthFt, numFloors, floorHtFt, slabThickFt, parapetFt, scale) {
    const widthPx = bRightX - bLeftX;
    const wallThickPx = 0.75 * scale; // 9-inch exterior cut wall
    const partThickPx = 0.45 * scale; // 4.5-inch interior cut wall

    // 1. Concrete Strip Foundation Footings in Earth
    ctx.save();
    const footH = 2.0 * scale;
    const footWPx = 2.2 * scale;
    [bLeftX, bLeftX + widthPx * 0.5, bRightX].forEach(fx => {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(fx - footWPx / 2, gy, footWPx, footH);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.strokeRect(fx - footWPx / 2, gy, footWPx, footH);

        // Concrete aggregate hatch
        drawConcreteHatch(ctx, fx - footWPx / 2, gy, footWPx, footH);
    });
    ctx.restore();

    // 2. Each Floor Section (Cut Slabs, Interior Partitions, Rooms & Stairs)
    for (let f = 0; f < numFloors; f++) {
        const floorBaseY = plinthY - (f * floorHtFt) * scale;
        const floorCeilY = floorBaseY - (floorHtFt * scale);
        const slabY = floorBaseY;
        const slabH = slabThickFt * scale;
        const floorObj = (state.floors && state.floors[f]) ? state.floors[f] : null;

        // Interior Space Background
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bLeftX + wallThickPx, floorCeilY, widthPx - wallThickPx * 2, floorHtFt * scale);

        // Interior Ceiling Line
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bLeftX + wallThickPx, floorCeilY);
        ctx.lineTo(bRightX - wallThickPx, floorCeilY);
        ctx.stroke();

        // Left Cut Wall & Right Cut Wall (9-inch brick cross-hatch)
        drawSectionWall(ctx, bLeftX, floorCeilY, wallThickPx, floorHtFt * scale);
        drawSectionWall(ctx, bRightX - wallThickPx, floorCeilY, wallThickPx, floorHtFt * scale);

        // Center Interior Partition Cut Wall
        const partX = bLeftX + widthPx * 0.52 - partThickPx / 2;
        drawSectionWall(ctx, partX, floorCeilY, partThickPx, floorHtFt * scale);

        // Interior Door on rear partition
        const doorW = 3.2 * scale;
        const doorH = 7.0 * scale;
        const doorX = bLeftX + widthPx * 0.28;
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(doorX, floorBaseY - doorH, doorW, doorH);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(doorX, floorBaseY - doorH, doorW, doorH);
        // Handle
        ctx.fillStyle = '#d97706';
        ctx.beginPath(); ctx.arc(doorX + doorW - 0.3 * scale, floorBaseY - 3.2 * scale, 0.08 * scale, 0, Math.PI * 2); ctx.fill();

        // Staircase Flight in Profile
        drawSectionStairs(ctx, bLeftX + widthPx * 0.6, floorBaseY, floorCeilY, scale);

        // Room Name Badges
        const leftRoomName = f === 0 ? 'LIVING / DINING' : 'MASTER BEDROOM';
        const rightRoomName = f === 0 ? 'KITCHEN' : 'GUEST BEDROOM';

        drawRoomBadge(ctx, bLeftX + widthPx * 0.26, floorBaseY - 5.5 * scale, `${leftRoomName} (11'-0" CLR)`, scale);
        drawRoomBadge(ctx, bLeftX + widthPx * 0.78, floorBaseY - 5.5 * scale, `${rightRoomName} (11'-0" CLR)`, scale);

        // Floor Solid Slab (9-inch concrete aggregate hatch)
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(bLeftX, slabY - slabH, widthPx, slabH);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2;
        ctx.strokeRect(bLeftX, slabY - slabH, widthPx, slabH);
        drawConcreteHatch(ctx, bLeftX, slabY - slabH, widthPx, slabH);
        ctx.restore();
    }

    // 3. Top Roof Slab in Section
    const roofSlabY = plinthY - (numFloors * floorHtFt) * scale;
    const roofSlabH = slabThickFt * scale;
    ctx.save();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(bLeftX - 0.3 * scale, roofSlabY - roofSlabH, widthPx + 0.6 * scale, roofSlabH);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(bLeftX - 0.3 * scale, roofSlabY - roofSlabH, widthPx + 0.6 * scale, roofSlabH);
    drawConcreteHatch(ctx, bLeftX - 0.3 * scale, roofSlabY - roofSlabH, widthPx + 0.6 * scale, roofSlabH);

    // Parapet Wall in Section
    const parapetY = roofSlabY - roofSlabH - (parapetFt * scale);
    drawSectionWall(ctx, bLeftX, parapetY, wallThickPx, parapetFt * scale);
    drawSectionWall(ctx, bRightX - wallThickPx, parapetY, wallThickPx, parapetFt * scale);

    // Coping caps
    ctx.fillStyle = '#475569';
    ctx.fillRect(bLeftX - 0.1 * scale, parapetY - 0.2 * scale, wallThickPx + 0.2 * scale, 0.2 * scale);
    ctx.fillRect(bRightX - wallThickPx - 0.1 * scale, parapetY - 0.2 * scale, wallThickPx + 0.2 * scale, 0.2 * scale);
    ctx.restore();
}

/**
 * Draws a section-cut masonry wall with 45-degree architectural hatch lines.
 */
function drawSectionWall(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    // Diagonal 45-deg brick hatch
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const step = 8;
    for (let d = -h; d < w + h; d += step) {
        const x1 = Math.max(x, x + d);
        const y1 = Math.max(y, y - d);
        const x2 = Math.min(x + w, x + d + h);
        const y2 = Math.min(y + h, y - d + h);
        if (x1 < x + w && y1 < y + h) {
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
        }
    }
    ctx.stroke();
    ctx.restore();
}

/**
 * Draws CAD concrete aggregate stipple hatch (dots + tiny triangles).
 */
function drawConcreteHatch(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.8;

    const count = Math.max(6, Math.floor((w * h) / 120));
    for (let i = 0; i < count; i++) {
        const px = x + ((i * 37) % Math.floor(w - 6)) + 3;
        const py = y + ((i * 23) % Math.floor(h - 4)) + 2;

        if (i % 3 === 0) {
            // Small concrete stone triangle
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + 2.5, py + 3);
            ctx.lineTo(px - 2.5, py + 3);
            ctx.closePath();
            ctx.stroke();
        } else {
            // Concrete sand dot
            ctx.beginPath();
            ctx.arc(px, py, 0.8, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}

/**
 * Draws a staircase flight cut in profile cross-section.
 */
function drawSectionStairs(ctx, startX, floorBaseY, floorCeilY, scale) {
    ctx.save();
    const totalRise = floorBaseY - floorCeilY;
    const numSteps = 10;
    const stepRise = totalRise / numSteps;
    const stepTread = 0.85 * scale;

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.8;
    ctx.fillStyle = '#e2e8f0';

    ctx.beginPath();
    ctx.moveTo(startX, floorBaseY);
    for (let s = 0; s < numSteps; s++) {
        const sx = startX + s * stepTread;
        const sy = floorBaseY - s * stepRise;
        ctx.lineTo(sx, sy - stepRise);
        ctx.lineTo(sx + stepTread, sy - stepRise);
    }
    // Waist slab underside
    ctx.lineTo(startX + numSteps * stepTread, floorBaseY - totalRise + 0.4 * scale);
    ctx.lineTo(startX, floorBaseY + 0.4 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Handrail (3.0 ft high)
    const railH = 3.0 * scale;
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX, floorBaseY - railH);
    ctx.lineTo(startX + numSteps * stepTread, floorBaseY - totalRise - railH);
    ctx.stroke();

    // Balusters
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    for (let b = 0; b < numSteps; b += 2) {
        const bx = startX + b * stepTread + stepTread / 2;
        const by = floorBaseY - b * stepRise - stepRise;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by - railH);
        ctx.stroke();
    }
    ctx.restore();
}

/**
 * Draws a room identification label badge inside cross-section spaces.
 */
function drawRoomBadge(ctx, x, y, text, scale) {
    ctx.save();
    ctx.font = `bold ${Math.max(9, 10 * scale / 15)}px Inter, sans-serif`;
    const tw = ctx.measureText(text).width;
    const pad = 6;

    ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.fillRect(x - tw / 2 - pad, y - 9, tw + pad * 2, 18);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - tw / 2 - pad, y - 9, tw + pad * 2, 18);

    ctx.fillStyle = '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
}

/**
 * Draws vertical dimension strings and level datum flags with architectural accuracy.
 */
function drawDimensionsAndDatums(ctx, bLeftX, bRightX, gy, plinthY, numFloors, floorHtFt, slabThickFt, parapetFt, totalHeightFt, scale) {
    ctx.save();
    const dimLeftX = bLeftX - 58;
    const tickLen = 5;

    // Helper: Draw dimension line segment with diagonal tick marks
    function drawDimSegment(y1, y2, label) {
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.2;

        // Vertical line
        ctx.beginPath();
        ctx.moveTo(dimLeftX, y1);
        ctx.lineTo(dimLeftX, y2);
        ctx.stroke();

        // 45-deg slash ticks
        ctx.beginPath();
        ctx.moveTo(dimLeftX - tickLen, y1 + tickLen); ctx.lineTo(dimLeftX + tickLen, y1 - tickLen);
        ctx.moveTo(dimLeftX - tickLen, y2 + tickLen); ctx.lineTo(dimLeftX + tickLen, y2 - tickLen);
        ctx.stroke();

        // Horizontal extension lines
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(dimLeftX - 10, y1); ctx.lineTo(bLeftX - 10, y1);
        ctx.moveTo(dimLeftX - 10, y2); ctx.lineTo(bLeftX - 10, y2);
        ctx.stroke();

        // Dimension text
        ctx.font = `bold ${Math.max(8.5, 9.5 * scale / 15)}px Inter, sans-serif`;
        ctx.fillStyle = '#0f172a';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, dimLeftX - 8, (y1 + y2) / 2);
    }

    // 1. Plinth Dimension (1'-6")
    drawDimSegment(gy, plinthY, "PLINTH 1'-6\"");

    // 2. Each Floor Heights (Sill, Lintel, Ceiling, Slab)
    for (let f = 0; f < numFloors; f++) {
        const floorBaseY = plinthY - (f * floorHtFt) * scale;
        const sillY = floorBaseY - (3.0 * scale);
        const lintelY = floorBaseY - (7.0 * scale);
        const ceilY = floorBaseY - (floorHtFt * scale);

        drawDimSegment(floorBaseY, sillY, "SILL 3'-0\"");
        drawDimSegment(sillY, lintelY, "WIN 4'-0\"");
        drawDimSegment(lintelY, ceilY, "LINTEL 4'-0\"");

        const floorName = f === 0 ? "GROUND FLR" : `FLOOR ${f + 1}`;
        // Level extension datum on right
        drawDatumMarker(ctx, bRightX, floorBaseY, `${floorName} LVL (+${(1.5 + f * floorHtFt).toFixed(1)}')`, scale);
    }

    // 3. Roof & Parapet Dimensions
    const roofSlabY = plinthY - (numFloors * floorHtFt) * scale;
    const parapetY = roofSlabY - (parapetFt * scale);

    drawDimSegment(roofSlabY, parapetY, "PARAPET 3'-0\"");

    // 4. Datum Markers on Right Margin
    drawDatumMarker(ctx, bRightX, gy, "GROUND LEVEL (±0'-0\")", scale);
    drawDatumMarker(ctx, bRightX, plinthY, "PLINTH LEVEL (+1'-6\")", scale);
    drawDatumMarker(ctx, bRightX, roofSlabY, `ROOF SLAB (+${(1.5 + numFloors * floorHtFt).toFixed(1)}')`, scale);
    drawDatumMarker(ctx, bRightX, parapetY, `T.O. PARAPET (+${totalHeightFt.toFixed(1)}')`, scale);

    // 5. Total Building Height Dimension String (Far Left, clear of SILL/WIN/LINTEL labels)
    const totalDimX = dimLeftX - 98;
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(totalDimX, gy);
    ctx.lineTo(totalDimX, parapetY);
    ctx.stroke();

    // Arrows on total height
    drawArrowHead(ctx, totalDimX, parapetY, 'up');
    drawArrowHead(ctx, totalDimX, gy, 'down');

    // Extension lines
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = '#93c5fd';
    ctx.beginPath();
    ctx.moveTo(totalDimX, parapetY); ctx.lineTo(bLeftX - 10, parapetY);
    ctx.moveTo(totalDimX, gy); ctx.lineTo(bLeftX - 10, gy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Total Height Text Badge
    ctx.save();
    ctx.translate(totalDimX - 10, (gy + parapetY) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.font = `bold ${Math.max(9, 10.5 * scale / 15)}px Inter, sans-serif`;
    ctx.fillStyle = '#1d4ed8';
    ctx.textAlign = 'center';
    ctx.fillText(`TOTAL HEIGHT: ${totalHeightFt.toFixed(1)}' (${(totalHeightFt * 0.3048).toFixed(2)} m)`, 0, 0);
    ctx.restore();

    ctx.restore();
}

/**
 * Draws an architectural Level Datum Marker with triangle flag and dashed extension line.
 */
function drawDatumMarker(ctx, bRightX, y, label, scale) {
    ctx.save();
    const datumLineEndX = bRightX + 130;

    // Dashed horizontal line extending from building
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bRightX, y);
    ctx.lineTo(datumLineEndX, y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Filled inverted datum triangle ▼
    const triSize = 6;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(datumLineEndX, y);
    ctx.lineTo(datumLineEndX + triSize, y - triSize * 1.5);
    ctx.lineTo(datumLineEndX - triSize, y - triSize * 1.5);
    ctx.closePath();
    ctx.fill();

    // Horizontal baseline under triangle
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(datumLineEndX - triSize * 1.5, y);
    ctx.lineTo(datumLineEndX + triSize * 1.5, y);
    ctx.stroke();

    // Datum Label Text
    ctx.font = `bold ${Math.max(8.5, 9.5 * scale / 15)}px Inter, sans-serif`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, datumLineEndX + 12, y);
    ctx.restore();
}

function drawArrowHead(ctx, x, y, dir) {
    ctx.save();
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    if (dir === 'up') {
        ctx.moveTo(x, y);
        ctx.lineTo(x - 3.5, y + 8);
        ctx.lineTo(x + 3.5, y + 8);
    } else {
        ctx.moveTo(x, y);
        ctx.lineTo(x - 3.5, y - 8);
        ctx.lineTo(x + 3.5, y - 8);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

/**
 * Draws the formal Architectural Title Block at the bottom right corner.
 */
function drawTitleBlock(ctx, cw, ch, tab, widthFt, depthFt, numFloors, totalHeightFt) {
    const tbW = 320;
    const tbH = 175;
    const tbX = cw - tbW - 25;
    const tbY = ch - tbH - 25;

    ctx.save();
    // Background card
    ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
    ctx.fillRect(tbX, tbY, tbW, tbH);

    // Architectural Double Border
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(tbX, tbY, tbW, tbH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(tbX + 3, tbY + 3, tbW - 6, tbH - 6);

    // Header Banner
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(tbX + 4, tbY + 4, tbW - 8, 28);

    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SMART HOME DIGITAL VASTU — CAD STUDIO', tbX + tbW / 2, tbY + 18);

    // Sheet Name Display
    let sheetName = 'FRONT ELEVATION';
    if (tab === 'back') sheetName = 'REAR ELEVATION';
    else if (tab === 'left') sheetName = 'LEFT SIDE ELEVATION';
    else if (tab === 'right') sheetName = 'RIGHT SIDE ELEVATION';
    else if (tab === 'section') sheetName = 'VERTICAL CROSS-SECTION A-A';

    ctx.font = 'bold 13px Inter, sans-serif';
    ctx.fillStyle = '#1e3a8a';
    ctx.textAlign = 'center';
    ctx.fillText(sheetName, tbX + tbW / 2, tbY + 47);

    // Divider line
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tbX + 10, tbY + 58);
    ctx.lineTo(tbX + tbW - 10, tbY + 58);
    ctx.stroke();

    // Property Information Grid
    const sqFt = widthFt * depthFt;
    const gaj = (sqFt / 9).toFixed(1);
    const totalBuiltUpSqFt = sqFt * numFloors;
    const totalBuiltUpGaj = (totalBuiltUpSqFt / 9).toFixed(1);
    const currentDate = new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const projectName = (state.clientName ? `${state.clientName}'s Residence` : 'Modern Residential Villa');

    const rows = [
        ['Project Title:', projectName],
        ['Plot Area:', `${sqFt.toLocaleString()} Sq.Ft (${gaj} Gaj)`],
        ['Total Built-up Area:', `${totalBuiltUpSqFt.toLocaleString()} Sq.Ft (${totalBuiltUpGaj} Gaj)`],
        ['Total Floors:', `${numFloors} Floors (G + ${numFloors - 1}) | Ht: ${totalHeightFt.toFixed(1)}' (${(totalHeightFt * 0.3048).toFixed(2)}m)`],
        ['Scale & Date:', `1:50 (1/4" = 1'-0") | ${currentDate} | WORKING DRAWING`]
    ];

    ctx.font = '9px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    rows.forEach((row, rIdx) => {
        const ry = tbY + 72 + rIdx * 19;
        ctx.fillStyle = '#64748b';
        ctx.font = 'bold 9px Inter, sans-serif';
        ctx.fillText(row[0], tbX + 14, ry);

        ctx.fillStyle = '#0f172a';
        ctx.font = '600 9px Inter, sans-serif';
        ctx.fillText(row[1], tbX + 125, ry);
    });

    ctx.restore();
}

/**
 * Exports high-resolution PNG elevation sheet with formal title block.
 */
function downloadElevationSheet() {
    const expWidth = 2400;
    const expHeight = 1600;

    const offCanvas = document.createElement('canvas');
    offCanvas.width = expWidth;
    offCanvas.height = expHeight;
    const offCtx = offCanvas.getContext('2d');

    // Render at high resolution
    renderActiveElevation(offCtx, expWidth, expHeight);

    const wFt = state.dimensions ? (state.dimensions.w || 30) : 30;
    const lFt = state.dimensions ? (state.dimensions.l || 50) : 50;
    const tabName = elevationState.tab.toUpperCase();

    const link = document.createElement('a');
    link.download = `Architectural_Elevation_${tabName}_${wFt}x${lFt}.png`;
    link.href = offCanvas.toDataURL('image/png');
    link.click();

    if (typeof showToast === 'function') {
        showToast(`Elevation Sheet (${tabName}) exported successfully in High Resolution!`, 'success');
    }
}

// Window global bindings
window.initElevationView = initElevationView;
window.resetElevationView = resetElevationView;
window.switchElevationTab = switchElevationTab;
window.renderActiveElevation = renderActiveElevation;
window.downloadElevationSheet = downloadElevationSheet;
