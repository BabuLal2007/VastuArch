/**
 * ============================================================================
 * mobile.js - Mobile/Tablet Responsive Drawers, Bottom Sheets & PWA Controller
 * ============================================================================
 */
(function () {
    'use strict';

    let deferredInstallPrompt = null;

    function isMobileViewport() {
        return window.innerWidth < 768;
    }

    function isTabletOrMobileViewport() {
        return window.innerWidth < 1024;
    }

    function isMobileDeviceProfile() {
        const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
        const lowMem = navigator.deviceMemory && navigator.deviceMemory <= 4;
        return window.innerWidth < 768 || (coarse && window.innerWidth < 1024) || (coarse && lowMem);
    }

    function triggerViewportResize() {
        requestAnimationFrame(() => {
            if (typeof resizeCanvas === 'function') resizeCanvas();
            if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
            window.dispatchEvent(new Event('resize'));
        });
    }

    function toggleSidebarDrawer(forceOpen) {
        const sidebar = document.getElementById('workspace-sidebar');
        const backdrop = document.getElementById('mobile-drawer-backdrop');
        if (!sidebar) return;

        const isOpen = sidebar.classList.contains('drawer-open');
        const nextOpen = (forceOpen !== undefined) ? !!forceOpen : !isOpen;

        sidebar.classList.toggle('drawer-open', nextOpen);
        if (backdrop) backdrop.classList.toggle('hidden', !nextOpen);
        if (nextOpen) toggleMobileMoreSheet(false);
        triggerViewportResize();
    }

    function toggleMobileMoreSheet(forceOpen) {
        const sheet = document.getElementById('mobile-more-sheet');
        if (!sheet) return;
        const isOpen = !sheet.classList.contains('hidden');
        const nextOpen = (forceOpen !== undefined) ? !!forceOpen : !isOpen;
        sheet.classList.toggle('hidden', !nextOpen);
        if (nextOpen) {
            const sidebar = document.getElementById('workspace-sidebar');
            const backdrop = document.getElementById('mobile-drawer-backdrop');
            if (sidebar) sidebar.classList.remove('drawer-open');
            if (backdrop) backdrop.classList.add('hidden');
        }
    }

    function syncMobileBottomNav(viewName) {
        const view = viewName || (typeof state !== 'undefined' && state.currentView) || '2d';
        const map = {
            '2d': 'mob-nav-2d',
            '3d': 'mob-nav-3d',
            'walk': 'mob-nav-3d'
        };
        ['mob-nav-tools', 'mob-nav-2d', 'mob-nav-3d', 'mob-nav-assets', 'mob-nav-more'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            const active = map[view] === id;
            el.classList.toggle('mob-nav-active', active);
        });
        // Update tablet/mobile sidebar toggle label if present
        const stepBadge = document.getElementById('mobile-step-pill');
        if (stepBadge && typeof state !== 'undefined') {
            stepBadge.textContent = `Step ${state.step || 1}/6`;
        }
    }

    function syncResponsiveWorkspaceState() {
        const sidebar = document.getElementById('workspace-sidebar');
        const backdrop = document.getElementById('mobile-drawer-backdrop');
        if (!isTabletOrMobileViewport()) {
            if (sidebar) sidebar.classList.remove('drawer-open');
            if (backdrop) backdrop.classList.add('hidden');
            toggleMobileMoreSheet(false);
        }
        syncMobileBottomNav();
    }

    // Wrap switchView & placeSelectedLibraryAsset & openWorkspace to keep mobile UX seamless
    function installResponsiveHooks() {
        if (typeof window.switchView === 'function' && !window.switchView._mobileWrapped) {
            const origSwitchView = window.switchView;
            window.switchView = function (viewName) {
                const res = origSwitchView.apply(this, arguments);
                syncMobileBottomNav(viewName);
                if (isTabletOrMobileViewport()) {
                    toggleSidebarDrawer(false);
                    toggleMobileMoreSheet(false);
                }
                return res;
            };
            window.switchView._mobileWrapped = true;
        }

        if (typeof window.updateUI === 'function' && !window.updateUI._mobileWrapped) {
            const origUpdateUI = window.updateUI;
            window.updateUI = function () {
                const res = origUpdateUI.apply(this, arguments);
                syncMobileBottomNav();
                return res;
            };
            window.updateUI._mobileWrapped = true;
        }

        if (typeof window.placeSelectedLibraryAsset === 'function' && !window.placeSelectedLibraryAsset._mobileWrapped) {
            const origPlace = window.placeSelectedLibraryAsset;
            window.placeSelectedLibraryAsset = function () {
                const res = origPlace.apply(this, arguments);
                if (isTabletOrMobileViewport()) toggleSidebarDrawer(false);
                return res;
            };
            window.placeSelectedLibraryAsset._mobileWrapped = true;
        }
    }

    // ========================================================================
    // PWA Service Worker Registration, Update Banner & Install Prompt
    // ========================================================================
    function showPWAUpdateBanner(waitingWorker) {
        let banner = document.getElementById('pwa-update-banner');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'pwa-update-banner';
            banner.className = 'fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-[9995] bg-[#0b1219] text-white border border-cyan-400/50 rounded-2xl shadow-2xl px-4 py-2.5 flex items-center gap-3 text-xs';
            banner.innerHTML = `
                <i class="fa-solid fa-sparkles text-[#08D5E8]"></i>
                <span class="font-semibold">A new version of Vastu Arch is ready.</span>
                <button type="button" id="pwa-update-reload-btn" class="px-3 py-1 rounded-lg bg-[#08D5E8] hover:bg-cyan-300 text-[#050A0E] font-extrabold cursor-pointer">Update</button>
                <button type="button" id="pwa-update-dismiss-btn" class="text-slate-400 hover:text-white px-1 cursor-pointer" aria-label="Dismiss">&times;</button>
            `;
            document.body.appendChild(banner);
        }
        const btn = document.getElementById('pwa-update-reload-btn');
        const dismiss = document.getElementById('pwa-update-dismiss-btn');
        if (btn) {
            btn.onclick = () => {
                if (waitingWorker) waitingWorker.postMessage({ type: 'SKIP_WAITING' });
                banner.remove();
            };
        }
        if (dismiss) dismiss.onclick = () => banner.remove();
    }

    function updatePWAInstallButtons(visible) {
        ['btn-pwa-install', 'mob-btn-pwa-install'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.toggle('hidden', !visible);
        });
    }

    async function triggerPWAInstall() {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        try {
            await deferredInstallPrompt.userChoice;
        } catch (e) {}
        deferredInstallPrompt = null;
        updatePWAInstallButtons(false);
    }

    function registerVastuPWA() {
        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            deferredInstallPrompt = e;
            updatePWAInstallButtons(true);
        });

        window.addEventListener('appinstalled', () => {
            deferredInstallPrompt = null;
            updatePWAInstallButtons(false);
            if (typeof showToast === 'function') showToast('Vastu Arch installed on your device!', 'success');
        });

        if (!('serviceWorker' in navigator)) return;
        if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;

        navigator.serviceWorker.register('./sw.js').then((reg) => {
            if (reg.waiting) showPWAUpdateBanner(reg.waiting);
            reg.addEventListener('updatefound', () => {
                const nw = reg.installing;
                if (!nw) return;
                nw.addEventListener('statechange', () => {
                    if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                        showPWAUpdateBanner(nw);
                    }
                });
            });
        }).catch((err) => {
            console.warn('Service worker registration skipped:', err && err.message);
        });

        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (refreshing) return;
            refreshing = true;
            window.location.reload();
        });
    }

    window.addEventListener('resize', syncResponsiveWorkspaceState);
    window.addEventListener('orientationchange', () => setTimeout(triggerViewportResize, 220));

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            installResponsiveHooks();
            syncResponsiveWorkspaceState();
            registerVastuPWA();
        });
    } else {
        installResponsiveHooks();
        syncResponsiveWorkspaceState();
        registerVastuPWA();
    }
    window.addEventListener('load', installResponsiveHooks);

    window.isMobileViewport = isMobileViewport;
    window.isTabletOrMobileViewport = isTabletOrMobileViewport;
    window.isMobileDeviceProfile = isMobileDeviceProfile;
    window.toggleSidebarDrawer = toggleSidebarDrawer;
    window.toggleMobileMoreSheet = toggleMobileMoreSheet;
    window.syncMobileBottomNav = syncMobileBottomNav;
    window.triggerPWAInstall = triggerPWAInstall;
})();
