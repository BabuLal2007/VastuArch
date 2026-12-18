/**
 * ============================================================================
 * app.js - Application Initialization, UI Controller & Global Event Listeners
 * ============================================================================
 */

const totalSteps = 6;

function updateUI() {
    for (let i = 1; i <= totalSteps; i++) {
        const stepEl = document.getElementById(`step-${i}`);
        if (stepEl) stepEl.classList.remove('active');

        const navBtn = document.getElementById(`nav-step-${i}`);
        if (navBtn) {
            if (i === state.step) {
                navBtn.className = "nav-btn w-12 h-12 flex items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-500/30 scale-105 transition-all duration-200 cursor-pointer active";
            } else {
                navBtn.className = "nav-btn w-12 h-12 flex items-center justify-center rounded-xl text-gray-500 hover:bg-blue-50 hover:text-blue-600 transition-all duration-200 cursor-pointer";
                navBtn.classList.remove('active');
            }
        }
    }
    const currentStepEl = document.getElementById(`step-${state.step}`);
    if (currentStepEl) currentStepEl.classList.add('active');

    const stepIndicator = document.getElementById('step-indicator');
    if (stepIndicator) stepIndicator.innerText = `Step ${state.step}/${totalSteps}`;

    const btnPrev = document.getElementById('btn-prev');
    if (btnPrev) btnPrev.style.display = state.step > 1 ? 'block' : 'none';

    const btnNext = document.getElementById('btn-next');
    if (btnNext) {
        btnNext.classList.remove('w-full');
        if (state.step === totalSteps) {
            btnNext.style.display = 'none';
        } else {
            btnNext.style.display = 'block';
            btnNext.innerHTML = `Next Step <i class="fa-solid fa-arrow-right ml-1"></i>`;
        }
        if (state.step === 1) btnNext.classList.add('w-full');
    }

    const btnDownload = document.getElementById('btn-download');
    if (state.step === 6) {
        if (typeof switchView === 'function') switchView('3d');
        if (btnDownload) btnDownload.style.display = 'none';
    } else {
        if (typeof switchView === 'function') switchView('2d');
        if (btnDownload) btnDownload.style.display = 'flex';
    }

    if (state.step === 2 && !['wall', 'door', 'window', 'edit', 'measure'].includes(state.drawMode)) {
        setDrawMode('edit');
    } else if (state.step === 3 && !['wall', 'offset', 'balcony_wall', 'door', 'window', 'room', 'edit', 'measure'].includes(state.drawMode)) {
        setDrawMode('wall');
    } else if (state.step === 4 && !['asset_slab', 'asset_stair', 'asset_pillar', 'asset_void', 'edit', 'measure'].includes(state.drawMode)) {
        setDrawMode('asset_slab');
    } else if (state.step === 5 && !(state.drawMode && (state.drawMode.startsWith('furn_') || ['edit', 'measure'].includes(state.drawMode)))) {
        setDrawMode('furn_bed');
    }

    if (typeof deselectObject === 'function') deselectObject();
    if (typeof resetCanvasDrawingState === 'function') resetCanvasDrawingState();
    saveStateData();
    if (state.step <= 2 && typeof calculateBoundary === 'function') calculateBoundary();
    if (state.step === 1 && state.plotType === 'polygon' && typeof renderPolygonEdgeInputs === 'function') {
        renderPolygonEdgeInputs();
    }
    if (state.step === 5 && typeof renderFurnitureCatalog === 'function') {
        renderFurnitureCatalog();
    }
    renderFloorButtons();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
    if (typeof updateCostEstimator === 'function') updateCostEstimator();
    if (typeof updateMaterialUI === 'function') updateMaterialUI();
}

function saveStateData() {
    const clampPlotFt = (val, fallback) => {
        const n = parseFloat(val);
        if (!Number.isFinite(n) || n <= 0) return fallback;
        return Math.max(5, Math.min(500, n));
    };
    const plotW = document.getElementById('plot-width');
    const plotL = document.getElementById('plot-length');
    if (plotW) state.dimensions.w = clampPlotFt(plotW.value, 30);
    if (plotL) state.dimensions.l = clampPlotFt(plotL.value, 50);

    const tiltF = document.getElementById('tilt-front');
    const tiltB = document.getElementById('tilt-back');
    const tiltL = document.getElementById('tilt-left');
    const tiltR = document.getElementById('tilt-right');
    if (tiltF) state.tiltDimensions.front = clampPlotFt(tiltF.value, 30);
    if (tiltB) state.tiltDimensions.back = clampPlotFt(tiltB.value, 32);
    if (tiltL) state.tiltDimensions.left = clampPlotFt(tiltL.value, 50);
    if (tiltR) state.tiltDimensions.right = clampPlotFt(tiltR.value, 52);

    const roadF = document.getElementById('road-front');
    const roadB = document.getElementById('road-back');
    const roadL = document.getElementById('road-left');
    const roadR = document.getElementById('road-right');
    if (roadF) state.roads.front = roadF.checked;
    if (roadB) state.roads.back = roadB.checked;
    if (roadL) state.roads.left = roadL.checked;
    if (roadR) state.roads.right = roadR.checked;

    const doorDir = document.getElementById('door-direction');
    if (doorDir) state.door = doorDir.value;

    const obEnable = document.getElementById('outer-boundary-enable');
    if (obEnable) {
        if (!state.outerBoundary) state.outerBoundary = { enabled: false, sides: { front: true, back: true, left: true, right: true }, heightFt: 5.0 };
        state.outerBoundary.enabled = !!obEnable.checked;
        state.outerBoundary.sides = {
            front: !!(document.getElementById('ob-side-front')?.checked ?? true),
            back: !!(document.getElementById('ob-side-back')?.checked ?? true),
            left: !!(document.getElementById('ob-side-left')?.checked ?? true),
            right: !!(document.getElementById('ob-side-right')?.checked ?? true)
        };
        const obH = document.getElementById('outer-boundary-height');
        if (obH) state.outerBoundary.heightFt = Math.max(4, Math.min(8, parseFloat(obH.value) || 5.0));
    }

    if (typeof updateCostEstimator === 'function') updateCostEstimator();
    if (typeof scheduleAutoSave === 'function') scheduleAutoSave();
}

function nextStep() {
    if (state.step < totalSteps) {
        state.step++;
        updateUI();
    }
}

function prevStep() {
    if (state.step > 1) {
        state.step--;
        updateUI();
    }
}

function goToStep(stepNumber) {
    if (stepNumber >= 1 && stepNumber <= 6) {
        state.step = stepNumber;
        updateUI();
    }
}

// ----------------------------------------------------------------------------
// Multi-Floor Management System
// ----------------------------------------------------------------------------
function renderFloorButtons() {
    const container = document.getElementById('floor-buttons-list');
    if (!container || !state.floors) return;

    container.innerHTML = state.floors.map((floor, idx) => {
        const isActive = idx === state.currentFloorIndex;
        const btnClass = isActive ?
            "bg-blue-600 text-white font-bold shadow-sm px-2.5 py-1 rounded text-xs transition cursor-pointer" :
            "text-gray-600 hover:text-blue-600 font-medium text-xs px-2.5 py-1 rounded transition cursor-pointer";
        return `<button onclick="switchFloor(${idx})" class="${btnClass}">${floor.name}</button>`;
    }).join('');
}

function switchFloor(index) {
    if (index >= 0 && index < state.floors.length) {
        state.currentFloorIndex = index;
        if (typeof resetCanvasDrawingState === 'function') resetCanvasDrawingState();
        renderFloorButtons();
        if (typeof renderChajjaList === 'function') renderChajjaList();
        if (typeof deselectObject === 'function') deselectObject();
        if (typeof updateVastuList === 'function') updateVastuList();
        const mepLabel = document.getElementById('mep-active-floor-label');
        if (mepLabel && state.floors[index]) mepLabel.textContent = `${state.floors[index].name} Floor`;
        if (typeof syncFloorAndRoofUI === 'function') syncFloorAndRoofUI();
        if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
        else if (typeof draw2D === 'function') draw2D();
        if (typeof updateCostEstimator === 'function') updateCostEstimator();
    }
}

function addNewFloor() {
    const floorNames = ['Ground', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
    const nextIndex = state.floors.length;
    const nextName = floorNames[nextIndex] || `Floor ${nextIndex}`;

    // Get fresh, intact perimeter outer walls for the new floor
    // This guarantees strict floor isolation: doors/windows on other floors do not bleed in
    const cleanWalls = (typeof getCleanOuterWalls === 'function') ? getCleanOuterWalls(nextIndex) : [];

    state.floors.push({
        name: nextName,
        outerWalls: JSON.parse(JSON.stringify(cleanWalls)),
        partitions: [],
        rooms: [],
        assets: [],
        chajjas: [],
        measurements: [],
        mepAssets: [],
        history: []
    });

    switchFloor(nextIndex);
    if (typeof updateCostEstimator === 'function') updateCostEstimator();
    if (typeof scheduleAutoSave === 'function') scheduleAutoSave();
}

function removeCurrentFloor() {
    if (!state.floors || state.floors.length <= 1) {
        if (typeof showToast === 'function') showToast("Cannot delete the Ground floor. At least one floor is required.", 'warning');
        return;
    }

    const floorToDelete = state.floors[state.currentFloorIndex];
    const confirmMsg = `Are you sure you want to delete "${floorToDelete.name}" floor? All partitions and furniture on this floor will be removed.`;
    if (!confirm(confirmMsg)) return;

    // Delete currently selected floor
    state.floors.splice(state.currentFloorIndex, 1);

    // Re-index remaining floors
    const floorNames = ['Ground', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
    state.floors.forEach((f, idx) => {
        f.name = floorNames[idx] || `Floor ${idx}`;
    });

    // Automatically switch back to the Ground floor (index 0)
    state.currentFloorIndex = 0;

    if (typeof resetCanvasDrawingState === 'function') resetCanvasDrawingState();
    renderFloorButtons();
    if (typeof renderChajjaList === 'function') renderChajjaList();
    if (typeof deselectObject === 'function') deselectObject();
    if (typeof updateVastuList === 'function') updateVastuList();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
    if (typeof updateCostEstimator === 'function') updateCostEstimator();
    updateUI();
}

function setDrawMode(mode) {
    state.drawMode = mode;
    const btnEdit = document.getElementById('btn-edit');
    const btnMeasure = document.getElementById('btn-measure');
    const measureBar = document.getElementById('measure-actions-bar');
    const canvasCont = document.getElementById('canvas-container');

    // 1. Strict Canvas State Reset: Reset any in-progress drawing, ruler, or drag preview coordinates
    if (typeof resetCanvasDrawingState === 'function') {
        resetCanvasDrawingState();
    }

    // 2. Selection Management
    if (mode === 'edit') {
        if (canvasCont) canvasCont.style.cursor = 'default';
        // If a measurement line was selected, deselect it so it doesn't block editing
        if (state.selectedObj && (state.selectedObj.list === state.measurements || (state.selectedObj.item && state.selectedObj.item.distFt !== undefined))) {
            if (typeof deselectObject === 'function') deselectObject();
        }
    } else {
        if (typeof deselectObject === 'function') deselectObject();
        const overlay = document.getElementById('edit-overlay');
        if (overlay) overlay.classList.add('hidden');
    }

    // 3. Top Toolbar Buttons (Edit & Measure)
    if (btnEdit) {
        if (mode === 'edit') {
            btnEdit.classList.remove('bg-white');
            btnEdit.classList.add('bg-indigo-100', 'ring-2', 'ring-indigo-400', 'active');
        } else {
            btnEdit.classList.remove('bg-indigo-100', 'ring-2', 'ring-indigo-400', 'active');
            btnEdit.classList.add('bg-white');
        }
    }

    if (btnMeasure) {
        if (mode === 'measure') {
            btnMeasure.classList.remove('bg-white');
            btnMeasure.classList.add('bg-pink-100', 'ring-2', 'ring-pink-400', 'active');
        } else {
            btnMeasure.classList.remove('bg-pink-100', 'ring-2', 'ring-pink-400', 'active');
            btnMeasure.classList.add('bg-white');
        }
    }
    if (measureBar) measureBar.classList.toggle('hidden', mode !== 'measure');

    // 4. Step 3 Tools (Walls, Offset, Balcony, Door, Window, Room)
    const step3Buttons = ['wall', 'offset', 'balcony_wall', 'door', 'window', 'room'];
    step3Buttons.forEach(btn => {
        const el = document.getElementById(`mode-${btn}`);
        if (el) {
            el.className = btn === mode ?
                "flex-1 py-1 bg-white shadow-sm rounded text-xs font-bold text-blue-600 border border-gray-200 active" :
                "flex-1 py-1 text-xs font-medium text-gray-600 hover:text-blue-600";
        }
    });

    const offsetSel = document.getElementById('offset-selector');
    const offsetBar = document.getElementById('offset-actions-bar');
    const balconySel = document.getElementById('balcony-selector');
    const roomSel = document.getElementById('room-selector');
    const doorSel = document.getElementById('door-selector');
    const windowSel = document.getElementById('window-selector');
    if (offsetSel) offsetSel.classList.toggle('hidden', mode !== 'offset');
    if (offsetBar) offsetBar.classList.toggle('hidden', mode !== 'offset');
    if (balconySel) balconySel.classList.toggle('hidden', mode !== 'balcony_wall');
    if (roomSel) roomSel.classList.toggle('hidden', mode !== 'room');
    if (doorSel) doorSel.classList.toggle('hidden', mode !== 'door');
    if (windowSel) windowSel.classList.toggle('hidden', mode !== 'window');

    if (typeof updatePhotoshopToolOptions === 'function') {
        updatePhotoshopToolOptions(mode);
    }

    // 5. Step 4 Tools (Slab, Stair, Pillar)
    const slabEl = document.getElementById('mode-asset_slab');
    if (slabEl) {
        slabEl.className = mode === 'asset_slab' ?
            "py-2 bg-slate-200 border-2 border-slate-400 rounded-md text-sm font-bold flex flex-col items-center justify-center text-slate-800 active" :
            "py-2 bg-gray-100 hover:bg-gray-200 border-2 border-transparent rounded-md text-sm font-medium flex flex-col items-center justify-center text-slate-600";
    }

    const stairEl = document.getElementById('mode-asset_stair');
    if (stairEl) {
        stairEl.className = mode === 'asset_stair' ?
            "py-2 bg-amber-100 border-2 border-amber-400 rounded-md text-sm font-bold flex flex-col items-center justify-center text-amber-900 active" :
            "py-2 bg-gray-100 hover:bg-gray-200 border-2 border-transparent rounded-md text-sm font-medium flex flex-col items-center justify-center text-amber-700";
    }

    const pillarEl = document.getElementById('mode-asset_pillar');
    if (pillarEl) {
        pillarEl.className = mode === 'asset_pillar' ?
            "py-2 bg-indigo-100 border-2 border-indigo-400 rounded-md text-xs font-bold flex flex-col items-center justify-center text-indigo-900 active" :
            "py-2 bg-gray-100 hover:bg-gray-200 border-2 border-transparent rounded-md text-xs font-medium flex flex-col items-center justify-center text-slate-800";
    }
    const liftEl = document.getElementById('mode-asset_lift');
    if (liftEl) {
        liftEl.className = mode === 'asset_lift' ?
            "py-2 bg-cyan-100 border-2 border-cyan-400 rounded-md text-xs font-bold flex flex-col items-center justify-center text-cyan-900 active" :
            "py-2 bg-gray-100 hover:bg-gray-200 border-2 border-transparent rounded-md text-xs font-medium flex flex-col items-center justify-center text-cyan-800";
    }

    const voidEl = document.getElementById('mode-asset_void');
    if (voidEl) {
        voidEl.className = mode === 'asset_void' ?
            "py-2 bg-teal-100 border-2 border-teal-500 rounded-md text-xs font-bold flex flex-col items-center justify-center text-teal-900 active" :
            "py-2 bg-gray-100 hover:bg-gray-200 border-2 border-transparent rounded-md text-xs font-medium flex flex-col items-center justify-center text-teal-800";
    }

    const roofEl = document.getElementById('mode-asset_roof');
    if (roofEl) {
        roofEl.className = mode === 'asset_roof' ?
            "py-2 bg-indigo-100 border-2 border-indigo-500 rounded-md text-xs font-bold flex flex-col items-center justify-center text-indigo-900 col-span-2 active" :
            "py-2 bg-gray-100 hover:bg-gray-200 border-2 border-transparent rounded-md text-xs font-medium flex flex-col items-center justify-center text-indigo-800 col-span-2";
    }

    const stairSel = document.getElementById('stair-selector');
    const slabSel = document.getElementById('slab-selector');
    const pillarSel = document.getElementById('pillar-selector');
    const voidSel = document.getElementById('void-selector');
    const roofSel = document.getElementById('roof-selector');
    const baseSlabSel = document.getElementById('base-slab-selector');
    if (stairSel) stairSel.classList.toggle('hidden', mode !== 'asset_stair');
    if (slabSel) slabSel.classList.toggle('hidden', mode !== 'asset_slab' && mode !== 'slab_sink' && mode !== 'slab_hob');
    if (pillarSel) pillarSel.classList.toggle('hidden', mode !== 'asset_pillar');
    if (voidSel) voidSel.classList.toggle('hidden', mode !== 'asset_void');
    if (roofSel) roofSel.classList.toggle('hidden', mode !== 'asset_roof');
    if (baseSlabSel) baseSlabSel.classList.toggle('hidden', mode !== 'asset_base_slab');

    // 6. Step 5 Tools (Furniture)
    const furnTypes = ['furn_bed', 'furn_almira', 'furn_sofa', 'furn_dining', 'furn_car'];
    furnTypes.forEach(type => {
        const el = document.getElementById(`mode-${type}`);
        if (el) {
            if (type === mode) el.classList.add('bg-blue-100', 'border-blue-400', 'active');
            else el.classList.remove('bg-blue-100', 'border-blue-400', 'active');
        }
    });
    const bedSel = document.getElementById('furn-bed-selector');
    const almiraSel = document.getElementById('furn-almira-selector');
    const sofaSel = document.getElementById('furn-sofa-selector');
    const diningSel = document.getElementById('furn-dining-selector');
    const carSel = document.getElementById('furn-car-selector');
    if (bedSel) bedSel.classList.toggle('hidden', mode !== 'furn_bed');
    if (almiraSel) almiraSel.classList.toggle('hidden', mode !== 'furn_almira');
    if (sofaSel) sofaSel.classList.toggle('hidden', mode !== 'furn_sofa');
    if (diningSel) diningSel.classList.toggle('hidden', mode !== 'furn_dining');
    if (carSel) carSel.classList.toggle('hidden', mode !== 'furn_car');
    document.querySelectorAll('.furn-catalog-btn').forEach(btn => {
        const isAct = btn.dataset.furnId === mode;
        btn.classList.toggle('ring-2', isAct);
        btn.classList.toggle('ring-indigo-500', isAct);
        btn.classList.toggle('bg-indigo-50', isAct);
        btn.classList.toggle('border-indigo-400', isAct);
    });

    // 7. MEP Tool Buttons
    document.querySelectorAll('.mep-tool-btn').forEach(btn => {
        const id = btn.id || '';
        if (id.endsWith(mode)) {
            btn.classList.add('ring-2', 'ring-teal-500', 'border-teal-500', 'bg-teal-50/70', 'active');
            btn.classList.remove('border-gray-200', 'bg-white');
        } else {
            btn.classList.remove('ring-2', 'ring-teal-500', 'border-teal-500', 'bg-teal-50/70', 'active');
            btn.classList.add('border-gray-200', 'bg-white');
        }
    });

    if (mode && mode.startsWith('mep_')) {
        if (!state.showMepLayer && typeof toggleMepLayer === 'function') {
            toggleMepLayer(true);
        }
    }

    // 8. Cursor and Active Renderers
    if (canvasCont) {
        canvasCont.style.cursor = mode === 'edit' ? 'default' : (mode === 'room' ? 'pointer' : 'crosshair');
    }
    if (typeof triggerActiveRenderers === 'function') {
        triggerActiveRenderers();
    } else if (typeof draw2D === 'function') {
        draw2D();
    }
}

// ----------------------------------------------------------------------------
// Bootstrap Application
// ----------------------------------------------------------------------------
let isAppInitialized = false;
let inputDebounceTimer = null;

function debouncedRun(fn, delay = 60) {
    if (inputDebounceTimer) clearTimeout(inputDebounceTimer);
    inputDebounceTimer = setTimeout(fn, delay);
}

window.onload = function () {
    if (isAppInitialized) return;
    isAppInitialized = true;

    document.querySelectorAll('input, select').forEach(input => {
        input.addEventListener('change', () => {
            saveStateData();
            if (state.step <= 2 && typeof calculateBoundary === 'function') calculateBoundary();
            if (typeof triggerActiveRenderers === 'function') {
                triggerActiveRenderers();
            } else {
                if (state.step !== 6 && typeof draw2D === 'function') draw2D();
                if (state.step === 6 && typeof generate3D === 'function') generate3D();
            }
            if (typeof updateCostEstimator === 'function') updateCostEstimator();
        });
    });

    ['plot-width', 'plot-length', 'tilt-front', 'tilt-back', 'tilt-left', 'tilt-right', 'custom-cost-rate',
     'compound-setback-front', 'compound-setback-back', 'compound-setback-left', 'compound-setback-right', 'compound-wall-height'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', () => {
                debouncedRun(() => {
                    if (id === 'custom-cost-rate') {
                        if (typeof onCustomRateInput === 'function') onCustomRateInput();
                    } else {
                        saveStateData();
                        if (state.step <= 2 && typeof calculateBoundary === 'function') calculateBoundary();
                        if (id.startsWith('compound-')) {
                            if (typeof updateCompoundSettings === 'function') updateCompoundSettings();
                        } else {
                            if (typeof triggerActiveRenderers === 'function') {
                                triggerActiveRenderers();
                            } else {
                                if (typeof draw2D === 'function') draw2D();
                            }
                            if (typeof updateCostEstimator === 'function') updateCostEstimator();
                        }
                    }
                });
            });
        }
    });

    try { if (typeof calculateBoundary === 'function') calculateBoundary(); } catch (e) { console.error('Error calculating boundary:', e); }
    try { if (typeof resizeCanvas === 'function') resizeCanvas(); } catch (e) { console.error('Error resizing canvas:', e); }
    try { if (typeof initElevationView === 'function') initElevationView(); } catch (e) { console.error('Error initializing elevation view:', e); }
    try { if (typeof init3D === 'function') init3D(); } catch (e) { console.error('Error initializing 3D view:', e); }
    try { renderFloorButtons(); } catch (e) { console.error('Error rendering floor buttons:', e); }
    try { if (typeof renderFurnitureCatalog === 'function') renderFurnitureCatalog(); } catch (e) { console.error('Error rendering furniture catalog:', e); }
    try { if (typeof renderChajjaList === 'function') renderChajjaList(); } catch (e) { console.error('Error rendering chajjas:', e); }
    try { updateUI(); } catch (e) { console.error('Error updating UI:', e); }
    try { if (typeof updateCostEstimator === 'function') updateCostEstimator(); } catch (e) { console.error('Error updating cost estimator:', e); }
    try { if (typeof renderHomeProjects === 'function') renderHomeProjects(); } catch (e) { console.error('Error rendering home projects:', e); }
    try {
        const savedTheme = localStorage.getItem('vastuArcTheme') === 'dark' ? 'dark' : 'light';
        applyAppTheme(savedTheme);
    } catch (e) { applyAppTheme('light'); }
};

function applyAppTheme(mode) {
    const isDark = (mode === 'dark');
    if (document.documentElement) document.documentElement.classList.toggle('dark-theme', isDark);
    if (document.body) document.body.classList.toggle('dark-theme', isDark);
    try { localStorage.setItem('vastuArcTheme', isDark ? 'dark' : 'light'); } catch (e) {}

    ['home-theme-toggle', 'workspace-theme-toggle'].forEach(id => {
        const btn = document.getElementById(id);
        if (!btn) return;
        btn.innerHTML = isDark
            ? '<i class="fa-solid fa-sun text-amber-400"></i><span>Light</span>'
            : '<i class="fa-solid fa-moon text-indigo-600"></i><span>Dark</span>';
    });
}

function toggleAppTheme() {
    const isCurrentlyDark = document.documentElement && document.documentElement.classList.contains('dark-theme');
    applyAppTheme(isCurrentlyDark ? 'light' : 'dark');
}

window.applyAppTheme = applyAppTheme;
window.toggleAppTheme = toggleAppTheme;

function openArchitecturalStandardsModal() {
    const modal = document.getElementById('standards-modal-backdrop');
    if (modal) modal.classList.remove('hidden');
}

function closeArchitecturalStandardsModal() {
    const modal = document.getElementById('standards-modal-backdrop');
    if (modal) modal.classList.add('hidden');
}

// Global Exports
window.totalSteps = totalSteps;
window.updateUI = updateUI;
window.saveStateData = saveStateData;
window.nextStep = nextStep;
window.prevStep = prevStep;
window.goToStep = goToStep;
window.renderFloorButtons = renderFloorButtons;
function setCurrentFloorHeight(val) {
    const h = Math.max(7, Math.min(25, parseFloat(val) || 11));
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    if (typeof saveHistory === 'function') saveHistory();
    if (curFloor) curFloor.wallHeightFt = h;
    if (state.currentFloorIndex === 0) state.wallHeightFt = h;
    const inp = document.getElementById('floor-height-input');
    if (inp) inp.value = h;
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof generate3D === 'function') generate3D();
    if (typeof showToast === 'function') showToast(`Floor height set to ${h} ft`, 'success');
}

function updateManualRoofSetting(prop, val) {
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    if (!curFloor) return;
    if (typeof saveHistory === 'function') saveHistory();
    curFloor[prop] = (prop === 'roofStyle') ? String(val || 'flat') : (parseFloat(val) || 0);
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof generate3D === 'function') generate3D();
}

function syncFloorAndRoofUI() {
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const hInp = document.getElementById('floor-height-input');
    if (hInp) hInp.value = (curFloor && curFloor.wallHeightFt) || state.wallHeightFt || 11;
}

window.setCurrentFloorHeight = setCurrentFloorHeight;
window.updateManualRoofSetting = updateManualRoofSetting;
window.syncFloorAndRoofUI = syncFloorAndRoofUI;
window.switchFloor = switchFloor;
window.addNewFloor = addNewFloor;
window.removeCurrentFloor = removeCurrentFloor;
window.setDrawMode = setDrawMode;
window.openArchitecturalStandardsModal = openArchitecturalStandardsModal;
window.closeArchitecturalStandardsModal = closeArchitecturalStandardsModal;

// Global Vastu Arc Transition / Heavy-Operation Preloader
window._vastuLoaderTimer = null;
window.showVastuLoader = function (label) {
    const el = document.getElementById('vastu-action-preloader');
    const txt = document.getElementById('vastu-loader-text');
    if (txt) txt.textContent = label || 'Loading Vastu Arc...';
    if (el) {
        el.classList.add('active');
        el.setAttribute('aria-hidden', 'false');
    }
};
window.hideVastuLoader = function () {
    const el = document.getElementById('vastu-action-preloader');
    if (el) {
        el.classList.remove('active');
        el.setAttribute('aria-hidden', 'true');
    }
};
window.runWithVastuLoader = function (label, fn) {
    if (typeof fn !== 'function') return Promise.resolve();
    window.showVastuLoader(label);
    return new Promise((resolve) => {
        requestAnimationFrame(() => {
            setTimeout(async () => {
                try {
                    const res = await fn();
                    resolve(res);
                } catch (err) {
                    console.error('[VastuLoader] Operation error:', err);
                    resolve(null);
                } finally {
                    requestAnimationFrame(() => window.hideVastuLoader());
                }
            }, 24);
        });
    });
};

document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = (e.key || '').toLowerCase();
        if (key === 'z' && !e.shiftKey) {
            e.preventDefault();
            if (typeof undoPartition === 'function') undoPartition();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
            e.preventDefault();
            if (typeof redoPartition === 'function') redoPartition();
        }
    }
});
