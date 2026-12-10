/**
 * ============================================================================
 * assetLibraryUI.js - HomeByMe-Inspired 3D Asset Library Modal & Previewer
 * Supports 7 Categories, Subcategories, Search, Favorites, Live 3D Preview,
 * and One-Click Floor Plan Placement.
 * ============================================================================
 */

(function () {
    let activeCategory = 'All';
    let activeSubcategory = 'All';
    let onlyFavorites = false;
    let selectedAssetId = null;
    let previewRenderer = null;
    let previewScene = null;
    let previewCamera = null;
    let previewGroup = null;
    let previewRAF = null;

    const CUSTOM_ASSETS_STORAGE_KEY = 'vastuarc_custom_assets';
    let customImportMode = 'file';
    let pendingCustomModelPath = null;
    let pendingCustomIsBlob = false;

    function loadCustomAssetsFromStorage() {
        try {
            const raw = localStorage.getItem(CUSTOM_ASSETS_STORAGE_KEY);
            if (!raw) return;
            const list = JSON.parse(raw);
            if (!Array.isArray(list) || !Array.isArray(window.VASTU_ASSET_LIBRARY)) return;
            list.forEach(item => {
                if (item && item.id && item.modelPath && !window.VASTU_ASSET_LIBRARY.some(x => x.id === item.id)) {
                    window.VASTU_ASSET_LIBRARY.push(item);
                }
            });
        } catch (e) {
            console.warn('Could not load saved custom assets:', e);
        }
    }

    function saveCustomAssetsToStorage() {
        try {
            const customList = (window.VASTU_ASSET_LIBRARY || []).filter(a => a && a.isCustom && a.modelPath && !a.modelPath.startsWith('blob:'));
            localStorage.setItem(CUSTOM_ASSETS_STORAGE_KEY, JSON.stringify(customList));
            return true;
        } catch (e) {
            console.warn('Custom assets exceed localStorage quota; kept in current session.', e);
            return false;
        }
    }

    loadCustomAssetsFromStorage();

    function getFavorites() {
        try {
            const raw = localStorage.getItem('vastuarc_asset_favorites');
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            return [];
        }
    }

    function saveFavorites(list) {
        try {
            localStorage.setItem('vastuarc_asset_favorites', JSON.stringify(list));
        } catch (e) { console.warn('Could not save asset favorites:', e); }
    }

    function toggleAssetFavorite(id, ev) {
        if (ev) ev.stopPropagation();
        const favs = getFavorites();
        const idx = favs.indexOf(id);
        if (idx >= 0) favs.splice(idx, 1);
        else favs.push(id);
        saveFavorites(favs);
        renderAssetLibraryGrid();
        if (selectedAssetId === id) {
            const item = (window.VASTU_ASSET_LIBRARY || []).find(a => a.id === id);
            if (item) updatePreviewMetadata(item);
        }
    }

    function openAssetLibraryModal() {
        const modal = document.getElementById('asset-library-modal');
        if (!modal) return;
        modal.classList.remove('hidden');
        renderAssetLibraryCategories();
        renderAssetLibraryGrid();
        const lib = window.VASTU_ASSET_LIBRARY || [];
        if (!selectedAssetId && lib.length > 0) {
            selectAssetLibraryItem(lib[0].id);
        } else if (selectedAssetId) {
            selectAssetLibraryItem(selectedAssetId);
        }
    }

    function closeAssetLibraryModal() {
        const modal = document.getElementById('asset-library-modal');
        if (modal) modal.classList.add('hidden');
        if (previewRAF) {
            cancelAnimationFrame(previewRAF);
            previewRAF = null;
        }
    }

    function setAssetLibCategory(cat) {
        activeCategory = cat || 'All';
        activeSubcategory = 'All';
        onlyFavorites = false;
        renderAssetLibraryCategories();
        renderAssetLibraryGrid();
    }

    function setAssetLibSubcategory(sub) {
        activeSubcategory = sub || 'All';
        renderAssetLibrarySubcategories();
        renderAssetLibraryGrid();
    }

    function toggleAssetLibFavoritesFilter() {
        onlyFavorites = !onlyFavorites;
        renderAssetLibraryCategories();
        renderAssetLibraryGrid();
    }

    function renderAssetLibraryCategories() {
        const container = document.getElementById('asset-lib-categories');
        if (!container) return;
        const cats = [
            { name: 'All', icon: 'fa-border-all' },
            { name: 'Custom / Imported', icon: 'fa-cloud-arrow-up' },
            { name: 'Furniture', icon: 'fa-couch' },
            { name: 'Structure & Architecture', icon: 'fa-building' },
            { name: 'Doors & Windows', icon: 'fa-door-open' },
            { name: 'Kitchen', icon: 'fa-kitchen-set' },
            { name: 'Bathroom', icon: 'fa-bath' },
            { name: 'Lighting', icon: 'fa-lightbulb' },
            { name: 'Decoration & Landscape', icon: 'fa-seedling' },
            { name: 'Vehicles & Parking', icon: 'fa-car' }
        ];

        const favActive = onlyFavorites ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-amber-50';
        let html = `
            <button type="button" onclick="toggleAssetLibFavoritesFilter()" class="w-full px-3 py-2 rounded-xl border text-left text-xs font-bold flex items-center justify-between transition cursor-pointer mb-2 ${favActive}">
                <span><i class="fa-solid fa-star text-amber-500 mr-1.5"></i> Favorites</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700">${getFavorites().length}</span>
            </button>
        `;

        html += cats.map(c => {
            const isAct = !onlyFavorites && activeCategory === c.name;
            const cls = isAct
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-gray-700 hover:bg-indigo-50 hover:text-indigo-700';
            return `
                <button type="button" onclick="setAssetLibCategory('${c.name}')" class="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${cls}">
                    <i class="fa-solid ${c.icon} w-4 text-center"></i>
                    <span class="truncate">${c.name}</span>
                </button>
            `;
        }).join('');
        container.innerHTML = html;
        renderAssetLibrarySubcategories();
    }

    function renderAssetLibrarySubcategories() {
        const subEl = document.getElementById('asset-lib-subcategories');
        if (!subEl) return;
        const lib = window.VASTU_ASSET_LIBRARY || [];
        const subs = new Set(['All']);
        lib.forEach(a => {
            if (a.isLowPoly) return;
            if (activeCategory === 'All' || a.category === activeCategory) {
                subs.add(a.subcategory);
            }
        });
        subEl.innerHTML = Array.from(subs).map(s => {
            const isAct = activeSubcategory === s;
            const cls = isAct
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-gray-600 border-gray-200 hover:border-indigo-300 hover:text-indigo-700';
            return `<button type="button" onclick="setAssetLibSubcategory('${s}')" class="px-2.5 py-1 rounded-full border text-[11px] font-bold shrink-0 transition cursor-pointer ${cls}">${s}</button>`;
        }).join('');
    }

    function renderAssetLibraryGrid() {
        const grid = document.getElementById('asset-lib-grid');
        const countEl = document.getElementById('asset-lib-count');
        if (!grid) return;

        const lib = window.VASTU_ASSET_LIBRARY || [];
        const favs = getFavorites();
        const search = (document.getElementById('asset-lib-search')?.value || '').trim().toLowerCase();

        const filtered = lib.filter(a => {
            if (a.isLowPoly) return false;
            if (onlyFavorites && !favs.includes(a.id)) return false;
            if (!onlyFavorites && activeCategory !== 'All' && a.category !== activeCategory) return false;
            if (activeSubcategory !== 'All' && a.subcategory !== activeSubcategory) return false;
            if (search && !a.name.toLowerCase().includes(search) && !a.subcategory.toLowerCase().includes(search) && !a.category.toLowerCase().includes(search) && !(a.source || '').toLowerCase().includes(search)) return false;
            return true;
        });

        if (countEl) countEl.textContent = `${filtered.length} Assets`;

        if (filtered.length === 0) {
            grid.innerHTML = `<div class="col-span-3 text-center py-12 text-sm text-gray-400 italic">No matching assets found.</div>`;
            return;
        }

        grid.innerHTML = filtered.map(a => {
            const isSel = selectedAssetId === a.id;
            const isFav = favs.includes(a.id);
            const borderCls = isSel ? 'ring-2 ring-indigo-600 border-indigo-500 bg-indigo-50/40' : 'border-gray-200 bg-white hover:border-indigo-300 hover:shadow-md';
            const thumbHtml = a.thumbnail
                ? `<div class="w-12 h-12 rounded-xl bg-slate-100 border border-gray-200 flex items-center justify-center overflow-hidden shrink-0">
                       <img src="${a.thumbnail}" alt="${a.name}" loading="lazy" class="w-11 h-11 object-contain" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block';">
                       <i class="fa-solid ${a.icon} hidden text-base" style="color:${a.colorHex};"></i>
                   </div>`
                : `<div class="w-12 h-12 rounded-xl flex items-center justify-center text-base shadow-inner shrink-0" style="background-color:${a.accentHex}; color:${a.colorHex};">
                       <i class="fa-solid ${a.icon}"></i>
                   </div>`;
            const badgeLabel = a.modelPath
                ? ((/\.(obj)(\?|#|$)/i.test(a.modelPath) || /^data:(model\/obj|text\/plain)/i.test(a.modelPath)) ? 'OBJ' : 'GLB')
                : 'PBR';
            const delBtn = a.isCustom
                ? `<button type="button" onclick="removeCustomLibraryAsset('${a.id}', event)" class="text-xs p-1 rounded-full text-rose-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer" title="Remove Custom Asset"><i class="fa-solid fa-trash-can"></i></button>`
                : '';
            return `
                <div onclick="selectAssetLibraryItem('${a.id}')" class="rounded-xl border p-3 transition cursor-pointer flex flex-col justify-between ${borderCls}">
                    <div>
                        <div class="flex items-start justify-between gap-2 mb-2">
                            ${thumbHtml}
                            <div class="flex items-center gap-0.5">
                                ${delBtn}
                                <button type="button" onclick="toggleAssetFavorite('${a.id}', event)" class="text-sm p-1 rounded-full hover:bg-amber-50 transition cursor-pointer" title="Favorite">
                                    <i class="${isFav ? 'fa-solid text-amber-500' : 'fa-regular text-gray-300'} fa-star"></i>
                                </button>
                            </div>
                        </div>
                        <div class="text-xs font-bold text-gray-800 leading-snug mb-0.5">${a.name}</div>
                        <div class="text-[10px] text-indigo-600 font-semibold">${a.subcategory}</div>
                    </div>
                    <div class="mt-2 pt-2 border-t border-gray-100 flex items-center justify-between text-[10px] text-gray-500">
                        <span>${a.widthFt}' × ${a.depthFt}' × ${a.heightFt}'</span>
                        <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">${badgeLabel}</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    function updatePreviewMetadata(item) {
        const titleEl = document.getElementById('asset-preview-name');
        const subEl = document.getElementById('asset-preview-sub');
        const dimsEl = document.getElementById('asset-preview-dims');
        const metaEl = document.getElementById('asset-preview-meta');
        if (titleEl) titleEl.textContent = item.name;
        if (subEl) subEl.textContent = `${item.category} · ${item.subcategory}`;
        if (dimsEl) dimsEl.textContent = `${item.widthFt} ft × ${item.depthFt} ft × ${item.heightFt} ft (${item.width}m × ${item.depth}m × ${item.height}m)`;
        if (metaEl) metaEl.textContent = `Source: ${item.source} · License: ${item.license}`;
    }

    function initPreviewViewport() {
        const container = document.getElementById('asset-preview-canvas');
        if (!container || typeof THREE === 'undefined') return false;
        if (!previewRenderer) {
            previewRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
            previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            previewRenderer.outputEncoding = THREE.sRGBEncoding;
            previewRenderer.toneMapping = THREE.ACESFilmicToneMapping;
            previewRenderer.toneMappingExposure = 0.9;
            container.innerHTML = '';
            container.appendChild(previewRenderer.domElement);

            previewScene = new THREE.Scene();
            previewCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
            previewCamera.position.set(16, 13, 18);
            previewCamera.lookAt(0, 3, 0);

            const amb = new THREE.AmbientLight(0xffffff, 0.55);
            const key = new THREE.DirectionalLight(0xfff5e4, 0.95);
            key.position.set(15, 25, 18);
            const fill = new THREE.DirectionalLight(0xdbeafe, 0.45);
            fill.position.set(-14, 10, -12);
            previewScene.add(amb, key, fill);

            const grid = new THREE.GridHelper(24, 12, 0xcbd5e1, 0xe2e8f0);
            previewScene.add(grid);

            previewGroup = new THREE.Group();
            previewScene.add(previewGroup);
        }

        const w = container.clientWidth || 260;
        const h = container.clientHeight || 210;
        previewRenderer.setSize(w, h);
        previewCamera.aspect = w / Math.max(1, h);
        previewCamera.updateProjectionMatrix();
        return true;
    }

    function clearPreviewGroup() {
        if (!previewGroup) return;
        while (previewGroup.children.length > 0) {
            const child = previewGroup.children[0];
            previewGroup.remove(child);
            if (child.userData && child.userData._disposeOnClear) {
                child.traverse(node => {
                    if (node.geometry && typeof node.geometry.dispose === 'function') {
                        node.geometry.dispose();
                    }
                    if (node.material) {
                        const mats = Array.isArray(node.material) ? node.material : [node.material];
                        mats.forEach(m => {
                            if (m && typeof m.dispose === 'function') m.dispose();
                        });
                    }
                });
            }
        }
    }

    function render3DAssetPreview(item) {
        if (!initPreviewViewport() || !previewGroup) return;
        render3DAssetPreview._reqToken = (render3DAssetPreview._reqToken || 0) + 1;
        const reqToken = render3DAssetPreview._reqToken;

        const loaderBadge = document.getElementById('asset-preview-loading');
        if (loaderBadge) {
            loaderBadge.textContent = 'Loading 3D model...';
            loaderBadge.style.color = '';
        }
        clearPreviewGroup();
        previewGroup.rotation.y = 0;

        const ppf3D = (state.pixelsPerFoot || 15) * 0.5;
        const wU = item.widthFt * ppf3D;
        const dU = item.depthFt * ppf3D;
        const hU = item.heightFt * ppf3D;

        const showFallbackPreview = () => {
            if (loaderBadge) loaderBadge.classList.add('hidden');
            if (typeof create3DFurniture === 'function' && item.drawMode && item.drawMode.startsWith('furn_')) {
                const fakeAsset = {
                    type: item.drawMode,
                    subType: item.subType,
                    x1: -item.widthFt * (state.pixelsPerFoot || 15) * 0.5,
                    y1: 0,
                    x2: item.widthFt * (state.pixelsPerFoot || 15) * 0.5,
                    y2: 0
                };
                create3DFurniture(fakeAsset, 0.5, ppf3D, previewGroup, null);
                // Center previewGroup
                const box = new THREE.Box3().setFromObject(previewGroup);
                const ctr = new THREE.Vector3();
                box.getCenter(ctr);
                previewGroup.children.forEach(c => {
                    c.position.x -= ctr.x;
                    c.position.z -= ctr.z;
                    c.userData._disposeOnClear = true;
                });
            } else {
                const mat = new THREE.MeshStandardMaterial({ color: item.colorHex || '#64748b', roughness: 0.45, metalness: 0.1 });
                const mesh = new THREE.Mesh(new THREE.BoxGeometry(wU, hU, dU), mat);
                mesh.position.y = hU / 2;
                mesh.userData._disposeOnClear = true;
                previewGroup.add(mesh);
            }
            const maxDim = Math.max(wU, dU, hU, 8);
            previewCamera.position.set(maxDim * 1.4, maxDim * 1.05, maxDim * 1.55);
            previewCamera.lookAt(0, hU * 0.4, 0);
        };

        const showPreviewError = (msg) => {
            clearPreviewGroup();
            if (loaderBadge) {
                loaderBadge.textContent = msg;
                loaderBadge.style.color = '#f87171';
                loaderBadge.classList.remove('hidden');
            }
        };

        if (item.modelPath && window.VastuAssetLoader) {
            if (loaderBadge) loaderBadge.classList.remove('hidden');
            window.VastuAssetLoader.loadModel(item.modelPath, { w: wU, d: dU, h: hU }).then(model => {
                if (reqToken !== render3DAssetPreview._reqToken || selectedAssetId !== item.id) {
                    return;
                }
                if (model) {
                    if (loaderBadge) loaderBadge.classList.add('hidden');
                    clearPreviewGroup();
                    previewGroup.add(model);
                    const maxDim = Math.max(wU, dU, hU, 8);
                    previewCamera.position.set(maxDim * 1.4, maxDim * 1.05, maxDim * 1.55);
                    previewCamera.lookAt(0, hU * 0.4, 0);
                } else {
                    const isFileProtocol = window.location && window.location.protocol === 'file:';
                    const detail = typeof window.VastuAssetLoader.getLastError === 'function'
                        ? window.VastuAssetLoader.getLastError(item.modelPath)
                        : null;
                    showPreviewError(isFileProtocol
                        ? 'Preview requires local HTTP server (file:// blocks GLB).'
                        : `Failed to load GLB (${item.modelPath})${detail ? ': ' + detail : ''}`);
                }
            });
        } else if (item.modelPath) {
            showPreviewError('VastuAssetLoader is unavailable.');
        } else {
            showFallbackPreview();
        }

        if (!previewRAF) {
            const animatePreview = () => {
                const modal = document.getElementById('asset-library-modal');
                if (!modal || modal.classList.contains('hidden')) {
                    previewRAF = null;
                    return;
                }
                if (previewGroup) previewGroup.rotation.y += 0.008;
                previewRenderer.render(previewScene, previewCamera);
                previewRAF = requestAnimationFrame(animatePreview);
            };
            previewRAF = requestAnimationFrame(animatePreview);
        }
    }

    function selectAssetLibraryItem(id) {
        selectedAssetId = id;
        const item = (window.VASTU_ASSET_LIBRARY || []).find(a => a.id === id);
        if (!item) return;
        renderAssetLibraryGrid();
        updatePreviewMetadata(item);
        render3DAssetPreview(item);
    }

    function placeSelectedLibraryAsset() {
        const item = (window.VASTU_ASSET_LIBRARY || []).find(a => a.id === selectedAssetId);
        if (!item) return;
        closeAssetLibraryModal();

        // Switch to 2D Plan so user can place directly on floor plan
        if (typeof switchView === 'function' && state.currentView !== '2d') {
            switchView('2d');
        }

        // Route to appropriate workflow step and configure subType
        if (item.drawMode === 'door' || item.drawMode === 'window' || item.drawMode === 'wall' || item.drawMode === 'balcony_wall') {
            if (typeof goToStep === 'function') goToStep(3);
            if (item.drawMode === 'door' && item.subType) {
                const sel = document.getElementById('door-sub-type');
                if (sel) { sel.value = item.subType; if (typeof onDoorSubTypeChange === 'function') onDoorSubTypeChange(item.subType); }
            } else if (item.drawMode === 'window' && item.subType) {
                const sel = document.getElementById('window-sub-type');
                if (sel) { sel.value = item.subType; if (typeof onWindowSubTypeChange === 'function') onWindowSubTypeChange(item.subType); }
            }
        } else if (item.drawMode === 'asset_slab' || item.drawMode === 'asset_stair' || item.drawMode === 'asset_pillar' || item.drawMode === 'asset_void' || item.drawMode === 'asset_roof') {
            if (typeof goToStep === 'function') goToStep(4);
        } else if (item.drawMode && item.drawMode.startsWith('mep_')) {
            if (typeof goToStep === 'function') goToStep(5);
            if (typeof switchStep5Tab === 'function') switchStep5Tab('mep');
        } else {
            if (typeof goToStep === 'function') goToStep(5);
            if (typeof switchStep5Tab === 'function') switchStep5Tab('furniture');
        }

        state.pendingLibraryAsset = item;
        if (typeof setDrawMode === 'function') setDrawMode(item.drawMode);
        if (typeof showToast === 'function') {
            showToast(`Selected "${item.name}" (${item.widthFt}' × ${item.depthFt}'). Click on the 2D plan to place.`, 'success');
        }
    }

    function setCustomImportStatus(msg, type = 'info') {
        const el = document.getElementById('custom-asset-status');
        if (!el) return;
        if (!msg) {
            el.classList.add('hidden');
            el.textContent = '';
            return;
        }
        el.classList.remove('hidden', 'bg-emerald-50', 'text-emerald-700', 'bg-rose-50', 'text-rose-700', 'bg-slate-100', 'text-slate-700');
        if (type === 'error') el.classList.add('bg-rose-50', 'text-rose-700');
        else if (type === 'success') el.classList.add('bg-emerald-50', 'text-emerald-700');
        else el.classList.add('bg-slate-100', 'text-slate-700');
        el.textContent = msg;
    }

    function openCustomAssetImportModal() {
        const modal = document.getElementById('custom-asset-import-modal');
        if (!modal) return;
        pendingCustomModelPath = null;
        pendingCustomIsBlob = false;
        const fileIn = document.getElementById('custom-asset-file-input');
        const urlIn = document.getElementById('custom-asset-url-input');
        const nameIn = document.getElementById('custom-asset-name');
        const fileNameEl = document.getElementById('custom-asset-file-name');
        if (fileIn) fileIn.value = '';
        if (urlIn) urlIn.value = '';
        if (nameIn) nameIn.value = '';
        if (fileNameEl) { fileNameEl.textContent = ''; fileNameEl.classList.add('hidden'); }
        const ceilEl = document.getElementById('custom-asset-ceiling');
        if (ceilEl) ceilEl.checked = false;
        setCustomImportStatus('');
        switchCustomImportTab('file');
        modal.classList.remove('hidden');
    }

    function closeCustomAssetImportModal() {
        const modal = document.getElementById('custom-asset-import-modal');
        if (modal) modal.classList.add('hidden');
    }

    function switchCustomImportTab(mode) {
        customImportMode = (mode === 'url') ? 'url' : 'file';
        const tabFile = document.getElementById('tab-import-file');
        const tabUrl = document.getElementById('tab-import-url');
        const panelFile = document.getElementById('panel-import-file');
        const panelUrl = document.getElementById('panel-import-url');
        if (customImportMode === 'file') {
            if (tabFile) tabFile.className = 'py-2 rounded-lg font-bold bg-white text-emerald-700 shadow-xs transition cursor-pointer flex items-center justify-center gap-1.5';
            if (tabUrl) tabUrl.className = 'py-2 rounded-lg font-bold text-gray-600 hover:text-gray-900 transition cursor-pointer flex items-center justify-center gap-1.5';
            if (panelFile) panelFile.classList.remove('hidden');
            if (panelUrl) panelUrl.classList.add('hidden');
        } else {
            if (tabUrl) tabUrl.className = 'py-2 rounded-lg font-bold bg-white text-emerald-700 shadow-xs transition cursor-pointer flex items-center justify-center gap-1.5';
            if (tabFile) tabFile.className = 'py-2 rounded-lg font-bold text-gray-600 hover:text-gray-900 transition cursor-pointer flex items-center justify-center gap-1.5';
            if (panelUrl) panelUrl.classList.remove('hidden');
            if (panelFile) panelFile.classList.add('hidden');
        }
        setCustomImportStatus('');
    }

    function applyAutoDetectedBounds(modelPath) {
        if (!window.VastuAssetLoader || typeof window.VastuAssetLoader.getModelNaturalBounds !== 'function') return;
        const b = window.VastuAssetLoader.getModelNaturalBounds(modelPath);
        if (!b) return;
        const maxSide = Math.max(b.x, b.y, b.z, 0.001);
        let wFt, dFt, hFt;
        // Architectural GLBs exported in meters (1.8m - 80m) convert directly 1:1 to feet
        if (maxSide >= 1.8 && maxSide <= 80) {
            const mToFt = 3.28084;
            wFt = Math.max(0.5, +(b.x * mToFt).toFixed(1));
            dFt = Math.max(0.5, +(b.z * mToFt).toFixed(1));
            hFt = Math.max(0.3, +(b.y * mToFt).toFixed(1));
        } else {
            const targetMaxFt = 3.5;
            wFt = Math.max(0.5, +(b.x / maxSide * targetMaxFt).toFixed(1));
            dFt = Math.max(0.5, +(b.z / maxSide * targetMaxFt).toFixed(1));
            hFt = Math.max(0.3, +(b.y / maxSide * targetMaxFt).toFixed(1));
        }
        const wEl = document.getElementById('custom-asset-width');
        const dEl = document.getElementById('custom-asset-depth');
        const hEl = document.getElementById('custom-asset-height');
        if (wEl) wEl.value = wFt;
        if (dEl) dEl.value = dFt;
        if (hEl) hEl.value = hFt;
    }

    function handleCustomAssetFileSelect(input) {
        const file = input && input.files && input.files[0];
        if (!file) return;
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        if (!['glb', 'gltf', 'obj'].includes(ext)) {
            setCustomImportStatus('Unsupported file format. Please select a .glb, .gltf, or .obj file.', 'error');
            return;
        }
        const fileNameEl = document.getElementById('custom-asset-file-name');
        if (fileNameEl) {
            fileNameEl.textContent = `${file.name} (${(file.size / 1024).toFixed(0)} KB)`;
            fileNameEl.classList.remove('hidden');
        }
        const nameIn = document.getElementById('custom-asset-name');
        if (nameIn && !nameIn.value.trim()) {
            nameIn.value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        }

        setCustomImportStatus('Reading and parsing 3D model...', 'info');
        const finishLoad = (modelPath, isBlob) => {
            pendingCustomModelPath = modelPath;
            pendingCustomIsBlob = isBlob;
            if (window.VastuAssetLoader) {
                window.VastuAssetLoader.loadModel(modelPath).then(grp => {
                    if (grp) {
                        applyAutoDetectedBounds(modelPath);
                        setCustomImportStatus('Model loaded! Verify dimensions and click Import & Add to Library.', 'success');
                    } else {
                        const err = window.VastuAssetLoader.getLastError(modelPath) || 'Could not parse 3D geometry.';
                        setCustomImportStatus(`Failed to parse model: ${err}`, 'error');
                        pendingCustomModelPath = null;
                    }
                });
            }
        };

        if (file.size <= 3.5 * 1024 * 1024) {
            const reader = new FileReader();
            reader.onload = () => {
                let dataUrl = String(reader.result || '');
                if (ext === 'obj' && dataUrl.startsWith('data:') && !dataUrl.startsWith('data:model/obj')) {
                    dataUrl = dataUrl.replace(/^data:[^;]+;/, 'data:model/obj;');
                }
                finishLoad(dataUrl, false);
            };
            reader.onerror = () => setCustomImportStatus('Failed to read local file.', 'error');
            reader.readAsDataURL(file);
        } else {
            const blobUrl = URL.createObjectURL(file) + (ext === 'obj' ? '#.obj' : '#.glb');
            finishLoad(blobUrl, true);
        }
    }

    function onCustomAssetUrlChange(val) {
        const nameIn = document.getElementById('custom-asset-name');
        if (nameIn && !nameIn.value.trim() && val) {
            const clean = val.split('?')[0].split('#')[0];
            const base = clean.split('/').pop() || '';
            if (base) nameIn.value = decodeURIComponent(base.replace(/\.[^.]+$/, '')).replace(/[_-]+/g, ' ');
        }
    }

    async function submitCustomAssetImport() {
        const btn = document.getElementById('btn-submit-custom-asset');
        const name = (document.getElementById('custom-asset-name')?.value || '').trim() || 'Custom 3D Asset';
        const category = document.getElementById('custom-asset-category')?.value || 'Custom / Imported';
        const widthFt = Math.max(0.3, parseFloat(document.getElementById('custom-asset-width')?.value) || 3.0);
        const depthFt = Math.max(0.3, parseFloat(document.getElementById('custom-asset-depth')?.value) || 2.0);
        const heightFt = Math.max(0.2, parseFloat(document.getElementById('custom-asset-height')?.value) || 3.0);
        const ceilingMount = !!document.getElementById('custom-asset-ceiling')?.checked;

        let modelPath = pendingCustomModelPath;
        if (customImportMode === 'url') {
            const urlVal = (document.getElementById('custom-asset-url-input')?.value || '').trim();
            if (!urlVal || !/^https?:\/\//i.test(urlVal)) {
                setCustomImportStatus('Please enter a valid http:// or https:// 3D model URL.', 'error');
                return;
            }
            modelPath = urlVal;
        } else if (!modelPath) {
            setCustomImportStatus('Please choose a .glb, .gltf, or .obj file first.', 'error');
            return;
        }

        if (btn) btn.disabled = true;
        setCustomImportStatus('Loading & validating 3D model...', 'info');

        try {
            if (window.VastuAssetLoader) {
                const grp = await window.VastuAssetLoader.loadModel(modelPath);
                if (!grp) {
                    const detail = window.VastuAssetLoader.getLastError(modelPath) || 'Check URL, CORS headers, or file format.';
                    setCustomImportStatus(`Import failed: ${detail}`, 'error');
                    if (btn) btn.disabled = false;
                    return;
                }
                if (customImportMode === 'url') applyAutoDetectedBounds(modelPath);
            }

            const ftToM = 0.3048;
            const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const newItem = {
                id,
                name,
                category,
                subcategory: customImportMode === 'url' ? 'External URL' : 'Uploaded File',
                drawMode: 'furn_table',
                widthFt,
                depthFt,
                heightFt,
                width: +(widthFt * ftToM).toFixed(2),
                depth: +(depthFt * ftToM).toFixed(2),
                height: +(heightFt * ftToM).toFixed(2),
                icon: 'fa-cube',
                subType: 'custom_import',
                colorHex: '#059669',
                accentHex: '#d1fae5',
                modelPath,
                ceilingMount,
                isCustom: true,
                source: customImportMode === 'url' ? 'External URL' : 'User Upload',
                license: 'User Provided'
            };

            if (!Array.isArray(window.VASTU_ASSET_LIBRARY)) window.VASTU_ASSET_LIBRARY = [];
            window.VASTU_ASSET_LIBRARY.unshift(newItem);
            saveCustomAssetsToStorage();

            closeCustomAssetImportModal();
            activeCategory = category;
            activeSubcategory = 'All';
            onlyFavorites = false;
            renderAssetLibraryCategories();
            selectAssetLibraryItem(id);

            if (typeof showToast === 'function') {
                showToast(`Added "${name}" to ${category}! Click "Place in Floor Plan" to use it.`, 'success');
            }
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    function removeCustomLibraryAsset(id, ev) {
        if (ev) ev.stopPropagation();
        if (!Array.isArray(window.VASTU_ASSET_LIBRARY)) return;
        const idx = window.VASTU_ASSET_LIBRARY.findIndex(a => a && a.id === id && a.isCustom);
        if (idx < 0) return;
        window.VASTU_ASSET_LIBRARY.splice(idx, 1);
        saveCustomAssetsToStorage();
        if (selectedAssetId === id) {
            selectedAssetId = window.VASTU_ASSET_LIBRARY[0] ? window.VASTU_ASSET_LIBRARY[0].id : null;
        }
        renderAssetLibraryGrid();
        if (selectedAssetId) selectAssetLibraryItem(selectedAssetId);
    }

    window.openAssetLibraryModal = openAssetLibraryModal;
    window.closeAssetLibraryModal = closeAssetLibraryModal;
    window.setAssetLibCategory = setAssetLibCategory;
    window.setAssetLibSubcategory = setAssetLibSubcategory;
    window.toggleAssetLibFavoritesFilter = toggleAssetLibFavoritesFilter;
    window.toggleAssetFavorite = toggleAssetFavorite;
    window.selectAssetLibraryItem = selectAssetLibraryItem;
    window.placeSelectedLibraryAsset = placeSelectedLibraryAsset;
    window.openCustomAssetImportModal = openCustomAssetImportModal;
    window.closeCustomAssetImportModal = closeCustomAssetImportModal;
    window.switchCustomImportTab = switchCustomImportTab;
    window.handleCustomAssetFileSelect = handleCustomAssetFileSelect;
    window.onCustomAssetUrlChange = onCustomAssetUrlChange;
    window.submitCustomAssetImport = submitCustomAssetImport;
    window.removeCustomLibraryAsset = removeCustomLibraryAsset;
})();
