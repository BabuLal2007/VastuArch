/**
 * ============================================================================
 * renderer3d.js - Three.js 3D Scene Setup, Mesh Generation & Walkthrough Controls
 * ============================================================================
 */

var webglContainer = null;
var scene = null;
var camera = null;
var renderer = null;
var orbitControls = null;
var walkthroughControls = null;
var houseGroup = null;
window.houseGroup = null;
window.scene = null;
window.camera = null;
window.renderer = null;

let isWalkthroughMode = false;
let moveForward = false, moveBackward = false, moveLeft = false, moveRight = false;
let prevTime = performance.now();
let velocity = null;
let direction = null;
let headBobTimer = 0;

// Walkthrough Physics, Collision & Interaction State
let collidableWalls = [];
let collidableMeshBoxes = [];
let interactiveDoors = [];
let interactiveCabinets = [];
let interactiveWardrobes = [];
let staircaseZones = [];
let activeNearestDoor = null;
let playerBaseY = 0;
let animatedFanRotors = [];

// 3D Direct Manipulation & Transform Gizmo State
let selected3DItem = null;
let selected3DFloor = null;
let selected3DType = null;
let gizmoGroup = null;
let raycaster = null;
let mouseVec = null;
let pointerDownPos = { x: 0, y: 0 };

// Real-Time Day/Night Lighting & Sun Simulation Global State
let dirLight = null;
let hemiLight = null;
let ambLight = null;
let sunSphere = null;
let interiorLights = [];
let interiorLightsManual = null; // null: auto, true: forced ON, false: forced OFF
let currentSimHour = 12.0;

/**
 * High-Resolution Equirectangular HDRI Sky & PBR Environment Lighting (Day & Night)
 */
const _hdriCache = { day: null, night: null };
let _currentHdriMode = 'day';

function buildEquirectHDRI(mode) {
    if (_hdriCache[mode]) return _hdriCache[mode];
    if (!renderer || typeof THREE === 'undefined' || !THREE.PMREMGenerator) return null;

    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (mode === 'night') {
        const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
        grad.addColorStop(0.0, '#020617');
        grad.addColorStop(0.28, '#0b132b');
        grad.addColorStop(0.47, '#1e293b');
        grad.addColorStop(0.50, '#334155');
        grad.addColorStop(0.54, '#1e293b');
        grad.addColorStop(0.80, '#0f172a');
        grad.addColorStop(1.0, '#020617');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Crisp Starfield in upper hemisphere
        for (let i = 0; i < 650; i++) {
            const sx = ((i * 7919) % 2048);
            const sy = ((i * 3571) % 480);
            const r = (i % 7 === 0) ? 1.8 : (i % 3 === 0 ? 1.1 : 0.7);
            const a = 0.35 + ((i % 10) / 15);
            ctx.fillStyle = (i % 9 === 0) ? `rgba(186,230,253,${a})` : `rgba(255,255,255,${a})`;
            ctx.beginPath();
            ctx.arc(sx, sy, r, 0, Math.PI * 2);
            ctx.fill();
        }

        // Cool Moonlight Halo
        const moonX = canvas.width * 0.32;
        const moonY = canvas.height * 0.28;
        const mGlow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 190);
        mGlow.addColorStop(0.0, 'rgba(226, 232, 240, 0.95)');
        mGlow.addColorStop(0.2, 'rgba(148, 163, 184, 0.35)');
        mGlow.addColorStop(1.0, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = mGlow;
        ctx.beginPath();
        ctx.arc(moonX, moonY, 190, 0, Math.PI * 2);
        ctx.fill();
    } else {
        // Atmospheric Daylight Sky Dome + Volumetric Cloud Wisps + Solar Corona
        const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
        grad.addColorStop(0.0, '#164e9e');
        grad.addColorStop(0.22, '#3b82f6');
        grad.addColorStop(0.42, '#93c5fd');
        grad.addColorStop(0.49, '#e0f2fe');
        grad.addColorStop(0.505, '#fef3c7');
        grad.addColorStop(0.53, '#94a38f');
        grad.addColorStop(0.75, '#5b6e58');
        grad.addColorStop(1.0, '#2a3329');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Realistic soft cloud bands across upper sky
        for (let c = 0; c < 36; c++) {
            const cx = ((c * 317) % 2048);
            const cy = 140 + ((c * 97) % 290);
            const rx = 120 + (c % 5) * 45;
            const ry = 26 + (c % 3) * 14;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(1, ry / rx);
            const cg = ctx.createRadialGradient(0, 0, 6, 0, 0, rx);
            cg.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
            cg.addColorStop(0.55, 'rgba(241, 245, 249, 0.16)');
            cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = cg;
            ctx.beginPath();
            ctx.arc(0, 0, rx, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // Solar Disc & Corona
        const sunX = canvas.width * 0.65;
        const sunY = canvas.height * 0.36;
        const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 260);
        sunGlow.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
        sunGlow.addColorStop(0.14, 'rgba(255, 244, 200, 0.85)');
        sunGlow.addColorStop(0.45, 'rgba(255, 224, 160, 0.25)');
        sunGlow.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sunGlow;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 260, 0, Math.PI * 2);
        ctx.fill();
    }

    const eqTex = new THREE.CanvasTexture(canvas);
    eqTex.encoding = THREE.sRGBEncoding;
    eqTex.mapping = THREE.EquirectangularReflectionMapping;

    const pmremGen = new THREE.PMREMGenerator(renderer);
    pmremGen.compileEquirectangularShader();
    const envMap = pmremGen.fromEquirectangular(eqTex).texture;
    pmremGen.dispose();

    _hdriCache[mode] = { envMap, skyTex: eqTex };
    return _hdriCache[mode];
}

function initHDRILighting(mode = 'day') {
    try {
        const targetMode = (mode === 'night') ? 'night' : 'day';
        const bundle = buildEquirectHDRI(targetMode);
        if (!bundle || !scene) return;
        _currentHdriMode = targetMode;
        scene.environment = bundle.envMap;
        scene.background = bundle.skyTex;
        window._needs3DRender = true;
    } catch (e) {
        console.warn('HDRI environment lighting init fallback:', e);
    }
}
window.setHDRIMode = initHDRILighting;

let is3DInitialized = false;

function init3D() {
    if (is3DInitialized && renderer) return;
    try {
        webglContainer = document.getElementById('webgl-container');
        if (!webglContainer) return;

        if (typeof THREE === 'undefined') {
            console.warn('Three.js library is not loaded. 3D mode disabled.');
            return;
        }

        is3DInitialized = true;

        velocity = new THREE.Vector3();
        direction = new THREE.Vector3();

        scene = new THREE.Scene();
        scene.background = new THREE.Color(0xa0c4ff);
        scene.fog = new THREE.FogExp2(0xcbd5e1, 0.00016);

        const cWidth = webglContainer.clientWidth || (window.innerWidth - 384);
        const cHeight = webglContainer.clientHeight || window.innerHeight;

        camera = new THREE.PerspectiveCamera(65, cWidth / (cHeight || 1), 0.5, 12000);
        camera.position.set(0, 200, 250);

        renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false, powerPreference: "high-performance" });
        const isMobileProf = (typeof window.isMobileDeviceProfile === 'function') ? window.isMobileDeviceProfile() : (window.innerWidth < 768);
        const initHD = !!(typeof state !== 'undefined' && state.hdMode);
        const maxRestDPR = isMobileProf ? (initHD ? 1.5 : 1.25) : (initHD ? 2.0 : 1.15);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxRestDPR));
        renderer.setSize(cWidth, cHeight);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = true;
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = initHD ? 1.04 : 1.0;
        const gpuMaxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 8;
        window._maxAnisotropy = initHD ? gpuMaxAniso : Math.min(isMobileProf ? 2 : 4, gpuMaxAniso);
        renderer.domElement.style.touchAction = 'none';
        webglContainer.appendChild(renderer.domElement);

        // Natural Architectural 3-Point Sky + Sun + Cool Bounce Lighting
        ambLight = new THREE.AmbientLight(0xfffdf8, 0.22);
        scene.add(ambLight);

        hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x9a8f82, 0.68);
        hemiLight.position.set(0, 200, 0);
        scene.add(hemiLight);

        dirLight = new THREE.DirectionalLight(0xfff6e5, 1.35); // Crisp warm sunlight
        dirLight.position.set(120, 220, 140);
        dirLight.castShadow = true;
        const shadowRes = isMobileProf ? 1024 : (initHD ? 4096 : 2048);
        dirLight.shadow.mapSize.width = shadowRes;
        dirLight.shadow.mapSize.height = shadowRes;
        dirLight.shadow.camera.near = 10;
        dirLight.shadow.camera.far = 1200;
        const d = 180;
        dirLight.shadow.camera.left = -d;
        dirLight.shadow.camera.right = d;
        dirLight.shadow.camera.top = d;
        dirLight.shadow.camera.bottom = -d;
        dirLight.shadow.bias = -0.00012;
        dirLight.shadow.normalBias = 0.035;
        scene.add(dirLight);
        scene.add(dirLight.target);

        const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.45); // Soft cool sky bounce fill
        fillLight.position.set(-140, 130, -120);
        scene.add(fillLight);
        window._fillSkyLight = fillLight;

        // Procedural HDRI Environment Lighting for Realistic Reflections & PBR Illumination (Item 5)
        initHDRILighting();

    // Visual Glowing Sun / Moon Mesh in Distant Sky
    const sunGeo = new THREE.SphereGeometry(38, 24, 24);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xfffbe6, fog: false });
    sunSphere = new THREE.Mesh(sunGeo, sunMat);
    scene.add(sunSphere);

    orbitControls = new THREE.OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.06;
    orbitControls.rotateSpeed = 0.85;
    orbitControls.zoomSpeed = 1.15;
    orbitControls.panSpeed = 0.9;
    orbitControls.screenSpacePanning = true;
    orbitControls.maxPolarAngle = Math.PI / 2 - 0.01;
    if (typeof THREE.TOUCH !== 'undefined') {
        orbitControls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    }
    orbitControls.addEventListener('start', () => {
        window._isOrbitDragging = true;
        if (renderer) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (typeof state !== 'undefined' && state.hdMode) ? 1.25 : 1.0));
        window._needs3DRender = true;
    });
    orbitControls.addEventListener('end', () => {
        window._isOrbitDragging = false;
        const mob = (typeof window.isMobileDeviceProfile === 'function') ? window.isMobileDeviceProfile() : (window.innerWidth < 768);
        const hd = (typeof state !== 'undefined' && state.hdMode);
        if (renderer) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mob ? (hd ? 1.5 : 1.25) : (hd ? 2.0 : 1.15)));
        window._needs3DRender = true;
    });
    orbitControls.addEventListener('change', () => { window._needs3DRender = true; });
    if (typeof ResizeObserver !== 'undefined' && webglContainer) {
        const ro3d = new ResizeObserver(() => {
            if (!renderer || !camera || !webglContainer) return;
            const w = webglContainer.clientWidth;
            const h = webglContainer.clientHeight;
            if (w > 0 && h > 0) {
                camera.aspect = w / h;
                camera.updateProjectionMatrix();
                renderer.setSize(w, h);
                window._needs3DRender = true;
            }
        });
        ro3d.observe(webglContainer);
    }

    walkthroughControls = new THREE.PointerLockControls(camera, renderer.domElement);

    webglContainer.addEventListener('click', () => {
        if (isWalkthroughMode && !walkthroughControls.isLocked) {
            walkthroughControls.lock();
        }
    });

    // Prevent pointerlock or canvas click handlers from capturing clicks on the sun controller
    const sunBar = document.getElementById('sun-simulator-bar');
    if (sunBar) {
        sunBar.addEventListener('click', (e) => e.stopPropagation());
        sunBar.addEventListener('pointerdown', (e) => e.stopPropagation());
        sunBar.addEventListener('mousedown', (e) => e.stopPropagation());
    }

    if (state.sunSimulation && state.sunSimulation.hour !== undefined) {
        currentSimHour = state.sunSimulation.hour;
        interiorLightsManual = state.sunSimulation.interiorLightsManual;
    }
    updateSunSimulation(currentSimHour);

    walkthroughControls.addEventListener('lock', () => {
        if (isWalkthroughMode) {
            const inst = document.getElementById('walk-instructions');
            if (inst) {
                inst.innerHTML = '<span><kbd class="bg-gray-700 px-2 py-1 rounded">W</kbd> <kbd class="bg-gray-700 px-2 py-1 rounded">A</kbd> <kbd class="bg-gray-700 px-2 py-1 rounded">S</kbd> <kbd class="bg-gray-700 px-2 py-1 rounded">D</kbd> to Walk</span> <span class="text-gray-400">|</span> <span><kbd class="bg-indigo-600 px-2 py-1 rounded">E</kbd> Open/Close Doors</span> <span class="text-gray-400">|</span> <span>Move mouse to look</span> <span class="text-gray-400">|</span> <span><kbd class="bg-gray-700 px-2 py-1 rounded">ESC</kbd> to unlock</span>';
                inst.style.display = 'flex';
            }
        }
    });

    walkthroughControls.addEventListener('unlock', () => {
        moveForward = false;
        moveBackward = false;
        moveLeft = false;
        moveRight = false;
        if (velocity) velocity.set(0, 0, 0);
        if (isWalkthroughMode) {
            const inst = document.getElementById('walk-instructions');
            if (inst) {
                inst.innerHTML = '<span><i class="fa-solid fa-computer-mouse mr-1"></i> Click screen to resume walkthrough</span> <span class="text-gray-400">|</span> <span>Switch tabs above to exit</span>';
                inst.style.display = 'flex';
            }
        }
    });

    houseGroup = new THREE.Group();
    window.houseGroup = houseGroup;
    window.scene = scene;
    window.camera = camera;
    window.renderer = renderer;
    scene.add(houseGroup);

    // Initialize 3D Transform Gizmo handles
    gizmoGroup = buildGizmoMesh();
    scene.add(gizmoGroup);

    raycaster = new THREE.Raycaster();
    mouseVec = new THREE.Vector2();

    // Direct object selection & Unity-style 3D gizmo axis dragging
    renderer.domElement.addEventListener('pointerdown', (e) => {
        pointerDownPos.x = e.clientX;
        pointerDownPos.y = e.clientY;
        if (!isWalkthroughMode && typeof tryBeginGizmoDrag === 'function' && tryBeginGizmoDrag(e)) {
            e.stopPropagation();
        }
    }, true);

    window.addEventListener('pointermove', (e) => {
        if (!isWalkthroughMode && typeof updateGizmoDrag === 'function') {
            updateGizmoDrag(e);
        }
    });

    window.addEventListener('pointerup', (e) => {
        if (!isWalkthroughMode && typeof endGizmoDrag === 'function' && window._gizmoDragState && window._gizmoDragState.active) {
            endGizmoDrag(e);
            return;
        }
    });

    renderer.domElement.addEventListener('pointerup', (e) => {
        if (isWalkthroughMode) return;
        if (window._gizmoJustDragged) { window._gizmoJustDragged = false; return; }
        const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        if (dist > 6) return; // Orbit rotation drag, not an intentional click
        handle3DPointerClick(e);
    });

    renderer.domElement.addEventListener('dragover', (e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('text/vastu-material-id')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        }
    });

    renderer.domElement.addEventListener('drop', (e) => {
        const matId = e.dataTransfer ? e.dataTransfer.getData('text/vastu-material-id') : null;
        if (!matId || typeof MATERIAL_CATALOG === 'undefined' || !MATERIAL_CATALOG[matId]) return;
        e.preventDefault();
        const prevActive = state.activeMaterial;
        state.activeMaterial = MATERIAL_CATALOG[matId];
        handle3DPointerClick(e);
        state.activeMaterial = prevActive;
    });

    let lastHoverRaycastTime = 0;
    renderer.domElement.addEventListener('pointermove', (e) => {
        if (isWalkthroughMode || !scene || !camera) return;
        if (e.buttons !== 0 || (window._gizmoDragState && window._gizmoDragState.active)) return;
        const now = performance.now();
        if (now - lastHoverRaycastTime < 100) return;
        lastHoverRaycastTime = now;
        const rect = renderer.domElement.getBoundingClientRect();
        mouseVec.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouseVec.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouseVec, camera);

        if (gizmoGroup && gizmoGroup.visible) {
            const gizmoHits = raycaster.intersectObjects(gizmoGroup.children, true);
            if (gizmoHits.length > 0) {
                renderer.domElement.style.cursor = 'pointer';
                return;
            }
        }

        const hits = raycaster.intersectObjects(houseGroup.children, true);
        let hasItem = false;
        for (let i = 0; i < hits.length; i++) {
            let obj = hits[i].object;
            while (obj && obj !== houseGroup) {
                if (obj.userData && obj.userData.item) {
                    if (obj.userData.item.locked) break;
                    hasItem = true;
                    break;
                }
                obj = obj.parent;
            }
            if (hasItem) break;
        }
        renderer.domElement.style.cursor = hasItem ? 'pointer' : 'default';
    });

    window.addEventListener('keydown', (e) => {
        if (isWalkthroughMode) {
            switch (e.code) {
                case 'ArrowUp': case 'KeyW': moveForward = true; break;
                case 'ArrowLeft': case 'KeyA': moveLeft = true; break;
                case 'ArrowDown': case 'KeyS': moveBackward = true; break;
                case 'ArrowRight': case 'KeyD': moveRight = true; break;
                case 'KeyE': toggleNearestDoor(); break;
            }
        } else if (!isWalkthroughMode) {
            const activeTag = document.activeElement ? document.activeElement.tagName : '';
            if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
            if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC' && selected3DItem) {
                e.preventDefault();
                copy3DSelected();
            } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyV' && window._clipboard3DItem) {
                e.preventDefault();
                paste3DClipboard();
            } else if (selected3DItem) {
                if (e.code === 'ArrowLeft') { e.preventDefault(); nudge3DObject('left'); }
                else if (e.code === 'ArrowRight') { e.preventDefault(); nudge3DObject('right'); }
                else if (e.code === 'ArrowUp') { e.preventDefault(); nudge3DObject('back'); }
                else if (e.code === 'ArrowDown') { e.preventDefault(); nudge3DObject('front'); }
                else if (e.code === 'PageUp') { e.preventDefault(); nudge3DObject('up'); }
                else if (e.code === 'PageDown') { e.preventDefault(); nudge3DObject('down'); }
                else if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); delete3DSelected(); }
                else if (e.code === 'Escape') { deselect3DObject(); }
            }
        }
    });

    window.addEventListener('keyup', (e) => {
        if (!isWalkthroughMode) return;
        switch (e.code) {
            case 'ArrowUp': case 'KeyW': moveForward = false; break;
            case 'ArrowLeft': case 'KeyA': moveLeft = false; break;
            case 'ArrowDown': case 'KeyS': moveBackward = false; break;
            case 'ArrowRight': case 'KeyD': moveRight = false; break;
        }
    });

    window.addEventListener('resize', () => {
        if (webglContainer && webglContainer.style.display !== 'none' && camera && renderer) {
            const width = webglContainer.clientWidth || (window.innerWidth - 384);
            const height = webglContainer.clientHeight || window.innerHeight;
            camera.aspect = width / (height || 1);
            camera.updateProjectionMatrix();
            renderer.setSize(width, height);
        }
    });

    animate3D();
    } catch (err) {
        console.warn('3D initialization deferred or WebGL unavailable:', err);
    }
}

function animate3D() {
    requestAnimationFrame(animate3D);

    // Safeguard: Stop rendering if 3D container is hidden (in 2D Steps 1-5).
    // This saves 100% GPU/VRAM resources and prevents WebGL context loss crashes.
    if (!webglContainer || webglContainer.style.display === 'none' || webglContainer.offsetParent === null) {
        return;
    }

    const time = performance.now();

    if (isWalkthroughMode && walkthroughControls && walkthroughControls.isLocked) {
        const delta = Math.min((time - prevTime) / 1000, 0.1);
        velocity.x -= velocity.x * 10.0 * delta;
        velocity.z -= velocity.z * 10.0 * delta;

        direction.z = Number(moveForward) - Number(moveBackward);
        direction.x = Number(moveRight) - Number(moveLeft);
        direction.normalize();

        const isSprinting = !!(typeof moveKeys !== 'undefined' && moveKeys.shift);
        const speed = isSprinting ? 620.0 : 380.0;
        if (moveForward || moveBackward) velocity.z -= direction.z * speed * delta;
        if (moveLeft || moveRight) velocity.x -= direction.x * speed * delta;

        const scale = 0.5;
        const ppf3D = state.pixelsPerFoot * scale;
        const curFlWalk = (state.floors && state.floors[state.currentFloorIndex || 0]) || null;
        const wallHeight = ((curFlWalk && curFlWalk.wallHeightFt) || state.wallHeightFt || 11.0) * ppf3D;
        const eyeHeight = 5.5 * ppf3D;
        const collisionRadius = 0.72 * ppf3D; // ~1.44 ft shoulder width so standard 2.5-3 ft doors are passable

        // 1. Calculate intended movement in world space projected on horizontal plane
        const rightDist = -velocity.x * delta;
        const forwardDist = -velocity.z * delta;

        const vecRight = new THREE.Vector3();
        vecRight.setFromMatrixColumn(camera.matrix, 0);
        vecRight.y = 0;
        vecRight.normalize();

        const vecForward = new THREE.Vector3();
        vecForward.crossVectors(camera.up, vecRight);
        vecForward.y = 0;
        vecForward.normalize();

        const moveDeltaX = vecRight.x * rightDist + vecForward.x * forwardDist;
        const moveDeltaZ = vecRight.z * rightDist + vecForward.z * forwardDist;

        // 2. Wall Collision Detection (1.2 ft radius cylinder)
        const currentX = camera.position.x;
        const currentZ = camera.position.z;
        const footY = playerBaseY;
        const headY = playerBaseY + 6.0 * ppf3D;

        let nextX = currentX + moveDeltaX;
        let nextZ = currentZ + moveDeltaZ;

        // Test X axis independently for smooth wall sliding
        if (checkWallCollision(nextX, currentZ, footY, headY, collisionRadius)) {
            nextX = currentX;
            velocity.x = 0;
        }
        // Test Z axis independently for smooth wall sliding
        if (checkWallCollision(nextX, nextZ, footY, headY, collisionRadius)) {
            nextZ = currentZ;
            velocity.z = 0;
        }

        camera.position.x = nextX;
        camera.position.z = nextZ;

        // 3. Multi-Floor Stair Climbing & Gravity Interpolation
        const stairCheck = getStairElevation(camera.position.x, camera.position.z, playerBaseY, ppf3D);
        if (stairCheck.onStair) {
            playerBaseY += (stairCheck.targetY - playerBaseY) * Math.min(delta * 14.0, 1.0);
        } else {
            const numFloors = (state.floors && state.floors.length) || 1;
            const floorStep = wallHeight + 0.75 * ppf3D;
            const plinthY3D = Math.max(0, Number(state.plinthHeightFt) || 0) * ppf3D;
            const hasRoofAbove = !!state.showRoof || (state.floors || []).some(fl => (fl.assets || []).some(a => a && a.type === 'asset_roof'));
            const maxWalkLevel = hasRoofAbove ? numFloors : (numFloors - 1);

            if (plinthY3D > 0.1 && playerBaseY < plinthY3D * 0.5) {
                // Outside on road/ground level below the base slab
                playerBaseY += (0 - playerBaseY) * Math.min(delta * 10.0, 1.0);
            } else {
                const relY = Math.max(0, playerBaseY - plinthY3D);
                const currentFloorLevel = Math.min(maxWalkLevel, Math.max(0, Math.round(relY / floorStep)));
                let extraSlabY = 0;
                const activeFl = state.floors && state.floors[Math.min(numFloors - 1, currentFloorLevel)];
                if (activeFl && Array.isArray(activeFl.assets)) {
                    const px2D = camera.position.x / scale;
                    const py2D = camera.position.z / scale;
                    activeFl.assets.forEach(a => {
                        if (a && a.type === 'asset_base_slab' && Number.isFinite(a.x1) && Number.isFinite(a.x2)) {
                            const xMin = Math.min(a.x1, a.x2), xMax = Math.max(a.x1, a.x2);
                            const yMin = Math.min(a.y1, a.y2), yMax = Math.max(a.y1, a.y2);
                            if (px2D >= xMin && px2D <= xMax && py2D >= yMin && py2D <= yMax) {
                                extraSlabY = Math.max(extraSlabY, (Number(a.heightFt) || 2) * ppf3D);
                            }
                        }
                    });
                }
                const targetFloorY = plinthY3D + currentFloorLevel * floorStep + extraSlabY;
                playerBaseY += (targetFloorY - playerBaseY) * Math.min(delta * 10.0, 1.0);
                const uiFloorIdx = Math.min(numFloors - 1, currentFloorLevel);
                if (state.currentFloorIndex !== uiFloorIdx) {
                    state.currentFloorIndex = uiFloorIdx;
                    if (typeof renderFloorButtons === 'function') renderFloorButtons();
                }
            }
        }

        // 4. Camera Head-Bobbing & Vertical Position (natural stride scaled by speed)
        const horizSpeed = Math.hypot(velocity.x, velocity.z);
        const speedRatio = Math.min(1.0, horizSpeed / 38.0);
        if (speedRatio > 0.12) {
            headBobTimer += delta * (8.5 + speedRatio * 3.0);
            const targetBobY = playerBaseY + eyeHeight + Math.sin(headBobTimer) * (0.42 * speedRatio);
            camera.position.y += (targetBobY - camera.position.y) * Math.min(delta * 16.0, 1.0);
        } else {
            camera.position.y += ((playerBaseY + eyeHeight) - camera.position.y) * Math.min(delta * 12.0, 1.0);
        }

        // 5. Interactive Door Angle & Sliding Smooth Lerp (supports multi-section gates)
        for (let i = 0; i < interactiveDoors.length; i++) {
            const door = interactiveDoors[i];
            if (Array.isArray(door.panels) && door.panels.length > 0) {
                for (let p = 0; p < door.panels.length; p++) {
                    const pn = door.panels[p];
                    if (pn.mode === 'slide') {
                        if (Math.abs(pn.targetX - pn.curX) > 0.001) {
                            pn.curX += (pn.targetX - pn.curX) * Math.min(delta * 8.0, 1.0);
                            pn.node.position.x = pn.curX;
                        }
                    } else if (Math.abs(pn.targetAngle - pn.curAngle) > 0.001) {
                        pn.curAngle += (pn.targetAngle - pn.curAngle) * Math.min(delta * 8.0, 1.0);
                        pn.node.rotation.y = pn.curAngle;
                    }
                }
            } else if (door.isSliding && door.slidingPanel) {
                if (Math.abs(door.targetSlideX - door.currentSlideX) > 0.001) {
                    door.currentSlideX += (door.targetSlideX - door.currentSlideX) * Math.min(delta * 8.0, 1.0);
                    door.slidingPanel.position.x = door.currentSlideX;
                }
            } else if (Math.abs(door.targetAngle - door.currentAngle) > 0.001) {
                door.currentAngle += (door.targetAngle - door.currentAngle) * Math.min(delta * 8.0, 1.0);
                door.hingeGroup.rotation.y = door.baseAngle + door.currentAngle;
            }
        }

        // 6. Proximity Door HUD Prompt (< 8 feet with viewing angle check)
        const maxDoorDist = 8.0 * ppf3D;
        let nearestDoor = null;
        let nearestDist = maxDoorDist;

        const forwardVec = new THREE.Vector3();
        camera.getWorldDirection(forwardVec);
        forwardVec.y = 0;
        forwardVec.normalize();

        for (let i = 0; i < interactiveDoors.length; i++) {
            const d = interactiveDoors[i];
            const vertDist = Math.abs(camera.position.y - (d.baseY + d.doorHeight / 2));
            if (vertDist > wallHeight * 0.7) continue;
            const toDoorX = d.centerX - camera.position.x;
            const toDoorZ = d.centerZ - camera.position.z;
            const dist = Math.hypot(toDoorX, toDoorZ);
            if (dist < nearestDist) {
                const dirLen = Math.hypot(toDoorX, toDoorZ);
                const dot = (forwardVec.x * toDoorX + forwardVec.z * toDoorZ) / (dirLen || 1);
                if (dot > 0.05 || dist < 3.0 * ppf3D) {
                    nearestDist = dist;
                    nearestDoor = d;
                }
            }
        }
        activeNearestDoor = nearestDoor;

        const doorHud = document.getElementById('door-interaction-hud');
        const doorHudText = document.getElementById('door-hud-text');
        if (doorHud && doorHudText) {
            if (nearestDoor) {
                doorHudText.innerText = nearestDoor.isOpen ? "Press [E] to Close Door" : "Press [E] to Open Door";
                doorHud.style.display = 'flex';
            } else {
                doorHud.style.display = 'none';
            }
        }
    } else if (!isWalkthroughMode && orbitControls && scene && scene.visible) {
        orbitControls.update();
    }

    // Smoothly animate kitchen cabinet doors & pull-out drawers (proximity auto-open in Walkthrough or manual toggle)
    if (interactiveCabinets.length > 0) {
        const cabDelta = Math.min((time - prevTime) / 1000, 0.1);
        const cabScale = 0.5;
        const cabPpf3D = (state.pixelsPerFoot || 15) * cabScale;
        for (let c = 0; c < interactiveCabinets.length; c++) {
            const cab = interactiveCabinets[c];
            let nearPlayer = false;
            if (isWalkthroughMode && camera) {
                const vertDiff = Math.abs((camera.position.y - 5.5 * cabPpf3D) - cab.baseY);
                if (vertDiff < 7.0 * cabPpf3D) {
                    const dist = Math.hypot(camera.position.x - cab.worldX, camera.position.z - cab.worldZ);
                    if (dist < 6.5 * cabPpf3D) nearPlayer = true;
                }
            }
            const targetOpen = (nearPlayer || (cab.asset && cab.asset.cabinetsOpen)) ? 1.0 : 0.0;
            if (Math.abs(targetOpen - cab.openProgress) > 0.002) {
                cab.openProgress += (targetOpen - cab.openProgress) * Math.min(cabDelta * 7.0, 1.0);
                if (cab.hingeGroup) cab.hingeGroup.rotation.y = (cab.hingeDir || -1) * cab.openProgress * (Math.PI * 0.48);
                if (cab.drawerGroup) cab.drawerGroup.position.z = cab.baseDrawerZ + cab.openProgress * (cab.depth * 0.42);
            }
        }
    }

    // Rotate 3D ceiling fan blades continuously in Orbit and Walkthrough modes
    if (animatedFanRotors.length > 0) {
        const fanDelta = Math.min((time - prevTime) / 1000, 0.1);
        for (let f = 0; f < animatedFanRotors.length; f++) {
            animatedFanRotors[f].rotation.y += fanDelta * 8.0;
        }
    }

    // Smoothly animate wardrobe doors & interior drawers (proximity auto-open in Walkthrough or manual toggle)
    if (interactiveWardrobes.length > 0) {
        const wDelta = Math.min((time - prevTime) / 1000, 0.1);
        const wPpf3D = (state.pixelsPerFoot || 15) * 0.5;
        for (let w = 0; w < interactiveWardrobes.length; w++) {
            const ward = interactiveWardrobes[w];
            let nearPlayer = false;
            if (isWalkthroughMode && camera) {
                const vertDiff = Math.abs((camera.position.y - 5.5 * wPpf3D) - ward.baseY);
                if (vertDiff < 7.0 * wPpf3D) {
                    const dist = Math.hypot(camera.position.x - ward.worldX, camera.position.z - ward.worldZ);
                    if (dist < 6.5 * wPpf3D) nearPlayer = true;
                }
            }
            const targetOpen = (nearPlayer || (ward.asset && ward.asset.wardrobeOpen)) ? 1.0 : 0.0;
            if (Math.abs(targetOpen - ward.openProgress) > 0.002) {
                ward.openProgress += (targetOpen - ward.openProgress) * Math.min(wDelta * 5.5, 1.0);
                // Phase 1 (0 -> 0.55): Outer almira cover doors swing open 85 deg
                const doorProg = Math.min(1.0, ward.openProgress / 0.55);
                // Phase 2 (0.55 -> 1.0): Inside small drawers slide open cleanly after cover doors clear
                const drProg = Math.max(0.0, (ward.openProgress - 0.55) / 0.45);
                ward.doors.forEach(dObj => {
                    if (dObj.hingeGroup) {
                        dObj.hingeGroup.rotation.y = dObj.hingeDir * doorProg * (Math.PI * 0.48);
                    }
                });
                ward.drawers.forEach(dr => {
                    dr.group.position.z = dr.baseZ + drProg * dr.slideDist;
                });
            }
        }
    }

    prevTime = time;
    const hasActiveAnim = isWalkthroughMode || !!window._activeCameraPathPlayback || (typeof interactiveDoors !== 'undefined' && interactiveDoors.some(d => Math.abs(d.targetAngle - d.currentAngle) > 0.002));
    if (renderer && scene && camera && (window._needs3DRender !== false || hasActiveAnim)) {
        renderer.render(scene, camera);
        if (!hasActiveAnim) {
            window._needs3DRender = false;
        }
    }
}

function capture3DScreenshot() {
    if (!renderer || !scene || !camera) {
        if (typeof generate3D === 'function') generate3D();
    }
    if (!renderer || !scene || !camera || !renderer.domElement) {
        if (typeof showToast === 'function') showToast('Open 3D Orbit or Walkthrough first to capture a 3D screenshot.', 'warning');
        return;
    }

    // Temporarily render at 2x Ultra-HD supersampled resolution for razor-sharp 3D Snap output
    const oldSize = renderer.getSize(new THREE.Vector2());
    const oldPR = renderer.getPixelRatio();
    const curW = oldSize.x || 1280;
    const curH = oldSize.y || 720;
    const aspect = curW / (curH || 1);
    const snapW = Math.min(3840, Math.max(2560, Math.round(curW * 2)));
    const snapH = Math.max(720, Math.round(snapW / aspect));

    renderer.setPixelRatio(1);
    renderer.setSize(snapW, snapH, false);
    camera.aspect = snapW / (snapH || 1);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);

    const glCanvas = renderer.domElement;
    if (!glCanvas.width || !glCanvas.height) {
        renderer.setPixelRatio(oldPR);
        renderer.setSize(curW, curH, false);
        return;
    }

    const floorName = (typeof state !== 'undefined' && state.floors && state.floors[state.currentFloorIndex])
        ? state.floors[state.currentFloorIndex].name
        : 'Ground';
    const modeLabel = (typeof state !== 'undefined' && state.currentView === 'walk') ? 'Walkthrough' : '3D Orbit';

    const expCanvas = document.createElement('canvas');
    expCanvas.width = glCanvas.width;
    expCanvas.height = glCanvas.height;
    const expCtx = expCanvas.getContext('2d');
    expCtx.imageSmoothingEnabled = true;
    expCtx.imageSmoothingQuality = 'high';
    expCtx.drawImage(glCanvas, 0, 0);

    // Restore viewport resolution immediately
    renderer.setPixelRatio(oldPR);
    renderer.setSize(curW, curH, false);
    camera.aspect = curW / (curH || 1);
    camera.updateProjectionMatrix();
    window._needs3DRender = true;

    // Subtle architectural footer bar matching 2D export style
    const barH = Math.max(44, Math.round(expCanvas.height * 0.04));
    expCtx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    expCtx.fillRect(0, expCanvas.height - barH, expCanvas.width, barH);
    expCtx.fillStyle = '#ffffff';
    expCtx.font = `bold ${Math.max(16, Math.round(barH * 0.38))}px system-ui, sans-serif`;
    expCtx.textAlign = 'left';
    expCtx.textBaseline = 'middle';
    expCtx.fillText(`Smart Vastu 3D View — ${floorName} Floor (${modeLabel})`, 24, expCanvas.height - barH / 2);

    expCtx.fillStyle = '#94a3b8';
    expCtx.font = `${Math.max(13, Math.round(barH * 0.30))}px system-ui, sans-serif`;
    expCtx.textAlign = 'right';
    expCtx.fillText('Vastu Arc Ultra-HD Render', expCanvas.width - 24, expCanvas.height - barH / 2);

    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    link.download = `Smart_Vastu_3D_${floorName}_${modeLabel.replace(/\s+/g, '_')}_${stamp}.png`;
    link.href = expCanvas.toDataURL('image/png', 1.0);
    link.click();
    if (typeof showToast === 'function') showToast(`Downloaded Ultra-HD 3D ${modeLabel} snapshot (${snapW}×${snapH})`, 'success');
}
window.capture3DScreenshot = capture3DScreenshot;

// ----------------------------------------------------------------------------
// Walkthrough Collision Detection & Stair Climbing Engine
// ----------------------------------------------------------------------------

function registerMeshCollisionsForObject(rootObj, ppf3D) {
    // Asset mesh collisions disabled so user can walk freely through rooms and furniture
    return;
}

function checkWallCollision(px, pz, footY, headY, radius, ppf3DOverride = null) {
    const playerBox = new THREE.Box3(
        new THREE.Vector3(px - radius, footY + 0.1, pz - radius),
        new THREE.Vector3(px + radius, headY, pz + radius)
    );

    for (let i = 0; i < collidableWalls.length; i++) {
        const wall = collidableWalls[i];
        if (wall.isDoor && wall.doorRef && wall.doorRef.isOpen) continue;
        if (wall.isStair) continue;

        // Vertical overlap check
        if (headY < wall.baseY || footY > wall.topY) continue;

        // 1. Broad-phase AABB test with THREE.Box3
        if (!wall.box.intersectsBox(playerBox)) continue;

        // 2. Narrow-phase segment distance check
        const dx = wall.x2 - wall.x1;
        const dz = wall.z2 - wall.z1;
        const lenSq = dx * dx + dz * dz;
        const halfThick = (wall.thickness || 1.0) / 2;
        const minDist = radius + halfThick;

        if (lenSq < 0.001) {
            const dist = Math.hypot(px - wall.x1, pz - wall.z1);
            if (dist < minDist) return true;
        } else {
            const u = Math.max(0, Math.min(1, ((px - wall.x1) * dx + (pz - wall.z1) * dz) / lenSq));
            const cx = wall.x1 + u * dx;
            const cz = wall.z1 + u * dz;
            const dist = Math.hypot(px - cx, pz - cz);
            if (dist < minDist) return true;
        }
    }

    return false;
}

function getStairElevation(px, pz, currentFootY, ppf3D) {
    const canStepTo = (targetY) => (targetY - currentFootY <= 1.8 * ppf3D) && (currentFootY - targetY <= 2.8 * ppf3D);

    for (let i = 0; i < staircaseZones.length; i++) {
        const zone = staircaseZones[i];
        const stairMinY = zone.baseY - 1.8 * ppf3D;
        const stairMaxY = zone.baseY + zone.totalHeight + 2.0 * ppf3D;
        if (currentFootY < stairMinY || currentFootY > stairMaxY) continue;

        if (zone.layout === 'line') {
            const dx = zone.x2 - zone.x1;
            const dz = zone.z2 - zone.z1;
            const lenSq = dx * dx + dz * dz;
            if (lenSq < 0.1) continue;
            const u = ((px - zone.x1) * dx + (pz - zone.z1) * dz) / lenSq;
            if (u < -0.1 || u > 1.1) continue;

            const perpDist = Math.abs((px - zone.x1) * dz - (pz - zone.z1) * dx) / Math.sqrt(lenSq);
            if (perpDist <= zone.flightWidth / 2 + 0.25 * ppf3D) {
                const prog = Math.max(0, Math.min(1, u));
                const steps = Math.max(1, Math.round(Math.sqrt(lenSq) / ((10 / 12) * ppf3D)));
                const stepIdx = Math.min(steps, Math.max(0, Math.floor(prog * steps + 0.15)));
                const tY = zone.baseY + (stepIdx / steps) * zone.totalHeight;
                if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
            }
            continue;
        }

        // Layout stairs: convert (px, pz) to local stairGroup coordinates (inverse of rotation.y = -rotRad)
        const dx = px - zone.cx;
        const dz = pz - zone.cz;
        const rotRad = ((zone.rotDeg || 0) * Math.PI) / 180;
        let lx = dx * Math.cos(rotRad) + dz * Math.sin(rotRad);
        let lz = -dx * Math.sin(rotRad) + dz * Math.cos(rotRad);
        if (zone.flip) lx = -lx;

        const fw = zone.flightWidth;
        const totalHeight = zone.totalHeight;
        const landingElevation = totalHeight * 0.5;
        const stepQuant = (prog, count, hRange) => {
            const c = Math.max(1, count);
            const idx = Math.min(c, Math.max(0, Math.floor(prog * c + 0.15)));
            return (idx / c) * hRange;
        };

        if (zone.layout === 'straight') {
            const treads = Math.max(1, zone.numSteps - 1);
            const totalL = treads * zone.treadDepth;
            const topZ = -totalL / 2;
            const bottomZ = totalL / 2;

            if (Math.abs(lx) <= (fw / 2 + 0.25 * ppf3D) && lz >= (topZ - 0.35 * ppf3D) && lz <= (bottomZ + 0.35 * ppf3D)) {
                const prog = Math.max(0, Math.min(1, (bottomZ - lz) / totalL));
                const tY = zone.baseY + stepQuant(prog, treads, totalHeight);
                if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
            }
        } else if (zone.layout === 'u_shape' || zone.layout === 'dog_legged') {
            const wGap = zone.layout === 'dog_legged' ? 0 : zone.wellGap;
            const totalW = fw * 2 + wGap;
            const totalL = zone.totalL || (zone.landingDepth + zone.flightRun);
            const leftX = -totalW / 2;
            const topZ = -totalL / 2;
            const flightEndZ = topZ + zone.landingDepth + zone.flightRun;

            if (lx >= (leftX - 0.25 * ppf3D) && lx <= (totalW / 2 + 0.25 * ppf3D) && lz >= (topZ - 0.25 * ppf3D) && lz <= (topZ + totalL + 0.35 * ppf3D)) {
                // Landing area (top Z)
                if (lz <= topZ + zone.landingDepth + 0.15 * ppf3D) {
                    const tY = zone.baseY + landingElevation;
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                }
                // Flight 1 (Left flight, ascending towards landing)
                if (lx <= -wGap / 2 + 0.25 * ppf3D && lz <= flightEndZ + 0.35 * ppf3D) {
                    const p1 = Math.max(0, Math.min(1, (flightEndZ - lz) / zone.flightRun));
                    const tY = zone.baseY + stepQuant(p1, zone.treadsPerFlight, landingElevation);
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                }
                // Flight 2 (Right flight, ascending towards upper floor)
                else if (lx >= wGap / 2 - 0.25 * ppf3D && lz <= flightEndZ + 0.35 * ppf3D) {
                    const p2 = Math.max(0, Math.min(1, (lz - (topZ + zone.landingDepth)) / zone.flightRun));
                    const tY = zone.baseY + landingElevation + stepQuant(p2, zone.treadsPerFlight, totalHeight - landingElevation);
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                }
            }
        } else if (zone.layout === 'u_lift') {
            const totalW = zone.totalW || (fw + zone.wellGap);
            const totalL = zone.totalL || (fw * 2 + zone.flightRun);
            const leftX = -totalW / 2;
            const rightX = totalW / 2;
            const topZ = -totalL / 2;
            const bottomZ = totalL / 2;
            const sideRun = Math.max(1, totalW - fw);
            const rearRun = Math.max(1, totalL - fw * 2);
            const rise = totalHeight / Math.max(1, zone.numSteps);
            const l1Elev = zone.f1Steps * rise;
            const l2Elev = (zone.f1Steps + zone.landingSteps + zone.rearSteps) * rise;
            const f3Base = (zone.f1Steps + zone.landingSteps * 2 + zone.rearSteps - 1) * rise;

            if (lx >= leftX - 0.25 * ppf3D && lx <= rightX + 0.35 * ppf3D && lz >= topZ - 0.25 * ppf3D && lz <= bottomZ + 0.25 * ppf3D) {
                if (lx <= leftX + fw + 0.15 * ppf3D && lz >= bottomZ - fw - 0.15 * ppf3D) {
                    const tY = zone.baseY + l1Elev;
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                } else if (lx <= leftX + fw + 0.15 * ppf3D && lz <= topZ + fw + 0.15 * ppf3D) {
                    const tY = zone.baseY + l2Elev;
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                } else if (lz >= bottomZ - fw - 0.15 * ppf3D && lx >= leftX + fw) {
                    const p1 = Math.max(0, Math.min(1, (rightX - lx) / sideRun));
                    const tY = zone.baseY + stepQuant(p1, zone.f1Steps, l1Elev);
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                } else if (lx <= leftX + fw + 0.15 * ppf3D && lz > topZ + fw && lz < bottomZ - fw) {
                    const p2 = Math.max(0, Math.min(1, ((bottomZ - fw) - lz) / rearRun));
                    const tY = zone.baseY + l1Elev + stepQuant(p2, zone.rearSteps, l2Elev - l1Elev);
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                } else if (lz <= topZ + fw + 0.15 * ppf3D && lx >= leftX + fw) {
                    const p3 = Math.max(0, Math.min(1, (lx - (leftX + fw)) / sideRun));
                    const tY = zone.baseY + f3Base + stepQuant(p3, zone.f3Steps, totalHeight - f3Base);
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                }
            }
        } else if (zone.layout === 'l_shape') {
            const totalW = fw + zone.flightRun;
            const totalL = fw + zone.flightRun;
            const leftX = -totalW / 2;
            const topZ = -totalL / 2;

            if (lx >= (leftX - 0.25 * ppf3D) && lx <= (leftX + totalW + 0.35 * ppf3D) && lz >= (topZ - 0.25 * ppf3D) && lz <= (topZ + totalL + 0.35 * ppf3D)) {
                // Corner landing
                if (lx <= leftX + fw + 0.15 * ppf3D && lz <= topZ + fw + 0.15 * ppf3D) {
                    const tY = zone.baseY + landingElevation;
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                }
                // Flight 1 (ascending along Z to corner landing)
                if (lx <= leftX + fw + 0.15 * ppf3D && lz > topZ + fw) {
                    const p1 = Math.max(0, Math.min(1, ((topZ + totalL) - lz) / zone.flightRun));
                    const tY = zone.baseY + stepQuant(p1, zone.treadsPerFlight, landingElevation);
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                }
                // Flight 2 (ascending from corner landing to right along X)
                if (lz <= topZ + fw + 0.15 * ppf3D && lx > leftX + fw) {
                    const p2 = Math.max(0, Math.min(1, (lx - (leftX + fw)) / zone.flightRun));
                    const tY = zone.baseY + landingElevation + stepQuant(p2, zone.treadsPerFlight, totalHeight - landingElevation);
                    if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
                }
            }
        } else if (zone.layout === 'spiral') {
            const distR = Math.hypot(lx, lz);
            if (distR <= fw + 0.25 * ppf3D && distR >= 0.2 * ppf3D) {
                let ang = Math.atan2(lz, lx);
                if (ang < 0) ang += Math.PI * 2;
                const prog = Math.max(0, Math.min(1, ang / (Math.PI * 2)));
                const spSteps = Math.min(20, zone.numSteps || 18);
                const tY = zone.baseY + stepQuant(prog, spSteps, totalHeight);
                if (canStepTo(tY)) return { onStair: true, targetY: tY, floorIndex: zone.floorIndex };
            }
        }
    }
    return { onStair: false };
}

function updateDoorCollision(door) {
    if (!door) return;
    if (door.isOpen) {
        const idx = collidableWalls.findIndex(w => w.doorRef === door);
        if (idx !== -1) {
            door._removedWallEntry = collidableWalls.splice(idx, 1)[0];
        }
    } else {
        if (door._removedWallEntry) {
            collidableWalls.push(door._removedWallEntry);
            door._removedWallEntry = null;
        }
    }
}

function toggleNearestDoor() {
    if (!activeNearestDoor) return;
    activeNearestDoor.isOpen = !activeNearestDoor.isOpen;
    if (Array.isArray(activeNearestDoor.panels) && activeNearestDoor.panels.length > 0) {
        activeNearestDoor.panels.forEach(pn => {
            if (pn.mode === 'slide') pn.targetX = activeNearestDoor.isOpen ? pn.openX : pn.closedX;
            else pn.targetAngle = activeNearestDoor.isOpen ? pn.openAngle : pn.closedAngle;
        });
    } else if (activeNearestDoor.isSliding) {
        activeNearestDoor.targetSlideX = activeNearestDoor.isOpen ? activeNearestDoor.openX : activeNearestDoor.closedX;
    } else {
        activeNearestDoor.targetAngle = activeNearestDoor.isOpen ? (activeNearestDoor.swingAngle !== undefined ? activeNearestDoor.swingAngle : -(Math.PI * 0.48)) : 0;
    }
    updateDoorCollision(activeNearestDoor);
    if (typeof showToast === 'function') {
        showToast(activeNearestDoor.isOpen ? "Door Opened (Walkway clear)" : "Door Closed", "info");
    }
}
window.toggleNearestDoor = toggleNearestDoor;

function findSafeSpawnPosition(startX, startZ, footY, radius, ppf3D) {
    if (!checkWallCollision(startX, startZ, footY, footY + 6.0 * ppf3D, radius)) {
        return { x: startX, z: startZ };
    }
    const step = 2.0 * ppf3D;
    const offsets = [
        [0, -step], [0, step], [-step, 0], [step, 0],
        [0, -step * 2], [0, step * 2], [-step * 2, 0], [step * 2, 0],
        [-step, -step], [step, -step], [-step, step], [step, step]
    ];
    for (let i = 0; i < offsets.length; i++) {
        const tx = startX + offsets[i][0];
        const tz = startZ + offsets[i][1];
        if (!checkWallCollision(tx, tz, footY, footY + 6.0 * ppf3D, radius)) {
            return { x: tx, z: tz };
        }
    }
    return { x: startX, z: startZ };
}

function disableFrustumCulling(obj) {
    if (!obj) return;
    obj.traverse((child) => {
        if (child.isMesh) {
            child.frustumCulled = false;
        }
    });
}

function calcPolygonSignedArea(pts) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
    }
    return area * 0.5;
}

function addStairVoidHoles(shape, stairsList, scale, ppf3D, p) {
    if (!stairsList || stairsList.length === 0 || !p || p.length < 3) return;

    // Filter for floor-connecting stairs (exclude base steps or stairs where autoCutout is toggled OFF) and explicit roof ventilation voids
    const activeStairs = stairsList.filter(s =>
        (s.type === 'asset_void') ||
        (s.type === 'asset_lift' && s.autoCutout !== false) ||
        (s.type === 'asset_stair' && (s.subType === 'main' || s.layout || s.x !== undefined) && s.subType !== 'base' && s.autoCutout !== false)
    );
    if (activeStairs.length === 0) return;

    const outerPts = shape.getPoints();
    const isOuterClockwise = calcPolygonSignedArea(outerPts) < 0;

    const polyMinX = Math.min(...p.map(pt => pt.x * scale));
    const polyMaxX = Math.max(...p.map(pt => pt.x * scale));
    const polyMinY = Math.min(...p.map(pt => pt.y * scale));
    const polyMaxY = Math.max(...p.map(pt => pt.y * scale));
    const inset = 0.2; // strictly inside perimeter so earcut never has edge collision with boundary

    activeStairs.forEach(s => {
        let holePts = [];

        if (s.type === 'asset_void') {
            const rawVx1 = Math.min(s.x1, s.x2) * scale;
            const rawVx2 = Math.max(s.x1, s.x2) * scale;
            const rawVy1 = Math.min(s.y1, s.y2) * scale;
            const rawVy2 = Math.max(s.y1, s.y2) * scale;
            // Stay slightly inside the curb perimeter so the Jaali/void frame overlaps cleanly with zero gap
            const holePad = Math.min(0.12 * ppf3D, (rawVx2 - rawVx1) * 0.1, (rawVy2 - rawVy1) * 0.1);
            const vx1 = rawVx1 + holePad;
            const vx2 = rawVx2 - holePad;
            const vy1 = rawVy1 + holePad;
            const vy2 = rawVy2 - holePad;
            holePts = [
                { x: Math.max(polyMinX + inset, vx1), y: Math.max(polyMinY + inset, vy1) },
                { x: Math.min(polyMaxX - inset, vx2), y: Math.max(polyMinY + inset, vy1) },
                { x: Math.min(polyMaxX - inset, vx2), y: Math.min(polyMaxY - inset, vy2) },
                { x: Math.max(polyMinX + inset, vx1), y: Math.min(polyMaxY - inset, vy2) }
            ];
        } else if (s.layout || s.x !== undefined) {
            const cx = (s.x !== undefined ? s.x : (s.x1 + s.x2) / 2) * scale;
            const cy = (s.y !== undefined ? s.y : (s.y1 + s.y2) / 2) * scale;
            const rotRad = ((s.rotation || 0) * Math.PI) / 180;
            const cos = Math.cos(rotRad);
            const sin = Math.sin(rotRad);

            if (s.layout === 'spiral') {
                const rad = (s.flightWidthFt || 3.0) * ppf3D + 0.25 * ppf3D;
                const circleCorners = [];
                for (let k = 0; k < 16; k++) {
                    const th = (k / 16) * Math.PI * 2;
                    circleCorners.push({ x: Math.cos(th) * rad, y: Math.sin(th) * rad });
                }
                holePts = circleCorners.map(pt => ({
                    x: Math.max(polyMinX + inset, Math.min(polyMaxX - inset, cx + pt.x)),
                    y: Math.max(polyMinY + inset, Math.min(polyMaxY - inset, cy + pt.y))
                }));
            } else {
                const wFt = (s.widthFt || (s.layout === 'straight' ? 3.0 : (s.layout === 'dog_legged' ? 6.0 : 6.5)));
                const lFt = (s.depthFt || s.lengthFt || (s.layout === 'straight' ? 10.0 : 10.5));
                const hw = Math.max(0.5, (wFt / 2 - 0.06) * ppf3D);
                const hl = Math.max(0.5, (lFt / 2 - 0.06) * ppf3D);

                // 4 oriented bounding corners including landing pad
                const localCorners = [
                    { x: -hw, y: -hl },
                    { x: hw, y: -hl },
                    { x: hw, y: hl },
                    { x: -hw, y: hl }
                ];

                holePts = localCorners.map(pt => {
                    const rx = cx + pt.x * cos - pt.y * sin;
                    const ry = cy + pt.x * sin + pt.y * cos;
                    return {
                        x: Math.max(polyMinX + inset, Math.min(polyMaxX - inset, rx)),
                        y: Math.max(polyMinY + inset, Math.min(polyMaxY - inset, ry))
                    };
                });
            }
        } else {
            // Line segment stairs (x1, y1) to (x2, y2)
            const sx1 = s.x1 * scale, sz1 = s.y1 * scale;
            const sx2 = s.x2 * scale, sz2 = s.y2 * scale;
            const dx = sx2 - sx1, dy = sz2 - sz1;
            const len = Math.hypot(dx, dy);
            if (len < 0.1) return;

            const stairWidth = (s.stairWidthFt || 3.0) * ppf3D;
            const nx = -dy / len;
            const ny = dx / len;

            const c1 = { x: sx1 + nx * stairWidth / 2, y: sz1 + ny * stairWidth / 2 };
            const c2 = { x: sx2 + nx * stairWidth / 2, y: sz2 + ny * stairWidth / 2 };
            const c3 = { x: sx2 - nx * stairWidth / 2, y: sz2 - ny * stairWidth / 2 };
            const c4 = { x: sx1 - nx * stairWidth / 2, y: sz1 - ny * stairWidth / 2 };

            holePts = [c1, c2, c3, c4].map(pt => ({
                x: Math.max(polyMinX + inset, Math.min(polyMaxX - inset, pt.x)),
                y: Math.max(polyMinY + inset, Math.min(polyMaxY - inset, pt.y))
            }));
        }

        if (holePts.length < 3) return;

        // Ensure non-zero area
        const area = calcPolygonSignedArea(holePts);
        if (Math.abs(area) < 5) return;

        // Enforce opposite winding order against outer boundary shape
        const isHoleClockwise = area < 0;
        if (isOuterClockwise === isHoleClockwise) {
            holePts.reverse();
        }

        const hole = new THREE.Path();
        hole.moveTo(holePts[0].x, holePts[0].y);
        for (let i = 1; i < holePts.length; i++) {
            hole.lineTo(holePts[i].x, holePts[i].y);
        }
        hole.closePath();
        shape.holes.push(hole);
    });
}

// ============================================================================
// Procedural Canvas Textures & PBR Material Engine (Zero External Assets)
// ============================================================================
const proceduralTextureCache = {};

function createProceduralTexture(type) {
    if (proceduralTextureCache[type]) {
        return proceduralTextureCache[type];
    }
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // Scale 512x512 procedural coordinates cleanly to 1024x1024 high-res detail
    ctx.save();
    ctx.scale(2, 2);

    if (type === 'brick') {
        ctx.fillStyle = '#d6d3d1';
        ctx.fillRect(0, 0, 512, 512);
        const brickH = 32;
        const brickW = 64;
        const mortar = 4;
        for (let y = 0; y < 512; y += brickH) {
            const rowIndex = Math.floor(y / brickH);
            const xOffset = (rowIndex % 2 === 0) ? 0 : -brickW / 2;
            for (let x = xOffset; x < 512 + brickW; x += brickW) {
                const r = 175 + Math.floor(Math.sin(x * 12.3 + y * 4.7) * 20);
                const g = 30 + Math.floor(Math.cos(x * 7.1 + y * 9.2) * 10);
                const b = 30 + Math.floor(Math.sin(x * 5.5 - y * 3.1) * 10);
                ctx.fillStyle = `rgb(${r},${g},${b})`;
                ctx.fillRect(x + mortar / 2, y + mortar / 2, brickW - mortar, brickH - mortar);
                ctx.fillStyle = 'rgba(0,0,0,0.08)';
                ctx.fillRect(x + mortar / 2, y + brickH - mortar - 3, brickW - mortar, 3);
            }
        }
    } else if (type === 'stone') {
        ctx.fillStyle = '#3a3836';
        ctx.fillRect(0, 0, 512, 512);
        const rows = [40, 56, 36, 64, 48, 52, 44, 60, 56, 56];
        let currentY = 0;
        rows.forEach((rowH, rIdx) => {
            let currentX = (rIdx % 2 === 0) ? 0 : -30;
            while (currentX < 512 + 60) {
                const blockW = 60 + Math.floor(Math.abs(Math.sin(rIdx * 7 + currentX * 3)) * 60);
                const tones = ['#78716c', '#6b7280', '#57534e', '#a8a29e', '#52525b'];
                const tone = tones[(rIdx * 3 + Math.floor(currentX / 40)) % tones.length];
                ctx.fillStyle = tone;
                ctx.fillRect(currentX + 2, currentY + 2, blockW - 4, rowH - 4);
                ctx.fillStyle = 'rgba(255,255,255,0.08)';
                ctx.fillRect(currentX + 2, currentY + 2, blockW - 4, 3);
                ctx.fillStyle = 'rgba(0,0,0,0.14)';
                ctx.fillRect(currentX + 2, currentY + rowH - 5, blockW - 4, 3);
                currentX += blockW;
            }
            currentY += rowH;
        });
    } else if (type === 'marble') {
        ctx.fillStyle = '#f5f2ec';
        ctx.fillRect(0, 0, 512, 512);
        // Seamless wrapped clouds (draw across 3x3 periodic offsets so edges match 100%)
        for (let i = 0; i < 24; i++) {
            const cx = ((i * 173) % 512);
            const cy = ((i * 293) % 512);
            for (let ox = -512; ox <= 512; ox += 512) {
                for (let oy = -512; oy <= 512; oy += 512) {
                    const grad = ctx.createRadialGradient(cx + ox, cy + oy, 10, cx + ox, cy + oy, 130);
                    grad.addColorStop(0, 'rgba(214, 199, 178, 0.28)');
                    grad.addColorStop(1, 'rgba(245, 242, 236, 0)');
                    ctx.fillStyle = grad;
                    ctx.fillRect(0, 0, 512, 512);
                }
            }
        }
        const drawSeamlessVein = (startX, startY, strokeW, colorRgba, seed) => {
            const pts = [{ x: startX, y: startY }];
            let curX = startX, curY = startY;
            for (let step = 1; step <= 18; step++) {
                curX += (Math.sin(seed + step * 1.7) * 0.5 + 0.15) * 44;
                curY += (Math.cos(seed + step * 1.3) * 0.35 + 0.65) * 34;
                pts.push({ x: curX, y: curY });
            }
            for (let ox = -512; ox <= 512; ox += 512) {
                for (let oy = -512; oy <= 512; oy += 512) {
                    ctx.beginPath();
                    ctx.strokeStyle = colorRgba;
                    ctx.lineWidth = strokeW;
                    ctx.lineCap = 'round';
                    ctx.moveTo(pts[0].x + ox, pts[0].y + oy);
                    for (let k = 1; k < pts.length; k++) {
                        ctx.lineTo(pts[k].x + ox, pts[k].y + oy);
                    }
                    ctx.stroke();
                }
            }
        };
        for (let v = 0; v < 7; v++) {
            drawSeamlessVein((v * 79) % 512, (v * 113) % 512, 2.2, 'rgba(146, 120, 92, 0.36)', v * 3.1);
            drawSeamlessVein((v * 137) % 512, (v * 61) % 512, 1.1, 'rgba(120, 113, 108, 0.24)', v * 5.7);
        }
    } else if (type === 'wood') {
        ctx.fillStyle = '#92400e';
        ctx.fillRect(0, 0, 512, 512);
        const plankH = 42;
        for (let y = 0; y < 512; y += plankH) {
            const row = Math.floor(y / plankH);
            const xShift = (row % 3) * 120;
            const plankW = 170;
            for (let x = -170 + xShift; x < 512 + 170; x += plankW) {
                const colors = ['#b45309', '#a16207', '#92400e', '#d97706', '#854d0e'];
                ctx.fillStyle = colors[(row * 2 + Math.floor(x / 100)) % colors.length];
                ctx.fillRect(x + 1, y + 1, plankW - 2, plankH - 2);

                ctx.strokeStyle = 'rgba(0,0,0,0.12)';
                ctx.lineWidth = 1;
                for (let g = 6; g < plankH - 4; g += 7) {
                    ctx.beginPath();
                    ctx.moveTo(x + 1, y + g);
                    ctx.bezierCurveTo(x + 50, y + g + 2, x + 110, y + g - 2, x + plankW - 2, y + g);
                    ctx.stroke();
                }
            }
        }
    } else if (type === 'tile_terracotta') {
        ctx.fillStyle = '#fed7aa';
        ctx.fillRect(0, 0, 512, 512);
        const tileSize = 128;
        const grout = 6;
        for (let y = 0; y < 512; y += tileSize) {
            for (let x = 0; x < 512; x += tileSize) {
                const shade = 180 + Math.floor(Math.sin(x + y) * 20);
                ctx.fillStyle = `rgb(${shade}, 70, 20)`;
                ctx.fillRect(x + grout / 2, y + grout / 2, tileSize - grout, tileSize - grout);

                const grad = ctx.createRadialGradient(x + tileSize / 2, y + tileSize / 2, 10, x + tileSize / 2, y + tileSize / 2, tileSize / 2);
                grad.addColorStop(0, 'rgba(255,255,255,0.06)');
                grad.addColorStop(1, 'rgba(0,0,0,0.15)');
                ctx.fillStyle = grad;
                ctx.fillRect(x + grout / 2, y + grout / 2, tileSize - grout, tileSize - grout);
            }
        }
    } else if (type === 'tile_vitrified') {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(0, 0, 512, 512);
        const tileSize = 256;
        const grout = 3;
        for (let y = 0; y < 512; y += tileSize) {
            for (let x = 0; x < 512; x += tileSize) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(x + grout / 2, y + grout / 2, tileSize - grout, tileSize - grout);

                const grad = ctx.createLinearGradient(x, y, x + tileSize, y + tileSize);
                grad.addColorStop(0, 'rgba(255,255,255,0.9)');
                grad.addColorStop(0.5, 'rgba(248,250,252,0.9)');
                grad.addColorStop(1, 'rgba(241,245,249,0.7)');
                ctx.fillStyle = grad;
                ctx.fillRect(x + grout / 2, y + grout / 2, tileSize - grout, tileSize - grout);
            }
        }
    } else if (type === 'tile_bathroom') {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 0, 512, 512);
        const tileSize = 64;
        const grout = 3;
        for (let y = 0; y < 512; y += tileSize) {
            for (let x = 0; x < 512; x += tileSize) {
                ctx.fillStyle = '#475569';
                ctx.fillRect(x + grout / 2, y + grout / 2, tileSize - grout, tileSize - grout);

                ctx.fillStyle = '#64748b';
                ctx.beginPath();
                ctx.arc(x + tileSize / 2, y + tileSize / 2, 8, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = 'rgba(255,255,255,0.15)';
                ctx.beginPath();
                ctx.arc(x + tileSize / 2 - 1, y + tileSize / 2 - 1, 4, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    } else if (type === 'wood_panel') {
        ctx.fillStyle = '#451a03';
        ctx.fillRect(0, 0, 512, 512);
        const slatW = 32;
        const grooveW = 4;
        for (let x = 0; x < 512; x += slatW) {
            const tones = ['#78350f', '#92400e', '#854d0e', '#713f12', '#a16207'];
            const tone = tones[Math.floor(x / slatW) % tones.length];
            ctx.fillStyle = tone;
            ctx.fillRect(x + grooveW / 2, 0, slatW - grooveW, 512);

            // Subtle vertical grain streaks
            ctx.strokeStyle = 'rgba(0,0,0,0.1)';
            ctx.lineWidth = 1;
            for (let g = 4; g < slatW - grooveW; g += 6) {
                ctx.beginPath();
                ctx.moveTo(x + g, 0);
                ctx.lineTo(x + g + (Math.sin(x + g) * 2), 512);
                ctx.stroke();
            }

            // Fluted edge highlights
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.fillRect(x + grooveW / 2, 0, 2, 512);
            ctx.fillStyle = 'rgba(0,0,0,0.18)';
            ctx.fillRect(x + slatW - grooveW / 2 - 2, 0, 2, 512);
        }
    } else if (type === 'wood_grain') {
        ctx.fillStyle = '#b9895b';
        ctx.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 3) {
            const wave = Math.sin(y * 0.06) * 14 + Math.cos(y * 0.025) * 20;
            const alpha = 0.08 + (Math.sin(y * 0.13) + 1) * 0.055;
            ctx.strokeStyle = `rgba(55, 26, 8, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.bezierCurveTo(170, y + wave, 340, y - wave, 512, y);
            ctx.stroke();
        }
    } else if (type === 'fabric_weave') {
        ctx.fillStyle = '#d6cfc4';
        ctx.fillRect(0, 0, 512, 512);
        const step = 6;
        for (let y = 0; y < 512; y += step) {
            ctx.fillStyle = (y / step) % 2 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)';
            ctx.fillRect(0, y, 512, step / 2);
        }
        for (let x = 0; x < 512; x += step) {
            ctx.fillStyle = (x / step) % 2 === 0 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
            ctx.fillRect(x, 0, step / 2, 512);
        }
    } else if (type === 'concrete') {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 128) {
            ctx.fillStyle = y % 256 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
            ctx.fillRect(0, y, 512, 128);
            ctx.fillStyle = 'rgba(0,0,0,0.14)';
            ctx.fillRect(0, y, 512, 2);
            [128, 384].forEach(tx => {
                ctx.fillStyle = 'rgba(30,41,59,0.38)';
                ctx.beginPath(); ctx.arc(tx, y + 64, 5, 0, Math.PI * 2); ctx.fill();
            });
        }
    } else if (type === 'tile_subway') {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(0, 0, 512, 512);
        const tw = 128, th = 64, g = 4;
        for (let y = 0; y < 512; y += th) {
            const off = (Math.floor(y / th) % 2) * (tw / 2);
            for (let x = -tw; x < 512 + tw; x += tw) {
                ctx.fillStyle = '#f8fafc';
                ctx.fillRect(x + off + g / 2, y + g / 2, tw - g, th - g);
                ctx.fillStyle = 'rgba(255,255,255,0.6)';
                ctx.fillRect(x + off + g / 2, y + g / 2, tw - g, 3);
            }
        }
    } else if (type === 'travertine') {
        ctx.fillStyle = '#e5dccb';
        ctx.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 6) {
            ctx.fillStyle = (y % 18 === 0) ? 'rgba(168,148,118,0.22)' : 'rgba(255,250,242,0.18)';
            ctx.fillRect(0, y, 512, 3);
        }
    } else if (type === 'herringbone_wood') {
        ctx.fillStyle = '#8b5a2b';
        ctx.fillRect(0, 0, 512, 512);
        const pw = 64, ph = 22;
        const tones = ['#c49664', '#b48454', '#a47444', '#cfa172'];
        ctx.save();
        for (let y = -128; y < 640; y += ph * 2) {
            for (let x = -128; x < 640; x += pw) {
                ctx.fillStyle = tones[Math.abs(Math.floor((x + y) / ph)) % tones.length];
                ctx.fillRect(x + 1, y + 1, pw - 2, ph - 2);
                ctx.fillStyle = tones[Math.abs(Math.floor((x - y) / ph) + 1) % tones.length];
                ctx.fillRect(x + pw / 2 + 1, y + ph + 1, pw - 2, ph - 2);
            }
        }
        ctx.restore();
    } else if (type === 'terrazzo') {
        ctx.fillStyle = '#efeae2';
        ctx.fillRect(0, 0, 512, 512);
        const chips = ['#78716c', '#a8a29e', '#c2410c', '#334155', '#d6cfc2', '#b45309'];
        for (let i = 0; i < 420; i++) {
            const cx = (i * 139) % 512;
            const cy = (i * 227) % 512;
            const r = 3 + (i % 8);
            ctx.fillStyle = chips[i % chips.length];
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + r, cy + (i % 4));
            ctx.lineTo(cx + (i % 5), cy + r);
            ctx.closePath();
            ctx.fill();
        }
    } else if (type === 'plaster') {
        // Smooth, seamless architectural matte/eggshell paint with subtle wrapped tonal depth (zero spots/bands)
        ctx.fillStyle = '#f4f1eb';
        ctx.fillRect(0, 0, 512, 512);
        const offsets = [-512, 0, 512];
        for (let i = 0; i < 48; i++) {
            const cx = (i * 137 + (i % 7) * 43) % 512;
            const cy = (i * 193 + (i % 5) * 53) % 512;
            const rad = 75 + (i % 5) * 28;
            for (let ox = 0; ox < 3; ox++) {
                for (let oy = 0; oy < 3; oy++) {
                    const gx = cx + offsets[ox];
                    const gy = cy + offsets[oy];
                    if (gx + rad < 0 || gx - rad > 512 || gy + rad < 0 || gy - rad > 512) continue;
                    const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, rad);
                    if (i % 2 === 0) {
                        grad.addColorStop(0, 'rgba(222,218,210,0.08)');
                        grad.addColorStop(0.65, 'rgba(236,233,227,0.04)');
                    } else {
                        grad.addColorStop(0, 'rgba(255,255,255,0.10)');
                        grad.addColorStop(0.65, 'rgba(250,248,244,0.04)');
                    }
                    grad.addColorStop(1, 'rgba(244,241,235,0)');
                    ctx.fillStyle = grad;
                    ctx.fillRect(0, 0, 512, 512);
                }
            }
        }
        // Micro-fine eggshell roller stipple for realistic close-up finish without visible tiling
        for (let i = 0; i < 900; i++) {
            const px = (i * 173 + (i % 11) * 19) % 512;
            const py = (i * 251 + (i % 13) * 23) % 512;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(210,205,196,0.04)' : 'rgba(255,255,255,0.05)';
            ctx.fillRect(px, py, 2, 2);
        }
    } else if (type === 'leather') {
        ctx.fillStyle = '#dcdcdc';
        ctx.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 1800; i++) {
            const lx = (i * 73) % 512;
            const ly = (i * 137) % 512;
            const lr = 2 + (i % 4);
            ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)';
            ctx.beginPath();
            ctx.arc(lx, ly, lr, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Fine micro-grain noise pass for photorealistic surface variation (1024x1024)
    ctx.restore();
    for (let i = 0; i < 4500; i++) {
        const nx = (i * 197) % 1024;
        const ny = (i * 313) % 1024;
        ctx.fillStyle = (i % 2 === 0) ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
        ctx.fillRect(nx, ny, 2, 2);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.encoding = THREE.sRGBEncoding;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    if (renderer && renderer.capabilities) {
        texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    }
    proceduralTextureCache[type] = texture;
    return texture;
}

function createProceduralPBRMaps(type) {
    const baseTex = createProceduralTexture(type);
    if (!baseTex || !baseTex.image) return { map: baseTex, normalMap: null, roughnessMap: null };
    const normKey = `${type}__normal`;
    const roughKey = `${type}__rough`;
    if (proceduralTextureCache[normKey] && proceduralTextureCache[roughKey]) {
        return { map: baseTex, normalMap: proceduralTextureCache[normKey], roughnessMap: proceduralTextureCache[roughKey] };
    }

    const srcCanvas = baseTex.image;
    const isHD = !!(typeof state !== 'undefined' && state.hdMode);
    const w = isHD ? 512 : 256;
    const h = isHD ? 512 : 256;
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = w; tmpCanvas.height = h;
    const tCtx = tmpCanvas.getContext('2d');
    tCtx.drawImage(srcCanvas, 0, 0, w, h);
    const srcData = tCtx.getImageData(0, 0, w, h).data;

    // 1. Tangent-Space RGB Normal Map from luminance heightfield
    const normCanvas = document.createElement('canvas');
    normCanvas.width = w; normCanvas.height = h;
    const nCtx = normCanvas.getContext('2d');
    const normImg = nCtx.createImageData(w, h);
    const nData = normImg.data;

    // 2. Physically calibrated Grayscale Roughness Map
    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = w; roughCanvas.height = h;
    const rCtx = roughCanvas.getContext('2d');
    const roughImg = rCtx.createImageData(w, h);
    const rData = roughImg.data;

    const isPolished = (type === 'marble' || type === 'tile_vitrified' || type === 'tile_bathroom');
    const isSatin = (type === 'wood' || type === 'wood_grain' || type === 'wood_panel');
    const isPlaster = (type === 'plaster');
    const strength = (type === 'brick' || type === 'stone' || type === 'wood_panel') ? 3.2 : (isPlaster ? 0.55 : (isPolished ? 0.9 : 1.8));

    const lumAt = (x, y) => {
        const cx = (x + w) % w;
        const cy = (y + h) % h;
        const idx = (cy * w + cx) * 4;
        return (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
    };

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const l = lumAt(x, y);
            const dx = (lumAt(x + 1, y) - lumAt(x - 1, y)) * strength;
            const dy = (lumAt(x, y + 1) - lumAt(x, y - 1)) * strength;
            const nz = 1.0;
            const invLen = 1.0 / Math.hypot(dx, dy, nz);
            nData[idx]     = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
            nData[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
            nData[idx + 2] = Math.round(((nz * invLen) * 0.5 + 0.5) * 255);
            nData[idx + 3] = 255;

            // Darker veins/grout/pores = higher roughness; lighter flat face = smoother
            let rVal;
            if (isPolished) rVal = 0.14 + (1.0 - l) * 0.48;
            else if (isSatin) rVal = 0.34 + (1.0 - l) * 0.45;
            else if (isPlaster) rVal = 0.40 + (1.0 - l) * 0.48;
            else rVal = 0.68 + (1.0 - l) * 0.28;
            const rByte = Math.max(20, Math.min(250, Math.round(rVal * 255)));
            rData[idx] = rData[idx + 1] = rData[idx + 2] = rByte;
            rData[idx + 3] = 255;
        }
    }
    nCtx.putImageData(normImg, 0, 0);
    rCtx.putImageData(roughImg, 0, 0);

    const makeTex = (cvs) => {
        const tex = new THREE.CanvasTexture(cvs);
        tex.encoding = THREE.LinearEncoding;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.needsUpdate = true;
        return tex;
    };

    proceduralTextureCache[normKey] = makeTex(normCanvas);
    proceduralTextureCache[roughKey] = makeTex(roughCanvas);
    return { map: baseTex, normalMap: proceduralTextureCache[normKey], roughnessMap: proceduralTextureCache[roughKey] };
}

function cloneAndRepeatTex(tex, repX, repY, isSRGB = false, mirrorRepeat = false) {
    if (!tex) return null;
    const c = tex.clone();
    c.encoding = isSRGB ? THREE.sRGBEncoding : THREE.LinearEncoding;
    const wrap = mirrorRepeat ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
    c.wrapS = wrap;
    c.wrapT = wrap;
    c.repeat.set(repX, repY);
    c.needsUpdate = true;
    return c;
}
window.createProceduralPBRMaps = createProceduralPBRMaps;

function toggleHDMode(forceState) {
    if (typeof state === 'undefined') return;
    state.hdMode = (forceState !== undefined) ? !!forceState : !state.hdMode;
    const isHD = !!state.hdMode;

    // Clear normal & roughness cache so PBR maps regenerate at 512x512 (HD) or 256x256 (Fast)
    Object.keys(proceduralTextureCache).forEach(k => {
        if (k.endsWith('__normal') || k.endsWith('__rough')) {
            if (proceduralTextureCache[k] && proceduralTextureCache[k].dispose) {
                proceduralTextureCache[k].dispose();
            }
            delete proceduralTextureCache[k];
        } else if (proceduralTextureCache[k] && renderer && renderer.capabilities) {
            const gpuMax = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 8;
            proceduralTextureCache[k].anisotropy = isHD ? gpuMax : Math.min(4, gpuMax);
            proceduralTextureCache[k].needsUpdate = true;
        }
    });

    if (renderer) {
        const gpuMax = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 8;
        window._maxAnisotropy = isHD ? gpuMax : Math.min(4, gpuMax);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isHD ? 2.0 : 1.15));
        renderer.toneMappingExposure = isHD ? 1.04 : 1.0;
        if (dirLight && dirLight.shadow) {
            const sz = isHD ? 4096 : 2048;
            dirLight.shadow.mapSize.set(sz, sz);
            if (dirLight.shadow.map) {
                dirLight.shadow.map.dispose();
                dirLight.shadow.map = null;
            }
        }
        if (renderer.shadowMap) renderer.shadowMap.needsUpdate = true;
    }

    const btn = document.getElementById('btn-hd-quality');
    if (btn) {
        btn.className = isHD
            ? 'px-2 py-1.5 bg-cyan-500 text-[#050A0E] hover:bg-cyan-400 text-[11px] font-extrabold flex items-center transition border-r border-cyan-600 cursor-pointer whitespace-nowrap'
            : 'px-2 py-1.5 bg-white text-slate-700 hover:bg-cyan-50 text-[11px] font-bold flex items-center transition border-r border-gray-200 cursor-pointer whitespace-nowrap';
        btn.innerHTML = isHD
            ? '<i class="fa-solid fa-sparkles mr-1"></i> HD: ON'
            : '<i class="fa-solid fa-sparkles mr-1 text-cyan-600"></i> HD';
    }

    if (typeof generate3D === 'function') generate3D(true);
    window._needs3DRender = true;
    if (typeof showToast === 'function') {
        showToast(isHD ? 'HD Mode ON: 512px PBR Maps, 4K Shadows & HiDPI enabled' : 'HD Mode OFF: Lightweight 60 FPS Performance Mode', 'info');
    }
}
window.toggleHDMode = toggleHDMode;

function getPBRMaterial(texType, colorHex = 0xffffff, roughness = 0.65, metalness = 0.05, repX = 2, repY = 2, mirrorRepeat = null) {
    const maps = texType ? createProceduralPBRMaps(texType) : { map: null, normalMap: null, roughnessMap: null };
    const autoMirror = (mirrorRepeat !== null) ? mirrorRepeat : (texType === 'marble' || texType === 'stone' || texType === 'plaster' || texType === 'fabric_weave');
    const map = cloneAndRepeatTex(maps.map, repX, repY, true, autoMirror);
    const normalMap = cloneAndRepeatTex(maps.normalMap, repX, repY, false, autoMirror);
    const roughnessMap = cloneAndRepeatTex(maps.roughnessMap, repX, repY, false, autoMirror);

    const isPolished = (texType === 'marble' || texType === 'tile_vitrified' || texType === 'tile_bathroom' || texType === 'tile_subway' || texType === 'terrazzo');
    const isSatin = (texType === 'wood' || texType === 'wood_grain' || texType === 'wood_panel' || texType === 'herringbone_wood');
    const cfg = {
        color: new THREE.Color(colorHex),
        roughness: roughnessMap ? 1.0 : roughness,
        metalness,
        envMapIntensity: isPolished ? 0.85 : (isSatin ? 0.68 : 0.55),
        side: THREE.DoubleSide
    };
    if (map) cfg.map = map;
    if (normalMap) {
        cfg.normalMap = normalMap;
        const isPlasterMat = (texType === 'plaster');
        const nScale = (isPolished || isPlasterMat) ? 0.35 : 0.75;
        cfg.normalScale = new THREE.Vector2(nScale, nScale);
    }
    if (roughnessMap) cfg.roughnessMap = roughnessMap;

    if (isPolished || isSatin) {
        cfg.clearcoat = isPolished ? 0.65 : 0.25;
        cfg.clearcoatRoughness = isPolished ? 0.14 : 0.32;
        return new THREE.MeshPhysicalMaterial(cfg);
    }
    return new THREE.MeshStandardMaterial(cfg);
}

const pbrFileTextureCache = {};
let pbrTextureLoader = null;

function loadCachedFileTexture(url, repX, repY, isSRGB) {
    if (!url || typeof THREE === 'undefined') return null;
    if (!pbrTextureLoader) pbrTextureLoader = new THREE.TextureLoader();
    if (!pbrFileTextureCache[url]) {
        const entry = { tex: null, clones: [] };
        entry.tex = pbrTextureLoader.load(url, (loadedTex) => {
            entry.clones.forEach(c => {
                c.image = loadedTex.image;
                c.needsUpdate = true;
            });
            window._needs3DRender = true;
            if (typeof renderer !== 'undefined' && renderer && renderer.shadowMap) {
                renderer.shadowMap.needsUpdate = true;
            }
        });
        entry.tex.wrapS = THREE.RepeatWrapping;
        entry.tex.wrapT = THREE.RepeatWrapping;
        entry.tex.encoding = isSRGB ? THREE.sRGBEncoding : THREE.LinearEncoding;
        entry.tex.anisotropy = 8;
        pbrFileTextureCache[url] = entry;
    }
    const entry = pbrFileTextureCache[url];
    const clone = cloneAndRepeatTex(entry.tex, repX, repY, isSRGB);
    if (clone) {
        if (entry.tex.image) {
            clone.image = entry.tex.image;
            clone.needsUpdate = true;
        } else {
            entry.clones.push(clone);
        }
    }
    return clone;
}

function getThreeMaterial(materialId, length = 20, height = 11, overrides = null) {
    if (!materialId || typeof MATERIAL_CATALOG === 'undefined' || !MATERIAL_CATALOG[materialId]) {
        return null;
    }
    const def = MATERIAL_CATALOG[materialId];
    const isExtrudeSurface = !!(overrides && (overrides.isFloorSlab || overrides.surface === 'top' || overrides.surface === 'bottom' || overrides.surface === 'cutout'));
    let uRep = 2, vRep = 2;
    if (isExtrudeSurface || (def.category === 'floor' && !(overrides && (overrides.surface === 'interior' || overrides.surface === 'exterior')))) {
        // ExtrudeGeometry uses world-unit UVs, so scale repeat to ~1 tile per 25 units (3.3 ft)
        uRep = 0.04;
        vRep = 0.04;
    } else {
        uRep = Math.max(0.5, length / 24);
        vRep = Math.max(0.5, height / 24);
    }

    const tScale = (overrides && overrides.textureScale) ? parseFloat(overrides.textureScale) : (state.materialTileScale || 1);
    const rx = (overrides && overrides.repeatX) ? parseFloat(overrides.repeatX) : 1;
    const ry = (overrides && overrides.repeatY) ? parseFloat(overrides.repeatY) : 1;
    const tRotDeg = (overrides && overrides.textureRotation !== undefined) ? parseFloat(overrides.textureRotation) : 0;
    const tRotRad = (tRotDeg * Math.PI) / 180;
    const finalU = uRep * tScale * rx;
    const finalV = vRep * tScale * ry;
    const repMode = (overrides && overrides.repeatMode) || state.materialRepeatMode || 'auto';
    const useMirror = repMode === 'mirror' ? true : (repMode === 'repeat' ? false : (def.materialGroup === 'marble' || def.materialGroup === 'stone' || def.materialGroup === 'fabric'));

    const applyTexTransform = (tex) => {
        if (!tex) return null;
        const wrap = useMirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
        tex.wrapS = wrap;
        tex.wrapT = wrap;
        tex.center.set(0.5, 0.5);
        tex.rotation = tRotRad;
        tex.needsUpdate = true;
        return tex;
    };

    const ovColor = (overrides && overrides.color) ? overrides.color : null;
    const ovRough = (overrides && overrides.roughness !== undefined && overrides.roughness !== null) ? parseFloat(overrides.roughness) : null;
    const ovMetal = (overrides && overrides.metalness !== undefined && overrides.metalness !== null) ? parseFloat(overrides.metalness) : null;
    const ovNorm = (overrides && overrides.normalScale !== undefined && overrides.normalScale !== null) ? parseFloat(overrides.normalScale) : 0.85;

    if (def.maps && def.maps.map) {
        const map = applyTexTransform(loadCachedFileTexture(def.maps.map, finalU, finalV, true));
        const normalMap = def.maps.normalMap ? applyTexTransform(loadCachedFileTexture(def.maps.normalMap, finalU, finalV, false)) : null;
        const roughnessMap = def.maps.roughnessMap ? applyTexTransform(loadCachedFileTexture(def.maps.roughnessMap, finalU, finalV, false)) : null;
        const metalnessMap = def.maps.metalnessMap ? applyTexTransform(loadCachedFileTexture(def.maps.metalnessMap, finalU, finalV, false)) : null;

        const isFabricGroup = (def.materialGroup === 'fabric' || def.materialGroup === 'wallpaper');
        const cfg = {
            color: ovColor ? new THREE.Color(ovColor) : 0xffffff,
            roughness: ovRough !== null ? ovRough : (roughnessMap ? Math.max(0.45, def.roughness !== undefined ? def.roughness : 0.75) : (def.roughness !== undefined ? def.roughness : 0.55)),
            metalness: ovMetal !== null ? ovMetal : (isFabricGroup ? (def.metalness || 0.02) : (metalnessMap ? 1.0 : (def.metalness !== undefined ? def.metalness : 0.05))),
            envMapIntensity: 0.78,
            side: THREE.DoubleSide,
            clearcoat: (def.materialGroup === 'marble' || def.materialGroup === 'tiles') ? 0.5 : 0.12,
            clearcoatRoughness: 0.25
        };
        if (map) cfg.map = map;
        if (normalMap) {
            cfg.normalMap = normalMap;
            cfg.normalScale = new THREE.Vector2(ovNorm, ovNorm);
        }
        if (roughnessMap) cfg.roughnessMap = roughnessMap;
        if (metalnessMap && !isFabricGroup) cfg.metalnessMap = metalnessMap;
        return new THREE.MeshPhysicalMaterial(cfg);
    }

    const mat = getPBRMaterial(
        def.textureType || 'plaster',
        ovColor || def.colorHex,
        ovRough !== null ? ovRough : (def.roughness !== undefined ? def.roughness : 0.72),
        ovMetal !== null ? ovMetal : (def.metalness !== undefined ? def.metalness : 0.05),
        finalU,
        finalV,
        useMirror
    );
    if (mat && def.opacity !== undefined && def.opacity < 1.0) {
        mat.transparent = true;
        mat.opacity = def.opacity;
    }
    if (mat && mat.normalScale) {
        mat.normalScale.set(ovNorm, ovNorm);
    }
    ['map', 'normalMap', 'roughnessMap'].forEach(k => {
        if (mat && mat[k]) applyTexTransform(mat[k]);
    });
    return mat;
}

/**
 * Explicit Three.js Memory Cleanup Routine
 * Traverses root group bottom-up, explicitly disposing BufferGeometries, Materials,
 * Textures (safeguarding shared procedural textures), and Light shadow maps before removing objects.
 */
function disposeHierarchy(root) {
    if (!root) return;

    const toDispose = [];
    root.traverse(child => {
        if (child !== root) {
            toDispose.push(child);
        }
    });

    for (let i = toDispose.length - 1; i >= 0; i--) {
        const child = toDispose[i];

        if (child.parent) {
            child.parent.remove(child);
        }

        // 1. Explicitly dispose BufferGeometry
        if (child.geometry && typeof child.geometry.dispose === 'function') {
            try {
                child.geometry.dispose();
            } catch (e) { console.warn('Geometry dispose error:', e); }
        }

        // 2. Explicitly dispose Material & cloned Texture maps
        if (child.material) {
            try {
                const mats = Array.isArray(child.material) ? child.material : [child.material];
                mats.forEach(mat => {
                    if (!mat) return;
                    const textureProps = [
                        'map', 'roughnessMap', 'metalnessMap', 'normalMap',
                        'bumpMap', 'alphaMap', 'lightMap', 'aoMap', 'emissiveMap', 'envMap'
                    ];
                    textureProps.forEach(prop => {
                        const tex = mat[prop];
                        if (tex && typeof tex.dispose === 'function') {
                            const isCached = Object.values(proceduralTextureCache).includes(tex) ||
                                Object.values(pbrFileTextureCache).includes(tex) ||
                                (scene && (tex === scene.environment || tex === scene.background));
                            if (!isCached) {
                                try { tex.dispose(); } catch (e) { console.warn('Texture dispose error:', e); }
                            }
                        }
                    });
                    if (typeof mat.dispose === 'function') {
                        mat.dispose();
                    }
                });
            } catch (e) { console.warn('Material dispose error:', e); }
        }

        // 3. Dispose Light shadow maps
        if (child.isLight && child.shadow && child.shadow.map) {
            try {
                child.shadow.map.dispose();
            } catch (e) { console.warn('Shadow map dispose error:', e); }
        }
    }

    // Ensure all remaining children are detached
    while (root.children.length > 0) {
        root.remove(root.children[0]);
    }
}

let generate3DRAF = null;

/**
 * Debounced Three.js 3D Generation Pipeline via requestAnimationFrame
 * Skips redundant WebGL rebuilds when 3D container is hidden (2D mode), setting state.is3DDirty.
 * Coalesces rapid calls during slider changes and transforms into a single rebuild per animation frame.
 * Pass immediate=true for synchronous generation (e.g. tab switches, exports).
 */
function generate3D(immediate = false) {
    if (!houseGroup) return;

    const is3DActive = (state.currentView === '3d' || state.currentView === 'walk') &&
                       webglContainer && webglContainer.style.display !== 'none';

    if (!is3DActive && !immediate) {
        state.is3DDirty = true;
        return;
    }

    if (immediate) {
        if (window._generate3DTimer) {
            clearTimeout(window._generate3DTimer);
            window._generate3DTimer = null;
        }
        if (generate3DRAF) {
            cancelAnimationFrame(generate3DRAF);
            generate3DRAF = null;
        }
        executeGenerate3D();
        state.is3DDirty = false;
        return;
    }

    if (window._generate3DTimer) clearTimeout(window._generate3DTimer);
    window._generate3DTimer = setTimeout(() => {
        window._generate3DTimer = null;
        if (generate3DRAF) return;
        generate3DRAF = requestAnimationFrame(() => {
            generate3DRAF = null;
            executeGenerate3D();
            state.is3DDirty = false;
        });
    }, 55);
}

function executeGenerate3D() {
    if (!houseGroup) return;
    window._needs3DRender = true;
    if (typeof renderer !== 'undefined' && renderer && renderer.shadowMap) {
        renderer.shadowMap.needsUpdate = true;
    }

    try {
        interiorLights = [];
        collidableWalls = [];
        collidableMeshBoxes = [];
        interactiveDoors = [];
        interactiveCabinets = [];
        interactiveWardrobes = [];
        staircaseZones = [];
        activeNearestDoor = null;
        animatedFanRotors = [];

        disposeHierarchy(houseGroup);

        const scale = 0.5;
        const ppf3D = (state.pixelsPerFoot || 15) * scale;
        const wallHeight = (Number(state.wallHeightFt) || 11) * ppf3D;
        const outerThickness = 0.75 * ppf3D;
        const innerThickness = 0.50 * ppf3D;
        const slabThickness = 0.75 * ppf3D; // Standardized 9-inch solid slab thickness (9/12 ft)
        const floorStep = wallHeight + slabThickness; // Next floor sits on upper surface of roof slab
        const plinthHeightFt = Math.max(0, Number(state.plinthHeightFt) || 0);
        const plinthY3D = plinthHeightFt * ppf3D;

        const wallMat = getPBRMaterial('plaster', 0xf8f6f2, 0.88, 0.02, 1, 1);
        const interiorMat = getPBRMaterial('plaster', 0xf3f1ed, 0.90, 0.02, 1, 1);

        // Ground & Roads 3D (Green area sized & centered dynamically to the architectural plan)
        let gMinX = -45 * ppf3D, gMaxX = 45 * ppf3D, gMinZ = -45 * ppf3D, gMaxZ = 45 * ppf3D;
        if (state.boundaryPolygon && Array.isArray(state.boundaryPolygon) && state.boundaryPolygon.length >= 3) {
            const xs = state.boundaryPolygon.map(pt => pt.x * scale).filter(Number.isFinite);
            const zs = state.boundaryPolygon.map(pt => pt.y * scale).filter(Number.isFinite);
            if (xs.length >= 3 && zs.length >= 3) {
                gMinX = Math.min(...xs); gMaxX = Math.max(...xs);
                gMinZ = Math.min(...zs); gMaxZ = Math.max(...zs);
                if (state.compound && state.compound.enabled && state.compound.setbacks) {
                    const sb = state.compound.setbacks;
                    gMinX -= (Number(sb.left) || 0) * ppf3D;
                    gMaxX += (Number(sb.right) || 0) * ppf3D;
                    gMinZ -= (Number(sb.back) || 0) * ppf3D;
                    gMaxZ += (Number(sb.front) || 0) * ppf3D;
                }
            }
        }
        const roadWidthFt = Math.max(10, Number(state.roadWidthFt) || 30);
        const gMargin = Math.max(28 * ppf3D, (roadWidthFt + 14) * ppf3D);
        const gWidth = Math.max(40 * ppf3D, (gMaxX - gMinX) + gMargin * 2);
        const gDepth = Math.max(40 * ppf3D, (gMaxZ - gMinZ) + gMargin * 2);
        const gCenterX = (gMinX + gMaxX) * 0.5;
        const gCenterZ = (gMinZ + gMaxZ) * 0.5;

        // Infinite Horizon Natural Lawn Ground Plane (organic warm grass hue, zero banding stripes)
        if (!window._grassGroundTex) {
            const gc = document.createElement('canvas');
            gc.width = 512; gc.height = 512;
            const gctx = gc.getContext('2d');
            gctx.fillStyle = '#5c7c46';
            gctx.fillRect(0, 0, 512, 512);
            let seed = 1337;
            const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
            for (let i = 0; i < 6500; i++) {
                const gx = rand() * 512;
                const gy = rand() * 512;
                const sz = 2 + rand() * 4;
                gctx.fillStyle = (i % 3 === 0) ? 'rgba(114, 148, 82, 0.22)' : (i % 2 === 0 ? 'rgba(72, 102, 52, 0.22)' : 'rgba(138, 168, 102, 0.14)');
                gctx.fillRect(gx, gy, sz, sz);
            }
            const gTex = new THREE.CanvasTexture(gc);
            gTex.wrapS = THREE.RepeatWrapping;
            gTex.wrapT = THREE.RepeatWrapping;
            gTex.repeat.set(220, 220);
            gTex.encoding = THREE.sRGBEncoding;
            window._grassGroundTex = gTex;
        }
        const groundSize = 24000;
        const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(groundSize, groundSize),
            new THREE.MeshStandardMaterial({ map: window._grassGroundTex, color: 0xffffff, roughness: 0.96, metalness: 0.0 })
        );
        ground.name = 'InfiniteHorizonGround';
        ground.userData = { isInfiniteGround: true, entityType: 'ground' };
        ground.rotation.x = -Math.PI / 2;
        ground.position.set(gCenterX, -0.45, gCenterZ);
        ground.receiveShadow = true;
        houseGroup.add(ground);

        if (state.boundaryPolygon && Array.isArray(state.boundaryPolygon) && state.boundaryPolygon.length >= 3) {
            const p = state.boundaryPolygon;
            const validPolygonCoords = p.every(pt => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y));
            if (validPolygonCoords) {
                const roadWidthFt = Math.max(10, Number(state.roadWidthFt) || 30);
                const roadWidth3D = roadWidthFt * ppf3D;
                const roadOffset3D = 0.5 * ppf3D;
                const rStyle = state.roadSurfaceStyle || 'asphalt';

                const createRoadTexture = (styleName) => {
                    const c = document.createElement('canvas');
                    c.width = 512; c.height = 512;
                    const rctx = c.getContext('2d');
                    if (styleName === 'concrete') {
                        rctx.fillStyle = '#94a3b8';
                        rctx.fillRect(0, 0, 512, 512);
                        for (let i = 0; i < 3200; i++) {
                            rctx.fillStyle = (i % 2 === 0) ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
                            rctx.fillRect((i * 73) % 512, (i * 137) % 512, 2, 2);
                        }
                        rctx.strokeStyle = 'rgba(51,65,85,0.35)';
                        rctx.lineWidth = 3;
                        for (let g = 0; g < 512; g += 128) {
                            rctx.beginPath(); rctx.moveTo(g, 0); rctx.lineTo(g, 512); rctx.stroke();
                            rctx.beginPath(); rctx.moveTo(0, g); rctx.lineTo(512, g); rctx.stroke();
                        }
                    } else if (styleName === 'cobble') {
                        rctx.fillStyle = '#57534e';
                        rctx.fillRect(0, 0, 512, 512);
                        const bw = 32, bh = 16;
                        for (let y = 0; y < 512; y += bh) {
                            const off = ((y / bh) % 2) * (bw / 2);
                            for (let x = -bw; x < 512; x += bw) {
                                const v = 115 + ((x * 13 + y * 29) % 36);
                                rctx.fillStyle = `rgb(${v + 8},${v + 2},${v - 6})`;
                                rctx.fillRect(x + off + 1.5, y + 1.5, bw - 3, bh - 3);
                            }
                        }
                    } else {
                        // Natural charcoal asphalt tarmac with subtle aggregate grain
                        rctx.fillStyle = '#2d323c';
                        rctx.fillRect(0, 0, 512, 512);
                        for (let i = 0; i < 5500; i++) {
                            const shade = 36 + ((i * 47) % 30);
                            rctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 5},0.45)`;
                            rctx.fillRect((i * 89) % 512, (i * 173) % 512, 2, 2);
                        }
                    }
                    const tex = new THREE.CanvasTexture(c);
                    tex.wrapS = THREE.RepeatWrapping;
                    tex.wrapT = THREE.RepeatWrapping;
                    tex.encoding = THREE.sRGBEncoding;
                    return tex;
                };

                const roadTex = createRoadTexture(rStyle);
                roadTex.repeat.set(6, Math.max(1, roadWidthFt / 15));
                const roadMat = new THREE.MeshStandardMaterial({
                    map: roadTex,
                    roughness: rStyle === 'concrete' ? 0.85 : 0.9,
                    metalness: 0.04
                });
                const curbMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });
                const centerLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
                const edgeLineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

                const createRoadSegment = (x1, z1, x2, z2, edgeType) => {
                    if (!Number.isFinite(x1) || !Number.isFinite(z1) || !Number.isFinite(x2) || !Number.isFinite(z2)) return;
                    const len = Math.hypot(x2 - x1, z2 - z1);
                    if (!Number.isFinite(len) || len < 0.1) return;
                    const isLR = (edgeType === 'left' || edgeType === 'right');
                    let cx = (x1 + x2) / 2;
                    let cz = (z1 + z2) / 2;
                    if (edgeType === 'front') cz += roadOffset3D + roadWidth3D / 2;
                    if (edgeType === 'back') cz -= (roadOffset3D + roadWidth3D / 2);
                    if (edgeType === 'left') cx -= (roadOffset3D + roadWidth3D / 2);
                    if (edgeType === 'right') cx += (roadOffset3D + roadWidth3D / 2);

                    const roadsCfg = state.roads || {};
                    const hasNegCap = isLR ? !!roadsCfg.back : !!roadsCfg.left;
                    const hasPosCap = isLR ? !!roadsCfg.front : !!roadsCfg.right;
                    const extNeg = hasNegCap ? (roadOffset3D + roadWidth3D) : roadWidth3D;
                    const extPos = hasPosCap ? (roadOffset3D + roadWidth3D) : roadWidth3D;
                    const totalSpan = len + extNeg + extPos;
                    const spanShift = (extPos - extNeg) * 0.5;
                    const roadCx = isLR ? cx : (cx + spanShift);
                    const roadCz = isLR ? (cz + spanShift) : cz;

                    const rw = isLR ? roadWidth3D : totalSpan;
                    const rd = isLR ? totalSpan : roadWidth3D;
                    const road = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.12, rd), roadMat);
                    road.position.set(roadCx, 0, roadCz);
                    road.receiveShadow = true;
                    houseGroup.add(road);

                    // For corner villa intersections, stop curbs & lane markings cleanly before the corner junction
                    const markSpan = len + (hasNegCap ? 0 : roadWidth3D) + (hasPosCap ? 0 : roadWidth3D);
                    const markShift = ((hasPosCap ? 0 : roadWidth3D) - (hasNegCap ? 0 : roadWidth3D)) * 0.5;
                    const markCx = isLR ? cx : (cx + markShift);
                    const markCz = isLR ? (cz + markShift) : cz;

                    // Raised concrete curbs along road edges (cleanly cleared at corner intersections)
                    const curbW = 0.65 * ppf3D;
                    [-1, 1].forEach(side => {
                        const isOuterSide = (edgeType === 'front' || edgeType === 'right') ? (side === 1) : (side === -1);
                        const cSpan = isOuterSide ? totalSpan : markSpan;
                        const cCx = isOuterSide ? roadCx : markCx;
                        const cCz = isOuterSide ? roadCz : markCz;
                        const curb = new THREE.Mesh(
                            new THREE.BoxGeometry(isLR ? curbW : cSpan, 0.24, isLR ? cSpan : curbW),
                            curbMat
                        );
                        curb.position.set(
                            isLR ? cCx + side * (roadWidth3D * 0.5 - curbW * 0.5) : cCx,
                            0.06,
                            isLR ? cCz : cCz + side * (roadWidth3D * 0.5 - curbW * 0.5)
                        );
                        curb.receiveShadow = true;
                        houseGroup.add(curb);
                    });

                    // Crisp white shoulder lines (never cross through corner intersections)
                    [-1, 1].forEach(side => {
                        const shoulderOff = roadWidth3D * 0.5 - 1.4 * ppf3D;
                        const sLine = new THREE.Mesh(
                            new THREE.BoxGeometry(isLR ? 0.35 * ppf3D : markSpan, 0.14, isLR ? markSpan : 0.35 * ppf3D),
                            edgeLineMat
                        );
                        sLine.position.set(
                            isLR ? markCx + side * shoulderOff : markCx,
                            0.02,
                            isLR ? markCz : markCz + side * shoulderOff
                        );
                        houseGroup.add(sLine);
                    });

                    const dashLen = 6 * ppf3D;
                    const dashGap = 5 * ppf3D;
                    const step = dashLen + dashGap;
                    const count = Math.max(1, Math.floor(markSpan / step));
                    const startPos = -markSpan * 0.5 + step * 0.5;
                    for (let di = 0; di < count; di++) {
                        const offset = startPos + di * step;
                        const dash = new THREE.Mesh(
                            new THREE.BoxGeometry(isLR ? 0.42 * ppf3D : dashLen, 0.15, isLR ? dashLen : 0.42 * ppf3D),
                            centerLineMat
                        );
                        dash.position.set(isLR ? markCx : markCx + offset, 0.025, isLR ? markCz + offset : markCz);
                        houseGroup.add(dash);
                    }
                };

                const p3D = p.map(pt => ({ x: pt.x * scale, z: pt.y * scale }));
                const isCompound = !!(state.compound && state.compound.enabled);
                const cp2D = (typeof getCompoundBoundaryPolygon === 'function') ? getCompoundBoundaryPolygon() : null;
                const cp = (cp2D && Array.isArray(cp2D) && cp2D.length >= 3 && cp2D.every(pt => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)))
                    ? cp2D.map(pt => ({ x: pt.x * scale, z: pt.y * scale }))
                    : p3D;

                // Draw Roads (placed alongside the plot boundary p3D so inset compound walls & ramp stay inside the plot)
                if (p3D.length === 4 && state.roads) {
                    if (state.roads.front) createRoadSegment(p3D[0].x, p3D[0].z, p3D[1].x, p3D[1].z, 'front');
                    if (state.roads.back) createRoadSegment(p3D[3].x, p3D[3].z, p3D[2].x, p3D[2].z, 'back');
                    if (state.roads.left) createRoadSegment(p3D[3].x, p3D[3].z, p3D[0].x, p3D[0].z, 'left');
                    if (state.roads.right) createRoadSegment(p3D[1].x, p3D[1].z, p3D[2].x, p3D[2].z, 'right');
                }

                // Build 3D Compound Wall, Pillars, Main Gate & Car Ramp (Supports Rect & Multi-Point Polygons)
                if (isCompound && p.length >= 3 && cp && cp.length >= 3) {
                    try {
                        create3DCompoundSystem(cp, p, ppf3D, scale, houseGroup);
                    } catch (compoundErr) {
                        console.warn('create3DCompoundSystem error:', compoundErr);
                    }
                }

                try {
                    // Support N-point polygon plinth (Update 3)
                    const shape = new THREE.Shape();
                    shape.moveTo(p[0].x * scale, p[0].y * scale);
                    for (let i = 1; i < p.length; i++) {
                        shape.lineTo(p[i].x * scale, p[i].y * scale);
                    }
                    shape.closePath();

                    // Standardized 9-inch slab or elevated Base Slab / Plinth from ground (0) up to plinthY3D
                    const baseExtrudeDepth = plinthY3D > 0.05 ? plinthY3D : slabThickness;
                    const groundExtrude = new THREE.ExtrudeGeometry(shape, {
                        depth: baseExtrudeDepth,
                        bevelEnabled: false
                    });
                    const groundFloorObj = (state.floors && state.floors.length > 0) ? state.floors[0] : null;
                    const groundMatId = (groundFloorObj && groundFloorObj.floorMaterial) || state.floorMaterial;
                    const groundMat = groundMatId ? getThreeMaterial(groundMatId, 20, 11, { isFloorSlab: true }) : getPBRMaterial('marble', 0xf5f2ec, 0.22, 0.04, 0.035, 0.035);
                    let groundEdgeMat = wallMat;
                    if (groundFloorObj && groundFloorObj.slabEdgeMaterial) {
                        groundEdgeMat = getThreeMaterial(groundFloorObj.slabEdgeMaterial, 20, 1) || wallMat;
                    } else if (groundFloorObj && groundFloorObj.outerWalls && groundFloorObj.outerWalls[0]) {
                        const w0 = groundFloorObj.outerWalls[0];
                        if (w0.surfaces && w0.surfaces.exterior && w0.surfaces.exterior.materialId) {
                            groundEdgeMat = getThreeMaterial(w0.surfaces.exterior.materialId, 20, 1, w0.surfaces.exterior) || wallMat;
                        } else if (w0.customMaterial) {
                            groundEdgeMat = getThreeMaterial(w0.customMaterial, 20, 1) || wallMat;
                        }
                    }

                    const floor = new THREE.Mesh(groundExtrude, [groundMat, groundEdgeMat]);
                    floor.rotation.x = Math.PI / 2;
                    const effectivePlinthY3D = Math.max(0.25 * ppf3D, plinthY3D);
                    floor.position.y = effectivePlinthY3D;
                    floor.receiveShadow = true;
                    floor.castShadow = true;
                    floor.userData = { isFloorSlab: true, floorIndex: 0, floor: groundFloorObj };
                    houseGroup.add(floor);
                } catch (slabErr) {
                    console.warn('Plinth slab extrude error:', slabErr);
                }
            }
        }

        // ------------------------------------------------------------------------
        // Multi-Floor Vertical Stacking Engine (with optional 3D Floor Cutoff)
        // ------------------------------------------------------------------------
        const allFloors = (state.floors && state.floors.length > 0) ? state.floors : [{
            name: 'Ground',
            partitions: state.partitions || [],
            rooms: state.rooms || [],
            assets: state.assets || []
        }];
        if (typeof syncFloorCutoffDropdown === 'function') syncFloorCutoffDropdown(allFloors);
        const max3D = (state.max3DFloorIndex !== undefined && state.max3DFloorIndex >= 0) ? state.max3DFloorIndex : (allFloors.length - 1);
        const floorsToRender = allFloors.slice(0, Math.min(allFloors.length, max3D + 1));

        let runningFloorBaseY = Math.max(0.25 * ppf3D, plinthY3D);
        floorsToRender.forEach((floor, floorIndex) => {
            const floorWallHeightFt = (floor && Number(floor.wallHeightFt) > 0) ? Number(floor.wallHeightFt) : (Number(state.wallHeightFt) || 11);
            const wallHeight = floorWallHeightFt * ppf3D;
            const slabThickness = (floor && Number(floor.roofThicknessFt) > 0) ? Number(floor.roofThicknessFt) * ppf3D : (0.75 * ppf3D);
            const baseY = runningFloorBaseY;
            const floorBaseY = baseY;
            const floorGroup = new THREE.Group();
            floorGroup.position.y = baseY;
            floorGroup.userData = { floorIndex: floorIndex, floor: floor };

            const floorAssets = floor.assets || [];
            const floorBaseSlabs = floorAssets.filter(a => a && a.type === 'asset_base_slab' && Number.isFinite(a.x1) && Number.isFinite(a.y1) && Number.isFinite(a.x2) && Number.isFinite(a.y2));
            const ppf2D = state.pixelsPerFoot || 15;
            const getLocalBaseSlabFt = (px2D, py2D) => {
                let maxH = 0;
                for (let b = 0; b < floorBaseSlabs.length; b++) {
                    const bs = floorBaseSlabs[b];
                    const bx1 = Math.min(bs.x1, bs.x2) - 0.45 * ppf2D;
                    const bx2 = Math.max(bs.x1, bs.x2) + 0.45 * ppf2D;
                    const by1 = Math.min(bs.y1, bs.y2) - 0.45 * ppf2D;
                    const by2 = Math.max(bs.y1, bs.y2) + 0.45 * ppf2D;
                    if (px2D >= bx1 && px2D <= bx2 && py2D >= by1 && py2D <= by2) {
                        maxH = Math.max(maxH, Number(bs.heightFt) || 2);
                    }
                }
                return maxH;
            };

            // Render Raised Base Slabs on this floor (e.g. split-level 2 ft raised rooms/wings, flush against walls)
            floorBaseSlabs.forEach(bs => {
                const pad3D = 0.15 * ppf3D;
                const bx1 = Math.min(bs.x1, bs.x2) * scale - pad3D;
                const bz1 = Math.min(bs.y1, bs.y2) * scale - pad3D;
                const bw = Math.abs(bs.x2 - bs.x1) * scale + pad3D * 2;
                const bd = Math.abs(bs.y2 - bs.y1) * scale + pad3D * 2;
                const bh = Math.max(0.2, Number(bs.heightFt) || 2) * ppf3D;
                if (bw > 0.2 && bd > 0.2) {
                    const topMat = getPBRMaterial('marble', 0xf5f2ec, 0.25, 0.04, 0.2, 0.2);
                    const sideMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65, metalness: 0.05 });
                    const bsMesh = new THREE.Mesh(
                        new THREE.BoxGeometry(bw, bh, bd),
                        [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
                    );
                    bsMesh.position.set(bx1 + bw / 2, bh / 2, bz1 + bd / 2);
                    bsMesh.castShadow = true;
                    bsMesh.receiveShadow = true;
                    bsMesh.userData = { item: bs, floor: floor, type: 'asset_base_slab' };
                    floorGroup.add(bsMesh);
                }
            });

            // Strict Floor Wall Isolation: Render only this floor's outer perimeter walls and partitions
            const floorOuterWalls = Array.isArray(floor.outerWalls) ? floor.outerWalls : (floorIndex === 0 ? state.outerWalls : []);
            const allWalls = [...(floorOuterWalls || []), ...(floor.partitions || [])];
            allWalls.forEach(wall => {
                try {
                    if (!wall || !Number.isFinite(wall.x1) || !Number.isFinite(wall.y1) || !Number.isFinite(wall.x2) || !Number.isFinite(wall.y2)) return;
                    const x1 = wall.x1 * scale;
                    const z1 = wall.y1 * scale;
                    const x2 = wall.x2 * scale;
                    const z2 = wall.y2 * scale;
                    const thickFt = (typeof getWallThicknessFt === 'function') ? getWallThicknessFt(wall) : (wall.thickness === 'thick' ? 0.75 : 0.45);
                    const thickness = thickFt * ppf3D;
                    const wallLength = Math.hypot(x2 - x1, z2 - z1);
                    if (!Number.isFinite(wallLength) || wallLength < 0.1) return;
                    const isBoundarySeg = (floorIndex === 0 && state.outerBoundary && state.outerBoundary.enabled && (wall.isOuterBoundary || floorOuterWalls.includes(wall)));
                    const hFt = wall.heightFt ? parseFloat(wall.heightFt) : (isBoundarySeg ? (parseFloat(state.outerBoundary.heightFt) || 5) : (wallHeight / ppf3D));
                    const curWallH = (Number.isFinite(hFt) && hFt > 0 ? hFt : 11) * ppf3D;
                    const slabElevFt = getLocalBaseSlabFt((wall.x1 + wall.x2) * 0.5, (wall.y1 + wall.y2) * 0.5);
                    // Keep walls grounded at base (0) so there is never an air gap under walls; elevate doors/windows/balcony walls onto the slab
                    const elevFt = wall.baseElevationFt ? parseFloat(wall.baseElevationFt) : 0;
                    const curElev = (Number.isFinite(elevFt) ? elevFt : 0) * ppf3D;

                    const defaultMat = (wall.classification === 'exterior' || wall.thickness === 'thick') ? wallMat : interiorMat;
                    const mat = wall.customMaterial ? getThreeMaterial(wall.customMaterial, wallLength, curWallH) : defaultMat;

                    const prevChildCount = floorGroup.children.length;
                    if (wall.type === 'door') create3DDoor(x1, z1, x2, z2, curWallH, thickness, wall.subType, floorGroup, mat, wall, floor);
                    else if (wall.type === 'window') create3DWindow(x1, z1, x2, z2, curWallH, thickness, mat, floorGroup, wall, floor);
                    else if (wall.type === 'balcony_wall') create3DBalconyWall(x1, z1, x2, z2, wall.heightFt || 3, thickness, floorGroup, wall, floor, mat);
                    else create3DWall(x1, z1, x2, z2, curWallH, thickness, mat, floorGroup, wall, floor, curElev);

                    if (slabElevFt > 0 && (wall.type === 'door' || wall.type === 'window' || wall.type === 'balcony_wall')) {
                        for (let nc = prevChildCount; nc < floorGroup.children.length; nc++) {
                            floorGroup.children[nc].position.y += slabElevFt * ppf3D;
                        }
                    }
                } catch (wErr) {
                    console.warn('3D wall element generation error:', wErr);
                }
            });

            // Floor Assets (Slabs, Stairs, Furniture)
            const legacyStairs = floorAssets.filter(a => a && a.type === 'asset_stair' && a.subType === 'main' && !a.layout && a.x === undefined);

            floorAssets.forEach(asset => {
                try {
                    if (!asset || asset.type === 'asset_base_slab') return;
                    const ax2D = asset.x !== undefined ? asset.x : ((asset.x1 !== undefined && asset.x2 !== undefined) ? (asset.x1 + asset.x2) * 0.5 : 0);
                    const ay2D = asset.y !== undefined ? asset.y : ((asset.y1 !== undefined && asset.y2 !== undefined) ? (asset.y1 + asset.y2) * 0.5 : 0);
                    const prevCount = floorGroup.children.length;
                    const astSlabFt = getLocalBaseSlabFt(ax2D, ay2D);
                    if (asset.type === 'asset_slab') {
                        if (Number.isFinite(asset.x1) && Number.isFinite(asset.y1) && Number.isFinite(asset.x2) && Number.isFinite(asset.y2)) {
                            create3DKitchenSlab(asset.x1 * scale, asset.y1 * scale, asset.x2 * scale, asset.y2 * scale, ppf3D, floorGroup, asset, floor);
                        }
                    } else if (asset.type === 'asset_stair') {
                        if (asset.subType === 'base') {
                            create3DStair(asset.x1 * scale, asset.y1 * scale, asset.x2 * scale, asset.y2 * scale, astSlabFt * ppf3D, ppf3D, true, floorGroup, asset, floor);
                        } else if (asset.layout || asset.x !== undefined) {
                            create3DStaircase(asset, floorGroup, ppf3D, scale, floor, astSlabFt);
                        }
                    } else if (asset.type === 'asset_pillar') {
                        create3DPillar(asset, floorGroup, ppf3D, scale, floor, wallHeight);
                    } else if (asset.type === 'asset_lift') {
                        create3DLift(asset, floorGroup, ppf3D, scale, floor, wallHeight + slabThickness);
                    } else if (asset.type.startsWith('furn_')) {
                        create3DFurniture(asset, scale, ppf3D, floorGroup, floor);
                    }
                    if (astSlabFt > 0 && asset.type !== 'asset_stair') {
                        for (let nc = prevCount; nc < floorGroup.children.length; nc++) {
                            floorGroup.children[nc].position.y += astSlabFt * ppf3D;
                        }
                    }
                } catch (astErr) {
                    console.warn('3D asset generation error:', astErr);
                }
            });

            // Render MEP Assets on this floor (Electrical, Plumbing & Sanitary)
            const floorMep = floor.mepAssets || (floorIndex === 0 && state.mepAssets) || [];
            floorMep.forEach(mep => {
                try {
                    if (!mep) return;
                    const prevMepCount = floorGroup.children.length;
                    if (mep.type === 'mep_overhead_tank') {
                        const totalRoofY = plinthY3D + floorsToRender.length * floorStep;
                        create3DMEPAsset(mep, houseGroup, ppf3D, scale, floor, wallHeight, totalRoofY);
                    } else if (mep.type === 'mep_septic_tank') {
                        create3DMEPAsset(mep, houseGroup, ppf3D, scale, floor, wallHeight, 0);
                    } else {
                        create3DMEPAsset(mep, floorGroup, ppf3D, scale, floor, wallHeight, 0);
                        // Ceiling & high-wall MEP fixtures are anchored to wallHeight (ceiling underside), not floor/base slab
                        const isCeilingAnchoredMep = (mep.type === 'mep_ceiling_fan' || mep.type === 'mep_light_ceiling' || mep.type === 'mep_wall_ac' || mep.type === 'mep_exhaust_fan');
                        const mepSlabFt = isCeilingAnchoredMep ? 0 : getLocalBaseSlabFt(mep.x || 0, mep.y || 0);
                        if (mepSlabFt > 0) {
                            for (let nc = prevMepCount; nc < floorGroup.children.length; nc++) {
                                floorGroup.children[nc].position.y += mepSlabFt * ppf3D;
                            }
                        }
                    }
                } catch (mepErr) {
                    console.warn('3D MEP asset generation error:', mepErr);
                }
            });

            const landingOffset = 1.5 * ppf3D;
            const stepRise = (7 / 12) * ppf3D;

            legacyStairs.forEach((s, idx) => {
                try {
                    if (!s || !Number.isFinite(s.x1) || !Number.isFinite(s.y1) || !Number.isFinite(s.x2) || !Number.isFinite(s.y2)) return;
                    let startHeight = 0;
                    let rotationPoint = null;
                    let isStartConnected = false;

                    for (let i = 0; i < idx; i++) {
                        if (legacyStairs[i] && Math.hypot(s.x1 - legacyStairs[i].x2, s.y1 - legacyStairs[i].y2) < 2 * (state.pixelsPerFoot || 15)) {
                            startHeight = legacyStairs[i].calculatedEndY || 0;
                            rotationPoint = { x: s.x1 * scale, z: s.y1 * scale };
                            isStartConnected = true;
                            break;
                        }
                    }

                    let isEndConnected = false;
                    for (let k = idx + 1; k < legacyStairs.length; k++) {
                        if (legacyStairs[k] && Math.hypot(s.x2 - legacyStairs[k].x1, s.y2 - legacyStairs[k].y1) < 2 * (state.pixelsPerFoot || 15)) {
                            isEndConnected = true;
                            break;
                        }
                    }

                    let x1_3d = s.x1 * scale;
                    let z1_3d = s.y1 * scale;
                    let x2_3d = s.x2 * scale;
                    let z2_3d = s.y2 * scale;
                    const angle = Math.atan2(z2_3d - z1_3d, x2_3d - x1_3d);
                    const origLength3D = Math.hypot(x2_3d - x1_3d, z2_3d - z1_3d);
                    let clipAmount = 0;

                    if (isStartConnected) clipAmount += landingOffset;
                    if (isEndConnected) clipAmount += landingOffset;

                    if (isStartConnected && rotationPoint) {
                        const landingWidth = 3 * ppf3D;
                        const landingGeo = new THREE.BoxGeometry(landingWidth, stepRise * 2, landingWidth);
                        const landingMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
                        const landing = new THREE.Mesh(landingGeo, landingMat);
                        landing.position.set(rotationPoint.x, startHeight, rotationPoint.z);
                        landing.castShadow = true;
                        landing.receiveShadow = true;
                        floorGroup.add(landing);
                    }

                    if (origLength3D > clipAmount) {
                        if (isStartConnected) { x1_3d += Math.cos(angle) * landingOffset; z1_3d += Math.sin(angle) * landingOffset; }
                        if (isEndConnected) { x2_3d -= Math.cos(angle) * landingOffset; z2_3d -= Math.sin(angle) * landingOffset; }
                        s.calculatedEndY = create3DStair(x1_3d, z1_3d, x2_3d, z2_3d, startHeight, ppf3D, false, floorGroup, s, floor);
                    } else {
                        s.calculatedEndY = startHeight;
                    }
                } catch (stairErr) {
                    console.warn('3D legacy stair generation error:', stairErr);
                }
            });

            // Room labels are purely zone labels; do not auto-drop procedural 3D furniture models with room labels.

            // Automatic Interior Room Lighting at Night (Warm PointLight + Glowing Ceiling Lamp)
            const roomsToLight = (floor.rooms && floor.rooms.length > 0) ? floor.rooms : (floorIndex === 0 && state.rooms && state.rooms.length > 0 ? state.rooms : []);
            if (roomsToLight.length > 0) {
                roomsToLight.forEach(room => {
                    try {
                        if (!room || !Number.isFinite(room.x) || !Number.isFinite(room.y)) return;
                        const rx = room.x * scale;
                        const rz = room.y * scale;

                        // Warm PointLight (color: 0xffe4b5, distance: 60, decay: 1.5) just below ceiling
                        const pLight = new THREE.PointLight(0xffe4b5, 0, 60, 1.5);
                        pLight.position.set(rx, wallHeight - 1.5, rz);
                        floorGroup.add(pLight);

                        interiorLights.push({ light: pLight, fixture: null, floorIndex: floorIndex });
                    } catch (lightErr) {
                        console.warn('3D interior light error:', lightErr);
                    }
                });
            } else if (state.boundaryPolygon && Array.isArray(state.boundaryPolygon) && state.boundaryPolygon.length >= 3) {
                try {
                    // Fallback: place a central ceiling PointLight if no specific rooms are assigned yet
                    const validPts = state.boundaryPolygon.filter(pt => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y));
                    if (validPts.length >= 3) {
                        const cx = (validPts.reduce((s, pt) => s + pt.x, 0) / validPts.length) * scale;
                        const cz = (validPts.reduce((s, pt) => s + pt.y, 0) / validPts.length) * scale;

                        const pLight = new THREE.PointLight(0xffe4b5, 0, 70, 1.5);
                        pLight.position.set(cx, wallHeight - 1.5, cz);
                        floorGroup.add(pLight);

                        interiorLights.push({ light: pLight, fixture: null, floorIndex: floorIndex });
                    }
                } catch (fbLightErr) {
                    console.warn('3D fallback ceiling light error:', fbLightErr);
                }
            }

            // Render Exterior Chajjas / Cantilever Canopies on this floor
            const floorChajjas = floor.chajjas || [];
            if (floorChajjas.length > 0 && state.boundaryPolygon && state.boundaryPolygon.length === 4) {
                const p = state.boundaryPolygon;
                const chajjaMat = new THREE.MeshStandardMaterial({
                    color: 0xf1f5f9,
                    roughness: 0.55,
                    metalness: 0.04
                });
                const fasciaMat = new THREE.MeshStandardMaterial({
                    color: 0xffffff,
                    roughness: 0.42,
                    metalness: 0.06
                });
                const dripMat = new THREE.MeshStandardMaterial({
                    color: 0x94a3b8,
                    roughness: 0.6,
                    metalness: 0.08
                });
                const centX = (p.reduce((s, pt) => s + pt.x, 0) / p.length) * scale;
                const centZ = (p.reduce((s, pt) => s + pt.y, 0) / p.length) * scale;
                const halfWallTh = 0.375 * ppf3D; // Half of 9" outer wall thickness so chajja sits 100% flush with outer wall corners

                floorChajjas.forEach(ch => {
                    try {
                        let A, B;
                        if (ch.side === 'front') { A = p[0]; B = p[1]; }
                        else if (ch.side === 'right') { A = p[1]; B = p[2]; }
                        else if (ch.side === 'back') { A = p[2]; B = p[3]; }
                        else if (ch.side === 'left') { A = p[3]; B = p[0]; }
                        if (!A || !B || !Number.isFinite(A.x) || !Number.isFinite(A.y) || !Number.isFinite(B.x) || !Number.isFinite(B.y)) return;

                        const ax = A.x * scale, az = A.y * scale;
                        const bx = B.x * scale, bz = B.y * scale;
                        const dx = bx - ax, dz = bz - az;
                        const len = Math.hypot(dx, dz);
                        if (len < 0.5) return;

                        const tx = dx / len, tz = dz / len;
                        let nx = -tz, nz = tx;
                        const midEdgeX = (ax + bx) / 2;
                        const midEdgeZ = (az + bz) / 2;
                        if ((midEdgeX - centX) * nx + (midEdgeZ - centZ) * nz < 0) {
                            nx = -nx;
                            nz = -nz;
                        }

                        const ext = (ch.depth || 3) * ppf3D;
                        // Start flush at outer wall face (-0.015 inset to prevent seam gap without Z-fighting roof top)
                        const wallOutOffset = halfWallTh - 0.015 * ppf3D;
                        const totalSpan = len + halfWallTh * 2;
                        const projDepth = Math.max(0.5 * ppf3D, ext - wallOutOffset);
                        const isRoofLevel = (ch.level !== 'lintel');
                        const chThickness = isRoofLevel ? slabThickness : (0.34 * ppf3D);
                        const targetY = isRoofLevel ? (wallHeight + slabThickness) : (7 * ppf3D);
                        const angle = Math.atan2(dz, dx);

                        // Center the chajja box along the wall edge and outward from outer wall face
                        const chCenterX = midEdgeX + nx * (wallOutOffset + projDepth / 2);
                        const chCenterZ = midEdgeZ + nz * (wallOutOffset + projDepth / 2);

                        const chGroup = new THREE.Group();
                        chGroup.position.set(chCenterX, targetY - chThickness / 2, chCenterZ);
                        chGroup.rotation.y = -angle;

                        // Main cantilevered chajja / balcony base slab (uniform monolithic slab, flush with outer wall corners)
                        const chMesh = new THREE.Mesh(new THREE.BoxGeometry(totalSpan, chThickness, projDepth), chajjaMat);
                        chMesh.castShadow = true;
                        chMesh.receiveShadow = true;
                        chGroup.add(chMesh);

                        floorGroup.add(chGroup);
                    } catch (chErr) {
                        console.warn('3D chajja generation error:', chErr);
                    }
                });
            }

            houseGroup.add(floorGroup);
            registerMeshCollisionsForObject(floorGroup, ppf3D);

            // Apply Floor Opacity Ghosting for inactive floors
            if (state.floorGhostingOpacity !== undefined && state.floorGhostingOpacity < 0.99) {
                const isCurrent = (floorIndex === state.currentFloorIndex);
                const targetOpacity = isCurrent ? 1.0 : state.floorGhostingOpacity;
                floorGroup.traverse(node => {
                    if (node.isMesh && node.material) {
                        const mats = Array.isArray(node.material) ? node.material : [node.material];
                        mats.forEach(m => {
                            m.transparent = targetOpacity < 0.99;
                            m.opacity = targetOpacity;
                        });
                    }
                });
            }

            // Guaranteed Stairwell & Ventilation Roof/Ceiling Slab with Cutouts (and Editable Roof Extents)
            const isTopFloor = (floorIndex === floorsToRender.length - 1);
            const floorStairs = (floor.assets || []).filter(a => a && a.type === 'asset_stair' && (a.subType === 'main' || a.layout || a.x !== undefined) && a.subType !== 'base' && a.autoCutout !== false);
            const floorVoids = (floor.assets || []).filter(a => a && a.type === 'asset_void' && Number.isFinite(a.x1) && Number.isFinite(a.y1) && Number.isFinite(a.x2) && Number.isFinite(a.y2));
            const floorRoofs = (floor.assets || []).filter(a => a && a.type === 'asset_roof' && Number.isFinite(a.x1) && Number.isFinite(a.y1) && Number.isFinite(a.x2) && Number.isFinite(a.y2));
            const floorLifts = floorAssets.filter(a => a && a.type === 'asset_lift' && a.autoCutout !== false);
            const allVoidAssets = [...floorStairs, ...floorVoids, ...floorLifts];
            const isOuterBoundaryGround = (floorIndex === 0 && state.outerBoundary && state.outerBoundary.enabled);
            const shouldRenderSlab = isOuterBoundaryGround
                ? (floorRoofs.length > 0 || !isTopFloor)
                : (!isTopFloor || state.showRoof || floorRoofs.length > 0);

            if (shouldRenderSlab && state.boundaryPolygon && Array.isArray(state.boundaryPolygon) && state.boundaryPolygon.length >= 3) {
                const p = state.boundaryPolygon;
                const validPoints = p.every(pt => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y));
                if (validPoints) {
                    const outerExpandPx = 0.375 * ppf3D; // Half of 9" outer wall so roof sits flush with exterior wall face
                    let defaultRoofPoly = p;
                    if (floorOuterWalls && floorOuterWalls.length >= 4 && state.compound && state.compound.enabled) {
                        let wMinX = Infinity, wMaxX = -Infinity, wMinY = Infinity, wMaxY = -Infinity;
                        floorOuterWalls.forEach(w => {
                            if (!w || !Number.isFinite(w.x1) || !Number.isFinite(w.y1)) return;
                            wMinX = Math.min(wMinX, w.x1, w.x2); wMaxX = Math.max(wMaxX, w.x1, w.x2);
                            wMinY = Math.min(wMinY, w.y1, w.y2); wMaxY = Math.max(wMaxY, w.y1, w.y2);
                        });
                        if (Number.isFinite(wMinX)) {
                            defaultRoofPoly = [
                                { x: wMinX, y: wMaxY },
                                { x: wMaxX, y: wMaxY },
                                { x: wMaxX, y: wMinY },
                                { x: wMinX, y: wMinY }
                            ];
                        }
                    }
                    let rCx = 0, rCy = 0;
                    defaultRoofPoly.forEach(pt => { rCx += pt.x * scale; rCy += pt.y * scale; });
                    rCx /= defaultRoofPoly.length;
                    rCy /= defaultRoofPoly.length;
                    const expandedDefaultPoly = defaultRoofPoly.map(pt => {
                        const px3 = pt.x * scale;
                        const py3 = pt.y * scale;
                        const dx = px3 - rCx;
                        const dy = py3 - rCy;
                        const sx = dx === 0 ? 0 : (dx > 0 ? outerExpandPx : -outerExpandPx);
                        const sy = dy === 0 ? 0 : (dy > 0 ? outerExpandPx : -outerExpandPx);
                        return { x: (px3 + sx) / scale, y: (py3 + sy) / scale };
                    });
                    let roofPolygons = [];
                    if (floorRoofs.length > 0) {
                        roofPolygons = floorRoofs.map(r => {
                            const rx1 = Math.min(r.x1, r.x2), rx2 = Math.max(r.x1, r.x2);
                            const ry1 = Math.min(r.y1, r.y2), ry2 = Math.max(r.y1, r.y2);
                            return [{ x: rx1, y: ry1 }, { x: rx2, y: ry1 }, { x: rx2, y: ry2 }, { x: rx1, y: ry2 }];
                        });
                    } else if (!isOuterBoundaryGround) {
                        roofPolygons = [expandedDefaultPoly];
                    }

                    let slabMatId = null;
                    if (isTopFloor) {
                        slabMatId = floor.floorMaterial || state.floorMaterial;
                    } else if (floorIndex + 1 < floorsToRender.length) {
                        slabMatId = floorsToRender[floorIndex + 1].floorMaterial || floor.floorMaterial || state.floorMaterial;
                    } else {
                        slabMatId = floor.floorMaterial || state.floorMaterial;
                    }

                    const roofMat = slabMatId ? getThreeMaterial(slabMatId) : getPBRMaterial(isTopFloor ? 'plaster' : 'marble', isTopFloor ? 0xd6cfc4 : 0xf5f2ec, isTopFloor ? 0.78 : 0.22, 0.03, 0.035, 0.035);

                    // Match outer vertical slab fascia edge to exterior wall finish (never stretched marble veining)
                    let slabEdgeMat = wallMat;
                    const refFloor = (floorIndex + 1 < floorsToRender.length) ? floorsToRender[floorIndex + 1] : floor;
                    if (floor.slabEdgeMaterial) {
                        slabEdgeMat = getThreeMaterial(floor.slabEdgeMaterial, 20, 1) || wallMat;
                    } else if (floorOuterWalls && floorOuterWalls.length > 0) {
                        const extW = floorOuterWalls.find(w => w && ((w.surfaces && w.surfaces.exterior && w.surfaces.exterior.materialId) || w.customMaterial));
                        if (extW) {
                            if (extW.surfaces && extW.surfaces.exterior && extW.surfaces.exterior.materialId) {
                                slabEdgeMat = getThreeMaterial(extW.surfaces.exterior.materialId, 20, 1, extW.surfaces.exterior) || wallMat;
                            } else if (extW.customMaterial) {
                                slabEdgeMat = getThreeMaterial(extW.customMaterial, 20, 1) || wallMat;
                            }
                        }
                    } else if (refFloor && refFloor.slabEdgeMaterial) {
                        slabEdgeMat = getThreeMaterial(refFloor.slabEdgeMaterial, 20, 1) || wallMat;
                    }

                    roofPolygons.forEach((poly, rIdx) => {
                        const roofShape = new THREE.Shape();
                        roofShape.moveTo(poly[0].x * scale, poly[0].y * scale);
                        for (let i = 1; i < poly.length; i++) {
                            roofShape.lineTo(poly[i].x * scale, poly[i].y * scale);
                        }
                        roofShape.closePath();

                        // Calculate exact staircase & ventilation void footprints & cut the hole(s)
                        try {
                            addStairVoidHoles(roofShape, allVoidAssets, scale, ppf3D, poly);
                        } catch (voidErr) {
                            console.warn('addStairVoidHoles error:', voidErr);
                        }

                        let roofGeo;
                        try {
                            roofGeo = new THREE.ExtrudeGeometry(roofShape, {
                                depth: slabThickness,
                                bevelEnabled: false
                            });
                        } catch (err) {
                            console.warn('Triangulation fallback for ceiling/roof slab:', err);
                            const fallbackRoof = new THREE.Shape();
                            fallbackRoof.moveTo(poly[0].x * scale, poly[0].y * scale);
                            for (let i = 1; i < poly.length; i++) {
                                fallbackRoof.lineTo(poly[i].x * scale, poly[i].y * scale);
                            }
                            fallbackRoof.closePath();
                            roofGeo = new THREE.ExtrudeGeometry(fallbackRoof, {
                                depth: slabThickness,
                                bevelEnabled: false
                            });
                        }

                        // Group roof triangles into 7 independent paintable surfaces:
                        // 0: top, 1: bottom, 2: front, 3: back, 4: left, 5: right, 6: cutout interior
                        const nonIdxGeo = roofGeo.index ? roofGeo.toNonIndexed() : roofGeo;
                        nonIdxGeo.computeVertexNormals();
                        const posAttr = nonIdxGeo.attributes.position;
                        const normAttr = nonIdxGeo.attributes.normal;
                        const polyXs = poly.map(pt => pt.x * scale);
                        const polyYs = poly.map(pt => pt.y * scale);
                        const pMinX = Math.min(...polyXs), pMaxX = Math.max(...polyXs);
                        const pMinY = Math.min(...polyYs), pMaxY = Math.max(...polyYs);
                        const eps = 0.35;

                        const buckets = [[], [], [], [], [], [], []];
                        const uvArr = nonIdxGeo.attributes.uv ? nonIdxGeo.attributes.uv.array : null;
                        const posArr = posAttr.array;
                        const normArr = normAttr.array;
                        const vCount = posAttr.count;

                        for (let vi = 0; vi < vCount; vi += 3) {
                            const nx = (normArr[vi * 3] + normArr[(vi + 1) * 3] + normArr[(vi + 2) * 3]) / 3;
                            const ny = (normArr[vi * 3 + 1] + normArr[(vi + 1) * 3 + 1] + normArr[(vi + 2) * 3 + 1]) / 3;
                            const nz = (normArr[vi * 3 + 2] + normArr[(vi + 1) * 3 + 2] + normArr[(vi + 2) * 3 + 2]) / 3;
                            const cx3 = (posArr[vi * 3] + posArr[(vi + 1) * 3] + posArr[(vi + 2) * 3]) / 3;
                            const cy3 = (posArr[vi * 3 + 1] + posArr[(vi + 1) * 3 + 1] + posArr[(vi + 2) * 3 + 1]) / 3;

                            let grpIdx = 6;
                            if (nz < -0.5) grpIdx = 0; // Top
                            else if (nz > 0.5) grpIdx = 1; // Bottom
                            else {
                                const onOuter = (Math.abs(cx3 - pMinX) < eps || Math.abs(cx3 - pMaxX) < eps || Math.abs(cy3 - pMinY) < eps || Math.abs(cy3 - pMaxY) < eps);
                                if (!onOuter && (allVoidAssets.length > 0 || floorRoofs.length > 0)) {
                                    grpIdx = 6; // Cutout interior
                                } else if (ny >= 0.5) grpIdx = 2; // Front
                                else if (ny <= -0.5) grpIdx = 3; // Back
                                else if (nx <= -0.5) grpIdx = 4; // Left
                                else if (nx >= 0.5) grpIdx = 5; // Right
                                else grpIdx = 2;
                            }
                            buckets[grpIdx].push(vi);
                        }

                        const sortedPos = new Float32Array(vCount * 3);
                        const sortedNorm = new Float32Array(vCount * 3);
                        const sortedUv = uvArr ? new Float32Array(vCount * 2) : null;
                        nonIdxGeo.clearGroups();
                        let outVert = 0;
                        for (let g = 0; g < 7; g++) {
                            const start = outVert;
                            const list = buckets[g];
                            for (let b = 0; b < list.length; b++) {
                                const vi = list[b];
                                for (let k = 0; k < 3; k++) {
                                    const srcV = vi + k;
                                    sortedPos[outVert * 3] = posArr[srcV * 3];
                                    sortedPos[outVert * 3 + 1] = posArr[srcV * 3 + 1];
                                    sortedPos[outVert * 3 + 2] = posArr[srcV * 3 + 2];
                                    sortedNorm[outVert * 3] = normArr[srcV * 3];
                                    sortedNorm[outVert * 3 + 1] = normArr[srcV * 3 + 1];
                                    sortedNorm[outVert * 3 + 2] = normArr[srcV * 3 + 2];
                                    if (sortedUv) {
                                        sortedUv[outVert * 2] = uvArr[srcV * 2];
                                        sortedUv[outVert * 2 + 1] = uvArr[srcV * 2 + 1];
                                    }
                                    outVert++;
                                }
                            }
                            if (outVert > start) {
                                nonIdxGeo.addGroup(start, outVert - start, g);
                            }
                        }
                        nonIdxGeo.setAttribute('position', new THREE.BufferAttribute(sortedPos, 3));
                        nonIdxGeo.setAttribute('normal', new THREE.BufferAttribute(sortedNorm, 3));
                        if (sortedUv) nonIdxGeo.setAttribute('uv', new THREE.BufferAttribute(sortedUv, 2));

                        const roofItem = (floorRoofs.length > 0) ? floorRoofs[rIdx] : undefined;
                        const rs = (roofItem && roofItem.roofSurfaces) ? roofItem.roofSurfaces : ((floor && floor.roofSurfaces) ? floor.roofSurfaces : {});
                        const mkRoofMat = (key, defMat) => {
                            const s = rs[key];
                            if (!s) return defMat;
                            if (s.materialId) return getThreeMaterial(s.materialId, 20, 4, s) || defMat;
                            const cl = defMat.clone();
                            if (s.color) cl.color.set(s.color);
                            if (s.roughness !== undefined) cl.roughness = parseFloat(s.roughness);
                            if (s.metalness !== undefined) cl.metalness = parseFloat(s.metalness);
                            return cl;
                        };
                        const roofMatArray = [
                            mkRoofMat('top', roofMat),
                            mkRoofMat('bottom', roofMat),
                            mkRoofMat('front', slabEdgeMat),
                            mkRoofMat('back', slabEdgeMat),
                            mkRoofMat('left', slabEdgeMat),
                            mkRoofMat('right', slabEdgeMat),
                            mkRoofMat('cutout', slabEdgeMat)
                        ];

                        const roofMesh = new THREE.Mesh(nonIdxGeo, roofMatArray);
                        roofMesh.rotation.x = Math.PI / 2;
                        roofMesh.position.y = floorBaseY + wallHeight + slabThickness;
                        roofMesh.receiveShadow = true;
                        roofMesh.castShadow = true;
                        roofMesh.userData = {
                            isRoofSlab: true,
                            isFloorSlab: true,
                            floorIndex: floorIndex,
                            roofOwnerFloor: floor,
                            floor: (floorIndex + 1 < floorsToRender.length) ? floorsToRender[floorIndex + 1] : floor,
                            item: roofItem
                        };
                        houseGroup.add(roofMesh);

                        // Manual Roof Styles (Gable / Hip / Shed / Flat Parapet)
                        const rStyle = (floor && floor.roofStyle) ? floor.roofStyle : 'flat';
                        const rPitchH = Math.max(1, Number(floor && floor.roofPitchFt !== undefined ? floor.roofPitchFt : 5)) * ppf3D;
                        const rOverhang = Math.max(0, Number(floor && floor.roofOverhangFt !== undefined ? floor.roofOverhangFt : 1)) * ppf3D;
                        const rParaH = Math.max(0, Number(floor && floor.roofParapetFt !== undefined ? floor.roofParapetFt : 0)) * ppf3D;

                        if (rStyle !== 'flat' || rParaH > 0) {
                            const rXs = poly.map(pt => pt.x * scale);
                            const rZs = poly.map(pt => pt.y * scale);
                            const rxMin = Math.min(...rXs) - rOverhang, rxMax = Math.max(...rXs) + rOverhang;
                            const rzMin = Math.min(...rZs) - rOverhang, rzMax = Math.max(...rZs) + rOverhang;
                            const rw = rxMax - rxMin, rd = rzMax - rzMin;
                            const rcx = (rxMin + rxMax) * 0.5, rcz = (rzMin + rzMax) * 0.5;
                            const roofTopY = floorBaseY + wallHeight + slabThickness;
                            const pitchedMat = mkRoofMat('top', roofMat);

                            if (rStyle === 'gable') {
                                const gableShape = new THREE.Shape();
                                gableShape.moveTo(-rw / 2, 0);
                                gableShape.lineTo(0, rPitchH);
                                gableShape.lineTo(rw / 2, 0);
                                gableShape.closePath();
                                const gGeo = new THREE.ExtrudeGeometry(gableShape, { depth: rd, bevelEnabled: false });
                                gGeo.translate(0, 0, -rd / 2);
                                const gMesh = new THREE.Mesh(gGeo, pitchedMat);
                                gMesh.position.set(rcx, roofTopY, rcz);
                                gMesh.castShadow = true; gMesh.receiveShadow = true;
                                houseGroup.add(gMesh);
                            } else if (rStyle === 'hip') {
                                const hipGeo = new THREE.ConeGeometry(Math.hypot(rw, rd) * 0.5, rPitchH, 4);
                                hipGeo.rotateY(Math.PI / 4);
                                const hipScaleX = rw / Math.max(0.1, Math.hypot(rw, rd) * 0.707);
                                const hipScaleZ = rd / Math.max(0.1, Math.hypot(rw, rd) * 0.707);
                                const hMesh = new THREE.Mesh(hipGeo, pitchedMat);
                                hMesh.scale.set(hipScaleX, 1, hipScaleZ);
                                hMesh.position.set(rcx, roofTopY + rPitchH * 0.5, rcz);
                                hMesh.castShadow = true; hMesh.receiveShadow = true;
                                houseGroup.add(hMesh);
                            } else if (rStyle === 'shed') {
                                const shedShape = new THREE.Shape();
                                shedShape.moveTo(-rw / 2, 0);
                                shedShape.lineTo(rw / 2, rPitchH);
                                shedShape.lineTo(rw / 2, 0);
                                shedShape.closePath();
                                const sGeo = new THREE.ExtrudeGeometry(shedShape, { depth: rd, bevelEnabled: false });
                                sGeo.translate(0, 0, -rd / 2);
                                const sMesh = new THREE.Mesh(sGeo, pitchedMat);
                                sMesh.position.set(rcx, roofTopY, rcz);
                                sMesh.castShadow = true; sMesh.receiveShadow = true;
                                houseGroup.add(sMesh);
                            } else if (rStyle === 'flat' && rParaH > 0) {
                                const pThick = 0.5 * ppf3D;
                                const pMat = mkRoofMat('front', slabEdgeMat);
                                for (let pi = 0; pi < poly.length; pi++) {
                                    const pa = poly[pi], pb = poly[(pi + 1) % poly.length];
                                    const ax = pa.x * scale, az = pa.y * scale, bx = pb.x * scale, bz = pb.y * scale;
                                    const segLen = Math.hypot(bx - ax, bz - az);
                                    if (segLen < 0.2) continue;
                                    const pMesh = new THREE.Mesh(new THREE.BoxGeometry(segLen, rParaH, pThick), pMat);
                                    pMesh.position.set((ax + bx) * 0.5, roofTopY + rParaH * 0.5, (az + bz) * 0.5);
                                    pMesh.rotation.y = -Math.atan2(bz - az, bx - ax);
                                    pMesh.castShadow = true; pMesh.receiveShadow = true;
                                    houseGroup.add(pMesh);
                                }
                            }
                        }
                    });

                    // Render Ventilation Parapet Curb & Jaali Grille for explicit Roof Cutouts (asset_void)
                    floorVoids.forEach(v => {
                        const vx1 = Math.min(v.x1, v.x2) * scale;
                        const vx2 = Math.max(v.x1, v.x2) * scale;
                        const vz1 = Math.min(v.y1, v.y2) * scale;
                        const vz2 = Math.max(v.y1, v.y2) * scale;
                        const vw = vx2 - vx1;
                        const vd = vz2 - vz1;
                        if (vw < 0.5 || vd < 0.5) return;

                        const isFlush = (v.subType === 'flush_grille' || v.subType === 'flush_open');
                        const isOpen = (v.subType === 'open' || v.subType === 'flush_open');
                        const slabTopY = floorBaseY + wallHeight + slabThickness;
                        const curbH = isFlush ? slabThickness * 0.65 : (0.4 * ppf3D);
                        const curbY = isFlush ? (slabTopY - curbH / 2 + 0.04) : (slabTopY + curbH / 2);
                        const curbT = 0.22 * ppf3D;
                        const curbMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 });
                        const grilleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.7 });

                        const cx = (vx1 + vx2) / 2;
                        const cz = (vz1 + vz2) / 2;
                        [
                            { x: cx, z: vz1, w: vw + curbT, d: curbT },
                            { x: cx, z: vz2, w: vw + curbT, d: curbT },
                            { x: vx1, z: cz, w: curbT, d: vd },
                            { x: vx2, z: cz, w: curbT, d: vd }
                        ].forEach(seg => {
                            const curb = new THREE.Mesh(new THREE.BoxGeometry(seg.w, curbH, seg.d), curbMat);
                            curb.position.set(seg.x, curbY, seg.z);
                            curb.castShadow = true;
                            curb.receiveShadow = true;
                            curb.userData = { item: v, floor: floor, type: 'asset_void' };
                            houseGroup.add(curb);
                        });

                        if (!isOpen) {
                            const barY = isFlush ? (slabTopY - 0.05 * ppf3D) : (slabTopY + curbH * 0.75);
                            const barSpacing = 0.7 * ppf3D;
                            const barCount = Math.max(2, Math.floor(vw / barSpacing));
                            for (let b = 1; b < barCount; b++) {
                                const bx = vx1 + (b * vw) / barCount;
                                const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06 * ppf3D, 0.08 * ppf3D, vd), grilleMat);
                                bar.position.set(bx, barY, cz);
                                bar.castShadow = true;
                                bar.userData = { item: v, floor: floor, type: 'asset_void' };
                                houseGroup.add(bar);
                            }
                        }
                    });
                }
            }
            runningFloorBaseY += wallHeight + slabThickness;
        });

        // Disable frustum culling on all meshes so upper floors and stacked objects never disappear
        disableFrustumCulling(houseGroup);

        // Keep 3D transform handles synchronized with selected object
        update3DGizmoPosition();

        // Render Modeling Studio TopoMesh objects inside main 3D building
        if (Array.isArray(state.modelingMeshes) && state.modelingMeshes.length > 0 && typeof TopoMesh === 'function') {
            const msGroup = new THREE.Group();
            msGroup.userData = { isModelingStudioMirror: true };
            state.modelingMeshes.forEach(rec => {
                if (!rec || rec.visible === false || !rec.topo) return;
                try {
                    const tm = TopoMesh.deserialize(rec.topo);
                    const geom = tm.toBufferGeometry(THREE);
                    const mat = new THREE.MeshStandardMaterial({
                        color: new THREE.Color((rec.material && rec.material.color) || '#cbd5e1'),
                        roughness: rec.material && rec.material.roughness !== undefined ? rec.material.roughness : 0.55,
                        metalness: rec.material && rec.material.metalness !== undefined ? rec.material.metalness : 0.1,
                        side: THREE.DoubleSide
                    });
                    const m = new THREE.Mesh(geom, mat);
                    m.castShadow = true;
                    m.receiveShadow = true;
                    m.position.set(
                        (rec.position && rec.position.x || 0) * ppf3D,
                        (rec.position && rec.position.y || 0) * ppf3D,
                        (rec.position && rec.position.z || 0) * ppf3D
                    );
                    m.rotation.set(
                        ((rec.rotation && rec.rotation.x || 0) * Math.PI) / 180,
                        ((rec.rotation && rec.rotation.y || 0) * Math.PI) / 180,
                        ((rec.rotation && rec.rotation.z || 0) * Math.PI) / 180
                    );
                    m.scale.set(
                        (rec.scale && rec.scale.x || 1) * ppf3D,
                        (rec.scale && rec.scale.y || 1) * ppf3D,
                        (rec.scale && rec.scale.z || 1) * ppf3D
                    );
                    msGroup.add(m);
                } catch (msErr) {
                    console.warn('Could not render modeling mesh in main 3D:', msErr);
                }
            });
            houseGroup.add(msGroup);
        }

        // Render Elevation Studio models directly inside main 3D building (connected & unified)
        if (Array.isArray(state.elevationElements) && state.elevationElements.length > 0 && typeof window.buildElevationStudioElementMesh === 'function') {
            const esGroup = new THREE.Group();
            esGroup.userData = { isElevationStudioMirror: true };
            state.elevationElements.forEach(el => {
                if (!el || el.visible === false) return;
                try {
                    const meshGrp = window.buildElevationStudioElementMesh(el);
                    if (meshGrp) {
                        meshGrp.scale.multiplyScalar(ppf3D);
                        meshGrp.position.multiplyScalar(ppf3D);
                        const elevUD = { isEditable: true, item: el, floor: null, type: 'elevation_element', elevationElementId: el.id };
                        meshGrp.userData = elevUD;
                        meshGrp.traverse(ch => { ch.userData = elevUD; });
                        esGroup.add(meshGrp);
                    }
                } catch (esErr) {
                    console.warn('Could not render elevation element in main 3D:', esErr);
                }
            });
            houseGroup.add(esGroup);
        }

        // Cap active PointLights to 6 so WebGL PBR fragment shader stays fast
        if (Array.isArray(interiorLights) && interiorLights.length > 6) {
            const kept = interiorLights.slice(0, 6);
            for (let li = 6; li < interiorLights.length; li++) {
                const exL = interiorLights[li];
                if (exL && exL.parent) exL.parent.remove(exL);
            }
            interiorLights = kept;
        }
        // Synchronize Sun / Moon and Interior Lighting Simulation with current hour
        updateSunSimulation(currentSimHour);
    } catch (err) {
        console.error('executeGenerate3D error:', err);
    }
}

function toggleRoof() {
    state.showRoof = !state.showRoof;
    const btn = document.getElementById('btn-toggle-roof');
    if (btn) {
        if (state.showRoof) {
            btn.classList.add('bg-blue-100', 'text-blue-700');
            btn.classList.remove('bg-white', 'text-gray-700');
        } else {
            btn.classList.remove('bg-blue-100', 'text-blue-700');
            btn.classList.add('bg-white', 'text-gray-700');
        }
    }
    if (typeof generate3D === 'function') generate3D(true);
    if (state.currentView === 'elevation' && typeof renderActiveElevation === 'function') renderActiveElevation();
    window._needs3DRender = true;
}

// ============================================================================
// Real-Time Day/Night Lighting & Sun Shadow Simulator
// ============================================================================

function updateSunSimulation(hour) {
    let h = parseFloat(hour);
    if (isNaN(h)) h = 12.0;
    h = Math.max(0, Math.min(24, h));
    currentSimHour = h;
    if (state.sunSimulation) {
        state.sunSimulation.hour = h;
    }

    const wantHdri = (h >= 6.0 && h <= 18.5) ? 'day' : 'night';
    if (typeof _currentHdriMode !== 'undefined' && _currentHdriMode !== wantHdri) {
        initHDRILighting(wantHdri);
    }
    window._needs3DRender = true;

    // 1. East-to-West Sun Arc (6:00 AM to 6:00 PM) or Night Moon Arc
    if (h >= 6.0 && h <= 18.0) {
        // Day sun arc: theta in [0, PI]
        const theta = ((h - 6.0) / 12.0) * Math.PI;
        const R = 300;
        const sunX = Math.cos(theta) * R;  // East (+X) at 6 AM -> Overhead (0) at 12 PM -> West (-X) at 6 PM
        const sunY = Math.sin(theta) * R;  // Horizon (0) -> Peak (300) at Noon -> Horizon (0)
        const sunZ = 80;                   // Slight southern seasonal tilt for architectural depth

        if (window._fillSkyLight) {
        window._fillSkyLight.intensity = (h >= 6.0 && h <= 18.5) ? 0.34 : 0.10;
    }
    if (dirLight) {
            dirLight.position.set(sunX, Math.max(10, sunY), sunZ);
            dirLight.target.position.set(0, 0, 0);
            dirLight.target.updateMatrixWorld();
        }
        if (sunSphere) {
            const skyDist = 2400;
            const sunDir = new THREE.Vector3(sunX, Math.max(10, sunY), sunZ).normalize();
            sunSphere.position.copy(sunDir.multiplyScalar(skyDist));
            sunSphere.scale.setScalar(1.0);
            sunSphere.visible = true;
        }
    } else {
        // Night moon arc: progress over the 12-hour night
        const nightProgress = h >= 18.0 ? (h - 18.0) / 12.0 : (h + 6.0) / 12.0;
        const moonTheta = nightProgress * Math.PI;
        const moonR = 280;
        const moonX = Math.cos(moonTheta) * moonR;
        const moonY = Math.sin(moonTheta) * 200 + 40; // High overhead in the night sky
        const moonZ = -80;

        if (window._fillSkyLight) {
        window._fillSkyLight.intensity = (h >= 6.0 && h <= 18.5) ? 0.34 : 0.10;
    }
    if (dirLight) {
            dirLight.position.set(moonX, Math.max(25, moonY), moonZ);
            dirLight.target.position.set(0, 0, 0);
            dirLight.target.updateMatrixWorld();
        }
        if (sunSphere) {
            const skyDist = 2400;
            const moonDir = new THREE.Vector3(moonX, moonY, moonZ).normalize();
            sunSphere.position.copy(moonDir.multiplyScalar(skyDist));
            sunSphere.scale.setScalar(0.75);
            sunSphere.visible = true;
        }
    }

    // 2. Dynamic Sky, Fog & Color Temperature Transitions (High-contrast realistic sunlight + soft sky bounce)
    const sunKeyframes = [
        { hour: 0.0,  sky: 0x0b132b, light: 0x64748b, dirInt: 0.28, hemiInt: 0.16, ambInt: 0.05 },
        { hour: 5.0,  sky: 0x0b132b, light: 0x64748b, dirInt: 0.28, hemiInt: 0.16, ambInt: 0.05 },
        { hour: 6.5,  sky: 0xfd9e6c, light: 0xff9b52, dirInt: 1.05, hemiInt: 0.34, ambInt: 0.07 },
        { hour: 8.0,  sky: 0xdbeafe, light: 0xfff8eb, dirInt: 1.35, hemiInt: 0.42, ambInt: 0.08 },
        { hour: 16.5, sky: 0xdbeafe, light: 0xfff8eb, dirInt: 1.35, hemiInt: 0.42, ambInt: 0.08 },
        { hour: 18.0, sky: 0xfd9e6c, light: 0xff9b52, dirInt: 1.05, hemiInt: 0.34, ambInt: 0.07 },
        { hour: 19.5, sky: 0x0b132b, light: 0x64748b, dirInt: 0.28, hemiInt: 0.16, ambInt: 0.05 },
        { hour: 24.0, sky: 0x0b132b, light: 0x64748b, dirInt: 0.28, hemiInt: 0.16, ambInt: 0.05 }
    ];

    let k1 = sunKeyframes[0], k2 = sunKeyframes[1];
    for (let i = 0; i < sunKeyframes.length - 1; i++) {
        if (h >= sunKeyframes[i].hour && h <= sunKeyframes[i + 1].hour) {
            k1 = sunKeyframes[i];
            k2 = sunKeyframes[i + 1];
            break;
        }
    }
    const span = (k2.hour - k1.hour) || 1;
    const t = Math.max(0, Math.min(1, (h - k1.hour) / span));

    const skyColor = new THREE.Color(k1.sky).lerp(new THREE.Color(k2.sky), t);
    const lightColor = new THREE.Color(k1.light).lerp(new THREE.Color(k2.light), t);
    const dirIntensity = k1.dirInt + (k2.dirInt - k1.dirInt) * t;
    const hemiIntensity = k1.hemiInt + (k2.hemiInt - k1.hemiInt) * t;
    const ambIntensity = k1.ambInt + (k2.ambInt - k1.ambInt) * t;

    if (scene) {
        const hdriActive = typeof _hdriCache !== 'undefined' && _hdriCache[_currentHdriMode] && _hdriCache[_currentHdriMode].skyTex;
        if (hdriActive) {
            scene.background = _hdriCache[_currentHdriMode].skyTex;
        } else {
            scene.background = skyColor;
        }
        if (scene.fog) scene.fog.color.copy(skyColor);
    }
    if (window._fillSkyLight) {
        window._fillSkyLight.intensity = (h >= 6.0 && h <= 18.5) ? 0.34 : 0.10;
    }
    if (dirLight) {
        dirLight.color.copy(lightColor);
        dirLight.intensity = dirIntensity;
    }
    if (hemiLight) {
        hemiLight.intensity = hemiIntensity;
    }
    if (ambLight) {
        ambLight.intensity = ambIntensity;
    }
    if (sunSphere && sunSphere.material) {
        const isDay = (h >= 6.0 && h <= 18.0);
        sunSphere.material.color.copy(isDay ? lightColor : new THREE.Color(0xe2e8f0));
    }

    // 3. Automatic Interior Room Lighting at Night
    const isNightTime = (h < 6.5 || h >= 18.0);
    let lightsActive = false;
    if (interiorLightsManual === true) {
        lightsActive = true;
    } else if (interiorLightsManual === false) {
        lightsActive = false;
    } else {
        lightsActive = isNightTime;
    }

    const pointIntensity = lightsActive ? 0.55 : 0.0;
    const emissiveIntensity = lightsActive ? 0.85 : 0.05;
    const toggleIcon = document.getElementById('sun-toggle-icon');
    if (toggleIcon) {
        toggleIcon.className = isNightTime ? 'fa-solid fa-moon text-lg text-indigo-300' : 'fa-solid fa-sun text-lg text-amber-400';
    }

    interiorLights.forEach(item => {
        if (item.light) item.light.intensity = pointIntensity;
        if (item.fixture && item.fixture.material) {
            item.fixture.material.emissiveIntensity = emissiveIntensity;
        }
    });

    // 4. Update UI Time Badge & Controls
    const totalMinutes = Math.round(h * 60) % 1440;
    const hrs24 = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    const padMins = mins < 10 ? '0' + mins : mins;
    const ampm = hrs24 >= 12 ? 'PM' : 'AM';
    let hrs12 = hrs24 % 12;
    if (hrs12 === 0) hrs12 = 12;
    const padHrs = hrs12 < 10 ? '0' + hrs12 : hrs12;
    const timeStr = `${padHrs}:${padMins} ${ampm}`;

    let phaseStr = 'Day';
    if (h >= 5.0 && h < 7.5) phaseStr = 'Sunrise';
    else if (h >= 7.5 && h < 11.5) phaseStr = 'Morning';
    else if (h >= 11.5 && h < 13.5) phaseStr = 'Noon';
    else if (h >= 13.5 && h < 17.0) phaseStr = 'Afternoon';
    else if (h >= 17.0 && h < 19.0) phaseStr = 'Sunset';
    else if (h >= 19.0 && h < 22.0) phaseStr = 'Evening';
    else phaseStr = 'Night';

    const timeDisplay = document.getElementById('sun-time-display');
    const phaseDisplay = document.getElementById('sun-phase-display');
    const badgeIcon = document.getElementById('sun-badge-icon');
    const iconContainer = document.getElementById('sun-icon-container');

    if (timeDisplay) timeDisplay.innerText = `${timeStr} - ${phaseStr}`;
    if (phaseDisplay) phaseDisplay.innerText = phaseStr.toUpperCase();

    if (badgeIcon && iconContainer) {
        if (phaseStr === 'Night') {
            badgeIcon.className = "fa-solid fa-moon text-indigo-300";
            iconContainer.className = "w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center text-lg shadow-inner";
            if (phaseDisplay) phaseDisplay.className = "text-[10px] font-semibold text-indigo-300 uppercase tracking-wider";
        } else if (phaseStr === 'Sunrise' || phaseStr === 'Sunset') {
            badgeIcon.className = "fa-solid fa-cloud-sun text-orange-400";
            iconContainer.className = "w-9 h-9 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center text-lg shadow-inner";
            if (phaseDisplay) phaseDisplay.className = "text-[10px] font-semibold text-orange-300 uppercase tracking-wider";
        } else if (phaseStr === 'Noon') {
            badgeIcon.className = "fa-solid fa-sun text-yellow-300";
            iconContainer.className = "w-9 h-9 rounded-xl bg-yellow-500/25 text-yellow-300 flex items-center justify-center text-lg shadow-inner";
            if (phaseDisplay) phaseDisplay.className = "text-[10px] font-semibold text-yellow-300 uppercase tracking-wider";
        } else {
            badgeIcon.className = "fa-solid fa-sun text-amber-400";
            iconContainer.className = "w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-lg shadow-inner";
            if (phaseDisplay) phaseDisplay.className = "text-[10px] font-semibold text-amber-300 uppercase tracking-wider";
        }
    }

    const slider = document.getElementById('sun-time-slider');
    if (slider && Math.abs(parseFloat(slider.value) - h) > 0.05) {
        slider.value = String(h);
    }

    // Preset button styling
    const presets = [
        { id: 'sun-btn-morning', h: 7.0, activeClass: 'bg-amber-500 text-gray-900 shadow-sm' },
        { id: 'sun-btn-noon',    h: 12.0, activeClass: 'bg-yellow-400 text-gray-900 shadow-sm' },
        { id: 'sun-btn-evening', h: 17.5, activeClass: 'bg-orange-500 text-white shadow-sm' },
        { id: 'sun-btn-night',   h: 21.0, activeClass: 'bg-indigo-600 text-white shadow-sm' }
    ];
    presets.forEach(p => {
        const btn = document.getElementById(p.id);
        if (!btn) return;
        const isMatch = Math.abs(h - p.h) < 0.35;
        if (isMatch) {
            btn.className = `px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 ${p.activeClass}`;
        } else {
            btn.className = "px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/20 text-gray-200 transition cursor-pointer flex items-center gap-1";
        }
    });

    // Interior lights button styling
    const lightBtn = document.getElementById('btn-toggle-interior-lights');
    const lightIcon = document.getElementById('interior-lights-icon');
    const lightText = document.getElementById('interior-lights-text');
    if (lightBtn && lightText && lightIcon) {
        if (interiorLightsManual === true) {
            lightBtn.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-400 text-gray-900 transition cursor-pointer flex items-center gap-1.5 shadow-sm";
            lightIcon.className = "fa-solid fa-lightbulb text-gray-900";
            lightText.innerText = "Lights: ON";
        } else if (interiorLightsManual === false) {
            lightBtn.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/15 text-gray-400 transition cursor-pointer flex items-center gap-1.5 border border-white/10";
            lightIcon.className = "fa-regular fa-lightbulb text-gray-500";
            lightText.innerText = "Lights: OFF";
        } else {
            if (lightsActive) {
                lightBtn.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/25 hover:bg-amber-500/35 text-amber-300 transition cursor-pointer flex items-center gap-1.5 border border-amber-500/30";
                lightIcon.className = "fa-solid fa-lightbulb text-amber-400";
                lightText.innerText = "Lights: Auto (ON)";
            } else {
                lightBtn.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/15 text-gray-300 transition cursor-pointer flex items-center gap-1.5 border border-white/10";
                lightIcon.className = "fa-regular fa-lightbulb text-gray-400";
                lightText.innerText = "Lights: Auto (OFF)";
            }
        }
    }
}

function setSunPreset(hour) {
    updateSunSimulation(hour);
}

function toggleInteriorLights() {
    if (interiorLightsManual === null) {
        interiorLightsManual = true;
    } else if (interiorLightsManual === true) {
        interiorLightsManual = false;
    } else {
        interiorLightsManual = null;
    }
    if (state.sunSimulation) {
        state.sunSimulation.interiorLightsManual = interiorLightsManual;
    }
    updateSunSimulation(currentSimHour);
}

window.updateSunSimulation = updateSunSimulation;
window.setSunPreset = setSunPreset;
window.toggleInteriorLights = toggleInteriorLights;

function add3DFurniture(roomType, cx, cz, scale, parentGroup = houseGroup) {
    const ppf3D = state.pixelsPerFoot * scale;
    if (roomType === 'Master Bedroom' || roomType === 'Bedroom') {
        const bedLen = (roomType === 'Master Bedroom' ? 6.5 : 5.5) * ppf3D;
        const bedDepth = (roomType === 'Master Bedroom' ? 6.5 : 4.5) * ppf3D;
        const group = new THREE.Group();
        const bedWood = new THREE.MeshStandardMaterial({ color: 0x8b4513, roughness: 0.7 });
        const bed = new THREE.Mesh(new THREE.BoxGeometry(bedLen, 1.5 * ppf3D, bedDepth), bedWood);
        bed.position.y = (1.5 * ppf3D) / 2;
        const mattress = new THREE.Mesh(new THREE.BoxGeometry(bedLen * 0.92, 0.6 * ppf3D, bedDepth * 0.92), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
        mattress.position.set(0, 1.5 * ppf3D + (0.6 * ppf3D) / 2, 0);
        const headboard = new THREE.Mesh(new THREE.BoxGeometry(bedLen, 3.2 * ppf3D, 0.3 * ppf3D), bedWood);
        headboard.position.set(0, 1.6 * ppf3D, -bedDepth / 2 + 0.15 * ppf3D);
        group.add(bed, mattress, headboard);
        group.position.set(cx, 0, cz);
        group.children.forEach(m => { m.castShadow = true; m.receiveShadow = true; });
        parentGroup.add(group);
    } else if (roomType === 'Living Room') {
        const group = new THREE.Group();
        const sofaLen = 7 * ppf3D;
        const sofaDepth = 2.8 * ppf3D;
        const sofaMat = new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.8 });
        const base = new THREE.Mesh(new THREE.BoxGeometry(sofaLen, 1.2 * ppf3D, sofaDepth), sofaMat);
        base.position.y = (1.2 * ppf3D) / 2;
        const back = new THREE.Mesh(new THREE.BoxGeometry(sofaLen, 2.5 * ppf3D, 0.5 * ppf3D), sofaMat);
        back.position.set(0, (2.5 * ppf3D) / 2, -sofaDepth / 2 + 0.25 * ppf3D);
        const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.5 * ppf3D, 2 * ppf3D, sofaDepth), sofaMat);
        arm1.position.set(-sofaLen / 2 + 0.25 * ppf3D, ppf3D, 0);
        const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.5 * ppf3D, 2 * ppf3D, sofaDepth), sofaMat);
        arm2.position.set(sofaLen / 2 - 0.25 * ppf3D, ppf3D, 0);
        const tableMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
        const table = new THREE.Mesh(new THREE.BoxGeometry(3.5 * ppf3D, 0.8 * ppf3D, 2 * ppf3D), tableMat);
        table.position.set(0, 0.4 * ppf3D, sofaDepth / 2 + 1.8 * ppf3D);
        group.add(base, back, arm1, arm2, table);
        group.position.set(cx, 0, cz);
        group.children.forEach(m => { m.castShadow = true; m.receiveShadow = true; });
        parentGroup.add(group);
    } else if (roomType === 'Pooja Room') {
        const group = new THREE.Group();
        const altarMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.4 });
        const altar = new THREE.Mesh(new THREE.BoxGeometry(3 * ppf3D, 2 * ppf3D, 2 * ppf3D), altarMat);
        altar.position.set(0, ppf3D, 0);
        const dome = new THREE.Mesh(new THREE.ConeGeometry(1 * ppf3D, 1.5 * ppf3D, 8), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6, roughness: 0.3 }));
        dome.position.set(0, 2.75 * ppf3D, 0);
        group.add(altar, dome);
        group.position.set(cx, 0, cz);
        group.children.forEach(m => { m.castShadow = true; m.receiveShadow = true; });
        parentGroup.add(group);
    } else if (roomType === 'Bathroom') {
        const group = new THREE.Group();
        const vanityMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3 });
        const vanity = new THREE.Mesh(new THREE.BoxGeometry(2.5 * ppf3D, 2.6 * ppf3D, 1.8 * ppf3D), vanityMat);
        vanity.position.set(0, 1.3 * ppf3D, 0);
        const sink = new THREE.Mesh(new THREE.BoxGeometry(1.6 * ppf3D, 0.3 * ppf3D, 1.2 * ppf3D), new THREE.MeshStandardMaterial({ color: 0xffffff }));
        sink.position.set(0, 2.75 * ppf3D, 0);
        group.add(vanity, sink);
        group.position.set(cx, 0, cz);
        group.children.forEach(m => { m.castShadow = true; m.receiveShadow = true; });
        parentGroup.add(group);
    }
}

function createRoundedBoxGeo(w, h, d, radius = 0.06, smoothness = 5) {
    const r = Math.min(radius, w * 0.25, h * 0.25, d * 0.25);
    if (r <= 0.002) return new THREE.BoxGeometry(w, h, d);
    const iw = Math.max(0.01, w - 2 * r);
    const id = Math.max(0.01, d - 2 * r);
    const ih = Math.max(0.01, h - 2 * r);

    const shape = new THREE.Shape();
    const x = -iw / 2;
    const y = -id / 2;
    shape.moveTo(x, y);
    shape.lineTo(x + iw, y);
    shape.lineTo(x + iw, y + id);
    shape.lineTo(x, y + id);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: ih,
        bevelEnabled: true,
        bevelSegments: smoothness,
        curveSegments: 12,
        steps: 1,
        bevelSize: r,
        bevelThickness: r
    });
    geo.center();
    geo.rotateX(Math.PI / 2);

    // Normal-aware triplanar box UV mapping (per-triangle face normal so beveled edges never distort)
    const uvAttr = geo.attributes.uv;
    const posAttr = geo.attributes.position;
    if (uvAttr && posAttr) {
        const uScale = 1 / Math.max(0.01, Math.max(w, d, h));
        const halfW = w * 0.5;
        const halfH = h * 0.5;
        const halfD = d * 0.5;

        const projectUV = (idx, ax, ay, az) => {
            const px = posAttr.getX(idx);
            const py = posAttr.getY(idx);
            const pz = posAttr.getZ(idx);
            if (ay >= ax && ay >= az) {
                uvAttr.setXY(idx, (px + halfW) * uScale, (pz + halfD) * uScale);
            } else if (az >= ax && az >= ay) {
                uvAttr.setXY(idx, (px + halfW) * uScale, (py + halfH) * uScale);
            } else {
                uvAttr.setXY(idx, (pz + halfD) * uScale, (py + halfH) * uScale);
            }
        };

        if (!geo.index && posAttr.count % 3 === 0) {
            for (let i = 0; i < posAttr.count; i += 3) {
                const x0 = posAttr.getX(i),     y0 = posAttr.getY(i),     z0 = posAttr.getZ(i);
                const e1x = posAttr.getX(i + 1) - x0, e1y = posAttr.getY(i + 1) - y0, e1z = posAttr.getZ(i + 1) - z0;
                const e2x = posAttr.getX(i + 2) - x0, e2y = posAttr.getY(i + 2) - y0, e2z = posAttr.getZ(i + 2) - z0;
                const ax = Math.abs(e1y * e2z - e1z * e2y);
                const ay = Math.abs(e1z * e2x - e1x * e2z);
                const az = Math.abs(e1x * e2y - e1y * e2x);
                projectUV(i, ax, ay, az);
                projectUV(i + 1, ax, ay, az);
                projectUV(i + 2, ax, ay, az);
            }
        } else {
            const normAttr = geo.attributes.normal;
            for (let i = 0; i < posAttr.count; i++) {
                const ax = normAttr ? Math.abs(normAttr.getX(i)) : 0;
                const ay = normAttr ? Math.abs(normAttr.getY(i)) : 1;
                const az = normAttr ? Math.abs(normAttr.getZ(i)) : 0;
                projectUV(i, ax, ay, az);
            }
        }
        uvAttr.needsUpdate = true;
    }
    return geo;
}

function create3DFurniture(asset, scale, ppf3D, parentGroup = houseGroup, floor = null) {
    if (!asset || !Number.isFinite(asset.x1) || !Number.isFinite(asset.y1) || !Number.isFinite(asset.x2) || !Number.isFinite(asset.y2)) return;
    const x1 = asset.x1 * scale;
    const z1 = asset.y1 * scale;
    const x2 = asset.x2 * scale;
    const z2 = asset.y2 * scale;
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (!Number.isFinite(len) || len < 0.1) return;
    const angle = Math.atan2(z2 - z1, x2 - x1);
    const group = new THREE.Group();

    let cx = (x1 + x2) / 2;
    let cz = (z1 + z2) / 2;

    if (asset.type === 'furn_bed') {
        const sub = asset.subType || 'double';
        const depth = (sub === 'single' ? 6.0 : (sub === 'king' ? 6.5 : 6.5)) * ppf3D;
        cx += Math.cos(angle + Math.PI / 2) * (depth / 2);
        cz += Math.sin(angle + Math.PI / 2) * (depth / 2);

        const bedWood = getPBRMaterial('wood_grain', 0x8b5a2b, 0.42, 0.08, 2, 2);
        const bed = new THREE.Mesh(createRoundedBoxGeo(len, 1.4 * ppf3D, depth, 0.07 * ppf3D, 4), bedWood);
        bed.position.y = (1.4 * ppf3D) / 2;

        const mattress = new THREE.Mesh(createRoundedBoxGeo(len * 0.92, 0.65 * ppf3D, depth * 0.94, 0.14 * ppf3D, 5), getPBRMaterial('fabric_weave', 0xf5f5f4, 0.85, 0.02, 3, 3));
        mattress.position.set(0, 1.4 * ppf3D + (0.65 * ppf3D) / 2, depth * 0.02);

        const headboard = new THREE.Mesh(createRoundedBoxGeo(len, 3.2 * ppf3D, 0.25 * ppf3D, 0.06 * ppf3D, 4), bedWood);
        headboard.position.set(0, (3.2 * ppf3D) / 2, -depth / 2 + 0.12 * ppf3D);
        group.add(bed, mattress, headboard);

        // Architectural Pillows
        const pillowMat = getPBRMaterial('fabric_weave', 0xffffff, 0.82, 0.02, 2, 2);
        const pilD = 1.3 * ppf3D;
        const pilH = 0.32 * ppf3D;
        if (sub === 'single') {
            const pilW = len * 0.65;
            const pil = new THREE.Mesh(createRoundedBoxGeo(pilW, pilH, pilD, 0.1 * ppf3D, 5), pillowMat);
            pil.position.set(0, 1.4 * ppf3D + 0.65 * ppf3D + pilH / 2, -depth / 2 + pilD / 2 + 0.3 * ppf3D);
            group.add(pil);
        } else {
            const pilW = len * 0.38;
            [-len * 0.24, len * 0.24].forEach(px => {
                const pil = new THREE.Mesh(createRoundedBoxGeo(pilW, pilH, pilD, 0.1 * ppf3D, 5), pillowMat);
                pil.position.set(px, 1.4 * ppf3D + 0.65 * ppf3D + pilH / 2, -depth / 2 + pilD / 2 + 0.3 * ppf3D);
                group.add(pil);
            });
        }
    } else if (asset.type === 'furn_almira') {
        const depth = 2 * ppf3D;
        cx += Math.cos(angle + Math.PI / 2) * (depth / 2);
        cz += Math.sin(angle + Math.PI / 2) * (depth / 2);

        const sub = asset.subType || 'sliding';
        const isSliding = (sub === 'sliding' || sub === '3_door_sliding');
        const isLoft = (sub === '4_door_loft' || sub === 'full');
        const baseHeight = isSliding ? 8.2 * ppf3D : 7.5 * ppf3D;
        const plinthH = 0.28 * ppf3D;
        const bodyH = baseHeight - plinthH;
        const finish = asset.almiraFinish || (state.almiraPrefs && state.almiraPrefs.almiraFinish) || 'teak_wood';
        const colOverride = asset.customColor || (state.almiraPrefs && state.almiraPrefs.customColor) || null;
        const tileWorld = 4.5 * ppf3D;

        const applyBoxUV = (geo, bw, bh, bd) => {
            const uv = geo.attributes.uv;
            const norm = geo.attributes.normal;
            if (!uv || !norm) return geo;
            for (let i = 0; i < uv.count; i++) {
                const nx = Math.abs(norm.getX(i));
                const ny = Math.abs(norm.getY(i));
                const u = uv.getX(i), v = uv.getY(i);
                if (nx > 0.5) uv.setXY(i, u * (bd / tileWorld), v * (bh / tileWorld));
                else if (ny > 0.5) uv.setXY(i, u * (bw / tileWorld), v * (bd / tileWorld));
                else uv.setXY(i, u * (bw / tileWorld), v * (bh / tileWorld));
            }
            uv.needsUpdate = true;
            return geo;
        };

        let mainMat;
        if (finish === 'brushed_steel') {
            const st = getThreeMaterial('pbr_stainless_steel', 1, 1);
            mainMat = st ? st.clone() : new THREE.MeshPhysicalMaterial({ color: 0xb8c2cc, roughness: 0.24, metalness: 0.88, clearcoat: 0.2, envMapIntensity: 0.6 });
            if (colOverride) mainMat.color.set(colOverride);
        } else if (finish === 'walnut_wood') {
            const wn = getThreeMaterial('pbr_american_walnut_veneer', 1, 1);
            mainMat = wn ? wn.clone() : getPBRMaterial('wood_grain', 0x5c3a21, 0.42, 0.05, 1, 1);
            if (colOverride) mainMat.color.set(colOverride);
        } else if (finish === 'grey_oak') {
            const go = getThreeMaterial('pbr_grey_oak_veneer_01', 1, 1);
            mainMat = go ? go.clone() : getPBRMaterial('wood_grain', 0x9ca3af, 0.48, 0.04, 1, 1);
            if (colOverride) mainMat.color.set(colOverride);
        } else if (finish === 'matte_paint') {
            mainMat = new THREE.MeshStandardMaterial({ color: colOverride || '#ece6da', roughness: 0.72, metalness: 0.03, envMapIntensity: 0.25 });
        } else if (finish === 'glossy_paint') {
            mainMat = new THREE.MeshPhysicalMaterial({ color: colOverride || '#334155', roughness: 0.14, metalness: 0.06, clearcoat: 0.85, clearcoatRoughness: 0.1, envMapIntensity: 0.5 });
        } else {
            const tk = getThreeMaterial('pbr_teak_veneer', 1, 1);
            mainMat = tk ? tk.clone() : getPBRMaterial('wood_grain', 0x9a6b3f, 0.42, 0.05, 1, 1);
            if (colOverride) mainMat.color.set(colOverride);
        }

        const plinthMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.15 });
        const trimMat = (finish === 'brushed_steel')
            ? new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.75 })
            : mainMat.clone();
        if (finish !== 'brushed_steel' && trimMat.color) trimMat.color.offsetHSL(0, 0, -0.06);
        const handleMat = (finish === 'brushed_steel')
            ? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.85 })
            : (getThreeMaterial('pbr_stainless_steel', 1, 1) || new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.22, metalness: 0.9 }));

        // Plinth + Hollow Interior Carcass (bottom, top, back, vertical bay dividers)
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(len * 0.97, plinthH, depth * 0.9), plinthMat);
        plinth.position.set(0, plinthH / 2, -depth * 0.03);
        const carD = depth * 0.92;
        const carZ = -depth * 0.04;
        const panelT = 0.05 * ppf3D;
        const innerMat = new THREE.MeshStandardMaterial({ color: 0xf5f0e6, roughness: 0.6, metalness: 0.04 });

        const botPanel = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(len, panelT, carD), len, panelT, carD), mainMat);
        botPanel.position.set(0, plinthH + panelT / 2, carZ);
        const topPanel = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(len, panelT, carD), len, panelT, carD), mainMat);
        topPanel.position.set(0, plinthH + bodyH - panelT / 2, carZ);
        const backPanel = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(len, bodyH, panelT), len, bodyH, panelT), innerMat);
        backPanel.position.set(0, plinthH + bodyH / 2, carZ - carD / 2 + panelT / 2);
        const crown = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(len + 0.06 * ppf3D, 0.12 * ppf3D, depth), len, 0.12 * ppf3D, depth), trimMat);
        crown.position.set(0, baseHeight + 0.04 * ppf3D, 0);
        group.add(plinth, botPanel, topPanel, backPanel, crown);

        // Responsive Door Panels, Interior Shelves, Hanger Rails, Hanging Clothes & Pull-Out Drawers
        const lenFt = len / (ppf3D || 7.5);
        const doorCount = isSliding ? Math.max(2, Math.round(lenFt / 2.0)) : Math.max(1, Math.round(lenFt / 2.0));
        const doorGap = 0.04 * ppf3D;
        const doorT = 0.07 * ppf3D;
        const doorW = (len - doorGap * (doorCount + 1)) / doorCount;
        // Full-height outer cover doors on all styles so closed almira conceals interior shelves & small drawers
        const doorH = bodyH - doorGap * 2;
        const doorCenterY = plinthH + bodyH / 2;
        const frontZ = carZ + carD / 2 + doorT / 2;
        const mirrorIdx = (isSliding && doorCount >= 3) ? Math.floor(doorCount / 2) : -1;
        const bayW = len / doorCount;

        for (let dIdx = 0; dIdx <= doorCount; dIdx++) {
            const divX = -len / 2 + dIdx * bayW;
            const isOuter = (dIdx === 0 || dIdx === doorCount);
            const divMesh = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(panelT, bodyH, carD), panelT, bodyH, carD), isOuter ? mainMat : innerMat);
            divMesh.position.set(Math.min(len / 2 - panelT / 2, Math.max(-len / 2 + panelT / 2, divX)), plinthH + bodyH / 2, carZ);
            group.add(divMesh);
        }

        const openInit = asset.wardrobeOpen ? 1.0 : 0.0;
        const wardDoors = [];
        const wardDrawers = [];
        const clothColors = [0x3b82f6, 0xef4444, 0x10b981, 0xf59e0b, 0x6366f1, 0xec4899];

        for (let d = 0; d < doorCount; d++) {
            const dx = -len / 2 + doorGap + doorW / 2 + d * (doorW + doorGap);
            const innerW = Math.max(0.2, bayW - panelT * 1.4);

            // Interior Upper Shelf + Folded Clothes Stack
            const upperShelfY = plinthH + bodyH * 0.78;
            const upperShelf = new THREE.Mesh(new THREE.BoxGeometry(innerW, panelT * 0.8, carD * 0.86), innerMat);
            upperShelf.position.set(dx, upperShelfY, carZ);
            group.add(upperShelf);

            for (let fc = 0; fc < 3; fc++) {
                const foldMat = new THREE.MeshStandardMaterial({ color: clothColors[(d * 3 + fc) % clothColors.length], roughness: 0.85 });
                const fold = new THREE.Mesh(new THREE.BoxGeometry(innerW * 0.36, 0.14 * ppf3D, carD * 0.52), foldMat);
                fold.position.set(dx - innerW * 0.2, upperShelfY + panelT * 0.4 + (0.07 + fc * 0.145) * ppf3D, carZ + 0.05 * ppf3D);
                group.add(fold);
            }

            // Interior Chrome Hanger Rail + Hanging Garments
            const railY = upperShelfY - 0.22 * ppf3D;
            const railBar = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * ppf3D, 0.03 * ppf3D, innerW * 0.94, 10), handleMat);
            railBar.rotation.z = Math.PI / 2;
            railBar.position.set(dx, railY, carZ + 0.04 * ppf3D);
            group.add(railBar);

            const hangCount = Math.max(2, Math.floor(innerW / (0.45 * ppf3D)));
            for (let h = 0; h < hangCount; h++) {
                const hx = dx - innerW * 0.32 + (h / Math.max(1, hangCount - 1)) * (innerW * 0.64);
                const shirtMat = new THREE.MeshStandardMaterial({ color: clothColors[(d + h) % clothColors.length], roughness: 0.8 });
                const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.11 * ppf3D, 1.9 * ppf3D, carD * 0.64), shirtMat);
                shirt.position.set(hx, railY - 1.05 * ppf3D, carZ + 0.04 * ppf3D);
                group.add(shirt);
            }

            // Interior Mid-Lower Shelf + 2 Pull-Out Drawers at Bottom of Bay
            const drawerAreaH = bodyH * 0.28;
            const drShelfY = plinthH + panelT + drawerAreaH;
            const drShelf = new THREE.Mesh(new THREE.BoxGeometry(innerW, panelT * 0.8, carD * 0.88), innerMat);
            drShelf.position.set(dx, drShelfY, carZ);
            group.add(drShelf);

            const singleDrH = (drawerAreaH - panelT) / 2 - 0.03 * ppf3D;
            const drD = carD * 0.78;
            for (let drIdx = 0; drIdx < 2; drIdx++) {
                const drY = plinthH + panelT + singleDrH / 2 + drIdx * (singleDrH + 0.03 * ppf3D) + 0.02 * ppf3D;
                const drGrp = new THREE.Group();
                const drSlideDist = carD * 0.45;
                const drBaseZ = carZ + carD * 0.05;
                drGrp.position.set(dx, drY, drBaseZ + openInit * drSlideDist);

                const drFront = new THREE.Mesh(new THREE.BoxGeometry(innerW * 0.94, singleDrH, panelT), mainMat);
                drFront.position.set(0, 0, drD / 2);
                const drHandle = new THREE.Mesh(new THREE.BoxGeometry(Math.min(innerW * 0.35, 0.45 * ppf3D), 0.035 * ppf3D, 0.04 * ppf3D), handleMat);
                drHandle.position.set(0, 0, drD / 2 + panelT / 2 + 0.02 * ppf3D);
                const drBottom = new THREE.Mesh(new THREE.BoxGeometry(innerW * 0.9, panelT * 0.5, drD), innerMat);
                drBottom.position.set(0, -singleDrH * 0.42, 0);
                const drBack = new THREE.Mesh(new THREE.BoxGeometry(innerW * 0.9, singleDrH * 0.8, panelT * 0.5), innerMat);
                drBack.position.set(0, -singleDrH * 0.05, -drD / 2);
                drGrp.add(drFront, drHandle, drBottom, drBack);
                group.add(drGrp);
                wardDrawers.push({ group: drGrp, baseZ: drBaseZ, slideDist: drSlideDist });
            }

            // Animated Door (Sliding or Hinged)
            const isMirrorDoor = (d === mirrorIdx);
            const doorUnit = new THREE.Group();
            const dMesh = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(doorW, doorH, doorT), doorW, doorH, doorT), mainMat);
            doorUnit.add(dMesh);

            if (isMirrorDoor) {
                const mirrorMat = new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, roughness: 0.04, metalness: 0.92, clearcoat: 1.0, envMapIntensity: 0.9 });
                const mirror = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.84, doorH * 0.88, 0.025 * ppf3D), mirrorMat);
                mirror.position.set(0, 0, doorT / 2 + 0.012 * ppf3D);
                doorUnit.add(mirror);
            } else {
                const handleH = Math.min(doorH * 0.24, 1.3 * ppf3D);
                const hSide = (d % 2 === 0) ? (doorW * 0.36) : (-doorW * 0.36);
                const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05 * ppf3D, handleH, 0.06 * ppf3D), handleMat);
                handle.position.set(hSide, 0, doorT / 2 + 0.03 * ppf3D);
                doorUnit.add(handle);
            }

            const doorPhaseInit = Math.min(1.0, openInit / 0.55);
            const hingeRight = (d % 2 === 1);
            const hingeDir = hingeRight ? 1 : -1;
            const hingeGroup = new THREE.Group();
            hingeGroup.position.set(dx + (hingeRight ? doorW / 2 : -doorW / 2), doorCenterY, frontZ);
            hingeGroup.rotation.y = hingeDir * doorPhaseInit * (Math.PI * 0.48);
            doorUnit.position.set(hingeRight ? -doorW / 2 : doorW / 2, 0, 0);
            hingeGroup.add(doorUnit);
            group.add(hingeGroup);
            wardDoors.push({ isSliding: false, hingeGroup, hingeDir });
        }

        if (isLoft) {
            const loftHeight = 2.8 * ppf3D;
            const loftY = baseHeight + 0.1 * ppf3D + loftHeight / 2;
            const loftBack = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(len, loftHeight, panelT), len, loftHeight, panelT), innerMat);
            loftBack.position.set(0, loftY, carZ - carD / 2 + panelT / 2);
            const loftTop = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(len, panelT, carD), len, panelT, carD), mainMat);
            loftTop.position.set(0, baseHeight + 0.1 * ppf3D + loftHeight - panelT / 2, carZ);
            const loftLeft = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(panelT, loftHeight, carD), panelT, loftHeight, carD), mainMat);
            loftLeft.position.set(-len / 2 + panelT / 2, loftY, carZ);
            const loftRight = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(panelT, loftHeight, carD), panelT, loftHeight, carD), mainMat);
            loftRight.position.set(len / 2 - panelT / 2, loftY, carZ);
            const suitcase = new THREE.Mesh(new THREE.BoxGeometry(Math.min(len * 0.35, 1.8 * ppf3D), loftHeight * 0.55, carD * 0.6), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 }));
            suitcase.position.set(-len * 0.15, baseHeight + 0.1 * ppf3D + loftHeight * 0.3, carZ);
            group.add(loftBack, loftTop, loftLeft, loftRight, suitcase);

            const loftDoorH = loftHeight - doorGap * 2;
            for (let ld = 0; ld < doorCount; ld++) {
                const ldx = -len / 2 + doorGap + doorW / 2 + ld * (doorW + doorGap);
                const hingeRight = (ld % 2 === 1);
                const hingeDir = hingeRight ? 1 : -1;
                const lHinge = new THREE.Group();
                lHinge.position.set(ldx + (hingeRight ? doorW / 2 : -doorW / 2), loftY, frontZ);
                lHinge.rotation.y = hingeDir * openInit * (Math.PI * 0.46);
                const lDoor = new THREE.Mesh(applyBoxUV(new THREE.BoxGeometry(doorW, loftDoorH, doorT), doorW, loftDoorH, doorT), mainMat);
                lDoor.position.set(hingeRight ? -doorW / 2 : doorW / 2, 0, 0);
                const lHandle = new THREE.Mesh(new THREE.BoxGeometry(Math.min(doorW * 0.32, 0.45 * ppf3D), 0.045 * ppf3D, 0.05 * ppf3D), handleMat);
                lHandle.position.set(hingeRight ? -doorW * 0.5 : doorW * 0.5, -loftDoorH * 0.22, doorT / 2 + 0.03 * ppf3D);
                lHinge.add(lDoor, lHandle);
                group.add(lHinge);
                wardDoors.push({ isSliding: false, hingeGroup: lHinge, hingeDir });
            }
        }

        const wBaseY = (parentGroup && parentGroup.position) ? parentGroup.position.y : 0;
        interactiveWardrobes.push({
            asset,
            isSliding,
            doors: wardDoors,
            drawers: wardDrawers,
            worldX: cx,
            worldZ: cz,
            baseY: wBaseY,
            openProgress: openInit
        });
    } else if (asset.type === 'furn_sofa') {
        const sub = asset.subType || '3_seater';
        const sofaMat = getPBRMaterial('fabric_weave', 0xd6cfc2, 0.85, 0.02, 3, 3);
        const cushionMat = getPBRMaterial('fabric_weave', 0xbdb3a3, 0.88, 0.02, 2, 2);
        const accentPillowMat = getPBRMaterial('fabric_weave', 0x6b645c, 0.85, 0.02, 2, 2);
        const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.7 });

        const addThrowPillows = (targetGroup, pLen, pDepth) => {
            [-pLen * 0.32, pLen * 0.32].forEach(px => {
                const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.95 * ppf3D, 0.85 * ppf3D, 0.3 * ppf3D), accentPillowMat);
                pillow.position.set(px, 1.55 * ppf3D, -pDepth / 2 + 0.62 * ppf3D);
                pillow.rotation.x = -0.18;
                pillow.castShadow = true;
                targetGroup.add(pillow);
            });
        };

        if (sub === 'armchair') {
            const depth = 2.8 * ppf3D;
            cx += Math.cos(angle + Math.PI / 2) * (depth / 2);
            cz += Math.sin(angle + Math.PI / 2) * (depth / 2);

            const seat = new THREE.Mesh(createRoundedBoxGeo(len, 1.2 * ppf3D, depth, 0.14 * ppf3D, 5), sofaMat);
            seat.position.y = 0.6 * ppf3D;
            const back = new THREE.Mesh(createRoundedBoxGeo(len, 2.4 * ppf3D, 0.45 * ppf3D, 0.1 * ppf3D, 5), sofaMat);
            back.position.set(0, 1.2 * ppf3D, -depth / 2 + 0.22 * ppf3D);
            const armL = new THREE.Mesh(createRoundedBoxGeo(0.45 * ppf3D, 1.8 * ppf3D, depth, 0.1 * ppf3D, 5), sofaMat);
            armL.position.set(-len / 2 + 0.22 * ppf3D, 0.9 * ppf3D, 0);
            const armR = new THREE.Mesh(createRoundedBoxGeo(0.45 * ppf3D, 1.8 * ppf3D, depth, 0.1 * ppf3D, 5), sofaMat);
            armR.position.set(len / 2 - 0.22 * ppf3D, 0.9 * ppf3D, 0);
            group.add(seat, back, armL, armR);
        } else if (sub === 'l_shape') {
            const depth = 5.5 * ppf3D;
            const mainD = 2.8 * ppf3D;
            cx += Math.cos(angle + Math.PI / 2) * (depth / 2);
            cz += Math.sin(angle + Math.PI / 2) * (depth / 2);

            const mainSeat = new THREE.Mesh(createRoundedBoxGeo(len, 1.2 * ppf3D, mainD, 0.14 * ppf3D, 5), sofaMat);
            mainSeat.position.set(0, 0.6 * ppf3D, -depth / 2 + mainD / 2);
            const mainBack = new THREE.Mesh(createRoundedBoxGeo(len, 2.5 * ppf3D, 0.45 * ppf3D, 0.1 * ppf3D, 5), sofaMat);
            mainBack.position.set(0, 1.25 * ppf3D, -depth / 2 + 0.22 * ppf3D);

            const chaiseW = len * 0.4;
            const chaiseL = depth - mainD;
            const chaiseSeat = new THREE.Mesh(createRoundedBoxGeo(chaiseW, 1.2 * ppf3D, chaiseL, 0.14 * ppf3D, 5), cushionMat);
            chaiseSeat.position.set(-len / 2 + chaiseW / 2, 0.6 * ppf3D, -depth / 2 + mainD + chaiseL / 2);
            group.add(mainSeat, mainBack, chaiseSeat);
            addThrowPillows(group, len, depth);
        } else {
            // Standard 3-seater or Curved
            const depth = 2.8 * ppf3D;
            cx += Math.cos(angle + Math.PI / 2) * (depth / 2);
            cz += Math.sin(angle + Math.PI / 2) * (depth / 2);

            const base = new THREE.Mesh(createRoundedBoxGeo(len, 1.2 * ppf3D, depth, 0.14 * ppf3D, 5), sofaMat);
            base.position.y = 0.6 * ppf3D;
            const back = new THREE.Mesh(createRoundedBoxGeo(len, 2.5 * ppf3D, 0.45 * ppf3D, 0.1 * ppf3D, 5), sofaMat);
            back.position.set(0, 1.25 * ppf3D, -depth / 2 + 0.22 * ppf3D);
            const arm1 = new THREE.Mesh(createRoundedBoxGeo(0.45 * ppf3D, 1.9 * ppf3D, depth, 0.1 * ppf3D, 5), sofaMat);
            arm1.position.set(-len / 2 + 0.22 * ppf3D, 0.95 * ppf3D, 0);
            const arm2 = new THREE.Mesh(createRoundedBoxGeo(0.45 * ppf3D, 1.9 * ppf3D, depth, 0.1 * ppf3D, 5), sofaMat);
            arm2.position.set(len / 2 - 0.22 * ppf3D, 0.95 * ppf3D, 0);
            group.add(base, back, arm1, arm2);
            addThrowPillows(group, len, depth);
        }
    } else if (asset.type === 'furn_dining') {
        const sub = asset.subType || '4_seater';
        const depth = 3.2 * ppf3D;
        cx += Math.cos(angle + Math.PI / 2) * (depth / 2);
        cz += Math.sin(angle + Math.PI / 2) * (depth / 2);

        const woodTex = createProceduralTexture('wood_grain');
        const fabricTex = createProceduralTexture('fabric_weave');
        const tableMat = new THREE.MeshStandardMaterial({ color: 0x92400e, map: woodTex, bumpMap: woodTex, bumpScale: 0.03, roughness: 0.35, metalness: 0.08 });
        const chairMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, map: fabricTex, roughness: 0.65 });

        if (sub === 'round' || sub === 'round_4seater') {
            const rad = len / 2;
            const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.96, 0.2 * ppf3D, 36), tableMat);
            tableTop.position.y = 2.5 * ppf3D;
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * ppf3D, 0.55 * ppf3D, 2.4 * ppf3D, 24), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 }));
            leg.position.y = 1.2 * ppf3D;
            group.add(tableTop, leg);

            [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach(ang => {
                const chSeat = new THREE.Mesh(createRoundedBoxGeo(1.1 * ppf3D, 0.25 * ppf3D, 1.1 * ppf3D, 0.08 * ppf3D, 3), chairMat);
                chSeat.position.set(Math.cos(ang) * (rad + 0.6 * ppf3D), 1.45 * ppf3D, Math.sin(ang) * (rad + 0.6 * ppf3D));
                const chLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * ppf3D, 0.08 * ppf3D, 1.4 * ppf3D, 16), tableMat);
                chLeg.position.set(chSeat.position.x, 0.7 * ppf3D, chSeat.position.z);
                group.add(chSeat, chLeg);
            });
        } else {
            const tableTop = new THREE.Mesh(createRoundedBoxGeo(len, 0.22 * ppf3D, depth, 0.08 * ppf3D, 3), tableMat);
            tableTop.position.y = 2.5 * ppf3D;
            [[-len / 2 + 0.3 * ppf3D, -depth / 2 + 0.3 * ppf3D], [len / 2 - 0.3 * ppf3D, -depth / 2 + 0.3 * ppf3D], [-len / 2 + 0.3 * ppf3D, depth / 2 - 0.3 * ppf3D], [len / 2 - 0.3 * ppf3D, depth / 2 - 0.3 * ppf3D]].forEach(([lx, lz]) => {
                const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * ppf3D, 0.08 * ppf3D, 2.45 * ppf3D, 20), tableMat);
                leg.position.set(lx, 1.225 * ppf3D, lz);
                group.add(leg);
            });
            group.add(tableTop);

            const numChairs = sub === '6_seater' ? 3 : 2;
            const spacing = len / numChairs;
            for (let i = 0; i < numChairs; i++) {
                const chX = -len / 2 + spacing / 2 + i * spacing;
                [-1, 1].forEach(side => {
                    const chZ = side * (depth / 2 + 0.55 * ppf3D);
                    const chSeat = new THREE.Mesh(createRoundedBoxGeo(1.15 * ppf3D, 0.22 * ppf3D, 1.15 * ppf3D, 0.08 * ppf3D, 3), chairMat);
                    chSeat.position.set(chX, 1.45 * ppf3D, chZ);
                    const chBack = new THREE.Mesh(createRoundedBoxGeo(1.1 * ppf3D, 1.45 * ppf3D, 0.16 * ppf3D, 0.06 * ppf3D, 3), tableMat);
                    chBack.position.set(chX, 2.15 * ppf3D, chZ + side * 0.5 * ppf3D);
                    const chBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * ppf3D, 0.15 * ppf3D, 1.35 * ppf3D, 16), tableMat);
                    chBase.position.set(chX, 0.68 * ppf3D, chZ);
                    group.add(chSeat, chBack, chBase);
                });
            }
        }
    } else if (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[asset.type]) {
        const def = FURNITURE_CATALOG[asset.type];
        const carDef = (asset.type === 'furn_car' && asset.subType && window.CAR_MODELS_CATALOG) ? window.CAR_MODELS_CATALOG[asset.subType] : null;
        const depth = (asset.depthFt || (carDef && carDef.depthFt) || def.depthFt || 2.0) * ppf3D;
        const height = (asset.heightFt || (carDef && carDef.heightFt) || def.heightFt || 2.5) * ppf3D;
        cx += Math.cos(angle + Math.PI / 2) * (depth / 2);
        cz += Math.sin(angle + Math.PI / 2) * (depth / 2);

        const woodTex = createProceduralTexture('wood_grain');
        const fabricTex = createProceduralTexture('fabric_weave');
        const leatherTex = createProceduralTexture('leather');
        const isUpholstered = ['chair', 'stool', 'bench'].includes(def.shape);
        const mainTex = def.shape === 'chair' ? leatherTex : (isUpholstered ? fabricTex : woodTex);

        const mainMat = new THREE.MeshStandardMaterial({ color: new THREE.Color((carDef && carDef.colorHex) || def.colorHex || '#78350f'), map: def.shape === 'car' ? null : mainTex, bumpMap: def.shape === 'car' ? null : mainTex, bumpScale: 0.03, roughness: def.shape === 'car' ? 0.25 : (isUpholstered ? 0.65 : 0.45), metalness: def.shape === 'car' ? 0.55 : 0.06 });
        const accMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.accentHex || '#f1f5f9'), map: fabricTex, bumpMap: fabricTex, bumpScale: 0.02, roughness: 0.55, metalness: 0.05 });
        const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.65 });
        const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.88 });

        if (def.shape === 'table' || def.shape === 'island') {
            const topH = 0.2 * ppf3D;
            const top = new THREE.Mesh(createRoundedBoxGeo(len, topH, depth, 0.07 * ppf3D, 3), def.shape === 'island' ? accMat : mainMat);
            top.position.y = height - topH / 2;
            const apron = new THREE.Mesh(createRoundedBoxGeo(len * 0.9, 0.22 * ppf3D, depth * 0.86, 0.03 * ppf3D, 2), mainMat);
            apron.position.y = height - topH - 0.11 * ppf3D;
            group.add(top, apron);

            if (def.shape === 'island') {
                const base = new THREE.Mesh(createRoundedBoxGeo(len * 0.92, height - topH, depth * 0.88, 0.04 * ppf3D, 2), mainMat);
                base.position.y = (height - topH) / 2;
                group.add(base);
                const cols = Math.max(2, Math.round(len / (2 * ppf3D)));
                const cw = (len * 0.86) / cols;
                for (let k = 0; k < cols; k++) {
                    const px = -len * 0.43 + cw / 2 + k * cw;
                    const door = new THREE.Mesh(createRoundedBoxGeo(cw * 0.9, (height - topH) * 0.82, 0.06 * ppf3D, 0.02 * ppf3D, 2), accMat);
                    door.position.set(px, (height - topH) / 2, depth * 0.45);
                    group.add(door);
                }
            } else {
                const legR = 0.09 * ppf3D;
                [[-len / 2 + legR * 2, -depth / 2 + legR * 2], [len / 2 - legR * 2, -depth / 2 + legR * 2], [-len / 2 + legR * 2, depth / 2 - legR * 2], [len / 2 - legR * 2, depth / 2 - legR * 2]].forEach(([lx, lz]) => {
                    const leg = new THREE.Mesh(new THREE.CylinderGeometry(legR, legR * 0.65, height - topH, 24), darkMat);
                    leg.position.set(lx, (height - topH) / 2, lz);
                    group.add(leg);
                });
            }
        } else if (def.shape === 'stool') {
            const rad = Math.min(len, depth) / 2;
            const seat = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.92, 0.35 * ppf3D, 32), accMat);
            seat.position.y = height - 0.18 * ppf3D;
            const rim = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.96, 0.05 * ppf3D, 12, 32), mainMat);
            rim.rotation.x = Math.PI / 2;
            rim.position.y = height - 0.18 * ppf3D;
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * ppf3D, 0.14 * ppf3D, height - 0.3 * ppf3D, 24), darkMat);
            stem.position.y = (height - 0.3 * ppf3D) / 2;
            const footRing = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.65, 0.04 * ppf3D, 10, 28), darkMat);
            footRing.rotation.x = Math.PI / 2;
            footRing.position.y = height * 0.35;
            const foot = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.72, rad * 0.78, 0.1 * ppf3D, 32), darkMat);
            foot.position.y = 0.05 * ppf3D;
            group.add(seat, rim, stem, footRing, foot);
        } else if (def.shape === 'chair') {
            const seatH = 1.45 * ppf3D;
            const seat = new THREE.Mesh(createRoundedBoxGeo(len * 0.92, 0.42 * ppf3D, depth * 0.9, 0.14 * ppf3D, 4), mainMat);
            seat.position.y = seatH;
            const back = new THREE.Mesh(createRoundedBoxGeo(len * 0.9, height - seatH, 0.38 * ppf3D, 0.14 * ppf3D, 4), mainMat);
            back.position.set(0, seatH + (height - seatH) / 2, -depth / 2 + 0.22 * ppf3D);
            const armL = new THREE.Mesh(createRoundedBoxGeo(0.28 * ppf3D, 0.75 * ppf3D, depth * 0.85, 0.1 * ppf3D, 3), accMat);
            armL.position.set(-len / 2 + 0.14 * ppf3D, seatH + 0.38 * ppf3D, 0);
            const armR = armL.clone();
            armR.position.x = len / 2 - 0.14 * ppf3D;
            const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ppf3D, 0.22 * ppf3D, seatH - 0.2 * ppf3D, 24), darkMat);
            ped.position.y = (seatH - 0.2 * ppf3D) / 2;
            const base = new THREE.Mesh(new THREE.CylinderGeometry(len * 0.38, len * 0.42, 0.1 * ppf3D, 24), darkMat);
            base.position.y = 0.05 * ppf3D;
            group.add(seat, back, armL, armR, ped, base);
        } else if (def.shape === 'bunk_bed') {
            const postR = 0.12 * ppf3D;
            [[-len / 2 + postR, -depth / 2 + postR], [len / 2 - postR, -depth / 2 + postR], [-len / 2 + postR, depth / 2 - postR], [len / 2 - postR, depth / 2 - postR]].forEach(([px, pz]) => {
                const post = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, height, 20), mainMat);
                post.position.set(px, height / 2, pz);
                group.add(post);
            });
            [1.1 * ppf3D, 3.9 * ppf3D].forEach(by => {
                const frame = new THREE.Mesh(createRoundedBoxGeo(len, 0.28 * ppf3D, depth, 0.06 * ppf3D, 3), mainMat);
                frame.position.y = by;
                const matt = new THREE.Mesh(createRoundedBoxGeo(len * 0.94, 0.48 * ppf3D, depth * 0.9, 0.12 * ppf3D, 4), accMat);
                matt.position.y = by + 0.38 * ppf3D;
                group.add(frame, matt);
            });
            for (let r = 0; r < 4; r++) {
                const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * ppf3D, 0.05 * ppf3D, 1.1 * ppf3D, 12), darkMat);
                rung.rotation.z = Math.PI / 2;
                rung.position.set(len * 0.25, (1.0 + r * 0.9) * ppf3D, depth / 2 + 0.06 * ppf3D);
                group.add(rung);
            }
        } else if (def.shape === 'tv_unit') {
            const consoleH = 1.65 * ppf3D;
            const body = new THREE.Mesh(createRoundedBoxGeo(len, consoleH, depth, 0.06 * ppf3D, 3), mainMat);
            body.position.y = consoleH / 2;
            const screen = new THREE.Mesh(createRoundedBoxGeo(len * 0.72, 2.3 * ppf3D, 0.14 * ppf3D, 0.03 * ppf3D, 2), darkMat);
            screen.position.set(0, consoleH + 1.35 * ppf3D, -depth * 0.18);
            const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ppf3D, 0.24 * ppf3D, 0.35 * ppf3D, 20), darkMat);
            stand.position.set(0, consoleH + 0.18 * ppf3D, -depth * 0.18);
            group.add(body, screen, stand);
        } else if (def.shape === 'prayer') {
            // Detailed Open Indian Home Temple (Pooja Mandir)
            const teakMat = mainMat;
            const marbleMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.25, metalness: 0.05 });
            const jaliMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.35, metalness: 0.2 });
            const idolMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.85, emissive: 0x451a03, emissiveIntensity: 0.2 });
            const flameMat = new THREE.MeshStandardMaterial({ color: 0xffedd5, emissive: 0xff8c00, emissiveIntensity: 1.6, roughness: 0.2 });

            const footH = 0.08 * ppf3D;
            const baseH = height * 0.28;
            const altarTopY = baseH + 0.05 * ppf3D;
            const sanctumH = height * 0.44;
            const canopyY = baseH + sanctumH;
            const shikharaH = height - canopyY;

            // 1. Corner Feet & Base Storage Cabinet
            [[-len * 0.44, -depth * 0.4], [len * 0.44, -depth * 0.4], [-len * 0.44, depth * 0.4], [len * 0.44, depth * 0.4]].forEach(([fx, fz]) => {
                const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * ppf3D, 0.045 * ppf3D, footH, 12), darkMat);
                foot.position.set(fx, footH / 2, fz);
                group.add(foot);
            });
            const cabH = baseH - footH;
            const baseCab = new THREE.Mesh(createRoundedBoxGeo(len * 0.96, cabH, depth * 0.94, 0.04 * ppf3D, 2), teakMat);
            baseCab.position.set(0, footH + cabH / 2, 0);
            group.add(baseCab);

            // Pull-out Pooja Drawer & Bhog Tray on Front Face
            const drawer = new THREE.Mesh(createRoundedBoxGeo(len * 0.78, cabH * 0.44, 0.05 * ppf3D, 0.015 * ppf3D, 2), accMat);
            drawer.position.set(0, footH + cabH * 0.36, depth * 0.47 + 0.02 * ppf3D);
            const drawerKnob = new THREE.Mesh(new THREE.SphereGeometry(0.04 * ppf3D, 12, 10), brassMat);
            drawerKnob.position.set(0, footH + cabH * 0.36, depth * 0.47 + 0.055 * ppf3D);
            const bhogTray = new THREE.Mesh(createRoundedBoxGeo(len * 0.78, cabH * 0.16, 0.07 * ppf3D, 0.015 * ppf3D, 2), teakMat);
            bhogTray.position.set(0, footH + cabH * 0.76, depth * 0.47 + 0.03 * ppf3D);
            group.add(drawer, drawerKnob, bhogTray);

            // Marble Altar Platform Slab with Brass Trim
            const altarSlab = new THREE.Mesh(createRoundedBoxGeo(len * 1.0, 0.055 * ppf3D, depth * 0.98, 0.02 * ppf3D, 2), marbleMat);
            altarSlab.position.set(0, baseH + 0.027 * ppf3D, 0);
            const altarTrim = new THREE.Mesh(new THREE.BoxGeometry(len * 1.01, 0.02 * ppf3D, depth * 0.99), brassMat);
            altarTrim.position.set(0, baseH + 0.01 * ppf3D, 0);
            group.add(altarSlab, altarTrim);

            // 2. Open Sanctum: Back Wall with Carved Jaali Panel & Warm Halo
            const backT = 0.08 * ppf3D;
            const backWall = new THREE.Mesh(new THREE.BoxGeometry(len * 0.92, sanctumH, backT), teakMat);
            backWall.position.set(0, baseH + sanctumH / 2, -depth * 0.45);
            const jaaliBack = new THREE.Mesh(new THREE.BoxGeometry(len * 0.66, sanctumH * 0.76, 0.03 * ppf3D), jaliMat);
            jaaliBack.position.set(0, altarTopY + sanctumH * 0.44, -depth * 0.45 + backT * 0.55);
            const haloDisc = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(len, sanctumH) * 0.22, Math.min(len, sanctumH) * 0.22, 0.02 * ppf3D, 28), brassMat);
            haloDisc.rotation.x = Math.PI / 2;
            haloDisc.position.set(0, altarTopY + sanctumH * 0.46, -depth * 0.45 + backT * 0.78);
            group.add(backWall, jaaliBack, haloDisc);

            // Side Openwork Low Railings (keeps sides airy & open)
            [-1, 1].forEach(side => {
                const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.05 * ppf3D, sanctumH * 0.26, depth * 0.78), jaliMat);
                sideRail.position.set(side * (len * 0.44), altarTopY + sanctumH * 0.13, 0);
                const sideTopBar = new THREE.Mesh(new THREE.BoxGeometry(0.06 * ppf3D, 0.04 * ppf3D, depth * 0.8), teakMat);
                sideTopBar.position.set(side * (len * 0.44), altarTopY + sanctumH * 0.27, 0);
                group.add(sideRail, sideTopBar);
            });

            // 4 Turned Sanctum Pillars
            const pR = Math.min(len, depth) * 0.05;
            const pxOff = len * 0.43;
            const pzOff = depth * 0.41;
            [[-pxOff, -pzOff], [pxOff, -pzOff], [-pxOff, pzOff], [pxOff, pzOff]].forEach(([px, pz]) => {
                const pBase = new THREE.Mesh(new THREE.BoxGeometry(pR * 2.5, 0.1 * ppf3D, pR * 2.5), teakMat);
                pBase.position.set(px, altarTopY + 0.05 * ppf3D, pz);
                const pShaft = new THREE.Mesh(new THREE.CylinderGeometry(pR * 0.82, pR, sanctumH - 0.18 * ppf3D, 16), teakMat);
                pShaft.position.set(px, altarTopY + sanctumH / 2, pz);
                const pRing = new THREE.Mesh(new THREE.TorusGeometry(pR * 0.95, pR * 0.18, 8, 16), brassMat);
                pRing.rotation.x = Math.PI / 2;
                pRing.position.set(px, altarTopY + sanctumH * 0.5, pz);
                const pCap = new THREE.Mesh(new THREE.BoxGeometry(pR * 2.4, 0.08 * ppf3D, pR * 2.4), teakMat);
                pCap.position.set(px, canopyY - 0.04 * ppf3D, pz);
                group.add(pBase, pShaft, pRing, pCap);
            });

            // Front Decorative Torana Arch & Hanging Brass Bells (Ghanti)
            const toranaBar = new THREE.Mesh(new THREE.BoxGeometry(len * 0.88, 0.14 * ppf3D, 0.06 * ppf3D), teakMat);
            toranaBar.position.set(0, canopyY - 0.08 * ppf3D, pzOff);
            const toranaArch = new THREE.Mesh(new THREE.TorusGeometry(len * 0.32, 0.035 * ppf3D, 8, 24, Math.PI), brassMat);
            toranaArch.rotation.z = Math.PI;
            toranaArch.position.set(0, canopyY - 0.12 * ppf3D, pzOff + 0.01 * ppf3D);
            group.add(toranaBar, toranaArch);

            [-len * 0.28, len * 0.28].forEach(bx => {
                const bellCord = new THREE.Mesh(new THREE.CylinderGeometry(0.01 * ppf3D, 0.01 * ppf3D, 0.16 * ppf3D, 8), brassMat);
                bellCord.position.set(bx, canopyY - 0.2 * ppf3D, pzOff);
                const bellBody = new THREE.Mesh(new THREE.ConeGeometry(0.06 * ppf3D, 0.11 * ppf3D, 14, 1, true), brassMat);
                bellBody.position.set(bx, canopyY - 0.3 * ppf3D, pzOff);
                group.add(bellCord, bellBody);
            });

            // 3. Interior Altar: Stepped Singhasan, Central Murti & Glowing Brass Diyas
            const step1 = new THREE.Mesh(createRoundedBoxGeo(len * 0.56, 0.1 * ppf3D, depth * 0.34, 0.02 * ppf3D, 2), marbleMat);
            step1.position.set(0, altarTopY + 0.05 * ppf3D, -depth * 0.18);
            const step2 = new THREE.Mesh(createRoundedBoxGeo(len * 0.34, 0.12 * ppf3D, depth * 0.24, 0.02 * ppf3D, 2), jaliMat);
            step2.position.set(0, altarTopY + 0.16 * ppf3D, -depth * 0.21);
            group.add(step1, step2);

            // Central Brass Idol / Murti Silhouette on Singhasan
            const murtiBaseY = altarTopY + 0.22 * ppf3D;
            const murtiTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * ppf3D, 0.13 * ppf3D, 0.28 * ppf3D, 16), idolMat);
            murtiTorso.position.set(0, murtiBaseY + 0.14 * ppf3D, -depth * 0.21);
            const murtiHead = new THREE.Mesh(new THREE.SphereGeometry(0.075 * ppf3D, 16, 14), idolMat);
            murtiHead.position.set(0, murtiBaseY + 0.34 * ppf3D, -depth * 0.21);
            const murtiCrown = new THREE.Mesh(new THREE.ConeGeometry(0.065 * ppf3D, 0.14 * ppf3D, 12), idolMat);
            murtiCrown.position.set(0, murtiBaseY + 0.45 * ppf3D, -depth * 0.21);
            const prabhavali = new THREE.Mesh(new THREE.TorusGeometry(0.22 * ppf3D, 0.02 * ppf3D, 8, 24, Math.PI * 1.2), brassMat);
            prabhavali.rotation.z = -Math.PI * 0.1;
            prabhavali.position.set(0, murtiBaseY + 0.24 * ppf3D, -depth * 0.25);
            group.add(murtiTorso, murtiHead, murtiCrown, prabhavali);

            // Two Glowing Brass Diyas on Front Corners of Altar
            [-len * 0.28, len * 0.28].forEach(dx => {
                const diyaBase = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * ppf3D, 0.04 * ppf3D, 0.05 * ppf3D, 14), brassMat);
                diyaBase.position.set(dx, altarTopY + 0.025 * ppf3D, depth * 0.22);
                const flame = new THREE.Mesh(new THREE.ConeGeometry(0.025 * ppf3D, 0.075 * ppf3D, 10), flameMat);
                flame.position.set(dx, altarTopY + 0.085 * ppf3D, depth * 0.22);
                group.add(diyaBase, flame);
            });

            // Warm Interior Sanctum Light
            const mandirLight = new THREE.PointLight(0xffb74d, 0.45, 8 * ppf3D, 1.8);
            mandirLight.position.set(0, altarTopY + sanctumH * 0.65, 0);
            group.add(mandirLight);

            // 4. Stepped Temple Canopy (Chhajja), 3-Tier Shikhara & Kalash Spire
            const cornice = new THREE.Mesh(createRoundedBoxGeo(len * 1.06, 0.09 * ppf3D, depth * 1.06, 0.025 * ppf3D, 2), teakMat);
            cornice.position.set(0, canopyY + 0.045 * ppf3D, 0);
            const corniceRim = new THREE.Mesh(new THREE.BoxGeometry(len * 1.02, 0.03 * ppf3D, depth * 1.02), brassMat);
            corniceRim.position.set(0, canopyY + 0.1 * ppf3D, 0);
            group.add(cornice, corniceRim);

            const tier1H = shikharaH * 0.24;
            const tier2H = shikharaH * 0.22;
            const tier3H = shikharaH * 0.22;
            const spireBaseY = canopyY + 0.11 * ppf3D;

            const tier1 = new THREE.Mesh(createRoundedBoxGeo(len * 0.84, tier1H, depth * 0.84, 0.03 * ppf3D, 2), teakMat);
            tier1.position.set(0, spireBaseY + tier1H / 2, 0);
            const tier2 = new THREE.Mesh(createRoundedBoxGeo(len * 0.62, tier2H, depth * 0.62, 0.03 * ppf3D, 2), jaliMat);
            tier2.position.set(0, spireBaseY + tier1H + tier2H / 2, 0);
            const tier3 = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(len, depth) * 0.14, Math.min(len, depth) * 0.26, tier3H, 8), teakMat);
            tier3.rotation.y = Math.PI / 8;
            tier3.position.set(0, spireBaseY + tier1H + tier2H + tier3H / 2, 0);
            group.add(tier1, tier2, tier3);

            // Amalaka Disc + Brass Kalash Finial at Peak
            const kalashY = spireBaseY + tier1H + tier2H + tier3H;
            const amalaka = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(len, depth) * 0.16, Math.min(len, depth) * 0.16, 0.06 * ppf3D, 16), brassMat);
            amalaka.position.set(0, kalashY + 0.03 * ppf3D, 0);
            const kalashPot = new THREE.Mesh(new THREE.SphereGeometry(0.11 * ppf3D, 18, 14), brassMat);
            kalashPot.position.set(0, kalashY + 0.14 * ppf3D, 0);
            const kalashTip = new THREE.Mesh(new THREE.ConeGeometry(0.055 * ppf3D, 0.18 * ppf3D, 14), brassMat);
            kalashTip.position.set(0, kalashY + 0.30 * ppf3D, 0);
            group.add(amalaka, kalashPot, kalashTip);
        } else if (def.shape === 'swing') {
            const frameMat = getPBRMaterial('wood_grain', 0x451a03, 0.42, 0.08, 2, 1);
            const chainMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 });
            const cushMat = getPBRMaterial('fabric_weave', 0xf1f5f9, 0.85, 0.02, 2, 2);
            const postR = 0.09 * ppf3D;
            const pxOff = len * 0.46;
            const pzOff = depth * 0.42;
            [[-pxOff, -pzOff], [pxOff, -pzOff], [-pxOff, pzOff], [pxOff, pzOff]].forEach(([px, pz]) => {
                const post = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR * 1.08, height, 18), frameMat);
                post.position.set(px, height / 2, pz);
                group.add(post);
            });
            // Side top cross-bars connecting front & back posts + central hanging beam
            [-pxOff, pxOff].forEach(sx => {
                const sideBar = new THREE.Mesh(new THREE.CylinderGeometry(postR * 0.9, postR * 0.9, pzOff * 2 + postR * 2, 16), frameMat);
                sideBar.rotation.x = Math.PI / 2;
                sideBar.position.set(sx, height - postR, 0);
                group.add(sideBar);
            });
            const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * ppf3D, 0.11 * ppf3D, pxOff * 2 + postR * 2, 20), frameMat);
            beam.rotation.z = Math.PI / 2;
            beam.position.y = height - postR;
            const seatY = 1.65 * ppf3D;
            const seatW = len * 0.72;
            const seat = new THREE.Mesh(createRoundedBoxGeo(seatW, 0.28 * ppf3D, depth * 0.56, 0.08 * ppf3D, 3), cushMat);
            seat.position.y = seatY;
            const back = new THREE.Mesh(createRoundedBoxGeo(seatW, 1.25 * ppf3D, 0.22 * ppf3D, 0.06 * ppf3D, 3), cushMat);
            back.position.set(0, seatY + 0.68 * ppf3D, -depth * 0.22);
            // Hanging steel suspension rods/chains connecting top beam to seat
            const chainLen = (height - postR) - seatY;
            [-seatW * 0.46, seatW * 0.46].forEach(cx => {
                const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * ppf3D, 0.03 * ppf3D, chainLen, 10), chainMat);
                rod.position.set(cx, seatY + chainLen * 0.5, 0);
                group.add(rod);
            });
            group.add(beam, seat, back);
        } else if (def.shape === 'cradle') {
            const base = new THREE.Mesh(createRoundedBoxGeo(len * 0.84, height * 0.42, depth * 0.78, 0.1 * ppf3D, 3), accMat);
            base.position.y = height * 0.55;
            const standL = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * ppf3D, 0.12 * ppf3D, height, 20), mainMat);
            standL.position.set(-len / 2 + 0.14 * ppf3D, height / 2, 0);
            const standR = standL.clone();
            standR.position.x = len / 2 - 0.14 * ppf3D;
            group.add(base, standL, standR);
        } else if (def.shape === 'plant') {
            const potMat = getPBRMaterial('plaster', 0xd6cfc4, 0.72, 0.05, 1, 1);
            const soilMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.95 });
            const leafMat = getPBRMaterial('fabric_weave', 0x166534, 0.55, 0.04, 1, 1);
            const pot = new THREE.Mesh(new THREE.CylinderGeometry(len * 0.36, len * 0.26, 1.3 * ppf3D, 28), potMat);
            pot.position.y = 0.65 * ppf3D;
            const soil = new THREE.Mesh(new THREE.CylinderGeometry(len * 0.34, len * 0.34, 0.08 * ppf3D, 24), soilMat);
            soil.position.y = 1.28 * ppf3D;
            group.add(pot, soil);
            for (let l = 0; l < 7; l++) {
                const a = (l / 7) * Math.PI * 2;
                const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * ppf3D, 0.045 * ppf3D, 1.9 * ppf3D, 12), leafMat);
                stem.position.set(Math.cos(a) * 0.22 * ppf3D, 2.0 * ppf3D, Math.sin(a) * 0.22 * ppf3D);
                stem.rotation.z = Math.cos(a) * 0.32;
                stem.rotation.x = Math.sin(a) * 0.32;
                const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.38 * ppf3D, 16, 12), leafMat);
                leaf.scale.set(1.3, 0.25, 0.7);
                leaf.position.set(Math.cos(a) * 0.52 * ppf3D, 2.85 * ppf3D + (l % 2) * 0.35 * ppf3D, Math.sin(a) * 0.52 * ppf3D);
                group.add(stem, leaf);
            }
        } else if (def.shape === 'rug') {
            const rugMat = getPBRMaterial('fabric_weave', 0x9a3412, 0.92, 0.01, 4, 3);
            const borderMat = getPBRMaterial('fabric_weave', 0xfef3c7, 0.92, 0.01, 4, 3);
            const outer = new THREE.Mesh(createRoundedBoxGeo(len, 0.04 * ppf3D, depth, 0.02 * ppf3D, 3), borderMat);
            outer.position.y = 0.02 * ppf3D;
            const inner = new THREE.Mesh(createRoundedBoxGeo(len * 0.88, 0.05 * ppf3D, depth * 0.86, 0.02 * ppf3D, 3), rugMat);
            inner.position.y = 0.026 * ppf3D;
            group.add(outer, inner);
        } else if (def.shape === 'wall_art') {
            const frameMat = getPBRMaterial('wood_grain', 0x5c2e0e, 0.4, 0.08, 1, 1);
            const canvasMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 });
            const artMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.5 });
            const frame = new THREE.Mesh(new THREE.BoxGeometry(len, height, depth * 0.6), frameMat);
            frame.position.y = height * 0.5;
            const matBoard = new THREE.Mesh(new THREE.BoxGeometry(len * 0.9, height * 0.88, depth * 0.75), canvasMat);
            matBoard.position.set(0, height * 0.5, depth * 0.05);
            const art = new THREE.Mesh(new THREE.BoxGeometry(len * 0.74, height * 0.72, depth * 0.85), artMat);
            art.position.set(0, height * 0.5, depth * 0.08);
            group.add(frame, matBoard, art);
        } else if (def.shape === 'wall_shelf') {
            const shelfMat = getPBRMaterial('wood_grain', 0x92400e, 0.42, 0.05, 2, 1);
            const bracketMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.8 });
            const plank = new THREE.Mesh(createRoundedBoxGeo(len, 0.14 * ppf3D, depth, 0.02 * ppf3D, 2), shelfMat);
            plank.position.y = 0.07 * ppf3D;
            const bL = new THREE.Mesh(new THREE.BoxGeometry(0.08 * ppf3D, 0.35 * ppf3D, depth * 0.8), bracketMat);
            bL.position.set(-len * 0.38, -0.17 * ppf3D, -depth * 0.08);
            const bR = bL.clone();
            bR.position.x = len * 0.38;
            group.add(plank, bL, bR);
            const bookColors = [0x1d4ed8, 0xb91c1c, 0x047857, 0xd97706];
            for (let b = 0; b < 4; b++) {
                const bk = new THREE.Mesh(new THREE.BoxGeometry(0.16 * ppf3D, (0.65 + (b % 2) * 0.15) * ppf3D, depth * 0.65), new THREE.MeshStandardMaterial({ color: bookColors[b], roughness: 0.7 }));
                bk.position.set(-len * 0.25 + b * 0.2 * ppf3D, 0.48 * ppf3D, 0);
                group.add(bk);
            }
        } else if (def.shape === 'wall_mirror') {
            const frameMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.22, metalness: 0.88 });
            const mirrorMat = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, roughness: 0.04, metalness: 0.92, clearcoat: 1.0, reflectivity: 1.0 });
            const haloMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfde68a, emissiveIntensity: 0.75 });
            const frame = new THREE.Mesh(new THREE.BoxGeometry(len, height, depth * 0.6), frameMat);
            frame.position.y = height * 0.5;
            const glass = new THREE.Mesh(new THREE.BoxGeometry(len * 0.92, height * 0.92, depth * 0.75), mirrorMat);
            glass.position.set(0, height * 0.5, depth * 0.1);
            const halo = new THREE.Mesh(new THREE.BoxGeometry(len * 1.04, height * 1.04, depth * 0.2), haloMat);
            halo.position.set(0, height * 0.5, -depth * 0.25);
            group.add(halo, frame, glass);
        } else if (def.shape === 'media_wall') {
            const woodMat = getPBRMaterial('wood_grain', 0x5c2e0e, 0.45, 0.05, 3, 2);
            const marbleMat = getPBRMaterial('marble', 0xf1f5f9, 0.18, 0.05, 2, 2);
            const screenMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.12, metalness: 0.5 });
            const backPanel = new THREE.Mesh(new THREE.BoxGeometry(len, height, 0.18 * ppf3D), woodMat);
            backPanel.position.set(0, height * 0.5, -depth * 0.4);
            const consoleBox = new THREE.Mesh(createRoundedBoxGeo(len * 0.95, 1.3 * ppf3D, depth * 0.85, 0.04 * ppf3D, 2), marbleMat);
            consoleBox.position.set(0, 0.9 * ppf3D, 0);
            const tvFrame = new THREE.Mesh(new THREE.BoxGeometry(len * 0.68, height * 0.48, 0.14 * ppf3D), screenMat);
            tvFrame.position.set(0, height * 0.58, -depth * 0.25);
            group.add(backPanel, consoleBox, tvFrame);
        } else if (def.shape === 'bed_suite') {
            const woodMat = getPBRMaterial('wood_grain', 0x451a03, 0.45, 0.05, 2, 2);
            const fabricMat = getPBRMaterial('fabric_weave', 0xe2e8f0, 0.85, 0.02, 2, 2);
            const duvetMat = getPBRMaterial('fabric_weave', 0x334155, 0.82, 0.02, 2, 2);
            const bedW = len * 0.68;
            const head = new THREE.Mesh(createRoundedBoxGeo(bedW, height, 0.35 * ppf3D, 0.06 * ppf3D, 2), woodMat);
            head.position.set(0, height * 0.5, -depth * 0.46);
            const mattress = new THREE.Mesh(createRoundedBoxGeo(bedW * 0.96, 1.4 * ppf3D, depth * 0.92, 0.1 * ppf3D, 3), fabricMat);
            mattress.position.set(0, 0.85 * ppf3D, 0.1 * ppf3D);
            const duvet = new THREE.Mesh(createRoundedBoxGeo(bedW * 0.98, 0.45 * ppf3D, depth * 0.65, 0.08 * ppf3D, 3), duvetMat);
            duvet.position.set(0, 1.48 * ppf3D, depth * 0.18);
            const nsL = new THREE.Mesh(createRoundedBoxGeo(len * 0.14, 1.8 * ppf3D, depth * 0.24, 0.04 * ppf3D, 2), woodMat);
            nsL.position.set(-bedW * 0.5 - len * 0.08, 0.9 * ppf3D, -depth * 0.34);
            const nsR = nsL.clone();
            nsR.position.x = bedW * 0.5 + len * 0.08;
            group.add(head, mattress, duvet, nsL, nsR);
        } else if (def.shape === 'island') {
            const cabMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
            const stoneMat = getPBRMaterial('marble', 0xf8fafc, 0.16, 0.05, 2, 2);
            const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
            const base = new THREE.Mesh(new THREE.BoxGeometry(len * 0.94, height * 0.9, depth * 0.72), cabMat);
            base.position.set(0, height * 0.45, -depth * 0.1);
            const top = new THREE.Mesh(createRoundedBoxGeo(len, 0.18 * ppf3D, depth * 0.88, 0.03 * ppf3D, 2), stoneMat);
            top.position.set(0, height - 0.09 * ppf3D, 0);
            group.add(base, top);
            for (let s = -1; s <= 1; s++) {
                const sx = s * (len * 0.28);
                const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * ppf3D, 0.18 * ppf3D, height * 0.65, 16), chromeMat);
                stem.position.set(sx, height * 0.32, depth * 0.38);
                const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * ppf3D, 0.5 * ppf3D, 0.16 * ppf3D, 20), cabMat);
                seat.position.set(sx, height * 0.66, depth * 0.38);
                group.add(stem, seat);
            }
        } else if (def.shape === 'tub') {
            const ceramicMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.04, clearcoat: 0.9 });
            const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 });
            const outer = new THREE.Mesh(createRoundedBoxGeo(len, height, depth, depth * 0.42, 4), ceramicMat);
            outer.position.y = height * 0.5;
            const inner = new THREE.Mesh(createRoundedBoxGeo(len * 0.86, height * 0.75, depth * 0.8, depth * 0.32, 4), new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.15 }));
            inner.position.y = height * 0.68;
            const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * ppf3D, 0.07 * ppf3D, height * 1.25, 14), chromeMat);
            spout.position.set(-len * 0.46, height * 0.62, 0);
            group.add(outer, inner, spout);
        } else if (def.shape === 'shower') {
            const trayMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3 });
            const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.34, roughness: 0.05, metalness: 0.1 });
            const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.18, metalness: 0.92 });
            const tray = new THREE.Mesh(createRoundedBoxGeo(len, 0.25 * ppf3D, depth, 0.05 * ppf3D, 2), trayMat);
            tray.position.y = 0.125 * ppf3D;
            const gFront = new THREE.Mesh(new THREE.BoxGeometry(len, height - 0.25 * ppf3D, 0.06 * ppf3D), glassMat);
            gFront.position.set(0, height * 0.5 + 0.1 * ppf3D, depth * 0.48);
            const gSide = new THREE.Mesh(new THREE.BoxGeometry(0.06 * ppf3D, height - 0.25 * ppf3D, depth), glassMat);
            gSide.position.set(len * 0.48, height * 0.5 + 0.1 * ppf3D, 0);
            const rainHead = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * ppf3D, 0.55 * ppf3D, 0.08 * ppf3D, 24), chromeMat);
            rainHead.position.set(0, height - 0.45 * ppf3D, -depth * 0.15);
            group.add(tray, gFront, gSide, rainHead);
        } else if (def.shape === 'vanity') {
            const cabMat = getPBRMaterial('wood_grain', 0x334155, 0.45, 0.05, 2, 1);
            const topMat = getPBRMaterial('marble', 0xf8fafc, 0.15, 0.05, 2, 1);
            const basinMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, clearcoat: 0.9 });
            const mirrorMat = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, roughness: 0.05, metalness: 0.9, clearcoat: 1.0 });
            const cab = new THREE.Mesh(new THREE.BoxGeometry(len, height * 0.85, depth), cabMat);
            cab.position.y = height * 0.425;
            const top = new THREE.Mesh(new THREE.BoxGeometry(len * 1.02, 0.14 * ppf3D, depth * 1.04), topMat);
            top.position.y = height * 0.9;
            group.add(cab, top);
            [-len * 0.26, len * 0.26].forEach(bx => {
                const sink = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * ppf3D, 0.52 * ppf3D, 0.28 * ppf3D, 24), basinMat);
                sink.position.set(bx, height + 0.06 * ppf3D, 0);
                group.add(sink);
            });
            const mirror = new THREE.Mesh(new THREE.BoxGeometry(len * 0.92, 3.0 * ppf3D, 0.08 * ppf3D), mirrorMat);
            mirror.position.set(0, height + 1.8 * ppf3D, -depth * 0.46);
            group.add(mirror);
        } else if (def.shape === 'car') {
            // Lightweight procedural car placeholder while the GLB streams in
            const chassis = new THREE.Mesh(createRoundedBoxGeo(len * 0.92, height * 0.48, depth * 0.96, 0.14 * ppf3D, 3), mainMat);
            chassis.position.y = height * 0.36;
            const cabin = new THREE.Mesh(createRoundedBoxGeo(len * 0.78, height * 0.38, depth * 0.48, 0.12 * ppf3D, 3), mainMat);
            cabin.position.set(0, height * 0.76, -depth * 0.04);
            group.add(chassis, cabin);
            const wheelR = height * 0.23;
            const wheelW = len * 0.11;
            [[-len * 0.42, depth * 0.28], [len * 0.42, depth * 0.28], [-len * 0.42, -depth * 0.28], [len * 0.42, -depth * 0.28]].forEach(([wx, wz]) => {
                const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 18), darkMat);
                tire.rotation.z = Math.PI / 2;
                tire.position.set(wx, wheelR, wz);
                group.add(tire);
            });
        } else {
            const body = new THREE.Mesh(createRoundedBoxGeo(len, height, depth, 0.06 * ppf3D, 3), mainMat);
            body.position.y = height / 2;
            const top = new THREE.Mesh(createRoundedBoxGeo(len * 1.03, 0.14 * ppf3D, depth * 1.03, 0.04 * ppf3D, 2), accMat);
            top.position.y = height + 0.07 * ppf3D;
            group.add(body, top);
            const doors = Math.max(2, Math.round(len / (1.8 * ppf3D)));
            const dw = (len * 0.9) / doors;
            for (let d = 0; d < doors; d++) {
                const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * ppf3D, 0.025 * ppf3D, 0.35 * ppf3D, 12), brassMat);
                handle.position.set(-len * 0.45 + dw / 2 + d * dw, height * 0.55, depth / 2 + 0.05 * ppf3D);
                group.add(handle);
            }
        }
    }

    const yOffset = (Number(asset.elevationFt) || 0) * ppf3D;
    group.position.set(cx, yOffset, cz);
    group.rotation.y = -angle;
    group.userData = { item: asset, floor: floor, type: asset.type };
    group.children.forEach(m => {
        m.castShadow = true;
        m.receiveShadow = true;
        m.userData = { item: asset, floor: floor, type: asset.type };
    });

    // Apply per-asset materialId & custom PBR overrides if present
    if (asset.materialId && typeof getThreeMaterial === 'function') {
        const overrideMat = getThreeMaterial(asset.materialId, 4, 4, asset.customColor ? { color: asset.customColor } : null);
        if (overrideMat) {
            group.traverse(m => {
                if (m.isMesh) m.material = overrideMat;
            });
        }
    }
    if (asset.customColor || asset.customRoughness !== undefined || asset.customMetalness !== undefined) {
        group.traverse(m => {
            if (m.isMesh && m.material) {
                const mats = Array.isArray(m.material) ? m.material : [m.material];
                mats.forEach(mat => {
                    if (asset.customColor) mat.color.set(asset.customColor);
                    if (asset.customRoughness !== undefined) mat.roughness = parseFloat(asset.customRoughness);
                    if (asset.customMetalness !== undefined) mat.metalness = parseFloat(asset.customMetalness);
                    mat.needsUpdate = true;
                });
            }
        });
    }

    // Lazy-load external GLB model if registered on asset.modelPath, keeping procedural fallback until loaded
    if (asset.modelPath && window.VastuAssetLoader) {
        const libEntry = (asset.libraryId && Array.isArray(window.VASTU_ASSET_LIBRARY))
            ? window.VASTU_ASSET_LIBRARY.find(x => x.id === asset.libraryId)
            : null;
        const catDef = (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[asset.type])
            ? FURNITURE_CATALOG[asset.type]
            : null;

        const targetDepthFt = asset.depthFt || (libEntry && libEntry.depthFt) || (catDef && catDef.depthFt) || 2.0;
        const targetHeightFt = asset.heightFt || (libEntry && libEntry.heightFt) || (catDef && catDef.heightFt) || 3.0;
        const targetD = targetDepthFt * ppf3D;
        const targetH = targetHeightFt * ppf3D;

        const baseMidX = (x1 + x2) / 2;
        const baseMidZ = (z1 + z2) / 2;
        cx = baseMidX + Math.cos(angle + Math.PI / 2) * (targetD / 2);
        cz = baseMidZ + Math.sin(angle + Math.PI / 2) * (targetD / 2);
        group.position.set(cx, yOffset, cz);

        window.VastuAssetLoader.loadModel(asset.modelPath, { w: len, d: targetD, h: targetH }).then(glbGroup => {
            if (!glbGroup || !group.parent) return;
            while (group.children.length > 0) group.remove(group.children[0]);
            const fWallFt = (floor && Number(floor.wallHeightFt) > 0) ? Number(floor.wallHeightFt) : (Number(state.wallHeightFt) || 11);
            const floorCeilingY = fWallFt * ppf3D;
            if (asset.ceilingMount || (libEntry && libEntry.ceilingMount)) {
                glbGroup.position.y = Math.max(0, floorCeilingY - targetH - 0.04 * ppf3D);
            } else if (asset.elevationFt === undefined && (asset.mountYFt > 0 || (libEntry && libEntry.mountYFt > 0))) {
                glbGroup.position.y = (asset.mountYFt || libEntry.mountYFt) * ppf3D;
            }
            glbGroup.traverse(n => {
                n.userData = { item: asset, floor: floor, type: asset.type };
                if (n.isMesh) {
                    const idxC = n.geometry && n.geometry.index ? n.geometry.index.count / 3 : (n.geometry && n.geometry.attributes && n.geometry.attributes.position ? n.geometry.attributes.position.count / 3 : 0);
                    n.castShadow = idxC <= 4000;
                    n.receiveShadow = true;
                }
            });
            if (asset.materialId && typeof getThreeMaterial === 'function') {
                const ovMat = getThreeMaterial(asset.materialId, 4, 4, asset.customColor ? { color: asset.customColor } : null);
                if (ovMat) {
                    glbGroup.traverse(m => { if (m.isMesh) m.material = ovMat; });
                }
            } else if (asset.customColor || asset.customRoughness !== undefined || asset.customMetalness !== undefined) {
                glbGroup.traverse(m => {
                    if (m.isMesh && m.material) {
                        const mats = Array.isArray(m.material) ? m.material : [m.material];
                        mats.forEach(mat => {
                            if (asset.customColor) mat.color.set(asset.customColor);
                            if (asset.customRoughness !== undefined) mat.roughness = parseFloat(asset.customRoughness);
                            if (asset.customMetalness !== undefined) mat.metalness = parseFloat(asset.customMetalness);
                            mat.needsUpdate = true;
                        });
                    }
                });
            }
            group.add(glbGroup);

            // Attach real illumination to GLB lighting assets so ceiling/floor/table lamps work under roofs
            const isLightAsset = (libEntry && libEntry.category === 'Lighting') || asset.type === 'furn_ceiling_lamp_glb' || asset.type === 'furn_floor_lamp' || asset.type === 'furn_table_lamp';
            if (isLightAsset && asset.lightOn !== false) {
                const lCol = new THREE.Color(asset.lightColor || '#ffedd5');
                const lInt = asset.lightIntensity !== undefined ? parseFloat(asset.lightIntensity) : 0.75;
                const lRange = (asset.lightRange !== undefined ? parseFloat(asset.lightRange) : 36) * ppf3D;
                const pL = new THREE.PointLight(lCol, lInt, lRange, 1.5);
                pL.position.set(0, glbGroup.position.y + (asset.ceilingMount || (libEntry && libEntry.ceilingMount) ? -0.35 * ppf3D : targetH * 0.8), 0);
                group.add(pL);
                if (typeof interiorLights !== 'undefined' && Array.isArray(interiorLights)) {
                    interiorLights.push(pL);
                }
            }

            registerMeshCollisionsForObject(group, ppf3D);
            window._needs3DRender = true;
            if (typeof renderer !== 'undefined' && renderer && renderer.shadowMap) {
                renderer.shadowMap.needsUpdate = true;
            }
        });
    }

    parentGroup.add(group);
}

function clampKitchenApplianceToSlab(slab, kind, appObj) {
    if (!slab || !appObj) return;
    const ppf = (typeof state !== 'undefined' && state.pixelsPerFoot) ? state.pixelsPerFoot : 15;
    const lenPx = Math.hypot((slab.x2 || 0) - (slab.x1 || 0), (slab.y2 || 0) - (slab.y1 || 0));
    const slabWidthPx = 2 * ppf;
    const isL = (slab.subType === 'l_shape');
    const lArmPx = isL ? Math.max(slabWidthPx + ppf, (slab.lArmFt || 6) * ppf) : 0;

    const baseLen = (kind === 'hob' ? 2.0 : 1.8) * ppf;
    const baseDepth = (kind === 'hob' ? 1.5 : 1.3) * ppf;
    const rotSteps = Math.abs(Math.round((appObj.rotation || 0) / 90)) % 2;
    const maxScaleForDepth = rotSteps === 1 ? (slabWidthPx * 0.92) / baseLen : (slabWidthPx * 0.92) / baseDepth;
    appObj._scaleMult = Math.max(0.6, Math.min(Math.min(1.25, maxScaleForDepth), appObj._scaleMult || 1.0));
    const sc = appObj._scaleMult;

    const halfAlong = (rotSteps === 1 ? baseDepth : baseLen) * sc * 0.5;
    const halfCross = (rotSteps === 1 ? baseLen : baseDepth) * sc * 0.5;

    const useArmB = isL && appObj.arm === 'armB' && lArmPx > slabWidthPx;
    const armMax = useArmB ? lArmPx : lenPx;
    const minPos = halfAlong + 0.08 * ppf;
    const maxPos = Math.max(minPos, armMax - halfAlong - 0.08 * ppf);
    if (!Number.isFinite(appObj.posPx)) appObj.posPx = (minPos + maxPos) * 0.5;
    appObj.posPx = Math.max(minPos, Math.min(maxPos, appObj.posPx));

    const maxOff = Math.max(0, slabWidthPx * 0.5 - halfCross - 0.05 * ppf);
    appObj.offsetPx = Math.max(-maxOff, Math.min(maxOff, appObj.offsetPx || 0));
}
window.clampKitchenApplianceToSlab = clampKitchenApplianceToSlab;

function create3DKitchenSlab(x1, z1, x2, z2, ppf3D, parentGroup = houseGroup, asset = null, floor = null) {
    if (!Number.isFinite(x1) || !Number.isFinite(z1) || !Number.isFinite(x2) || !Number.isFinite(z2)) return;
    const length = Math.hypot(x2 - x1, z2 - z1);
    if (!Number.isFinite(length) || length < 0.1) return;
    const angle = Math.atan2(z2 - z1, x2 - x1);
    const slabWidth = 2 * ppf3D;
    const slabHeight = 0.18 * ppf3D;
    const renderY = 2.9 * ppf3D;
    const isL = !!(asset && asset.subType === 'l_shape');
    const lArmLen = isL ? Math.max(slabWidth + ppf3D, (asset.lArmFt || 6) * ppf3D) : 0;

    const root = new THREE.Group();
    root.position.set(x1, 0, z1);
    root.rotation.y = -angle;

    const topMatKey = (asset && asset.topMaterial && asset.topMaterial !== 'custom') ? asset.topMaterial : 'pbr_black_marble';
    const baseTopMat = (asset && asset.topMaterial === 'custom') ? null : getThreeMaterial(topMatKey, 12, 4);
    const topMat = baseTopMat ? baseTopMat.clone() : new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.15 });
    if (asset && asset.topColor) topMat.color.set(asset.topColor);

    const bodyMat = new THREE.MeshStandardMaterial({ color: (asset && asset.bodyColor) ? asset.bodyColor : 0xf1f5f9, roughness: 0.55, metalness: 0.04 });

    const shutMatKey = (asset && asset.shutterMaterial && asset.shutterMaterial !== 'custom') ? asset.shutterMaterial : 'pbr_teak_veneer';
    const baseShutMat = (asset && asset.shutterMaterial === 'custom') ? null : getThreeMaterial(shutMatKey, 4, 4, { repeatX: 1, repeatY: 1 });
    const shutterMat = baseShutMat ? baseShutMat.clone() : new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.45, metalness: 0.05 });
    if (asset && asset.shutterColor) shutterMat.color.set(asset.shutterColor);

    const plinthMat = new THREE.MeshStandardMaterial({ color: (asset && asset.plinthColor) ? asset.plinthColor : 0x1e293b, roughness: 0.55, metalness: 0.15 });
    const handleMat = getThreeMaterial('pbr_stainless_steel', 2, 2) || new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85 });

    const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.05 });
    const trayMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.1 });
    const jarAccentMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.35, metalness: 0.1 });
    const cabBaseY = (parentGroup && parentGroup.position) ? parentGroup.position.y : 0;

    const scaleRatio = 0.5; // 2D pixels -> 3D units
    if (asset && asset.sink === undefined && length >= 4.5 * ppf3D) {
        asset.sink = { arm: 'main', posPx: (1.7 * ppf3D) / scaleRatio };
    }
    if (asset && asset.hob === undefined) {
        if (isL && lArmLen >= slabWidth + 2.5 * ppf3D) {
            asset.hob = { arm: 'armB', posPx: ((slabWidth + lArmLen) * 0.5) / scaleRatio, offsetPx: 0 };
        } else if (length >= 5.0 * ppf3D) {
            asset.hob = { arm: 'main', posPx: (length - 1.7 * ppf3D) / scaleRatio, offsetPx: 0 };
        }
    }
    if (asset && asset.sink) {
        asset.sink._kind = 'sink';
        Object.defineProperty(asset.sink, '_parentSlab', { value: asset, configurable: true, writable: true, enumerable: false });
        clampKitchenApplianceToSlab(asset, 'sink', asset.sink);
    }

    const sinkPos3D = (asset && asset.sink) ? asset.sink.posPx * scaleRatio : (length >= 4.5 * ppf3D ? 1.7 * ppf3D : null);
    const sinkArm = (asset && asset.sink && asset.sink.arm) ? asset.sink.arm : 'main';

    // Helper to build detailed modular lower cabinetry with hollow interior, shelves, utensils, under-sink bay & animated doors/drawers
    const buildCabinetRun = (runGroup, runLen, depth, runOffsetX = 0, runOffsetZ = 0, isArmB = false, opts = {}) => {
        if (runLen < 0.3) return;
        const cabH = renderY - slabHeight / 2;
        const plinthH = 0.28 * ppf3D;
        const bodyH = cabH - plinthH;
        const gap = 0.03 * ppf3D;
        const panelT = 0.05 * ppf3D;
        const carDepth = depth * 0.92;

        const plinth = new THREE.Mesh(new THREE.BoxGeometry(runLen * 0.99, plinthH, depth * 0.86), plinthMat);
        plinth.position.set(runLen / 2, plinthH / 2, depth * 0.46);

        // Hollow carcass: bottom base, top rail, back panel, and vertical bay dividers
        const botPanel = new THREE.Mesh(new THREE.BoxGeometry(runLen, panelT, carDepth), bodyMat);
        botPanel.position.set(runLen / 2, plinthH + panelT / 2, carDepth / 2);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(runLen, panelT, carDepth), bodyMat);
        topRail.position.set(runLen / 2, plinthH + bodyH - panelT / 2, carDepth / 2);
        const backPanel = new THREE.Mesh(new THREE.BoxGeometry(runLen, bodyH, panelT), bodyMat);
        backPanel.position.set(runLen / 2, plinthH + bodyH / 2, panelT / 2);
        runGroup.add(plinth, botPanel, topRail, backPanel);

        // Build module list, dynamically placing a single-door full-height under-sink bay directly beneath the sink
        const modules = [];
        const addStdRange = (rStart, rEnd) => {
            const rLen = rEnd - rStart;
            if (rLen < 0.25) return;
            const cnt = Math.max(1, Math.round(rLen / (2.0 * ppf3D)));
            const w = rLen / cnt;
            for (let k = 0; k < cnt; k++) {
                modules.push({ start: rStart + k * w, end: rStart + (k + 1) * w, isSinkBay: false });
            }
        };

        const sinkLX = opts.sinkLocalX;
        if (sinkLX !== null && sinkLX !== undefined && sinkLX >= 0 && sinkLX <= runLen) {
            const sinkSc = (asset && asset.sink && asset.sink._scaleMult) || 1.0;
            const sinkBayW = Math.min(runLen, Math.max(1.85 * ppf3D, 2.0 * ppf3D * sinkSc));
            let sStart = Math.max(0, Math.min(runLen - sinkBayW, sinkLX - sinkBayW / 2));
            let sEnd = sStart + sinkBayW;
            if (sStart < 0.8 * ppf3D) sStart = 0;
            if (runLen - sEnd < 0.8 * ppf3D) sEnd = runLen;
            addStdRange(0, sStart);
            modules.push({ start: sStart, end: sEnd, isSinkBay: true });
            addStdRange(sEnd, runLen);
        } else {
            addStdRange(0, runLen);
        }

        // Vertical bay dividers at module boundaries
        const divPositions = [0];
        modules.forEach(m => divPositions.push(m.end));
        for (let dIdx = 0; dIdx < divPositions.length; dIdx++) {
            if (opts.cornerBayFirst && dIdx === 0) continue;
            const dxPos = divPositions[dIdx];
            const divMesh = new THREE.Mesh(new THREE.BoxGeometry(panelT, bodyH, carDepth), bodyMat);
            divMesh.position.set(Math.min(runLen - panelT / 2, Math.max(panelT / 2, dxPos)), plinthH + bodyH / 2, carDepth / 2);
            runGroup.add(divMesh);
        }

        const doorT = 0.06 * ppf3D;
        const frontZ = carDepth + doorT / 2;
        const drawerH = bodyH * 0.24;
        const doorH = bodyH - drawerH - gap * 3;
        const shelfY = plinthH + panelT + doorH * 0.5;
        const openInit = (asset && asset.cabinetsOpen) ? 1.0 : 0.0;

        for (let i = 0; i < modules.length; i++) {
            const mod = modules[i];
            const modW = mod.end - mod.start;
            const mx = (mod.start + mod.end) / 2;
            const dw = modW - gap * 2;
            const innerW = Math.max(0.2, modW - panelT * 1.6);
            const isCornerDoorBay = !!(opts.cornerBayFirst && i === 0);
            const isFullHeightDoor = isCornerDoorBay || mod.isSinkBay;

            if (mod.isSinkBay) {
                // Under-Sink Bay: Recessed sink basin bottom + drain tailpiece + P-trap + waste pipe + bin
                const basinW = Math.min(innerW * 0.88, 1.55 * ppf3D);
                const basinH = 0.52 * ppf3D;
                const basinD = Math.min(carDepth * 0.72, 1.05 * ppf3D);
                const basinUnder = new THREE.Mesh(new THREE.BoxGeometry(basinW, basinH, basinD), handleMat);
                basinUnder.position.set(mx, plinthH + bodyH - panelT - basinH / 2, carDepth * 0.54);
                const tailPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * ppf3D, 0.05 * ppf3D, 0.55 * ppf3D, 10), ceramicMat);
                tailPipe.position.set(mx, plinthH + bodyH - panelT - basinH - 0.25 * ppf3D, carDepth * 0.54);
                const pTrap = new THREE.Mesh(new THREE.TorusGeometry(0.11 * ppf3D, 0.04 * ppf3D, 8, 14, Math.PI), ceramicMat);
                pTrap.rotation.z = Math.PI;
                pTrap.position.set(mx, plinthH + bodyH - panelT - basinH - 0.52 * ppf3D, carDepth * 0.54);
                const wallPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * ppf3D, 0.04 * ppf3D, carDepth * 0.5, 10), ceramicMat);
                wallPipe.rotation.x = Math.PI / 2;
                wallPipe.position.set(mx, plinthH + bodyH - panelT - basinH - 0.52 * ppf3D, carDepth * 0.28);
                const binMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * ppf3D, 0.18 * ppf3D, 0.65 * ppf3D, 14), trayMat);
                binMesh.position.set(mx + innerW * 0.22, plinthH + panelT + 0.325 * ppf3D, carDepth * 0.52);
                runGroup.add(basinUnder, tailPipe, pTrap, wallPipe, binMesh);
            } else {
                // Standard / Corner Bay Interior: middle shelf + stacked plates, bowl, pot & jar
                const midShelf = new THREE.Mesh(new THREE.BoxGeometry(innerW, panelT * 0.8, carDepth * 0.82), bodyMat);
                midShelf.position.set(mx, shelfY, carDepth * 0.48);
                runGroup.add(midShelf);

                if (!isCornerDoorBay) {
                    const drDivider = new THREE.Mesh(new THREE.BoxGeometry(innerW, panelT * 0.7, carDepth * 0.85), bodyMat);
                    drDivider.position.set(mx, plinthH + gap + doorH + gap * 0.5, carDepth * 0.48);
                    runGroup.add(drDivider);
                }

                for (let p = 0; p < 3; p++) {
                    const plate = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(innerW * 0.22, 0.32 * ppf3D), Math.min(innerW * 0.18, 0.26 * ppf3D), 0.03 * ppf3D, 14), ceramicMat);
                    plate.position.set(mx - innerW * 0.18, shelfY + panelT * 0.4 + (0.015 + p * 0.032) * ppf3D, carDepth * 0.5);
                    runGroup.add(plate);
                }
                const bowl = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(innerW * 0.16, 0.22 * ppf3D), Math.min(innerW * 0.1, 0.14 * ppf3D), 0.12 * ppf3D, 14), ceramicMat);
                bowl.position.set(mx + innerW * 0.2, shelfY + panelT * 0.4 + 0.06 * ppf3D, carDepth * 0.52);
                runGroup.add(bowl);

                const potR = Math.min(innerW * 0.22, 0.34 * ppf3D);
                const potH = Math.min(doorH * 0.28, 0.42 * ppf3D);
                const potBody = new THREE.Mesh(new THREE.CylinderGeometry(potR, potR * 0.94, potH, 16), handleMat);
                potBody.position.set(mx - innerW * 0.15, plinthH + panelT + potH / 2, carDepth * 0.52);
                const potKnob = new THREE.Mesh(new THREE.SphereGeometry(0.04 * ppf3D, 10, 8), plinthMat);
                potKnob.position.set(mx - innerW * 0.15, plinthH + panelT + potH + 0.03 * ppf3D, carDepth * 0.52);
                const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ppf3D, 0.14 * ppf3D, 0.36 * ppf3D, 12), jarAccentMat);
                jar.position.set(mx + innerW * 0.22, plinthH + panelT + 0.18 * ppf3D, carDepth * 0.48);
                runGroup.add(potBody, potKnob, jar);
            }

            let drawerGroup = null;

            if (!isFullHeightDoor) {
                // Animated Pull-Out Drawer Group (front + drawer box + cutlery tray)
                const drawerY = plinthH + bodyH - gap - drawerH / 2;
                drawerGroup = new THREE.Group();
                drawerGroup.position.set(mx, drawerY, openInit * (depth * 0.42));

                const drMesh = new THREE.Mesh(new THREE.BoxGeometry(dw, drawerH, doorT), shutterMat);
                drMesh.position.set(0, 0, frontZ);
                const drHandle = new THREE.Mesh(new THREE.BoxGeometry(Math.min(dw * 0.4, 0.55 * ppf3D), 0.04 * ppf3D, 0.05 * ppf3D), handleMat);
                drHandle.position.set(0, 0, frontZ + doorT / 2 + 0.02 * ppf3D);

                const dBoxD = carDepth * 0.78;
                const dBoxH = drawerH * 0.65;
                const dBoxBottom = new THREE.Mesh(new THREE.BoxGeometry(innerW * 0.92, panelT * 0.5, dBoxD), trayMat);
                dBoxBottom.position.set(0, -drawerH * 0.35, carDepth - dBoxD / 2);
                const dBoxLeft = new THREE.Mesh(new THREE.BoxGeometry(panelT * 0.5, dBoxH, dBoxD), bodyMat);
                dBoxLeft.position.set(-innerW * 0.45, -drawerH * 0.05, carDepth - dBoxD / 2);
                const dBoxRight = new THREE.Mesh(new THREE.BoxGeometry(panelT * 0.5, dBoxH, dBoxD), bodyMat);
                dBoxRight.position.set(innerW * 0.45, -drawerH * 0.05, carDepth - dBoxD / 2);
                const dBoxBack = new THREE.Mesh(new THREE.BoxGeometry(innerW * 0.92, dBoxH, panelT * 0.5), bodyMat);
                dBoxBack.position.set(0, -drawerH * 0.05, carDepth - dBoxD);
                drawerGroup.add(drMesh, drHandle, dBoxBottom, dBoxLeft, dBoxRight, dBoxBack);

                // Cutlery pieces inside drawer
                [-0.22, 0, 0.22].forEach(cx => {
                    const utensil = new THREE.Mesh(new THREE.BoxGeometry(0.05 * ppf3D, 0.02 * ppf3D, dBoxD * 0.55), handleMat);
                    utensil.position.set(cx * innerW, -drawerH * 0.28, carDepth - dBoxD * 0.45);
                    drawerGroup.add(utensil);
                });
                runGroup.add(drawerGroup);
            }

            // Animated Hinged Door Group (full-height for corner bay & under-sink bay; right-hinged on corner bay)
            const curDoorH = isFullHeightDoor ? (bodyH - gap * 2) : doorH;
            const doorY = plinthH + gap + curDoorH / 2;
            const hingeDir = isCornerDoorBay ? 1 : -1;
            const hingeGroup = new THREE.Group();
            hingeGroup.position.set(isCornerDoorBay ? (mx + dw / 2) : (mx - dw / 2), doorY, frontZ + 0.025 * ppf3D);
            hingeGroup.rotation.y = hingeDir * openInit * (Math.PI * 0.48);

            const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(dw, curDoorH, doorT), shutterMat);
            doorMesh.position.set(isCornerDoorBay ? (-dw / 2) : (dw / 2), 0, 0);
            const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.04 * ppf3D, Math.min(curDoorH * 0.35, 0.55 * ppf3D), 0.05 * ppf3D), handleMat);
            doorHandle.position.set(isCornerDoorBay ? (-dw * 0.85) : (dw * 0.85), curDoorH * 0.2, doorT / 2 + 0.02 * ppf3D);
            hingeGroup.add(doorMesh, doorHandle);
            runGroup.add(hingeGroup);

            // Compute world XZ center for proximity auto-open in Walkthrough
            const lxRoot = isArmB ? (frontZ) : (runOffsetX + mx);
            const lzRoot = isArmB ? (runOffsetZ - mx) : (runOffsetZ + frontZ);
            const worldX = x1 + lxRoot * Math.cos(angle) - lzRoot * Math.sin(angle);
            const worldZ = z1 + lxRoot * Math.sin(angle) + lzRoot * Math.cos(angle);
            interactiveCabinets.push({
                asset,
                hingeGroup,
                hingeDir,
                drawerGroup,
                baseDrawerZ: 0,
                depth,
                worldX,
                worldZ,
                baseY: cabBaseY,
                openProgress: openInit
            });
        }
    };

    // Arm A (Main Countertop + Cabinetry)
    const topA = new THREE.Mesh(new THREE.BoxGeometry(length, slabHeight, slabWidth), topMat);
    topA.position.set(length / 2, renderY, slabWidth / 2);
    root.add(topA);

    if (isL && lArmLen > slabWidth + 0.2) {
        // Hollow L-Corner Carcass at [0..slabWidth, 0..slabWidth] with 2-Tier Corner Carousel (Indian modular corner)
        const cabH = renderY - slabHeight / 2;
        const plinthH = 0.28 * ppf3D;
        const bodyH = cabH - plinthH;
        const panelT = 0.05 * ppf3D;
        const carDepth = slabWidth * 0.92;
        const cPlinth = new THREE.Mesh(new THREE.BoxGeometry(slabWidth * 0.92, plinthH, slabWidth * 0.92), plinthMat);
        cPlinth.position.set(slabWidth / 2, plinthH / 2, slabWidth / 2);
        const cBot = new THREE.Mesh(new THREE.BoxGeometry(carDepth, panelT, carDepth), bodyMat);
        cBot.position.set(carDepth / 2, plinthH + panelT / 2, carDepth / 2);
        const cTop = new THREE.Mesh(new THREE.BoxGeometry(carDepth, panelT, carDepth), bodyMat);
        cTop.position.set(carDepth / 2, plinthH + bodyH - panelT / 2, carDepth / 2);
        const cBackZ = new THREE.Mesh(new THREE.BoxGeometry(carDepth, bodyH, panelT), bodyMat);
        cBackZ.position.set(carDepth / 2, plinthH + bodyH / 2, panelT / 2);
        const cBackX = new THREE.Mesh(new THREE.BoxGeometry(panelT, bodyH, carDepth), bodyMat);
        cBackX.position.set(panelT / 2, plinthH + bodyH / 2, carDepth / 2);
        root.add(cPlinth, cBot, cTop, cBackZ, cBackX);

        // 2-Tier Rotating Corner Carousel / Lazy Susan inside the corner
        const carouselPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * ppf3D, 0.04 * ppf3D, bodyH - panelT * 2, 12), handleMat);
        carouselPole.position.set(carDepth * 0.55, plinthH + bodyH / 2, carDepth * 0.55);
        root.add(carouselPole);
        [0.24, 0.62].forEach(tierFrac => {
            const tray = new THREE.Mesh(new THREE.CylinderGeometry(carDepth * 0.36, carDepth * 0.36, 0.04 * ppf3D, 20), handleMat);
            tray.position.set(carDepth * 0.55, plinthH + bodyH * tierFrac, carDepth * 0.55);
            const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * ppf3D, 0.2 * ppf3D, 0.28 * ppf3D, 14), ceramicMat);
            pot.position.set(carDepth * 0.45, plinthH + bodyH * tierFrac + 0.16 * ppf3D, carDepth * 0.52);
            root.add(tray, pot);
        });

        // Clean L-Corner Filler Stile & Arm B Blind Corner Panel so drawers/doors never collide at the corner
        const cornerClear = Math.min(lArmLen - slabWidth, 0.95 * ppf3D);
        const doorT = 0.06 * ppf3D;
        const frontOff = carDepth + doorT / 2;

        // Corner L-post stile at (carDepth, carDepth)
        const cornerStile = new THREE.Mesh(new THREE.BoxGeometry(doorT * 1.4, bodyH, doorT * 1.4), shutterMat);
        cornerStile.position.set(frontOff, plinthH + bodyH / 2, frontOff);
        root.add(cornerStile);

        // Arm A doors start cleanly after the corner stile (slabWidth -> length) with right-hinged corner door
        if (length > slabWidth + 0.3) {
            const armAGroup = new THREE.Group();
            armAGroup.position.set(slabWidth, 0, 0);
            const sinkLXA = (sinkPos3D !== null && sinkArm !== 'armB') ? (sinkPos3D - slabWidth) : null;
            buildCabinetRun(armAGroup, length - slabWidth, slabWidth, slabWidth, 0, false, { cornerBayFirst: true, sinkLocalX: sinkLXA });
            root.add(armAGroup);
        }

        // Arm B (Non-overlapping L-Shape Wing: blind corner filler at corner, openable drawers/doors after cornerClear)
        const wingLen = lArmLen - slabWidth;
        const topB = new THREE.Mesh(new THREE.BoxGeometry(slabWidth, slabHeight, wingLen), topMat);
        topB.position.set(slabWidth / 2, renderY, slabWidth + wingLen / 2);
        root.add(topB);

        if (cornerClear > 0.1) {
            const bBlindPlinth = new THREE.Mesh(new THREE.BoxGeometry(slabWidth * 0.86, plinthH, cornerClear), plinthMat);
            bBlindPlinth.position.set(slabWidth * 0.46, plinthH / 2, slabWidth + cornerClear / 2);
            const bBlindBody = new THREE.Mesh(new THREE.BoxGeometry(carDepth, bodyH, cornerClear), bodyMat);
            bBlindBody.position.set(carDepth / 2, plinthH + bodyH / 2, slabWidth + cornerClear / 2);
            const bBlindPanel = new THREE.Mesh(new THREE.BoxGeometry(doorT, bodyH - 0.04 * ppf3D, cornerClear - 0.02 * ppf3D), shutterMat);
            bBlindPanel.position.set(frontOff, plinthH + bodyH / 2, slabWidth + cornerClear / 2);
            root.add(bBlindPlinth, bBlindBody, bBlindPanel);
        }

        const openWingLen = wingLen - cornerClear;
        if (openWingLen > 0.4) {
            const armBGroup = new THREE.Group();
            armBGroup.position.set(0, 0, lArmLen);
            armBGroup.rotation.y = Math.PI / 2;
            const sinkLXB = (sinkPos3D !== null && sinkArm === 'armB') ? (lArmLen - sinkPos3D) : null;
            buildCabinetRun(armBGroup, openWingLen, slabWidth, 0, lArmLen, true, { sinkLocalX: sinkLXB });
            root.add(armBGroup);
        }
    } else {
        const sinkLXMain = (sinkPos3D !== null) ? sinkPos3D : null;
        buildCabinetRun(root, length, slabWidth, 0, 0, false, { sinkLocalX: sinkLXMain });
    }

    // 3D Integrated Deep Stainless Steel Sink + Drainboard + Gooseneck Faucet
    const add3DSink = (sx, sz, rotated, sinkObj) => {
        const sGrp = new THREE.Group();
        sGrp.position.set(sx, renderY + slabHeight / 2, sz);
        const extraRot = -((sinkObj && sinkObj.rotation) || 0) * Math.PI / 180;
        sGrp.rotation.y = (rotated ? -Math.PI / 2 : 0) + extraRot;
        const sc = (sinkObj && sinkObj._scaleMult) || 1.0;
        sGrp.scale.set(sc, 1, sc);
        const sCol = (sinkObj && sinkObj.customColor) ? sinkObj.customColor : 0xd1d5db;
        const sRough = (sinkObj && sinkObj.customRoughness !== undefined) ? sinkObj.customRoughness : 0.2;
        const sMetal = (sinkObj && sinkObj.customMetalness !== undefined) ? sinkObj.customMetalness : 0.9;
        const steelMat = new THREE.MeshStandardMaterial({ color: sCol, roughness: sRough, metalness: sMetal });
        const basinMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.82 });
        const darkDrainMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.6 });

        const sw = 2.0 * ppf3D, sd = 1.45 * ppf3D, rimH = 0.045 * ppf3D;
        const bowlW = 1.25 * ppf3D, bowlD = 1.12 * ppf3D, bowlX = -0.24 * ppf3D;
        // Raised outer perimeter deck + grooved side drainboard
        const deck = new THREE.Mesh(new THREE.BoxGeometry(sw, rimH * 0.6, sd), steelMat);
        deck.position.y = rimH * 0.3;
        const backLip = new THREE.Mesh(new THREE.BoxGeometry(sw, rimH * 1.4, 0.14 * ppf3D), steelMat);
        backLip.position.set(0, rimH * 0.7, -sd * 0.5 + 0.07 * ppf3D);
        // Deep visual basin recess (stepped dark steel bowl + strainer)
        const basinOuter = new THREE.Mesh(new THREE.BoxGeometry(bowlW, rimH * 0.9, bowlD), steelMat);
        basinOuter.position.set(bowlX, rimH * 0.5, 0.04 * ppf3D);
        const basinInner = new THREE.Mesh(new THREE.BoxGeometry(bowlW - 0.12 * ppf3D, rimH * 0.98, bowlD - 0.12 * ppf3D), basinMat);
        basinInner.position.set(bowlX, rimH * 0.54, 0.04 * ppf3D);
        const drainRing = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * ppf3D, 0.11 * ppf3D, 0.02 * ppf3D, 16), steelMat);
        drainRing.position.set(bowlX, rimH * 1.05, 0.04 * ppf3D);
        const drainHole = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * ppf3D, 0.06 * ppf3D, 0.025 * ppf3D, 14), darkDrainMat);
        drainHole.position.set(bowlX, rimH * 1.06, 0.04 * ppf3D);
        sGrp.add(deck, backLip, basinOuter, basinInner, drainRing, drainHole);

        // Drainboard ribs on right side of sink
        for (let r = 0; r < 5; r++) {
            const rib = new THREE.Mesh(new THREE.BoxGeometry(0.45 * ppf3D, 0.015 * ppf3D, 0.03 * ppf3D), steelMat);
            rib.position.set(0.62 * ppf3D, rimH * 0.72, -0.36 * ppf3D + r * 0.18 * ppf3D);
            sGrp.add(rib);
        }

        // Gooseneck Chrome Mixer Tap + Lever
        const tapBase = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * ppf3D, 0.075 * ppf3D, 0.08 * ppf3D, 16), steelMat);
        tapBase.position.set(bowlX, rimH + 0.04 * ppf3D, -sd * 0.42);
        const tapStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * ppf3D, 0.04 * ppf3D, 0.55 * ppf3D, 14), steelMat);
        tapStem.position.set(bowlX, rimH + 0.34 * ppf3D, -sd * 0.42);
        const tapArch = new THREE.Mesh(new THREE.TorusGeometry(0.18 * ppf3D, 0.032 * ppf3D, 10, 18, Math.PI), steelMat);
        tapArch.rotation.y = Math.PI / 2;
        tapArch.position.set(bowlX, rimH + 0.61 * ppf3D, -sd * 0.42 + 0.18 * ppf3D);
        const tapNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * ppf3D, 0.038 * ppf3D, 0.12 * ppf3D, 12), steelMat);
        tapNozzle.position.set(bowlX, rimH + 0.56 * ppf3D, -sd * 0.42 + 0.36 * ppf3D);
        const tapLever = new THREE.Mesh(new THREE.BoxGeometry(0.16 * ppf3D, 0.03 * ppf3D, 0.03 * ppf3D), steelMat);
        tapLever.position.set(bowlX + 0.09 * ppf3D, rimH + 0.14 * ppf3D, -sd * 0.42);
        sGrp.add(tapBase, tapStem, tapArch, tapNozzle, tapLever);

        root.add(sGrp);
        return sGrp;
    };

    // 3D Integrated 4-Burner Tempered Glass Gas Hob with Cast-Iron Trivets & Brass Burners
    const add3DHob = (hx, hz, rotated, hobObj) => {
        const hGrp = new THREE.Group();
        hGrp.position.set(hx, renderY + slabHeight / 2, hz);
        const extraRot = -((hobObj && hobObj.rotation) || 0) * Math.PI / 180;
        hGrp.rotation.y = (rotated ? -Math.PI / 2 : 0) + extraRot;
        const sc = (hobObj && hobObj._scaleMult) || 1.0;
        hGrp.scale.set(sc, 1, sc);
        const hCol = (hobObj && hobObj.customColor) ? hobObj.customColor : 0x090d16;
        const hRough = (hobObj && hobObj.customRoughness !== undefined) ? hobObj.customRoughness : 0.08;
        const hMetal = (hobObj && hobObj.customMetalness !== undefined) ? hobObj.customMetalness : 0.2;
        const glassMat = new THREE.MeshPhysicalMaterial({ color: hCol, roughness: hRough, metalness: hMetal, clearcoat: 1.0 });
        const trimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 });
        const grateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.45 });
        const brassBurnerMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.85 });
        const knobMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 });

        const bezel = new THREE.Mesh(new THREE.BoxGeometry(2.08 * ppf3D, 0.035 * ppf3D, 1.56 * ppf3D), trimMat);
        bezel.position.y = 0.0175 * ppf3D;
        const plate = new THREE.Mesh(new THREE.BoxGeometry(1.98 * ppf3D, 0.05 * ppf3D, 1.46 * ppf3D), glassMat);
        plate.position.y = 0.028 * ppf3D;
        hGrp.add(bezel, plate);

        [
            [-0.5 * ppf3D, -0.34 * ppf3D, 0.22],
            [0.5 * ppf3D, -0.34 * ppf3D, 0.17],
            [-0.5 * ppf3D, 0.28 * ppf3D, 0.18],
            [0.5 * ppf3D, 0.28 * ppf3D, 0.24]
        ].forEach(([bx, bz, br]) => {
            const brassRing = new THREE.Mesh(new THREE.CylinderGeometry(br * ppf3D, br * 1.08 * ppf3D, 0.035 * ppf3D, 18), brassBurnerMat);
            brassRing.position.set(bx, 0.065 * ppf3D, bz);
            const cap = new THREE.Mesh(new THREE.CylinderGeometry(br * 0.72 * ppf3D, br * 0.78 * ppf3D, 0.02 * ppf3D, 16), grateMat);
            cap.position.set(bx, 0.088 * ppf3D, bz);
            // Cast-iron pan-support trivet ring + 2 crossed grate bars
            const trivetRing = new THREE.Mesh(new THREE.TorusGeometry((br + 0.08) * ppf3D, 0.018 * ppf3D, 8, 20), grateMat);
            trivetRing.rotation.x = Math.PI / 2;
            trivetRing.position.set(bx, 0.085 * ppf3D, bz);
            const bar1 = new THREE.Mesh(new THREE.BoxGeometry((br * 2.5) * ppf3D, 0.022 * ppf3D, 0.032 * ppf3D), grateMat);
            bar1.position.set(bx, 0.095 * ppf3D, bz);
            const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.032 * ppf3D, 0.022 * ppf3D, (br * 2.5) * ppf3D), grateMat);
            bar2.position.set(bx, 0.095 * ppf3D, bz);
            hGrp.add(brassRing, cap, trivetRing, bar1, bar2);
        });

        [-0.6, -0.2, 0.2, 0.6].forEach(kx => {
            const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.065 * ppf3D, 0.07 * ppf3D, 0.02 * ppf3D, 14), trimMat);
            collar.position.set(kx * ppf3D, 0.06 * ppf3D, 0.61 * ppf3D);
            const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * ppf3D, 0.05 * ppf3D, 0.045 * ppf3D, 14), knobMat);
            knob.position.set(kx * ppf3D, 0.082 * ppf3D, 0.61 * ppf3D);
            hGrp.add(collar, knob);
        });
        root.add(hGrp);
        return hGrp;
    };

    let sinkGrp = null;
    if (asset && asset.sink) {
        const p3 = asset.sink.posPx * scaleRatio;
        const off3 = (asset.sink.offsetPx || 0) * scaleRatio;
        if (asset.sink.arm === 'armB' && isL) sinkGrp = add3DSink(slabWidth / 2 + off3, p3, true, asset.sink);
        else sinkGrp = add3DSink(p3, slabWidth / 2 + off3, false, asset.sink);
    } else if (!asset && length >= 4.5 * ppf3D) {
        sinkGrp = add3DSink(1.7 * ppf3D, slabWidth / 2, false, null);
    }

    let hobGrp = null;
    if (asset && asset.hob) {
        asset.hob._kind = 'hob';
        Object.defineProperty(asset.hob, '_parentSlab', { value: asset, configurable: true, writable: true, enumerable: false });
        clampKitchenApplianceToSlab(asset, 'hob', asset.hob);
        const p3 = asset.hob.posPx * scaleRatio;
        const off3 = (asset.hob.offsetPx || 0) * scaleRatio;
        if (asset.hob.arm === 'armB' && isL) hobGrp = add3DHob(slabWidth / 2 + off3, p3, true, asset.hob);
        else hobGrp = add3DHob(p3, slabWidth / 2 + off3, false, asset.hob);
    } else if (!asset && length >= 5.0 * ppf3D) {
        hobGrp = add3DHob(length - 1.7 * ppf3D, slabWidth / 2, false, null);
    }

    // Upper Wall Cabinets + Optional Chimney Hood (when asset.hasUpperCabinets is enabled)
    if (asset && asset.hasUpperCabinets) {
        const upDepth = 1.15 * ppf3D;
        const upH = Math.max(1.5, Math.min(4.0, parseFloat(asset.upperCabHeightFt) || 2.5)) * ppf3D;
        const upMountY = Math.max(4.0, Math.min(7.0, parseFloat(asset.upperCabMountFt) || 5.0)) * ppf3D;
        const upStyle = asset.upperCabStyle || 'solid';
        const showHood = asset.hasChimneyHood !== false;
        const glassDoorMat = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45, roughness: 0.15, metalness: 0.1 });
        const upDoorMat = (upStyle === 'frosted_glass') ? glassDoorMat : shutterMat;
        const panelT = 0.045 * ppf3D;
        const doorT = 0.05 * ppf3D;
        const openInit = asset.cabinetsOpen ? 1.0 : 0.0;

        const buildUpperRun = (runGrp, runLen, runOffX, runOffZ, isArmB, hobLocalX) => {
            if (runLen < 0.6 * ppf3D) return;
            const segments = [];
            if (showHood && hobLocalX !== null && hobLocalX >= 0 && hobLocalX <= runLen) {
                const hoodW = Math.min(runLen, 2.4 * ppf3D);
                const hStart = Math.max(0, Math.min(runLen - hoodW, hobLocalX - hoodW / 2));
                const hEnd = hStart + hoodW;
                if (hStart > 0.6 * ppf3D) segments.push({ s: 0, e: hStart, isHood: false });
                segments.push({ s: hStart, e: hEnd, isHood: true });
                if (runLen - hEnd > 0.6 * ppf3D) segments.push({ s: hEnd, e: runLen, isHood: false });
            } else {
                segments.push({ s: 0, e: runLen, isHood: false });
            }

            segments.forEach(seg => {
                const segW = seg.e - seg.s;
                const midX = (seg.s + seg.e) / 2;
                if (seg.isHood) {
                    // Stainless Chimney Range Hood over Gas Hob
                    const canopy = new THREE.Mesh(new THREE.BoxGeometry(segW * 0.92, 0.25 * ppf3D, upDepth * 1.25), handleMat);
                    canopy.position.set(midX, upMountY + 0.12 * ppf3D, upDepth * 0.62);
                    const flue = new THREE.Mesh(new THREE.BoxGeometry(0.85 * ppf3D, upH + 1.4 * ppf3D, 0.75 * ppf3D), handleMat);
                    flue.position.set(midX, upMountY + (upH + 1.4 * ppf3D) / 2 + 0.2 * ppf3D, 0.42 * ppf3D);
                    runGrp.add(canopy, flue);
                    return;
                }

                // Hollow Upper Carcass (Top, Bottom, Back)
                const bot = new THREE.Mesh(new THREE.BoxGeometry(segW, panelT, upDepth), bodyMat);
                bot.position.set(midX, upMountY + panelT / 2, upDepth / 2);
                const top = new THREE.Mesh(new THREE.BoxGeometry(segW, panelT, upDepth), bodyMat);
                top.position.set(midX, upMountY + upH - panelT / 2, upDepth / 2);
                const back = new THREE.Mesh(new THREE.BoxGeometry(segW, upH, panelT), bodyMat);
                back.position.set(midX, upMountY + upH / 2, panelT / 2);
                runGrp.add(bot, top, back);

                const bays = Math.max(1, Math.round(segW / (1.8 * ppf3D)));
                const bw = segW / bays;
                for (let b = 0; b <= bays; b++) {
                    const div = new THREE.Mesh(new THREE.BoxGeometry(panelT, upH, upDepth), bodyMat);
                    div.position.set(seg.s + b * bw, upMountY + upH / 2, upDepth / 2);
                    runGrp.add(div);
                }
                for (let b = 0; b < bays; b++) {
                    const bx = seg.s + (b + 0.5) * bw;
                    const innerW = bw - panelT * 1.2;
                    // Inner shelf + bowls/jars
                    const shelf = new THREE.Mesh(new THREE.BoxGeometry(innerW, panelT * 0.7, upDepth * 0.85), bodyMat);
                    shelf.position.set(bx, upMountY + upH * 0.48, upDepth * 0.48);
                    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ppf3D, 0.12 * ppf3D, 0.22 * ppf3D, 12), ceramicMat);
                    cup.position.set(bx - innerW * 0.18, upMountY + upH * 0.48 + 0.14 * ppf3D, upDepth * 0.5);
                    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * ppf3D, 0.13 * ppf3D, 0.34 * ppf3D, 12), jarAccentMat);
                    jar.position.set(bx + innerW * 0.18, upMountY + panelT + 0.17 * ppf3D, upDepth * 0.5);
                    runGrp.add(shelf, cup, jar);

                    const dw = bw - 0.04 * ppf3D;
                    const dh = upH - 0.06 * ppf3D;
                    const hingeDir = (b % 2 === 0) ? -1 : 1;
                    const hGrp = new THREE.Group();
                    hGrp.position.set(hingeDir < 0 ? (bx - dw / 2) : (bx + dw / 2), upMountY + upH / 2, upDepth + doorT * 0.6);
                    hGrp.rotation.y = hingeDir * openInit * (Math.PI * 0.46);
                    const dMesh = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, doorT), upDoorMat);
                    dMesh.position.set(hingeDir < 0 ? dw / 2 : -dw / 2, 0, 0);
                    const dHandle = new THREE.Mesh(new THREE.BoxGeometry(0.035 * ppf3D, 0.32 * ppf3D, 0.04 * ppf3D), handleMat);
                    dHandle.position.set(hingeDir < 0 ? dw * 0.85 : -dw * 0.85, -dh * 0.25, doorT / 2 + 0.02 * ppf3D);
                    hGrp.add(dMesh, dHandle);
                    runGrp.add(hGrp);

                    const lxR = isArmB ? upDepth : (runOffX + bx);
                    const lzR = isArmB ? (runOffZ - bx) : (runOffZ + upDepth);
                    interactiveCabinets.push({
                        asset,
                        hingeGroup: hGrp,
                        hingeDir,
                        drawerGroup: null,
                        baseDrawerZ: 0,
                        depth: upDepth,
                        worldX: x1 + lxR * Math.cos(angle) - lzR * Math.sin(angle),
                        worldZ: z1 + lxR * Math.sin(angle) + lzR * Math.cos(angle),
                        baseY: cabBaseY,
                        openProgress: openInit
                    });
                }
            });
        };

        const hobPos3D = (asset.hob) ? asset.hob.posPx * scaleRatio : null;
        const hobArm = (asset.hob && asset.hob.arm) ? asset.hob.arm : 'main';
        buildUpperRun(root, length, 0, 0, false, (hobArm !== 'armB') ? hobPos3D : null);
        if (isL && lArmLen > upDepth + 0.5 * ppf3D) {
            const upArmB = new THREE.Group();
            upArmB.position.set(0, 0, lArmLen);
            upArmB.rotation.y = Math.PI / 2;
            const wingL = lArmLen - upDepth;
            buildUpperRun(upArmB, wingL, 0, lArmLen, true, (hobArm === 'armB' && hobPos3D !== null) ? (lArmLen - hobPos3D) : null);
            root.add(upArmB);
        }
    }

    root.traverse(n => {
        if (n.isMesh) {
            n.castShadow = true;
            n.receiveShadow = true;
        }
        if (asset) n.userData = { item: asset, floor: floor, type: 'asset_slab' };
    });

    if (sinkGrp && asset && asset.sink) {
        sinkGrp.traverse(n => {
            n.userData = { item: asset.sink, parentSlab: asset, floor: floor, type: 'slab_sink' };
        });
    }
    if (hobGrp && asset && asset.hob) {
        hobGrp.traverse(n => {
            n.userData = { item: asset.hob, parentSlab: asset, floor: floor, type: 'slab_hob' };
        });
    }
    parentGroup.add(root);
}

function create3DLift(asset, parentGroup, ppf3D, scale, floor, shaftHeight) {
    if (!asset || !Number.isFinite(asset.x) || !Number.isFinite(asset.y)) return;
    const w = (asset.widthFt || 5.5) * ppf3D;
    const d = (asset.depthFt || 5.5) * ppf3D;
    const h = Math.max(7 * ppf3D, shaftHeight || 11.75 * ppf3D);
    const rotRad = -((asset.rotation || 0) * Math.PI) / 180;

    const liftGroup = new THREE.Group();
    liftGroup.position.set(asset.x * scale, 0, asset.y * scale);
    liftGroup.rotation.y = rotRad;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 });
    const ssMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.32 });
    const cabinWallMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.45, metalness: 0.1 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25 });
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.2 });

    const tag = (m) => {
        m.castShadow = true;
        m.receiveShadow = true;
        m.userData = { isEditable: true, item: asset, floor: floor, type: 'asset_lift' };
        return m;
    };

    const colS = 0.22 * ppf3D;
    [[-w / 2 + colS / 2, -d / 2 + colS / 2], [w / 2 - colS / 2, -d / 2 + colS / 2], [-w / 2 + colS / 2, d / 2 - colS / 2], [w / 2 - colS / 2, d / 2 - colS / 2]].forEach(([cx, cz]) => {
        const col = tag(new THREE.Mesh(new THREE.BoxGeometry(colS, h, colS), frameMat));
        col.position.set(cx, h / 2, cz);
        liftGroup.add(col);
    });

    const backGlass = tag(new THREE.Mesh(new THREE.BoxGeometry(w - colS * 2, h - 0.3 * ppf3D, 0.06 * ppf3D), glassMat));
    backGlass.position.set(0, h / 2, -d / 2 + 0.05 * ppf3D);
    const leftGlass = tag(new THREE.Mesh(new THREE.BoxGeometry(0.06 * ppf3D, h - 0.3 * ppf3D, d - colS * 2), glassMat));
    leftGlass.position.set(-w / 2 + 0.05 * ppf3D, h / 2, 0);
    const rightGlass = leftGlass.clone();
    rightGlass.position.x = w / 2 - 0.05 * ppf3D;
    liftGroup.add(backGlass, leftGlass, rightGlass);

    const cabFloor = tag(new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.14 * ppf3D, d * 0.86), floorMat));
    cabFloor.position.set(0, 0.07 * ppf3D, 0);
    const cabBack = tag(new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 7.2 * ppf3D, 0.12 * ppf3D), cabinWallMat));
    cabBack.position.set(0, 3.6 * ppf3D, -d * 0.38);
    const rail = tag(new THREE.Mesh(new THREE.CylinderGeometry(0.04 * ppf3D, 0.04 * ppf3D, w * 0.7, 12), ssMat));
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 3.0 * ppf3D, -d * 0.32);
    const cabCeiling = tag(new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.18 * ppf3D, d * 0.86), frameMat));
    cabCeiling.position.set(0, 7.3 * ppf3D, 0);
    liftGroup.add(cabFloor, cabBack, rail, cabCeiling);

    const doorH = 7.0 * ppf3D;
    const doorW = w * 0.34;
    const doorZ = d / 2 - 0.06 * ppf3D;
    const baseY = (parentGroup && parentGroup.position) ? parentGroup.position.y : 0;
    [-1, 1].forEach((side, dIdx) => {
        const closedX = side * (doorW * 0.51);
        const openX = side * (doorW * 1.32);
        const doorLeaf = tag(new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.08 * ppf3D), ssMat));
        doorLeaf.position.set(closedX, doorH / 2, doorZ);
        doorLeaf.name = `InteractiveDoorPivot_lift_${dIdx}_${Math.round(asset.x)}`;
        liftGroup.add(doorLeaf);
        interactiveDoors.push({
            id: `lift_door_${dIdx}_${Math.round(asset.x)}_${Math.round(asset.y)}`,
            hingeGroup: doorLeaf,
            doorPanel: doorLeaf,
            isSliding: true,
            slidingPanel: doorLeaf,
            closedX: closedX,
            openX: openX,
            currentSlideX: closedX,
            targetSlideX: closedX,
            baseAngle: 0,
            currentAngle: 0,
            targetAngle: 0,
            isOpen: false,
            centerX: asset.x * scale,
            centerZ: asset.y * scale + Math.cos(rotRad) * (d * 0.5),
            baseY: baseY,
            doorHeight: doorH,
            subType: 'glass_sliding',
            box: null,
            _removedWallEntry: null
        });
    });
    const header = tag(new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, Math.max(0.2 * ppf3D, h - doorH), 0.16 * ppf3D), frameMat));
    header.position.set(0, doorH + Math.max(0.2 * ppf3D, h - doorH) / 2, d / 2 - 0.08 * ppf3D);
    const floorLed = tag(new THREE.Mesh(new THREE.BoxGeometry(0.45 * ppf3D, 0.22 * ppf3D, 0.04 * ppf3D), ledMat));
    floorLed.position.set(0, doorH + 0.35 * ppf3D, d / 2 + 0.01 * ppf3D);
    const callPanel = tag(new THREE.Mesh(new THREE.BoxGeometry(0.22 * ppf3D, 0.55 * ppf3D, 0.06 * ppf3D), ssMat));
    callPanel.position.set(w / 2 - colS * 0.5, 3.8 * ppf3D, d / 2 + 0.02 * ppf3D);
    const cabLight = new THREE.PointLight(0xfff7ed, 0.35, 8 * ppf3D, 1.5);
    cabLight.position.set(0, 6.9 * ppf3D, 0);
    liftGroup.add(header, floorLed, callPanel, cabLight);

    parentGroup.add(liftGroup);
}

function create3DPillar(asset, parentGroup, ppf3D, scale, floor, wallHeight) {
    if (!asset || !Number.isFinite(asset.x) || !Number.isFinite(asset.y)) return;
    const isQuad = (asset.subType !== 'circle');
    const cx = asset.x * scale;
    const cz = asset.y * scale;
    const cy = wallHeight / 2;
    const rotRad = - ((asset.rotation || 0) * Math.PI) / 180;

    let pillarGeo;
    if (isQuad) {
        const w3D = (asset.w || 1.0) * ppf3D;
        const d3D = (asset.d || 2.0) * ppf3D;
        pillarGeo = createRoundedBoxGeo(w3D, wallHeight, d3D, 0.04 * ppf3D, 3);
    } else {
        const r3D = (asset.radius || 0.75) * ppf3D;
        pillarGeo = new THREE.CylinderGeometry(r3D, r3D, wallHeight, 36);
    }

    const pillarMat = new THREE.MeshStandardMaterial({
        color: asset.customColor ? new THREE.Color(asset.customColor) : 0x64748b, // Architectural slate concrete or custom color
        roughness: 0.65,
        metalness: 0.08
    });

    const mesh = new THREE.Mesh(pillarGeo, pillarMat);
    mesh.position.set(cx, cy, cz);
    mesh.rotation.y = rotRad;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    mesh.userData = {
        isEditable: true,
        item: asset,
        floor: floor,
        type: 'asset_pillar',
        label: isQuad ? `Structural Pillar (${asset.w || 1}x${asset.d || 2}')` : `Circular Column (ø${asset.diameter || 1.5}')`
    };

    parentGroup.add(mesh);
}

function create3DStaircase(asset, parentGroup, ppf3D, scale, floor, baseSlabFt = 0) {
    if (!asset) return;
    const rawX = asset.x !== undefined ? asset.x : ((asset.x1 !== undefined && asset.x2 !== undefined) ? (asset.x1 + asset.x2) / 2 : NaN);
    const rawZ = asset.y !== undefined ? asset.y : ((asset.y1 !== undefined && asset.y2 !== undefined) ? (asset.y1 + asset.y2) / 2 : NaN);
    if (!Number.isFinite(rawX) || !Number.isFinite(rawZ)) return;

    const layout = asset.layout || 'u_shape';
    const numSteps = asset.numSteps || 20;
    const fwFt = asset.flightWidthFt || 3.0;
    const fw = fwFt * ppf3D;
    const treadIn = asset.treadIn || 10;
    const treadFt = treadIn / 12;
    const splitLanding = !!asset.splitLanding;
    const landingSteps = splitLanding ? 2 : 1;
    const slabOffset3D = Math.max(0, Number(baseSlabFt) || 0) * ppf3D;
    const fWallFt = (floor && Number(floor.wallHeightFt) > 0) ? Number(floor.wallHeightFt) : (Number(state.wallHeightFt) || 11);
    const fSlabFt = (floor && Number(floor.roofThicknessFt) > 0) ? Number(floor.roofThicknessFt) : 0.75;
    const totalHeight = Math.max(3.0 * ppf3D, (fWallFt + fSlabFt) * ppf3D - slabOffset3D); // Starts on Base Slab top & reaches upper floor surface
    const riserHeight = totalHeight / numSteps;

    const stairGroup = new THREE.Group();
    const cx = rawX * scale;
    const cz = rawZ * scale;
    stairGroup.position.set(cx, slabOffset3D, cz);
    stairGroup.rotation.y = -((asset.rotation || 0) * Math.PI) / 180;
    if (asset.flip) {
        stairGroup.scale.x = -1;
    }

    // High quality architectural materials (per-part editable via asset.stairMaterials)
    const sm = asset.stairMaterials || {};
    const resolveStairPartMat = (partKey, defColor, defRough, defMetal) => {
        const cfg = sm[partKey];
        if (cfg && cfg.materialId && typeof getThreeMaterial === 'function') {
            const m = getThreeMaterial(cfg.materialId, 4, 2, cfg);
            if (m) { m.side = THREE.DoubleSide; return m; }
        }
        return new THREE.MeshStandardMaterial({
            color: (cfg && cfg.color) ? cfg.color : defColor,
            roughness: (cfg && cfg.roughness !== undefined) ? parseFloat(cfg.roughness) : defRough,
            metalness: (cfg && cfg.metalness !== undefined) ? parseFloat(cfg.metalness) : defMetal,
            side: THREE.DoubleSide
        });
    };
    const treadMat = resolveStairPartMat('tread', 0xa16207, 0.4, 0.1);
    const riserMat = resolveStairPartMat('riser', 0x334155, 0.7, 0.05);
    const railMat = resolveStairPartMat('rail', 0x1e293b, 0.3, 0.8);
    const landingMat = resolveStairPartMat('landing', 0xb45309, 0.5, 0.08);

    const treadNosing = 0.08 * ppf3D;
    const treadThickness = 0.15 * ppf3D;
    const stairRotRad = ((asset.rotation || 0) * Math.PI) / 180;
    const stairBaseY = (parentGroup && parentGroup.position) ? parentGroup.position.y : 0;

    function registerStairBoxCollision(lx1, lz1, lx2, lz2, thickness, topLocalY) {
        // Stair step collision boxes disabled so player can step onto and ascend/descend stairs freely
        return;
    }

    function addStep(x, y, z, width, treadDepth, frontDir = 1, customRise = riserHeight) {
        const stepGroup = new THREE.Group();
        const riserH = Math.max(0.05, customRise - treadThickness);
        // Solid full-depth step body under the tread so no hollow rectangular gaps appear
        const riserGeo = new THREE.BoxGeometry(width, riserH, treadDepth);
        const riserMesh = new THREE.Mesh(riserGeo, riserMat);
        riserMesh.position.set(0, riserH / 2, 0);
        riserMesh.castShadow = true;
        riserMesh.receiveShadow = true;
        stepGroup.add(riserMesh);

        // Tread (flush sides, clean front-only nosing, zero back overhang)
        const treadGeo = new THREE.BoxGeometry(width, treadThickness, treadDepth + treadNosing);
        const treadMesh = new THREE.Mesh(treadGeo, treadMat);
        treadMesh.position.set(0, customRise - treadThickness / 2, frontDir * (treadNosing * 0.5));
        treadMesh.castShadow = true;
        treadMesh.receiveShadow = true;
        stepGroup.add(treadMesh);

        stepGroup.position.set(x, y, z);
        stepGroup.userData = { item: asset, floor: floor, type: 'asset_stair' };
        riserMesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
        treadMesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
        stairGroup.add(stepGroup);

        registerStairBoxCollision(x - width / 2, z, x + width / 2, z, treadDepth, y + customRise);
    }

    // Continuous sloped waist slab (soffit) connecting a flight from start to end without fragmented blocks
    function addSlopedWaistSlabZ(cx, y1, z1, y2, z2, width, frontDir, treadD, riseH, startsAtFloor = false) {
        const soffitDrop = riseH * 1.25;
        const shape = new THREE.Shape();
        if (startsAtFloor) {
            const zFoot = z1 - frontDir * Math.min(treadD * 0.85, Math.abs(z2 - z1) * 0.5);
            shape.moveTo(z1, y1);
            shape.lineTo(z2, y2 - treadThickness);
            shape.lineTo(z2, y2 - soffitDrop);
            shape.lineTo(zFoot, y1);
        } else {
            shape.moveTo(z1, y1);
            shape.lineTo(z2, y2 - treadThickness);
            shape.lineTo(z2, y2 - soffitDrop);
            shape.lineTo(z1, y1 - soffitDrop);
        }
        shape.closePath();

        const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
        geo.translate(0, 0, -width / 2);
        geo.rotateY(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, riserMat);
        mesh.position.set(cx, 0, 0);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
        stairGroup.add(mesh);
    }

    function addSlopedWaistSlabX(cz, y1, x1, y2, x2, width, riseH) {
        const soffitDrop = riseH * 1.25;
        const shape = new THREE.Shape();
        shape.moveTo(x1, y1);
        shape.lineTo(x2, y2 - treadThickness);
        shape.lineTo(x2, y2 - soffitDrop);
        shape.lineTo(x1, y1 - soffitDrop);
        shape.closePath();

        const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
        geo.translate(0, 0, -width / 2);
        const mesh = new THREE.Mesh(geo, riserMat);
        mesh.position.set(0, 0, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
        stairGroup.add(mesh);
    }

    if (layout === 'u_shape') {
        const wellGapFt = 0.5;
        const wellGap = wellGapFt * ppf3D;
        const totalW = fw * 2 + wellGap;
        const treadsPerFlight = Math.max(1, Math.floor((numSteps - landingSteps) / 2));
        const treadDepth = treadFt * ppf3D;
        const flightRun = treadsPerFlight * treadDepth;
        const landingDepth = 3.0 * ppf3D;
        const totalL = landingDepth + flightRun;

        const leftX = -totalW / 2;
        const topZ = -totalL / 2;
        const flightFrontZ = topZ + landingDepth + flightRun;
        const f1CenterX = leftX + fw / 2;
        const f2CenterX = leftX + fw + wellGap + fw / 2;
        const landingZ = topZ + landingDepth / 2;
        const landingElevation = treadsPerFlight * riserHeight;

        if (splitLanding) {
            const halfW = totalW * 0.5;
            const lMesh1 = new THREE.Mesh(new THREE.BoxGeometry(halfW, riserHeight * 1.2, landingDepth), landingMat);
            lMesh1.position.set(-halfW * 0.5, landingElevation - (riserHeight * 0.6), landingZ);
            lMesh1.castShadow = true; lMesh1.receiveShadow = true;
            lMesh1.userData = { item: asset, floor: floor, type: 'asset_stair' };
            const lMesh2 = new THREE.Mesh(new THREE.BoxGeometry(halfW, riserHeight * 1.2, landingDepth), landingMat);
            lMesh2.position.set(halfW * 0.5, landingElevation + riserHeight - (riserHeight * 0.6), landingZ);
            lMesh2.castShadow = true; lMesh2.receiveShadow = true;
            lMesh2.userData = { item: asset, floor: floor, type: 'asset_stair' };
            stairGroup.add(lMesh1, lMesh2);
        } else {
            const landingGeo = new THREE.BoxGeometry(totalW, riserHeight * 1.2, landingDepth);
            const landingMesh = new THREE.Mesh(landingGeo, landingMat);
            landingMesh.position.set(0, landingElevation - (riserHeight * 0.6), landingZ);
            landingMesh.castShadow = true;
            landingMesh.receiveShadow = true;
            landingMesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
            stairGroup.add(landingMesh);
        }
        registerStairBoxCollision(-totalW / 2, landingZ, totalW / 2, landingZ, landingDepth, landingElevation);

        for (let i = 0; i < treadsPerFlight; i++) {
            const sz = flightFrontZ - (i * treadDepth + treadDepth / 2);
            const sy = i * riserHeight;
            addStep(f1CenterX, sy, sz, fw, treadDepth);
        }
        addSlopedWaistSlabZ(f1CenterX, 0, flightFrontZ, landingElevation, topZ + landingDepth, fw, 1, treadDepth, riserHeight, true);

        const f2Steps = Math.max(1, numSteps - landingSteps - treadsPerFlight);
        const f2TreadDepth = flightRun / f2Steps;
        const f2BaseY = landingElevation + (landingSteps - 1) * riserHeight;
        for (let i = 0; i < f2Steps; i++) {
            const sz = topZ + landingDepth + (i * f2TreadDepth + f2TreadDepth / 2);
            const sy = f2BaseY + (i * riserHeight);
            addStep(f2CenterX, sy, sz, fw, f2TreadDepth, -1, riserHeight);
        }
        addSlopedWaistSlabZ(f2CenterX, f2BaseY, topZ + landingDepth, f2BaseY + f2Steps * riserHeight, flightFrontZ, fw, -1, f2TreadDepth, riserHeight, false);

    } else if (layout === 'u_lift') {
        // 3-Sided Wrap-Around Staircase with Central Lift (4-5 Rear Steps + 2 Corner Landings, Lift Door faces +X lobby)
        const hasCenterLift = (asset.hasCenterLift !== false);
        const centerWFt = Math.max(1.0, Math.min(12.0, Number(asset.centerWidthFt !== undefined ? asset.centerWidthFt : 5.5) || 5.5));
        const centerDFt = Math.max(3.0, Math.min(10.0, Number(asset.centerDepthFt !== undefined ? asset.centerDepthFt : 5.5) || 5.5));
        const rearSteps = Math.max(2, Math.min(10, parseInt(asset.rearSteps !== undefined ? asset.rearSteps : 5, 10) || 5));
        const remSteps = Math.max(2, numSteps - rearSteps - landingSteps * 2);
        const f1Steps = Math.max(1, Math.ceil(remSteps / 2));
        const f3Steps = Math.max(1, remSteps - f1Steps);

        const treadDepth = treadFt * ppf3D;
        const centerW = centerWFt * ppf3D;
        const centerD = centerDFt * ppf3D;
        const sideRun = Math.max(centerW, Math.max(f1Steps, f3Steps) * treadDepth);
        const rearRun = Math.max(centerD, rearSteps * treadDepth);
        const totalW = fw + sideRun;
        const totalL = fw * 2 + rearRun;

        const leftX = -totalW / 2;
        const rightX = totalW / 2;
        const topZ = -totalL / 2;
        const bottomZ = totalL / 2;

        const addStepX = (x, y, z, treadD, width, frontDir = 1, customRise = riserHeight) => {
            const sg = new THREE.Group();
            const rH = Math.max(0.05, customRise - treadThickness);
            const rM = new THREE.Mesh(new THREE.BoxGeometry(treadD, rH, width), riserMat);
            rM.position.set(0, rH / 2, 0);
            rM.castShadow = true; rM.receiveShadow = true;
            const tM = new THREE.Mesh(new THREE.BoxGeometry(treadD + treadNosing, treadThickness, width), treadMat);
            tM.position.set(frontDir * (treadNosing * 0.5), customRise - treadThickness / 2, 0);
            tM.castShadow = true; tM.receiveShadow = true;
            sg.add(rM, tM);
            sg.position.set(x, y, z);
            sg.userData = { item: asset, floor: floor, type: 'asset_stair' };
            rM.userData = { item: asset, floor: floor, type: 'asset_stair' };
            tM.userData = { item: asset, floor: floor, type: 'asset_stair' };
            stairGroup.add(sg);
        };

        // 1. Flight 1 (Bottom: Right -> Left into Corner Landing 1, front faces +X)
        const f1Tread = sideRun / f1Steps;
        const f1CenterZ = bottomZ - fw / 2;
        for (let i = 0; i < f1Steps; i++) {
            const sx = rightX - (i * f1Tread + f1Tread / 2);
            const sy = i * riserHeight;
            addStepX(sx, sy, f1CenterZ, f1Tread, fw, 1, riserHeight);
        }
        const l1Elev = f1Steps * riserHeight;
        addSlopedWaistSlabX(f1CenterZ, 0, rightX, l1Elev, leftX + fw, fw, riserHeight);

        // 2. Corner Landing 1 (Bottom-Left, fw x fw)
        const l1Mesh = new THREE.Mesh(new THREE.BoxGeometry(fw, riserHeight * (splitLanding ? 2.0 : 1.2), fw), landingMat);
        l1Mesh.position.set(leftX + fw / 2, l1Elev - (splitLanding ? riserHeight * 0.1 : riserHeight * 0.6), bottomZ - fw / 2);
        l1Mesh.castShadow = true; l1Mesh.receiveShadow = true;
        l1Mesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
        stairGroup.add(l1Mesh);

        // 3. Rear Flight 2 (Back/Left: Bottom-Left -> Top-Left, rearSteps = 4-5)
        const rearTread = rearRun / rearSteps;
        const rearCenterX = leftX + fw / 2;
        const rearBaseY = l1Elev + (landingSteps - 1) * riserHeight;
        for (let i = 0; i < rearSteps; i++) {
            const sz = (bottomZ - fw) - (i * rearTread + rearTread / 2);
            const sy = rearBaseY + i * riserHeight;
            addStep(rearCenterX, sy, sz, fw, rearTread, 1, riserHeight);
        }
        const l2Elev = rearBaseY + rearSteps * riserHeight;
        addSlopedWaistSlabZ(rearCenterX, rearBaseY, bottomZ - fw, l2Elev, topZ + fw, fw, 1, rearTread, riserHeight, false);

        // 4. Corner Landing 2 (Top-Left, fw x fw)
        const l2Mesh = new THREE.Mesh(new THREE.BoxGeometry(fw, riserHeight * (splitLanding ? 2.0 : 1.2), fw), landingMat);
        l2Mesh.position.set(leftX + fw / 2, l2Elev - (splitLanding ? riserHeight * 0.1 : riserHeight * 0.6), topZ + fw / 2);
        l2Mesh.castShadow = true; l2Mesh.receiveShadow = true;
        l2Mesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
        stairGroup.add(l2Mesh);

        // 5. Flight 3 (Top: Left -> Right to Upper Floor, front faces -X)
        const f3Tread = sideRun / f3Steps;
        const f3CenterZ = topZ + fw / 2;
        const f3BaseY = l2Elev + (landingSteps - 1) * riserHeight;
        for (let i = 0; i < f3Steps; i++) {
            const sx = (leftX + fw) + (i * f3Tread + f3Tread / 2);
            const sy = f3BaseY + i * riserHeight;
            addStepX(sx, sy, f3CenterZ, f3Tread, fw, -1, riserHeight);
        }
        addSlopedWaistSlabX(f3CenterZ, f3BaseY, leftX + fw, f3BaseY + f3Steps * riserHeight, rightX, fw, riserHeight);

        // 6. Central Lift Shaft (doors facing +X lobby) or Open-Well Safety Guardrails
        const tagStair = (m) => {
            m.castShadow = true;
            m.receiveShadow = true;
            m.userData = { item: asset, floor: floor, type: 'asset_stair' };
            return m;
        };
        const liftCenterX = leftX + fw + centerW / 2;
        const liftCenterZ = topZ + fw + rearRun / 2;

        if (hasCenterLift) {
            const liftShaftGroup = new THREE.Group();
            liftShaftGroup.position.set(liftCenterX, 0, liftCenterZ);
            liftShaftGroup.rotation.y = Math.PI / 2; // Orient front sliding doors toward +X open lobby

            const lFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 });
            const lSsMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 });
            const lGlassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.32 });
            const lCabinMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.45, metalness: 0.1 });
            const lFloorMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25 });
            const lLedMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.2 });

            // Note: because liftShaftGroup is rotated 90 deg, local X spans centerD and local Z spans centerW
            const lw = Math.max(2.0 * ppf3D, centerD - 0.16 * ppf3D);
            const ld = Math.max(1.2 * ppf3D, centerW - 0.16 * ppf3D);
            const lh = totalHeight;
            const colS = Math.min(0.2 * ppf3D, lw * 0.1, ld * 0.1);

            [[-lw / 2 + colS / 2, -ld / 2 + colS / 2], [lw / 2 - colS / 2, -ld / 2 + colS / 2], [-lw / 2 + colS / 2, ld / 2 - colS / 2], [lw / 2 - colS / 2, ld / 2 - colS / 2]].forEach(([px, pz]) => {
                const col = tagStair(new THREE.Mesh(new THREE.BoxGeometry(colS, lh, colS), lFrameMat));
                col.position.set(px, lh / 2, pz);
                liftShaftGroup.add(col);
            });

            const backGlass = tagStair(new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, lw - colS * 2), lh - 0.2 * ppf3D, 0.05 * ppf3D), lGlassMat));
            backGlass.position.set(0, lh / 2, -ld / 2 + 0.04 * ppf3D);
            const leftGlass = tagStair(new THREE.Mesh(new THREE.BoxGeometry(0.05 * ppf3D, lh - 0.2 * ppf3D, Math.max(0.2, ld - colS * 2)), lGlassMat));
            leftGlass.position.set(-lw / 2 + 0.04 * ppf3D, lh / 2, 0);
            const rightGlass = leftGlass.clone();
            rightGlass.position.x = lw / 2 - 0.04 * ppf3D;
            liftShaftGroup.add(backGlass, leftGlass, rightGlass);

            const cabFloor = tagStair(new THREE.Mesh(new THREE.BoxGeometry(lw * 0.86, 0.12 * ppf3D, ld * 0.86), lFloorMat));
            cabFloor.position.set(0, 0.06 * ppf3D, 0);
            const cabH = Math.min(7.2 * ppf3D, lh - 0.8 * ppf3D);
            const cabBack = tagStair(new THREE.Mesh(new THREE.BoxGeometry(lw * 0.82, cabH, 0.1 * ppf3D), lCabinMat));
            cabBack.position.set(0, cabH / 2, -ld * 0.38);
            const cabRail = tagStair(new THREE.Mesh(new THREE.CylinderGeometry(0.035 * ppf3D, 0.035 * ppf3D, lw * 0.68, 12), lSsMat));
            cabRail.rotation.z = Math.PI / 2;
            cabRail.position.set(0, 3.0 * ppf3D, -ld * 0.32);
            const cabCeiling = tagStair(new THREE.Mesh(new THREE.BoxGeometry(lw * 0.86, 0.16 * ppf3D, ld * 0.86), lFrameMat));
            cabCeiling.position.set(0, cabH + 0.08 * ppf3D, 0);
            liftShaftGroup.add(cabFloor, cabBack, cabRail, cabCeiling);

            const doorH = Math.min(7.0 * ppf3D, lh - 0.6 * ppf3D);
            const doorW = lw * 0.34;
            const doorZ = ld / 2 - 0.05 * ppf3D;
            const liftBaseY = (parentGroup && parentGroup.position) ? parentGroup.position.y + slabOffset3D : slabOffset3D;
            [-1, 1].forEach((side, dIdx) => {
                const closedX = side * (doorW * 0.51);
                const openX = side * (doorW * 1.28);
                const doorLeaf = tagStair(new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.07 * ppf3D), lSsMat));
                doorLeaf.position.set(closedX, doorH / 2, doorZ);
                doorLeaf.name = `InteractiveDoorPivot_stairlift_${dIdx}_${Math.round(rawX)}`;
                liftShaftGroup.add(doorLeaf);
                interactiveDoors.push({
                    id: `stairlift_door_${dIdx}_${Math.round(rawX)}_${Math.round(rawZ)}`,
                    hingeGroup: doorLeaf,
                    doorPanel: doorLeaf,
                    isSliding: true,
                    slidingPanel: doorLeaf,
                    closedX: closedX,
                    openX: openX,
                    currentSlideX: closedX,
                    targetSlideX: closedX,
                    baseAngle: Math.PI / 2,
                    currentAngle: 0,
                    targetAngle: 0,
                    isOpen: false,
                    centerX: cx + liftCenterX + ld * 0.5,
                    centerZ: cz + liftCenterZ,
                    baseY: liftBaseY,
                    doorHeight: doorH,
                    subType: 'glass_sliding',
                    box: null,
                    _removedWallEntry: null
                });
            });

            const headerH = Math.max(0.2 * ppf3D, lh - doorH);
            const header = tagStair(new THREE.Mesh(new THREE.BoxGeometry(lw * 0.88, headerH, 0.14 * ppf3D), lFrameMat));
            header.position.set(0, doorH + headerH / 2, ld / 2 - 0.07 * ppf3D);
            const floorLed = tagStair(new THREE.Mesh(new THREE.BoxGeometry(Math.min(0.45 * ppf3D, lw * 0.3), 0.2 * ppf3D, 0.04 * ppf3D), lLedMat));
            floorLed.position.set(0, doorH + 0.32 * ppf3D, ld / 2 + 0.01 * ppf3D);
            const callPanel = tagStair(new THREE.Mesh(new THREE.BoxGeometry(0.18 * ppf3D, 0.5 * ppf3D, 0.05 * ppf3D), lSsMat));
            callPanel.position.set(lw / 2 - colS * 0.5, 3.8 * ppf3D, ld / 2 + 0.02 * ppf3D);
            liftShaftGroup.add(header, floorLed, callPanel);
            stairGroup.add(liftShaftGroup);
        } else {
            // Open central well: add safety guardrails along the 3 inner stair edges
            const railH = 3.0 * ppf3D;
            const postGeo = new THREE.BoxGeometry(0.1 * ppf3D, railH, 0.1 * ppf3D);
            const rearRail = tagStair(new THREE.Mesh(new THREE.BoxGeometry(0.1 * ppf3D, 0.12 * ppf3D, rearRun), railMat));
            rearRail.position.set(leftX + fw, (l1Elev + l2Elev) / 2 + railH, topZ + fw + rearRun / 2);
            const p1 = tagStair(new THREE.Mesh(postGeo, railMat));
            p1.position.set(leftX + fw, l1Elev + railH / 2, bottomZ - fw);
            const p2 = tagStair(new THREE.Mesh(postGeo, railMat));
            p2.position.set(leftX + fw, l2Elev + railH / 2, topZ + fw);
            stairGroup.add(rearRail, p1, p2);
        }

    } else if (layout === 'l_shape') {
        const f2Steps = asset.lArmSteps ? Math.max(1, Math.min(numSteps - landingSteps - 1, parseInt(asset.lArmSteps, 10))) : Math.max(1, Math.floor((numSteps - landingSteps) / 2));
        const f1Steps = Math.max(1, numSteps - landingSteps - f2Steps);
        const treadDepth = treadFt * ppf3D;
        const flight1Run = f1Steps * treadDepth;
        const flight2Run = f2Steps * treadDepth;
        const totalW = fw + flight2Run;
        const totalL = fw + flight1Run;

        const leftX = -totalW / 2;
        const topZ = -totalL / 2;
        const landingElevation = f1Steps * riserHeight;

        if (splitLanding) {
            const tri1 = new THREE.Shape();
            tri1.moveTo(0, 0); tri1.lineTo(fw, fw); tri1.lineTo(0, fw); tri1.closePath();
            const g1 = new THREE.ExtrudeGeometry(tri1, { depth: riserHeight * 1.1, bevelEnabled: false });
            g1.rotateX(Math.PI / 2);
            const m1 = new THREE.Mesh(g1, landingMat);
            m1.position.set(leftX, landingElevation + riserHeight * 0.1, topZ);
            m1.castShadow = true; m1.receiveShadow = true;
            m1.userData = { item: asset, floor: floor, type: 'asset_stair' };

            const tri2 = new THREE.Shape();
            tri2.moveTo(0, 0); tri2.lineTo(fw, 0); tri2.lineTo(fw, fw); tri2.closePath();
            const g2 = new THREE.ExtrudeGeometry(tri2, { depth: riserHeight * 1.1, bevelEnabled: false });
            g2.rotateX(Math.PI / 2);
            const m2 = new THREE.Mesh(g2, landingMat);
            m2.position.set(leftX, landingElevation + riserHeight * 1.1, topZ);
            m2.castShadow = true; m2.receiveShadow = true;
            m2.userData = { item: asset, floor: floor, type: 'asset_stair' };
            stairGroup.add(m1, m2);
        } else {
            const landingGeo = new THREE.BoxGeometry(fw, riserHeight * 1.2, fw);
            const landingMesh = new THREE.Mesh(landingGeo, landingMat);
            landingMesh.position.set(leftX + fw / 2, landingElevation - (riserHeight * 0.6), topZ + fw / 2);
            landingMesh.castShadow = true;
            landingMesh.receiveShadow = true;
            landingMesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
            stairGroup.add(landingMesh);
        }
        registerStairBoxCollision(leftX, topZ + fw / 2, leftX + fw, topZ + fw / 2, fw, landingElevation);

        for (let i = 0; i < f1Steps; i++) {
            const sz = topZ + totalL - (i * treadDepth + treadDepth / 2);
            const sy = i * riserHeight;
            addStep(leftX + fw / 2, sy, sz, fw, treadDepth);
        }
        addSlopedWaistSlabZ(leftX + fw / 2, 0, topZ + totalL, landingElevation, topZ + fw, fw, 1, treadDepth, riserHeight, true);

        const f2BaseY = landingElevation + (landingSteps - 1) * riserHeight;
        for (let i = 0; i < f2Steps; i++) {
            const sx = leftX + fw + (i * treadDepth + treadDepth / 2);
            const sy = f2BaseY + (i * riserHeight);
            const stepGroup = new THREE.Group();
            const riserH = Math.max(0.05, riserHeight - treadThickness);
            const riserGeo = new THREE.BoxGeometry(treadDepth, riserH, fw);
            const riserMesh = new THREE.Mesh(riserGeo, riserMat);
            riserMesh.position.set(0, riserH / 2, 0);
            riserMesh.castShadow = true;
            riserMesh.receiveShadow = true;
            stepGroup.add(riserMesh);

            const treadGeo = new THREE.BoxGeometry(treadDepth + treadNosing, treadThickness, fw);
            const treadMesh = new THREE.Mesh(treadGeo, treadMat);
            treadMesh.position.set(-treadNosing * 0.5, riserHeight - treadThickness / 2, 0);
            treadMesh.castShadow = true;
            treadMesh.receiveShadow = true;
            stepGroup.add(treadMesh);

            stepGroup.position.set(sx, sy, topZ + fw / 2);
            stepGroup.userData = { item: asset, floor: floor, type: 'asset_stair' };
            riserMesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
            treadMesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
            stairGroup.add(stepGroup);
            registerStairBoxCollision(sx, topZ, sx, topZ + fw, treadDepth, sy + riserHeight);
        }
        addSlopedWaistSlabX(topZ + fw / 2, f2BaseY, leftX + fw, f2BaseY + f2Steps * riserHeight, leftX + fw + flight2Run, fw, riserHeight);

    } else if (layout === 'dog_legged') {
        const totalW = fw * 2;
        const treadsPerFlight = Math.max(1, Math.floor((numSteps - landingSteps) / 2));
        const treadDepth = treadFt * ppf3D;
        const flightRun = treadsPerFlight * treadDepth;
        const landingDepth = 3.0 * ppf3D;
        const totalL = landingDepth + flightRun;

        const leftX = -totalW / 2;
        const topZ = -totalL / 2;
        const f1CenterX = leftX + fw / 2;
        const f2CenterX = leftX + fw + fw / 2;
        const landingZ = topZ + landingDepth / 2;
        const landingElevation = treadsPerFlight * riserHeight;

        if (splitLanding) {
            const halfW = totalW * 0.5;
            const lMesh1 = new THREE.Mesh(new THREE.BoxGeometry(halfW, riserHeight * 1.2, landingDepth), landingMat);
            lMesh1.position.set(-halfW * 0.5, landingElevation - (riserHeight * 0.6), landingZ);
            lMesh1.castShadow = true; lMesh1.receiveShadow = true;
            lMesh1.userData = { item: asset, floor: floor, type: 'asset_stair' };
            const lMesh2 = new THREE.Mesh(new THREE.BoxGeometry(halfW, riserHeight * 1.2, landingDepth), landingMat);
            lMesh2.position.set(halfW * 0.5, landingElevation + riserHeight - (riserHeight * 0.6), landingZ);
            lMesh2.castShadow = true; lMesh2.receiveShadow = true;
            lMesh2.userData = { item: asset, floor: floor, type: 'asset_stair' };
            stairGroup.add(lMesh1, lMesh2);
        } else {
            const landingGeo = new THREE.BoxGeometry(totalW, riserHeight * 1.2, landingDepth);
            const landingMesh = new THREE.Mesh(landingGeo, landingMat);
            landingMesh.position.set(0, landingElevation - (riserHeight * 0.6), landingZ);
            landingMesh.castShadow = true;
            landingMesh.receiveShadow = true;
            landingMesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
            stairGroup.add(landingMesh);
        }
        registerStairBoxCollision(-totalW / 2, landingZ, totalW / 2, landingZ, landingDepth, landingElevation);

        for (let i = 0; i < treadsPerFlight; i++) {
            const sz = topZ + totalL - (i * treadDepth + treadDepth / 2);
            const sy = i * riserHeight;
            addStep(f1CenterX, sy, sz, fw, treadDepth);
        }
        addSlopedWaistSlabZ(f1CenterX, 0, topZ + totalL, landingElevation, topZ + landingDepth, fw, 1, treadDepth, riserHeight, true);

        const f2StepsDog = Math.max(1, numSteps - landingSteps - treadsPerFlight);
        const f2TreadDog = flightRun / f2StepsDog;
        const f2BaseY = landingElevation + (landingSteps - 1) * riserHeight;
        for (let i = 0; i < f2StepsDog; i++) {
            const sz = topZ + landingDepth + (i * f2TreadDog + f2TreadDog / 2);
            const sy = f2BaseY + (i * riserHeight);
            addStep(f2CenterX, sy, sz, fw, f2TreadDog, -1, riserHeight);
        }
        addSlopedWaistSlabZ(f2CenterX, f2BaseY, topZ + landingDepth, f2BaseY + f2StepsDog * riserHeight, topZ + landingDepth + flightRun, fw, -1, f2TreadDog, riserHeight, false);

    } else if (layout === 'spiral') {
        const radius = fw;
        const poleRadius = 0.35 * ppf3D;

        // Central Support Column
        const poleGeo = new THREE.CylinderGeometry(poleRadius, poleRadius, totalHeight, 16);
        const poleMesh = new THREE.Mesh(poleGeo, railMat);
        poleMesh.position.set(0, totalHeight / 2, 0);
        poleMesh.castShadow = true;
        stairGroup.add(poleMesh);
        registerStairBoxCollision(0, 0, 0, 0, poleRadius * 2, totalHeight + 1.3 * ppf3D);

        const spiralSteps = Math.min(20, numSteps || 18);
        const angleStep = (Math.PI * 2 * 1.25) / spiralSteps;

        for (let i = 0; i < spiralSteps; i++) {
            const ang = i * angleStep;
            const sy = i * (totalHeight / spiralSteps);

            const stepW = radius - poleRadius;
            const stepGeo = new THREE.BoxGeometry(stepW, riserHeight * 0.9, 0.9 * ppf3D);
            stepGeo.translate(poleRadius + stepW / 2, 0, 0);

            const stepMesh = new THREE.Mesh(stepGeo, treadMat);
            stepMesh.position.set(0, sy + riserHeight / 2, 0);
            stepMesh.rotation.y = -ang;
            stepMesh.castShadow = true;
            stepMesh.receiveShadow = true;
            stepMesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
            stairGroup.add(stepMesh);

            const p1x = Math.cos(ang) * poleRadius;
            const p1z = Math.sin(ang) * poleRadius;
            const p2x = Math.cos(ang) * radius;
            const p2z = Math.sin(ang) * radius;
            registerStairBoxCollision(p1x, p1z, p2x, p2z, 0.9 * ppf3D, sy + riserHeight);
        }

    } else { // straight
        const treads = Math.max(1, numSteps - 1);
        const treadDepth = treadFt * ppf3D;
        const totalL = treads * treadDepth;
        const topZ = -totalL / 2;
        const straightRise = totalHeight / treads;

        for (let i = 0; i < treads; i++) {
            const sz = topZ + totalL - (i * treadDepth + treadDepth / 2);
            const sy = i * straightRise;
            addStep(0, sy, sz, fw, treadDepth, 1, straightRise);
        }
        addSlopedWaistSlabZ(0, 0, topZ + totalL, totalHeight, topZ, fw, 1, treadDepth, straightRise, true);
    }

    stairGroup.userData = { item: asset, floor: floor, type: 'asset_stair' };
    parentGroup.add(stairGroup);

    // Register staircase zone for multi-floor walkthrough climbing (starting at Base Slab top)
    const baseY = ((parentGroup && parentGroup.position) ? parentGroup.position.y : 0) + slabOffset3D;
    const floorIndex = (state.floors || []).indexOf(floor) >= 0 ? (state.floors || []).indexOf(floor) : Math.round(baseY / totalHeight);
    const treadsPerFlight = Math.max(1, Math.floor((numSteps - landingSteps) / 2));
    const treadDepth = treadFt * ppf3D;
    const flightRun = treadsPerFlight * treadDepth;
    const landingDepth = 3.0 * ppf3D;
    const wellGap = (layout === 'u_lift')
        ? Math.max(1.0, Math.min(12.0, Number(asset.centerWidthFt !== undefined ? asset.centerWidthFt : 5.5) || 5.5)) * ppf3D
        : 0.5 * ppf3D;
    const uLiftRearSteps = Math.max(2, Math.min(10, parseInt(asset.rearSteps !== undefined ? asset.rearSteps : 5, 10) || 5));
    const uLiftRemSteps = Math.max(2, numSteps - uLiftRearSteps - landingSteps * 2);
    const uLiftF1Steps = Math.max(1, Math.ceil(uLiftRemSteps / 2));
    const uLiftF3Steps = Math.max(1, uLiftRemSteps - uLiftF1Steps);
    const uLiftSideRun = Math.max(wellGap, Math.max(uLiftF1Steps, uLiftF3Steps) * treadDepth);
    const uLiftRearRun = Math.max(Math.max(3.0, Math.min(10.0, Number(asset.centerDepthFt !== undefined ? asset.centerDepthFt : 5.5) || 5.5)) * ppf3D, uLiftRearSteps * treadDepth);
    const zoneTotalW = (layout === 'u_lift') ? (fw + uLiftSideRun) : (fw * 2 + wellGap);
    const zoneTotalL = (layout === 'u_lift') ? (fw * 2 + uLiftRearRun) : (landingDepth + flightRun);

    staircaseZones.push({
        floorIndex: floorIndex,
        baseY: baseY,
        totalHeight: totalHeight,
        layout: layout,
        cx: cx,
        cz: cz,
        rotDeg: asset.rotation || 0,
        flip: !!asset.flip,
        numSteps: numSteps,
        landingSteps: landingSteps,
        f1Steps: uLiftF1Steps,
        rearSteps: uLiftRearSteps,
        f3Steps: uLiftF3Steps,
        flightWidth: fw,
        treadDepth: treadDepth,
        treadsPerFlight: treadsPerFlight,
        flightRun: flightRun,
        landingDepth: landingDepth,
        wellGap: wellGap,
        totalW: zoneTotalW,
        totalL: zoneTotalL,
        asset: asset,
        floor: floor
    });

    return totalHeight;
}

function create3DStair(x1, z1, x2, z2, startY, ppf3D, isBase = false, parentGroup = houseGroup, asset = null, floor = null) {
    if (!Number.isFinite(x1) || !Number.isFinite(z1) || !Number.isFinite(x2) || !Number.isFinite(z2)) return startY;
    const length = Math.hypot(x2 - x1, z2 - z1);
    if (!Number.isFinite(length) || length < 0.1) return startY;

    const angle = Math.atan2(z2 - z1, x2 - x1);
    const stairWidth = 3 * ppf3D;
    const stepRise = (7 / 12) * ppf3D;
    const targetTread = (10 / 12) * ppf3D;
    const numSteps = Math.max(1, Math.round(length / targetTread));
    const actualTread = length / numSteps;

    const stairGroup = new THREE.Group();
    if (asset) stairGroup.userData = { item: asset, floor: floor, type: 'asset_stair' };
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });

    for (let i = 0; i < numSteps; i++) {
        const stepX = x1 + Math.cos(angle) * (i * actualTread + actualTread / 2);
        const stepZ = z1 + Math.sin(angle) * (i * actualTread + actualTread / 2);
        const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(actualTread, stepRise * 2, stairWidth), stepMat);
        stepMesh.position.set(stepX, startY + (i * stepRise), stepZ);
        stepMesh.rotation.y = -angle;
        stepMesh.castShadow = true;
        stepMesh.receiveShadow = true;
        if (asset) stepMesh.userData = { item: asset, floor: floor, type: 'asset_stair' };
        stairGroup.add(stepMesh);
    }
    parentGroup.add(stairGroup);

    const totalStairHeight = numSteps * stepRise;
    const baseY = (parentGroup && parentGroup.position) ? parentGroup.position.y : startY;
    if (!isBase) {
        const fIdx = (state.floors && floor) ? Math.max(0, state.floors.indexOf(floor)) : (state.currentFloorIndex || 0);
        staircaseZones.push({
            floorIndex: fIdx,
            baseY: baseY,
            totalHeight: totalStairHeight,
            layout: 'line',
            x1: x1, z1: z1,
            x2: x2, z2: z2,
            flightWidth: stairWidth,
            asset: asset,
            floor: floor
        });
    }
    return startY + totalStairHeight;
}

// ============================================================================
// Procedural MEP 3D Engine (Electrical, Plumbing & Sanitary)
// ============================================================================
function create3DMEPAsset(asset, parentGroup, ppf3D, scale, floor, wallHeight, totalRoofY = 0) {
    const cx = asset.x * scale;
    const cz = asset.y * scale;
    const rotRad = -((asset.rotation || 0) * Math.PI) / 180;
    const group = new THREE.Group();
    group.position.set(cx, 0, cz);
    group.rotation.y = rotRad;

    const attachUserData = (mesh) => {
        mesh.userData = {
            isEditable: true,
            item: asset,
            floor: floor,
            type: asset.type
        };
        mesh.castShadow = true;
        mesh.receiveShadow = true;
    };

    if (asset.type === 'mep_ceiling_fan') {
        // Ceiling mounted: hangs down from ceiling
        const fanGroup = new THREE.Group();
        fanGroup.position.y = wallHeight;

        // 1. Ceiling Canopy
        const canopyGeo = new THREE.CylinderGeometry(0.12 * ppf3D, 0.22 * ppf3D, 0.15 * ppf3D, 32);
        const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 });
        const canopy = new THREE.Mesh(canopyGeo, darkMetalMat);
        canopy.position.y = -0.075 * ppf3D;
        attachUserData(canopy);
        fanGroup.add(canopy);

        // 2. Downrod
        const rodGeo = new THREE.CylinderGeometry(0.04 * ppf3D, 0.04 * ppf3D, 0.55 * ppf3D, 24);
        const rod = new THREE.Mesh(rodGeo, darkMetalMat);
        rod.position.y = -0.38 * ppf3D;
        attachUserData(rod);
        fanGroup.add(rod);

        // 3. Rotating Fan Hub & 3-Blade Assembly (Animated in 3D)
        const rotorGroup = new THREE.Group();
        rotorGroup.position.y = -0.72 * ppf3D;

        // Central Motor Body
        const motorGeo = new THREE.CylinderGeometry(0.42 * ppf3D, 0.46 * ppf3D, 0.22 * ppf3D, 36);
        const motor = new THREE.Mesh(motorGeo, darkMetalMat);
        attachUserData(motor);
        rotorGroup.add(motor);

        // Center Gold / Brass Trim Accent Ring
        const ringGeo = new THREE.CylinderGeometry(0.47 * ppf3D, 0.47 * ppf3D, 0.04 * ppf3D, 36);
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.2, metalness: 0.85 });
        const ring = new THREE.Mesh(ringGeo, goldMat);
        attachUserData(ring);
        rotorGroup.add(ring);

        // Bottom Under-Dome / Finial
        const domeGeo = new THREE.SphereGeometry(0.16 * ppf3D, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2);
        const dome = new THREE.Mesh(domeGeo, goldMat);
        dome.position.y = -0.11 * ppf3D;
        dome.rotation.x = Math.PI;
        attachUserData(dome);
        rotorGroup.add(dome);

        // Three Tapered Aerodynamic Fan Blades with Shanks (120 deg apart)
        const bladeMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.35 });
        const shankMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.25, metalness: 0.8 });
        const bladeShape = new THREE.Shape();
        bladeShape.moveTo(-0.12 * ppf3D, 0);
        bladeShape.lineTo(0.12 * ppf3D, 0);
        bladeShape.lineTo(0.21 * ppf3D, 1.85 * ppf3D);
        bladeShape.quadraticCurveTo(0, 2.02 * ppf3D, -0.21 * ppf3D, 1.85 * ppf3D);
        bladeShape.closePath();
        const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.025 * ppf3D, bevelEnabled: true, bevelThickness: 0.008 * ppf3D, bevelSize: 0.008 * ppf3D, bevelSegments: 2 });
        bladeGeo.rotateX(Math.PI / 2);

        for (let i = 0; i < 3; i++) {
            const angle = (i * 2 * Math.PI) / 3;
            const bladeArm = new THREE.Group();
            bladeArm.rotation.y = angle;

            const shank = new THREE.Mesh(new THREE.BoxGeometry(0.18 * ppf3D, 0.04 * ppf3D, 0.34 * ppf3D), shankMat);
            shank.position.set(0, 0.01 * ppf3D, 0.44 * ppf3D);
            attachUserData(shank);
            bladeArm.add(shank);

            const blade = new THREE.Mesh(bladeGeo, bladeMat);
            blade.position.set(0, 0.02 * ppf3D, 0.42 * ppf3D);
            blade.rotation.z = 0.14; // Aerodynamic pitch angle
            attachUserData(blade);
            bladeArm.add(blade);
            rotorGroup.add(bladeArm);
        }

        fanGroup.add(rotorGroup);
        animatedFanRotors.push(rotorGroup);

        group.add(fanGroup);

    } else if (asset.type === 'mep_wall_ac') {
        // High Wall Mounted Split AC Unit (Sculpted Fascia + Louver + Trim)
        const acGroup = new THREE.Group();
        acGroup.position.y = wallHeight - 1.8 * ppf3D;

        const acW = 3.2 * ppf3D;
        const acH = 1.05 * ppf3D;
        const acD = 0.82 * ppf3D;

        const acMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.06 });
        const acBody = new THREE.Mesh(createRoundedBoxGeo(acW, acH, acD, 0.12 * ppf3D, 3), acMat);
        attachUserData(acBody);
        acGroup.add(acBody);

        // Brushed Silver Accent Trim Strip
        const silverMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.75 });
        const trimStrip = new THREE.Mesh(new THREE.BoxGeometry(acW * 0.96, 0.05 * ppf3D, 0.03 * ppf3D), silverMat);
        trimStrip.position.set(0, -acH * 0.14, acD * 0.5);
        attachUserData(trimStrip);
        acGroup.add(trimStrip);

        // Dark Recessed Air Outlet Channel & Angled Swing Louver
        const cavityMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
        const cavity = new THREE.Mesh(new THREE.BoxGeometry(acW * 0.88, 0.18 * ppf3D, 0.08 * ppf3D), cavityMat);
        cavity.position.set(0, -acH * 0.36, acD * 0.47);
        attachUserData(cavity);
        acGroup.add(cavity);

        const louvreMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 });
        const louvre = new THREE.Mesh(new THREE.BoxGeometry(acW * 0.88, 0.03 * ppf3D, 0.16 * ppf3D), louvreMat);
        louvre.position.set(0, -acH * 0.42, acD * 0.53);
        louvre.rotation.x = 0.45;
        attachUserData(louvre);
        acGroup.add(louvre);

        // Top Air Intake Slats
        const topVentMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 });
        const topVent = new THREE.Mesh(new THREE.BoxGeometry(acW * 0.86, 0.03 * ppf3D, acD * 0.55), topVentMat);
        topVent.position.set(0, acH * 0.5, -acD * 0.05);
        attachUserData(topVent);
        acGroup.add(topVent);

        // Glowing Digital Temperature Display Strip
        const ledMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x38bdf8, emissiveIntensity: 1.0, roughness: 0.1 });
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.28 * ppf3D, 0.11 * ppf3D, 0.02 * ppf3D), ledMat);
        led.position.set(acW * 0.32, 0.05 * ppf3D, acD * 0.51);
        attachUserData(led);
        acGroup.add(led);

        group.add(acGroup);

    } else if (asset.type === 'mep_switchboard') {
        // Wall Mounted Modular Switchboard at 4 ft (Switches + 3-Pin Socket + Fan Regulator)
        const sbGroup = new THREE.Group();
        sbGroup.position.y = 4.0 * ppf3D;

        const sbW = 1.05 * ppf3D;
        const sbH = 0.72 * ppf3D;
        const sbD = 0.08 * ppf3D;

        const plateMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.1 });
        const plate = new THREE.Mesh(createRoundedBoxGeo(sbW, sbH, sbD, 0.04 * ppf3D, 2), plateMat);
        attachUserData(plate);
        sbGroup.add(plate);

        const bezelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.4 });
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(sbW * 0.88, sbH * 0.8, 0.02 * ppf3D), bezelMat);
        bezel.position.z = sbD * 0.51;
        attachUserData(bezel);
        sbGroup.add(bezel);

        const swMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
        for (let i = 0; i < 4; i++) {
            const sw = new THREE.Mesh(new THREE.BoxGeometry(0.11 * ppf3D, 0.22 * ppf3D, 0.04 * ppf3D), swMat);
            sw.position.set((-0.34 + i * 0.14) * ppf3D, 0.04 * ppf3D, sbD * 0.62);
            sw.rotation.x = (i % 2 === 0) ? 0.15 : -0.15;
            attachUserData(sw);
            sbGroup.add(sw);
        }

        // Fan Regulator Knob
        const knobMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.5 });
        const regKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * ppf3D, 0.09 * ppf3D, 0.06 * ppf3D, 16), knobMat);
        regKnob.rotation.x = Math.PI / 2;
        regKnob.position.set(0.28 * ppf3D, 0.02 * ppf3D, sbD * 0.65);
        attachUserData(regKnob);
        sbGroup.add(regKnob);

        const redLedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 1.0 });
        const redLed = new THREE.Mesh(new THREE.SphereGeometry(0.025 * ppf3D, 10, 8), redLedMat);
        redLed.position.set(0.36 * ppf3D, 0.22 * ppf3D, sbD * 0.62);
        attachUserData(redLed);
        sbGroup.add(redLed);

        group.add(sbGroup);

    } else if (asset.type === 'mep_light_ceiling') {
        // Ceiling Light Variants anchored cleanly beneath the roof slab soffit
        const lightGroup = new THREE.Group();
        const fWallFt = (floor && Number(floor.wallHeightFt) > 0) ? Number(floor.wallHeightFt) : (Number(state.wallHeightFt) || 11);
        const ceilingY = Math.max(wallHeight || 0, fWallFt * ppf3D);
        lightGroup.position.y = ceilingY - 0.08 * ppf3D;

        const isOn = asset.lightOn !== false;
        const lColor = asset.lightColor || '#ffedd5';
        const lInt = asset.lightIntensity !== undefined ? parseFloat(asset.lightIntensity) : 0.75;
        const lRange = asset.lightRange !== undefined ? parseFloat(asset.lightRange) : 45;
        const lStyle = asset.subType || 'recessed_spot';

        const trimMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.85 });
        const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.8 });
        const lensMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: new THREE.Color(lColor),
            emissiveIntensity: isOn ? Math.min(1.6, 0.4 + lInt * 0.55) : 0.0,
            roughness: 0.1
        });

        let lightDropY = -0.45 * ppf3D;
        if (lStyle === 'flush_dome') {
            const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85 * ppf3D, 0.9 * ppf3D, 0.08 * ppf3D, 32), trimMat);
            const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75 * ppf3D, 28, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lensMat);
            dome.position.y = -0.02 * ppf3D;
            attachUserData(base); attachUserData(dome);
            lightGroup.add(base, dome);
            lightDropY = -0.75 * ppf3D;
        } else if (lStyle === 'pendant_drop') {
            const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * ppf3D, 0.32 * ppf3D, 0.08 * ppf3D, 20), darkMetalMat);
            const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * ppf3D, 0.03 * ppf3D, 1.5 * ppf3D, 12), darkMetalMat);
            rod.position.y = -0.75 * ppf3D;
            const shade = new THREE.Mesh(new THREE.ConeGeometry(0.65 * ppf3D, 0.55 * ppf3D, 28, 1, true), darkMetalMat);
            shade.position.y = -1.6 * ppf3D;
            const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2 * ppf3D, 16, 12), lensMat);
            bulb.position.y = -1.72 * ppf3D;
            attachUserData(canopy); attachUserData(rod); attachUserData(shade); attachUserData(bulb);
            lightGroup.add(canopy, rod, shade, bulb);
            lightDropY = -2.0 * ppf3D;
        } else if (lStyle === 'chandelier') {
            const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.35 * ppf3D, 0.4 * ppf3D, 0.08 * ppf3D, 24), trimMat);
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * ppf3D, 0.05 * ppf3D, 1.3 * ppf3D, 14), trimMat);
            stem.position.y = -0.65 * ppf3D;
            const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15 * ppf3D, 0.045 * ppf3D, 12, 36), trimMat);
            ring.rotation.x = Math.PI / 2;
            ring.position.y = -1.3 * ppf3D;
            attachUserData(canopy); attachUserData(stem); attachUserData(ring);
            lightGroup.add(canopy, stem, ring);
            for (let b = 0; b < 6; b++) {
                const ang = (b * Math.PI * 2) / 6;
                const bx = Math.cos(ang) * 1.15 * ppf3D;
                const bz = Math.sin(ang) * 1.15 * ppf3D;
                const globe = new THREE.Mesh(new THREE.SphereGeometry(0.18 * ppf3D, 14, 12), lensMat);
                globe.position.set(bx, -1.18 * ppf3D, bz);
                attachUserData(globe);
                lightGroup.add(globe);
            }
            lightDropY = -1.65 * ppf3D;
        } else if (lStyle === 'linear_cove') {
            const housing = new THREE.Mesh(new THREE.BoxGeometry(3.2 * ppf3D, 0.1 * ppf3D, 0.35 * ppf3D), darkMetalMat);
            const bar = new THREE.Mesh(new THREE.BoxGeometry(3.0 * ppf3D, 0.06 * ppf3D, 0.26 * ppf3D), lensMat);
            bar.position.y = -0.05 * ppf3D;
            attachUserData(housing); attachUserData(bar);
            lightGroup.add(housing, bar);
            lightDropY = -0.45 * ppf3D;
        } else {
            // Default: recessed_spot
            const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.6 * ppf3D, 0.72 * ppf3D, 0.12 * ppf3D, 36), trimMat);
            const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.52 * ppf3D, 0.52 * ppf3D, 0.06 * ppf3D, 36), lensMat);
            lens.position.y = -0.04 * ppf3D;
            attachUserData(trim); attachUserData(lens);
            lightGroup.add(trim, lens);
        }

        const pLight = new THREE.PointLight(new THREE.Color(lColor || '#ffebd2'), isOn ? Math.max(0.85, lInt) : 0, Math.max(22, lRange) * ppf3D, 1.4);
        pLight.position.y = lightDropY;
        pLight.castShadow = false;
        lightGroup.add(pLight);
        if (typeof interiorLights !== 'undefined' && Array.isArray(interiorLights)) {
            interiorLights.push(pLight);
        }

        group.add(lightGroup);

    } else if (asset.type === 'mep_mcb_box') {
        // Wall Mounted Distribution Board (MCB Box) at 5 ft
        const mcbGroup = new THREE.Group();
        mcbGroup.position.y = 5.0 * ppf3D;

        const bW = 1.25 * ppf3D;
        const bH = 1.6 * ppf3D;
        const bD = 0.28 * ppf3D;

        // Metal Enclosure Box
        const boxMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.5 });
        const boxGeo = new THREE.BoxGeometry(bW, bH, bD);
        const enclosure = new THREE.Mesh(boxGeo, boxMat);
        attachUserData(enclosure);
        mcbGroup.add(enclosure);

        // Smoked Acrylic Door View Window
        const winMat = new THREE.MeshStandardMaterial({
            color: 0x1e293b,
            roughness: 0.1,
            metalness: 0.2,
            transparent: true,
            opacity: 0.85
        });
        const winGeo = new THREE.BoxGeometry(bW * 0.8, bH * 0.6, 0.02 * ppf3D);
        const windowPane = new THREE.Mesh(winGeo, winMat);
        windowPane.position.set(0, 0.15 * ppf3D, bD * 0.51);
        attachUserData(windowPane);
        mcbGroup.add(windowPane);

        // MCB Switches Row (Red & Black Breakers)
        for (let i = 0; i < 6; i++) {
            const isMain = (i < 2);
            const swMat = new THREE.MeshStandardMaterial({
                color: isMain ? 0xdc2626 : 0x1e293b,
                roughness: 0.3
            });
            const mcbSwGeo = new THREE.BoxGeometry(0.1 * ppf3D, 0.22 * ppf3D, 0.08 * ppf3D);
            const mcbSw = new THREE.Mesh(mcbSwGeo, swMat);
            const sx = (-0.35 + i * 0.14) * ppf3D;
            mcbSw.position.set(sx, 0.15 * ppf3D, bD * 0.52);
            attachUserData(mcbSw);
            mcbGroup.add(mcbSw);
        }

        // Danger Warning Emblem Yellow Badge
        const badgeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
        const badgeGeo = new THREE.BoxGeometry(0.25 * ppf3D, 0.15 * ppf3D, 0.02 * ppf3D);
        const badge = new THREE.Mesh(badgeGeo, badgeMat);
        badge.position.set(0, -bH * 0.32, bD * 0.51);
        attachUserData(badge);
        mcbGroup.add(badge);

        group.add(mcbGroup);

    } else if (asset.type === 'mep_wc') {
        // High-Detail Vitreous China Western Toilet (Lathe Bowl + Seat Ring + Dual-Flush Cistern)
        const wcGroup = new THREE.Group();

        const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.12, metalness: 0.06 });
        const innerBowlMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.1, metalness: 0.05 });
        const seatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.04 });
        const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.1, metalness: 0.95 });

        // Contoured Lathe Pedestal & Bowl
        const bowlPts = [
            new THREE.Vector2(0.01, 0),
            new THREE.Vector2(0.46 * ppf3D, 0),
            new THREE.Vector2(0.44 * ppf3D, 0.35 * ppf3D),
            new THREE.Vector2(0.36 * ppf3D, 0.65 * ppf3D),
            new THREE.Vector2(0.56 * ppf3D, 1.05 * ppf3D),
            new THREE.Vector2(0.62 * ppf3D, 1.28 * ppf3D),
            new THREE.Vector2(0.48 * ppf3D, 1.28 * ppf3D),
            new THREE.Vector2(0.42 * ppf3D, 0.92 * ppf3D),
            new THREE.Vector2(0.18 * ppf3D, 0.72 * ppf3D),
            new THREE.Vector2(0.01, 0.72 * ppf3D)
        ];
        const bowlGeo = new THREE.LatheGeometry(bowlPts, 28);
        bowlGeo.scale(0.92, 1.0, 1.15);
        const bowl = new THREE.Mesh(bowlGeo, ceramicMat);
        bowl.position.set(0, 0, 0.25 * ppf3D);
        attachUserData(bowl);
        wcGroup.add(bowl);

        // Water Trap Pool Inside Bowl
        const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(0.32 * ppf3D, 20), innerBowlMat);
        waterDisc.rotation.x = -Math.PI / 2;
        waterDisc.position.set(0, 0.85 * ppf3D, 0.25 * ppf3D);
        attachUserData(waterDisc);
        wcGroup.add(waterDisc);

        // Sculpted Torus Seat Ring + Chrome Hinges
        const seatRing = new THREE.Mesh(new THREE.TorusGeometry(0.49 * ppf3D, 0.075 * ppf3D, 12, 28), seatMat);
        seatRing.rotation.x = Math.PI / 2;
        seatRing.scale.set(0.92, 1.15, 0.65);
        seatRing.position.set(0, 1.32 * ppf3D, 0.25 * ppf3D);
        attachUserData(seatRing);
        wcGroup.add(seatRing);

        // Rounded Cistern Water Tank & Lid
        const tank = new THREE.Mesh(createRoundedBoxGeo(1.32 * ppf3D, 1.45 * ppf3D, 0.56 * ppf3D, 0.08 * ppf3D, 3), ceramicMat);
        tank.position.set(0, 1.52 * ppf3D, -0.45 * ppf3D);
        attachUserData(tank);
        wcGroup.add(tank);

        const lid = new THREE.Mesh(createRoundedBoxGeo(1.38 * ppf3D, 0.1 * ppf3D, 0.62 * ppf3D, 0.04 * ppf3D, 2), ceramicMat);
        lid.position.set(0, 2.28 * ppf3D, -0.45 * ppf3D);
        attachUserData(lid);
        wcGroup.add(lid);

        const flushBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * ppf3D, 0.12 * ppf3D, 0.05 * ppf3D, 18), chromeMat);
        flushBtn.position.set(0, 2.34 * ppf3D, -0.45 * ppf3D);
        attachUserData(flushBtn);
        wcGroup.add(flushBtn);

        group.add(wcGroup);

    } else if (asset.type === 'mep_wash_basin') {
        // Detailed Ceramic Wash Basin with Chrome Gooseneck Mixer & Bottle P-Trap
        const basinGroup = new THREE.Group();
        basinGroup.position.y = 2.7 * ppf3D;

        const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.12, metalness: 0.05 });
        const innerMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.05 });
        const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.08, metalness: 0.96 });

        const outerRim = new THREE.Mesh(createRoundedBoxGeo(1.85 * ppf3D, 0.52 * ppf3D, 1.42 * ppf3D, 0.12 * ppf3D, 3), ceramicMat);
        attachUserData(outerRim);
        basinGroup.add(outerRim);

        // Recessed Inner Bowl Well
        const innerWell = new THREE.Mesh(new THREE.CylinderGeometry(0.66 * ppf3D, 0.42 * ppf3D, 0.34 * ppf3D, 24), innerMat);
        innerWell.scale.set(1.15, 1, 0.8);
        innerWell.position.set(0, 0.12 * ppf3D, 0.08 * ppf3D);
        attachUserData(innerWell);
        basinGroup.add(innerWell);

        const splash = new THREE.Mesh(createRoundedBoxGeo(1.85 * ppf3D, 0.32 * ppf3D, 0.1 * ppf3D, 0.03 * ppf3D, 2), ceramicMat);
        splash.position.set(0, 0.34 * ppf3D, -0.66 * ppf3D);
        attachUserData(splash);
        basinGroup.add(splash);

        // Curved Gooseneck Chrome Mixer Tap
        const tapBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * ppf3D, 0.1 * ppf3D, 0.1 * ppf3D, 16), chromeMat);
        tapBase.position.set(0, 0.3 * ppf3D, -0.5 * ppf3D);
        const tapRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.038 * ppf3D, 0.038 * ppf3D, 0.45 * ppf3D, 14), chromeMat);
        tapRiser.position.set(0, 0.52 * ppf3D, -0.5 * ppf3D);
        const tapArch = new THREE.Mesh(new THREE.TorusGeometry(0.18 * ppf3D, 0.032 * ppf3D, 10, 18, Math.PI), chromeMat);
        tapArch.rotation.y = Math.PI / 2;
        tapArch.position.set(0, 0.74 * ppf3D, -0.32 * ppf3D);
        const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * ppf3D, 0.1 * ppf3D, 0.02 * ppf3D, 16), chromeMat);
        drain.position.set(0, 0.28 * ppf3D, 0.08 * ppf3D);
        attachUserData(tapBase); attachUserData(tapRiser); attachUserData(tapArch); attachUserData(drain);
        basinGroup.add(tapBase, tapRiser, tapArch, drain);

        // Chrome Bottle Trap Pipe Under Basin
        const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * ppf3D, 0.12 * ppf3D, 0.42 * ppf3D, 16), chromeMat);
        bottle.position.set(0, -0.5 * ppf3D, -0.05 * ppf3D);
        const pipeDown = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * ppf3D, 0.05 * ppf3D, 0.45 * ppf3D, 12), chromeMat);
        pipeDown.position.set(0, -0.32 * ppf3D, -0.05 * ppf3D);
        const wallPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * ppf3D, 0.05 * ppf3D, 0.7 * ppf3D, 12), chromeMat);
        wallPipe.rotation.x = Math.PI / 2;
        wallPipe.position.set(0, -0.45 * ppf3D, -0.38 * ppf3D);
        attachUserData(bottle); attachUserData(pipeDown); attachUserData(wallPipe);
        basinGroup.add(bottle, pipeDown, wallPipe);

        group.add(basinGroup);

    } else if (asset.type === 'mep_shower') {
        // High Wall Mounted Rain Shower & Diverter
        const showerGroup = new THREE.Group();

        const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.1, metalness: 0.95 });

        // Wall Flange Mount at 7.2 ft
        const flangeGeo = new THREE.CylinderGeometry(0.18 * ppf3D, 0.18 * ppf3D, 0.04 * ppf3D, 16);
        const flange = new THREE.Mesh(flangeGeo, chromeMat);
        flange.rotation.x = Math.PI / 2;
        flange.position.set(0, 7.2 * ppf3D, -0.6 * ppf3D);
        attachUserData(flange);
        showerGroup.add(flange);

        // Horizontal Shower Arm Pipe
        const armGeo = new THREE.CylinderGeometry(0.04 * ppf3D, 0.04 * ppf3D, 1.3 * ppf3D, 12);
        const arm = new THREE.Mesh(armGeo, chromeMat);
        arm.rotation.x = Math.PI / 2;
        arm.position.set(0, 7.2 * ppf3D, 0.05 * ppf3D);
        attachUserData(arm);
        showerGroup.add(arm);

        // Rain Shower Head Disc
        const headGeo = new THREE.CylinderGeometry(0.55 * ppf3D, 0.55 * ppf3D, 0.08 * ppf3D, 24);
        const head = new THREE.Mesh(headGeo, chromeMat);
        head.position.set(0, 6.95 * ppf3D, 0.65 * ppf3D);
        attachUserData(head);
        showerGroup.add(head);

        // Wall Diverter Mixer Lever at 3.6 ft
        const divPlateGeo = new THREE.CylinderGeometry(0.3 * ppf3D, 0.3 * ppf3D, 0.04 * ppf3D, 16);
        const divPlate = new THREE.Mesh(divPlateGeo, chromeMat);
        divPlate.rotation.x = Math.PI / 2;
        divPlate.position.set(0, 3.6 * ppf3D, -0.6 * ppf3D);
        attachUserData(divPlate);
        showerGroup.add(divPlate);

        const leverGeo = new THREE.BoxGeometry(0.06 * ppf3D, 0.3 * ppf3D, 0.15 * ppf3D);
        const lever = new THREE.Mesh(leverGeo, chromeMat);
        lever.position.set(0, 3.6 * ppf3D, -0.48 * ppf3D);
        attachUserData(lever);
        showerGroup.add(lever);

        group.add(showerGroup);

    } else if (asset.type === 'mep_drain_trap') {
        // Floor Drain Trap (Square Stainless Steel Grating)
        const drainGroup = new THREE.Group();
        drainGroup.position.y = 0.03 * ppf3D;

        const ssMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 });
        const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });

        // Outer Frame
        const frameGeo = new THREE.BoxGeometry(0.7 * ppf3D, 0.04 * ppf3D, 0.7 * ppf3D);
        const frame = new THREE.Mesh(frameGeo, ssMat);
        attachUserData(frame);
        drainGroup.add(frame);

        // Dark Drain Recess Hole
        const recessGeo = new THREE.CylinderGeometry(0.26 * ppf3D, 0.26 * ppf3D, 0.05 * ppf3D, 16);
        const recess = new THREE.Mesh(recessGeo, darkMat);
        recess.position.y = 0.01 * ppf3D;
        attachUserData(recess);
        drainGroup.add(recess);

        // Perforated Grating Center Ring
        const ringGeo = new THREE.CylinderGeometry(0.24 * ppf3D, 0.24 * ppf3D, 0.06 * ppf3D, 16);
        const ring = new THREE.Mesh(ringGeo, ssMat);
        ring.position.y = 0.02 * ppf3D;
        attachUserData(ring);
        drainGroup.add(ring);

        group.add(drainGroup);

    } else if (asset.type === 'mep_kitchen_sink') {
        // Kitchen Sink (Stainless Steel Satin Finish) at Counter Height (2.8 ft)
        const sinkGroup = new THREE.Group();
        sinkGroup.position.y = 2.8 * ppf3D;

        const ssMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.8 });
        const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.1, metalness: 0.95 });

        // Top Rim / Flange
        const rimGeo = new THREE.BoxGeometry(2.3 * ppf3D, 0.06 * ppf3D, 1.7 * ppf3D);
        const rim = new THREE.Mesh(rimGeo, ssMat);
        attachUserData(rim);
        sinkGroup.add(rim);

        // Deep Sink Basin Well
        const basinGeo = new THREE.BoxGeometry(1.9 * ppf3D, 0.85 * ppf3D, 1.35 * ppf3D);
        const basin = new THREE.Mesh(basinGeo, ssMat);
        basin.position.y = -0.42 * ppf3D;
        attachUserData(basin);
        sinkGroup.add(basin);

        // High-Arc Swivel Gooseneck Faucet
        const tapRiserGeo = new THREE.CylinderGeometry(0.04 * ppf3D, 0.04 * ppf3D, 0.7 * ppf3D, 12);
        const tapRiser = new THREE.Mesh(tapRiserGeo, chromeMat);
        tapRiser.position.set(0, 0.4 * ppf3D, -0.65 * ppf3D);
        attachUserData(tapRiser);
        sinkGroup.add(tapRiser);

        const tapArchGeo = new THREE.TorusGeometry(0.25 * ppf3D, 0.035 * ppf3D, 8, 16, Math.PI);
        const tapArch = new THREE.Mesh(tapArchGeo, chromeMat);
        tapArch.rotation.y = Math.PI / 2;
        tapArch.position.set(0, 0.75 * ppf3D, -0.4 * ppf3D);
        attachUserData(tapArch);
        sinkGroup.add(tapArch);

        // Drain Strainer
        const strainerGeo = new THREE.CylinderGeometry(0.14 * ppf3D, 0.14 * ppf3D, 0.02 * ppf3D, 16);
        const strainer = new THREE.Mesh(strainerGeo, chromeMat);
        strainer.position.set(0, -0.84 * ppf3D, 0);
        attachUserData(strainer);
        sinkGroup.add(strainer);

        group.add(sinkGroup);

    } else if (asset.type === 'mep_overhead_tank') {
        // Heavy Duty Cylindrical Polyethylene Overhead Water Tank on Top Roof
        const tankGroup = new THREE.Group();
        tankGroup.position.y = totalRoofY;

        const tankMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4, metalness: 0.1 });
        const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
        const lidMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });

        // 1. Dunnage Support Base (4 Steel Legs & Frame)
        const frameW = 2.8 * ppf3D;
        const frameH = 0.7 * ppf3D;
        const beamGeo = new THREE.BoxGeometry(frameW, 0.15 * ppf3D, frameW);
        const beam = new THREE.Mesh(beamGeo, steelMat);
        beam.position.y = frameH;
        attachUserData(beam);
        tankGroup.add(beam);

        // 4 Legs
        const legPositions = [
            [-frameW * 0.42, -frameW * 0.42],
            [frameW * 0.42, -frameW * 0.42],
            [-frameW * 0.42, frameW * 0.42],
            [frameW * 0.42, frameW * 0.42]
        ];
        legPositions.forEach(([lx, lz]) => {
            const legGeo = new THREE.BoxGeometry(0.18 * ppf3D, frameH, 0.18 * ppf3D);
            const leg = new THREE.Mesh(legGeo, steelMat);
            leg.position.set(lx, frameH / 2, lz);
            attachUserData(leg);
            tankGroup.add(leg);
        });

        // 2. Main Cylindrical Tank Body
        const tankR = 1.45 * ppf3D;
        const tankH = 3.2 * ppf3D;
        const tankGeo = new THREE.CylinderGeometry(tankR, tankR, tankH, 36);
        const tankMesh = new THREE.Mesh(tankGeo, tankMat);
        tankMesh.position.y = frameH + 0.08 * ppf3D + (tankH / 2);
        attachUserData(tankMesh);
        tankGroup.add(tankMesh);

        // 3. Structural Circumferential Hoop Ribs (3 Rings)
        for (let r = 0; r < 3; r++) {
            const ribGeo = new THREE.TorusGeometry(tankR + 0.02 * ppf3D, 0.04 * ppf3D, 14, 36);
            const rib = new THREE.Mesh(ribGeo, tankMat);
            rib.rotation.x = Math.PI / 2;
            rib.position.y = frameH + 0.08 * ppf3D + (0.8 + r * 0.8) * ppf3D;
            attachUserData(rib);
            tankGroup.add(rib);
        }

        // 4. Conical Top Roof Cover
        const coneGeo = new THREE.ConeGeometry(tankR + 0.05 * ppf3D, 0.5 * ppf3D, 36);
        const cone = new THREE.Mesh(coneGeo, tankMat);
        cone.position.y = frameH + 0.08 * ppf3D + tankH + 0.25 * ppf3D;
        attachUserData(cone);
        tankGroup.add(cone);

        // 5. Central Threaded Inspection Manhole Cap
        const capGeo = new THREE.CylinderGeometry(0.45 * ppf3D, 0.45 * ppf3D, 0.16 * ppf3D, 16);
        const cap = new THREE.Mesh(capGeo, lidMat);
        cap.position.y = frameH + 0.08 * ppf3D + tankH + 0.55 * ppf3D;
        attachUserData(cap);
        tankGroup.add(cap);

        // 6. Overflow / Supply PVC Pipe
        const pipeMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4 });
        const pRiserGeo = new THREE.CylinderGeometry(0.06 * ppf3D, 0.06 * ppf3D, frameH + tankH * 0.5, 12);
        const pRiser = new THREE.Mesh(pRiserGeo, pipeMat);
        pRiser.position.set(tankR * 0.85, (frameH + tankH * 0.5) / 2, tankR * 0.4);
        attachUserData(pRiser);
        tankGroup.add(pRiser);

        group.add(tankGroup);

    } else if (asset.type === 'mep_septic_tank') {
        // Underground Heavy RCC Septic & Water Tank
        const septicGroup = new THREE.Group();

        const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9, metalness: 0.05 });
        const ironCoverMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.85 });
        const pvcMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5 });

        const tankW = 4.8 * ppf3D;
        const tankL = 6.2 * ppf3D;
        const tankD = 3.6 * ppf3D;

        // 1. Underground RCC Concrete Vault (Beneath Ground Level y = 0)
        const vaultGeo = new THREE.BoxGeometry(tankW, tankD, tankL);
        const vault = new THREE.Mesh(vaultGeo, concreteMat);
        vault.position.y = -tankD / 2;
        attachUserData(vault);
        septicGroup.add(vault);

        // 2. Concrete Top Slab Lip at Ground Level
        const lipGeo = new THREE.BoxGeometry(tankW + 0.4 * ppf3D, 0.08 * ppf3D, tankL + 0.4 * ppf3D);
        const lip = new THREE.Mesh(lipGeo, concreteMat);
        lip.position.y = 0.02 * ppf3D;
        attachUserData(lip);
        septicGroup.add(lip);

        // 3. Two Circular Cast-Iron Manhole Inspection Covers flush at ground
        const manholeGeo = new THREE.CylinderGeometry(0.62 * ppf3D, 0.62 * ppf3D, 0.06 * ppf3D, 24);
        const mh1 = new THREE.Mesh(manholeGeo, ironCoverMat);
        mh1.position.set(0, 0.05 * ppf3D, -tankL * 0.28);
        attachUserData(mh1);
        septicGroup.add(mh1);

        const mh2 = new THREE.Mesh(manholeGeo, ironCoverMat);
        mh2.position.set(0, 0.05 * ppf3D, tankL * 0.28);
        attachUserData(mh2);
        septicGroup.add(mh2);

        // 4. Rising Ventilation Cowl Pipe
        const ventPipeGeo = new THREE.CylinderGeometry(0.08 * ppf3D, 0.08 * ppf3D, 3.2 * ppf3D, 12);
        const ventPipe = new THREE.Mesh(ventPipeGeo, pvcMat);
        ventPipe.position.set(tankW * 0.38, 1.6 * ppf3D, -tankL * 0.38);
        attachUserData(ventPipe);
        septicGroup.add(ventPipe);

        // Vent Mushroom / Cowl Hood at Top
        const cowlGeo = new THREE.SphereGeometry(0.22 * ppf3D, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        const cowl = new THREE.Mesh(cowlGeo, ironCoverMat);
        cowl.position.set(tankW * 0.38, 3.25 * ppf3D, -tankL * 0.38);
        attachUserData(cowl);
        septicGroup.add(cowl);

        group.add(septicGroup);

    } else if (asset.type === 'mep_exhaust_fan') {
        // High-Wall Mounted Exhaust Fan with Louver Frame & Spinning 5-Blade Impeller
        const exGroup = new THREE.Group();
        exGroup.position.y = wallHeight - 1.5 * ppf3D;

        const frameMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.15 });
        const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
        const bladeMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.3 });

        const frame = new THREE.Mesh(createRoundedBoxGeo(1.3 * ppf3D, 1.3 * ppf3D, 0.35 * ppf3D, 0.08 * ppf3D, 2), frameMat);
        const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.48 * ppf3D, 0.48 * ppf3D, 0.38 * ppf3D, 24), darkMat);
        shroud.rotation.x = Math.PI / 2;
        attachUserData(frame); attachUserData(shroud);
        exGroup.add(frame, shroud);

        const exRotor = new THREE.Group();
        exRotor.position.z = 0.05 * ppf3D;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ppf3D, 0.14 * ppf3D, 0.12 * ppf3D, 16), frameMat);
        hub.rotation.x = Math.PI / 2;
        attachUserData(hub);
        exRotor.add(hub);

        for (let i = 0; i < 5; i++) {
            const bArm = new THREE.Group();
            bArm.rotation.z = (i * 2 * Math.PI) / 5;
            const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16 * ppf3D, 0.36 * ppf3D, 0.02 * ppf3D), bladeMat);
            blade.position.y = 0.25 * ppf3D;
            blade.rotation.y = 0.35;
            attachUserData(blade);
            bArm.add(blade);
            exRotor.add(bArm);
        }
        exGroup.add(exRotor);
        group.add(exGroup);

    } else if (asset.type === 'mep_power_socket') {
        // 16A Heavy Appliance Power Socket at 2.0 ft
        const sockGroup = new THREE.Group();
        sockGroup.position.y = 2.0 * ppf3D;

        const plateMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
        const pinMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
        const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 0.8 });

        const plate = new THREE.Mesh(createRoundedBoxGeo(0.65 * ppf3D, 0.45 * ppf3D, 0.07 * ppf3D, 0.03 * ppf3D, 2), plateMat);
        const socketFace = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ppf3D, 0.14 * ppf3D, 0.03 * ppf3D, 18), pinMat);
        socketFace.rotation.x = Math.PI / 2;
        socketFace.position.set(-0.12 * ppf3D, 0, 0.04 * ppf3D);
        const sw = new THREE.Mesh(new THREE.BoxGeometry(0.12 * ppf3D, 0.2 * ppf3D, 0.04 * ppf3D), plateMat);
        sw.position.set(0.16 * ppf3D, -0.02 * ppf3D, 0.04 * ppf3D);
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.022 * ppf3D, 8, 8), redMat);
        led.position.set(0.16 * ppf3D, 0.13 * ppf3D, 0.045 * ppf3D);
        attachUserData(plate); attachUserData(socketFace); attachUserData(sw); attachUserData(led);
        sockGroup.add(plate, socketFace, sw, led);
        group.add(sockGroup);

    } else if (asset.type === 'mep_geyser') {
        // Vertical Wall-Mounted Storage Water Heater (Geyser) at 6.5 ft
        const geyGroup = new THREE.Group();
        geyGroup.position.y = 6.5 * ppf3D;

        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.1 });
        const capMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.5 });
        const coldMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.6 });
        const hotMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.6 });

        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * ppf3D, 0.62 * ppf3D, 2.0 * ppf3D, 28), bodyMat);
        const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.56 * ppf3D, 0.62 * ppf3D, 0.16 * ppf3D, 28), capMat);
        topCap.position.y = 1.08 * ppf3D;
        const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * ppf3D, 0.54 * ppf3D, 0.14 * ppf3D, 28), capMat);
        botCap.position.y = -1.07 * ppf3D;
        const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ppf3D, 0.14 * ppf3D, 0.05 * ppf3D, 16), capMat);
        dial.rotation.x = Math.PI / 2;
        dial.position.set(0, -0.45 * ppf3D, 0.62 * ppf3D);
        const coldPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * ppf3D, 0.04 * ppf3D, 0.55 * ppf3D, 12), coldMat);
        coldPipe.position.set(0.22 * ppf3D, -1.35 * ppf3D, 0);
        const hotPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * ppf3D, 0.04 * ppf3D, 0.55 * ppf3D, 12), hotMat);
        hotPipe.position.set(-0.22 * ppf3D, -1.35 * ppf3D, 0);
        attachUserData(tank); attachUserData(topCap); attachUserData(botCap); attachUserData(dial); attachUserData(coldPipe); attachUserData(hotPipe);
        geyGroup.add(tank, topCap, botCap, dial, coldPipe, hotPipe);
        group.add(geyGroup);

    } else if (asset.type === 'mep_inverter_ups') {
        // Floor-Standing Inverter + Tubular Battery Backup Unit
        const upsGroup = new THREE.Group();
        const battMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.2 });
        const invMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.3, metalness: 0.55 });
        const lcdMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x38bdf8, emissiveIntensity: 0.9 });

        const batt = new THREE.Mesh(createRoundedBoxGeo(1.7 * ppf3D, 1.35 * ppf3D, 1.0 * ppf3D, 0.05 * ppf3D, 2), battMat);
        batt.position.y = 0.675 * ppf3D;
        const inv = new THREE.Mesh(createRoundedBoxGeo(1.5 * ppf3D, 0.65 * ppf3D, 0.92 * ppf3D, 0.05 * ppf3D, 2), invMat);
        inv.position.y = 1.68 * ppf3D;
        const lcd = new THREE.Mesh(new THREE.BoxGeometry(0.45 * ppf3D, 0.2 * ppf3D, 0.02 * ppf3D), lcdMat);
        lcd.position.set(0, 1.72 * ppf3D, 0.47 * ppf3D);
        attachUserData(batt); attachUserData(inv); attachUserData(lcd);
        upsGroup.add(batt, inv, lcd);
        group.add(upsGroup);

    } else if (asset.type === 'mep_washing_machine') {
        // Front-Load Washing Machine with Chrome Porthole Door & Detergent Drawer
        const wmGroup = new THREE.Group();
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.08 });
        const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.6 });
        const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.12, metalness: 0.92 });

        const body = new THREE.Mesh(createRoundedBoxGeo(2.0 * ppf3D, 2.8 * ppf3D, 2.0 * ppf3D, 0.06 * ppf3D, 2), bodyMat);
        body.position.y = 1.4 * ppf3D;
        const doorRing = new THREE.Mesh(new THREE.TorusGeometry(0.62 * ppf3D, 0.08 * ppf3D, 12, 28), chromeMat);
        doorRing.position.set(0, 1.25 * ppf3D, 1.01 * ppf3D);
        const doorGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.56 * ppf3D, 0.56 * ppf3D, 0.06 * ppf3D, 24), glassMat);
        doorGlass.rotation.x = Math.PI / 2;
        doorGlass.position.set(0, 1.25 * ppf3D, 1.0 * ppf3D);
        const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.65 * ppf3D, 0.34 * ppf3D, 0.04 * ppf3D), chromeMat);
        drawer.position.set(-0.55 * ppf3D, 2.5 * ppf3D, 1.01 * ppf3D);
        const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * ppf3D, 0.13 * ppf3D, 0.06 * ppf3D, 18), chromeMat);
        dial.rotation.x = Math.PI / 2;
        dial.position.set(0.15 * ppf3D, 2.5 * ppf3D, 1.02 * ppf3D);
        attachUserData(body); attachUserData(doorRing); attachUserData(doorGlass); attachUserData(drawer); attachUserData(dial);
        wmGroup.add(body, doorRing, doorGlass, drawer, dial);
        group.add(wmGroup);

    } else if (asset.type === 'mep_water_purifier') {
        // Wall-Mounted RO + UV Water Purifier at 5.0 ft
        const roGroup = new THREE.Group();
        roGroup.position.y = 5.0 * ppf3D;

        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 });
        const tankMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.15, transparent: true, opacity: 0.72 });
        const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.1, metalness: 0.92 });

        const housing = new THREE.Mesh(createRoundedBoxGeo(1.25 * ppf3D, 1.65 * ppf3D, 0.75 * ppf3D, 0.08 * ppf3D, 2), bodyMat);
        const tankWin = new THREE.Mesh(createRoundedBoxGeo(1.05 * ppf3D, 0.85 * ppf3D, 0.65 * ppf3D, 0.06 * ppf3D, 2), tankMat);
        tankWin.position.set(0, -0.25 * ppf3D, 0.08 * ppf3D);
        const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * ppf3D, 0.03 * ppf3D, 0.22 * ppf3D, 10), chromeMat);
        tap.position.set(0, -0.78 * ppf3D, 0.35 * ppf3D);
        attachUserData(housing); attachUserData(tankWin); attachUserData(tap);
        roGroup.add(housing, tankWin, tap);
        group.add(roGroup);
    }

    parentGroup.add(group);
}

// ============================================================================
// Exterior Compound Wall, Main Gate & Car Ramp 3D Generator
// ============================================================================
function create3DCompoundSystem(cp, p, ppf3D, scale, parentGroup) {
    const compoundGroup = new THREE.Group();
    const cSettings = state.compound || {};
    const cWallH = (cSettings.heightFt || 5.0) * ppf3D;
    const cWallThick = 0.65 * ppf3D;
    const plinthH = 0.25 * ppf3D; // Yard plinth level above street
    const doorSide = state.door || 'front';
    const gateStyle = cSettings.gateStyle || 'sliding';
    const hasRamp = cSettings.addRamp !== false;
    const gateW = Math.max(7 * ppf3D, Math.min(12 * ppf3D, (cSettings.gateWidthFt || 9.0) * ppf3D));

    // 1. Yard Ground Plinth Base (Supports Arbitrary N-Point Polygons)
    const yardShape = new THREE.Shape();
    yardShape.moveTo(cp[0].x, cp[0].z);
    for (let i = 1; i < cp.length; i++) yardShape.lineTo(cp[i].x, cp[i].z);
    yardShape.closePath();

    const yardGeo = new THREE.ExtrudeGeometry(yardShape, { depth: plinthH, bevelEnabled: false });
    const yardMat = new THREE.MeshStandardMaterial({
        color: 0xd6d3d1, // Clean outdoor paving / warm sandstone
        roughness: 0.8,
        metalness: 0.05
    });
    const yardMesh = new THREE.Mesh(yardGeo, yardMat);
    yardMesh.rotation.x = Math.PI / 2;
    yardMesh.position.y = plinthH;
    yardMesh.receiveShadow = true;
    yardMesh.userData = { isCompoundWall: true };
    compoundGroup.add(yardMesh);

    // 2. Materials
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85, metalness: 0.05 });
    const wallBaseMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7, metalness: 0.1 });
    const copingMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.1 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.15 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.85 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.2, metalness: 0.9 });

    // Helper: Add straight wall segment with base strip and coping cap
    function addWallSegment(x1, z1, x2, z2) {
        const dx = x2 - x1, dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.2) return;
        const cx = (x1 + x2) / 2;
        const cz = (z1 + z2) / 2;
        const angle = Math.atan2(dz, dx);

        // Wall Body
        const bodyGeo = new THREE.BoxGeometry(len, cWallH, cWallThick);
        const bodyMesh = new THREE.Mesh(bodyGeo, wallMat);
        bodyMesh.position.set(cx, cWallH / 2, cz);
        bodyMesh.rotation.y = -angle;
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        bodyMesh.userData = { isCompoundWall: true };
        compoundGroup.add(bodyMesh);

        // Bottom Stone Plinth Strip
        const baseGeo = new THREE.BoxGeometry(len, 0.8 * ppf3D, cWallThick + 0.06 * ppf3D);
        const baseMesh = new THREE.Mesh(baseGeo, wallBaseMat);
        baseMesh.position.set(cx, (0.8 * ppf3D) / 2, cz);
        baseMesh.rotation.y = -angle;
        baseMesh.castShadow = true;
        baseMesh.receiveShadow = true;
        baseMesh.userData = { isCompoundWall: true };
        compoundGroup.add(baseMesh);

        // Top Coping Cap Stone
        const capGeo = new THREE.BoxGeometry(len + 0.05 * ppf3D, 0.18 * ppf3D, cWallThick + 0.15 * ppf3D);
        const capMesh = new THREE.Mesh(capGeo, copingMat);
        capMesh.position.set(cx, cWallH + (0.18 * ppf3D) / 2, cz);
        capMesh.rotation.y = -angle;
        capMesh.castShadow = true;
        capMesh.receiveShadow = true;
        capMesh.userData = { isCompoundWall: true };
        compoundGroup.add(capMesh);

        // Register in collidableWalls
        const pad = cWallThick / 2;
        const box = new THREE.Box3(
            new THREE.Vector3(Math.min(x1, x2) - pad, 0, Math.min(z1, z2) - pad),
            new THREE.Vector3(Math.max(x1, x2) + pad, cWallH, Math.max(z1, z2) + pad)
        );
        collidableWalls.push({
            box: box,
            x1: x1, z1: z1,
            x2: x2, z2: z2,
            baseY: 0,
            topY: cWallH,
            thickness: cWallThick,
            isDoor: false,
            type: 'compound_wall'
        });
    }

    // Helper: Add Decorative Corner Pillar Column
    function addCornerPillar(px, pz) {
        const pillarW = 1.35 * ppf3D;
        const pillarH = cWallH + 0.5 * ppf3D;

        const shaftGeo = new THREE.BoxGeometry(pillarW, pillarH, pillarW);
        const shaft = new THREE.Mesh(shaftGeo, pillarMat);
        shaft.position.set(px, pillarH / 2, pz);
        shaft.castShadow = true;
        shaft.receiveShadow = true;
        shaft.userData = { isCompoundWall: true };
        compoundGroup.add(shaft);

        const cap1Geo = new THREE.BoxGeometry(pillarW + 0.25 * ppf3D, 0.16 * ppf3D, pillarW + 0.25 * ppf3D);
        const cap1 = new THREE.Mesh(cap1Geo, copingMat);
        cap1.position.set(px, pillarH + (0.16 * ppf3D) / 2, pz);
        cap1.castShadow = true;
        cap1.userData = { isCompoundWall: true };
        compoundGroup.add(cap1);

        const cap2Geo = new THREE.BoxGeometry(pillarW + 0.1 * ppf3D, 0.15 * ppf3D, pillarW + 0.1 * ppf3D);
        const cap2 = new THREE.Mesh(cap2Geo, copingMat);
        cap2.position.set(px, pillarH + 0.16 * ppf3D + (0.15 * ppf3D) / 2, pz);
        cap2.castShadow = true;
        cap2.userData = { isCompoundWall: true };
        compoundGroup.add(cap2);
    }

    // Helper: Add Gate Post with Lantern (Glowing at Night)
    function addGatePost(px, pz) {
        const postW = 1.6 * ppf3D;
        const postH = cWallH + 0.85 * ppf3D;

        const shaftGeo = new THREE.BoxGeometry(postW, postH, postW);
        const shaft = new THREE.Mesh(shaftGeo, pillarMat);
        shaft.position.set(px, postH / 2, pz);
        shaft.castShadow = true;
        shaft.receiveShadow = true;
        shaft.userData = { isCompoundWall: true };
        compoundGroup.add(shaft);

        const baseMould = new THREE.Mesh(new THREE.BoxGeometry(postW + 0.2 * ppf3D, 0.8 * ppf3D, postW + 0.2 * ppf3D), wallBaseMat);
        baseMould.position.set(px, 0.4 * ppf3D, pz);
        baseMould.castShadow = true;
        baseMould.userData = { isCompoundWall: true };
        compoundGroup.add(baseMould);

        const capGeo = new THREE.BoxGeometry(postW + 0.3 * ppf3D, 0.22 * ppf3D, postW + 0.3 * ppf3D);
        const cap = new THREE.Mesh(capGeo, copingMat);
        cap.position.set(px, postH + (0.22 * ppf3D) / 2, pz);
        cap.castShadow = true;
        cap.userData = { isCompoundWall: true };
        compoundGroup.add(cap);

        // Gate-Post Lantern Fixture
        const lanternBaseGeo = new THREE.CylinderGeometry(0.22 * ppf3D, 0.28 * ppf3D, 0.15 * ppf3D, 12);
        const lanternBase = new THREE.Mesh(lanternBaseGeo, metalMat);
        lanternBase.position.set(px, postH + 0.22 * ppf3D + (0.15 * ppf3D) / 2, pz);
        lanternBase.userData = { isCompoundWall: true };
        compoundGroup.add(lanternBase);

        const lanternGlassGeo = new THREE.BoxGeometry(0.55 * ppf3D, 0.7 * ppf3D, 0.55 * ppf3D);
        const lanternGlassMat = new THREE.MeshStandardMaterial({
            color: 0xfffbeb,
            roughness: 0.1,
            metalness: 0.1,
            transparent: true,
            opacity: 0.75
        });
        const lanternGlass = new THREE.Mesh(lanternGlassGeo, lanternGlassMat);
        lanternGlass.position.set(px, postH + 0.37 * ppf3D + (0.7 * ppf3D) / 2, pz);
        lanternGlass.userData = { isCompoundWall: true };
        compoundGroup.add(lanternGlass);

        const hoodGeo = new THREE.ConeGeometry(0.48 * ppf3D, 0.35 * ppf3D, 4);
        const hood = new THREE.Mesh(hoodGeo, metalMat);
        hood.rotation.y = Math.PI / 4;
        hood.position.set(px, postH + 0.37 * ppf3D + 0.7 * ppf3D + (0.35 * ppf3D) / 2, pz);
        hood.userData = { isCompoundWall: true };
        compoundGroup.add(hood);

        const bulbMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: 0xfbbf24,
            emissiveIntensity: 0.08,
            roughness: 0.2
        });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18 * ppf3D, 12, 8), bulbMat);
        bulb.position.set(px, postH + 0.37 * ppf3D + (0.7 * ppf3D) / 2, pz);
        bulb.userData = { isCompoundWall: true };
        compoundGroup.add(bulb);

        // Night Lamp PointLight
        const lampLight = new THREE.PointLight(0xfbbf24, 0, 35 * ppf3D, 1.5);
        lampLight.position.set(px, postH + 0.37 * ppf3D + (0.7 * ppf3D) / 2, pz);
        compoundGroup.add(lampLight);

        interiorLights.push({ light: lampLight, fixture: bulb });
    }

    const sides = [
        { name: 'front', p1: cp[0], p2: cp[1], nx: 0, nz: 1 },
        { name: 'right', p1: cp[1], p2: cp[2], nx: 1, nz: 0 },
        { name: 'back',  p1: cp[2], p2: cp[3], nx: 0, nz: -1 },
        { name: 'left',  p1: cp[3], p2: cp[0], nx: -1, nz: 0 }
    ];

    let gateInfo = null;

    sides.forEach(side => {
        const isDoorSide = (side.name === doorSide);
        const dx = side.p2.x - side.p1.x;
        const dz = side.p2.z - side.p1.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) return;
        const tx = dx / len;
        const tz = dz / len;

        if (!isDoorSide) {
            addWallSegment(side.p1.x, side.p1.z, side.p2.x, side.p2.z);
        } else {
            const actualGateW = Math.min(gateW, Math.max(5 * ppf3D, len - 3.5 * ppf3D));
            const midX = (side.p1.x + side.p2.x) / 2;
            const midZ = (side.p1.z + side.p2.z) / 2;

            const gp1x = midX - (actualGateW / 2) * tx;
            const gp1z = midZ - (actualGateW / 2) * tz;
            const gp2x = midX + (actualGateW / 2) * tx;
            const gp2z = midZ + (actualGateW / 2) * tz;

            // Wall Segment 1 (corner 1 to post 1)
            addWallSegment(side.p1.x, side.p1.z, gp1x - tx * (0.8 * ppf3D), gp1z - tz * (0.8 * ppf3D));

            // Wall Segment 2 (post 2 to corner 2)
            addWallSegment(gp2x + tx * (0.8 * ppf3D), gp2z + tz * (0.8 * ppf3D), side.p2.x, side.p2.z);

            addGatePost(gp1x, gp1z);
            addGatePost(gp2x, gp2z);

            gateInfo = {
                centerX: midX,
                centerZ: midZ,
                width: actualGateW,
                tx: tx,
                tz: tz,
                nx: side.nx,
                nz: side.nz,
                gp1: { x: gp1x, z: gp1z },
                gp2: { x: gp2x, z: gp2z }
            };
        }
    });

    for (let i = 0; i < cp.length; i++) {
        addCornerPillar(cp[i].x, cp[i].z);
    }

    // 3. Gate Mesh & Car Parking Ramp
    if (gateInfo) {
        const { centerX, centerZ, width: gW, tx, tz, nx, nz } = gateInfo;
        const gateAngle = Math.atan2(tz, tx);
        const gateH = cWallH * 0.92;

        if (gateStyle !== 'open') {
            const gateMeshGroup = new THREE.Group();
            gateMeshGroup.position.set(centerX, 0, centerZ);
            gateMeshGroup.rotation.y = -gateAngle;

            if (gateStyle === 'sliding') {
                // Sliding Modern Iron Gate
                const topBeamGeo = new THREE.BoxGeometry(gW * 1.05, 0.16 * ppf3D, 0.12 * ppf3D);
                const topBeam = new THREE.Mesh(topBeamGeo, metalMat);
                topBeam.position.set(0, gateH + 0.1 * ppf3D, 0);
                topBeam.castShadow = true;
                gateMeshGroup.add(topBeam);

                const botRail = new THREE.Mesh(new THREE.BoxGeometry(gW * 1.05, 0.12 * ppf3D, 0.1 * ppf3D), metalMat);
                botRail.position.set(0, 0.1 * ppf3D, 0);
                gateMeshGroup.add(botRail);

                const gatePanelGroup = new THREE.Group();
                const frameThick = 0.08 * ppf3D;
                const panelH = gateH - 0.2 * ppf3D;

                const topBar = new THREE.Mesh(new THREE.BoxGeometry(gW, frameThick, frameThick), metalMat);
                topBar.position.set(0, gateH - frameThick / 2, 0);
                const botBar = new THREE.Mesh(new THREE.BoxGeometry(gW, frameThick, frameThick), metalMat);
                botBar.position.set(0, 0.2 * ppf3D + frameThick / 2, 0);
                const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameThick, panelH, frameThick), metalMat);
                leftBar.position.set(-gW / 2 + frameThick / 2, 0.2 * ppf3D + panelH / 2, 0);
                const rightBar = new THREE.Mesh(new THREE.BoxGeometry(frameThick, panelH, frameThick), metalMat);
                rightBar.position.set(gW / 2 - frameThick / 2, 0.2 * ppf3D + panelH / 2, 0);

                gatePanelGroup.add(topBar, botBar, leftBar, rightBar);

                const numLouvres = 10;
                for (let k = 1; k < numLouvres; k++) {
                    const ly = 0.2 * ppf3D + (k * panelH) / numLouvres;
                    const slatGeo = new THREE.BoxGeometry(gW * 0.94, 0.14 * ppf3D, 0.04 * ppf3D);
                    const slat = new THREE.Mesh(slatGeo, metalMat);
                    slat.position.set(0, ly, 0);
                    slat.castShadow = true;
                    gatePanelGroup.add(slat);
                }

                [-gW * 0.25, 0, gW * 0.25].forEach(gx => {
                    const goldStrip = new THREE.Mesh(new THREE.BoxGeometry(0.12 * ppf3D, panelH * 0.95, 0.06 * ppf3D), goldMat);
                    goldStrip.position.set(gx, 0.2 * ppf3D + panelH / 2, 0.02 * ppf3D);
                    goldStrip.castShadow = true;
                    gatePanelGroup.add(goldStrip);
                });

                gateMeshGroup.add(gatePanelGroup);

            } else if (gateStyle === 'double_leaf') {
                // Double Leaf Royal Gate
                const leafW = (gW / 2) - 0.08 * ppf3D;

                [-1, 1].forEach(sideFactor => {
                    const leafGroup = new THREE.Group();
                    const hingeX = sideFactor * (gW / 2);
                    leafGroup.position.set(hingeX, 0, 0);
                    leafGroup.rotation.y = -sideFactor * 0.25;

                    const lx = -sideFactor * (leafW / 2);
                    const frameThick = 0.08 * ppf3D;
                    const tBar = new THREE.Mesh(new THREE.BoxGeometry(leafW, frameThick, frameThick), metalMat);
                    tBar.position.set(lx, gateH, 0);
                    const bBar = new THREE.Mesh(new THREE.BoxGeometry(leafW, frameThick, frameThick), metalMat);
                    bBar.position.set(lx, 0.2 * ppf3D, 0);
                    const lStile = new THREE.Mesh(new THREE.BoxGeometry(frameThick, gateH - 0.2 * ppf3D, frameThick), metalMat);
                    lStile.position.set(lx - leafW / 2 + frameThick / 2, gateH / 2 + 0.1 * ppf3D, 0);
                    const rStile = new THREE.Mesh(new THREE.BoxGeometry(frameThick, gateH - 0.2 * ppf3D, frameThick), metalMat);
                    rStile.position.set(lx + leafW / 2 - frameThick / 2, gateH / 2 + 0.1 * ppf3D, 0);

                    leafGroup.add(tBar, bBar, lStile, rStile);

                    const numPickets = 7;
                    for (let pIdx = 1; pIdx < numPickets; pIdx++) {
                        const px = lx - (leafW / 2) + (pIdx * leafW) / numPickets;
                        const barGeo = new THREE.CylinderGeometry(0.03 * ppf3D, 0.03 * ppf3D, gateH - 0.2 * ppf3D, 8);
                        const bar = new THREE.Mesh(barGeo, metalMat);
                        bar.position.set(px, gateH / 2 + 0.1 * ppf3D, 0);
                        bar.castShadow = true;
                        leafGroup.add(bar);

                        const spearGeo = new THREE.ConeGeometry(0.08 * ppf3D, 0.35 * ppf3D, 8);
                        const spear = new THREE.Mesh(spearGeo, goldMat);
                        spear.position.set(px, gateH + 0.18 * ppf3D, 0);
                        spear.castShadow = true;
                        leafGroup.add(spear);
                    }

                    const kickGeo = new THREE.BoxGeometry(leafW * 0.95, 1.2 * ppf3D, 0.05 * ppf3D);
                    const kick = new THREE.Mesh(kickGeo, metalMat);
                    kick.position.set(lx, 0.8 * ppf3D, 0);
                    kick.castShadow = true;
                    leafGroup.add(kick);

                    const medalGeo = new THREE.CylinderGeometry(0.22 * ppf3D, 0.22 * ppf3D, 0.04 * ppf3D, 16);
                    const medal = new THREE.Mesh(medalGeo, goldMat);
                    medal.rotation.x = Math.PI / 2;
                    medal.position.set(lx, 0.8 * ppf3D, 0.04 * ppf3D);
                    leafGroup.add(medal);

                    gateMeshGroup.add(leafGroup);
                });
            }

            gateMeshGroup.userData = { isCompoundWall: true, isMainGate: true };
            compoundGroup.add(gateMeshGroup);
        }

        // Inclined Concrete Car Ramp (extends inward from the gate into the 4 ft yard, never onto the road)
        if (hasRamp) {
            const rampL = Math.min(cSettings.rampLengthFt || 3.5, 3.5) * ppf3D;
            const rampW = gW - 0.2 * ppf3D;

            const rampShape = new THREE.Shape();
            rampShape.moveTo(0, 0.01);
            rampShape.lineTo(rampL, plinthH + 0.01);
            rampShape.lineTo(rampL, 0);
            rampShape.lineTo(0, 0);
            rampShape.closePath();

            const rampGeo = new THREE.ExtrudeGeometry(rampShape, { depth: rampW, bevelEnabled: false });
            rampGeo.translate(0, 0, -rampW / 2);

            const rampMat = new THREE.MeshStandardMaterial({
                color: 0x64748b, // Anti-skid ribbed driveway concrete
                roughness: 0.9,
                metalness: 0.08
            });
            const rampMesh = new THREE.Mesh(rampGeo, rampMat);

            const rotY = Math.atan2(nz, -nx);
            rampMesh.rotation.y = rotY;
            rampMesh.position.set(centerX, 0, centerZ);
            rampMesh.castShadow = true;
            rampMesh.receiveShadow = true;
            rampMesh.userData = { isCompoundWall: true, isCarRamp: true };
            compoundGroup.add(rampMesh);

            // Safety Side Curbs on Left and Right sides of ramp
            [-rampW / 2, rampW / 2].forEach(czOffset => {
                const curbShape = new THREE.Shape();
                curbShape.moveTo(0, 0.18 * ppf3D);
                curbShape.lineTo(rampL, plinthH + 0.18 * ppf3D);
                curbShape.lineTo(rampL, 0);
                curbShape.lineTo(0, 0);
                curbShape.closePath();

                const curbGeo = new THREE.ExtrudeGeometry(curbShape, { depth: 0.18 * ppf3D, bevelEnabled: false });
                curbGeo.translate(0, 0, -0.09 * ppf3D);
                const curbMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
                const curbMesh = new THREE.Mesh(curbGeo, curbMat);
                curbMesh.rotation.y = rotY;
                curbMesh.position.set(
                    centerX + tx * (czOffset),
                    0,
                    centerZ + tz * (czOffset)
                );
                compoundGroup.add(curbMesh);
            });
        }
    }

    parentGroup.add(compoundGroup);
}

function getWallInteriorFaceIndex(x1, z1, x2, z2, floor) {
    const angle = Math.atan2(z2 - z1, x2 - x1);
    const nx = -Math.sin(angle);
    const nz = Math.cos(angle);
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    const bounds = (typeof getFloorBounds2D === 'function') ? getFloorBounds2D(floor) : null;
    if (bounds) {
        const floorCenterX = ((bounds.minX + bounds.maxX) / 2) * 0.5;
        const floorCenterZ = ((bounds.minY + bounds.maxY) / 2) * 0.5;
        const dot = (floorCenterX - cx) * nx + (floorCenterZ - cz) * nz;
        return dot >= 0 ? 4 : 5;
    }
    return 4;
}

function resolveWallSurfaceMaterial(wall, surfaceKey, length, height, fallbackMat) {
    const surf = wall && wall.surfaces ? wall.surfaces[surfaceKey] : null;
    if (surf && surf.materialId) {
        const m = getThreeMaterial(surf.materialId, length, height, surf);
        if (m) return m;
    }
    if (surf && (surf.color || surf.roughness !== undefined || surf.metalness !== undefined || surf.textureScale || surf.textureRotation || surf.normalScale !== undefined)) {
        const cloned = fallbackMat.clone();
        if (surf.color) cloned.color.set(surf.color);
        if (surf.roughness !== undefined) cloned.roughness = parseFloat(surf.roughness);
        if (surf.metalness !== undefined) cloned.metalness = parseFloat(surf.metalness);
        if (cloned.normalScale && surf.normalScale !== undefined) {
            const ns = parseFloat(surf.normalScale);
            cloned.normalScale.set(ns, ns);
        }
        const rawScale = parseFloat(surf.textureScale);
        const tScale = (Number.isFinite(rawScale) && rawScale > 0) ? Math.max(0.1, rawScale) : 1;
        const rx = surf.repeatX ? Math.max(0.1, parseFloat(surf.repeatX)) : 1;
        const ry = surf.repeatY ? Math.max(0.1, parseFloat(surf.repeatY)) : 1;
        const tRot = surf.textureRotation ? (parseFloat(surf.textureRotation) * Math.PI) / 180 : 0;
        ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'].forEach(k => {
            if (cloned[k]) {
                cloned[k] = cloned[k].clone();
                cloned[k].center.set(0.5, 0.5);
                cloned[k].repeat.set(tScale * rx, tScale * ry);
                cloned[k].rotation = tRot;
                cloned[k].needsUpdate = true;
            }
        });
        return cloned;
    }
    return fallbackMat;
}

function normalizeWallBoxUVs(geo, len, h, th) {
    if (!geo || !geo.attributes) return;
    const scale3 = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale3;
    const tileWorld = ppf3D * 6; // 6 ft per texture tile
    const uvAttr = geo.attributes.uv;
    const normAttr = geo.attributes.normal;
    if (!uvAttr || !normAttr) return;
    for (let i = 0; i < uvAttr.count; i++) {
        const nx = Math.abs(normAttr.getX(i));
        const ny = Math.abs(normAttr.getY(i));
        const u = uvAttr.getX(i);
        const v = uvAttr.getY(i);
        if (nx > 0.5) {
            uvAttr.setXY(i, u * (th / tileWorld), v * (h / tileWorld));
        } else if (ny > 0.5) {
            uvAttr.setXY(i, u * (len / tileWorld), v * (th / tileWorld));
        } else {
            uvAttr.setXY(i, u * (len / tileWorld), v * (h / tileWorld));
        }
    }
    uvAttr.needsUpdate = true;
}

function getCollinearWallRun(seedWall, floor) {
    if (!seedWall) return [];
    let targetFloor = floor;
    if (!targetFloor && state && Array.isArray(state.floors)) {
        targetFloor = state.floors.find(f =>
            (Array.isArray(f.outerWalls) && f.outerWalls.includes(seedWall)) ||
            (Array.isArray(f.partitions) && f.partitions.includes(seedWall))
        );
    }
    const container = targetFloor || state;
    if (!container) return [seedWall];

    const inOuter = Array.isArray(container.outerWalls) && container.outerWalls.includes(seedWall);
    const pool = inOuter
        ? container.outerWalls
        : (Array.isArray(container.partitions) && container.partitions.includes(seedWall)
            ? container.partitions
            : [...(container.outerWalls || []), ...(container.partitions || [])]);

    const allPeers = [...(container.outerWalls || []), ...(container.partitions || [])];
    const seedLen = Math.hypot(seedWall.x2 - seedWall.x1, seedWall.y2 - seedWall.y1);
    if (seedLen < 0.01) return [seedWall];
    const ux = (seedWall.x2 - seedWall.x1) / seedLen;
    const uy = (seedWall.y2 - seedWall.y1) / seedLen;
    const tol = 3.5;

    const isCollinear = (w) => {
        if (!w || typeof w.x1 !== 'number') return false;
        const l = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
        if (l < 0.01) return false;
        const vx = (w.x2 - w.x1) / l;
        const vy = (w.y2 - w.y1) / l;
        if (Math.abs(ux * vx + uy * vy) < 0.995) return false;
        const perp1 = Math.abs((w.x1 - seedWall.x1) * (-uy) + (w.y1 - seedWall.y1) * ux);
        const perp2 = Math.abs((w.x2 - seedWall.x1) * (-uy) + (w.y2 - seedWall.y1) * ux);
        return perp1 <= tol && perp2 <= tol;
    };

    const hasPerpJunctionAt = (px, py, skipA, skipB) => {
        for (let k = 0; k < allPeers.length; k++) {
            const p = allPeers[k];
            if (!p || p === skipA || p === skipB) continue;
            const pl = Math.hypot(p.x2 - p.x1, p.y2 - p.y1);
            if (pl < 0.01) continue;
            const vx = (p.x2 - p.x1) / pl;
            const vy = (p.y2 - p.y1) / pl;
            if (Math.abs(ux * vx + uy * vy) > 0.35) continue;
            if (Math.hypot(p.x1 - px, p.y1 - py) <= tol || Math.hypot(p.x2 - px, p.y2 - py) <= tol) {
                return true;
            }
        }
        return false;
    };

    const isOpening = (w) => w && (w.type === 'door' || w.type === 'window' || w.type === 'balcony_wall');
    const candidates = pool.filter(isCollinear);
    const visited = new Set([seedWall]);
    const queue = [seedWall];

    while (queue.length > 0) {
        const curr = queue.shift();
        const ends = [
            { x: curr.x1, y: curr.y1 },
            { x: curr.x2, y: curr.y2 }
        ];
        for (let i = 0; i < candidates.length; i++) {
            const cand = candidates[i];
            if (visited.has(cand)) continue;
            const cEnds = [
                { x: cand.x1, y: cand.y1 },
                { x: cand.x2, y: cand.y2 }
            ];
            let sharedPt = null;
            for (const e1 of ends) {
                for (const e2 of cEnds) {
                    if (Math.hypot(e1.x - e2.x, e1.y - e2.y) <= tol) {
                        sharedPt = e1;
                        break;
                    }
                }
                if (sharedPt) break;
            }
            if (!sharedPt) continue;
            // Always bridge across doors/windows; only stop at intentional perpendicular room divisions between solid walls
            if (isOpening(curr) || isOpening(cand) || !hasPerpJunctionAt(sharedPt.x, sharedPt.y, curr, cand)) {
                visited.add(cand);
                queue.push(cand);
            }
        }
    }
    return Array.from(visited);
}
window.getCollinearWallRun = getCollinearWallRun;

function buildWallSurfaceMaterialArray(wall, length, height, fallbackMat, interiorIdx, exteriorIdx, isPartition = false) {
    const intMat = resolveWallSurfaceMaterial(wall, 'interior', length, height, fallbackMat);
    const hasExplicitExt = !!(wall && wall.surfaces && wall.surfaces.exterior);
    const extMat = (isPartition && !hasExplicitExt && wall && wall.surfaces && wall.surfaces.interior)
        ? intMat
        : resolveWallSurfaceMaterial(wall, 'exterior', length, height, fallbackMat);
    const topMat = resolveWallSurfaceMaterial(wall, 'top', length, height, fallbackMat);
    const edgeMat = resolveWallSurfaceMaterial(wall, 'edges', length, height, fallbackMat);
    const arr = [edgeMat, edgeMat, topMat, fallbackMat, extMat, extMat];
    arr[interiorIdx] = intMat;
    arr[exteriorIdx] = extMat;
    return arr;
}

function create3DWall(x1, z1, x2, z2, height, thickness, material, parentGroup = houseGroup, wall = null, floor = null, baseElevation = 0) {
    if (!Number.isFinite(x1) || !Number.isFinite(z1) || !Number.isFinite(x2) || !Number.isFinite(z2)) return;
    const rawLen = Math.hypot(x2 - x1, z2 - z1);
    if (!Number.isFinite(rawLen) || rawLen < 0.1) return;
    const h = Number.isFinite(height) && height > 0 ? height : 5.5;
    const th = Number.isFinite(thickness) && thickness > 0 ? thickness : 0.25;
    const elev = Number.isFinite(baseElevation) ? baseElevation : 0;

    // Clean corner joining: extend horizontal-dominant walls by +otherTh/2 and trim vertical-dominant walls by -otherTh/2
    // so corners are completely flush on the outside with zero overlap / Z-fighting.
    const ux = (x2 - x1) / rawLen;
    const uz = (z2 - z1) / rawLen;
    let adjX1 = x1, adjZ1 = z1, adjX2 = x2, adjZ2 = z2;

    if (wall && floor) {
        const scale = 0.5;
        const ppf3D = (state.pixelsPerFoot || 15) * scale;
        const peers = [...(floor.outerWalls || []), ...(floor.partitions || [])];
        const isHoriz = Math.abs(x2 - x1) >= Math.abs(z2 - z1);

        const adjustEnd = (px, pz, dirSign) => {
            for (let k = 0; k < peers.length; k++) {
                const ow = peers[k];
                if (!ow || ow === wall || ow.type === 'door' || ow.type === 'window' || ow.type === 'balcony_wall') continue;
                const ox1 = ow.x1 * scale, oz1 = ow.y1 * scale;
                const ox2 = ow.x2 * scale, oz2 = ow.y2 * scale;
                const matchEnd = Math.hypot(ox1 - px, oz1 - pz) < 0.2 || Math.hypot(ox2 - px, oz2 - pz) < 0.2;
                if (!matchEnd) continue;
                const oHoriz = Math.abs(ox2 - ox1) >= Math.abs(oz2 - oz1);
                if (oHoriz === isHoriz) continue;
                const otherTh = (typeof getWallThicknessFt === 'function' ? getWallThicknessFt(ow) : (ow.thickness === 'thick' ? 0.75 : 0.45)) * ppf3D;
                const delta = isHoriz ? (otherTh / 2) : -(otherTh / 2);
                return { x: px + ux * dirSign * delta, z: pz + uz * dirSign * delta };
            }
            return { x: px, z: pz };
        };

        const pStart = adjustEnd(x1, z1, -1);
        const pEnd = adjustEnd(x2, z2, 1);
        adjX1 = pStart.x; adjZ1 = pStart.z;
        adjX2 = pEnd.x; adjZ2 = pEnd.z;
    }

    const length = Math.hypot(adjX2 - adjX1, adjZ2 - adjZ1);
    if (!Number.isFinite(length) || length < 0.1) return;
    const centerX = (adjX1 + adjX2) / 2;
    const centerZ = (adjZ1 + adjZ2) / 2;
    const angle = Math.atan2(adjZ2 - adjZ1, adjX2 - adjX1);
    const scale3 = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale3;
    const tileWorld = ppf3D * 6; // 6 ft per texture tile

    const hStart = (wall && Number.isFinite(Number(wall.heightStartFt)) && Number(wall.heightStartFt) > 0)
        ? Number(wall.heightStartFt) * ppf3D : h;
    const hEnd = (wall && Number.isFinite(Number(wall.heightEndFt)) && Number(wall.heightEndFt) > 0)
        ? Number(wall.heightEndFt) * ppf3D : h;
    const isSlanted = Math.abs(hStart - hEnd) > 0.02;

    let wallGeo;
    if (isSlanted) {
        // Non-orthogonal / slanted top edge wall geometry for modern architectural elevations
        const maxH = Math.max(hStart, hEnd);
        const wallShape = new THREE.Shape();
        wallShape.moveTo(-length / 2, -h / 2);
        wallShape.lineTo(length / 2, -h / 2);
        wallShape.lineTo(length / 2, -h / 2 + hEnd);
        wallShape.lineTo(-length / 2, -h / 2 + hStart);
        wallShape.closePath();
        wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: th, bevelEnabled: false });
        wallGeo.translate(0, 0, -th / 2);
        const uvAttr = wallGeo.attributes.uv;
        if (uvAttr) {
            for (let i = 0; i < uvAttr.count; i++) {
                uvAttr.setXY(i, uvAttr.getX(i) / tileWorld, uvAttr.getY(i) / tileWorld);
            }
            uvAttr.needsUpdate = true;
        }
    } else {
        wallGeo = new THREE.BoxGeometry(length, h, th);
        // Normalize BoxGeometry UVs to real-world feet so every wall tiles uniformly without stretching
        normalizeWallBoxUVs(wallGeo, length, h, th);
    }

    let baseWallMat = material;
    if (wall && (wall.customColor || wall.customRoughness !== undefined || wall.customMetalness !== undefined || wall.textureScale || wall.textureRotation)) {
        baseWallMat = material.clone();
        if (wall.customColor) baseWallMat.color.set(wall.customColor);
        if (wall.customRoughness !== undefined) baseWallMat.roughness = parseFloat(wall.customRoughness);
        if (wall.customMetalness !== undefined) baseWallMat.metalness = parseFloat(wall.customMetalness);
        const rawWallScale = parseFloat(wall.textureScale);
        const tScale = (Number.isFinite(rawWallScale) && rawWallScale > 0) ? Math.max(0.1, rawWallScale) : 1;
        const tRot = wall.textureRotation ? (parseFloat(wall.textureRotation) * Math.PI) / 180 : 0;
        ['map', 'normalMap', 'roughnessMap'].forEach(k => {
            if (baseWallMat[k]) {
                baseWallMat[k] = baseWallMat[k].clone();
                baseWallMat[k].center.set(0.5, 0.5);
                baseWallMat[k].repeat.set(tScale, tScale);
                baseWallMat[k].rotation = tRot;
                baseWallMat[k].needsUpdate = true;
            }
        });
    }

    const interiorIdx = getWallInteriorFaceIndex(adjX1, adjZ1, adjX2, adjZ2, floor);
    const exteriorIdx = interiorIdx === 4 ? 5 : 4;
    const isPartWall = !!(wall && floor && Array.isArray(floor.partitions) && floor.partitions.includes(wall));
    const wallMaterials = wall
        ? buildWallSurfaceMaterialArray(wall, length, h, baseWallMat, interiorIdx, exteriorIdx, isPartWall)
        : baseWallMat;

    const mesh = new THREE.Mesh(wallGeo, wallMaterials);
    mesh.position.set(centerX, elev + h / 2, centerZ);
    mesh.rotation.y = -angle;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (wall) mesh.userData = { item: wall, floor: floor, type: 'wall', interiorFaceIndex: interiorIdx, exteriorFaceIndex: exteriorIdx };
    parentGroup.add(mesh);

    // Architectural 4-inch Skirting / Baseboard Trim along floor-wall seam for crisp grounding & contact AO
    if (elev < 0.1 && h > 2 * ppf3D) {
        const skirtH = 0.32 * ppf3D;
        const skirtTh = th + 0.07 * ppf3D;
        const skirtMat = new THREE.MeshStandardMaterial({ color: 0xe5e0d8, roughness: 0.45, metalness: 0.05 });
        const skirtMesh = new THREE.Mesh(new THREE.BoxGeometry(length + 0.02, skirtH, skirtTh), skirtMat);
        skirtMesh.position.set(centerX, skirtH / 2, centerZ);
        skirtMesh.rotation.y = -angle;
        skirtMesh.castShadow = true;
        skirtMesh.receiveShadow = true;
        if (wall) skirtMesh.userData = { item: wall, floor: floor, type: 'wall' };
        parentGroup.add(skirtMesh);
    }

    // Register collidable wall bounding box
    const baseY = ((parentGroup && parentGroup.position) ? parentGroup.position.y : 0) + elev;
    const pad = th / 2;
    const box = new THREE.Box3(
        new THREE.Vector3(Math.min(x1, x2) - pad, baseY, Math.min(z1, z2) - pad),
        new THREE.Vector3(Math.max(x1, x2) + pad, baseY + h, Math.max(z1, z2) + pad)
    );
    collidableWalls.push({
        box: box,
        x1: x1, z1: z1,
        x2: x2, z2: z2,
        baseY: baseY,
        topY: baseY + h,
        thickness: th,
        isDoor: false,
        type: 'wall'
    });
}

function create3DBalconyWall(x1, z1, x2, z2, heightFt, thickness, parentGroup = houseGroup, wall = null, floor = null, customMat = null) {
    if (!Number.isFinite(x1) || !Number.isFinite(z1) || !Number.isFinite(x2) || !Number.isFinite(z2)) return;
    const scale = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale;
    const length = Math.hypot(x2 - x1, z2 - z1);
    if (!Number.isFinite(length) || length < 0.1) return;
    const th = Number.isFinite(thickness) && thickness > 0 ? thickness : 0.25;
    const centerX = (x1 + x2) / 2;
    const centerZ = (z1 + z2) / 2;
    const angle = Math.atan2(z2 - z1, x2 - x1);

    const hFt = parseFloat(heightFt) || 3.0;
    const totalHeight = hFt * ppf3D;
    const capHeight = 0.18 * ppf3D;
    const bodyHeight = Math.max(0.1, totalHeight - capHeight);
    const capOverhang = 0.12 * ppf3D;
    const style = (wall && wall.style) || 'solid_parapet';
    const joinLen = length + th * 0.98; // Extend half-thickness at both ends so corners miter cleanly

    const group = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25, metalness: 0.85 });
    const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd, metalness: 0.05, roughness: 0.05, transparent: true, opacity: 0.42, clearcoat: 1.0
    });
    const woodMat = getPBRMaterial('wood_grain', 0x92400e, 0.45, 0.08, 2, 1);

    const tagMesh = (m) => {
        if (wall) m.userData = { item: wall, floor: floor, type: 'balcony_wall' };
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
    };

    if (style === 'glass_steel') {
        const curbH = 0.45 * ppf3D;
        const curb = new THREE.Mesh(new THREE.BoxGeometry(joinLen, curbH, th), customMat || new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }));
        curb.position.set(0, curbH / 2, 0);
        tagMesh(curb);

        const gH = Math.max(0.4, totalHeight - curbH - capHeight);
        const glass = new THREE.Mesh(new THREE.BoxGeometry(length, gH, th * 0.22), glassMat);
        glass.position.set(0, curbH + gH / 2, 0);
        tagMesh(glass);

        const rail = new THREE.Mesh(new THREE.BoxGeometry(joinLen + capOverhang, capHeight * 0.75, th * 0.65), steelMat);
        rail.position.set(0, totalHeight - capHeight * 0.375, 0);
        tagMesh(rail);

        const postCount = Math.max(2, Math.ceil(length / (3.5 * ppf3D)) + 1);
        for (let i = 0; i < postCount; i++) {
            const px = -length / 2 + (i * length) / (postCount - 1);
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.14 * ppf3D, totalHeight, 0.14 * ppf3D), steelMat);
            post.position.set(px, totalHeight / 2, 0);
            tagMesh(post);
        }
    } else if (style === 'ms_grille') {
        const curbH = 0.5 * ppf3D;
        const curb = new THREE.Mesh(new THREE.BoxGeometry(joinLen, curbH, th), customMat || new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.8 }));
        curb.position.set(0, curbH / 2, 0);
        tagMesh(curb);

        const barH = Math.max(0.4, totalHeight - curbH - capHeight);
        const barCount = Math.max(4, Math.floor(length / (0.45 * ppf3D)));
        for (let i = 0; i <= barCount; i++) {
            const bx = -length / 2 + (i * length) / barCount;
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06 * ppf3D, barH, 0.06 * ppf3D), steelMat);
            bar.position.set(bx, curbH + barH / 2, 0);
            tagMesh(bar);
        }
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(joinLen, capHeight * 0.8, th * 0.7), steelMat);
        topRail.position.set(0, totalHeight - capHeight * 0.4, 0);
        tagMesh(topRail);
    } else if (style === 'cnc_jaali') {
        const jaaliMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 });
        const frameTop = new THREE.Mesh(new THREE.BoxGeometry(joinLen, capHeight, th + capOverhang * 1.5), steelMat);
        frameTop.position.set(0, totalHeight - capHeight / 2, 0);
        tagMesh(frameTop);
        const frameBot = new THREE.Mesh(new THREE.BoxGeometry(joinLen, 0.35 * ppf3D, th), steelMat);
        frameBot.position.set(0, 0.175 * ppf3D, 0);
        tagMesh(frameBot);
        const cols = Math.max(3, Math.floor(length / (0.65 * ppf3D)));
        const panelH = totalHeight - capHeight - 0.35 * ppf3D;
        for (let i = 0; i <= cols; i++) {
            const x = -length / 2 + (i * length) / cols;
            const slat = new THREE.Mesh(new THREE.BoxGeometry(0.08 * ppf3D, panelH, th * 0.35), jaaliMat);
            slat.position.set(x, 0.35 * ppf3D + panelH / 2, 0);
            tagMesh(slat);
        }
        for (let r = 1; r <= 2; r++) {
            const hBar = new THREE.Mesh(new THREE.BoxGeometry(length, 0.07 * ppf3D, th * 0.35), jaaliMat);
            hBar.position.set(0, 0.35 * ppf3D + (panelH * r) / 3, 0);
            tagMesh(hBar);
        }
    } else if (style === 'wood_louvers') {
        const curbH = 0.4 * ppf3D;
        const curb = new THREE.Mesh(new THREE.BoxGeometry(joinLen, curbH, th), customMat || new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.8 }));
        curb.position.set(0, curbH / 2, 0);
        tagMesh(curb);
        const slats = 4;
        const spanH = totalHeight - curbH - capHeight;
        for (let s = 0; s < slats; s++) {
            const sy = curbH + ((s + 0.5) * spanH) / slats;
            const louver = new THREE.Mesh(new THREE.BoxGeometry(joinLen, 0.14 * ppf3D, th * 0.6), woodMat);
            louver.position.set(0, sy, 0);
            tagMesh(louver);
        }
        const capMesh = new THREE.Mesh(new THREE.BoxGeometry(joinLen + capOverhang, capHeight, th + capOverhang * 1.5), woodMat);
        capMesh.position.set(0, totalHeight - capHeight / 2, 0);
        tagMesh(capMesh);
    } else {
        // Solid lower parapet body with mitered corner extension
        const bodyMat = customMat || new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85, metalness: 0.05 });
        const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(joinLen, bodyHeight, th), bodyMat);
        bodyMesh.position.set(0, bodyHeight / 2, 0);
        tagMesh(bodyMesh);

        const capMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.15 });
        const capMesh = new THREE.Mesh(new THREE.BoxGeometry(joinLen + capOverhang * 1.5, capHeight, th + capOverhang * 2), capMat);
        capMesh.position.set(0, bodyHeight + capHeight / 2, 0);
        tagMesh(capMesh);
    }

    group.position.set(centerX, 0, centerZ);
    group.rotation.y = -angle;
    if (wall) group.userData = { item: wall, floor: floor, type: 'balcony_wall' };

    parentGroup.add(group);

    // Register collidable balcony parapet wall bounding box
    const baseY = (parentGroup && parentGroup.position) ? parentGroup.position.y : 0;
    const pad = thickness / 2;
    const box = new THREE.Box3(
        new THREE.Vector3(Math.min(x1, x2) - pad, baseY, Math.min(z1, z2) - pad),
        new THREE.Vector3(Math.max(x1, x2) + pad, baseY + totalHeight, Math.max(z1, z2) + pad)
    );
    collidableWalls.push({
        box: box,
        x1: x1, z1: z1,
        x2: x2, z2: z2,
        baseY: baseY,
        topY: baseY + totalHeight,
        thickness: thickness,
        isDoor: false,
        type: 'balcony_wall'
    });

    return group;
}

function create3DDoor(x1, z1, x2, z2, height, thickness, subType = 'room', parentGroup = houseGroup, material = null, wall = null, floor = null) {
    if (!Number.isFinite(x1) || !Number.isFinite(z1) || !Number.isFinite(x2) || !Number.isFinite(z2)) return;
    const length = Math.hypot(x2 - x1, z2 - z1);
    if (!Number.isFinite(length) || length < 0.1) return;
    const h = Number.isFinite(height) && height > 0 ? height : 5.5;
    const th = Number.isFinite(thickness) && thickness > 0 ? thickness : 0.25;
    const centerX = (x1 + x2) / 2;
    const centerZ = (z1 + z2) / 2;
    const wallAngle = Math.atan2(z2 - z1, x2 - x1);

    const isSteelGate = !!(subType && subType.startsWith('steel_gate_'));
    const isBoundaryGate = isSteelGate || !!(wall && wall.isOuterBoundary);
    const ppfGate = (state.pixelsPerFoot || 15) * 0.5;
    const gateHeightFt = isBoundaryGate
        ? Math.max(4, Math.min(6, Number(wall && wall.gateHeightFt) || Number(state && state.outerBoundary && state.outerBoundary.gateHeightFt) || Math.min(6, h / ppfGate)))
        : 0;
    const doorHeight = isBoundaryGate ? (gateHeightFt * ppfGate) : (h * 0.7);
    const topWallHeight = h - doorHeight;
    if (!isBoundaryGate && topWallHeight > 0.05) {
        const lintelMat = material || new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05 });
        const dIntIdx = getWallInteriorFaceIndex(x1, z1, x2, z2, floor);
        const dExtIdx = dIntIdx === 4 ? 5 : 4;
        const isDoorPart = !!(wall && floor && Array.isArray(floor.partitions) && floor.partitions.includes(wall));
        const lintelMats = wall ? buildWallSurfaceMaterialArray(wall, length, topWallHeight, lintelMat, dIntIdx, dExtIdx, isDoorPart) : lintelMat;
        const topGeo = new THREE.BoxGeometry(length, topWallHeight, th);
        normalizeWallBoxUVs(topGeo, length, topWallHeight, th);
        const topMesh = new THREE.Mesh(topGeo, lintelMats);
        topMesh.position.set(centerX, h - topWallHeight / 2, centerZ);
        topMesh.rotation.y = -wallAngle;
        topMesh.castShadow = true;
        topMesh.receiveShadow = true;
        if (wall) topMesh.userData = { item: wall, floor: floor, type: 'door', interiorFaceIndex: dIntIdx, exteriorFaceIndex: dExtIdx };
        parentGroup.add(topMesh);
    }

    // 1. Architectural Jambs / Stone Gate Pillars
    const frameThick = isBoundaryGate ? Math.max(th * 0.85, 0.75 * ppfGate) : 0.25 * (th / 0.75);
    const frameD = isBoundaryGate ? (th * 1.45) : (th * 1.02);
    const chowkhatMat = isBoundaryGate
        ? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.2 })
        : (getThreeMaterial('pbr_american_walnut_veneer', 6, 6, { repeatX: 0.5, repeatY: 1 }) || getPBRMaterial('wood_grain', 0x451a03, 0.48, 0.06, 1, 1));

    const chowkhatGroup = new THREE.Group();
    chowkhatGroup.position.set(centerX, 0, centerZ);
    chowkhatGroup.rotation.y = -wallAngle;

    const pillarH = isBoundaryGate ? (doorHeight + 0.55 * ppfGate) : doorHeight;
    // Left Jamb / Pillar
    const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(frameThick, pillarH, frameD), chowkhatMat);
    leftJamb.position.set(-length / 2 + frameThick / 2, pillarH / 2, 0);
    leftJamb.castShadow = true;
    leftJamb.receiveShadow = true;
    chowkhatGroup.add(leftJamb);

    // Right Jamb / Pillar
    const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(frameThick, pillarH, frameD), chowkhatMat);
    rightJamb.position.set(length / 2 - frameThick / 2, pillarH / 2, 0);
    rightJamb.castShadow = true;
    rightJamb.receiveShadow = true;
    chowkhatGroup.add(rightJamb);

    if (isBoundaryGate) {
        const capMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.05 });
        const lampMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 0.9, roughness: 0.2 });
        [-length / 2 + frameThick / 2, length / 2 - frameThick / 2].forEach(px => {
            const cap = new THREE.Mesh(new THREE.BoxGeometry(frameThick * 1.18, 0.22 * ppfGate, frameD * 1.18), capMat);
            cap.position.set(px, pillarH + 0.11 * ppfGate, 0);
            cap.castShadow = true;
            const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42 * ppfGate, 0.5 * ppfGate, 0.42 * ppfGate), lampMat);
            lamp.position.set(px, pillarH + 0.47 * ppfGate, 0);
            chowkhatGroup.add(cap, lamp);
        });
    } else {
        // Head Frame Bar (interior/regular doors only)
        const headFrame = new THREE.Mesh(new THREE.BoxGeometry(length, frameThick, frameD), chowkhatMat);
        headFrame.position.set(0, doorHeight - frameThick / 2, 0);
        headFrame.castShadow = true;
        chowkhatGroup.add(headFrame);
    }

    if (wall) chowkhatGroup.userData = { item: wall, floor: floor, type: 'door' };
    parentGroup.add(chowkhatGroup);

    // 2. Door Shutter & Hinged Leaf
    const hingeGroup = new THREE.Group();
    const hx = x1 + Math.cos(wallAngle) * frameThick;
    const hz = z1 + Math.sin(wallAngle) * frameThick;
    hingeGroup.position.set(hx, doorHeight / 2, hz);
    hingeGroup.rotation.y = -wallAngle;
    if (wall) hingeGroup.userData = { item: wall, floor: floor, type: 'door' };

    let doorPanelMesh = null;
    let slidingPanelMesh = null;
    let slideClosedX = 0;
    let slideOpenX = 0;
    let gatePanels = null;
    const leafLen = length - frameThick * 2;
    const leafH = doorHeight - frameThick;

    if (subType === 'channel') {
        const barGeo = new THREE.BoxGeometry(thickness * 0.18, leafH, thickness * 0.18);
        const barMat = getThreeMaterial('pbr_stainless_steel', 2, 6) || new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.24, clearcoat: 0.35, envMapIntensity: 1.4 });
        const compressedLength = Math.min(leafLen * 0.32, 3.0);
        const barCount = Math.max(4, Math.min(10, Math.round(compressedLength / 0.35) + 1));
        for (let i = 0; i < barCount; i++) {
            const bar = new THREE.Mesh(barGeo, barMat);
            bar.position.set(compressedLength * (i / (barCount - 1)), -frameThick / 2, 0);
            bar.castShadow = true;
            if (wall) bar.userData = { item: wall, floor: floor, type: 'door' };
            hingeGroup.add(bar);
        }
    } else if (subType === 'glass_sliding') {
        const alumMat = getThreeMaterial('pbr_stainless_steel', 6, 6) || new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85, clearcoat: 0.4, envMapIntensity: 1.5 });
        const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.42, roughness: 0.05, clearcoat: 1.0 });
        const paneW = leafLen * 0.52;
        slideClosedX = leafLen / 2 + leafLen * 0.24;
        slideOpenX = leafLen / 2 - leafLen * 0.20;
        [-leafLen * 0.24, leafLen * 0.24].forEach((px, idx) => {
            const pGroup = new THREE.Group();
            const g = new THREE.Mesh(new THREE.BoxGeometry(paneW - 0.16, leafH - 0.16, thickness * 0.12), glassMat);
            const fTop = new THREE.Mesh(new THREE.BoxGeometry(paneW, 0.12, thickness * 0.25), alumMat);
            fTop.position.y = leafH / 2 - 0.06;
            const fBot = new THREE.Mesh(new THREE.BoxGeometry(paneW, 0.12, thickness * 0.25), alumMat);
            fBot.position.y = -leafH / 2 + 0.06;
            const fL = new THREE.Mesh(new THREE.BoxGeometry(0.12, leafH, thickness * 0.25), alumMat);
            fL.position.x = -paneW / 2 + 0.06;
            const fR = new THREE.Mesh(new THREE.BoxGeometry(0.12, leafH, thickness * 0.25), alumMat);
            fR.position.x = paneW / 2 - 0.06;
            pGroup.add(g, fTop, fBot, fL, fR);
            pGroup.position.set(leafLen / 2 + px, -frameThick / 2, idx === 0 ? -thickness * 0.12 : thickness * 0.12);
            if (wall) pGroup.userData = { item: wall, floor: floor, type: 'door' };
            hingeGroup.add(pGroup);
            if (idx === 1) slidingPanelMesh = pGroup;
        });
    } else if (isSteelGate) {
        const gateH = doorHeight - 0.15 * ppfGate;
        const gateThick = Math.max(0.14 * ppfGate, th * 0.24);
        const steelMat = new THREE.MeshStandardMaterial({
            color: subType === 'steel_gate_slatted' ? 0x1e293b : 0x26292e,
            metalness: 0.82,
            roughness: 0.34
        });
        const brassMat = new THREE.MeshStandardMaterial({
            color: 0xd4a454,
            metalness: 0.88,
            roughness: 0.24
        });
        const woodMat = getThreeMaterial('pbr_american_walnut_veneer', 4, 4) || new THREE.MeshStandardMaterial({ color: 0x6b3e1f, roughness: 0.45, metalness: 0.08 });

        const buildSteelGatePanel = (pLen) => {
            const pg = new THREE.Group();
            if (subType === 'steel_gate_wood_cnc') {
                const woodPanel = new THREE.Mesh(new THREE.BoxGeometry(pLen * 0.56, gateH * 0.94, gateThick), woodMat);
                woodPanel.position.set(-pLen * 0.21, 0, 0);
                woodPanel.castShadow = true;
                pg.add(woodPanel);
                const frameBarT = new THREE.Mesh(new THREE.BoxGeometry(pLen, 0.14 * ppfGate, gateThick * 1.15), steelMat);
                frameBarT.position.y = gateH * 0.47;
                const frameBarB = new THREE.Mesh(new THREE.BoxGeometry(pLen, 0.14 * ppfGate, gateThick * 1.15), steelMat);
                frameBarB.position.y = -gateH * 0.47;
                pg.add(frameBarT, frameBarB);
                const slotCount = Math.max(3, Math.round((pLen * 0.42) / (0.35 * ppfGate)));
                for (let s = 0; s < slotCount; s++) {
                    const bx = pLen * 0.08 + (s / Math.max(1, slotCount - 1)) * (pLen * 0.40);
                    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12 * ppfGate, gateH * 0.92, gateThick * 0.95), steelMat);
                    bar.position.set(bx, 0, 0);
                    bar.castShadow = true;
                    pg.add(bar);
                }
                const ringMed = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(pLen, gateH) * 0.30, Math.min(pLen, gateH) * 0.30, gateThick * 1.35, 24), brassMat);
                ringMed.rotation.x = Math.PI / 2;
                pg.add(ringMed);
            } else if (subType === 'steel_gate_slatted') {
                const slatCount = Math.max(6, Math.round(gateH / (0.48 * ppfGate)));
                const slatH = (gateH / slatCount) * 0.72;
                for (let s = 0; s < slatCount; s++) {
                    const sy = -gateH * 0.45 + (s / Math.max(1, slatCount - 1)) * (gateH * 0.90);
                    const slat = new THREE.Mesh(new THREE.BoxGeometry(pLen * 0.98, slatH, gateThick), steelMat);
                    slat.position.set(0, sy, 0);
                    slat.castShadow = true;
                    pg.add(slat);
                }
                const vStileL = new THREE.Mesh(new THREE.BoxGeometry(0.16 * ppfGate, gateH, gateThick * 1.25), steelMat);
                vStileL.position.x = -pLen * 0.48;
                const vStileR = new THREE.Mesh(new THREE.BoxGeometry(0.16 * ppfGate, gateH, gateThick * 1.25), steelMat);
                vStileR.position.x = pLen * 0.48;
                pg.add(vStileL, vStileR);
            } else {
                const basePlate = new THREE.Mesh(new THREE.BoxGeometry(pLen * 0.98, gateH * 0.96, gateThick * 0.75), steelMat);
                basePlate.castShadow = true;
                basePlate.receiveShadow = true;
                pg.add(basePlate);
                const ribCount = Math.max(4, Math.round(pLen / (0.62 * ppfGate)));
                for (let r = 0; r < ribCount; r++) {
                    const rx = -pLen * 0.46 + (r / Math.max(1, ribCount - 1)) * (pLen * 0.92);
                    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.12 * ppfGate, gateH * 0.95, gateThick * 1.12), steelMat);
                    rib.position.set(rx, 0, 0);
                    rib.castShadow = true;
                    pg.add(rib);
                }
                const goldBand = new THREE.Mesh(new THREE.BoxGeometry(pLen * 0.98, 0.34 * ppfGate, gateThick * 1.26), brassMat);
                pg.add(goldBand);
                const medR = Math.min(gateH * 0.24, pLen * 0.28);
                const medallion = new THREE.Mesh(new THREE.CylinderGeometry(medR, medR, gateThick * 1.38, 24), brassMat);
                medallion.rotation.x = Math.PI / 2;
                pg.add(medallion);
            }
            if (wall) pg.userData = { item: wall, floor: floor, type: 'door' };
            return pg;
        };

        // Determine inward direction relative to plot polygon so gates NEVER swing onto the road
        let inwardLocalZ = 1;
        if (state.boundaryPolygon && state.boundaryPolygon.length >= 3) {
            const pcx = (state.boundaryPolygon.reduce((s, p) => s + p.x, 0) / state.boundaryPolygon.length) * 0.5;
            const pcz = (state.boundaryPolygon.reduce((s, p) => s + p.y, 0) / state.boundaryPolygon.length) * 0.5;
            const dotIn = (-Math.sin(wallAngle)) * (pcx - centerX) + Math.cos(wallAngle) * (pcz - centerZ);
            inwardLocalZ = dotIn >= 0 ? 1 : -1;
        }
        const inwardRotSign = inwardLocalZ >= 0 ? -1 : 1;

        const openMode = (wall && wall.gateOpenType) || (state.outerBoundary && state.outerBoundary.gateOpenType) || 'double_swing_inward';
        gatePanels = [];

        if (openMode === 'single_slide_left' || openMode === 'single_slide_right' || openMode === 'telescopic_2' || openMode === 'telescopic_3' || openMode === 'biparting_slide') {
            // Ground floor steel slide rail along inner face
            const trackMesh = new THREE.Mesh(new THREE.BoxGeometry(leafLen * 1.9, 0.08 * ppfGate, gateThick * 1.4), steelMat);
            trackMesh.position.set(leafLen * 0.5, -doorHeight / 2 + 0.04 * ppfGate, inwardLocalZ * gateThick * 0.9);
            hingeGroup.add(trackMesh);

            if (openMode === 'biparting_slide') {
                const pW = leafLen * 0.5;
                const pL = buildSteelGatePanel(pW);
                pL.position.set(pW * 0.5, -0.05 * ppfGate, inwardLocalZ * gateThick * 0.8);
                hingeGroup.add(pL);
                gatePanels.push({ node: pL, mode: 'slide', closedX: pW * 0.5, openX: -pW * 0.48, curX: pW * 0.5, targetX: pW * 0.5 });

                const pR = buildSteelGatePanel(pW);
                pR.position.set(leafLen - pW * 0.5, -0.05 * ppfGate, inwardLocalZ * gateThick * 0.8);
                hingeGroup.add(pR);
                gatePanels.push({ node: pR, mode: 'slide', closedX: leafLen - pW * 0.5, openX: leafLen + pW * 0.48, curX: leafLen - pW * 0.5, targetX: leafLen - pW * 0.5 });
                doorPanelMesh = pL;
            } else {
                const count = openMode === 'telescopic_3' ? 3 : (openMode === 'telescopic_2' ? 2 : 1);
                const dirSign = openMode === 'single_slide_right' ? 1 : -1;
                const pW = leafLen / count + (count > 1 ? 0.12 * ppfGate : 0);
                for (let idx = 0; idx < count; idx++) {
                    const pn = buildSteelGatePanel(pW);
                    const cX = (idx + 0.5) * (leafLen / count);
                    const oX = dirSign < 0 ? (-pW * 0.45 + (idx * 0.05 * ppfGate)) : (leafLen + pW * 0.45 - (idx * 0.05 * ppfGate));
                    pn.position.set(cX, -0.05 * ppfGate, inwardLocalZ * (gateThick * (0.7 + idx * 1.15)));
                    hingeGroup.add(pn);
                    gatePanels.push({ node: pn, mode: 'slide', closedX: cX, openX: oX, curX: cX, targetX: cX });
                    if (idx === 0) doorPanelMesh = pn;
                }
            }
        } else if (openMode === 'three_section_wicket') {
            // Section 1: 28% Pedestrian Wicket Leaf + Intermediate Steel Post + 2 Main Vehicle Leaves
            const wicketW = leafLen * 0.28;
            const postW = Math.max(0.28 * ppfGate, frameThick * 0.45);
            const mainSpan = leafLen - wicketW - postW;
            const mainLeafW = mainSpan * 0.5;

            const midPost = new THREE.Mesh(new THREE.BoxGeometry(postW, doorHeight + 0.2 * ppfGate, frameD * 0.85), chowkhatMat);
            midPost.position.set(wicketW + postW * 0.5, 0, 0);
            midPost.castShadow = true;
            hingeGroup.add(midPost);

            const hW = new THREE.Group();
            hW.position.set(0, -0.05 * ppfGate, 0);
            const leafW = buildSteelGatePanel(wicketW);
            leafW.position.x = wicketW * 0.5;
            hW.add(leafW);
            hingeGroup.add(hW);
            gatePanels.push({ node: hW, mode: 'swing', closedAngle: 0, openAngle: inwardRotSign * Math.PI * 0.48, curAngle: 0, targetAngle: 0 });

            const hL = new THREE.Group();
            hL.position.set(wicketW + postW, -0.05 * ppfGate, 0);
            const leafL = buildSteelGatePanel(mainLeafW);
            leafL.position.x = mainLeafW * 0.5;
            hL.add(leafL);
            hingeGroup.add(hL);
            gatePanels.push({ node: hL, mode: 'swing', closedAngle: 0, openAngle: inwardRotSign * Math.PI * 0.48, curAngle: 0, targetAngle: 0 });

            const hR = new THREE.Group();
            hR.position.set(leafLen, -0.05 * ppfGate, 0);
            const leafR = buildSteelGatePanel(mainLeafW);
            leafR.position.x = -mainLeafW * 0.5;
            hR.add(leafR);
            hingeGroup.add(hR);
            gatePanels.push({ node: hR, mode: 'swing', closedAngle: 0, openAngle: -inwardRotSign * Math.PI * 0.48, curAngle: 0, targetAngle: 0 });
            doorPanelMesh = leafL;
        } else {
            // double_swing_inward (default 2-section inward swing)
            const halfW = leafLen * 0.5;
            const hL = new THREE.Group();
            hL.position.set(0, -0.05 * ppfGate, 0);
            const leafL = buildSteelGatePanel(halfW);
            leafL.position.x = halfW * 0.5;
            hL.add(leafL);
            hingeGroup.add(hL);
            gatePanels.push({ node: hL, mode: 'swing', closedAngle: 0, openAngle: inwardRotSign * Math.PI * 0.48, curAngle: 0, targetAngle: 0 });

            const hR = new THREE.Group();
            hR.position.set(leafLen, -0.05 * ppfGate, 0);
            const leafR = buildSteelGatePanel(halfW);
            leafR.position.x = -halfW * 0.5;
            hR.add(leafR);
            hingeGroup.add(hR);
            gatePanels.push({ node: hR, mode: 'swing', closedAngle: 0, openAngle: -inwardRotSign * Math.PI * 0.48, curAngle: 0, targetAngle: 0 });
            doorPanelMesh = leafL;
        }
    } else {
        const isEntrance = (subType === 'entrance' || subType === 'double_panel');
        const woodHex = subType === 'louvered' ? 0xe7e5e4 : (isEntrance ? 0x6b3e1f : 0xa16e3f);
        const panelThickness = thickness * 0.42;
        const doorMat = subType === 'louvered'
            ? (getThreeMaterial('pbr_grey_oak_veneer_01', 6, 6, { color: '#e7e5e4', roughness: 0.55 }) || new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.55, metalness: 0.05 }))
            : (getThreeMaterial(isEntrance ? 'pbr_american_walnut_veneer' : 'pbr_teak_veneer', 6, 6, { repeatX: 1, repeatY: 1 }) || getPBRMaterial('wood_grain', woodHex, 0.44, 0.06, 1, 1));

        const doorPanelGeo = new THREE.BoxGeometry(leafLen, leafH, panelThickness);
        const doorPanel = new THREE.Mesh(doorPanelGeo, doorMat);
        doorPanel.position.set(leafLen / 2, -frameThick / 2, 0);
        doorPanel.castShadow = true;
        doorPanel.receiveShadow = true;
        if (wall) doorPanel.userData = { item: wall, floor: floor, type: 'door' };

        if (subType === 'french_glass') {
            const glassPane = new THREE.Mesh(
                new THREE.BoxGeometry(leafLen * 0.66, leafH * 0.65, panelThickness * 1.15),
                new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.48, roughness: 0.05, clearcoat: 1.0 })
            );
            glassPane.position.set(0, leafH * 0.08, 0);
            doorPanel.add(glassPane);
        } else if (subType === 'louvered') {
            const louverMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45 });
            for (let l = -2; l <= 1; l++) {
                const lv = new THREE.Mesh(new THREE.BoxGeometry(leafLen * 0.68, leafH * 0.04, panelThickness * 1.2), louverMat);
                lv.position.set(0, l * leafH * 0.11 - leafH * 0.08, 0);
                doorPanel.add(lv);
            }
        } else if (isEntrance) {
            const mouldMat = getThreeMaterial('pbr_teak_veneer', 6, 6, { repeatX: 1, repeatY: 1 }) || getPBRMaterial('wood_grain', 0x5c3a21, 0.42, 0.06, 1, 1);
            const m1 = new THREE.Mesh(new THREE.BoxGeometry(leafLen * 0.72, leafH * 0.36, panelThickness * 1.18), mouldMat);
            m1.position.set(0, leafH * 0.22, 0);
            const m2 = new THREE.Mesh(new THREE.BoxGeometry(leafLen * 0.72, leafH * 0.36, panelThickness * 1.18), mouldMat);
            m2.position.set(0, -leafH * 0.22, 0);
            doorPanel.add(m1, m2);
        }

        // Brushed Stainless Steel Mortise Handle
        const handleMat = getThreeMaterial('pbr_stainless_steel', 2, 2) || new THREE.MeshPhysicalMaterial({ color: 0xd1d5db, metalness: 0.88, roughness: 0.22, clearcoat: 0.4, envMapIntensity: 1.5 });
        const plateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08 * leafLen, 0.55 * (leafH / 7), panelThickness * 1.28), handleMat);
        plateMesh.position.set(leafLen * 0.38, -0.05 * leafH, 0);
        const leverMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16 * leafLen, 0.06 * (leafH / 7), panelThickness * 1.65), handleMat);
        leverMesh.position.set(leafLen * 0.34, 0.05 * (leafH / 7), 0);
        doorPanel.add(plateMesh, leverMesh);

        hingeGroup.add(doorPanel);
        doorPanelMesh = doorPanel;
    }
    hingeGroup.name = 'InteractiveDoorPivot_' + interactiveDoors.length;
    const swing2D = (wall && wall.swing === -1) ? -1 : 1;
    const doorSwingAngle = -swing2D * Math.PI * 0.48;
    const doorHingeSide = (wall && wall.hingeSide) ? wall.hingeSide : (swing2D === -1 ? 'right' : 'left');
    let gatePanelsMeta = null;
    if (Array.isArray(gatePanels) && gatePanels.length > 0) {
        gatePanelsMeta = gatePanels.map((pn, idx) => {
            const pName = `GatePanel_${idx}`;
            if (pn && pn.node) pn.node.name = pName;
            return {
                panelName: pName,
                mode: pn.mode,
                closedAngle: pn.closedAngle || 0,
                openAngle: pn.openAngle || 0,
                closedX: pn.closedX || 0,
                openX: pn.openX || 0
            };
        });
    }
    hingeGroup.userData = Object.assign(hingeGroup.userData || {}, {
        isDoorPivot: true,
        entityType: 'door',
        isSliding: subType === 'glass_sliding',
        hingeSide: doorHingeSide,
        hingeDir: -swing2D,
        swingAngle: doorSwingAngle,
        closedRotationY: -wallAngle,
        closedX: slideClosedX,
        openX: slideOpenX,
        gatePanelsMeta: gatePanelsMeta,
        subType: subType
    });
    parentGroup.add(hingeGroup);

    // Register Interactive Door & Collidable Wall Bounding Box
    const baseY = (parentGroup && parentGroup.position) ? parentGroup.position.y : 0;
    const pad = thickness / 2;
    const doorBox = new THREE.Box3(
        new THREE.Vector3(Math.min(x1, x2) - pad, baseY, Math.min(z1, z2) - pad),
        new THREE.Vector3(Math.max(x1, x2) + pad, baseY + doorHeight, Math.max(z1, z2) + pad)
    );

    const doorObj = {
        id: 'door_' + (floor ? (floor.name || '0') : '0') + '_' + Math.round(x1) + '_' + Math.round(z1),
        hingeGroup: hingeGroup,
        doorPanel: doorPanelMesh,
        panels: gatePanels,
        isSliding: subType === 'glass_sliding',
        slidingPanel: slidingPanelMesh,
        closedX: slideClosedX,
        openX: slideOpenX,
        currentSlideX: slideClosedX,
        targetSlideX: slideClosedX,
        baseAngle: -wallAngle,
        swingAngle: doorSwingAngle,
        currentAngle: 0,
        targetAngle: 0,
        isOpen: false,
        x1: x1,
        z1: z1,
        x2: x2,
        z2: z2,
        centerX: centerX,
        centerZ: centerZ,
        baseY: baseY,
        doorHeight: doorHeight,
        thickness: thickness,
        subType: subType,
        box: doorBox,
        _removedWallEntry: null
    };
    interactiveDoors.push(doorObj);

    collidableWalls.push({
        box: doorBox,
        x1: x1,
        z1: z1,
        x2: x2,
        z2: z2,
        baseY: baseY,
        topY: baseY + doorHeight,
        thickness: thickness,
        isDoor: true,
        doorRef: doorObj,
        type: 'door'
    });
}

function create3DWindow(x1, z1, x2, z2, height, thickness, material, parentGroup = houseGroup, wall = null, floor = null) {
    if (!Number.isFinite(x1) || !Number.isFinite(z1) || !Number.isFinite(x2) || !Number.isFinite(z2)) return;
    const length = Math.hypot(x2 - x1, z2 - z1);
    if (!Number.isFinite(length) || length < 0.1) return;
    const h = Number.isFinite(height) && height > 0 ? height : 5.5;
    const th = Number.isFinite(thickness) && thickness > 0 ? thickness : 0.25;
    const centerX = (x1 + x2) / 2;
    const centerZ = (z1 + z2) / 2;
    const angle = Math.atan2(z2 - z1, x2 - x1);

    const sub = (wall && wall.subType) || 'casement';
    const ppfWin = (state.pixelsPerFoot || 15) * 0.5;
    const baseBottomH = sub === 'washroom' ? h * 0.56 : (sub === 'french_full' ? h * 0.14 : h * 0.3);
    const glassHeight = sub === 'washroom' ? h * 0.22 : (sub === 'french_full' ? h * 0.68 : h * 0.42);
    const elevOffset3D = (wall && Number.isFinite(Number(wall.elevationFt))) ? (Number(wall.elevationFt) * ppfWin) : 0;
    const bottomHeight = Math.max(0.25 * ppfWin, Math.min(h - glassHeight - 0.2, baseBottomH + elevOffset3D));
    const topHeight = Math.max(0.2, h - bottomHeight - glassHeight);

    const wIntIdx = getWallInteriorFaceIndex(x1, z1, x2, z2, floor);
    const wExtIdx = wIntIdx === 4 ? 5 : 4;
    const isWinPart = !!(wall && floor && Array.isArray(floor.partitions) && floor.partitions.includes(wall));
    const winBottomMats = wall ? buildWallSurfaceMaterialArray(wall, length, bottomHeight, material, wIntIdx, wExtIdx, isWinPart) : material;
    const bottomGeo = new THREE.BoxGeometry(length, bottomHeight, th);
    normalizeWallBoxUVs(bottomGeo, length, bottomHeight, th);
    const bottomMesh = new THREE.Mesh(bottomGeo, winBottomMats);
    bottomMesh.position.set(centerX, bottomHeight / 2, centerZ);
    bottomMesh.rotation.y = -angle;
    bottomMesh.castShadow = true;
    bottomMesh.receiveShadow = true;
    if (wall) bottomMesh.userData = { item: wall, floor: floor, type: 'window', interiorFaceIndex: wIntIdx, exteriorFaceIndex: wExtIdx };

    // Continuous 4-inch white skirting/baseboard trim under windows so wall baseboard never breaks
    if (bottomHeight > 0.35 * ppfWin) {
        const wSkirtH = 0.32 * ppfWin;
        const wSkirtTh = th + 0.07 * ppfWin;
        const wSkirtMat = new THREE.MeshStandardMaterial({ color: 0xe5e0d8, roughness: 0.45, metalness: 0.05 });
        const wSkirtMesh = new THREE.Mesh(new THREE.BoxGeometry(length + 0.02, wSkirtH, wSkirtTh), wSkirtMat);
        wSkirtMesh.position.set(centerX, wSkirtH / 2, centerZ);
        wSkirtMesh.rotation.y = -angle;
        wSkirtMesh.castShadow = true;
        wSkirtMesh.receiveShadow = true;
        if (wall) wSkirtMesh.userData = { item: wall, floor: floor, type: 'window' };
        parentGroup.add(wSkirtMesh);
    }

    // Projecting Exterior Marble Sill Ledge
    const sillMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.05 });
    const sillSlab = new THREE.Mesh(new THREE.BoxGeometry(length + 0.3, 0.18 * (h / 11), th * 1.25), sillMat);
    sillSlab.position.set(centerX, bottomHeight, centerZ);
    sillSlab.rotation.y = -angle;
    sillSlab.castShadow = true;

    // Open Perimeter Window Frame (Top, Bottom, Left, Right) so glass is never blocked!
    const winGroup = new THREE.Group();
    winGroup.position.set(centerX, bottomHeight + glassHeight / 2, centerZ);
    winGroup.rotation.y = -angle;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.28 });
    const fBar = 0.14 * (th / 0.75 + 0.5);
    const fDepth = th * 0.45;
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(length, fBar, fDepth), frameMat);
    fTop.position.y = glassHeight / 2 - fBar / 2;
    const fBot = new THREE.Mesh(new THREE.BoxGeometry(length, fBar, fDepth), frameMat);
    fBot.position.y = -glassHeight / 2 + fBar / 2;
    const fLeft = new THREE.Mesh(new THREE.BoxGeometry(fBar, glassHeight, fDepth), frameMat);
    fLeft.position.x = -length / 2 + fBar / 2;
    const fRight = new THREE.Mesh(new THREE.BoxGeometry(fBar, glassHeight, fDepth), frameMat);
    fRight.position.x = length / 2 - fBar / 2;
    winGroup.add(fTop, fBot, fLeft, fRight);

    const glassMat = new THREE.MeshPhysicalMaterial({
        color: sub === 'washroom' ? 0xdbeafe : 0x87ceeb,
        metalness: 0.05,
        roughness: sub === 'washroom' ? 0.55 : 0.05,
        transparent: true,
        opacity: sub === 'washroom' ? 0.72 : 0.38,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1
    });
    const glassMesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, length - fBar * 2), Math.max(0.2, glassHeight - fBar * 2), th * 0.1), glassMat);
    winGroup.add(glassMesh);

    if (sub === 'washroom') {
        // Frosted glass louvers + circular exhaust fan ring
        for (let l = -1; l <= 1; l++) {
            const louver = new THREE.Mesh(new THREE.BoxGeometry(length * 0.55, 0.06, th * 0.3), frameMat);
            louver.position.set(-length * 0.16, l * glassHeight * 0.22, 0);
            louver.rotation.x = 0.35;
            winGroup.add(louver);
        }
        const fanRing = new THREE.Mesh(new THREE.TorusGeometry(Math.min(length, glassHeight) * 0.28, 0.06, 8, 20), frameMat);
        fanRing.position.set(length * 0.24, 0, 0);
        winGroup.add(fanRing);
    } else if (sub === 'bay_3') {
        [-length / 6, length / 6].forEach(mx => {
            const m = new THREE.Mesh(new THREE.BoxGeometry(fBar * 0.8, glassHeight, fDepth * 0.9), frameMat);
            m.position.x = mx;
            winGroup.add(m);
        });
    } else if (sub === 'sliding_2') {
        const midBar = new THREE.Mesh(new THREE.BoxGeometry(fBar * 0.9, glassHeight, fDepth), frameMat);
        winGroup.add(midBar);
    } else if (sub === 'french_full') {
        const midBar = new THREE.Mesh(new THREE.BoxGeometry(fBar * 0.85, glassHeight, fDepth), frameMat);
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(length, fBar * 0.8, fDepth * 0.85), frameMat);
        winGroup.add(midBar, hBar);
    } else {
        const mullionMesh = new THREE.Mesh(new THREE.BoxGeometry(fBar * 0.85, glassHeight, fDepth * 0.9), frameMat);
        winGroup.add(mullionMesh);
    }

    winGroup.traverse(obj => {
        if (wall) obj.userData = { item: wall, floor: floor, type: 'window' };
    });

    const winTopMats = wall ? buildWallSurfaceMaterialArray(wall, length, topHeight, material, wIntIdx, wExtIdx, isWinPart) : material;
    const topGeo = new THREE.BoxGeometry(length, topHeight, th);
    normalizeWallBoxUVs(topGeo, length, topHeight, th);
    const topMesh = new THREE.Mesh(topGeo, winTopMats);
    topMesh.position.set(centerX, height - topHeight / 2, centerZ);
    topMesh.rotation.y = -angle;
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    if (wall) topMesh.userData = { item: wall, floor: floor, type: 'window', interiorFaceIndex: wIntIdx, exteriorFaceIndex: wExtIdx };

    parentGroup.add(bottomMesh, sillSlab, winGroup, topMesh);

    // Register collidable window bounding box (sill & frame block walking through)
    const baseY = (parentGroup && parentGroup.position) ? parentGroup.position.y : 0;
    const pad = thickness / 2;
    const box = new THREE.Box3(
        new THREE.Vector3(Math.min(x1, x2) - pad, baseY, Math.min(z1, z2) - pad),
        new THREE.Vector3(Math.max(x1, x2) + pad, baseY + height, Math.max(z1, z2) + pad)
    );
    collidableWalls.push({
        box: box,
        x1: x1, z1: z1,
        x2: x2, z2: z2,
        baseY: baseY,
        topY: baseY + height,
        thickness: thickness,
        isDoor: false,
        type: 'window'
    });
}

function switchView(view) {
    const btn2D = document.getElementById('view-2d');
    const btnElev = document.getElementById('view-elevation');
    const btnStudio = document.getElementById('view-elevation-studio');
    const btnModeling = document.getElementById('view-modeling-studio');
    const btn3D = document.getElementById('view-3d');
    const btnWalk = document.getElementById('view-walk');
    const canvasCont = document.getElementById('canvas-container');
    const elevCont = document.getElementById('elevation-container');
    const studioCont = document.getElementById('elevation-studio-view');
    const modelingCont = document.getElementById('modeling-studio-view');
    const webglCont = document.getElementById('webgl-container');
    const zoomControls = document.getElementById('zoom-controls');
    const instructions = document.getElementById('walk-instructions');
    const sidebarEl = document.getElementById('workspace-sidebar');

    if (sidebarEl) {
        if (view === 'elevation_studio' || view === 'modeling_studio') sidebarEl.classList.add('hidden');
        else sidebarEl.classList.remove('hidden');
    }

    if (studioCont && view !== 'elevation_studio') {
        studioCont.classList.add('hidden');
        studioCont.style.display = 'none';
    }
    if (modelingCont && view !== 'modeling_studio') {
        modelingCont.classList.add('hidden');
        modelingCont.style.display = 'none';
    }
    if (btnStudio && view !== 'elevation_studio') {
        btnStudio.className = "px-2.5 py-1.5 bg-white text-cyan-700 hover:bg-cyan-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
    }
    if (btnModeling && view !== 'modeling_studio') {
        btnModeling.className = "px-2.5 py-1.5 bg-white text-amber-700 hover:bg-amber-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
    }

    if (view !== 'walk' && isWalkthroughMode) {
        if (walkthroughControls && walkthroughControls.isLocked) walkthroughControls.unlock();
        isWalkthroughMode = false;
        if (orbitControls) orbitControls.enabled = true;
    }

    if (view !== 'walk') {
        const doorHud = document.getElementById('door-interaction-hud');
        if (doorHud) doorHud.style.display = 'none';
        activeNearestDoor = null;
    }

    if (view !== '3d') {
        deselect3DObject();
    }

    if (view === '2d') {
        state.currentView = '2d';
        if (btn2D) btn2D.className = "px-2.5 py-1.5 bg-blue-600 text-white text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnElev) btnElev.className = "px-2.5 py-1.5 bg-white text-indigo-700 hover:bg-indigo-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btn3D) btn3D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnWalk) btnWalk.className = "px-2.5 py-1.5 bg-white text-purple-700 hover:bg-purple-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (canvasCont) canvasCont.style.display = 'block';
        if (elevCont) { elevCont.classList.add('hidden'); elevCont.style.display = 'none'; }
        if (webglCont) webglCont.style.display = 'none';
        if (zoomControls) zoomControls.style.display = 'flex';
        if (instructions) instructions.style.display = 'none';
        if (typeof resizeCanvas === 'function') resizeCanvas();
        if (typeof draw2D === 'function') draw2D(true);
    } else if (view === 'elevation') {
        state.currentView = 'elevation';
        if (btn2D) btn2D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnElev) btnElev.className = "px-2.5 py-1.5 bg-indigo-600 text-white border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btn3D) btn3D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnWalk) btnWalk.className = "px-2.5 py-1.5 bg-white text-purple-700 hover:bg-purple-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (canvasCont) canvasCont.style.display = 'none';
        if (elevCont) { elevCont.classList.remove('hidden'); elevCont.style.display = 'flex'; }
        if (webglCont) webglCont.style.display = 'none';
        if (zoomControls) zoomControls.style.display = 'none';
        if (instructions) instructions.style.display = 'none';
        if (typeof renderActiveElevation === 'function') renderActiveElevation();
    } else if (view === 'elevation_studio') {
        state.currentView = 'elevation_studio';
        if (btn2D) btn2D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnElev) btnElev.className = "px-2.5 py-1.5 bg-white text-indigo-700 hover:bg-indigo-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnStudio) btnStudio.className = "px-2.5 py-1.5 bg-cyan-600 text-white border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btn3D) btn3D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnWalk) btnWalk.className = "px-2.5 py-1.5 bg-white text-purple-700 hover:bg-purple-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (canvasCont) canvasCont.style.display = 'none';
        if (elevCont) { elevCont.classList.add('hidden'); elevCont.style.display = 'none'; }
        if (webglCont) webglCont.style.display = 'none';
        if (zoomControls) zoomControls.style.display = 'none';
        if (instructions) instructions.style.display = 'none';
        if (studioCont) {
            studioCont.classList.remove('hidden');
            studioCont.style.display = 'flex';
        }
        if (window.ElevationStudio && typeof window.ElevationStudio.init === 'function') {
            window.ElevationStudio.init();
        }
    } else if (view === 'modeling_studio') {
        state.currentView = 'modeling_studio';
        if (btn2D) btn2D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnElev) btnElev.className = "px-2.5 py-1.5 bg-white text-indigo-700 hover:bg-indigo-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnModeling) btnModeling.className = "px-2.5 py-1.5 bg-amber-500 text-white border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btn3D) btn3D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnWalk) btnWalk.className = "px-2.5 py-1.5 bg-white text-purple-700 hover:bg-purple-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (canvasCont) canvasCont.style.display = 'none';
        if (elevCont) { elevCont.classList.add('hidden'); elevCont.style.display = 'none'; }
        if (webglCont) webglCont.style.display = 'none';
        if (zoomControls) zoomControls.style.display = 'none';
        if (instructions) instructions.style.display = 'none';
        if (modelingCont) {
            modelingCont.classList.remove('hidden');
            modelingCont.style.display = 'flex';
        }
        if (window.ModelingStudio && typeof window.ModelingStudio.init === 'function') {
            if (typeof window.runWithVastuLoader === 'function') {
                window.runWithVastuLoader('Opening Modeling Studio...', () => window.ModelingStudio.init());
            } else {
                window.ModelingStudio.init();
            }
        }
    } else if (view === '3d') {
        state.currentView = '3d';
        if (!is3DInitialized && typeof init3D === 'function') init3D();
        if (btn2D) btn2D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnElev) btnElev.className = "px-2.5 py-1.5 bg-white text-indigo-700 hover:bg-indigo-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btn3D) btn3D.className = "px-2.5 py-1.5 bg-blue-600 text-white border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnWalk) btnWalk.className = "px-2.5 py-1.5 bg-white text-purple-700 hover:bg-purple-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (canvasCont) canvasCont.style.display = 'none';
        if (elevCont) { elevCont.classList.add('hidden'); elevCont.style.display = 'none'; }
        if (webglCont) webglCont.style.display = 'block';
        if (zoomControls) zoomControls.style.display = 'none';
        if (instructions) instructions.style.display = 'none';

        if (state.is3DDirty || !houseGroup || houseGroup.children.length === 0) {
            if (typeof window.showVastuLoader === 'function') window.showVastuLoader('Building 3D Orbit Scene...');
            try {
                generate3D(true);
            } finally {
                if (typeof window.hideVastuLoader === 'function') requestAnimationFrame(() => window.hideVastuLoader());
            }
        }
        window._needs3DRender = true;
        if (camera && orbitControls && renderer && webglCont) {
            if (!window._3dCameraInitialized) {
                window._3dCameraInitialized = true;
                const scale = 0.5;
                const ppf3D = state.pixelsPerFoot * scale;
                const totalHeight = (typeof getFloorBaseElevation3D === 'function' && state.floors)
                    ? getFloorBaseElevation3D(state.floors.length)
                    : ((state.floors && state.floors.length) || 1) * (Number(state.wallHeightFt) || 11) * ppf3D;
                camera.position.set(0, Math.max(150, totalHeight * 1.5 + 80), Math.max(220, totalHeight * 1.8 + 100));
                orbitControls.target.set(0, totalHeight / 2, 0);
            }
            orbitControls.update();
            const wWidth = webglCont.clientWidth || (window.innerWidth - 384);
            const wHeight = webglCont.clientHeight || window.innerHeight;
            camera.aspect = wWidth / (wHeight || 1);
            camera.updateProjectionMatrix();
            renderer.setSize(wWidth, wHeight);
        }
    } else if (view === 'walk') {
        state.currentView = 'walk';
        if (!is3DInitialized && typeof init3D === 'function') init3D();
        if (typeof deselect3DObject === 'function') deselect3DObject();
        if (btn2D) btn2D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnElev) btnElev.className = "px-2.5 py-1.5 bg-white text-indigo-700 hover:bg-indigo-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btn3D) btn3D.className = "px-2.5 py-1.5 bg-white text-gray-600 hover:bg-gray-50 border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (btnWalk) btnWalk.className = "px-2.5 py-1.5 bg-purple-600 text-white border-l border-gray-200 text-[11px] font-bold flex items-center transition cursor-pointer whitespace-nowrap";
        if (canvasCont) canvasCont.style.display = 'none';
        if (elevCont) { elevCont.classList.add('hidden'); elevCont.style.display = 'none'; }
        if (webglCont) webglCont.style.display = 'block';
        if (zoomControls) zoomControls.style.display = 'none';
        if (instructions) instructions.style.display = 'flex';

        if (state.is3DDirty || !houseGroup || houseGroup.children.length === 0) {
            if (typeof window.showVastuLoader === 'function') window.showVastuLoader('Building 3D Orbit Scene...');
            try {
                generate3D(true);
            } finally {
                if (typeof window.hideVastuLoader === 'function') requestAnimationFrame(() => window.hideVastuLoader());
            }
        }
        window._needs3DRender = true;

        if (camera && renderer && webglCont) {
            const wWidth = webglCont.clientWidth || (window.innerWidth - 384);
            const wHeight = webglCont.clientHeight || window.innerHeight;
            camera.aspect = wWidth / (wHeight || 1);
            camera.updateProjectionMatrix();
            renderer.setSize(wWidth, wHeight);

            if (orbitControls) orbitControls.enabled = false;
            moveForward = false; moveBackward = false; moveLeft = false; moveRight = false;
            if (velocity) velocity.set(0, 0, 0);

            const scale = 0.5;
            const ppf3D = state.pixelsPerFoot * scale;
            const currentFloorIdx = state.currentFloorIndex || 0;
            const currentBaseY = (typeof getFloorBaseElevation3D === 'function') ? getFloorBaseElevation3D(currentFloorIdx) : 0;
            playerBaseY = currentBaseY;

            // Spawn at the house entrance where it meets the road, facing inward toward the house
            const curFl = (state.floors && state.floors[currentFloorIdx]) || state;
            let entX = 0, entZ = 0;
            let outX = 0, outZ = 1;

            // 1. Check boundary polygon edge matching main door / road side
            const poly = state.boundaryPolygon || [];
            if (poly.length >= 4) {
                const pCentX = (poly.reduce((s, p) => s + p.x, 0) / poly.length) * scale;
                const pCentZ = (poly.reduce((s, p) => s + p.y, 0) / poly.length) * scale;
                const dSide = state.door || 'front';
                let eA = poly[0], eB = poly[1];
                if (dSide === 'right') { eA = poly[1]; eB = poly[2]; }
                else if (dSide === 'back') { eA = poly[2]; eB = poly[3]; }
                else if (dSide === 'left') { eA = poly[3]; eB = poly[0]; }
                entX = ((eA.x + eB.x) * 0.5) * scale;
                entZ = ((eA.y + eB.y) * 0.5) * scale;
                const vx = entX - pCentX, vz = entZ - pCentZ;
                const vLen = Math.hypot(vx, vz) || 1;
                outX = vx / vLen;
                outZ = vz / vLen;
            }

            // 2. If an actual entrance door (or front door) exists on this floor, align X/Z to that door
            const allSegs = [...(curFl.outerWalls || []), ...(curFl.partitions || [])];
            const mainDoor = allSegs.find(w => w && w.type === 'door' && w.subType === 'entrance')
                || allSegs.find(w => w && w.type === 'door');
            if (mainDoor && Number.isFinite(mainDoor.x1) && Number.isFinite(mainDoor.x2)) {
                entX = ((mainDoor.x1 + mainDoor.x2) * 0.5) * scale;
                entZ = ((mainDoor.y1 + mainDoor.y2) * 0.5) * scale;
            }

            const spawnDist = (state.compound && state.compound.enabled) ? ((state.compound.setbacks?.front || 5) + 8.0) * ppf3D : (9.0 * ppf3D);
            const spawnX = entX + outX * spawnDist;
            const spawnZ = entZ + outZ * spawnDist;
            const safeSpawn = findSafeSpawnPosition(spawnX, spawnZ, playerBaseY, 0.72 * ppf3D, ppf3D);
            const eyeHeight = currentBaseY + 5.5 * ppf3D;
            camera.position.set(safeSpawn.x, eyeHeight, safeSpawn.z);
            camera.rotation.order = 'YXZ';
            const lookYaw = Math.atan2(-(entX - safeSpawn.x), -(entZ - safeSpawn.z));
            camera.rotation.set(0, lookYaw, 0);

            isWalkthroughMode = true;
            if (walkthroughControls) walkthroughControls.lock();
        }
    }
}

// ----------------------------------------------------------------------------
// 3D Direct Manipulation & Transform Gizmo Engine
// ----------------------------------------------------------------------------

function buildGizmoMesh() {
    const group = new THREE.Group();
    group.name = "transformGizmo3D";
    group.visible = false;
    group.renderOrder = 999;

    const arrowLen = 14;
    const arrowRadius = 0.55;
    const coneLen = 3.6;
    const coneRadius = 1.4;

    const makeMat = (hex) => new THREE.MeshBasicMaterial({
        color: hex,
        depthTest: false,
        transparent: true,
        opacity: 0.92
    });
    const redMat = makeMat(0xef4444);   // X: Left / Right
    const greenMat = makeMat(0x22c55e); // Y: Up / Down
    const blueMat = makeMat(0x3b82f6);  // Z: Front / Back
    const goldMat = makeMat(0xf59e0b);

    function createArrow(axis, dir, colorMat, actionName) {
        const arrowGroup = new THREE.Group();
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(arrowRadius, arrowRadius, arrowLen, 12), colorMat);
        const head = new THREE.Mesh(new THREE.ConeGeometry(coneRadius, coneLen, 16), colorMat);
        stem.renderOrder = 999;
        head.renderOrder = 999;

        if (axis === 'x') {
            stem.rotation.z = -dir * Math.PI / 2;
            stem.position.x = dir * (arrowLen / 2);
            head.rotation.z = -dir * Math.PI / 2;
            head.position.x = dir * (arrowLen + coneLen / 2);
        } else if (axis === 'y') {
            if (dir < 0) {
                stem.rotation.z = Math.PI;
                head.rotation.z = Math.PI;
            }
            stem.position.y = dir * (arrowLen / 2);
            head.position.y = dir * (arrowLen + coneLen / 2);
        } else if (axis === 'z') {
            stem.rotation.x = dir * Math.PI / 2;
            stem.position.z = dir * (arrowLen / 2);
            head.rotation.x = dir * Math.PI / 2;
            head.position.z = dir * (arrowLen + coneLen / 2);
        }

        stem.userData = { isGizmo: true, action: actionName, axis };
        head.userData = { isGizmo: true, action: actionName, axis };
        arrowGroup.add(stem, head);
        arrowGroup.userData = { isGizmo: true, action: actionName, axis };
        return arrowGroup;
    }

    const arrowRight = createArrow('x', 1, redMat, 'right');
    const arrowUp = createArrow('y', 1, greenMat, 'up');
    const arrowFront = createArrow('z', 1, blueMat, 'front');

    const ringGeo = new THREE.TorusGeometry(4.0, 0.45, 12, 32);
    ringGeo.rotateX(Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, goldMat);
    ringMesh.renderOrder = 999;
    ringMesh.userData = { isGizmo: true, action: 'rotate' };

    const sphereGeo = new THREE.SphereGeometry(1.25, 16, 16);
    const sphereMesh = new THREE.Mesh(sphereGeo, goldMat);
    sphereMesh.renderOrder = 999;
    sphereMesh.userData = { isGizmo: true, action: 'center' };

    group.add(arrowRight, arrowUp, arrowFront, ringMesh, sphereMesh);
    return group;
}

function getObject3DCenter(item, floor) {
    const scale = 0.5;
    const ppf3D = state.pixelsPerFoot * scale;
    const wallHeight = ((floor && Number(floor.wallHeightFt) > 0) ? Number(floor.wallHeightFt) : (Number(state.wallHeightFt) || 11)) * ppf3D;

    let floorIdx = 0;
    if (state.floors && floor) {
        const idx = state.floors.indexOf(floor);
        if (idx >= 0) floorIdx = idx;
    } else if (state.currentFloorIndex !== undefined) {
        floorIdx = state.currentFloorIndex;
    }
    const plinthY3D = Math.max(0, Number(state.plinthHeightFt) || 0) * ppf3D;
    const baseY = (typeof getFloorBaseElevation3D === 'function') ? Math.max(plinthY3D, getFloorBaseElevation3D(floorIdx)) : (plinthY3D + floorIdx * (wallHeight + 0.75 * ppf3D));

    if (item && (item._kind === 'sink' || item._kind === 'hob') && item._parentSlab) {
        const slab = item._parentSlab;
        const angle = Math.atan2((slab.y2 || 0) - (slab.y1 || 0), (slab.x2 || 0) - (slab.x1 || 0));
        const slabWidth = 2 * ppf3D;
        const p3 = (item.posPx || 0) * scale;
        const off3 = (item.offsetPx || 0) * scale;
        const isL = slab.subType === 'l_shape';
        const lx = (item.arm === 'armB' && isL) ? (slabWidth / 2 + off3) : p3;
        const lz = (item.arm === 'armB' && isL) ? p3 : (slabWidth / 2 + off3);
        const wx = (slab.x1 || 0) * scale + lx * Math.cos(angle) - lz * Math.sin(angle);
        const wz = (slab.y1 || 0) * scale + lx * Math.sin(angle) + lz * Math.cos(angle);
        return { x: wx, y: baseY + 3.08 * ppf3D, z: wz };
    }

    let cx = 0, cz = 0;
    if (item.x !== undefined && item.y !== undefined) {
        cx = item.x * scale;
        cz = item.y * scale;
    } else if (item.x1 !== undefined && item.x2 !== undefined) {
        cx = ((item.x1 + item.x2) / 2) * scale;
        cz = ((item.y1 + item.y2) / 2) * scale;
    }

    let elevation = 6 * ppf3D;
    if (item.type === 'balcony_wall') {
        elevation = (item.heightFt || 3) * ppf3D + 2;
    } else if (item.type === 'asset_stair') {
        elevation = 5.5 * ppf3D;
    } else if (item.type === 'asset_lift') {
        elevation = 4.5 * ppf3D;
    } else if (item.type === 'furn_bed' || item.type === 'furn_sofa' || item.type === 'furn_car') {
        elevation = 2.5 * ppf3D + 2;
    } else if (item.type === 'mep_ceiling_fan') {
        elevation = wallHeight - 0.7 * ppf3D;
    } else if (item.type === 'mep_light_ceiling') {
        elevation = wallHeight - 0.3 * ppf3D;
    } else if (item.type === 'mep_wall_ac') {
        elevation = wallHeight - 1.8 * ppf3D;
    } else if (item.type === 'mep_exhaust_fan') {
        elevation = wallHeight - 1.5 * ppf3D;
    } else if (item.type === 'mep_geyser') {
        elevation = 6.5 * ppf3D;
    } else if (item.type === 'mep_water_purifier') {
        elevation = 5.0 * ppf3D;
    } else if (item.type === 'mep_power_socket') {
        elevation = 2.0 * ppf3D;
    } else if (item.type === 'mep_washing_machine' || item.type === 'mep_inverter_ups') {
        elevation = 1.4 * ppf3D;
    } else if (item.type === 'mep_switchboard') {
        elevation = 4.0 * ppf3D;
    } else if (item.type === 'mep_mcb_box') {
        elevation = 5.0 * ppf3D;
    } else if (item.type === 'mep_overhead_tank') {
        const totalFloors = (state.floors && state.floors.length > 0) ? state.floors.length : 1;
        return { x: cx, y: (totalFloors * (wallHeight + 0.75 * ppf3D)) + 2.5 * ppf3D, z: cz };
    } else if (item.type === 'mep_septic_tank') {
        return { x: cx, y: 0.5 * ppf3D, z: cz };
    } else if (item.type === 'mep_wc' || item.type === 'mep_drain_trap') {
        elevation = 1.0 * ppf3D;
    } else if (item.type && item.type.startsWith('mep_')) {
        elevation = 2.8 * ppf3D;
    }

    const extraElev = (Number(item.elevationFt) || 0) * ppf3D;
    return { x: cx, y: baseY + elevation + extraElev, z: cz };
}

function update3DGizmoPosition() {
    if (!gizmoGroup) return;
    if (!selected3DItem) {
        gizmoGroup.visible = false;
        return;
    }
    const roots = (typeof getSelected3DSceneRoots === 'function') ? getSelected3DSceneRoots() : [];
    const box = new THREE.Box3();
    for (let i = 0; i < roots.length; i++) {
        roots[i].updateMatrixWorld(true);
        box.expandByObject(roots[i]);
    }
    if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        gizmoGroup.position.copy(center);
        const maxDim = Math.max(size.x, size.y, size.z);
        const targetRadius = Math.max(4.5, Math.min(24, maxDim * 0.72));
        gizmoGroup.scale.setScalar(targetRadius / 17.6);
    } else {
        const center = getObject3DCenter(selected3DItem, selected3DFloor);
        gizmoGroup.position.set(center.x, center.y, center.z);
        gizmoGroup.scale.setScalar(1.0);
    }
    gizmoGroup.visible = true;
}

function select3DObject(item, floor, type) {
    if (!item) return;
    selected3DItem = item;
    selected3DFloor = floor;
    selected3DType = type || item.type;

    update3DGizmoPosition();

    // Show and configure the 3D HUD
    const hud = document.getElementById('gizmo-3d-hud');
    if (hud) hud.classList.remove('hidden');

    const titleEl = document.getElementById('gizmo-obj-title');
    const subtitleEl = document.getElementById('gizmo-obj-subtitle');
    const iconEl = document.getElementById('gizmo-obj-icon');
    const balconyControls = document.getElementById('gizmo-height-container');
    const stairControls = document.getElementById('gizmo-stair-controls');
    const pillarControls = document.getElementById('gizmo-pillar-controls');
    const openingControls = document.getElementById('gizmo-opening-controls');
    const wallControls = document.getElementById('gizmo-wall-controls');
    const lightControls = document.getElementById('gizmo-light-controls');
    const slabControls = document.getElementById('gizmo-slab-controls');
    const appControls = document.getElementById('gizmo-appliance-controls');
    const almiraControls = document.getElementById('gizmo-almira-controls');
    const baseSlabControls = document.getElementById('gizmo-baseslab-controls');
    const gStairVoidText = document.getElementById('g-stair-void-text');

    if (openingControls) openingControls.classList.add('hidden');
    if (wallControls) wallControls.classList.add('hidden');
    if (lightControls) lightControls.classList.add('hidden');
    if (slabControls) slabControls.classList.add('hidden');
    if (appControls) appControls.classList.add('hidden');
    if (almiraControls) almiraControls.classList.add('hidden');
    if (baseSlabControls) baseSlabControls.classList.add('hidden');
    if (typeof closeWallPaintPanel === 'function' && type !== 'wall') {
        closeWallPaintPanel();
    }

    let title = 'Selected Object';
    let iconClass = 'fa-cube';

    if (item.type === 'balcony_wall') {
        const h = item.heightFt || 3;
        title = `Balcony Wall (${h} ft)`;
        iconClass = 'fa-bars-staggered';
        if (balconyControls) balconyControls.classList.remove('hidden');
        if (stairControls) stairControls.classList.add('hidden');
        if (pillarControls) pillarControls.classList.add('hidden');
        const bStyleSel = document.getElementById('g-balcony-style');
        if (bStyleSel) bStyleSel.value = item.style || 'solid_parapet';
        [2, 2.5, 3, 3.5, 4].forEach(val => {
            const idStr = 'g-btn-h-' + String(val).replace('.', '_');
            const b = document.getElementById(idStr);
            if (b) {
                if (Math.abs(val - parseFloat(h)) < 0.1) {
                    b.className = "px-2 py-1 rounded bg-sky-600 text-white font-bold transition text-[11px] cursor-pointer shadow-xs";
                } else {
                    b.className = "px-2 py-1 rounded bg-gray-100 text-gray-700 font-bold hover:bg-sky-100 transition text-[11px] cursor-pointer";
                }
            }
            runningFloorBaseY += wallHeight + slabThickness;
        });
    } else if (item.type === 'asset_stair') {
        if (balconyControls) balconyControls.classList.add('hidden');
        if (stairControls) stairControls.classList.remove('hidden');
        if (pillarControls) pillarControls.classList.add('hidden');
        const lName = (item.layout || 'u_shape').toUpperCase().replace('_', '-');
        title = `Staircase (${lName}, 11 ft)`;
        iconClass = 'fa-stairs';
        if (gStairVoidText) gStairVoidText.innerText = item.autoCutout !== false ? 'Void: ON' : 'Void: OFF';
    } else if (item.type === 'asset_pillar') {
        if (balconyControls) balconyControls.classList.add('hidden');
        if (stairControls) stairControls.classList.add('hidden');
        if (pillarControls) pillarControls.classList.remove('hidden');
        const pColInp = document.getElementById('g-pillar-color');
        if (pColInp) pColInp.value = item.customColor || '#64748b';
        const pName = item.subType === 'circle' ? `Circular Column (ø${item.diameter || 1.5}')` : `Structural Pillar (${item.w || 1}x${item.d || 2}')`;
        title = pName;
        iconClass = 'fa-monument';
    } else if (item.type && item.type.startsWith('mep_')) {
        if (balconyControls) balconyControls.classList.add('hidden');
        if (stairControls) stairControls.classList.add('hidden');
        if (pillarControls) pillarControls.classList.add('hidden');
        const mepInfo = (typeof MEP_CATALOG !== 'undefined') ? MEP_CATALOG[item.type] : null;
        title = mepInfo ? mepInfo.name : 'MEP Fixture';
        iconClass = mepInfo ? mepInfo.icon : 'fa-bolt';
        if (item.type === 'mep_light_ceiling' && lightControls) {
            lightControls.classList.remove('hidden');
            const onBtn = document.getElementById('g-light-on');
            const intInp = document.getElementById('g-light-intensity');
            const colInp = document.getElementById('g-light-color');
            const rngInp = document.getElementById('g-light-range');
            if (onBtn) onBtn.textContent = item.lightOn !== false ? 'ON' : 'OFF';
            if (intInp) intInp.value = String(item.lightIntensity !== undefined ? item.lightIntensity : 0.65);
            if (colInp) colInp.value = item.lightColor || '#ffedd5';
            if (rngInp) rngInp.value = String(item.lightRange !== undefined ? item.lightRange : 42);
        }
    } else {
        if (balconyControls) balconyControls.classList.add('hidden');
        if (stairControls) stairControls.classList.add('hidden');
        if (pillarControls) pillarControls.classList.add('hidden');
        if (item.libraryId && Array.isArray(window.VASTU_ASSET_LIBRARY)) {
            const libMatch = window.VASTU_ASSET_LIBRARY.find(x => x.id === item.libraryId);
            if (libMatch) {
                title = `${libMatch.name} [${item.libraryId}]`;
                iconClass = libMatch.icon || 'fa-cube';
            }
        }
        else if (item.type === 'furn_bed') { title = 'Bed (' + (item.subType || 'Double') + ')'; iconClass = 'fa-bed'; }
        else if (item.type === 'furn_sofa') { title = 'Sofa Set'; iconClass = 'fa-couch'; }
        else if (item.type === 'furn_almira') {
            title = 'Almira / Wardrobe';
            iconClass = 'fa-door-closed';
            if (almiraControls) {
                almiraControls.classList.remove('hidden');
                const finSel = document.getElementById('g-almira-finish');
                const colInp = document.getElementById('g-almira-color');
                if (finSel) finSel.value = item.almiraFinish || 'teak_wood';
                if (colInp) colInp.value = item.customColor || '#9a6b3f';
            }
        }
        else if (item.type === 'furn_dining') { title = 'Dining Table'; iconClass = 'fa-utensils'; }
        else if (item.type === 'furn_car') {
            const carDef = (item.subType && window.CAR_MODELS_CATALOG) ? window.CAR_MODELS_CATALOG[item.subType] : null;
            title = carDef ? carDef.name : 'Realistic Car';
            iconClass = 'fa-car';
        }
        else if (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[item.type]) {
            title = FURNITURE_CATALOG[item.type].name;
            iconClass = FURNITURE_CATALOG[item.type].icon || 'fa-couch';
        }
        else if (item.type === 'door' || item.type === 'window') {
            const isDoor = item.type === 'door';
            title = isDoor ? 'Door (' + (item.subType || 'room') + ')' : 'Window (' + (item.subType || 'casement') + ')';
            iconClass = isDoor ? 'fa-door-open' : 'fa-table-cells-large';
            if (openingControls) {
                openingControls.classList.remove('hidden');
                const ppf = state.pixelsPerFoot || 15;
                const curFt = (item.x1 !== undefined && item.x2 !== undefined) ? (Math.hypot(item.x2 - item.x1, item.y2 - item.y1) / ppf) : 3;
                const wInp = document.getElementById('g-opening-width');
                if (wInp) wInp.value = curFt.toFixed(2).replace(/\.00$/, '');
                const stSel = document.getElementById('g-opening-style');
                if (stSel) {
                    stSel.innerHTML = isDoor
                        ? `<option value="room">Flush Wood</option><option value="double_panel">Double Panel</option><option value="entrance">Teak Entrance</option><option value="glass_sliding">Sliding Glass</option><option value="french_glass">French Glass</option><option value="louvered">Washroom Louvered</option><option value="steel_gate_royal_gold">Steel Gate — Royal Black &amp; Gold</option><option value="steel_gate_wood_cnc">Steel Gate — Walnut &amp; Brass CNC</option><option value="steel_gate_slatted">Steel Gate — Modern Matte Slatted</option><option value="channel">Channel Gate</option>`
                        : `<option value="casement">Casement 2-Panel</option><option value="sliding_2">Sliding 2-Track</option><option value="bay_3">3-Panel Bay</option><option value="washroom">Washroom Ventilator</option><option value="french_full">French Picture</option><option value="arch">Arch Window</option>`;
                    stSel.value = item.subType || (isDoor ? 'room' : 'casement');
                }
                const gOpenSel = document.getElementById('g-gate-open-type');
                if (gOpenSel) {
                    const showGateOpen = isDoor && ((item.subType && item.subType.startsWith('steel_gate_')) || item.isOuterBoundary);
                    gOpenSel.classList.toggle('hidden', !showGateOpen);
                    if (showGateOpen) gOpenSel.value = item.gateOpenType || (state.outerBoundary && state.outerBoundary.gateOpenType) || 'double_swing_inward';
                }
            }
        }
        else if (selected3DType === 'slab_sink' || item._kind === 'sink') {
            title = 'Kitchen Sink (On Slab)';
            iconClass = 'fa-sink';
            const parentSlab = item._parentSlab || window._selectedSlabParent;
            if (appControls && parentSlab && parentSlab.subType === 'l_shape') appControls.classList.remove('hidden');
        }
        else if (selected3DType === 'slab_hob' || item._kind === 'hob') {
            title = 'Kitchen Gas Hob (On Slab)';
            iconClass = 'fa-fire-burner';
            const parentSlab = item._parentSlab || window._selectedSlabParent;
            if (appControls && parentSlab && parentSlab.subType === 'l_shape') appControls.classList.remove('hidden');
        }
        else if (item.type === 'asset_base_slab') {
            const bh = Number(item.heightFt) || 2;
            title = `Raised Base Slab (+${bh} ft)`;
            iconClass = 'fa-layer-group';
            if (baseSlabControls) {
                baseSlabControls.classList.remove('hidden');
                const hInp = document.getElementById('g-baseslab-height');
                if (hInp) hInp.value = String(bh);
            }
        }
        else if (item.type === 'asset_slab') {
            title = item.subType === 'l_shape' ? 'L-Shape Kitchen Slab' : 'Kitchen Slab';
            iconClass = 'fa-kitchen-set';
            if (slabControls) {
                slabControls.classList.remove('hidden');
                const topMatEl = document.getElementById('g-slab-top-mat');
                const topColEl = document.getElementById('g-slab-top-color');
                const shutMatEl = document.getElementById('g-slab-shutter-mat');
                const shutColEl = document.getElementById('g-slab-shutter-color');
                const bodyColEl = document.getElementById('g-slab-body-color');
                const plinthColEl = document.getElementById('g-slab-plinth-color');
                if (topMatEl) topMatEl.value = item.topMaterial || 'pbr_black_marble';
                if (topColEl) topColEl.value = item.topColor || '#1e293b';
                if (shutMatEl) shutMatEl.value = item.shutterMaterial || 'pbr_teak_veneer';
                if (shutColEl) shutColEl.value = item.shutterColor || '#d6cfc2';
                if (bodyColEl) bodyColEl.value = item.bodyColor || '#f1f5f9';
                if (plinthColEl) plinthColEl.value = item.plinthColor || '#1e293b';
            }
        }
        else {
            title = item.thickness === 'thick' ? 'Exterior Wall' : 'Interior Partition';
            iconClass = 'fa-border-all';
            if (typeof openWallPaintPanel === 'function') {
                openWallPaintPanel(item, window._selectedWallSurface || 'interior');
            }
            if (wallControls) {
                wallControls.classList.remove('hidden');
                const thSel = document.getElementById('g-wall-thickness');
                if (thSel) thSel.value = String(item.thicknessInches || (item.thickness === 'thick' ? 9 : 4.5));
                const hInp = document.getElementById('g-wall-height');
                if (hInp) hInp.value = String(item.heightFt || 11);
                const matSel = document.getElementById('g-wall-material');
                if (matSel) matSel.value = item.customMaterial || '';
            }
        }
    }

    if (titleEl) titleEl.innerText = title;
    if (iconEl) iconEl.className = `fa-solid ${iconClass}`;

    let floorName = 'Ground Floor';
    if (floor && floor.name) {
        floorName = floor.name + (floor.name.toLowerCase().includes('floor') ? '' : ' Floor');
    } else if (state.floors && floor) {
        const idx = state.floors.indexOf(floor);
        floorName = idx === 0 ? 'Ground Floor' : `Floor ${idx}`;
    }
    if (subtitleEl) subtitleEl.innerText = floorName;

    const scaleValEl = document.getElementById('gizmo-scale-val');
    if (scaleValEl) {
        const curMult = item._scaleMult || 1.0;
        scaleValEl.innerText = `${curMult.toFixed(1)}x`;
    }
    if (typeof update3DPasteButton === 'function') update3DPasteButton();
}

function deselect3DObject() {
    selected3DItem = null;
    selected3DFloor = null;
    selected3DType = null;
    if (typeof closeWallPaintPanel === 'function') closeWallPaintPanel();
    if (gizmoGroup) gizmoGroup.visible = false;
    const hud = document.getElementById('gizmo-3d-hud');
    if (hud) hud.classList.add('hidden');
    const stairControls = document.getElementById('gizmo-stair-controls');
    if (stairControls) stairControls.classList.add('hidden');
    const balconyControls = document.getElementById('gizmo-height-container');
    if (balconyControls) balconyControls.classList.add('hidden');
    const pillarControls = document.getElementById('gizmo-pillar-controls');
    if (pillarControls) pillarControls.classList.add('hidden');
    const slabControls = document.getElementById('gizmo-slab-controls');
    if (slabControls) slabControls.classList.add('hidden');
    const appControls = document.getElementById('gizmo-appliance-controls');
    if (appControls) appControls.classList.add('hidden');
    const almiraControls = document.getElementById('gizmo-almira-controls');
    if (almiraControls) almiraControls.classList.add('hidden');
    const baseSlabControls = document.getElementById('gizmo-baseslab-controls');
    if (baseSlabControls) baseSlabControls.classList.add('hidden');
    window._selectedSlabParent = null;
}

function getFloorBounds2D(floor) {
    const xs = [];
    const ys = [];
    if (floor) {
        (floor.outerWalls || []).forEach(w => {
            if (Number.isFinite(w.x1) && Number.isFinite(w.y1)) { xs.push(w.x1); ys.push(w.y1); }
            if (Number.isFinite(w.x2) && Number.isFinite(w.y2)) { xs.push(w.x2); ys.push(w.y2); }
        });
        (floor.rooms || []).forEach(r => {
            if (Number.isFinite(r.x) && Number.isFinite(r.y) && Number.isFinite(r.w) && Number.isFinite(r.h)) {
                xs.push(r.x, r.x + r.w);
                ys.push(r.y, r.y + r.h);
            }
        });
    }
    if (xs.length === 0 && Array.isArray(state.polygonVertices) && state.polygonVertices.length > 0) {
        state.polygonVertices.forEach(pt => {
            if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) { xs.push(pt.x); ys.push(pt.y); }
        });
    }
    if (xs.length === 0) return null;
    return {
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys)
    };
}

function getSelectedMoveStepFt() {
    const sel = document.getElementById('gizmo-move-step');
    const val = sel ? parseFloat(sel.value) : 1;
    return (Number.isFinite(val) && val > 0) ? val : 1;
}

function nudge3DObject(dir, stepFtOverride = null) {
    if (!selected3DItem) return;
    const ppf = state.pixelsPerFoot || 15;
    const stepFt = (Number.isFinite(stepFtOverride) && stepFtOverride > 0) ? stepFtOverride : getSelectedMoveStepFt();
    const stepPx = stepFt * ppf;

    let zSign = 1;
    if (typeof camera !== 'undefined' && camera && typeof camera.getWorldDirection === 'function') {
        const camDir = new THREE.Vector3();
        camera.getWorldDirection(camDir);
        zSign = camDir.z > 0 ? -1 : 1;
    }

    let dx = 0, dy = 0, dyFt = 0;
    if (dir === 'left') dx = -stepPx;
    else if (dir === 'right') dx = stepPx;
    else if (dir === 'front') dy = zSign * stepPx;
    else if (dir === 'back') dy = -zSign * stepPx;
    else if (dir === 'up') dyFt = stepFt;
    else if (dir === 'down') dyFt = -stepFt;
    else return;

    if (dx !== 0 || dy !== 0) {
        if ((selected3DType === 'slab_sink' || selected3DType === 'slab_hob' || selected3DItem._kind === 'sink' || selected3DItem._kind === 'hob') && (selected3DItem._parentSlab || window._selectedSlabParent)) {
            const slab = selected3DItem._parentSlab || window._selectedSlabParent;
            const kind = selected3DItem._kind || (selected3DType === 'slab_hob' ? 'hob' : 'sink');
            const angle = Math.atan2((slab.y2 || 0) - (slab.y1 || 0), (slab.x2 || 0) - (slab.x1 || 0));
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);
            const localX = dx * cosA + dy * sinA;
            const localZ = -dx * sinA + dy * cosA;
            const slabWidthPx = 2 * ppf;
            const isL = slab.subType === 'l_shape';

            if (selected3DItem.arm === 'armB' && isL) {
                const nextPos = (selected3DItem.posPx || 0) + localZ;
                if (nextPos < slabWidthPx * 0.9 && localX > 0.1 * ppf) {
                    selected3DItem.arm = 'main';
                    selected3DItem.posPx = slabWidthPx + Math.max(0.5 * ppf, localX);
                    selected3DItem.offsetPx = 0;
                } else {
                    selected3DItem.posPx = nextPos;
                    selected3DItem.offsetPx = (selected3DItem.offsetPx || 0) + localX;
                }
            } else {
                const nextPos = (selected3DItem.posPx || 0) + localX;
                if (isL && nextPos <= slabWidthPx * 1.15 && localZ > 0.1 * ppf) {
                    selected3DItem.arm = 'armB';
                    selected3DItem.posPx = slabWidthPx + Math.max(0.5 * ppf, localZ);
                    selected3DItem.offsetPx = 0;
                } else {
                    selected3DItem.posPx = nextPos;
                    selected3DItem.offsetPx = (selected3DItem.offsetPx || 0) + localZ;
                }
            }
            clampKitchenApplianceToSlab(slab, kind, selected3DItem);
        } else if (selected3DItem.type === 'door' || selected3DItem.type === 'window') {
            slideOpeningAlongHostWall(selected3DItem, dx, dy, selected3DFloor);
        } else {
            const typeStr = selected3DItem.type || '';
            const shouldClampToFloor = typeStr.startsWith('furn_') || typeStr.startsWith('mep_') || typeStr.startsWith('asset_');
            if (shouldClampToFloor) {
                const bounds = getFloorBounds2D(selected3DFloor);
                if (bounds) {
                    let cx = 0, cy = 0;
                    if (selected3DItem.x1 !== undefined && selected3DItem.x2 !== undefined) {
                        cx = (selected3DItem.x1 + selected3DItem.x2) / 2;
                        cy = (selected3DItem.y1 + selected3DItem.y2) / 2;
                    } else if (selected3DItem.x !== undefined && selected3DItem.y !== undefined) {
                        cx = selected3DItem.x;
                        cy = selected3DItem.y;
                    }
                    const clampedX = Math.max(bounds.minX, Math.min(bounds.maxX, cx + dx));
                    const clampedY = Math.max(bounds.minY, Math.min(bounds.maxY, cy + dy));
                    dx = clampedX - cx;
                    dy = clampedY - cy;
                }
            }

            if (selected3DItem.x1 !== undefined && selected3DItem.x2 !== undefined) {
                selected3DItem.x1 += dx;
                selected3DItem.x2 += dx;
                selected3DItem.y1 += dy;
                selected3DItem.y2 += dy;
            } else if (selected3DItem.x !== undefined && selected3DItem.y !== undefined) {
                selected3DItem.x += dx;
                selected3DItem.y += dy;
            }
        }
    }

    if (dyFt !== 0) {
        const wallHeightFt = (selected3DFloor && Number(selected3DFloor.wallHeightFt)) || Number(state.wallHeightFt) || 11;
        const libEntry = (selected3DItem.libraryId && Array.isArray(window.VASTU_ASSET_LIBRARY))
            ? window.VASTU_ASSET_LIBRARY.find(x => x.id === selected3DItem.libraryId)
            : null;
        const baseMountFt = Number(selected3DItem.mountYFt) || (libEntry && Number(libEntry.mountYFt)) || 0;
        const curElev = Number(selected3DItem.elevationFt) || 0;
        const rawNext = +(curElev + dyFt).toFixed(4);
        selected3DItem.elevationFt = Math.max(-baseMountFt, Math.min(wallHeightFt - baseMountFt, rawNext));
    }

    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    update3DGizmoPosition();
}

// ============================================================================
// Unity-Style Smooth 60 FPS Gizmo Drag & Hold-to-Move Engine
// ============================================================================
function findOpeningWallList(opening, floor) {
    const candidates = [];
    if (floor) {
        if (Array.isArray(floor.outerWalls)) candidates.push(floor.outerWalls);
        if (Array.isArray(floor.partitions)) candidates.push(floor.partitions);
    }
    if (state) {
        if (Array.isArray(state.outerWalls)) candidates.push(state.outerWalls);
        if (Array.isArray(state.partitions)) candidates.push(state.partitions);
    }
    for (let i = 0; i < candidates.length; i++) {
        if (candidates[i].includes(opening)) return candidates[i];
    }
    return null;
}

function getOpeningAdjacentWalls(opening, list) {
    const dx = opening.x2 - opening.x1;
    const dy = opening.y2 - opening.y1;
    const len = Math.hypot(dx, dy);
    if (len < 1 || !list) return null;
    const ux = dx / len, uy = dy / len;
    const angle = Math.atan2(dy, dx);
    const eps = 6;
    let segAtP1 = null, p1Key = null, p1Outer = null;
    let segAtP2 = null, p2Key = null, p2Outer = null;

    for (let i = 0; i < list.length; i++) {
        const w = list[i];
        if (!w || w === opening || w.type === 'door' || w.type === 'window') continue;
        const wAngle = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
        if (Math.abs(Math.sin(angle - wAngle)) > 0.06) continue;

        const d11 = Math.hypot(w.x1 - opening.x1, w.y1 - opening.y1);
        const d12 = Math.hypot(w.x2 - opening.x1, w.y2 - opening.y1);
        const d21 = Math.hypot(w.x1 - opening.x2, w.y1 - opening.y2);
        const d22 = Math.hypot(w.x2 - opening.x2, w.y2 - opening.y2);

        if (!segAtP1 && d11 < eps) {
            segAtP1 = w; p1Key = '1'; p1Outer = { x: w.x2, y: w.y2 };
        } else if (!segAtP1 && d12 < eps) {
            segAtP1 = w; p1Key = '2'; p1Outer = { x: w.x1, y: w.y1 };
        } else if (!segAtP2 && d21 < eps) {
            segAtP2 = w; p2Key = '1'; p2Outer = { x: w.x2, y: w.y2 };
        } else if (!segAtP2 && d22 < eps) {
            segAtP2 = w; p2Key = '2'; p2Outer = { x: w.x1, y: w.y1 };
        }
    }

    const minSlide = segAtP1 ? -Math.hypot(p1Outer.x - opening.x1, p1Outer.y - opening.y1) : 0;
    const maxSlide = segAtP2 ? Math.hypot(p2Outer.x - opening.x2, p2Outer.y - opening.y2) : 0;
    return { ux, uy, segAtP1, p1Key, p1Outer, segAtP2, p2Key, p2Outer, minSlide, maxSlide };
}

function slideOpeningAlongHostWall(opening, dxPx, dyPx, floor) {
    const list = findOpeningWallList(opening, floor);
    const adj = getOpeningAdjacentWalls(opening, list);
    if (!adj) {
        opening.x1 += dxPx; opening.x2 += dxPx;
        opening.y1 += dyPx; opening.y2 += dyPx;
        return;
    }

    const rawSlide = dxPx * adj.ux + dyPx * adj.uy;
    const slide = Math.max(adj.minSlide, Math.min(adj.maxSlide, rawSlide));
    if (Math.abs(slide) < 1e-4) return;

    const sx = adj.ux * slide, sy = adj.uy * slide;
    opening.x1 += sx; opening.y1 += sy;
    opening.x2 += sx; opening.y2 += sy;

    if (adj.segAtP1) {
        if (adj.p1Key === '1') { adj.segAtP1.x1 = opening.x1; adj.segAtP1.y1 = opening.y1; }
        else { adj.segAtP1.x2 = opening.x1; adj.segAtP1.y2 = opening.y1; }
        if (Math.hypot(adj.segAtP1.x2 - adj.segAtP1.x1, adj.segAtP1.y2 - adj.segAtP1.y1) < 1.5) {
            const i1 = list.indexOf(adj.segAtP1);
            if (i1 !== -1) list.splice(i1, 1);
        }
    }
    if (adj.segAtP2) {
        if (adj.p2Key === '1') { adj.segAtP2.x1 = opening.x2; adj.segAtP2.y1 = opening.y2; }
        else { adj.segAtP2.x2 = opening.x2; adj.segAtP2.y2 = opening.y2; }
        if (Math.hypot(adj.segAtP2.x2 - adj.segAtP2.x1, adj.segAtP2.y2 - adj.segAtP2.y1) < 1.5) {
            const i2 = list.indexOf(adj.segAtP2);
            if (i2 !== -1) list.splice(i2, 1);
        }
    }
}

function getSelected3DSceneRoots() {
    const roots = [];
    if (!selected3DItem || typeof houseGroup === 'undefined' || !houseGroup) return roots;
    const visit = (node) => {
        if (!node) return;
        if (node !== houseGroup && node.userData && node.userData.item === selected3DItem) {
            roots.push(node);
            return;
        }
        if (node.children) {
            for (let i = 0; i < node.children.length; i++) visit(node.children[i]);
        }
    };
    visit(houseGroup);
    return roots;
}

function applyWorldDeltaToSelected(dxWorld, dyWorld, dzWorld) {
    const roots = getSelected3DSceneRoots();
    for (let i = 0; i < roots.length; i++) {
        roots[i].position.x += dxWorld;
        roots[i].position.y += dyWorld;
        roots[i].position.z += dzWorld;
    }
    if (gizmoGroup && gizmoGroup.visible) {
        gizmoGroup.position.x += dxWorld;
        gizmoGroup.position.y += dyWorld;
        gizmoGroup.position.z += dzWorld;
    }
}

function commitWorldDeltaToSelected(totalDxWorld, totalDyWorld, totalDzWorld) {
    if (!selected3DItem) return;
    const scale = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale;
    const dxPx = totalDxWorld / scale;
    const dyPx = totalDzWorld / scale;
    const dyFt = totalDyWorld / ppf3D;

    if (Math.abs(dxPx) > 1e-4 || Math.abs(dyPx) > 1e-4) {
        if ((selected3DType === 'slab_sink' || selected3DType === 'slab_hob' || selected3DItem._kind === 'sink' || selected3DItem._kind === 'hob') && (selected3DItem._parentSlab || window._selectedSlabParent)) {
            const slab = selected3DItem._parentSlab || window._selectedSlabParent;
            const kind = selected3DItem._kind || (selected3DType === 'slab_hob' ? 'hob' : 'sink');
            const ppf = state.pixelsPerFoot || 15;
            const angle = Math.atan2((slab.y2 || 0) - (slab.y1 || 0), (slab.x2 || 0) - (slab.x1 || 0));
            const cosA = Math.cos(angle), sinA = Math.sin(angle);
            const localX = dxPx * cosA + dyPx * sinA;
            const localZ = -dxPx * sinA + dyPx * cosA;
            selected3DItem.posPx = (selected3DItem.posPx || 0) + localX;
            selected3DItem.offsetPx = (selected3DItem.offsetPx || 0) + localZ;
            clampKitchenApplianceToSlab(slab, kind, selected3DItem);
        } else if (selected3DItem.type === 'door' || selected3DItem.type === 'window') {
            slideOpeningAlongHostWall(selected3DItem, dxPx, dyPx, selected3DFloor);
        } else {
            let finalDx = dxPx, finalDy = dyPx;
            const typeStr = selected3DItem.type || '';
            if (typeStr.startsWith('furn_') || typeStr.startsWith('mep_') || typeStr.startsWith('asset_')) {
                const bounds = getFloorBounds2D(selected3DFloor);
                if (bounds) {
                    const cx = (selected3DItem.x1 !== undefined && selected3DItem.x2 !== undefined)
                        ? (selected3DItem.x1 + selected3DItem.x2) / 2
                        : (selected3DItem.x || 0);
                    const cy = (selected3DItem.y1 !== undefined && selected3DItem.y2 !== undefined)
                        ? (selected3DItem.y1 + selected3DItem.y2) / 2
                        : (selected3DItem.y || 0);
                    finalDx = Math.max(bounds.minX, Math.min(bounds.maxX, cx + dxPx)) - cx;
                    finalDy = Math.max(bounds.minY, Math.min(bounds.maxY, cy + dyPx)) - cy;
                }
            }
            if (selected3DItem.x1 !== undefined && selected3DItem.x2 !== undefined) {
                selected3DItem.x1 += finalDx; selected3DItem.x2 += finalDx;
                selected3DItem.y1 += finalDy; selected3DItem.y2 += finalDy;
            } else if (selected3DItem.x !== undefined && selected3DItem.y !== undefined) {
                selected3DItem.x += finalDx; selected3DItem.y += finalDy;
            }
        }
    }

    if (Math.abs(dyFt) > 1e-4 && selected3DItem.type !== 'door') {
        const wallHeightFt = (selected3DFloor && Number(selected3DFloor.wallHeightFt)) || Number(state.wallHeightFt) || 11;
        const libEntry = (selected3DItem.libraryId && Array.isArray(window.VASTU_ASSET_LIBRARY))
            ? window.VASTU_ASSET_LIBRARY.find(x => x.id === selected3DItem.libraryId)
            : null;
        const baseMountFt = Number(selected3DItem.mountYFt) || (libEntry && Number(libEntry.mountYFt)) || 0;
        const curElev = Number(selected3DItem.elevationFt) || 0;
        selected3DItem.elevationFt = Math.max(-baseMountFt, Math.min(wallHeightFt - baseMountFt, +(curElev + dyFt).toFixed(4)));
    }

    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    update3DGizmoPosition();
}

function tryBeginGizmoDrag(e) {
    if (!gizmoGroup || !gizmoGroup.visible || !selected3DItem || !renderer || !camera) return false;
    const rect = renderer.domElement.getBoundingClientRect();
    mouseVec.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouseVec.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouseVec, camera);
    const hits = raycaster.intersectObjects(gizmoGroup.children, true);
    if (!hits.length) return false;

    const hitObj = hits[0].object;
    const action = (hitObj.userData && hitObj.userData.action) || (hitObj.parent && hitObj.parent.userData && hitObj.parent.userData.action);
    if (!action || action === 'rotate' || action === 'center') return false;

    const isOpening = (selected3DItem.type === 'door' || selected3DItem.type === 'window');
    let axisVec = new THREE.Vector3(
        (action === 'left' || action === 'right') ? 1 : 0,
        (action === 'up' || action === 'down') ? 1 : 0,
        (action === 'front' || action === 'back') ? 1 : 0
    );
    let slideBounds = null;
    if (isOpening && action !== 'up' && action !== 'down') {
        const odx = (selected3DItem.x2 || 0) - (selected3DItem.x1 || 0);
        const ody = (selected3DItem.y2 || 0) - (selected3DItem.y1 || 0);
        const olen = Math.hypot(odx, ody) || 1;
        axisVec = new THREE.Vector3(odx / olen, 0, ody / olen);
        const list = findOpeningWallList(selected3DItem, selected3DFloor);
        const adj = getOpeningAdjacentWalls(selected3DItem, list);
        if (adj) {
            slideBounds = { minWorld: adj.minSlide * 0.5, maxWorld: adj.maxSlide * 0.5, curWorld: 0 };
        }
    }

    const origin3D = gizmoGroup.position.clone();
    const end3D = origin3D.clone().add(axisVec.clone().multiplyScalar(10));
    const s0 = origin3D.clone().project(camera);
    const s1 = end3D.clone().project(camera);
    const sx = (s1.x - s0.x) * (rect.width * 0.5);
    const sy = -(s1.y - s0.y) * (rect.height * 0.5);
    const screenLenSq = sx * sx + sy * sy;
    if (screenLenSq < 1) return false;

    if (typeof orbitControls !== 'undefined' && orbitControls) orbitControls.enabled = false;
    window._gizmoDragState = {
        active: true,
        axisVec,
        slideBounds,
        screenDirX: sx,
        screenDirY: sy,
        screenLenSq,
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        totalDelta: new THREE.Vector3(),
        moved: false
    };
    renderer.domElement.style.cursor = 'grabbing';
    return true;
}

function updateGizmoDrag(e) {
    const st = window._gizmoDragState;
    if (!st || !st.active) return;
    const dpx = e.clientX - st.lastClientX;
    const dpy = e.clientY - st.lastClientY;
    st.lastClientX = e.clientX;
    st.lastClientY = e.clientY;
    if (Math.abs(dpx) + Math.abs(dpy) > 0.5) st.moved = true;

    let worldStep = 10 * ((dpx * st.screenDirX + dpy * st.screenDirY) / st.screenLenSq);
    if (!Number.isFinite(worldStep) || Math.abs(worldStep) < 1e-5) return;
    if (st.slideBounds) {
        const nextW = Math.max(st.slideBounds.minWorld, Math.min(st.slideBounds.maxWorld, st.slideBounds.curWorld + worldStep));
        worldStep = nextW - st.slideBounds.curWorld;
        st.slideBounds.curWorld = nextW;
        if (Math.abs(worldStep) < 1e-5) return;
    }

    const dx = st.axisVec.x * worldStep;
    const dy = st.axisVec.y * worldStep;
    const dz = st.axisVec.z * worldStep;
    st.totalDelta.x += dx;
    st.totalDelta.y += dy;
    st.totalDelta.z += dz;
    applyWorldDeltaToSelected(dx, dy, dz);
}

function endGizmoDrag() {
    const st = window._gizmoDragState;
    if (!st || !st.active) return;
    window._gizmoDragState = null;
    if (typeof orbitControls !== 'undefined' && orbitControls) orbitControls.enabled = true;
    if (renderer && renderer.domElement) renderer.domElement.style.cursor = 'default';
    if (st.moved) {
        window._gizmoJustDragged = true;
        commitWorldDeltaToSelected(st.totalDelta.x, st.totalDelta.y, st.totalDelta.z);
    }
}

function startSmoothNudge(dir) {
    if (!selected3DItem) return;
    stopSmoothNudge(false);

    const scale = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale;
    let zSign = 1;
    if (typeof camera !== 'undefined' && camera && typeof camera.getWorldDirection === 'function') {
        const camDir = new THREE.Vector3();
        camera.getWorldDirection(camDir);
        zSign = camDir.z > 0 ? -1 : 1;
    }

    let dirVec = new THREE.Vector3(
        dir === 'left' ? -1 : (dir === 'right' ? 1 : 0),
        dir === 'up' ? 1 : (dir === 'down' ? -1 : 0),
        dir === 'front' ? zSign : (dir === 'back' ? -zSign : 0)
    );

    const isOpening = (selected3DItem.type === 'door' || selected3DItem.type === 'window');
    let slideBounds = null;
    if (isOpening) {
        if (selected3DItem.type === 'door' && (dir === 'up' || dir === 'down')) return;
        if (dir !== 'up' && dir !== 'down') {
            const list = findOpeningWallList(selected3DItem, selected3DFloor);
            const adj = getOpeningAdjacentWalls(selected3DItem, list);
            if (adj) {
                const dot = dirVec.x * adj.ux + dirVec.z * adj.uy;
                const sign = Math.abs(dot) > 0.15 ? (dot >= 0 ? 1 : -1) : (dir === 'right' || dir === 'front' ? 1 : -1);
                dirVec = new THREE.Vector3(adj.ux * sign, 0, adj.uy * sign);
                slideBounds = {
                    minWorld: adj.minSlide * scale,
                    maxWorld: adj.maxSlide * scale,
                    curWorld: 0,
                    sign
                };
            }
        }
    }

    const holdState = {
        dir,
        dirVec,
        slideBounds,
        startTime: performance.now(),
        lastTime: performance.now(),
        totalWorld: new THREE.Vector3(),
        rafId: null
    };
    window._smoothNudgeState = holdState;

    const stepLoop = (now) => {
        if (window._smoothNudgeState !== holdState) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - holdState.lastTime) / 1000));
        holdState.lastTime = now;
        const speedFtPerSec = Math.max(2.5, getSelectedMoveStepFt() * 4.0);
        let distWorld = speedFtPerSec * ppf3D * dt;
        if (holdState.slideBounds) {
            const sb = holdState.slideBounds;
            const nextW = Math.max(sb.minWorld, Math.min(sb.maxWorld, sb.curWorld + distWorld * sb.sign));
            distWorld = Math.abs(nextW - sb.curWorld);
            sb.curWorld = nextW;
            if (distWorld < 1e-5) {
                holdState.rafId = requestAnimationFrame(stepLoop);
                return;
            }
        }
        const dx = holdState.dirVec.x * distWorld;
        const dy = holdState.dirVec.y * distWorld;
        const dz = holdState.dirVec.z * distWorld;
        holdState.totalWorld.x += dx;
        holdState.totalWorld.y += dy;
        holdState.totalWorld.z += dz;
        applyWorldDeltaToSelected(dx, dy, dz);
        holdState.rafId = requestAnimationFrame(stepLoop);
    };
    holdState.rafId = requestAnimationFrame(stepLoop);
}

function stopSmoothNudge(commit = true) {
    const st = window._smoothNudgeState;
    if (!st) return;
    if (st.rafId) cancelAnimationFrame(st.rafId);
    window._smoothNudgeState = null;
    if (!commit) return;

    const elapsedMs = performance.now() - st.startTime;
    if (elapsedMs < 160) {
        // Quick tap: revert tiny frame delta and perform exact Move Step nudge
        applyWorldDeltaToSelected(-st.totalWorld.x, -st.totalWorld.y, -st.totalWorld.z);
        nudge3DObject(st.dir);
    } else {
        commitWorldDeltaToSelected(st.totalWorld.x, st.totalWorld.y, st.totalWorld.z);
    }
}

window.startSmoothNudge = startSmoothNudge;
window.stopSmoothNudge = stopSmoothNudge;

function rotate3DObject(angleDeg = 90) {
    if (!selected3DItem) return;
    if (selected3DType === 'slab_sink' || selected3DType === 'slab_hob' || selected3DItem._kind === 'sink' || selected3DItem._kind === 'hob') {
        selected3DItem.rotation = ((selected3DItem.rotation || 0) + angleDeg) % 360;
        const slab = selected3DItem._parentSlab || window._selectedSlabParent;
        const kind = selected3DItem._kind || (selected3DType === 'slab_hob' ? 'hob' : 'sink');
        if (slab) clampKitchenApplianceToSlab(slab, kind, selected3DItem);
    } else if (selected3DItem.type === 'asset_pillar' || selected3DItem.type === 'asset_stair' || (selected3DItem.rotation !== undefined && selected3DItem.x !== undefined)) {
        selected3DItem.rotation = ((selected3DItem.rotation || 0) + angleDeg) % 360;
    } else if (selected3DItem.x1 !== undefined && selected3DItem.x2 !== undefined) {
        const cx = (selected3DItem.x1 + selected3DItem.x2) / 2;
        const cy = (selected3DItem.y1 + selected3DItem.y2) / 2;
        const rad = (angleDeg * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        const nx1 = cx + (selected3DItem.x1 - cx) * cos - (selected3DItem.y1 - cy) * sin;
        const ny1 = cy + (selected3DItem.x1 - cx) * sin + (selected3DItem.y1 - cy) * cos;
        const nx2 = cx + (selected3DItem.x2 - cx) * cos - (selected3DItem.y2 - cy) * sin;
        const ny2 = cy + (selected3DItem.x2 - cx) * sin + (selected3DItem.y2 - cy) * cos;

        selected3DItem.x1 = Math.round(nx1);
        selected3DItem.y1 = Math.round(ny1);
        selected3DItem.x2 = Math.round(nx2);
        selected3DItem.y2 = Math.round(ny2);
    }

    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    update3DGizmoPosition();
}


function setBalconyWallHeight(h) {
    if (!selected3DItem || selected3DItem.type !== 'balcony_wall') return;
    const numH = parseFloat(h);
    selected3DItem.heightFt = numH;

    // Sync with 2D edit overlay dropdown if present
    const sel = document.getElementById('edit-balcony-height');
    if (sel) sel.value = String(numH);

    // Update active button styling in 3D HUD
    [2, 2.5, 3, 3.5, 4].forEach(val => {
        const idStr = 'g-btn-h-' + String(val).replace('.', '_');
        const b = document.getElementById(idStr);
        if (b) {
            if (Math.abs(val - numH) < 0.1) {
                b.className = "px-2 py-1 rounded bg-sky-600 text-white font-bold transition text-[11px] cursor-pointer shadow-xs";
            } else {
                b.className = "px-2 py-1 rounded bg-gray-100 text-gray-700 font-bold hover:bg-sky-100 transition text-[11px] cursor-pointer";
            }
        }
    });

    const titleEl = document.getElementById('gizmo-obj-title');
    if (titleEl) titleEl.innerText = `Balcony Wall (${numH} ft)`;

    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    update3DGizmoPosition();
}


/**
 * Scale 3D Object transform control (+/- 10%)
 */
function scale3DObject(delta = 0.1) {
    if (!selected3DItem) {
        if (typeof showToast === 'function') showToast('Please select an object in 3D to scale.', 'warning');
        return;
    }
    if (typeof saveHistory === 'function') saveHistory();
    const factor = 1 + delta;

    if (selected3DType === 'slab_sink' || selected3DType === 'slab_hob' || selected3DItem._kind === 'sink' || selected3DItem._kind === 'hob') {
        selected3DItem._scaleMult = Math.max(0.6, Math.min(1.25, ((selected3DItem._scaleMult || 1.0) * factor)));
        const slab = selected3DItem._parentSlab || window._selectedSlabParent;
        const kind = selected3DItem._kind || (selected3DType === 'slab_hob' ? 'hob' : 'sink');
        if (slab) clampKitchenApplianceToSlab(slab, kind, selected3DItem);
        const scaleValEl = document.getElementById('gizmo-scale-val');
        if (scaleValEl) scaleValEl.innerText = `${selected3DItem._scaleMult.toFixed(1)}x`;
        generate3D();
        if (typeof draw2D === 'function') draw2D();
        update3DGizmoPosition();
        if (typeof showToast === 'function') {
            showToast(`Scaled ${(delta > 0 ? '+' : '') + Math.round(delta * 100)}% (clamped to slab)`, 'info');
        }
        return;
    }

    if (selected3DItem.x1 !== undefined && selected3DItem.x2 !== undefined) {
        const cx = (selected3DItem.x1 + selected3DItem.x2) / 2;
        const cy = (selected3DItem.y1 + selected3DItem.y2) / 2;
        selected3DItem.x1 = Math.round(cx + (selected3DItem.x1 - cx) * factor);
        selected3DItem.y1 = Math.round(cy + (selected3DItem.y1 - cy) * factor);
        selected3DItem.x2 = Math.round(cx + (selected3DItem.x2 - cx) * factor);
        selected3DItem.y2 = Math.round(cy + (selected3DItem.y2 - cy) * factor);
        // Scale Depth (Z) and Height (Y) uniformly alongside Width (X)
        const libEntry = (selected3DItem.libraryId && Array.isArray(window.VASTU_ASSET_LIBRARY))
            ? window.VASTU_ASSET_LIBRARY.find(x => x.id === selected3DItem.libraryId) : null;
        const catDef = (typeof FURNITURE_CATALOG !== 'undefined' && FURNITURE_CATALOG[selected3DItem.type])
            ? FURNITURE_CATALOG[selected3DItem.type] : null;
        const curD = selected3DItem.depthFt || (libEntry && libEntry.depthFt) || (catDef && catDef.depthFt) || 2.5;
        const curH = selected3DItem.heightFt || (libEntry && libEntry.heightFt) || (catDef && catDef.heightFt) || 3.0;
        selected3DItem.depthFt = Math.max(0.4, +(curD * factor).toFixed(2));
        selected3DItem.heightFt = Math.max(0.3, +(curH * factor).toFixed(2));
    } else if (selected3DItem.w !== undefined && selected3DItem.d !== undefined) {
        selected3DItem.w = Math.max(0.5, +(selected3DItem.w * factor).toFixed(2));
        selected3DItem.d = Math.max(0.5, +(selected3DItem.d * factor).toFixed(2));
    } else if (selected3DItem.diameter !== undefined) {
        selected3DItem.diameter = Math.max(0.5, +(selected3DItem.diameter * factor).toFixed(2));
    } else if (selected3DItem.flightWidthFt !== undefined) {
        selected3DItem.flightWidthFt = Math.max(2.0, +(selected3DItem.flightWidthFt * factor).toFixed(1));
    } else if (selected3DItem.scale !== undefined) {
        selected3DItem.scale = Math.max(0.2, +(selected3DItem.scale * factor).toFixed(2));
    }

    selected3DItem._scaleMult = Math.max(0.2, Math.min(5.0, ((selected3DItem._scaleMult || 1.0) * factor)));
    const scaleValEl = document.getElementById('gizmo-scale-val');
    if (scaleValEl) scaleValEl.innerText = `${selected3DItem._scaleMult.toFixed(1)}x`;

    generate3D();
    if (typeof draw2D === 'function') draw2D();
    update3DGizmoPosition();
    if (typeof showToast === 'function') {
        showToast(`Object scaled ${(delta > 0 ? '+' : '') + Math.round(delta * 100)}%`, 'info');
    }
}

/**
 * Floor Opacity Ghosting slider handler for multi-floor visibility
 */
function setFloorGhostingOpacity(val) {
    const opacity = parseFloat(val);
    state.floorGhostingOpacity = opacity;
    const badge = document.getElementById('floor-opacity-val');
    if (badge) badge.innerText = `${Math.round(opacity * 100)}%`;

    if (houseGroup && state.floors) {
        houseGroup.children.forEach(child => {
            if (child.userData && child.userData.floorIndex !== undefined) {
                const isCurrent = (child.userData.floorIndex === state.currentFloorIndex);
                const targetOpacity = isCurrent ? 1.0 : opacity;
                child.traverse(node => {
                    if (node.isMesh && node.material) {
                        const mats = Array.isArray(node.material) ? node.material : [node.material];
                        mats.forEach(m => {
                            m.transparent = targetOpacity < 0.99;
                            m.opacity = targetOpacity;
                        });
                    }
                });
            }
        });
    }

    if (typeof draw2D === 'function') {
        draw2D();
    }
}

function delete3DSelected() {
    if (!selected3DItem) return;
    const item = selected3DItem;
    if (selected3DType === 'slab_sink' || item._kind === 'sink') {
        const slab = item._parentSlab || window._selectedSlabParent;
        if (slab) slab.sink = null;
        deselect3DObject();
        if (typeof saveHistory === 'function') saveHistory();
        generate3D();
        if (typeof draw2D === 'function') draw2D();
        return;
    }
    if (selected3DType === 'slab_hob' || item._kind === 'hob') {
        const slab = item._parentSlab || window._selectedSlabParent;
        if (slab) slab.hob = null;
        deselect3DObject();
        if (typeof saveHistory === 'function') saveHistory();
        generate3D();
        if (typeof draw2D === 'function') draw2D();
        return;
    }
    const floor = selected3DFloor || (state.floors ? state.floors[state.currentFloorIndex] : null);

    if (floor) {
        if (floor.partitions) floor.partitions = floor.partitions.filter(p => p !== item);
        if (floor.outerWalls) floor.outerWalls = floor.outerWalls.filter(w => w !== item);
        if (floor.assets) floor.assets = floor.assets.filter(a => a !== item);
        if (floor.rooms) floor.rooms = floor.rooms.filter(r => r !== item);
        if (floor.measurements) floor.measurements = floor.measurements.filter(m => m !== item);
        if (floor.mepAssets) floor.mepAssets = floor.mepAssets.filter(m => m !== item);
    }

    if (state.partitions) state.partitions = state.partitions.filter(p => p !== item);
    if (state.outerWalls) state.outerWalls = state.outerWalls.filter(w => w !== item);
    if (state.assets) state.assets = state.assets.filter(a => a !== item);
    if (state.rooms) state.rooms = state.rooms.filter(r => r !== item);
    if (state.measurements) state.measurements = state.measurements.filter(m => m !== item);
    if (state.mepAssets) state.mepAssets = state.mepAssets.filter(m => m !== item);

    deselect3DObject();
    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
}

function handle3DPointerClick(e) {
    if (!renderer || !camera || !houseGroup) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouseVec.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouseVec.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouseVec, camera);

    // Paint Mode: If a material swatch is active, raycast walls and floor slabs to paint directly
    if (state.activeMaterial) {
        const hits = raycaster.intersectObjects(houseGroup.children, true);
        for (let i = 0; i < hits.length; i++) {
            let obj = hits[i].object;
            let wallItem = null;
            let floorObj = null;
            let isFloor = false;

            let curr = obj;
            while (curr && curr !== houseGroup) {
                if (curr.userData) {
                    if (curr.userData.item && (curr.userData.type === 'wall' || curr.userData.type === 'balcony_wall' || curr.userData.type === 'door' || curr.userData.type === 'window')) {
                        wallItem = curr.userData.item;
                        floorObj = curr.userData.floor;
                        break;
                    }
                    if (curr.userData.isFloorSlab || curr.userData.isRoofSlab) {
                        isFloor = true;
                        floorObj = curr.userData.floor;
                        break;
                    }
                }
                curr = curr.parent;
            }

            if (wallItem) {
                const matDef = state.activeMaterial;
                const hitFaceIdx = (hits[i].face && typeof hits[i].face.materialIndex === 'number') ? hits[i].face.materialIndex : 4;
                const intIdx = (obj.userData && obj.userData.interiorFaceIndex) || 4;
                const extIdx = (obj.userData && obj.userData.exteriorFaceIndex) || 5;
                let surfaceKey = 'interior';
                if (hitFaceIdx === extIdx) surfaceKey = 'exterior';
                else if (hitFaceIdx === 2) surfaceKey = 'top';
                else if (hitFaceIdx === 0 || hitFaceIdx === 1) surfaceKey = 'edges';

                const resolvedColor = matDef.maps ? '#ffffff' : (matDef.colorHex || '#ffffff');
                const surfData = {
                    materialId: matDef.id,
                    source: matDef.source || 'Vastu Arc',
                    color: resolvedColor,
                    textureMaps: matDef.maps || null,
                    roughness: matDef.roughness !== undefined ? matDef.roughness : 0.6,
                    metalness: matDef.metalness !== undefined ? matDef.metalness : 0.05,
                    textureScale: 1,
                    textureRotation: 0,
                    normalScale: 0.85,
                    repeatX: 1,
                    repeatY: 1,
                    surface: surfaceKey
                };

                const wallRun = getCollinearWallRun(wallItem, floorObj);
                wallRun.forEach(rw => {
                    if (!rw.surfaces) rw.surfaces = {};
                    rw.surfaces[surfaceKey] = { ...surfData };
                });

                if (wallRun.length > 1) {
                    if (typeof generate3D === 'function') generate3D(true);
                } else {
                    const wallLen = Math.hypot((wallItem.x2 - wallItem.x1) * 0.5, (wallItem.y2 - wallItem.y1) * 0.5);
                    const wallH = (wallItem.heightFt ? parseFloat(wallItem.heightFt) : 11) * ((state.pixelsPerFoot || 15) * 0.5);
                    const newMat = getThreeMaterial(matDef.id, wallLen, wallH, wallItem.surfaces[surfaceKey]);
                    if (newMat && obj) {
                        if (Array.isArray(obj.material)) {
                            if (surfaceKey === 'edges') {
                                obj.material[0] = newMat;
                                obj.material[1] = newMat;
                            } else if (surfaceKey === 'top') {
                                obj.material[2] = newMat;
                            } else {
                                obj.material[hitFaceIdx] = newMat;
                            }
                        } else {
                            obj.material = newMat;
                        }
                        newMat.needsUpdate = true;
                    }
                }
                window._needs3DRender = true;
                if (typeof saveHistory === 'function') saveHistory();
                if (typeof draw2D === 'function') draw2D();
                if (typeof showToast === 'function') showToast(`Painted ${surfaceKey} face with ${matDef.name}!`, 'success');
                return;
            }

            if (isFloor) {
                const hitFaceIdx = (hits[i].face && typeof hits[i].face.materialIndex === 'number') ? hits[i].face.materialIndex : 0;
                const targetFloor = floorObj || (typeof getCurrentFloor === 'function' ? getCurrentFloor() : null);

                if (obj.userData && obj.userData.isRoofSlab) {
                    const roofTarget = obj.userData.item || obj.userData.roofOwnerFloor || targetFloor;
                    if (roofTarget) {
                        const surfNames = ['top', 'bottom', 'front', 'back', 'left', 'right', 'cutout'];
                        const surfKey = surfNames[hitFaceIdx] || 'top';
                        if (!roofTarget.roofSurfaces) roofTarget.roofSurfaces = {};
                        const prevRoofSurf = roofTarget.roofSurfaces[surfKey] || {};
                        const hasRoofRefCol = prevRoofSurf.color && prevRoofSurf.color.toLowerCase() !== '#ffffff' && prevRoofSurf.color.toLowerCase() !== '#f5f2ec';
                        roofTarget.roofSurfaces[surfKey] = {
                            materialId: state.activeMaterial.id,
                            color: hasRoofRefCol ? prevRoofSurf.color : (state.activeMaterial.maps ? '#ffffff' : state.activeMaterial.colorHex),
                            roughness: state.activeMaterial.roughness,
                            metalness: state.activeMaterial.metalness
                        };
                        const newMat = getThreeMaterial(state.activeMaterial.id, 20, 4, roofTarget.roofSurfaces[surfKey]);
                        if (newMat && Array.isArray(obj.material)) obj.material[hitFaceIdx] = newMat;
                        if (typeof saveHistory === 'function') saveHistory();
                        if (typeof saveStateData === 'function') saveStateData();
                        window._needs3DRender = true;
            if (typeof renderer !== 'undefined' && renderer && renderer.shadowMap) {
                renderer.shadowMap.needsUpdate = true;
            }
                        if (typeof showToast === 'function') showToast(`Painted roof ${surfKey} surface with ${state.activeMaterial.name}!`, 'success');
                        return;
                    }
                }

                if (hitFaceIdx === 1 && Array.isArray(obj.material)) {
                    // Clicked the outer vertical fascia edge of the roof/floor slab
                    if (targetFloor) targetFloor.slabEdgeMaterial = state.activeMaterial.id;
                    const edgeMat = getThreeMaterial(state.activeMaterial.id, 20, 1);
                    if (edgeMat) {
                        obj.material[1] = edgeMat;
                    }
                    if (typeof saveHistory === 'function') saveHistory();
                    if (typeof draw2D === 'function') draw2D();
                    if (typeof showToast === 'function') showToast(`Painted roof/slab outer edge with ${state.activeMaterial.name}!`, 'success');
                    return;
                }

                if (targetFloor) targetFloor.floorMaterial = state.activeMaterial.id;
                if (state.currentFloorIndex === 0) {
                    state.floorMaterial = state.activeMaterial.id;
                }
                // Instantly apply procedural texture to clicked floor slab mesh
                const newMat = getThreeMaterial(state.activeMaterial.id);
                if (newMat && obj) {
                    if (Array.isArray(obj.material)) {
                        obj.material[0] = newMat;
                    } else {
                        obj.material = newMat;
                        obj.material.needsUpdate = true;
                    }
                }
                window._needs3DRender = true;
                if (typeof saveHistory === 'function') saveHistory();
                if (typeof draw2D === 'function') draw2D();
                if (typeof showToast === 'function') showToast(`Applied ${state.activeMaterial.name} to floor!`, 'success');
                return;
            }
        }
        return;
    }

    // 1. Raycast Gizmo Handles First
    if (gizmoGroup && gizmoGroup.visible) {
        const gizmoHits = raycaster.intersectObjects(gizmoGroup.children, true);
        if (gizmoHits.length > 0) {
            const hit = gizmoHits[0];
            const action = (hit.object.userData && hit.object.userData.action) ||
                           (hit.object.parent && hit.object.parent.userData && hit.object.parent.userData.action);
            if (action) {
                if (action === 'left' || action === 'right' || action === 'front' || action === 'back' || action === 'up' || action === 'down') {
                    nudge3DObject(action);
                } else if (action === 'rotate') {
                    rotate3DObject(90);
                }
                return;
            }
        }
    }

    // 2. Raycast House Group Objects
    const intersects = raycaster.intersectObjects(houseGroup.children, true);
    let found = null;
    for (let i = 0; i < intersects.length; i++) {
        let obj = intersects[i].object;
        if (obj.userData && obj.userData.isRoofSlab && obj.userData.floor) {
            const surfNames = ['top', 'bottom', 'front', 'back', 'left', 'right', 'cutout'];
            const fIdx = (intersects[i].face && typeof intersects[i].face.materialIndex === 'number') ? intersects[i].face.materialIndex : 0;
            if (typeof openRoofPaintPanel === 'function') {
                openRoofPaintPanel(obj.userData.floor, surfNames[fIdx] || 'top');
            }
            return;
        }
        while (obj && obj !== houseGroup) {
            if (obj.userData && obj.userData.item) {
                if (obj.userData.item.locked) break;
                found = obj.userData;
                if (found.type === 'wall' && intersects[i].face && typeof intersects[i].face.materialIndex === 'number') {
                    const fIdx = intersects[i].face.materialIndex;
                    const intIdx = found.interiorFaceIndex || 4;
                    const extIdx = found.exteriorFaceIndex || 5;
                    let sKey = 'interior';
                    if (fIdx === extIdx) sKey = 'exterior';
                    else if (fIdx === 2) sKey = 'top';
                    else if (fIdx === 0 || fIdx === 1) sKey = 'edges';
                    window._selectedWallSurface = sKey;
                }
                break;
            }
            obj = obj.parent;
        }
        if (found) break;
    }

    if (found) {
        window._selectedSlabParent = found.parentSlab || null;
        select3DObject(found.item, found.floor, found.type);
    } else {
        deselect3DObject();
    }
}

// ============================================================================
// Material & Paint Studio Swatch Actions & State Controller
// ============================================================================
function selectMaterialSwatch(matId) {
    if (!matId || typeof MATERIAL_CATALOG === 'undefined' || !MATERIAL_CATALOG[matId]) return;
    state.activeMaterial = MATERIAL_CATALOG[matId];
    updateMaterialUI();
    if (typeof showToast === 'function') {
        showToast(`Armed brush with ${state.activeMaterial.name}. Click any wall or floor in 2D/3D to paint!`, 'info');
    }
}

function clearActiveMaterial() {
    state.activeMaterial = null;
    updateMaterialUI();
    if (typeof showToast === 'function') {
        showToast('Paint mode cancelled.', 'info');
    }
}

function applyMaterialToAllWalls() {
    if (!state.activeMaterial || state.activeMaterial.category !== 'wall') {
        if (typeof showToast === 'function') {
            showToast('Please select a Wall Finish swatch first!', 'error');
        }
        return;
    }
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    const wallsToPaint = [];
    if (curFloor) {
        if (curFloor.outerWalls && curFloor.outerWalls.length > 0) wallsToPaint.push(...curFloor.outerWalls);
        else if (state.outerWalls) wallsToPaint.push(...state.outerWalls);
        if (curFloor.partitions) wallsToPaint.push(...curFloor.partitions);
    } else {
        if (state.outerWalls) wallsToPaint.push(...state.outerWalls);
        if (state.partitions) wallsToPaint.push(...state.partitions);
    }

    if (wallsToPaint.length === 0) {
        if (typeof showToast === 'function') showToast('No walls found on the current floor!', 'error');
        return;
    }

    wallsToPaint.forEach(w => {
        w.customMaterial = state.activeMaterial.id;
    });

    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    const floorName = curFloor ? curFloor.name : 'current';
    if (typeof showToast === 'function') {
        showToast(`Applied ${state.activeMaterial.name} to all walls on ${floorName} floor!`, 'success');
    }
}

function applyMaterialToFloor() {
    if (!state.activeMaterial || state.activeMaterial.category !== 'floor') {
        if (typeof showToast === 'function') {
            showToast('Please select a Flooring Finish swatch first!', 'error');
        }
        return;
    }
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    if (curFloor) {
        curFloor.floorMaterial = state.activeMaterial.id;
    }
    if (state.currentFloorIndex === 0) {
        state.floorMaterial = state.activeMaterial.id;
    }

    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    const floorName = curFloor ? curFloor.name : 'current';
    if (typeof showToast === 'function') {
        showToast(`Applied ${state.activeMaterial.name} to entire ${floorName} floor slab!`, 'success');
    }
}

function resetMaterialsToDefault() {
    const curFloor = (typeof getCurrentFloor === 'function') ? getCurrentFloor() : null;
    if (curFloor) {
        curFloor.floorMaterial = null;
        if (curFloor.outerWalls) curFloor.outerWalls.forEach(w => delete w.customMaterial);
        if (curFloor.partitions) curFloor.partitions.forEach(w => delete w.customMaterial);
    }
    if (state.outerWalls) state.outerWalls.forEach(w => delete w.customMaterial);
    if (state.partitions) state.partitions.forEach(w => delete w.customMaterial);
    if (state.currentFloorIndex === 0) {
        state.floorMaterial = null;
    }

    state.activeMaterial = null;
    updateMaterialUI();
    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') {
        showToast('All finishes reset to default architectural plaster & concrete.', 'info');
    }
}

function updateMaterialUI() {
    const activeId = state.activeMaterial ? state.activeMaterial.id : null;
    document.querySelectorAll('.mat-swatch-btn').forEach(btn => {
        const matId = btn.getAttribute('data-mat-id');
        if (activeId && matId === activeId) {
            btn.classList.add('ring-2', 'ring-blue-600', 'border-blue-600', 'bg-blue-50/50');
            btn.classList.remove('border-gray-200', 'bg-white');
        } else {
            btn.classList.remove('ring-2', 'ring-blue-600', 'border-blue-600', 'bg-blue-50/50');
            btn.classList.add('border-gray-200', 'bg-white');
        }
    });

    const hud = document.getElementById('active-paint-hud');
    const hudSwatch = document.getElementById('paint-hud-swatch');
    const hudName = document.getElementById('paint-hud-name');
    if (hud && hudSwatch && hudName) {
        if (state.activeMaterial) {
            hudName.textContent = state.activeMaterial.name;
            hudSwatch.style.cssText = state.activeMaterial.previewStyle || ('background-color: ' + state.activeMaterial.colorHex);
            hud.classList.remove('hidden');
        } else {
            hud.classList.add('hidden');
        }
    }
}

window.init3D = init3D;
window.generate3D = generate3D;
window.switchView = switchView;
window.toggleRoof = toggleRoof;
window.updateSunSimulation = updateSunSimulation;
window.setSunPreset = setSunPreset;
window.toggleInteriorLights = toggleInteriorLights;
window.select3DObject = select3DObject;
window.deselect3DObject = deselect3DObject;
window.nudge3DObject = nudge3DObject;
window.rotate3DObject = rotate3DObject;
window.setBalconyWallHeight = setBalconyWallHeight;
window.delete3DSelected = delete3DSelected;
window.toggleNearestDoor = toggleNearestDoor;
window.selectMaterialSwatch = selectMaterialSwatch;
window.clearActiveMaterial = clearActiveMaterial;
window.applyMaterialToAllWalls = applyMaterialToAllWalls;
window.applyMaterialToFloor = applyMaterialToFloor;
window.resetMaterialsToDefault = resetMaterialsToDefault;
window.updateMaterialUI = updateMaterialUI;
window.createProceduralTexture = createProceduralTexture;
window.getThreeMaterial = getThreeMaterial;
window.initHDRILighting = initHDRILighting;
function set3DBalconyStyle(styleVal) {
    if (!selected3DItem || selected3DItem.type !== 'balcony_wall') return;
    if (typeof saveHistory === 'function') saveHistory();
    selected3DItem.style = styleVal || 'solid_parapet';
    if (typeof draw2D === 'function') draw2D();
    generate3D(true);
    update3DGizmoPosition();
}

function set3DOpeningStyle(subType) {
    if (!selected3DItem || (selected3DItem.type !== 'door' && selected3DItem.type !== 'window')) return;
    if (typeof saveHistory === 'function') saveHistory();
    selected3DItem.subType = subType;
    if (typeof draw2D === 'function') draw2D();
    generate3D(true);
    update3DGizmoPosition();
}

function set3DGateOpenType(openType) {
    if (!selected3DItem || selected3DItem.type !== 'door') return;
    if (typeof saveHistory === 'function') saveHistory();
    selected3DItem.gateOpenType = openType;
    if (typeof draw2D === 'function') draw2D();
    generate3D(true);
    update3DGizmoPosition();
}

function set3DOpeningWidth(val) {
    if (!selected3DItem || (selected3DItem.type !== 'door' && selected3DItem.type !== 'window')) return;
    const fl = selected3DFloor || (typeof getCurrentFloor === 'function' ? getCurrentFloor() : null);
    const list = (fl && fl.outerWalls && fl.outerWalls.includes(selected3DItem))
        ? fl.outerWalls
        : ((fl && fl.partitions && fl.partitions.includes(selected3DItem)) ? fl.partitions : state.outerWalls);
    const prevSel = state.selectedObj;
    state.selectedObj = { list, index: list ? list.indexOf(selected3DItem) : -1, item: selected3DItem };
    if (typeof changeSelectedDoorWidth === 'function') changeSelectedDoorWidth(val);
    state.selectedObj = prevSel;
    generate3D(true);
    update3DGizmoPosition();
}

function set3DWallProp(prop, val) {
    if (!selected3DItem) return;
    if (typeof saveHistory === 'function') saveHistory();
    if (prop === 'thickness') {
        const inches = parseFloat(val) || 4.5;
        selected3DItem.thicknessInches = inches;
        selected3DItem.thickness = inches >= 8.5 ? 'thick' : 'thin';
    } else if (prop === 'height') {
        selected3DItem.heightFt = parseFloat(val) || 11;
    } else if (prop === 'material') {
        selected3DItem.customMaterial = val || null;
    }
    if (typeof draw2D === 'function') draw2D();
    generate3D(true);
    update3DGizmoPosition();
}

function set3DPBRProp(prop, val) {
    if (!selected3DItem) return;
    if (typeof saveHistory === 'function') saveHistory();
    if (prop === 'color') selected3DItem.customColor = val;
    else if (prop === 'roughness') selected3DItem.customRoughness = parseFloat(val);
    else if (prop === 'metalness') selected3DItem.customMetalness = parseFloat(val);
    else if (prop === 'scale') selected3DItem.textureScale = Math.max(0.1, parseFloat(val) || 1);
    else if (prop === 'rotation') selected3DItem.textureRotation = parseFloat(val);
    generate3D(true);
    update3DGizmoPosition();
}

function set3DLightProp(prop, val) {
    if (!selected3DItem || selected3DItem.type !== 'mep_light_ceiling') return;
    if (typeof saveHistory === 'function') saveHistory();
    if (prop === 'toggle') {
        selected3DItem.lightOn = (selected3DItem.lightOn === false);
        const btn = document.getElementById('g-light-on');
        if (btn) btn.textContent = selected3DItem.lightOn ? 'ON' : 'OFF';
    } else if (prop === 'intensity') {
        selected3DItem.lightIntensity = parseFloat(val);
    } else if (prop === 'color') {
        selected3DItem.lightColor = val;
    } else if (prop === 'range') {
        selected3DItem.lightRange = parseFloat(val);
    }
    generate3D(true);
    update3DGizmoPosition();
}

function applyLightingPreset(preset) {
    if (preset === 'daylight') {
        interiorLightsManual = false;
        setSunPreset(12.0);
        if (renderer) renderer.toneMappingExposure = 0.88;
    } else if (preset === 'warm_evening') {
        interiorLightsManual = true;
        setSunPreset(17.75);
        interiorLights.forEach(item => {
            if (item.light) { item.light.color.set('#ffd29d'); item.light.intensity = 1.15; }
        });
    } else if (preset === 'cool_white') {
        interiorLightsManual = true;
        setSunPreset(14.0);
        interiorLights.forEach(item => {
            if (item.light) { item.light.color.set('#f0f9ff'); item.light.intensity = 1.0; }
        });
    } else if (preset === 'night_interior') {
        interiorLightsManual = true;
        setSunPreset(21.5);
        interiorLights.forEach(item => {
            if (item.light) { item.light.color.set('#ffe4b5'); item.light.intensity = 1.45; }
        });
    }
    if (typeof showToast === 'function') showToast(`Lighting preset: ${preset.replace('_', ' ')}`, 'info');
}

function set3DKitchenSlabProp(prop, val) {
    const slab = (selected3DItem && selected3DItem.type === 'asset_slab')
        ? selected3DItem
        : ((selected3DItem && (selected3DItem._parentSlab || window._selectedSlabParent)) ||
           (() => {
               const fl = (state.floors && state.floors[state.currentFloorIndex || 0]) || state;
               const slabs = (fl.assets || []).filter(a => a.type === 'asset_slab');
               return slabs.length ? slabs[slabs.length - 1] : null;
           })());
    if (!state.slabPrefs) state.slabPrefs = {};
    state.slabPrefs[prop] = val;
    if (!slab) {
        if (typeof showToast === 'function') showToast('Saved kitchen slab style for next slab.', 'info');
        return;
    }
    if (typeof saveHistory === 'function') saveHistory();
    slab[prop] = val;
    if (prop === 'topColor' && !slab.topMaterial) slab.topMaterial = 'custom';
    if (prop === 'shutterColor' && !slab.shutterMaterial) slab.shutterMaterial = 'custom';
    generate3D(true);
    if (typeof draw2D === 'function') draw2D();
    update3DGizmoPosition();
}

function addOrSelectKitchenAppliance(kind) {
    const slab = (selected3DItem && selected3DItem.type === 'asset_slab')
        ? selected3DItem
        : (selected3DItem && (selected3DItem._parentSlab || window._selectedSlabParent));
    if (!slab) {
        if (typeof setDrawMode === 'function') setDrawMode(kind === 'hob' ? 'slab_hob' : 'slab_sink');
        return;
    }
    if (typeof saveHistory === 'function') saveHistory();
    const ppf = state.pixelsPerFoot || 15;
    const lenPx = Math.hypot((slab.x2 || 0) - (slab.x1 || 0), (slab.y2 || 0) - (slab.y1 || 0));
    const key = kind === 'hob' ? 'hob' : 'sink';
    if (!slab[key]) {
        const defaultPos = key === 'hob' ? lenPx * 0.68 : lenPx * 0.3;
        slab[key] = { arm: 'main', posPx: defaultPos, offsetPx: 0, _kind: key };
        Object.defineProperty(slab[key], '_parentSlab', { value: slab, configurable: true, writable: true, enumerable: false });
        clampKitchenApplianceToSlab(slab, key, slab[key]);
    } else {
        slab[key]._kind = key;
        Object.defineProperty(slab[key], '_parentSlab', { value: slab, configurable: true, writable: true, enumerable: false });
        clampKitchenApplianceToSlab(slab, key, slab[key]);
    }
    window._selectedSlabParent = slab;
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    select3DObject(slab[key], selected3DFloor || (state.floors && state.floors[state.currentFloorIndex || 0]), key === 'hob' ? 'slab_hob' : 'slab_sink');
    if (typeof showToast === 'function') showToast(`${key === 'hob' ? 'Gas Hob' : 'Sink'} ready to edit (constrained to slab).`, 'success');
}

function toggleKitchenCabinets() {
    const slab = (selected3DItem && selected3DItem.type === 'asset_slab')
        ? selected3DItem
        : ((selected3DItem && (selected3DItem._parentSlab || window._selectedSlabParent)) ||
           (() => {
               const fl = (state.floors && state.floors[state.currentFloorIndex || 0]) || state;
               const slabs = (fl.assets || []).filter(a => a.type === 'asset_slab');
               return slabs.length ? slabs[slabs.length - 1] : null;
           })());
    if (!slab) return;
    slab.cabinetsOpen = !slab.cabinetsOpen;
    if (typeof saveHistory === 'function') saveHistory();
    if (typeof showToast === 'function') {
        showToast(slab.cabinetsOpen ? 'Cabinets & Drawers Opened' : 'Cabinets & Drawers Closed', 'info');
    }
}

function switchKitchenApplianceArm() {
    if (!selected3DItem || (selected3DType !== 'slab_sink' && selected3DType !== 'slab_hob' && selected3DItem._kind !== 'sink' && selected3DItem._kind !== 'hob')) return;
    const slab = selected3DItem._parentSlab || window._selectedSlabParent;
    if (!slab || slab.subType !== 'l_shape') return;
    const kind = selected3DItem._kind || (selected3DType === 'slab_hob' ? 'hob' : 'sink');
    const ppf = state.pixelsPerFoot || 15;
    const slabWidthPx = 2 * ppf;
    selected3DItem.arm = (selected3DItem.arm === 'armB') ? 'main' : 'armB';
    selected3DItem.posPx = slabWidthPx + 1.5 * ppf;
    selected3DItem.offsetPx = 0;
    clampKitchenApplianceToSlab(slab, kind, selected3DItem);
    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    update3DGizmoPosition();
}


function update3DPasteButton() {
    const pasteBtn = document.getElementById('gizmo-paste-btn');
    if (!pasteBtn) return;
    const hasClip = !!(window._clipboard3DItem && window._clipboard3DItem.item);
    pasteBtn.disabled = !hasClip;
    if (hasClip) {
        pasteBtn.className = 'px-2 h-7 flex items-center justify-center gap-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg transition cursor-pointer text-[11px] font-bold';
        pasteBtn.title = 'Paste Copied Object (Ctrl+V)';
    } else {
        pasteBtn.className = 'px-2 h-7 flex items-center justify-center gap-1 bg-gray-100 text-gray-400 border border-gray-200 rounded-lg cursor-not-allowed text-[11px] font-bold';
        pasteBtn.title = 'Copy an object first';
    }
}

function copy3DSelected() {
    if (!selected3DItem) return;
    let sourceItem = selected3DItem;
    if (selected3DType === 'slab_sink' || selected3DType === 'slab_hob' || selected3DItem._kind === 'sink' || selected3DItem._kind === 'hob') {
        sourceItem = selected3DItem._parentSlab || window._selectedSlabParent;
        if (!sourceItem) return;
    }
    const floor = selected3DFloor || (state.floors ? state.floors[state.currentFloorIndex || 0] : null);
    let listKey = 'assets';
    if (floor) {
        if (Array.isArray(floor.mepAssets) && floor.mepAssets.includes(sourceItem)) listKey = 'mepAssets';
        else if (Array.isArray(floor.partitions) && floor.partitions.includes(sourceItem)) listKey = 'partitions';
        else if (Array.isArray(floor.outerWalls) && floor.outerWalls.includes(sourceItem)) listKey = 'outerWalls';
    }
    const clone = JSON.parse(JSON.stringify(sourceItem));
    window._clipboard3DItem = { item: clone, listKey };
    update3DPasteButton();
    const titleText = document.getElementById('gizmo-obj-title')?.innerText || 'Object';
    if (typeof showToast === 'function') showToast(`Copied "${titleText}"! Click Paste or press Ctrl+V.`, 'success');
}

function paste3DClipboard() {
    if (!window._clipboard3DItem || !window._clipboard3DItem.item) {
        if (typeof showToast === 'function') showToast('Nothing copied yet. Select an object and click Copy first.', 'warning');
        return;
    }
    const floor = selected3DFloor || (state.floors ? state.floors[state.currentFloorIndex || 0] : state);
    if (!floor) return;
    const listKey = window._clipboard3DItem.listKey || 'assets';
    if (!Array.isArray(floor[listKey])) floor[listKey] = [];
    const ppf = state.pixelsPerFoot || 15;
    const offsetPx = 2.0 * ppf;
    const pasted = JSON.parse(JSON.stringify(window._clipboard3DItem.item));
    if (pasted.x1 !== undefined && pasted.x2 !== undefined) {
        pasted.x1 += offsetPx; pasted.x2 += offsetPx;
        pasted.y1 += offsetPx; pasted.y2 += offsetPx;
    }
    if (pasted.x !== undefined && pasted.y !== undefined) {
        pasted.x += offsetPx; pasted.y += offsetPx;
    }
    // Shift clipboard baseline so consecutive pastes cascade cleanly
    window._clipboard3DItem.item = JSON.parse(JSON.stringify(pasted));
    floor[listKey].push(pasted);
    if (typeof syncStateFloorRefs === 'function') syncStateFloorRefs();
    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    select3DObject(pasted, floor, pasted.type);
    if (typeof showToast === 'function') showToast('Pasted copy in 3D view!', 'success');
}

function toggleSunMenu(forceState) {
    const bar = document.getElementById('sun-simulator-bar');
    if (!bar) return;
    if (forceState === true) bar.classList.remove('hidden');
    else if (forceState === false) bar.classList.add('hidden');
    else bar.classList.toggle('hidden');
}

function syncFloorCutoffDropdown(allFloors) {
    const sel = document.getElementById('floor-cutoff-select');
    if (!sel || !Array.isArray(allFloors)) return;
    const curVal = (state.max3DFloorIndex !== undefined && state.max3DFloorIndex >= 0 && state.max3DFloorIndex < allFloors.length)
        ? String(state.max3DFloorIndex) : '-1';
    let html = '<option value="-1">3D: All Floors</option>';
    allFloors.forEach((fl, idx) => {
        const label = (fl && fl.name) ? fl.name : (idx === 0 ? 'Ground' : `Floor ${idx}`);
        html += `<option value="${idx}">Up to ${label}</option>`;
    });
    if (sel.innerHTML !== html) sel.innerHTML = html;
    sel.value = curVal;
}

function setMax3DFloor(val) {
    const num = parseInt(val, 10);
    state.max3DFloorIndex = (Number.isFinite(num) && num >= 0) ? num : -1;
    generate3D();
    if (typeof showToast === 'function') {
        if (state.max3DFloorIndex >= 0) {
            const fl = state.floors && state.floors[state.max3DFloorIndex];
            const name = (fl && fl.name) ? fl.name : (state.max3DFloorIndex === 0 ? 'Ground' : `Floor ${state.max3DFloorIndex}`);
            showToast(`3D View: Showing up to ${name} (floors above hidden)`, 'info');
        } else {
            showToast('3D View: Showing all floors', 'info');
        }
    }
}

function set3DAlmiraProp(prop, val) {
    if (!state.almiraPrefs) state.almiraPrefs = {};
    if (prop === 'almiraFinish') state.almiraPrefs.almiraFinish = val;
    if (prop === 'customColor') state.almiraPrefs.customColor = val;
    const target = (selected3DItem && selected3DItem.type === 'furn_almira') ? selected3DItem : null;
    if (!target) return;
    if (typeof saveHistory === 'function') saveHistory();
    target[prop] = val;
    if (prop === 'almiraFinish' && !val.includes('paint')) {
        // Clear solid paint tint when switching back to natural wood/steel texture
        if (val === 'teak_wood' || val === 'walnut_wood' || val === 'grey_oak' || val === 'brushed_steel') {
            delete target.customColor;
        }
    }
    generate3D(true);
    update3DGizmoPosition();
}

function toggleWardrobeDoors() {
    const target = (selected3DItem && selected3DItem.type === 'furn_almira')
        ? selected3DItem
        : (() => {
            const fl = (state.floors && state.floors[state.currentFloorIndex || 0]) || state;
            const wards = (fl.assets || []).filter(a => a.type === 'furn_almira');
            return wards.length ? wards[wards.length - 1] : null;
        })();
    if (!target) return;
    target.wardrobeOpen = !target.wardrobeOpen;
    if (typeof saveHistory === 'function') saveHistory();
    if (typeof showToast === 'function') {
        showToast(target.wardrobeOpen ? 'Wardrobe Doors & Drawers Opened' : 'Wardrobe Closed', 'info');
    }
}

function setBaseSlabHeight(val) {
    const num = Math.max(0, Math.min(12, parseFloat(val) || 0));
    state.plinthHeightFt = num;
    const inp = document.getElementById('base-slab-height');
    if (inp && parseFloat(inp.value) !== num) inp.value = String(num);
    const badge = document.getElementById('base-slab-badge');
    if (badge) badge.textContent = num > 0 ? `${num} ft (Elevated)` : '0 ft (Ground)';
    if (typeof saveHistory === 'function') saveHistory();
    generate3D();
    if (typeof renderActiveElevation === 'function') renderActiveElevation();
    if (typeof showToast === 'function') {
        showToast(num > 0 ? `Base Slab set to ${num} ft above ground.` : 'Base Slab set to 0 ft (Ground level).', 'info');
    }
}

function updateSelectedBaseSlabHeight(val) {
    const h = Math.max(0.5, Math.min(10, parseFloat(val) || 2));
    const target = (selected3DItem && selected3DItem.type === 'asset_base_slab')
        ? selected3DItem
        : ((state.selectedObj && state.selectedObj.item && state.selectedObj.item.type === 'asset_base_slab') ? state.selectedObj.item : null);
    if (!target) return;
    if (typeof saveHistory === 'function') saveHistory();
    target.heightFt = h;
    const inp1 = document.getElementById('base-slab-item-height');
    if (inp1) inp1.value = String(h);
    const inp2 = document.getElementById('g-baseslab-height');
    if (inp2) inp2.value = String(h);
    generate3D();
    if (typeof draw2D === 'function') draw2D();
    update3DGizmoPosition();
}

window.updateSelectedBaseSlabHeight = updateSelectedBaseSlabHeight;
window.setBaseSlabHeight = setBaseSlabHeight;
window.toggleWardrobeDoors = toggleWardrobeDoors;
window.set3DAlmiraProp = set3DAlmiraProp;
window.toggleSunMenu = toggleSunMenu;
window.syncFloorCutoffDropdown = syncFloorCutoffDropdown;
window.setMax3DFloor = setMax3DFloor;
window.copy3DSelected = copy3DSelected;
window.paste3DClipboard = paste3DClipboard;
window.update3DPasteButton = update3DPasteButton;
window.toggleKitchenCabinets = toggleKitchenCabinets;
window.switchKitchenApplianceArm = switchKitchenApplianceArm;
window.set3DKitchenSlabProp = set3DKitchenSlabProp;
window.addOrSelectKitchenAppliance = addOrSelectKitchenAppliance;
window.set3DLightProp = set3DLightProp;
window.applyLightingPreset = applyLightingPreset;
window.set3DPBRProp = set3DPBRProp;
window.set3DBalconyStyle = set3DBalconyStyle;
function aiAutoFixLighting() {
    if (typeof switchView === 'function' && state && state.currentView !== '3d' && state.currentView !== 'walk') {
        switchView('3d');
    }
    if (typeof updateSunSimulation === 'function') {
        interiorLightsManual = true;
        updateSunSimulation(15.5);
    }
    if (typeof renderer !== 'undefined' && renderer) {
        renderer.toneMappingExposure = 1.04;
        if (renderer.shadowMap) renderer.shadowMap.needsUpdate = true;
    }
    if (typeof dirLight !== 'undefined' && dirLight) {
        dirLight.intensity = 1.35;
        dirLight.shadow.bias = -0.00012;
        dirLight.shadow.normalBias = 0.035;
    }
    if (typeof hemiLight !== 'undefined' && hemiLight) hemiLight.intensity = 0.68;
    if (typeof ambLight !== 'undefined' && ambLight) ambLight.intensity = 0.22;
    if (window._fillSkyLight) window._fillSkyLight.intensity = 0.45;
    if (typeof interiorLights !== 'undefined' && Array.isArray(interiorLights)) {
        interiorLights.forEach(l => {
            if (l && l.isLight) l.intensity = Math.max(0.75, l.intensity || 0.85);
        });
    }
    window._needs3DRender = true;
    if (typeof showToast === 'function') {
        showToast('AI Lighting calibrated: balanced 3:30 PM key sun, soft interior fill & crisp shadows!', 'success');
    }
}
window.aiAutoFixLighting = aiAutoFixLighting;

window.set3DOpeningStyle = set3DOpeningStyle;
window.set3DOpeningWidth = set3DOpeningWidth;
window.set3DWallProp = set3DWallProp;
window.scale3DObject = scale3DObject;
window.setFloorGhostingOpacity = setFloorGhostingOpacity;

// ============================================================================
// Camera Setup, Live Preview Window & Twinmotion-Style Walkthrough Video Export
// ============================================================================
function getFloorBaseElevation3D(floorIdx) {
    const scale = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale;
    let y = (floorIdx > 0 ? Math.max(0, Number(state.plinthHeightFt) || 0) * ppf3D : 0);
    for (let i = 0; i < floorIdx; i++) {
        const fl = state.floors && state.floors[i];
        const hFt = (fl && Number(fl.wallHeightFt) > 0) ? Number(fl.wallHeightFt) : (Number(state.wallHeightFt) || 11);
        const sFt = (fl && Number(fl.roofThicknessFt) > 0) ? Number(fl.roofThicknessFt) : 0.75;
        y += (hFt + sFt) * ppf3D;
    }
    return y;
}

function toggleCameraStudio(forceState) {
    const panel = document.getElementById('camera-studio-panel');
    if (!panel) return;
    const show = (typeof forceState === 'boolean') ? forceState : panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !show);
    if (show) {
        refreshCameraStudioUI();
    }
}

function addCameraFromUI() {
    if (!Array.isArray(state.cameras)) state.cameras = [];
    if (!Array.isArray(state.cameraPath)) state.cameraPath = [];

    const scale = 0.5;
    const curFlIdx = state.currentFloorIndex || 0;
    const camNum = state.cameras.length + 1;
    let camX = 0, camY = 260, tgtX = 0, tgtY = 0, eyeFt = 5.5, tgtFt = 5.0;

    if ((state.currentView === '3d' || state.currentView === 'walk') && camera) {
        const ppf3D = (state.pixelsPerFoot || 15) * scale;
        const baseY = getFloorBaseElevation3D(curFlIdx);
        camX = Math.round(camera.position.x / scale);
        camY = Math.round(camera.position.z / scale);
        eyeFt = Math.max(1.5, Number(((camera.position.y - baseY) / ppf3D).toFixed(1)));
        const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        tgtX = Math.round((camera.position.x + lookDir.x * 60) / scale);
        tgtY = Math.round((camera.position.z + lookDir.z * 60) / scale);
        tgtFt = Math.max(0.5, Number(((camera.position.y + lookDir.y * 60 - baseY) / ppf3D).toFixed(1)));
    } else {
        // Default entrance position looking toward the house center
        const poly = state.boundaryPolygon || [];
        if (poly.length >= 4) {
            const p0 = poly[0], p1 = poly[1];
            const mx = (p0.x + p1.x) * 0.5;
            const my = (p0.y + p1.y) * 0.5;
            const ppf = state.pixelsPerFoot || 15;
            camX = Math.round(mx);
            camY = Math.round(my + 10 * ppf);
            tgtX = Math.round(mx);
            tgtY = Math.round(my - 10 * ppf);
        }
    }

    const camId = 'cam_' + Date.now() + '_' + camNum;
    const cam = {
        id: camId,
        name: `Camera ${camNum}`,
        x: camX,
        y: camY,
        floorIndex: curFlIdx,
        eyeHeightFt: eyeFt,
        targetX: tgtX,
        targetY: tgtY,
        targetHeightFt: tgtFt,
        fov: 60
    };
    state.cameras.push(cam);
    state.activeCameraId = camId;
    state.cameraPath.push({ cameraId: camId, x: cam.x, y: cam.y, floorIndex: curFlIdx, eyeHeightFt: eyeFt });

    refreshCameraStudioUI();
    if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') showToast(`Created ${cam.name}`, 'success');
}

function selectCameraPreset(camId, jumpTo3D = true) {
    const cam = (state.cameras || []).find(c => c.id === camId);
    if (!cam) return;
    state.activeCameraId = camId;
    refreshCameraStudioUI();

    if (jumpTo3D) {
        if (state.currentView !== '3d') switchView('3d');
        if (camera && orbitControls) {
            const scale = 0.5;
            const ppf3D = (state.pixelsPerFoot || 15) * scale;
            const baseY = getFloorBaseElevation3D(cam.floorIndex || 0);
            camera.position.set(cam.x * scale, baseY + (cam.eyeHeightFt || 5.5) * ppf3D, cam.y * scale);
            orbitControls.target.set((cam.targetX ?? 0) * scale, baseY + (cam.targetHeightFt ?? 5.0) * ppf3D, (cam.targetY ?? 0) * scale);
            orbitControls.update();
            window._needs3DRender = true;
            if (typeof renderer !== 'undefined' && renderer && renderer.shadowMap) {
                renderer.shadowMap.needsUpdate = true;
            }
        }
    }
    if (typeof draw2D === 'function') draw2D();
}

function deleteCameraPreset(camId) {
    state.cameras = (state.cameras || []).filter(c => c.id !== camId);
    state.cameraPath = (state.cameraPath || []).filter(p => p.cameraId !== camId);
    if (state.activeCameraId === camId) {
        state.activeCameraId = (state.cameras[0] && state.cameras[0].id) || null;
    }
    refreshCameraStudioUI();
    if (typeof draw2D === 'function') draw2D();
}

function renderCameraPreview(camObj) {
    const prevCanvas = document.getElementById('camera-preview-canvas');
    const lbl = document.getElementById('camera-preview-label');
    if (!prevCanvas) return;
    const ctx2d = prevCanvas.getContext('2d');
    if (!camObj) {
        if (ctx2d) {
            ctx2d.fillStyle = '#020617';
            ctx2d.fillRect(0, 0, prevCanvas.width, prevCanvas.height);
        }
        if (lbl) lbl.textContent = 'Click + to add camera';
        return;
    }
    if (lbl) lbl.textContent = `${camObj.name} · Eye ${camObj.eyeHeightFt || 5.5} ft`;

    if (!is3DInitialized && typeof init3D === 'function') init3D();
    if (state.is3DDirty || !houseGroup || houseGroup.children.length === 0) {
        if (typeof generate3D === 'function') generate3D(true);
    }
    if (!renderer || !scene) return;

    const scale = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale;
    const baseY = getFloorBaseElevation3D(camObj.floorIndex || 0);
    const pw = prevCanvas.width;
    const ph = prevCanvas.height;

    const prevCam = new THREE.PerspectiveCamera(camObj.fov || 60, pw / (ph || 1), 0.5, 12000);
    prevCam.position.set(camObj.x * scale, baseY + (camObj.eyeHeightFt || 5.5) * ppf3D, camObj.y * scale);
    prevCam.lookAt((camObj.targetX ?? 0) * scale, baseY + (camObj.targetHeightFt ?? 5.0) * ppf3D, (camObj.targetY ?? 0) * scale);

    const oldSize = renderer.getSize(new THREE.Vector2());
    const oldPR = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    renderer.setSize(pw, ph, false);
    renderer.render(scene, prevCam);
    if (ctx2d) ctx2d.drawImage(renderer.domElement, 0, 0, pw, ph);

    renderer.setPixelRatio(oldPR);
    renderer.setSize(oldSize.x || 800, oldSize.y || 600, false);
    window._needs3DRender = true;
}

function refreshCameraStudioUI() {
    const listEl = document.getElementById('camera-list-container');
    const cams = state.cameras || [];
    if (listEl) {
        if (cams.length === 0) {
            listEl.innerHTML = '<div class="text-[11px] text-slate-400 italic py-2 text-center">No cameras yet. Click + or "Plot in 2D".</div>';
        } else {
            listEl.innerHTML = cams.map(c => {
                const active = c.id === state.activeCameraId;
                return `
                <div class="flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg border ${active ? 'bg-sky-500/20 border-sky-400 text-white' : 'bg-slate-800/80 border-slate-700 text-slate-300'}">
                    <button type="button" onclick="selectCameraPreset('${c.id}', true)" class="flex-1 text-left font-bold text-[11px] truncate cursor-pointer">
                        <i class="fa-solid fa-camera text-sky-400 mr-1"></i>${c.name}
                    </button>
                    <button type="button" onclick="moveCameraOrder('${c.id}', -1)" class="text-slate-400 hover:text-white px-0.5 cursor-pointer" title="Move Earlier"><i class="fa-solid fa-chevron-up text-[9px]"></i></button>
                    <button type="button" onclick="moveCameraOrder('${c.id}', 1)" class="text-slate-400 hover:text-white px-0.5 cursor-pointer" title="Move Later"><i class="fa-solid fa-chevron-down text-[9px]"></i></button>
                    <button type="button" onclick="deleteCameraPreset('${c.id}')" class="text-slate-400 hover:text-red-400 px-0.5 cursor-pointer" title="Delete Camera">
                        <i class="fa-solid fa-trash-can text-[10px]"></i>
                    </button>
                </div>`;
            }).join('');
        }
    }
    const activeCam = cams.find(c => c.id === state.activeCameraId) || cams[0] || null;
    if (listEl && activeCam) {
        const ppf = state.pixelsPerFoot || 15;
        const xFt = (activeCam.x / ppf).toFixed(1);
        const yFt = (activeCam.y / ppf).toFixed(1);
        const eyeFt = (activeCam.eyeHeightFt !== undefined ? activeCam.eyeHeightFt : 5.5);
        const yawRad = Math.atan2((activeCam.targetY ?? activeCam.y) - activeCam.y, (activeCam.targetX ?? activeCam.x + 40) - activeCam.x);
        const yawDeg = Math.round(((yawRad * 180 / Math.PI) + 360) % 360);
        const tgtFt = (activeCam.targetHeightFt !== undefined ? activeCam.targetHeightFt : 5.0);
        listEl.innerHTML += `
        <div class="mt-2 p-2 rounded-lg bg-slate-800/90 border border-slate-700 space-y-1.5 text-[10px]">
            <div class="font-bold text-sky-300 uppercase tracking-wider">Edit ${activeCam.name}</div>
            <div class="grid grid-cols-3 gap-1">
                <div>
                    <label class="text-slate-400 block">X (ft)</label>
                    <input type="number" step="1" value="${xFt}" onchange="updateSelectedCameraProp('xFt', this.value)" class="w-full bg-slate-900 border border-slate-600 rounded px-1.5 py-0.5 text-white font-bold">
                </div>
                <div>
                    <label class="text-slate-400 block">Y (ft)</label>
                    <input type="number" step="1" value="${yFt}" onchange="updateSelectedCameraProp('yFt', this.value)" class="w-full bg-slate-900 border border-slate-600 rounded px-1.5 py-0.5 text-white font-bold">
                </div>
                <div>
                    <label class="text-slate-400 block">Eye (ft)</label>
                    <input type="number" step="0.5" min="1" max="50" value="${eyeFt}" onchange="updateSelectedCameraProp('eyeHeightFt', this.value)" class="w-full bg-slate-900 border border-slate-600 rounded px-1.5 py-0.5 text-white font-bold">
                </div>
            </div>
            <div class="grid grid-cols-2 gap-1.5 items-center">
                <div>
                    <label class="text-slate-400 block">Facing (${yawDeg}°)</label>
                    <input type="range" min="0" max="359" step="5" value="${yawDeg}" oninput="setSelectedCameraYaw(this.value)" class="w-full accent-sky-400 cursor-pointer">
                </div>
                <div>
                    <label class="text-slate-400 block">Target Elev (ft)</label>
                    <input type="number" step="0.5" min="0" max="50" value="${tgtFt}" onchange="updateSelectedCameraProp('targetHeightFt', this.value)" class="w-full bg-slate-900 border border-slate-600 rounded px-1.5 py-0.5 text-white font-bold">
                </div>
            </div>
            <div class="grid grid-cols-2 gap-1.5 items-center">
                <div>
                    <label class="text-slate-400 block">Lens FOV (${activeCam.fov || 60}°)</label>
                    <input type="range" min="35" max="100" step="5" value="${activeCam.fov || 60}" oninput="updateSelectedCameraProp('fov', this.value)" class="w-full accent-sky-400 cursor-pointer">
                </div>
                <button type="button" onclick="captureCurrent3DToCamera('${activeCam.id}')" class="mt-3 py-1 px-1.5 rounded bg-sky-600/80 hover:bg-sky-500 text-white font-bold cursor-pointer" title="Update this camera to match your current 3D view">
                    <i class="fa-solid fa-crosshairs mr-1"></i> Set from 3D
                </button>
            </div>
        </div>`;
    }
    renderCameraPreview(activeCam);
}

function updateSelectedCameraProp(prop, val) {
    const cam = (state.cameras || []).find(c => c.id === state.activeCameraId);
    if (!cam) return;
    const ppf = state.pixelsPerFoot || 15;
    const num = parseFloat(val);
    if (isNaN(num)) return;
    if (prop === 'xFt') {
        const dx = num * ppf - cam.x;
        cam.x = num * ppf;
        cam.targetX = (cam.targetX ?? cam.x) + dx;
    } else if (prop === 'yFt') {
        const dy = num * ppf - cam.y;
        cam.y = num * ppf;
        cam.targetY = (cam.targetY ?? cam.y) + dy;
    } else if (prop === 'eyeHeightFt') {
        cam.eyeHeightFt = Math.max(1, Math.min(60, num));
    } else if (prop === 'targetHeightFt') {
        cam.targetHeightFt = Math.max(0, Math.min(60, num));
    } else if (prop === 'fov') {
        cam.fov = Math.max(30, Math.min(110, num));
    }
    const pathPt = (state.cameraPath || []).find(p => p.cameraId === cam.id);
    if (pathPt) {
        pathPt.x = cam.x;
        pathPt.y = cam.y;
        pathPt.eyeHeightFt = cam.eyeHeightFt;
    }
    refreshCameraStudioUI();
    if (typeof draw2D === 'function') draw2D();
}

function setSelectedCameraYaw(deg) {
    const cam = (state.cameras || []).find(c => c.id === state.activeCameraId);
    if (!cam) return;
    const ppf = state.pixelsPerFoot || 15;
    const rad = (parseFloat(deg) || 0) * Math.PI / 180;
    const dist = 12 * ppf;
    cam.targetX = Math.round(cam.x + Math.cos(rad) * dist);
    cam.targetY = Math.round(cam.y + Math.sin(rad) * dist);
    refreshCameraStudioUI();
    if (typeof draw2D === 'function') draw2D();
}

function moveCameraOrder(camId, dir) {
    const cams = state.cameras || [];
    const idx = cams.findIndex(c => c.id === camId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= cams.length) return;
    [cams[idx], cams[nextIdx]] = [cams[nextIdx], cams[idx]];
    state.cameraPath = cams.map(c => ({ cameraId: c.id, x: c.x, y: c.y, floorIndex: c.floorIndex || 0, eyeHeightFt: c.eyeHeightFt || 5.5 }));
    refreshCameraStudioUI();
    if (typeof draw2D === 'function') draw2D();
}

function captureCurrent3DToCamera(camId) {
    const cam = (state.cameras || []).find(c => c.id === camId);
    if (!cam || !camera) return;
    const scale = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale;
    const baseY = getFloorBaseElevation3D(cam.floorIndex || 0);
    cam.x = Math.round(camera.position.x / scale);
    cam.y = Math.round(camera.position.z / scale);
    cam.eyeHeightFt = Math.max(1.5, Number(((camera.position.y - baseY) / ppf3D).toFixed(1)));
    const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    cam.targetX = Math.round((camera.position.x + lookDir.x * 60) / scale);
    cam.targetY = Math.round((camera.position.z + lookDir.z * 60) / scale);
    cam.targetHeightFt = Math.max(0.5, Number(((camera.position.y + lookDir.y * 60 - baseY) / ppf3D).toFixed(1)));
    const pPt = (state.cameraPath || []).find(p => p.cameraId === cam.id);
    if (pPt) { pPt.x = cam.x; pPt.y = cam.y; pPt.eyeHeightFt = cam.eyeHeightFt; }
    refreshCameraStudioUI();
    if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') showToast(`Updated ${cam.name} from current 3D view`, 'success');
}

function stopCameraWalkthroughPath() {
    window._activeCameraPathPlayback = false;
    const wrap = document.getElementById('cam-playback-progress-wrap');
    if (wrap) wrap.classList.add('hidden');
}

window.moveCameraOrder = moveCameraOrder;
window.captureCurrent3DToCamera = captureCurrent3DToCamera;
window.stopCameraWalkthroughPath = stopCameraWalkthroughPath;
window.updateSelectedCameraProp = updateSelectedCameraProp;
window.setSelectedCameraYaw = setSelectedCameraYaw;

function toggle2DCameraPathMode() {
    if (state.currentView !== '2d') switchView('2d');
    if (state.drawMode === 'camera_path') {
        if (typeof setDrawMode === 'function') setDrawMode('edit');
        if (typeof showToast === 'function') showToast('Exited 2D camera path mode', 'info');
    } else {
        if (typeof setDrawMode === 'function') setDrawMode('camera_path');
        if (typeof showToast === 'function') showToast('Click point-to-point on the 2D plan to place cameras along your walkthrough path!', 'info');
    }
}

function clearCameraPath() {
    state.cameraPath = [];
    state.cameras = [];
    state.activeCameraId = null;
    refreshCameraStudioUI();
    if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') showToast('Cleared camera walkthrough path', 'info');
}

function buildWalkthroughSpline() {
    const pts = (state.cameraPath && state.cameraPath.length >= 2) ? state.cameraPath : (state.cameras || []);
    if (pts.length < 2) return null;
    const scale = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale;
    const vecs = pts.map(p => {
        const baseY = getFloorBaseElevation3D(p.floorIndex || 0);
        return new THREE.Vector3(p.x * scale, baseY + (p.eyeHeightFt || 5.5) * ppf3D, p.y * scale);
    });
    return new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.45);
}

function playCameraWalkthroughPath(onComplete = null) {
    const curve = buildWalkthroughSpline();
    if (!curve) {
        if (typeof showToast === 'function') showToast('Add at least 2 camera points (using + or Plot in 2D) to play a walkthrough.', 'warning');
        if (typeof onComplete === 'function') onComplete();
        return;
    }
    if (state.currentView !== '3d') switchView('3d');
    if (!camera || !orbitControls) {
        if (typeof onComplete === 'function') onComplete();
        return;
    }

    window._activeCameraPathPlayback = true;
    const pts = (state.cameraPath && state.cameraPath.length >= 2) ? state.cameraPath : state.cameras;
    const speedMult = parseFloat(document.getElementById('cam-walk-speed')?.value || '1.0') || 1.0;
    const aimMode = document.getElementById('cam-aim-mode')?.value || 'keyframe';
    const durationMs = Math.max(3000, (pts.length * 2400) / speedMult);
    const startTime = performance.now();
    const prevDamping = orbitControls.enableDamping;
    const prevFov = camera.fov;
    orbitControls.enabled = false;

    const scale = 0.5;
    const ppf3D = (state.pixelsPerFoot || 15) * scale;
    const camObjs = pts.map(p => (state.cameras || []).find(c => c.id === p.cameraId) || p);
    const targetVecs = camObjs.map(c => {
        const bY = getFloorBaseElevation3D(c.floorIndex || 0);
        return new THREE.Vector3((c.targetX ?? c.x) * scale, bY + (c.targetHeightFt ?? 5.0) * ppf3D, (c.targetY ?? c.y) * scale);
    });
    const targetCurve = (targetVecs.length >= 2) ? new THREE.CatmullRomCurve3(targetVecs, false, 'catmullrom', 0.45) : null;

    const progWrap = document.getElementById('cam-playback-progress-wrap');
    const progBar = document.getElementById('cam-playback-progress-bar');
    if (progWrap) progWrap.classList.remove('hidden');

    function stepPlayback(now) {
        if (!window._activeCameraPathPlayback) {
            orbitControls.enabled = true;
            orbitControls.enableDamping = prevDamping;
            camera.fov = prevFov;
            camera.updateProjectionMatrix();
            if (progWrap) progWrap.classList.add('hidden');
            if (typeof onComplete === 'function') onComplete();
            return;
        }
        const t = Math.min(1, (now - startTime) / durationMs);
        if (progBar) progBar.style.width = `${Math.round(t * 100)}%`;
        const pos = curve.getPointAt(t);
        camera.position.copy(pos);

        // Smoothly interpolate FOV across keyframes
        const fIdx = Math.min(camObjs.length - 1, Math.floor(t * (camObjs.length - 1)));
        const nIdx = Math.min(camObjs.length - 1, fIdx + 1);
        const segT = (camObjs.length > 1) ? ((t * (camObjs.length - 1)) - fIdx) : 0;
        const fovA = camObjs[fIdx]?.fov || 60;
        const fovB = camObjs[nIdx]?.fov || 60;
        camera.fov = fovA + (fovB - fovA) * segT;
        camera.updateProjectionMatrix();

        let lookPt;
        if (aimMode === 'keyframe' && targetCurve) {
            lookPt = targetCurve.getPointAt(t);
        } else {
            const lookT = Math.min(1, t + 0.03);
            lookPt = curve.getPointAt(lookT);
        }
        camera.lookAt(lookPt);
        window._needs3DRender = true;
        if (t < 1) {
            requestAnimationFrame(stepPlayback);
        } else {
            window._activeCameraPathPlayback = false;
            orbitControls.enabled = true;
            orbitControls.enableDamping = prevDamping;
            camera.fov = prevFov;
            camera.updateProjectionMatrix();
            orbitControls.target.copy(lookPt);
            orbitControls.update();
            if (progWrap) progWrap.classList.add('hidden');
            if (typeof onComplete === 'function') onComplete();
        }
    }
    requestAnimationFrame(stepPlayback);
}

function exportCameraWalkthroughVideo() {
    const curve = buildWalkthroughSpline();
    if (!curve) {
        if (typeof showToast === 'function') showToast('Add at least 2 camera points along a path before exporting video.', 'warning');
        return;
    }
    if (state.currentView !== '3d') switchView('3d');
    if (!renderer || !renderer.domElement || typeof MediaRecorder === 'undefined') {
        if (typeof showToast === 'function') showToast('Video recording is not supported in this browser.', 'error');
        return;
    }

    const btn = document.getElementById('btn-export-cam-video');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Recording...';
    }

    const stream = renderer.domElement.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
    recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Vastu_Walkthrough_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-film mr-1"></i> Export Video';
        }
        if (typeof showToast === 'function') showToast('Walkthrough video exported (.webm)!', 'success');
    };

    recorder.start(100);
    playCameraWalkthroughPath(() => {
        if (recorder.state === 'recording') recorder.stop();
    });
}

window.toggleCameraStudio = toggleCameraStudio;
window.addCameraFromUI = addCameraFromUI;
window.selectCameraPreset = selectCameraPreset;
window.deleteCameraPreset = deleteCameraPreset;
window.refreshCameraStudioUI = refreshCameraStudioUI;
window.toggle2DCameraPathMode = toggle2DCameraPathMode;
window.clearCameraPath = clearCameraPath;
window.playCameraWalkthroughPath = playCameraWalkthroughPath;
window.exportCameraWalkthroughVideo = exportCameraWalkthroughVideo;

