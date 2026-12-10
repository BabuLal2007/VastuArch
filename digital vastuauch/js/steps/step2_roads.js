/**
 * ============================================================================
 * step2_roads.js - Step 2: Road Orientation, Main Door & Compound Wall
 * ============================================================================
 */

function toggleCompoundWall(enabled) {
    if (!state.compound) state.compound = {};
    state.compound.enabled = Boolean(enabled);
    if (typeof calculateBoundary === 'function') calculateBoundary(true);
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
}

function updateCompoundSettings() {
    if (!state.compound) state.compound = {};
    if (typeof saveStateData === 'function') saveStateData();
    if (typeof calculateBoundary === 'function') calculateBoundary(true);
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
}

function onCompoundRampLengthChange(val) {
    if (!state.compound) state.compound = {};
    state.compound.rampLengthFt = parseFloat(val) || 3.5;
    updateCompoundSettings();
}

function setRoadWidthFt(val) {
    const w = Math.max(10, Math.min(120, parseFloat(val) || 30));
    state.roadWidthFt = w;
    const inp = document.getElementById('road-width-input');
    if (inp) inp.value = w;
    const badge = document.getElementById('road-width-badge');
    if (badge) badge.textContent = `${w} ft`;
    if (typeof saveStateData === 'function') saveStateData();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else {
        if (typeof draw2D === 'function') draw2D();
        if (typeof generate3D === 'function') generate3D();
    }
}

function setRoadSurfaceStyle(style) {
    state.roadSurfaceStyle = style || 'asphalt';
    if (typeof saveStateData === 'function') saveStateData();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof generate3D === 'function') generate3D();
}

function toggleOuterBoundary(enabled) {
    if (!state.outerBoundary) {
        state.outerBoundary = { enabled: false, sides: { front: true, back: true, left: true, right: true }, heightFt: 5.0 };
    }
    state.outerBoundary.enabled = Boolean(enabled);
    updateOuterBoundarySettings(true);
}

function updateOuterBoundarySettings(forceRebuild = false) {
    if (!state.outerBoundary) {
        state.outerBoundary = { enabled: false, sides: { front: true, back: true, left: true, right: true }, heightFt: 5.0 };
    }
    const enChk = document.getElementById('outer-boundary-enable');
    if (enChk) state.outerBoundary.enabled = enChk.checked;

    const sf = document.getElementById('ob-side-front');
    const sb = document.getElementById('ob-side-back');
    const sl = document.getElementById('ob-side-left');
    const sr = document.getElementById('ob-side-right');
    state.outerBoundary.sides = {
        front: sf ? sf.checked : true,
        back: sb ? sb.checked : true,
        left: sl ? sl.checked : true,
        right: sr ? sr.checked : true
    };

    const hSlider = document.getElementById('outer-boundary-height');
    const h = Math.max(4, Math.min(8, parseFloat(hSlider ? hSlider.value : state.outerBoundary.heightFt) || 5));
    state.outerBoundary.heightFt = h;
    const badge = document.getElementById('outer-boundary-height-badge');
    if (badge) badge.textContent = `${h.toFixed(1)} ft`;

    if (typeof saveHistory === 'function') saveHistory();
    if (typeof calculateBoundary === 'function') calculateBoundary('reset_ground');
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else {
        if (typeof draw2D === 'function') draw2D();
        if (typeof generate3D === 'function') generate3D(true);
    }
}

function addOuterBoundaryDoor() {
    if (typeof switchFloor === 'function' && (state.currentFloorIndex || 0) !== 0) {
        switchFloor(0);
    }
    if (typeof switchView === 'function' && state.currentView !== '2d') {
        switchView('2d');
    }
    if (typeof setDrawMode === 'function') {
        setDrawMode('door');
    }
    if (typeof showToast === 'function') {
        showToast('Click on any Outer Boundary wall in 2D to place an openable entry door!', 'info');
    }
}

// Global Exports
window.addOuterBoundaryDoor = addOuterBoundaryDoor;
window.toggleOuterBoundary = toggleOuterBoundary;
window.updateOuterBoundarySettings = updateOuterBoundarySettings;
window.toggleCompoundWall = toggleCompoundWall;
window.updateCompoundSettings = updateCompoundSettings;
window.onCompoundRampLengthChange = onCompoundRampLengthChange;
window.setRoadWidthFt = setRoadWidthFt;
window.setRoadSurfaceStyle = setRoadSurfaceStyle;
