/**
 * ============================================================================
 * step2_roads.js - Step 2: Road Orientation, Main Door & Compound Wall
 * ============================================================================
 */

function toggleCompoundWall(enabled) {
    if (!state.compound) state.compound = {};
    state.compound.enabled = !!enabled;

    const container = document.getElementById('compound-settings-container');
    if (container) {
        if (enabled) container.classList.remove('hidden');
        else container.classList.add('hidden');
    }

    if (typeof saveStateData === 'function') saveStateData();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') {
        showToast(enabled ? 'Compound Wall & Entrance Gate Enabled' : 'Compound Wall Disabled', enabled ? 'success' : 'info');
    }
}

function updateCompoundSettings() {
    if (!state.compound) state.compound = {};

    const sf = document.getElementById('compound-setback-front');
    const sb = document.getElementById('compound-setback-back');
    const sl = document.getElementById('compound-setback-left');
    const sr = document.getElementById('compound-setback-right');
    if (sf || sb || sl || sr) {
        state.compound.setbacks = {
            front: sf ? parseFloat(sf.value) || 5 : 5,
            back: sb ? parseFloat(sb.value) || 3 : 3,
            left: sl ? parseFloat(sl.value) || 3 : 3,
            right: sr ? parseFloat(sr.value) || 3 : 3
        };
    }

    const hInput = document.getElementById('compound-wall-height');
    if (hInput) {
        state.compound.heightFt = parseFloat(hInput.value) || 5.0;
        const hValEl = document.getElementById('compound-height-val');
        if (hValEl) hValEl.innerText = state.compound.heightFt.toFixed(1) + ' ft';
    }

    const gateSel = document.getElementById('compound-gate-style');
    if (gateSel) {
        state.compound.gateStyle = gateSel.value || 'sliding';
    }

    const rampChk = document.getElementById('compound-ramp-enable');
    if (rampChk) {
        state.compound.carRamp = rampChk.checked;
        const rampContainer = document.getElementById('compound-ramp-length-container');
        if (rampContainer) {
            rampContainer.style.display = rampChk.checked ? 'block' : 'none';
        }
    }

    const rampLenInput = document.getElementById('compound-ramp-length');
    if (rampLenInput) {
        state.compound.rampLengthFt = parseFloat(rampLenInput.value) || 3.5;
        const rampValEl = document.getElementById('compound-ramp-length-val');
        if (rampValEl) {
            const slopeDesc = state.compound.rampLengthFt <= 2.5 ? '1:8 Steep' : state.compound.rampLengthFt <= 4.0 ? '1:12 ADA Standard' : '1:16 Gentle';
            rampValEl.innerText = `${state.compound.rampLengthFt.toFixed(1)} ft (${slopeDesc})`;
        }
    }

    if (typeof saveStateData === 'function') saveStateData();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
}

function onCompoundRampLengthChange(val) {
    if (!state.compound) state.compound = {};
    state.compound.rampLengthFt = parseFloat(val) || 3.5;
    updateCompoundSettings();
}

// Global Exports
window.toggleCompoundWall = toggleCompoundWall;
window.updateCompoundSettings = updateCompoundSettings;
window.onCompoundRampLengthChange = onCompoundRampLengthChange;
