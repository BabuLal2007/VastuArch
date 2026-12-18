/**
 * ============================================================================
 * materialLibraryUI.js - Professional PBR Material Library & Two-Sided Wall Paint UI
 * ============================================================================
 */
(function () {
    const CUSTOM_MATS_STORAGE_KEY = 'vastu_custom_materials_v1';
    let pendingImportedDiffuseDataUrl = null;

    function loadSavedCustomMaterials() {
        if (typeof MATERIAL_CATALOG === 'undefined') return;
        try {
            const list = JSON.parse(localStorage.getItem(CUSTOM_MATS_STORAGE_KEY) || '[]');
            if (Array.isArray(list)) {
                list.forEach(m => {
                    if (m && m.id) MATERIAL_CATALOG[m.id] = m;
                });
            }
        } catch (e) { console.warn('Could not load custom materials:', e); }
    }
    loadSavedCustomMaterials();

    function openImportMaterialModal() {
        const modal = document.getElementById('import-material-modal');
        if (!modal) return;
        pendingImportedDiffuseDataUrl = null;
        const box = document.getElementById('imp-mat-preview-box');
        if (box) box.innerHTML = '<i class="fa-regular fa-image"></i>';
        modal.classList.remove('hidden');
    }

    function closeImportMaterialModal() {
        const modal = document.getElementById('import-material-modal');
        if (modal) modal.classList.add('hidden');
    }

    function previewImportedMaterialFile(input) {
        const file = input && input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
                const maxDim = 1024;
                const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                const c = document.createElement('canvas');
                c.width = Math.max(64, Math.round(img.width * scale));
                c.height = Math.max(64, Math.round(img.height * scale));
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                pendingImportedDiffuseDataUrl = c.toDataURL('image/jpeg', 0.88);
                const box = document.getElementById('imp-mat-preview-box');
                if (box) box.innerHTML = `<img src="${pendingImportedDiffuseDataUrl}" class="w-full h-full object-cover">`;
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    }

    function submitImportMaterial(e) {
        if (e) e.preventDefault();
        if (typeof MATERIAL_CATALOG === 'undefined') return;
        const name = (document.getElementById('imp-mat-name')?.value || '').trim();
        const group = document.getElementById('imp-mat-group')?.value || 'marble';
        const colorHex = document.getElementById('imp-mat-color')?.value || '#ffffff';
        const roughness = parseFloat(document.getElementById('imp-mat-roughness')?.value || 0.45);
        const metalness = parseFloat(document.getElementById('imp-mat-metalness')?.value || 0.05);

        if (!name || !pendingImportedDiffuseDataUrl) {
            if (typeof showToast === 'function') showToast('Please enter a name and select a texture image.', 'warning');
            return;
        }

        const id = 'custom_mat_' + Date.now().toString(36);
        const newMat = {
            id,
            name,
            source: 'Custom Import',
            materialGroup: group,
            textureType: group === 'tiles' ? 'tile_vitrified' : (group === 'wood' ? 'wood_grain' : group),
            colorHex,
            roughness,
            metalness,
            maps: { map: pendingImportedDiffuseDataUrl }
        };
        MATERIAL_CATALOG[id] = newMat;

        try {
            const list = JSON.parse(localStorage.getItem(CUSTOM_MATS_STORAGE_KEY) || '[]');
            list.unshift(newMat);
            localStorage.setItem(CUSTOM_MATS_STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
        } catch (err) { console.warn('Could not persist custom material:', err); }

        closeImportMaterialModal();
        if (typeof populateTopbarMaterials === 'function') populateTopbarMaterials();
        renderMaterialCategories();
        renderMaterialLibraryGrid();
        selectMaterialLibraryItem(id);
        if (typeof state !== 'undefined') state.activeMaterial = newMat;
        if (typeof showToast === 'function') showToast(`Imported "${name}" into Material Library!`, 'success');
    }

    window.openImportMaterialModal = openImportMaterialModal;
    window.closeImportMaterialModal = closeImportMaterialModal;
    window.previewImportedMaterialFile = previewImportedMaterialFile;
    window.submitImportMaterial = submitImportMaterial;

    let activeMatGroup = 'All';
    let onlyMatFavorites = false;
    let onlyMatRecent = false;
    let selectedMatId = 'pbr_marble_01';
    let previewShape = 'sphere'; // 'sphere' | 'cube'
    let matPreviewRenderer = null;
    let matPreviewScene = null;
    let matPreviewCamera = null;
    let matPreviewMesh = null;
    let matPreviewRAF = null;
    let copiedSurfaceMaterial = null;

    const MAT_CATEGORIES = [
        { key: 'All', label: 'All Materials', icon: 'fa-border-all' },
        { key: 'wood', label: 'Wood', icon: 'fa-tree' },
        { key: 'marble', label: 'Marble', icon: 'fa-gem' },
        { key: 'stone', label: 'Stone', icon: 'fa-cubes' },
        { key: 'concrete', label: 'Concrete', icon: 'fa-square' },
        { key: 'plaster', label: 'Plaster & Brick', icon: 'fa-trowel-bricks' },
        { key: 'wallpaper', label: 'Wallpaper', icon: 'fa-scroll' },
        { key: 'fabric', label: 'Fabric & Carpet', icon: 'fa-rug' },
        { key: 'leather', label: 'Leather', icon: 'fa-couch' },
        { key: 'metal', label: 'Metal', icon: 'fa-bolt' },
        { key: 'flooring', label: 'Flooring', icon: 'fa-layer-group' },
        { key: 'tiles', label: 'Tiles', icon: 'fa-table-cells' },
        { key: 'glass', label: 'Glass', icon: 'fa-wine-glass' },
        { key: 'nature', label: 'Nature & Grass', icon: 'fa-leaf' }
    ];

    function inferMaterialGroup(def) {
        if (!def) return 'plaster';
        if (def.materialGroup) return def.materialGroup;
        const id = (def.id || '').toLowerCase();
        const tex = (def.textureType || '').toLowerCase();
        if (id.includes('wood') || tex.includes('wood') || id.includes('parquet') || id.includes('oak')) return 'wood';
        if (id.includes('marble') || id.includes('calacatta') || tex === 'marble') return 'marble';
        if (id.includes('stone') || id.includes('travertine') || tex === 'stone') return 'stone';
        if (id.includes('concrete') || tex === 'concrete') return 'concrete';
        if (id.includes('linen') || id.includes('fabric')) return 'fabric';
        if (id.includes('tile') || id.includes('terrazzo') || tex.includes('tile') || tex === 'terrazzo') return 'tiles';
        return 'plaster';
    }

    function getAllMaterialsList() {
        if (typeof MATERIAL_CATALOG === 'undefined') return [];
        return Object.values(MATERIAL_CATALOG).map(m => ({
            ...m,
            materialGroup: inferMaterialGroup(m)
        }));
    }

    function getMatFavorites() {
        try { return JSON.parse(localStorage.getItem('vastu_mat_favs') || '[]'); } catch (e) { return []; }
    }

    function toggleMaterialFavorite(id, ev) {
        if (ev) ev.stopPropagation();
        const favs = getMatFavorites();
        const idx = favs.indexOf(id);
        if (idx >= 0) favs.splice(idx, 1);
        else favs.push(id);
        try { localStorage.setItem('vastu_mat_favs', JSON.stringify(favs)); } catch (e) { console.warn('Could not save material favorites:', e); }
        renderMaterialLibraryGrid();
    }

    function getMatRecent() {
        try { return JSON.parse(localStorage.getItem('vastu_mat_recent') || '[]'); } catch (e) { return []; }
    }

    function pushMatRecent(id) {
        const list = getMatRecent().filter(x => x !== id);
        list.unshift(id);
        try { localStorage.setItem('vastu_mat_recent', JSON.stringify(list.slice(0, 16))); } catch (e) { console.warn('Could not save recent materials:', e); }
    }

    function openMaterialLibraryModal() {
        const modal = document.getElementById('material-library-modal');
        if (!modal) return;
        modal.classList.remove('hidden');
        renderMaterialCategories();
        renderMaterialLibraryGrid();
        selectMaterialLibraryItem(selectedMatId);
    }

    function closeMaterialLibraryModal() {
        const modal = document.getElementById('material-library-modal');
        if (modal) modal.classList.add('hidden');
        if (matPreviewRAF) {
            cancelAnimationFrame(matPreviewRAF);
            matPreviewRAF = null;
        }
    }

    function setMatLibGroup(grp) {
        activeMatGroup = grp || 'All';
        onlyMatFavorites = false;
        onlyMatRecent = false;
        renderMaterialCategories();
        renderMaterialLibraryGrid();
    }

    function toggleMatLibFavorites() {
        onlyMatFavorites = !onlyMatFavorites;
        onlyMatRecent = false;
        renderMaterialCategories();
        renderMaterialLibraryGrid();
    }

    function toggleMatLibRecent() {
        onlyMatRecent = !onlyMatRecent;
        onlyMatFavorites = false;
        renderMaterialCategories();
        renderMaterialLibraryGrid();
    }

    function renderMaterialCategories() {
        const el = document.getElementById('mat-lib-categories');
        if (!el) return;
        const favBtn = `<button type="button" onclick="toggleMatLibFavorites()" class="w-full px-3 py-1.5 rounded-xl border text-left text-xs font-bold flex items-center justify-between cursor-pointer mb-1 ${onlyMatFavorites ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-amber-50'}"><span><i class="fa-solid fa-star text-amber-500 mr-1.5"></i> Favorites</span><span class="text-[10px]">${getMatFavorites().length}</span></button>`;
        const recBtn = `<button type="button" onclick="toggleMatLibRecent()" class="w-full px-3 py-1.5 rounded-xl border text-left text-xs font-bold flex items-center justify-between cursor-pointer mb-2 ${onlyMatRecent ? 'bg-indigo-100 text-indigo-800 border-indigo-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-indigo-50'}"><span><i class="fa-solid fa-clock-rotate-left text-indigo-500 mr-1.5"></i> Recently Used</span><span class="text-[10px]">${getMatRecent().length}</span></button>`;

        el.innerHTML = favBtn + recBtn + MAT_CATEGORIES.map(c => {
            const act = !onlyMatFavorites && !onlyMatRecent && activeMatGroup === c.key;
            return `<button type="button" onclick="setMatLibGroup('${c.key}')" class="w-full px-3 py-1.5 rounded-xl text-left text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${act ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-700 hover:bg-indigo-50 hover:text-indigo-700'}"><i class="fa-solid ${c.icon} w-4 text-center"></i><span class="truncate">${c.label}</span></button>`;
        }).join('');
    }

    function renderMaterialLibraryGrid() {
        const grid = document.getElementById('mat-lib-grid');
        const countEl = document.getElementById('mat-lib-count');
        const searchEl = document.getElementById('mat-lib-search');
        if (!grid) return;

        const q = searchEl ? searchEl.value.trim().toLowerCase() : '';
        const favs = getMatFavorites();
        const recents = getMatRecent();
        let list = getAllMaterialsList().filter(m => {
            if (onlyMatFavorites && !favs.includes(m.id)) return false;
            if (onlyMatRecent && !recents.includes(m.id)) return false;
            if (!onlyMatFavorites && !onlyMatRecent && activeMatGroup !== 'All' && m.materialGroup !== activeMatGroup) return false;
            if (q && !(m.name || '').toLowerCase().includes(q) && !(m.materialGroup || '').toLowerCase().includes(q)) return false;
            return true;
        });

        if (countEl) countEl.textContent = `${list.length} Materials`;
        if (list.length === 0) {
            grid.innerHTML = `<div class="col-span-3 py-10 text-center text-xs text-gray-400">No matching materials found.</div>`;
            return;
        }

        grid.innerHTML = list.map(m => {
            const isSel = selectedMatId === m.id;
            const isFav = favs.includes(m.id);
            const thumbStyle = m.thumbnail
                ? `background-image:url('${m.thumbnail}'); background-size:cover; background-position:center;`
                : (m.previewStyle || `background-color:${m.colorHex || '#cbd5e1'};`);
            return `
                <div draggable="true" ondragstart="onMaterialDragStart(event, '${m.id}')" onclick="selectMaterialLibraryItem('${m.id}')" class="rounded-xl border p-2.5 transition cursor-pointer flex flex-col justify-between ${isSel ? 'ring-2 ring-indigo-600 border-indigo-500 bg-indigo-50/40' : 'border-gray-200 bg-white hover:border-indigo-300 hover:shadow-sm'}">
                    <div>
                        <div class="flex items-start justify-between gap-1.5 mb-2">
                            <div class="w-12 h-12 rounded-lg border border-gray-200 shadow-inner shrink-0" style="${thumbStyle}"></div>
                            <button type="button" onclick="toggleMaterialFavorite('${m.id}', event)" class="text-xs p-1 rounded-full hover:bg-amber-50 cursor-pointer" title="Favorite">
                                <i class="${isFav ? 'fa-solid text-amber-500' : 'fa-regular text-gray-300'} fa-star"></i>
                            </button>
                        </div>
                        <div class="text-xs font-bold text-gray-800 leading-snug truncate" title="${m.name}">${m.name}</div>
                        <div class="text-[10px] text-indigo-600 font-semibold capitalize">${m.materialGroup}</div>
                    </div>
                    <div class="mt-2 pt-1.5 border-t border-gray-100 flex items-center justify-between text-[9px] text-gray-500">
                        <span>${m.resolution || 'PBR'}</span>
                        <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">${m.badge || 'PBR'}</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    function initMatPreviewViewport() {
        const container = document.getElementById('mat-preview-canvas');
        if (!container || typeof THREE === 'undefined') return false;
        if (!matPreviewRenderer) {
            matPreviewRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
            matPreviewRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            matPreviewRenderer.outputEncoding = THREE.sRGBEncoding;
            matPreviewRenderer.toneMapping = THREE.ACESFilmicToneMapping;
            matPreviewRenderer.toneMappingExposure = 1.0;
            container.innerHTML = '';
            container.appendChild(matPreviewRenderer.domElement);

            matPreviewScene = new THREE.Scene();
            matPreviewCamera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
            matPreviewCamera.position.set(0, 0.8, 3.2);
            matPreviewCamera.lookAt(0, 0, 0);

            const amb = new THREE.AmbientLight(0xffffff, 0.6);
            const key = new THREE.DirectionalLight(0xfff7ed, 1.1);
            key.position.set(3, 5, 4);
            const fill = new THREE.DirectionalLight(0xe0f2fe, 0.5);
            fill.position.set(-4, -1, 2);
            matPreviewScene.add(amb, key, fill);
        }
        const w = container.clientWidth || 240;
        const h = container.clientHeight || 160;
        matPreviewRenderer.setSize(w, h);
        matPreviewCamera.aspect = w / Math.max(1, h);
        matPreviewCamera.updateProjectionMatrix();
        return true;
    }

    function setMatPreviewShape(shape) {
        previewShape = shape === 'cube' ? 'cube' : 'sphere';
        const sBtn = document.getElementById('mat-prev-sphere');
        const cBtn = document.getElementById('mat-prev-cube');
        if (sBtn) sBtn.className = `px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${previewShape === 'sphere' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'}`;
        if (cBtn) cBtn.className = `px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${previewShape === 'cube' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'}`;
        renderMaterialPreview();
    }

    function getMatEditorOverrides() {
        const col = document.getElementById('mat-ed-color');
        const rough = document.getElementById('mat-ed-rough');
        const metal = document.getElementById('mat-ed-metal');
        const scale = document.getElementById('mat-ed-scale');
        const rot = document.getElementById('mat-ed-rot');
        const norm = document.getElementById('mat-ed-normal');
        const rep = document.getElementById('mat-ed-repeat');
        return {
            color: col ? col.value : null,
            roughness: rough ? parseFloat(rough.value) : 0.5,
            metalness: metal ? parseFloat(metal.value) : 0.05,
            textureScale: scale ? parseFloat(scale.value) : 1,
            textureRotation: rot ? parseFloat(rot.value) : 0,
            normalScale: norm ? parseFloat(norm.value) : 0.85,
            repeatX: rep ? parseFloat(rep.value) : 1,
            repeatY: rep ? parseFloat(rep.value) : 1
        };
    }

    function renderMaterialPreview() {
        if (!initMatPreviewViewport() || !matPreviewScene) return;
        const m = (typeof MATERIAL_CATALOG !== 'undefined') ? MATERIAL_CATALOG[selectedMatId] : null;
        if (!m) return;

        if (matPreviewMesh) {
            matPreviewScene.remove(matPreviewMesh);
            if (matPreviewMesh.geometry) matPreviewMesh.geometry.dispose();
        }
        const geo = previewShape === 'cube'
            ? new THREE.BoxGeometry(1.45, 1.45, 1.45)
            : new THREE.SphereGeometry(0.95, 48, 32);
        const ov = getMatEditorOverrides();
        const mat = (typeof getThreeMaterial === 'function')
            ? getThreeMaterial(m.id, 6, 6, ov)
            : new THREE.MeshStandardMaterial({ color: ov.color || m.colorHex || '#cbd5e1', roughness: ov.roughness, metalness: ov.metalness });
        matPreviewMesh = new THREE.Mesh(geo, mat);
        matPreviewScene.add(matPreviewMesh);

        if (!matPreviewRAF) {
            const anim = () => {
                const modal = document.getElementById('material-library-modal');
                if (!modal || modal.classList.contains('hidden')) {
                    matPreviewRAF = null;
                    return;
                }
                if (matPreviewMesh) matPreviewMesh.rotation.y += 0.01;
                matPreviewRenderer.render(matPreviewScene, matPreviewCamera);
                matPreviewRAF = requestAnimationFrame(anim);
            };
            matPreviewRAF = requestAnimationFrame(anim);
        }
    }

    function selectMaterialLibraryItem(id) {
        if (typeof MATERIAL_CATALOG === 'undefined' || !MATERIAL_CATALOG[id]) return;
        selectedMatId = id;
        const m = MATERIAL_CATALOG[id];
        const nameEl = document.getElementById('mat-prev-name');
        const metaEl = document.getElementById('mat-prev-meta');
        if (nameEl) nameEl.textContent = m.name;
        if (metaEl) metaEl.textContent = `${m.source || 'Vastu Arc'} · ${m.license || 'CC0'} · ${m.resolution || 'PBR'}`;

        const col = document.getElementById('mat-ed-color');
        const rough = document.getElementById('mat-ed-rough');
        const metal = document.getElementById('mat-ed-metal');
        const scale = document.getElementById('mat-ed-scale');
        const rot = document.getElementById('mat-ed-rot');
        const norm = document.getElementById('mat-ed-normal');
        const rep = document.getElementById('mat-ed-repeat');
        if (col) col.value = m.maps ? '#ffffff' : (m.colorHex || '#cbd5e1');
        if (rough) rough.value = m.roughness !== undefined ? m.roughness : 0.5;
        if (metal) metal.value = m.metalness !== undefined ? m.metalness : 0.05;
        if (scale) scale.value = 1;
        if (rot) rot.value = 0;
        if (norm) norm.value = 0.85;
        if (rep) rep.value = 1;

        renderMaterialLibraryGrid();
        renderMaterialPreview();
    }

    function applySelectedLibraryMaterial() {
        if (typeof MATERIAL_CATALOG === 'undefined' || !MATERIAL_CATALOG[selectedMatId]) return;
        const m = MATERIAL_CATALOG[selectedMatId];
        const ov = getMatEditorOverrides();
        pushMatRecent(selectedMatId);

        if (window._selectedWallItem) {
            applyMaterialToWallSurface(window._selectedWallItem, window._selectedWallSurface || 'interior', m.id, ov);
            closeMaterialLibraryModal();
            return;
        }

        state.activeMaterial = m;
        if (typeof updateMaterialUI === 'function') updateMaterialUI();
        closeMaterialLibraryModal();
        if (typeof showToast === 'function') {
            showToast(`Armed ${m.name}. Click any wall face or floor in 3D to apply!`, 'success');
        }
    }

    function onMaterialDragStart(ev, matId) {
        if (ev && ev.dataTransfer) {
            ev.dataTransfer.setData('text/vastu-material-id', matId);
            ev.dataTransfer.effectAllowed = 'copy';
        }
    }

    // ========================================================================
    // Two-Sided Wall Paint Panel Logic
    // ========================================================================
    function getWallSurfaceData(wall, surfaceKey) {
        if (wall && wall.surfaces && wall.surfaces[surfaceKey]) return wall.surfaces[surfaceKey];
        if (wall && wall.customMaterial) return { materialId: wall.customMaterial, color: wall.customColor || '#ffffff', roughness: wall.customRoughness ?? 0.7, metalness: wall.customMetalness ?? 0.05, textureScale: wall.textureScale || 1, textureRotation: wall.textureRotation || 0, normalScale: 0.85, repeatX: 1, repeatY: 1 };
        return { materialId: null, color: '#f8f6f2', roughness: 0.85, metalness: 0.02, textureScale: 1, textureRotation: 0, normalScale: 0.85, repeatX: 1, repeatY: 1 };
    }

    function applyMaterialToWallSurface(wall, surfaceKey, materialId, ov = null) {
        if (!wall) return;
        const m = (materialId && typeof MATERIAL_CATALOG !== 'undefined') ? MATERIAL_CATALOG[materialId] : null;
        if (!wall.surfaces) wall.surfaces = {};
        const prev = wall.surfaces[surfaceKey] || {};
        const ovColLow = (ov && ov.color) ? ov.color.toLowerCase() : '';
        const hasExplicitTint = ov && ov.color && ovColLow !== '#ffffff' && ovColLow !== '#f8f6f2';
        const keepPrevCol = prev.color && prev.color.toLowerCase() !== '#ffffff' && prev.color.toLowerCase() !== '#f8f6f2';
        const resolvedColor = hasExplicitTint
            ? ov.color
            : (m ? (m.maps ? '#ffffff' : (m.colorHex || '#ffffff')) : (keepPrevCol ? prev.color : '#ffffff'));
        const surfPayload = {
            materialId: m ? m.id : (prev.materialId || null),
            source: m ? (m.source || 'Vastu Arc') : (prev.source || 'Custom'),
            color: resolvedColor,
            textureMaps: m ? (m.maps || null) : (prev.textureMaps || null),
            roughness: (ov && ov.roughness !== undefined) ? ov.roughness : (m && m.roughness !== undefined ? m.roughness : (prev.roughness ?? 0.65)),
            metalness: (ov && ov.metalness !== undefined) ? ov.metalness : (m && m.metalness !== undefined ? m.metalness : (prev.metalness ?? 0.05)),
            textureScale: (ov && ov.textureScale) ? ov.textureScale : (prev.textureScale || 1),
            textureRotation: (ov && ov.textureRotation !== undefined) ? ov.textureRotation : (prev.textureRotation || 0),
            normalScale: (ov && ov.normalScale !== undefined) ? ov.normalScale : (prev.normalScale ?? 0.85),
            repeatX: (ov && ov.repeatX) ? ov.repeatX : (prev.repeatX || 1),
            repeatY: (ov && ov.repeatY) ? ov.repeatY : (prev.repeatY || 1),
            surface: surfaceKey
        };
        const wallRun = (typeof window.getCollinearWallRun === 'function') ? window.getCollinearWallRun(wall) : [wall];
        wallRun.forEach(rw => {
            if (!rw.surfaces) rw.surfaces = {};
            rw.surfaces[surfaceKey] = Object.assign({}, surfPayload);
        });
        if (m) pushMatRecent(m.id);
        if (typeof saveHistory === 'function') saveHistory();
        if (typeof saveStateData === 'function') saveStateData();
        window._needs3DRender = true;
        if (typeof generate3D === 'function') generate3D();
        if (typeof draw2D === 'function') draw2D();
        syncWallPaintPanelUI();
    }

    function shiftGlobalNavForRightPanel(panelOpen) {
        const nav = document.getElementById('global-nav-bar');
        if (!nav || nav.dataset.customDragged === '1') return;
        nav.style.left = '';
        nav.style.right = panelOpen ? '21.5rem' : '1rem';
    }

    function openWallPaintPanel(wall, surfaceKey) {
        window._selectedWallItem = wall;
        window._selectedWallSurface = surfaceKey || window._selectedWallSurface || 'interior';
        const panel = document.getElementById('wall-paint-panel');
        if (panel) panel.classList.remove('hidden');
        shiftGlobalNavForRightPanel(true);
        populateWallPaintSelect();
        syncWallPaintPanelUI();
    }

    function closeWallPaintPanel() {
        const panel = document.getElementById('wall-paint-panel');
        if (panel) panel.classList.add('hidden');
        shiftGlobalNavForRightPanel(false);
        window._selectedWallItem = null;
    }

    function initDraggableGlobalNav() {
        const nav = document.getElementById('global-nav-bar');
        const handle = document.getElementById('global-nav-drag');
        if (!nav || !handle) return;
        let dragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        handle.addEventListener('mousedown', (e) => {
            e.preventDefault();
            const parent = nav.offsetParent || document.body;
            const pRect = parent.getBoundingClientRect();
            const nRect = nav.getBoundingClientRect();
            dragging = true;
            startX = e.clientX;
            startY = e.clientY;
            origLeft = nRect.left - pRect.left;
            origTop = nRect.top - pRect.top;
            nav.style.transform = 'none';
            nav.style.right = 'auto';
            nav.style.left = origLeft + 'px';
            nav.style.top = origTop + 'px';
            nav.dataset.customDragged = '1';
        });
        window.addEventListener('mousemove', (e) => {
            if (!dragging) return;
            const parent = nav.offsetParent || document.body;
            const maxX = Math.max(0, parent.clientWidth - nav.offsetWidth);
            const maxY = Math.max(0, parent.clientHeight - nav.offsetHeight);
            const nx = Math.max(0, Math.min(maxX, origLeft + (e.clientX - startX)));
            const ny = Math.max(0, Math.min(maxY, origTop + (e.clientY - startY)));
            nav.style.left = nx + 'px';
            nav.style.top = ny + 'px';
        });
        window.addEventListener('mouseup', () => { dragging = false; });
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initDraggableGlobalNav);
    } else {
        setTimeout(initDraggableGlobalNav, 0);
    }

    function selectWallPaintSurface(surfaceKey) {
        window._selectedWallSurface = surfaceKey;
        syncWallPaintPanelUI();
    }

    function populateWallPaintSelect() {
        const sel = document.getElementById('wp-mat-select');
        const catSel = document.getElementById('wp-cat-select');
        const searchEl = document.getElementById('wp-search');
        if (!sel) return;
        const grp = catSel ? catSel.value : 'All';
        const q = searchEl ? searchEl.value.trim().toLowerCase() : '';
        const list = getAllMaterialsList().filter(m => {
            if (grp !== 'All' && m.materialGroup !== grp) return false;
            if (q && !(m.name || '').toLowerCase().includes(q)) return false;
            return true;
        });
        const curVal = sel.value;
        sel.innerHTML = list.map(m => `<option value="${m.id}">${m.name} (${m.materialGroup})</option>`).join('');
        if (curVal && list.some(m => m.id === curVal)) sel.value = curVal;
    }

    function syncWallPaintPanelUI() {
        const wall = window._selectedWallItem;
        const surfKey = window._selectedWallSurface || 'interior';
        ['interior', 'exterior', 'top', 'edges'].forEach(k => {
            const btn = document.getElementById(`wp-surf-${k}`);
            if (btn) {
                btn.className = k === surfKey
                    ? 'px-2 py-1 rounded-lg text-[11px] font-bold bg-indigo-600 text-white shadow-xs cursor-pointer'
                    : 'px-2 py-1 rounded-lg text-[11px] font-bold bg-gray-100 text-gray-700 hover:bg-indigo-50 cursor-pointer';
            }
        });
        if (!wall) return;
        const data = getWallSurfaceData(wall, surfKey);
        const sel = document.getElementById('wp-mat-select');
        if (sel && data.materialId) sel.value = data.materialId;
        if (sel && !sel._vastuBound) {
            sel._vastuBound = true;
            sel.addEventListener('change', () => {
                const mNew = (sel.value && typeof MATERIAL_CATALOG !== 'undefined') ? MATERIAL_CATALOG[sel.value] : null;
                if (!mNew) return;
                const cEl = document.getElementById('wp-color');
                if (cEl) cEl.value = mNew.colorHex || '#ffffff';
                const rEl = document.getElementById('wp-rough');
                if (rEl && mNew.roughness !== undefined) rEl.value = mNew.roughness;
                const metEl = document.getElementById('wp-metal');
                if (metEl && mNew.metalness !== undefined) metEl.value = mNew.metalness;
                const thEl = document.getElementById('wp-mat-thumb');
                if (thEl) {
                    thEl.style.cssText = mNew.thumbnail
                        ? `background-image:url('${mNew.thumbnail}'); background-size:cover; background-position:center;`
                        : `background-color:${mNew.colorHex || '#e2e8f0'};`;
                }
            });
        }
        const thumb = document.getElementById('wp-mat-thumb');
        const mDef = (data.materialId && typeof MATERIAL_CATALOG !== 'undefined') ? MATERIAL_CATALOG[data.materialId] : null;
        if (thumb) {
            thumb.style.cssText = mDef && mDef.thumbnail
                ? `background-image:url('${mDef.thumbnail}'); background-size:cover; background-position:center;`
                : `background-color:${data.color || (mDef && mDef.colorHex) || '#e2e8f0'};`;
        }
        const setVal = (id, val) => { const e = document.getElementById(id); if (e && val !== undefined && val !== null) e.value = val; };
        setVal('wp-color', data.color || '#ffffff');
        setVal('wp-rough', data.roughness ?? 0.65);
        setVal('wp-metal', data.metalness ?? 0.05);
        setVal('wp-scale', data.textureScale || 1);
        setVal('wp-rot', data.textureRotation || 0);
        setVal('wp-norm', data.normalScale ?? 0.85);
        setVal('wp-repeat', data.repeatX || 1);
    }

    function readWallPaintOverrides() {
        const g = id => document.getElementById(id);
        return {
            color: g('wp-color') ? g('wp-color').value : '#ffffff',
            roughness: g('wp-rough') ? parseFloat(g('wp-rough').value) : 0.65,
            metalness: g('wp-metal') ? parseFloat(g('wp-metal').value) : 0.05,
            textureScale: g('wp-scale') ? parseFloat(g('wp-scale').value) : 1,
            textureRotation: g('wp-rot') ? parseFloat(g('wp-rot').value) : 0,
            normalScale: g('wp-norm') ? parseFloat(g('wp-norm').value) : 0.85,
            repeatX: g('wp-repeat') ? parseFloat(g('wp-repeat').value) : 1,
            repeatY: g('wp-repeat') ? parseFloat(g('wp-repeat').value) : 1
        };
    }

    function applyWallPaintToSelectedSide() {
        const wall = window._selectedWallItem;
        if (!wall) return;
        const sel = document.getElementById('wp-mat-select');
        const matId = sel ? sel.value : null;
        applyMaterialToWallSurface(wall, window._selectedWallSurface || 'interior', matId, readWallPaintOverrides());
    }

    function applyWallPaintToAllSide(surfaceKey) {
        const sel = document.getElementById('wp-mat-select');
        const matId = sel ? sel.value : null;
        const ov = readWallPaintOverrides();
        const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
        const walls = [];
        if (curFloor) {
            if (curFloor.outerWalls) walls.push(...curFloor.outerWalls);
            if (curFloor.partitions) walls.push(...curFloor.partitions);
        }
        walls.forEach(w => {
            if (!w || w.type === 'balcony_wall') return;
            if (!w.surfaces) w.surfaces = {};
            const m = (matId && typeof MATERIAL_CATALOG !== 'undefined') ? MATERIAL_CATALOG[matId] : null;
            w.surfaces[surfaceKey] = {
                materialId: m ? m.id : null,
                source: m ? (m.source || 'Vastu Arc') : 'Custom',
                color: ov.color,
                textureMaps: m ? (m.maps || null) : null,
                roughness: ov.roughness,
                metalness: ov.metalness,
                textureScale: ov.textureScale,
                textureRotation: ov.textureRotation,
                normalScale: ov.normalScale,
                repeatX: ov.repeatX,
                repeatY: ov.repeatY,
                surface: surfaceKey
            };
        });
        if (typeof saveHistory === 'function') saveHistory();
        if (typeof saveStateData === 'function') saveStateData();
        window._needs3DRender = true;
        if (typeof generate3D === 'function') generate3D();
        if (typeof draw2D === 'function') draw2D();
        if (typeof showToast === 'function') showToast(`Applied material to all ${surfaceKey} wall faces!`, 'success');
    }

    function resetSelectedWallSurface() {
        const wall = window._selectedWallItem;
        const surfKey = window._selectedWallSurface || 'interior';
        if (!wall) return;
        if (wall.surfaces && wall.surfaces[surfKey]) {
            delete wall.surfaces[surfKey];
        }
        if (typeof saveHistory === 'function') saveHistory();
        if (typeof saveStateData === 'function') saveStateData();
        window._needs3DRender = true;
        if (typeof generate3D === 'function') generate3D();
        if (typeof draw2D === 'function') draw2D();
        syncWallPaintPanelUI();
    }

    function copyWallSurfaceMaterial() {
        const wall = window._selectedWallItem;
        if (!wall) return;
        copiedSurfaceMaterial = JSON.parse(JSON.stringify(getWallSurfaceData(wall, window._selectedWallSurface || 'interior')));
        if (typeof showToast === 'function') showToast('Copied surface material!', 'info');
    }

    function pasteWallSurfaceMaterial() {
        const wall = window._selectedWallItem;
        if (!wall || !copiedSurfaceMaterial) return;
        const surfKey = window._selectedWallSurface || 'interior';
        if (!wall.surfaces) wall.surfaces = {};
        wall.surfaces[surfKey] = { ...JSON.parse(JSON.stringify(copiedSurfaceMaterial)), surface: surfKey };
        if (typeof saveHistory === 'function') saveHistory();
        if (typeof saveStateData === 'function') saveStateData();
        window._needs3DRender = true;
        if (typeof generate3D === 'function') generate3D();
        if (typeof draw2D === 'function') draw2D();
        syncWallPaintPanelUI();
        if (typeof showToast === 'function') showToast(`Pasted material to ${surfKey} face!`, 'success');
    }

    // ========================================================================
    // Roof & Cutout Interior Surface Paint Panel
    // ========================================================================
    function openRoofPaintPanel(floor, surfaceKey = 'top') {
        window._selectedRoofFloor = floor;
        window._selectedRoofSurface = surfaceKey || 'top';
        const panel = document.getElementById('roof-paint-panel');
        if (panel) panel.classList.remove('hidden');
        const sel = document.getElementById('rp-mat-select');
        if (sel && sel.options.length === 0) {
            const list = getAllMaterialsList();
            sel.innerHTML = '<option value="">Default Roof / Wall</option>' + list.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
        }
        syncRoofPaintPanelUI();
    }

    function closeRoofPaintPanel() {
        const panel = document.getElementById('roof-paint-panel');
        if (panel) panel.classList.add('hidden');
        window._selectedRoofFloor = null;
    }

    function selectRoofPaintSurface(surfaceKey) {
        window._selectedRoofSurface = surfaceKey;
        syncRoofPaintPanelUI();
    }

    function syncRoofPaintPanelUI() {
        const floor = window._selectedRoofFloor;
        const surfKey = window._selectedRoofSurface || 'top';
        ['top', 'bottom', 'front', 'back', 'left', 'right', 'cutout'].forEach(k => {
            const btn = document.getElementById(`rp-surf-${k}`);
            if (btn) {
                btn.className = k === surfKey
                    ? 'px-2 py-1 rounded-lg text-[10px] font-bold bg-indigo-600 text-white shadow-xs cursor-pointer'
                    : 'px-2 py-1 rounded-lg text-[10px] font-bold bg-gray-100 text-gray-700 hover:bg-indigo-50 cursor-pointer';
            }
        });
        if (!floor) return;
        const data = (floor.roofSurfaces && floor.roofSurfaces[surfKey]) || {};
        const setVal = (id, v) => { const e = document.getElementById(id); if (e && v !== undefined && v !== null) e.value = v; };
        setVal('rp-mat-select', data.materialId || '');
        setVal('rp-color', data.color || '#f5f2ec');
        setVal('rp-rough', data.roughness ?? 0.65);
        setVal('rp-metal', data.metalness ?? 0.05);
        setVal('rp-scale', data.textureScale || 1);
        setVal('rp-rot', data.textureRotation || 0);
    }

    function applyRoofPaintToSurface(applyAllOuter = false) {
        const floor = window._selectedRoofFloor;
        if (!floor) return;
        if (!floor.roofSurfaces) floor.roofSurfaces = {};
        const g = id => document.getElementById(id);
        const matId = g('rp-mat-select') ? g('rp-mat-select').value : '';
        const payload = {
            materialId: matId || null,
            color: g('rp-color') ? g('rp-color').value : '#f5f2ec',
            roughness: g('rp-rough') ? parseFloat(g('rp-rough').value) : 0.65,
            metalness: g('rp-metal') ? parseFloat(g('rp-metal').value) : 0.05,
            textureScale: g('rp-scale') ? parseFloat(g('rp-scale').value) : 1,
            textureRotation: g('rp-rot') ? parseFloat(g('rp-rot').value) : 0
        };
        if (applyAllOuter) {
            ['front', 'back', 'left', 'right'].forEach(k => { floor.roofSurfaces[k] = { ...payload }; });
        } else {
            floor.roofSurfaces[window._selectedRoofSurface || 'top'] = payload;
        }
        if (typeof saveHistory === 'function') saveHistory();
        if (typeof saveStateData === 'function') saveStateData();
        window._needs3DRender = true;
        if (typeof generate3D === 'function') generate3D();
    }

    function resetRoofPaintSurface() {
        const floor = window._selectedRoofFloor;
        const surfKey = window._selectedRoofSurface || 'top';
        if (!floor || !floor.roofSurfaces) return;
        delete floor.roofSurfaces[surfKey];
        if (typeof saveHistory === 'function') saveHistory();
        if (typeof saveStateData === 'function') saveStateData();
        window._needs3DRender = true;
        if (typeof generate3D === 'function') generate3D();
        syncRoofPaintPanelUI();
    }

    function populateTopbarMaterialSelect() {
        const sel = document.getElementById('topbar-mat-select');
        if (!sel || sel.options.length > 1) return;
        const list = getAllMaterialsList();
        sel.innerHTML = '<option value="">Quick Material...</option>' + list.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
    }

    function applyTopbarMaterialToSelection() {
        populateTopbarMaterialSelect();
        const sel = document.getElementById('topbar-mat-select');
        const colInp = document.getElementById('topbar-mat-color');
        const matId = sel ? sel.value : '';
        if (!matId) {
            if (typeof openMaterialLibraryModal === 'function') openMaterialLibraryModal();
            return;
        }
        const cat = (typeof MATERIAL_CATALOG !== 'undefined') ? MATERIAL_CATALOG : {};
        const matDef = cat[matId];
        if (!matDef) return;
        const chosenTint = (colInp && colInp.value && colInp.value.toLowerCase() !== '#ffffff') ? colInp.value : null;

        const target = (typeof state !== 'undefined' && state.selectedObj && state.selectedObj.item) || window.selected3DItem;
        if (!target) {
            // No object selected -> activate 3D Paint Mode directly from top bar
            if (typeof state !== 'undefined') state.activeMaterial = matDef;
            if (typeof showToast === 'function') showToast(`Paint Mode active: ${matDef.name}. Click any wall, floor, or roof in 3D!`, 'info');
            return;
        }

        if (typeof saveHistory === 'function') saveHistory();
        const t = target.type || '';
        if (t === 'wall' || t === 'outerWall' || t === 'balcony_wall' || (!t && target.x1 !== undefined)) {
            const ov = chosenTint ? { color: chosenTint } : null;
            applyMaterialToWallSurface(target, window._selectedWallSurface || 'interior', matId, ov);
            if (typeof showToast === 'function') showToast(`Applied ${matDef.name} (preserved reference color)`, 'success');
        } else if (t === 'asset_stair' && typeof setStairPartMaterial === 'function') {
            setStairPartMaterial('tread', matId, chosenTint);
        } else if (t === 'asset_roof') {
            if (!target.roofSurfaces) target.roofSurfaces = {};
            const prevTop = target.roofSurfaces.top || {};
            const keepCol = prevTop.color && prevTop.color.toLowerCase() !== '#ffffff' && prevTop.color.toLowerCase() !== '#f5f2ec';
            target.roofSurfaces.top = {
                materialId: matId,
                color: chosenTint || (keepCol ? prevTop.color : (matDef.maps ? '#ffffff' : matDef.colorHex)),
                roughness: matDef.roughness,
                metalness: matDef.metalness
            };
            if (typeof saveStateData === 'function') saveStateData();
            if (typeof generate3D === 'function') generate3D(true);
            if (typeof showToast === 'function') showToast(`Applied ${matDef.name} to Roof Extent!`, 'success');
        } else {
            target.materialId = matId;
            if (chosenTint) target.customColor = chosenTint;
            if (typeof saveStateData === 'function') saveStateData();
            if (typeof generate3D === 'function') generate3D(true);
            if (typeof draw2D === 'function') draw2D();
            if (typeof showToast === 'function') showToast(`Applied ${matDef.name} to selected model!`, 'success');
        }
    }

    function setMaterialRepeatSettings(mode, scaleVal) {
        if (typeof state === 'undefined') return;
        if (mode) state.materialRepeatMode = mode;
        if (scaleVal !== null && scaleVal !== undefined) state.materialTileScale = parseFloat(scaleVal) || 1;
        if (typeof saveStateData === 'function') saveStateData();
        if (typeof generate3D === 'function') generate3D(true);
        if (typeof showToast === 'function') {
            showToast(`Updated texture tiling: ${state.materialRepeatMode || 'mirror'} (${state.materialTileScale || 1}x)`, 'info');
        }
    }

    document.addEventListener('DOMContentLoaded', populateTopbarMaterialSelect);
    setTimeout(populateTopbarMaterialSelect, 400);

    window.setMaterialRepeatSettings = setMaterialRepeatSettings;
    window.applyTopbarMaterialToSelection = applyTopbarMaterialToSelection;
    window.openRoofPaintPanel = openRoofPaintPanel;
    window.closeRoofPaintPanel = closeRoofPaintPanel;
    window.selectRoofPaintSurface = selectRoofPaintSurface;
    window.applyRoofPaintToSurface = applyRoofPaintToSurface;
    window.resetRoofPaintSurface = resetRoofPaintSurface;
    window.openMaterialLibraryModal = openMaterialLibraryModal;
    window.closeMaterialLibraryModal = closeMaterialLibraryModal;
    window.setMatLibGroup = setMatLibGroup;
    window.toggleMatLibFavorites = toggleMatLibFavorites;
    window.toggleMatLibRecent = toggleMatLibRecent;
    window.toggleMaterialFavorite = toggleMaterialFavorite;
    window.selectMaterialLibraryItem = selectMaterialLibraryItem;
    window.setMatPreviewShape = setMatPreviewShape;
    window.renderMaterialPreview = renderMaterialPreview;
    window.renderMaterialLibraryGrid = renderMaterialLibraryGrid;
    window.applySelectedLibraryMaterial = applySelectedLibraryMaterial;
    window.onMaterialDragStart = onMaterialDragStart;

    window.openWallPaintPanel = openWallPaintPanel;
    window.closeWallPaintPanel = closeWallPaintPanel;
    window.selectWallPaintSurface = selectWallPaintSurface;
    window.populateWallPaintSelect = populateWallPaintSelect;
    window.applyWallPaintToSelectedSide = applyWallPaintToSelectedSide;
    window.applyWallPaintToAllSide = applyWallPaintToAllSide;
    window.resetSelectedWallSurface = resetSelectedWallSurface;
    window.copyWallSurfaceMaterial = copyWallSurfaceMaterial;
    window.pasteWallSurfaceMaterial = pasteWallSurfaceMaterial;
    window.applyMaterialToWallSurface = applyMaterialToWallSurface;
})();
