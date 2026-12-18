/**
 * ============================================================================
 * projects.js - Home Dashboard & Multi-Project LocalStorage Persistence
 * ============================================================================
 */

const PROJECTS_STORAGE_KEY = 'smart_modeler_projects_v1';
const ACTIVE_PROJECT_ID_KEY = 'smart_modeler_active_project_v1';

function getSavedProjects() {
    try {
        const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        console.warn('Could not read saved projects:', e);
        return [];
    }
}

function setSavedProjects(list) {
    try {
        localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
        console.error('Could not save projects to localStorage:', e);
        if (typeof showToast === 'function') showToast('Storage limit reached — export .json to back up.', 'error');
    }
}

function generateProjectId() {
    return 'proj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

function resetStateForNewProject(widthFt = 30, lengthFt = 50, plotType = 'proper') {
    state.step = 1;
    state.plotType = plotType || 'proper';
    state.dimensions = { w: parseFloat(widthFt) || 30, l: parseFloat(lengthFt) || 50 };
    state.tiltDimensions = {
        front: state.dimensions.w,
        back: state.dimensions.w + 2,
        left: state.dimensions.l,
        right: state.dimensions.l + 2
    };
    state.polygonVertices = [];
    state.roads = { front: true, back: false, left: false, right: false };
    state.door = 'front';
    state.boundaryPolygon = [];
    state.floors = [
        { name: 'Ground', outerWalls: [], partitions: [], rooms: [], assets: [], chajjas: [], measurements: [], mepAssets: [], history: [] }
    ];
    state.currentFloorIndex = 0;
    state.constructionTier = 'standard';
    state.customCostRate = 1800;
    state.showRoof = false;
    state.showMepLayer = false;
    state.showVastu = false;
    state.showDimensions = true;
    state.plinthHeightFt = 0;
    const bsInp = document.getElementById('base-slab-height');
    if (bsInp) bsInp.value = '0';
    const bsBadge = document.getElementById('base-slab-badge');
    if (bsBadge) bsBadge.textContent = '0 ft (Ground)';
    state.floorGhostingOpacity = 1.0;
    state.compound = {
        enabled: false,
        setbacks: { front: 5, back: 3, left: 3, right: 3 },
        heightFt: 5.0,
        gateStyle: 'sliding',
        addRamp: true,
        gateWidthFt: 9.0
    };
    state.activeMaterial = null;
    state.selectedObj = null;
    state.selectedObjects = [];
    state.drawMode = 'wall';
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
}

function updateActiveProjectBadge() {
    const label = document.getElementById('active-project-name-label');
    if (label) {
        label.textContent = state.currentProjectName || 'Untitled Project';
    }
}

function openWorkspace() {
    const homeEl = document.getElementById('home-dashboard');
    const sidebarEl = document.getElementById('workspace-sidebar');
    const mainEl = document.getElementById('workspace-main');

    if (homeEl) homeEl.classList.add('hidden');
    if (sidebarEl) sidebarEl.classList.remove('hidden');
    if (mainEl) mainEl.classList.remove('hidden');
    try { localStorage.setItem('vastu_workspace_open', '1'); } catch (e) {}

    updateActiveProjectBadge();

    if (typeof syncUIFromState === 'function') syncUIFromState();
    if (typeof calculateBoundary === 'function') calculateBoundary();
    if (typeof renderFloorButtons === 'function') renderFloorButtons();
    if (typeof renderChajjaList === 'function') renderChajjaList();
    if (typeof renderPolygonEdgeInputs === 'function') renderPolygonEdgeInputs();
    if (typeof updateVastuList === 'function') updateVastuList();
    if (typeof updateCostEstimator === 'function') updateCostEstimator();
    if (typeof updateUI === 'function') updateUI();

    requestAnimationFrame(() => {
        if (typeof resizeCanvas === 'function') resizeCanvas();
        if (typeof draw2D === 'function') draw2D(true);
        if (typeof generate3D === 'function' && state.step === 6) generate3D(true);
    });
}

function goToHomePage() {
    if (state.currentProjectId) {
        saveCurrentProject(true);
    }
    try { localStorage.removeItem('vastu_workspace_open'); } catch (e) {}

    const homeEl = document.getElementById('home-dashboard');
    const sidebarEl = document.getElementById('workspace-sidebar');
    const mainEl = document.getElementById('workspace-main');

    if (sidebarEl) sidebarEl.classList.add('hidden');
    if (mainEl) mainEl.classList.add('hidden');
    if (homeEl) homeEl.classList.remove('hidden');

    renderHomeProjects();
}

function createNewProject(presetOptions = null) {
    const nameInput = document.getElementById('new-project-name');
    const widthInput = document.getElementById('new-project-width');
    const lengthInput = document.getElementById('new-project-length');
    const typeInput = document.getElementById('new-project-type');

    const projects = getSavedProjects();
    const defaultName = `Project ${projects.length + 1}`;
    const projName = (presetOptions && presetOptions.name) || (nameInput && nameInput.value.trim()) || defaultName;
    const widthFt = (presetOptions && presetOptions.w) || (widthInput && parseFloat(widthInput.value)) || 30;
    const lengthFt = (presetOptions && presetOptions.l) || (lengthInput && parseFloat(lengthInput.value)) || 50;
    const plotType = (presetOptions && presetOptions.plotType) || (typeInput && typeInput.value) || 'proper';

    resetStateForNewProject(widthFt, lengthFt, plotType);

    const newId = generateProjectId();
    state.currentProjectId = newId;
    state.currentProjectName = projName;

    if (typeof calculateBoundary === 'function') calculateBoundary();
    const data = (typeof serializeProjectData === 'function') ? serializeProjectData() : {};

    projects.unshift({
        id: newId,
        name: projName,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        data: data
    });
    setSavedProjects(projects);
    localStorage.setItem(ACTIVE_PROJECT_ID_KEY, newId);

    if (nameInput) nameInput.value = '';
    openWorkspace();
    if (typeof goToStep === 'function') goToStep(1);
    if (typeof showToast === 'function') showToast(`Created "${projName}"`, 'success');
}

function saveCurrentProject(silent = false) {
    if (typeof saveStateData === 'function') saveStateData();
    const data = (typeof serializeProjectData === 'function') ? serializeProjectData() : null;
    if (!data) return;

    const projects = getSavedProjects();
    let projId = state.currentProjectId;
    let projName = state.currentProjectName || `Project ${projects.length + 1}`;

    if (!projId) {
        projId = generateProjectId();
        state.currentProjectId = projId;
        state.currentProjectName = projName;
    }

    const existingIdx = projects.findIndex(p => p.id === projId);
    const nowIso = new Date().toISOString();

    if (existingIdx >= 0) {
        projects[existingIdx].name = projName;
        projects[existingIdx].updatedAt = nowIso;
        projects[existingIdx].data = data;
        // Move most recently saved project to top
        const [updated] = projects.splice(existingIdx, 1);
        projects.unshift(updated);
    } else {
        projects.unshift({
            id: projId,
            name: projName,
            createdAt: nowIso,
            updatedAt: nowIso,
            data: data
        });
    }

    setSavedProjects(projects);
    localStorage.setItem(ACTIVE_PROJECT_ID_KEY, projId);
    updateActiveProjectBadge();

    if (window.VastuAuth && typeof window.VastuAuth.saveProjectToCloud === 'function') {
        window.VastuAuth.saveProjectToCloud(projects[0]);
    }

    if (!silent && typeof showToast === 'function') {
        showToast(`Saved "${projName}"`, 'success');
    }
}

function openSavedProject(projectId) {
    const projects = getSavedProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj || !proj.data) return;

    state.currentProjectId = proj.id;
    state.currentProjectName = proj.name || 'Untitled Project';
    localStorage.setItem(ACTIVE_PROJECT_ID_KEY, proj.id);

    if (typeof applyProjectData === 'function') {
        applyProjectData(proj.data, true);
    }

    openWorkspace();
    if (typeof showToast === 'function') showToast(`Opened "${state.currentProjectName}"`, 'info');
}

function renameCurrentProject() {
    const current = state.currentProjectName || 'Untitled Project';
    const nextName = prompt('Enter project name:', current);
    if (nextName && nextName.trim()) {
        state.currentProjectName = nextName.trim();
        saveCurrentProject(true);
        if (typeof showToast === 'function') showToast(`Renamed to "${state.currentProjectName}"`, 'info');
    }
}

function renameSavedProject(projectId) {
    const projects = getSavedProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj) return;

    const current = proj.name || 'Untitled Project';
    const nextName = prompt('Rename project:', current);
    if (!nextName || !nextName.trim() || nextName.trim() === current) return;

    proj.name = nextName.trim();
    proj.updatedAt = new Date().toISOString();
    setSavedProjects(projects);

    if (state.currentProjectId === projectId) {
        state.currentProjectName = proj.name;
        const lbl = document.getElementById('active-project-name-label');
        if (lbl) lbl.textContent = proj.name;
    }
    renderHomeProjects();
    if (window.VastuAuth && typeof window.VastuAuth.saveProjectToCloud === 'function') {
        window.VastuAuth.saveProjectToCloud(proj);
    }
    if (typeof showToast === 'function') showToast(`Renamed to "${proj.name}"`, 'success');
}

function duplicateSavedProject(projectId) {
    const projects = getSavedProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj) return;

    const copy = {
        id: generateProjectId(),
        name: `${proj.name} (Copy)`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        data: JSON.parse(JSON.stringify(proj.data))
    };
    projects.unshift(copy);
    setSavedProjects(projects);
    renderHomeProjects();
    if (window.VastuAuth && typeof window.VastuAuth.saveProjectToCloud === 'function') {
        window.VastuAuth.saveProjectToCloud(copy);
    }
    if (typeof showToast === 'function') showToast(`Duplicated "${proj.name}"`, 'info');
}

function deleteSavedProject(projectId) {
    const projects = getSavedProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj) return;
    if (!confirm(`Delete "${proj.name}"? This cannot be undone.`)) return;

    const filtered = projects.filter(p => p.id !== projectId);
    setSavedProjects(filtered);
    if (state.currentProjectId === projectId) {
        state.currentProjectId = null;
        state.currentProjectName = null;
        localStorage.removeItem(ACTIVE_PROJECT_ID_KEY);
    }
    renderHomeProjects();
    if (window.VastuAuth && typeof window.VastuAuth.deleteProjectFromCloud === 'function') {
        window.VastuAuth.deleteProjectFromCloud(projectId);
    }
    if (typeof showToast === 'function') showToast(`Deleted "${proj.name}"`, 'info');
}

function exportSavedProjectJSON(projectId) {
    const projects = getSavedProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj || !proj.data) return;
    const safeName = (proj.name || 'SmartHome_Project').replace(/[^a-zA-Z0-9_-]/g, '_');
    if (typeof downloadFile === 'function') {
        downloadFile(JSON.stringify(proj.data, null, 2), `${safeName}.json`, 'application/json');
    }
}

function applyNewProjectPreset(w, l) {
    const widthInput = document.getElementById('new-project-width');
    const lengthInput = document.getElementById('new-project-length');
    if (widthInput) widthInput.value = w;
    if (lengthInput) lengthInput.value = l;
}

function formatProjectDate(iso) {
    if (!iso) return 'Just now';
    try {
        const d = new Date(iso);
        return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' +
            d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
        return '';
    }
}

let showAllDashboardProjects = false;

function toggleViewAllProjects() {
    showAllDashboardProjects = !showAllDashboardProjects;
    const btn = document.getElementById('btn-view-all-projects');
    if (btn) btn.innerHTML = showAllDashboardProjects ? 'Show Recent <i class="fa-solid fa-chevron-up ml-1"></i>' : 'View All <i class="fa-solid fa-arrow-right ml-1"></i>';
    renderHomeProjects();
}

function renderProjectPlanPreviewSVG(proj) {
    const d = (proj && proj.data) || {};
    const floors = Array.isArray(d.floors) ? d.floors : [];
    const flr = floors[0] || {};
    const walls = [...(flr.outerWalls || []), ...(flr.partitions || [])];
    const rooms = flr.rooms || [];
    const poly = Array.isArray(d.boundaryPolygon) ? d.boundaryPolygon : [];

    const pts = [];
    poly.forEach(pt => { if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) pts.push({ x: pt.x, y: pt.y }); });
    walls.forEach(w => {
        if (w && Number.isFinite(w.x1) && Number.isFinite(w.y1)) pts.push({ x: w.x1, y: w.y1 });
        if (w && Number.isFinite(w.x2) && Number.isFinite(w.y2)) pts.push({ x: w.x2, y: w.y2 });
    });

    if (pts.length < 2) {
        const dims = d.dimensions || { w: 30, l: 50 };
        const rw = Math.max(40, Math.min(180, (dims.w || 30) * 2.4));
        const rh = Math.max(36, Math.min(76, (dims.l || 50) * 1.4));
        const rx = (240 - rw) / 2;
        const ry = (96 - rh) / 2;
        return `<svg viewBox="0 0 240 96" class="w-full h-full" xmlns="http://www.w3.org/2000/svg">
            <rect width="240" height="96" fill="#f3f4f6"/>
            <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#ffffff" stroke="#1e293b" stroke-width="2.2"/>
            <line x1="${rx + rw * 0.45}" y1="${ry}" x2="${rx + rw * 0.45}" y2="${ry + rh}" stroke="#64748b" stroke-width="1.2" stroke-dasharray="3 2"/>
            <line x1="${rx}" y1="${ry + rh * 0.55}" x2="${rx + rw}" y2="${ry + rh * 0.55}" stroke="#64748b" stroke-width="1.2" stroke-dasharray="3 2"/>
            <text x="120" y="51" text-anchor="middle" fill="#94a3b8" font-size="9" font-weight="700" font-family="Inter, sans-serif">${dims.w || 30}' × ${dims.l || 50}' PLAN</text>
        </svg>`;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach(pt => {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
    });
    const spanX = Math.max(10, maxX - minX);
    const spanY = Math.max(10, maxY - minY);
    const pad = 10;
    const vw = 240 - pad * 2;
    const vh = 96 - pad * 2;
    const sc = Math.min(vw / spanX, vh / spanY);
    const ox = (240 - spanX * sc) / 2 - minX * sc;
    const oy = (96 - spanY * sc) / 2 - minY * sc;
    const tx = (x) => (x * sc + ox).toFixed(1);
    const ty = (y) => (y * sc + oy).toFixed(1);

    let inner = '';
    if (poly.length >= 3) {
        const dStr = poly.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${tx(pt.x)},${ty(pt.y)}`).join(' ') + ' Z';
        inner += `<path d="${dStr}" fill="#fdf8f0" stroke="#cbd5e1" stroke-width="1"/>`;
    }
    const roomColors = ['#fef3c7', '#e0f2fe', '#dcfce7', '#f3e8ff', '#ffe4e6'];
    rooms.forEach((r, idx) => {
        if (r && Number.isFinite(r.x1) && Number.isFinite(r.x2)) {
            const x = Math.min(r.x1, r.x2), y = Math.min(r.y1, r.y2);
            const w = Math.abs(r.x2 - r.x1), h = Math.abs(r.y2 - r.y1);
            inner += `<rect x="${tx(x)}" y="${ty(y)}" width="${(w * sc).toFixed(1)}" height="${(h * sc).toFixed(1)}" fill="${roomColors[idx % roomColors.length]}" opacity="0.7"/>`;
        }
    });
    walls.forEach(w => {
        if (!w || !Number.isFinite(w.x1)) return;
        const isOpening = (w.type === 'door' || w.type === 'window' || w.type === 'balcony_wall');
        const stroke = isOpening ? (w.type === 'door' ? '#d97706' : '#0284c7') : '#1e293b';
        const sw = isOpening ? '2' : (flr.outerWalls && flr.outerWalls.includes(w) ? '2.4' : '1.4');
        inner += `<line x1="${tx(w.x1)}" y1="${ty(w.y1)}" x2="${tx(w.x2)}" y2="${ty(w.y2)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square"/>`;
    });

    return `<svg viewBox="0 0 240 96" class="w-full h-full" xmlns="http://www.w3.org/2000/svg"><rect width="240" height="96" fill="#eef2f6"/>${inner}</svg>`;
}

function switchDashboardNav(section) {
    const navIds = ['home', 'projects', 'templates', 'assets', 'settings', 'help'];
    navIds.forEach(id => {
        const btn = document.getElementById(`dash-nav-${id}`);
        if (!btn) return;
        const active = (id === section);
        btn.className = active
            ? 'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs shadow-md shadow-blue-600/25 transition cursor-pointer'
            : 'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 font-semibold text-xs transition cursor-pointer';
    });

    const hero = document.getElementById('dash-hero-banner');
    const createCol = document.getElementById('dash-create-col');
    const projectsCol = document.getElementById('dash-projects-col');
    const templatesSection = document.getElementById('dash-templates-section');

    if (section === 'home') {
        if (hero) hero.classList.remove('hidden');
        if (createCol) createCol.classList.remove('hidden');
        if (projectsCol) { projectsCol.classList.remove('hidden'); projectsCol.className = 'lg:col-span-8'; }
        if (templatesSection) templatesSection.classList.add('hidden');
    } else if (section === 'projects') {
        if (hero) hero.classList.add('hidden');
        if (createCol) createCol.classList.add('hidden');
        if (projectsCol) { projectsCol.classList.remove('hidden'); projectsCol.className = 'lg:col-span-12'; }
        if (templatesSection) templatesSection.classList.add('hidden');
        showAllDashboardProjects = true;
        renderHomeProjects();
    } else if (section === 'templates') {
        if (hero) hero.classList.add('hidden');
        if (createCol) createCol.classList.add('hidden');
        if (projectsCol) projectsCol.classList.add('hidden');
        if (templatesSection) templatesSection.classList.remove('hidden');
    } else if (section === 'assets') {
        if (typeof openAssetLibraryModal === 'function') openAssetLibraryModal();
    } else if (section === 'settings') {
        if (typeof openAccountModal === 'function') openAccountModal('settings');
    } else if (section === 'help') {
        if (typeof openArchitecturalStandardsModal === 'function') openArchitecturalStandardsModal();
    }
}

function renderHomeProjects() {
    const grid = document.getElementById('saved-projects-grid');
    const countBadge = document.getElementById('saved-projects-count');
    if (!grid) return;

    const allProjects = getSavedProjects();
    const projects = showAllDashboardProjects ? allProjects : allProjects.slice(0, 6);
    if (countBadge) countBadge.textContent = `${allProjects.length} ${allProjects.length === 1 ? 'Project' : 'Projects'}`;

    if (allProjects.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full bg-white border-2 border-dashed border-gray-200 rounded-2xl p-10 text-center">
                <div class="w-14 h-14 mx-auto mb-3 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center text-2xl">
                    <i class="fa-solid fa-folder-plus"></i>
                </div>
                <h3 class="text-sm font-bold text-gray-800">No saved projects yet</h3>
                <p class="text-xs text-gray-500 mt-1 max-w-md mx-auto">
                    Create your first architectural plan using the panel on the left, or import an existing <code class="bg-gray-100 px-1.5 py-0.5 rounded">.json</code> project file.
                </p>
            </div>
        `;
        return;
    }

    grid.innerHTML = projects.map(proj => {
        const d = proj.data || {};
        const dims = d.dimensions || { w: 30, l: 50 };
        const floors = Array.isArray(d.floors) ? d.floors.length : 1;
        const plotLabel = d.plotType === 'polygon' ? 'Polygon' : (d.plotType === 'tilt' ? 'Tilt 4-Wall' : `${dims.w}' × ${dims.l}'`);
        const areaSqFt = Math.round((dims.w || 30) * (dims.l || 50) * floors);
        const safeName = String(proj.name || 'Untitled Project').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const safeId = String(proj.id).replace(/'/g, '');
        const previewSvg = renderProjectPlanPreviewSVG(proj);

        return `
            <div class="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs hover:shadow-md hover:border-blue-300 transition flex flex-col justify-between group">
                <div>
                    <div class="flex items-start justify-between gap-2 mb-2.5">
                        <div class="flex items-center gap-2.5 min-w-0">
                            <div class="w-9 h-9 rounded-xl bg-[#050A0E] border border-cyan-500/30 flex items-center justify-center shrink-0 shadow-xs">
                                <svg class="w-5 h-5" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                                    <path d="M8 26H17L28 44L25 49L12 29H8Z" fill="#F2F5F7"/>
                                    <path d="M18 29L35 13L55 40H48L35 21L23 31Z" fill="#F2F5F7"/>
                                    <path d="M24 50C31 32 45 24 59 31C46 27 33 36 27 53Z" fill="#08D5E8"/>
                                </svg>
                            </div>
                            <div class="min-w-0">
                                <h3 class="font-bold text-gray-800 text-sm truncate" title="${safeName}">${safeName}</h3>
                                <p class="text-[11px] text-gray-400"><i class="fa-regular fa-calendar mr-1"></i>${formatProjectDate(proj.updatedAt || proj.createdAt)}</p>
                            </div>
                        </div>
                        <span class="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold shrink-0">${floors} ${floors === 1 ? 'Floor' : 'Floors'}</span>
                    </div>

                    <div class="w-full h-24 rounded-xl overflow-hidden border border-gray-200/80 mb-2.5 bg-slate-100 cursor-pointer" onclick="openSavedProject('${safeId}')" title="Click to open floor plan">
                        ${previewSvg}
                    </div>

                    <div class="grid grid-cols-2 gap-2 mb-3 text-xs px-0.5">
                        <div>
                            <span class="text-[10px] text-gray-400 uppercase font-bold block">Plot</span>
                            <span class="font-bold text-gray-800">${plotLabel}</span>
                        </div>
                        <div class="text-right">
                            <span class="text-[10px] text-gray-400 uppercase font-bold block">Est. Area</span>
                            <span class="font-bold text-emerald-600">${areaSqFt.toLocaleString()} sq.ft</span>
                        </div>
                    </div>
                </div>

                <div class="flex items-center gap-1.5 pt-2.5 border-t border-gray-100">
                    <button type="button" onclick="openSavedProject('${safeId}')" class="flex-1 py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer">
                        <i class="fa-solid fa-folder-open"></i> Open
                    </button>
                    <button type="button" onclick="renameSavedProject('${safeId}')" class="p-1.5 bg-gray-100 hover:bg-amber-50 text-gray-700 hover:text-amber-600 rounded-lg text-xs transition cursor-pointer" title="Rename Project">
                        <i class="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button type="button" onclick="exportSavedProjectJSON('${safeId}')" class="p-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs transition cursor-pointer" title="Download .json">
                        <i class="fa-solid fa-download"></i>
                    </button>
                    <button type="button" onclick="duplicateSavedProject('${safeId}')" class="p-1.5 bg-gray-100 hover:bg-blue-50 text-gray-700 hover:text-blue-600 rounded-lg text-xs transition cursor-pointer" title="Duplicate Project">
                        <i class="fa-regular fa-copy"></i>
                    </button>
                    <button type="button" onclick="deleteSavedProject('${safeId}')" class="p-1.5 bg-gray-100 hover:bg-red-50 text-gray-500 hover:text-red-600 rounded-lg text-xs transition cursor-pointer" title="Delete Project">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

window.toggleViewAllProjects = toggleViewAllProjects;
window.switchDashboardNav = switchDashboardNav;

function loadAllModelsTestMap() {
    if (typeof closeAssetLibraryModal === 'function') closeAssetLibraryModal();
    if (typeof openWorkspace === 'function') openWorkspace();
    resetStateForNewProject(140, 140, 'proper');
    state.currentProjectId = null;
    state.currentProjectName = 'All-Models Test Map (Library)';
    state.showDimensions = false;
    state.showRoof = false;
    state.showMepLayer = true;
    state.showVastu = false;

    const floor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : state.floors[0];
    const ppf = state.pixelsPerFoot || 15;
    const entries = [];
    const seenNonGlbModes = new Set();

    const lib = Array.isArray(window.VASTU_ASSET_LIBRARY) ? window.VASTU_ASSET_LIBRARY : [];
    lib.forEach(item => {
        if (!item || !item.drawMode) return;
        if (['wall', 'balcony_wall', 'asset_void', 'asset_roof'].includes(item.drawMode)) return;
        entries.push({ def: item });
        if (!item.modelPath) seenNonGlbModes.add(`${item.drawMode}::${item.subType || ''}`);
    });

    // Built-in core furniture variants
    [
        { id: 'builtin_bed_double', name: 'Built-in Double Bed', drawMode: 'furn_bed', subType: 'double', widthFt: 6.0, depthFt: 6.5 },
        { id: 'builtin_bed_single', name: 'Built-in Single Bed', drawMode: 'furn_bed', subType: 'single', widthFt: 3.5, depthFt: 6.5 },
        { id: 'builtin_bed_bunk', name: 'Built-in Bunk Bed', drawMode: 'furn_bed', subType: 'bunk', widthFt: 6.5, depthFt: 3.3 },
        { id: 'builtin_sofa_3', name: 'Built-in 3-Seater Sofa', drawMode: 'furn_sofa', subType: '3_seater', widthFt: 6.5, depthFt: 2.8 },
        { id: 'builtin_sofa_l', name: 'Built-in L-Shape Sofa', drawMode: 'furn_sofa', subType: 'l_shape', widthFt: 7.5, depthFt: 5.0 },
        { id: 'builtin_sofa_curved', name: 'Built-in Curved Sofa', drawMode: 'furn_sofa', subType: 'curved', widthFt: 7.0, depthFt: 3.2 },
        { id: 'builtin_sofa_arm', name: 'Built-in Armchair', drawMode: 'furn_sofa', subType: 'armchair', widthFt: 3.0, depthFt: 2.8 },
        { id: 'builtin_almira', name: 'Built-in Almira', drawMode: 'furn_almira', subType: 'standard', widthFt: 4.0, depthFt: 2.0 },
        { id: 'builtin_dining_4', name: 'Built-in 4-Seater Dining', drawMode: 'furn_dining', subType: '4_seater', widthFt: 4.5, depthFt: 3.0 },
        { id: 'builtin_dining_6', name: 'Built-in 6-Seater Dining', drawMode: 'furn_dining', subType: '6_seater', widthFt: 6.0, depthFt: 3.5 },
        { id: 'builtin_dining_round', name: 'Built-in Round Dining', drawMode: 'furn_dining', subType: 'round', widthFt: 4.5, depthFt: 4.5 }
    ].forEach(b => {
        if (!seenNonGlbModes.has(`${b.drawMode}::${b.subType}`)) entries.push({ def: b });
    });

    if (typeof FURNITURE_CATALOG !== 'undefined') {
        Object.keys(FURNITURE_CATALOG).forEach(k => {
            if (!seenNonGlbModes.has(`${k}::`) && !seenNonGlbModes.has(`${k}::catalog`)) {
                const f = FURNITURE_CATALOG[k];
                entries.push({ def: { id: k, name: f.name, drawMode: k, widthFt: f.lengthFt, depthFt: f.depthFt, heightFt: f.heightFt } });
            }
        });
    }

    if (typeof MEP_CATALOG !== 'undefined') {
        Object.keys(MEP_CATALOG).forEach(k => {
            if (!seenNonGlbModes.has(`${k}::`) && !seenNonGlbModes.has(`${k}::standard`)) {
                const m = MEP_CATALOG[k];
                entries.push({ def: { id: k, name: m.name, drawMode: k } });
            }
        });
    }

    const cols = 12;
    const cellW = 10 * ppf;
    const cellH = 10 * ppf;
    const startX = 8 * ppf;
    const startY = 8 * ppf;

    entries.forEach((entry, idx) => {
        const def = entry.def;
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = startX + col * cellW;
        const cy = startY + row * cellH;
        const dm = def.drawMode;

        if (dm === 'door' || dm === 'window') {
            const wallHalf = 2.8 * ppf;
            const opHalf = ((def.widthFt || 3.0) * ppf) / 2;
            floor.partitions.push({ x1: cx - wallHalf, y1: cy, x2: cx + wallHalf, y2: cy, thickness: 'thin', heightFt: 11 });
            floor.assets.push({ x1: cx - opHalf, y1: cy, x2: cx + opHalf, y2: cy, type: dm, subType: def.subType || (dm === 'door' ? 'room' : 'casement'), libraryId: def.id });
        } else if (dm && dm.startsWith('mep_')) {
            floor.mepAssets.push({
                x: cx,
                y: cy,
                type: dm,
                subType: def.subType || 'standard',
                libraryId: def.id,
                modelPath: def.modelPath || undefined,
                rotation: 0
            });
        } else if (dm === 'asset_pillar') {
            floor.assets.push({
                x: cx,
                y: cy,
                type: 'asset_pillar',
                subType: def.subType || 'square',
                w: def.widthFt || 1.5,
                d: def.depthFt || 1.5,
                diameter: def.widthFt || 1.5,
                libraryId: def.id
            });
        } else if (dm === 'asset_stair') {
            floor.assets.push({
                x: cx,
                y: cy,
                type: 'asset_stair',
                layout: def.subType || 'u_shape',
                numSteps: 20,
                flightWidthFt: 3.0,
                libraryId: def.id
            });
        } else if (dm === 'asset_slab') {
            const half = ((def.widthFt || 6) * ppf) / 2;
            floor.assets.push({
                x1: cx - half,
                y1: cy,
                x2: cx + half,
                y2: cy,
                type: 'asset_slab',
                subType: def.subType || 'straight',
                lArmFt: 6,
                libraryId: def.id
            });
        } else {
            const lenFt = def.widthFt || def.lengthFt || 3.0;
            const half = (lenFt * ppf) / 2;
            floor.assets.push({
                x1: cx - half,
                y1: cy,
                x2: cx + half,
                y2: cy,
                type: dm,
                subType: def.subType || 'catalog',
                libraryId: def.id,
                modelPath: def.modelPath || undefined,
                depthFt: def.depthFt,
                heightFt: def.heightFt,
                ceilingMount: !!def.ceilingMount,
                mountYFt: def.mountYFt || 0
            });
        }
    });

    const totalRows = Math.max(1, Math.ceil(entries.length / cols));
    state.dimensions = { w: cols * 10 + 16, l: totalRows * 10 + 16 };
    if (typeof syncStateFloorRefs === 'function') syncStateFloorRefs();
    updateActiveProjectBadge();
    if (typeof goToStep === 'function') goToStep(5);
    if (typeof draw2D === 'function') draw2D();
    if (typeof generate3D === 'function') generate3D();
    if (typeof showToast === 'function') {
        showToast(`Loaded All-Models Test Map with ${entries.length} 3D assets!`, 'success');
    }
}

function updateTestMapToggleButtons(isActive) {
    const btnMain = document.getElementById('btn-test-map-toggle');
    const btnModal = document.getElementById('btn-test-map-modal');
    const exitPill = document.getElementById('test-map-exit-pill');
    if (btnMain) {
        if (isActive) {
            btnMain.className = 'py-2.5 px-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-sm transition cursor-pointer flex items-center justify-center gap-1.5';
            btnMain.innerHTML = '<i class="fa-solid fa-arrow-left"></i> Exit Test Map';
            btnMain.title = 'Exit Test Map and return to your map editor';
        } else {
            btnMain.className = 'py-2.5 px-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-xs shadow-sm transition cursor-pointer flex items-center justify-center gap-1.5';
            btnMain.innerHTML = '<i class="fa-solid fa-grid-2"></i> Test Map (All)';
            btnMain.title = 'Place every 3D model in one test map and switch to 3D view';
        }
    }
    if (btnModal) {
        if (isActive) {
            btnModal.className = 'px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer flex items-center gap-1.5';
            btnModal.innerHTML = '<i class="fa-solid fa-arrow-left"></i> Exit Test Map';
        } else {
            btnModal.className = 'px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer flex items-center gap-1.5';
            btnModal.innerHTML = '<i class="fa-solid fa-cubes-stacked"></i> Load All-Models Test Map';
        }
    }
    if (exitPill) {
        if (isActive) exitPill.classList.remove('hidden');
        else exitPill.classList.add('hidden');
    }
}

function toggleAllModelsTestMap() {
    if (window._isTestMapActive && window._savedBeforeTestMap) {
        try {
            const snap = JSON.parse(window._savedBeforeTestMap);
            Object.assign(state, snap);
            window._savedBeforeTestMap = null;
            window._isTestMapActive = false;
            if (typeof syncStateFloorRefs === 'function') syncStateFloorRefs();
            updateActiveProjectBadge();
            updateTestMapToggleButtons(false);
            if (typeof switchView === 'function') switchView('2d');
            if (typeof goToStep === 'function') goToStep(snap.step || 5);
            if (typeof draw2D === 'function') draw2D();
            if (typeof generate3D === 'function') generate3D();
            if (typeof showToast === 'function') showToast('Exited Test Map and returned to map editor.', 'info');
            return;
        } catch (err) {
            console.warn('Could not restore map before Test Map:', err);
        }
    }

    window._savedBeforeTestMap = JSON.stringify({
        step: state.step,
        currentProjectId: state.currentProjectId,
        currentProjectName: state.currentProjectName,
        dimensions: state.dimensions,
        tiltDimensions: state.tiltDimensions,
        plotType: state.plotType,
        polygonVertices: state.polygonVertices,
        boundaryPolygon: state.boundaryPolygon,
        roads: state.roads,
        door: state.door,
        floors: state.floors,
        currentFloorIndex: state.currentFloorIndex,
        showDimensions: state.showDimensions,
        showRoof: state.showRoof,
        showMepLayer: state.showMepLayer,
        showVastu: state.showVastu,
        compound: state.compound,
        currentView: state.currentView
    });

    loadAllModelsTestMap();
    window._isTestMapActive = true;
    updateTestMapToggleButtons(true);
    if (typeof switchView === 'function') switchView('3d');
}

let _autoSaveTimer = null;
function scheduleAutoSave() {
    if (!state || !state.currentProjectId || window._isTestMapActive) return;
    if (_autoSaveTimer) clearTimeout(_autoSaveTimer);
    _autoSaveTimer = setTimeout(() => {
        _autoSaveTimer = null;
        if (state && state.currentProjectId && !window._isTestMapActive) {
            saveCurrentProject(true);
        }
    }, 1500);
}

function flushAutoSaveOnExit() {
    if (typeof state !== 'undefined' && state && state.currentProjectId && !window._isTestMapActive) {
        saveCurrentProject(true);
    }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAutoSaveOnExit();
});
window.addEventListener('pagehide', flushAutoSaveOnExit);
window.addEventListener('beforeunload', flushAutoSaveOnExit);

window.scheduleAutoSave = scheduleAutoSave;
window.toggleAllModelsTestMap = toggleAllModelsTestMap;
window.loadAllModelsTestMap = loadAllModelsTestMap;
window.getSavedProjects = getSavedProjects;
window.createNewProject = createNewProject;
window.saveCurrentProject = saveCurrentProject;
window.openSavedProject = openSavedProject;
window.renameCurrentProject = renameCurrentProject;
window.renameSavedProject = renameSavedProject;
window.duplicateSavedProject = duplicateSavedProject;
window.deleteSavedProject = deleteSavedProject;
window.exportSavedProjectJSON = exportSavedProjectJSON;
window.applyNewProjectPreset = applyNewProjectPreset;
window.openWorkspace = openWorkspace;
window.goToHomePage = goToHomePage;
window.renderHomeProjects = renderHomeProjects;
