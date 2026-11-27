/**
 * ============================================================================
 * step1_plot.js - Step 1: Plot Dimensions & Geometry Configuration
 * ============================================================================
 */

/**
 * ============================================================================
 * step1_plot.js - Step 1: Plot Dimensions & Geometry Configuration
 * ============================================================================
 */

function setPlotType(type) {
    state.plotType = type;
    const btnProper = document.getElementById('btn-proper');
    const btnTilt = document.getElementById('btn-tilt');
    const btnPolygon = document.getElementById('btn-polygon');
    const properInputs = document.getElementById('proper-inputs');
    const tiltInputs = document.getElementById('tilt-inputs');
    const polygonInputs = document.getElementById('polygon-inputs');

    const activeClass = "flex-1 py-2 border-2 border-blue-500 bg-blue-50 text-blue-700 rounded-md font-medium transition cursor-pointer text-xs";
    const inactiveClass = "flex-1 py-2 border-2 border-gray-200 bg-gray-50 text-gray-500 rounded-md font-medium transition cursor-pointer text-xs";

    if (btnProper) btnProper.className = type === 'proper' ? activeClass : inactiveClass;
    if (btnTilt) btnTilt.className = type === 'tilt' ? activeClass : inactiveClass;
    if (btnPolygon) btnPolygon.className = type === 'polygon' ? activeClass : inactiveClass;

    if (properInputs) properInputs.classList.toggle('hidden', type !== 'proper');
    if (tiltInputs) tiltInputs.classList.toggle('hidden', type !== 'tilt');
    if (polygonInputs) polygonInputs.classList.toggle('hidden', type !== 'polygon');

    if (type === 'polygon') {
        if (!state.polygonVertices || state.polygonVertices.length < 3) {
            if (typeof initPolygonPreset === 'function') initPolygonPreset('l_shape');
        } else {
            calculateBoundary();
        }
        renderPolygonEdgeInputs();
    } else {
        calculateBoundary();
    }

    if (typeof updateUI === 'function') updateUI();
}

/**
 * Dynamically renders individual wall length inputs and angles for polygon plots.
 */
function renderPolygonEdgeInputs() {
    const listEl = document.getElementById('polygon-edge-inputs-list');
    const badgeEl = document.getElementById('polygon-vertex-count-badge');
    if (!state.polygonVertices || state.polygonVertices.length < 3) return;

    const pts = state.polygonVertices;
    const n = pts.length;
    if (badgeEl) badgeEl.innerText = `${n} Corners`;

    if (!listEl) return;
    listEl.innerHTML = pts.map((p1, i) => {
        const p2 = pts[(i + 1) % n];
        const distFt = (Math.hypot(p2.x - p1.x, p2.y - p1.y) / (state.pixelsPerFoot || 15)).toFixed(1);
        const interiorAngle = (typeof getPolygonInteriorAngle === 'function') ? getPolygonInteriorAngle(pts, i) : 90;

        return `
            <div class="flex items-center justify-between bg-white border border-gray-200 rounded p-1.5 text-xs shadow-2xs">
                <div class="flex items-center gap-1.5">
                    <span class="w-5 h-5 rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center text-[10px] shrink-0">W${i + 1}</span>
                    <span class="text-gray-500 text-[10px]">C${i + 1}→C${((i + 1) % n) + 1}</span>
                    <span class="px-1 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">∠ ${interiorAngle}°</span>
                </div>
                <div class="flex items-center gap-1">
                    <input type="number" step="0.5" min="2" max="200" value="${distFt}" onchange="setPolygonEdgeLength(${i}, this.value); renderPolygonEdgeInputs();" class="w-14 border border-gray-300 rounded px-1 py-0.5 text-right font-bold text-gray-800 outline-none focus:border-blue-500">
                    <span class="text-gray-400 text-[10px]">ft</span>
                    <button type="button" onclick="deletePolygonVertex(${i}); renderPolygonEdgeInputs();" class="text-red-400 hover:text-red-600 p-0.5 rounded ml-1 transition" title="Delete Corner ${i + 1}">
                        <i class="fa-solid fa-xmark text-xs"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// Global Export
window.setPlotType = setPlotType;
window.renderPolygonEdgeInputs = renderPolygonEdgeInputs;
