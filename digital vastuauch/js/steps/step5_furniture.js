/**
 * ============================================================================
 * step5_furniture.js - Step 5: Furniture, Decor, Materials & MEP Layer
 * ============================================================================
 */

function switchStep5Tab(tab) {
    const furnTab = document.getElementById('step5-tab-furn');
    const matTab = document.getElementById('step5-tab-mat');
    const mepTab = document.getElementById('step5-tab-mep');
    const furnPanel = document.getElementById('step5-furniture-panel');
    const matPanel = document.getElementById('step5-materials-panel');
    const mepPanel = document.getElementById('step5-mep-panel');

    const inactiveClass = "flex-1 py-1.5 text-xs font-bold rounded-lg text-gray-500 hover:text-gray-700 transition cursor-pointer flex items-center justify-center gap-1";
    const activeClassBlue = "flex-1 py-1.5 text-xs font-bold rounded-lg bg-white text-blue-700 shadow-xs transition cursor-pointer flex items-center justify-center gap-1";
    const activeClassTeal = "flex-1 py-1.5 text-xs font-bold rounded-lg bg-white text-teal-700 shadow-xs transition cursor-pointer flex items-center justify-center gap-1";

    if (furnPanel) furnPanel.classList.add('hidden');
    if (matPanel) matPanel.classList.add('hidden');
    if (mepPanel) mepPanel.classList.add('hidden');

    if (furnTab) furnTab.className = inactiveClass;
    if (matTab) matTab.className = inactiveClass;
    if (mepTab) mepTab.className = inactiveClass;

    if (tab === 'materials') {
        if (matPanel) matPanel.classList.remove('hidden');
        if (matTab) matTab.className = activeClassBlue;
    } else if (tab === 'mep') {
        if (mepPanel) mepPanel.classList.remove('hidden');
        if (mepTab) mepTab.className = activeClassTeal;
        if (!state.showMepLayer && typeof toggleMepLayer === 'function') {
            toggleMepLayer(true);
        }
    } else {
        if (furnPanel) furnPanel.classList.remove('hidden');
        if (furnTab) furnTab.className = activeClassBlue;
    }
}

function toggleMepLayer(forceState = null) {
    if (forceState !== null) {
        state.showMepLayer = !!forceState;
    } else {
        state.showMepLayer = !state.showMepLayer;
    }

    const btn = document.getElementById('btn-mep-layer');
    const palette = document.getElementById('mep-floating-palette');

    if (state.showMepLayer) {
        if (btn) {
            btn.className = "px-3.5 py-2 bg-teal-600 text-white shadow-md border-r border-teal-700 text-sm font-bold flex items-center transition cursor-pointer active";
        }
        if (palette) palette.classList.remove('hidden');
        const mepLabel = document.getElementById('mep-active-floor-label');
        if (mepLabel && state.floors && state.floors[state.currentFloorIndex]) {
            mepLabel.textContent = `${state.floors[state.currentFloorIndex].name} Floor`;
        }
        if (typeof showToast === 'function') {
            showToast('MEP Layer Enabled (Electrical, Plumbing & Sanitary Layout)', 'success');
        }
    } else {
        if (btn) {
            btn.className = "px-3.5 py-2 bg-white text-teal-700 hover:bg-teal-50 text-sm font-bold flex items-center transition border-r border-gray-200 cursor-pointer";
        }
        if (palette) palette.classList.add('hidden');
        if (state.drawMode && state.drawMode.startsWith('mep_')) {
            if (typeof setDrawMode === 'function') setDrawMode('edit');
        }
        if (state.selectedObj && state.selectedObj.item && state.selectedObj.item.type && state.selectedObj.item.type.startsWith('mep_')) {
            state.selectedObj = null;
        }
        if (Array.isArray(state.selectedObjs) && state.selectedObjs.length > 0) {
            state.selectedObjs = state.selectedObjs.filter(s => !(s && s.item && s.item.type && s.item.type.startsWith('mep_')));
        }
        if (typeof updateCanvasActionBar === 'function') updateCanvasActionBar();
        if (typeof showToast === 'function') {
            showToast('MEP Layer Hidden', 'info');
        }
    }

    if (typeof triggerActiveRenderers === 'function') {
        triggerActiveRenderers();
    } else if (typeof draw2D === 'function') {
        draw2D();
    }
}

function clearMepAssetsOnFloor() {
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    if (!curFloor) return;
    if (!curFloor.mepAssets || curFloor.mepAssets.length === 0) {
        if (typeof showToast === 'function') showToast('No MEP fixtures on this floor.', 'info');
        return;
    }
    if (confirm(`Remove all MEP fixtures on ${curFloor.name} floor?`)) {
        if (typeof saveHistory === 'function') saveHistory();
        curFloor.mepAssets = [];
        if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
        else if (typeof draw2D === 'function') draw2D();
        if (typeof showToast === 'function') showToast(`Cleared all MEP fixtures on ${curFloor.name} floor.`, 'info');
    }
}

let activeFurnitureCategory = 'All';

function setFurnitureCategory(cat) {
    activeFurnitureCategory = cat || 'All';
    document.querySelectorAll('.furn-cat-pill').forEach(btn => {
        const isAct = btn.textContent.trim().replace('&amp;', '&') === activeFurnitureCategory;
        btn.className = isAct
            ? 'furn-cat-pill px-2 py-1 rounded-md bg-indigo-600 text-white shrink-0 cursor-pointer'
            : 'furn-cat-pill px-2 py-1 rounded-md bg-white border border-gray-200 text-gray-600 hover:text-indigo-600 shrink-0 cursor-pointer';
    });
    renderFurnitureCatalog();
}

function renderFurnitureCatalog() {
    const grid = document.getElementById('furn-catalog-grid');
    const countBadge = document.getElementById('furn-catalog-count');
    if (!grid || typeof FURNITURE_CATALOG === 'undefined') return;

    const search = (document.getElementById('furn-catalog-search')?.value || '').trim().toLowerCase();
    const items = Object.values(FURNITURE_CATALOG).filter(item => {
        const matchCat = activeFurnitureCategory === 'All' || item.category === activeFurnitureCategory;
        const matchSearch = !search || item.name.toLowerCase().includes(search) || item.category.toLowerCase().includes(search);
        return matchCat && matchSearch;
    });

    if (countBadge) countBadge.textContent = `${items.length} Items`;

    if (items.length === 0) {
        grid.innerHTML = `<div class="col-span-2 text-center py-4 text-xs text-gray-400 italic">No matching furniture found</div>`;
        return;
    }

    grid.innerHTML = items.map(item => {
        const isActive = state.drawMode === item.id;
        const activeCls = isActive ? 'ring-2 ring-indigo-500 bg-indigo-50 border-indigo-400' : 'bg-white border-gray-200 hover:border-indigo-300 hover:bg-indigo-50/40';
        return `
            <button type="button" data-furn-id="${item.id}" onclick="setDrawMode('${item.id}')" class="furn-catalog-btn ${activeCls} border rounded-lg p-2 text-left transition flex items-center gap-2 cursor-pointer">
                <div class="w-7 h-7 rounded-md flex items-center justify-center shrink-0 text-xs" style="background-color: ${item.accentHex}; color: ${item.colorHex};">
                    <i class="fa-solid ${item.icon}"></i>
                </div>
                <div class="min-w-0">
                    <div class="text-[11px] font-bold text-gray-800 truncate">${item.name}</div>
                    <div class="text-[9px] text-gray-500">${item.lengthFt}' × ${item.depthFt}'</div>
                </div>
            </button>
        `;
    }).join('');
}

// Global Exports
window.switchStep5Tab = switchStep5Tab;
window.toggleMepLayer = toggleMepLayer;
window.clearMepAssetsOnFloor = clearMepAssetsOnFloor;
window.setFurnitureCategory = setFurnitureCategory;
window.renderFurnitureCatalog = renderFurnitureCatalog;
