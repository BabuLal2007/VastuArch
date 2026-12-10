/**
 * ============================================================================
 * step3_walls.js - Step 3: Walls, Partitions, Doors, Windows, Balcony & Vastu
 * ============================================================================
 */

function toggleDimensions() {
    const dimToggle = document.getElementById('dimensions-toggle');
    if (dimToggle) state.showDimensions = dimToggle.checked;
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
}

function toggleVastu() {
    const vastuToggle = document.getElementById('vastu-toggle');
    if (vastuToggle) state.showVastu = vastuToggle.checked;
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
}

function changeSelectedBalconyHeight(h) {
    if (!state.selectedObj || !state.selectedObj.item) return;
    const item = state.selectedObj.item;
    if (item.type === 'balcony_wall' || item.wallType === 'balcony') {
        if (typeof saveHistory === 'function') saveHistory();
        item.heightFt = parseFloat(h) || 3;
        const badge = document.getElementById('balcony-height-badge');
        if (badge) badge.innerText = item.heightFt + ' ft';
        if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
        else {
            if (typeof draw2D === 'function') draw2D();
            if (typeof generate3D === 'function') generate3D();
        }
    }
}

// ----------------------------------------------------------------------------
// Advanced Offset Tool Controls (Update 6)
// ----------------------------------------------------------------------------
function setOffsetPreset(inches) {
    if (!state.offsetSettings) state.offsetSettings = { distanceInches: 4.5 };
    state.offsetSettings.distanceInches = parseFloat(inches);
    const badge = document.getElementById('offset-distance-badge');
    const barBadge = document.getElementById('offset-bar-badge');
    const customIn = document.getElementById('offset-custom-input');
    const label = inches >= 12 ? `${(inches / 12).toFixed(1)} ft` : `${inches} Inches`;
    if (badge) badge.innerText = label;
    if (barBadge) barBadge.innerText = label;
    if (customIn) customIn.value = inches;
    if (typeof draw2D === 'function') draw2D();
}

function setOffsetCustom(val) {
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
        setOffsetPreset(num);
    }
}

// ----------------------------------------------------------------------------
// CAD Angle Snapping & Ortho Guide Controls (Update 5)
// ----------------------------------------------------------------------------
function toggleAngleSnap(enabled) {
    if (!state.angleSnap) state.angleSnap = { enabled: true, angles: [15, 30, 45, 90] };
    state.angleSnap.enabled = !!enabled;
    if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') {
        showToast(state.angleSnap.enabled ? 'CAD Angle Snapping (15°/30°/45°/90°) Enabled' : 'Angle Snapping Disabled', 'info');
    }
}

// ----------------------------------------------------------------------------
// Parametric Room Input Handler (Update 10)
// ----------------------------------------------------------------------------
function applyParametricRoomInputs() {
    const wInput = document.getElementById('edit-room-width');
    const lInput = document.getElementById('edit-room-length');
    if (!wInput || !lInput) return;

    const targetW = parseFloat(wInput.value);
    const targetL = parseFloat(lInput.value);
    if (isNaN(targetW) || isNaN(targetL) || targetW <= 0 || targetL <= 0) {
        if (typeof showToast === 'function') showToast('Please enter valid room dimensions in feet.', 'error');
        return;
    }

    if (typeof applyParametricRoomDimensions === 'function') {
        applyParametricRoomDimensions(targetW, targetL);
    }
}

// Global Exports
window.toggleDimensions = toggleDimensions;
window.toggleVastu = toggleVastu;
window.changeSelectedBalconyHeight = changeSelectedBalconyHeight;
window.setOffsetPreset = setOffsetPreset;
window.setOffsetCustom = setOffsetCustom;
window.toggleAngleSnap = toggleAngleSnap;
window.applyParametricRoomInputs = applyParametricRoomInputs;
