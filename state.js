/**
 * ============================================================================
 * state.js - Central State Management, Catalogs, Factories & Geometry Math
 * ============================================================================
 */

// Global Application State Object
var state = {
    step: 1,
    plotType: 'proper',
    dimensions: { w: 30, l: 50 },
    tiltDimensions: { front: 30, back: 32, left: 50, right: 52 },
    polygonVertices: [], // Multi-Point polygon vertices [{x, y}, ...] for irregular plots
    roads: { front: true, back: false, left: false, right: false },
    door: 'front',
    boundaryPolygon: [],
    floors: [
        { name: 'Ground', outerWalls: [], partitions: [], rooms: [], assets: [], chajjas: [], measurements: [], mepAssets: [], history: [] }
    ],
    currentFloorIndex: 0,
    constructionTier: 'standard', // 'standard' | 'premium' | 'luxury' | 'custom'
    customCostRate: 1800,
    showRoof: false,
    showMepLayer: false, // Toggleable MEP Layer (Electrical, Plumbing & Sanitary)
    // CAD Layer Manager state (Update 9)
    layers: {
        plot: { id: 'plot', name: 'Plot Boundary', visible: true, locked: false, icon: 'fa-vector-square', color: '#2563eb' },
        walls: { id: 'walls', name: 'Architectural Walls', visible: true, locked: false, icon: 'fa-bars-staggered', color: '#374151' },
        openings: { id: 'openings', name: 'Doors & Windows', visible: true, locked: false, icon: 'fa-door-open', color: '#f59e0b' },
        furniture: { id: 'furniture', name: 'Furniture & Decor', visible: true, locked: false, icon: 'fa-couch', color: '#8b5cf6' },
        dimensions: { id: 'dimensions', name: 'Dimensions & Clearances', visible: true, locked: false, icon: 'fa-ruler-combined', color: '#0f766e' },
        structural: { id: 'structural', name: 'Structural (Columns, Slabs, Stairs)', visible: true, locked: false, icon: 'fa-cubes', color: '#ea580c' },
        mep_electrical: { id: 'mep_electrical', name: 'Electrical (MEP)', visible: true, locked: false, icon: 'fa-bolt', color: '#eab308' },
        mep_plumbing: { id: 'mep_plumbing', name: 'Plumbing & Sanitary', visible: true, locked: false, icon: 'fa-faucet-drip', color: '#06b6d4' },
        landscape: { id: 'landscape', name: 'Site, Roads & Compound', visible: true, locked: false, icon: 'fa-road', color: '#10b981' }
    },
    // Angle Snapping & Ortho Guide Tools (Update 5)
    angleSnap: {
        enabled: true,
        strictOrtho: false,
        angles: [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180]
    },
    // Advanced Offset Tool state (Update 6)
    offsetSettings: {
        distanceInches: 4.5,
        sourceWall: null,
        activeSide: 1
    },
    compound: {
        enabled: false,           // Outer compound wall enabled/disabled
        setbacks: {
            front: 5,             // Front setback in ft (default 5 ft)
            back: 3,              // Back setback in ft (0 or 3 ft)
            left: 3,              // Left setback in ft (0 or 3 ft)
            right: 3              // Right setback in ft (0 or 3 ft)
        },
        heightFt: 5.0,            // Wall height slider 4 ft to 7 ft (default 5 ft)
        gateStyle: 'sliding',     // 'sliding' | 'double_leaf' | 'open'
        addRamp: true,            // Add Car Parking Ramp (Slope to Road)
        gateWidthFt: 9.0          // Entrance gate opening width in ft
    },
    drawMode: 'wall',
    showVastu: false,
    showDimensions: true,
    pixelsPerFoot: 15,
    stairSettings: {
        layout: 'u_shape',  // 'u_shape' | 'l_shape' | 'straight'
        numSteps: 20,       // 19, 20, 21 steps for 11 ft height
        flightWidthFt: 3.0, // 3.0, 3.5, 4.0 ft
        autoCutout: true,   // Automatic Roof/Ceiling Cutout (Void)
        flip: false,
        totalHeightFt: 11.0 // 11 ft standard building height
    },
    pillarSettings: {
        shape: 'quad',       // 'quad' | 'circle'
        w: 1.0,              // width in ft (quad)
        d: 2.0,              // depth in ft (quad)
        diameter: 1.5,       // diameter in ft (circle)
        radius: 0.75,        // radius in ft (circle)
        rotation: 0          // 0, 90, 180, 270 deg
    },
    sunSimulation: {
        hour: 12.0,          // 0.0 to 24.0 (12.0 = Noon)
        interiorLightsManual: null // null: auto, true: forced ON, false: forced OFF
    },
    activeMaterial: null, // Currently selected material definition from MATERIAL_CATALOG
    activeSnapWall: null,
    hoverSnap: null,
    continuousSnap: null,
    activeSnapPoint: null, // Visual magnetic CAD snap indicator
    activeAngleGuide: null, // CAD angle snapping guide ray & badge
    selectedObj: null,      // Primary selected object (maintains backward compatibility)
    selectedObjects: [],    // Multiple Selection array (Update 8)
    isMarquee: false,       // Box-select marquee active flag
    marqueeStart: { x: 0, y: 0 },
    marqueeCurrent: { x: 0, y: 0 },
    dragState: null,
    origItem: null,
    origItemsMap: new Map(), // Snapshot of items during multi-drag
    zoom: 1,
    panX: 0,
    panY: 0,
    isPanning: false,
    panStartX: 0,
    panStartY: 0
};
window.state = state;

// ============================================================================
// Custom Wall Paint, Texture & Flooring Material Studio Catalog
// ============================================================================
const MATERIAL_CATALOG = {
    // 1. Wall Finishes
    'wall_warm_ivory': {
        id: 'wall_warm_ivory',
        name: 'Warm Ivory',
        category: 'wall',
        colorHex: '#fdfbf7',
        textureType: null,
        roughness: 0.85,
        metalness: 0.05,
        badge: 'Paint',
        previewStyle: 'background-color: #fdfbf7; border: 1px solid #d1d5db;'
    },
    'wall_royal_blue': {
        id: 'wall_royal_blue',
        name: 'Royal Blue',
        category: 'wall',
        colorHex: '#1e3a8a',
        textureType: null,
        roughness: 0.75,
        metalness: 0.05,
        badge: 'Paint',
        previewStyle: 'background-color: #1e3a8a;'
    },
    'wall_terracotta': {
        id: 'wall_terracotta',
        name: 'Terracotta',
        category: 'wall',
        colorHex: '#c2410c',
        textureType: null,
        roughness: 0.80,
        metalness: 0.05,
        badge: 'Paint',
        previewStyle: 'background-color: #c2410c;'
    },
    'wall_sage_green': {
        id: 'wall_sage_green',
        name: 'Sage Green',
        category: 'wall',
        colorHex: '#4d7c0f',
        textureType: null,
        roughness: 0.80,
        metalness: 0.05,
        badge: 'Paint',
        previewStyle: 'background-color: #4d7c0f;'
    },
    'wall_charcoal_slate': {
        id: 'wall_charcoal_slate',
        name: 'Charcoal Slate',
        category: 'wall',
        colorHex: '#334155',
        textureType: null,
        roughness: 0.70,
        metalness: 0.10,
        badge: 'Paint',
        previewStyle: 'background-color: #334155;'
    },
    'wall_red_brick': {
        id: 'wall_red_brick',
        name: 'Red Brick',
        category: 'wall',
        colorHex: '#b91c1c',
        textureType: 'brick',
        roughness: 0.90,
        metalness: 0.05,
        badge: 'Texture',
        previewStyle: 'background: repeating-linear-gradient(45deg, #b91c1c, #b91c1c 4px, #991b1b 4px, #991b1b 8px);'
    },
    'wall_stone_cladding': {
        id: 'wall_stone_cladding',
        name: 'Stone Cladding',
        category: 'wall',
        colorHex: '#78716c',
        textureType: 'stone',
        roughness: 0.85,
        metalness: 0.05,
        badge: 'Texture',
        previewStyle: 'background: repeating-linear-gradient(45deg, #78716c, #78716c 5px, #57534e 5px, #57534e 10px);'
    },
    'wall_wood_panel': {
        id: 'wall_wood_panel',
        name: 'Wood Panelling',
        category: 'wall',
        colorHex: '#78350f',
        textureType: 'wood_panel',
        roughness: 0.55,
        metalness: 0.05,
        badge: 'Panels',
        previewStyle: 'background: repeating-linear-gradient(90deg, #78350f, #78350f 6px, #451a03 6px, #451a03 8px);'
    },

    // 2. Flooring Finishes
    'floor_italian_marble': {
        id: 'floor_italian_marble',
        name: 'Italian White Marble',
        category: 'floor',
        colorHex: '#f8fafc',
        textureType: 'marble',
        roughness: 0.18,
        metalness: 0.12,
        badge: 'Gloss',
        previewStyle: 'background: linear-gradient(135deg, #ffffff 60%, #cbd5e1 100%); border: 1px solid #cbd5e1;'
    },
    'floor_wooden_parquet': {
        id: 'floor_wooden_parquet',
        name: 'Wooden Parquet',
        category: 'floor',
        colorHex: '#b45309',
        textureType: 'wood',
        roughness: 0.40,
        metalness: 0.05,
        badge: 'Parquet',
        previewStyle: 'background: repeating-linear-gradient(90deg, #b45309, #b45309 5px, #92400e 5px, #92400e 10px);'
    },
    'floor_terracotta_tiles': {
        id: 'floor_terracotta_tiles',
        name: 'Terracotta Tiles',
        category: 'floor',
        colorHex: '#ea580c',
        textureType: 'tile_terracotta',
        roughness: 0.65,
        metalness: 0.02,
        badge: 'Matte',
        previewStyle: 'background: radial-gradient(circle, #ea580c 40%, #c2410c 100%);'
    },
    'floor_vitrified_tiles': {
        id: 'floor_vitrified_tiles',
        name: 'Glossy Vitrified Tiles',
        category: 'floor',
        colorHex: '#ffffff',
        textureType: 'tile_vitrified',
        roughness: 0.10,
        metalness: 0.15,
        badge: 'Mirror',
        previewStyle: 'background: linear-gradient(135deg, #f8fafc 0%, #ffffff 50%, #e2e8f0 100%); border: 1px solid #e2e8f0;'
    },
    'floor_bathroom_tiles': {
        id: 'floor_bathroom_tiles',
        name: 'Anti-Skid Bathroom',
        category: 'floor',
        colorHex: '#475569',
        textureType: 'tile_bathroom',
        roughness: 0.85,
        metalness: 0.05,
        badge: 'Anti-Skid',
        previewStyle: 'background: radial-gradient(#64748b 25%, #334155 25%); background-size: 8px 8px;'
    }
};

function showToast(message, type = 'info') {
    let toast = document.getElementById('app-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'app-toast';
        toast.className = 'fixed top-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-all duration-300 opacity-0 transform -translate-y-2';
        document.body.appendChild(toast);
    }
    const bgClass = type === 'success' ? 'bg-emerald-600' : (type === 'error' ? 'bg-red-600' : 'bg-gray-800');
    toast.innerHTML = `<div class="${bgClass} text-white px-4 py-2 rounded-xl shadow-2xl text-xs font-bold flex items-center gap-2 border border-white/20">
        <i class="fa-solid fa-paintbrush text-amber-300"></i> ${message}
    </div>`;
    toast.classList.remove('opacity-0', '-translate-y-2');
    toast.classList.add('opacity-100', 'translate-y-0');
    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => {
        toast.classList.remove('opacity-100', 'translate-y-0');
        toast.classList.add('opacity-0', '-translate-y-2');
    }, 2400);
}

// ============================================================================
// MEP (Mechanical, Electrical, Plumbing & Sanitary) Asset Catalog
// ============================================================================
const MEP_CATALOG = {
    // 1. Electrical Assets
    'mep_ceiling_fan': {
        id: 'mep_ceiling_fan',
        name: 'Ceiling Fan',
        category: 'electrical',
        icon: 'fa-fan',
        color: '#0284c7',
        badge: 'Electrical',
        desc: 'Ceiling mounted 3-blade cooling fan (H: Ceiling - 0.7ft)'
    },
    'mep_wall_ac': {
        id: 'mep_wall_ac',
        name: 'Wall AC Unit',
        category: 'electrical',
        icon: 'fa-snowflake',
        color: '#16a34a',
        badge: 'Electrical',
        desc: 'Split AC indoor cooling unit (H: Wall - 1.8ft)'
    },
    'mep_switchboard': {
        id: 'mep_switchboard',
        name: 'Switchboard',
        category: 'electrical',
        icon: 'fa-toggle-on',
        color: '#ca8a04',
        badge: 'Electrical',
        desc: 'Modular switch panel with MCB/neon (H: 4.0ft)'
    },
    'mep_light_ceiling': {
        id: 'mep_light_ceiling',
        name: 'Ceiling Light / Chandelier',
        category: 'electrical',
        icon: 'fa-lightbulb',
        color: '#eab308',
        badge: 'Electrical',
        desc: 'Ceiling pendant light / chandelier fixture'
    },
    'mep_mcb_box': {
        id: 'mep_mcb_box',
        name: 'Distribution Box (MCB)',
        category: 'electrical',
        icon: 'fa-bolt',
        color: '#ea580c',
        badge: 'Electrical',
        desc: 'Main electrical distribution panel (H: 5.0ft)'
    },

    // 2. Plumbing & Sanitary Assets
    'mep_wc': {
        id: 'mep_wc',
        name: 'Western Toilet (WC)',
        category: 'plumbing',
        icon: 'fa-toilet',
        color: '#0284c7',
        badge: 'Sanitary',
        desc: 'Ceramic commode with dual-flush cistern'
    },
    'mep_wash_basin': {
        id: 'mep_wash_basin',
        name: 'Wash Basin',
        category: 'plumbing',
        icon: 'fa-sink',
        color: '#0891b2',
        badge: 'Sanitary',
        desc: 'Wall-hung ceramic basin with mixer tap (H: 2.8ft)'
    },
    'mep_shower': {
        id: 'mep_shower',
        name: 'Shower Head',
        category: 'plumbing',
        icon: 'fa-shower',
        color: '#06b6d4',
        badge: 'Plumbing',
        desc: 'Wall overhead rain shower & mixer (H: 7.0ft)'
    },
    'mep_drain_trap': {
        id: 'mep_drain_trap',
        name: 'Floor Drain Trap',
        category: 'plumbing',
        icon: 'fa-filter',
        color: '#64748b',
        badge: 'Drainage',
        desc: 'Stainless steel waste water floor trap grate'
    },
    'mep_kitchen_sink': {
        id: 'mep_kitchen_sink',
        name: 'Kitchen Sink',
        category: 'plumbing',
        icon: 'fa-faucet-drip',
        color: '#059669',
        badge: 'Sanitary',
        desc: 'Double bowl stainless sink & gooseneck tap'
    },
    'mep_overhead_tank': {
        id: 'mep_overhead_tank',
        name: 'Overhead Water Tank',
        category: 'plumbing',
        icon: 'fa-database',
        color: '#1e3a8a',
        badge: 'Roof Top',
        desc: '1000L cylindrical Sintex water tank on roof'
    },
    'mep_septic_tank': {
        id: 'mep_septic_tank',
        name: 'Septic / Water Tank',
        category: 'plumbing',
        icon: 'fa-boxes-stacked',
        color: '#475569',
        badge: 'Underground',
        desc: 'Underground chamber with twin manhole covers'
    }
};

function getMepAssetLabel(type) {
    if (typeof MEP_CATALOG !== 'undefined' && MEP_CATALOG[type]) {
        return MEP_CATALOG[type].name;
    }
    return 'MEP Fixture';
}

function getCurrentFloor() {
    if (!state.floors || state.floors.length === 0) {
        state.floors = [{ name: 'Ground', outerWalls: [], partitions: [], rooms: [], assets: [], chajjas: [], measurements: [], mepAssets: [], history: [] }];
        state.currentFloorIndex = 0;
    }
    if (state.currentFloorIndex < 0) state.currentFloorIndex = 0;
    if (state.currentFloorIndex >= state.floors.length) {
        state.currentFloorIndex = state.floors.length - 1;
    }
    const current = state.floors[state.currentFloorIndex];
    if (!current.outerWalls) current.outerWalls = [];
    if (!current.partitions) current.partitions = [];
    if (!current.rooms) current.rooms = [];
    if (!current.assets) current.assets = [];
    if (!current.chajjas) current.chajjas = [];
    if (!current.measurements) current.measurements = [];
    if (!current.mepAssets) current.mepAssets = [];
    if (!current.history) current.history = [];
    return current;
}

Object.defineProperty(state, 'outerWalls', {
    get() { return getCurrentFloor().outerWalls; },
    set(val) { getCurrentFloor().outerWalls = val; }
});
Object.defineProperty(state, 'partitions', {
    get() { return getCurrentFloor().partitions; },
    set(val) { getCurrentFloor().partitions = val; }
});
Object.defineProperty(state, 'rooms', {
    get() { return getCurrentFloor().rooms; },
    set(val) { getCurrentFloor().rooms = val; }
});
Object.defineProperty(state, 'assets', {
    get() { return getCurrentFloor().assets; },
    set(val) { getCurrentFloor().assets = val; }
});
Object.defineProperty(state, 'chajjas', {
    get() { return getCurrentFloor().chajjas; },
    set(val) { getCurrentFloor().chajjas = val; }
});
Object.defineProperty(state, 'measurements', {
    get() { return getCurrentFloor().measurements; },
    set(val) { getCurrentFloor().measurements = val; }
});
Object.defineProperty(state, 'mepAssets', {
    get() { return getCurrentFloor().mepAssets; },
    set(val) { getCurrentFloor().mepAssets = val; }
});
Object.defineProperty(state, 'history', {
    get() { return getCurrentFloor().history; },
    set(val) { getCurrentFloor().history = val; }
});

// ----------------------------------------------------------------------------
// Architectural Staircase Factory (11 ft Height, 19-21 Steps)
// ----------------------------------------------------------------------------
function createStaircaseAsset(cx, cy, layout = 'u_shape', options = {}) {
    const ppf = state.pixelsPerFoot || 15;
    const sSet = state.stairSettings || {};
    const numSteps = options.numSteps || sSet.numSteps || 20;
    const flightWidthFt = options.flightWidthFt || sSet.flightWidthFt || 3.0;
    const totalHeightFt = 11.0;
    const autoCutout = options.autoCutout !== undefined ? options.autoCutout : (sSet.autoCutout !== undefined ? sSet.autoCutout : true);
    const rotation = options.rotation !== undefined ? options.rotation : (sSet.rotation || 0);
    const flip = options.flip !== undefined ? options.flip : (sSet.flip || false);

    let widthFt = 6.5;
    let lengthFt = 10.5;

    if (layout === 'u_shape') {
        const wellGapFt = 0.5;
        widthFt = flightWidthFt * 2 + wellGapFt;
        const treadsPerFlight = Math.max(1, Math.floor(numSteps / 2) - 1);
        const treadFt = 10 / 12; // 10 inches
        lengthFt = 3.0 + treadsPerFlight * treadFt; // 3ft landing + treads
    } else if (layout === 'dog_legged') {
        // Indian Standard Dog-Legged: Zero well gap, continuous half-landing
        widthFt = flightWidthFt * 2;
        const treadsPerFlight = Math.max(1, Math.floor(numSteps / 2) - 1);
        const treadFt = 10.5 / 12;
        lengthFt = 3.5 + treadsPerFlight * treadFt;
    } else if (layout === 'spiral') {
        // Helical / Spiral staircase around central newel column
        widthFt = flightWidthFt * 2; // e.g. 6.0 ft diameter
        lengthFt = flightWidthFt * 2;
    } else if (layout === 'l_shape') {
        const treadsPerFlight = Math.max(1, Math.floor(numSteps / 2) - 1);
        const treadFt = 10 / 12;
        widthFt = flightWidthFt + treadsPerFlight * treadFt;
        lengthFt = flightWidthFt + treadsPerFlight * treadFt;
    } else { // straight
        widthFt = flightWidthFt;
        lengthFt = (numSteps - 1) * (10 / 12);
    }

    const halfW = (widthFt * ppf) / 2;
    const halfL = (lengthFt * ppf) / 2;

    return {
        id: 'stair_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        type: 'asset_stair',
        subType: 'main',
        layout: layout, // 'u_shape' | 'l_shape' | 'straight'
        x: Math.round(cx),
        y: Math.round(cy),
        widthFt: parseFloat(widthFt.toFixed(2)),
        lengthFt: parseFloat(lengthFt.toFixed(2)),
        flightWidthFt: parseFloat(flightWidthFt.toFixed(2)),
        totalHeightFt: totalHeightFt,
        numSteps: numSteps,
        autoCutout: autoCutout,
        rotation: rotation,
        flip: flip,
        x1: Math.round(cx - halfW),
        y1: Math.round(cy - halfL),
        x2: Math.round(cx + halfW),
        y2: Math.round(cy + halfL)
    };
}

// ----------------------------------------------------------------------------
// Structural Pillar / Column Factory (Quad 1x2 ft & Circular)
// ----------------------------------------------------------------------------
function createPillarAsset(cx, cy, options = {}) {
    const pSet = state.pillarSettings || {};
    const shape = options.shape || options.subType || pSet.shape || 'quad'; // 'quad' | 'circle'
    const rotation = options.rotation !== undefined ? options.rotation : (pSet.rotation || 0);

    let w = 1.0;
    let d = 2.0;
    let diameter = 1.5;
    let radius = 0.75;

    if (shape === 'quad') {
        w = options.w !== undefined ? parseFloat(options.w) : (pSet.w || 1.0);
        d = options.d !== undefined ? parseFloat(options.d) : (pSet.d || 2.0);
        diameter = Math.max(w, d);
        radius = parseFloat((Math.min(w, d) / 2).toFixed(3));
    } else {
        diameter = options.diameter !== undefined ? parseFloat(options.diameter) : (pSet.diameter || 1.5);
        radius = parseFloat((diameter / 2).toFixed(3));
        w = diameter;
        d = diameter;
    }

    return {
        id: 'pillar_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        type: 'asset_pillar',
        subType: shape, // 'quad' | 'circle'
        x: Math.round(cx),
        y: Math.round(cy),
        w: w,
        d: d,
        diameter: diameter,
        radius: radius,
        rotation: rotation
    };
}

// ----------------------------------------------------------------------------
// Geometry & Distance Math Utilities
// ----------------------------------------------------------------------------
function getDistance(p1, p2) {
    return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}

function pointToLineDistance(px, py, x1, y1, x2, y2) {
    if (!isFinite(px) || !isFinite(py) || !isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2)) {
        return { t: 0, x: 0, y: 0, dist: Infinity };
    }
    const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    if (l2 === 0 || !isFinite(l2)) {
        return { t: 0, x: x1, y: y1, dist: getDistance({ x: px, y: py }, { x: x1, y: y1 }) };
    }
    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
    if (!isFinite(t)) t = 0;
    t = Math.max(0, Math.min(1, t));
    const projX = x1 + t * (x2 - x1);
    const projY = y1 + t * (y2 - y1);
    return { t, x: projX, y: projY, dist: getDistance({ x: px, y: py }, { x: projX, y: projY }) };
}

function getClosestWall(px, py, threshold = 20) {
    if (!isFinite(px) || !isFinite(py)) return null;
    const zoom = (state.zoom && isFinite(state.zoom) && state.zoom > 0) ? state.zoom : 1;
    const adjustedThreshold = threshold / zoom;
    let closest = null;
    let minDist = adjustedThreshold;

    const checkList = (list, isOuter) => {
        if (!list || !Array.isArray(list)) return;
        for (let i = 0; i < list.length; i++) {
            const w = list[i];
            if (!w || !isFinite(w.x1) || !isFinite(w.y1) || !isFinite(w.x2) || !isFinite(w.y2)) continue;
            if (w.type === 'door' || w.type === 'window') continue;
            const res = pointToLineDistance(px, py, w.x1, w.y1, w.x2, w.y2);
            if (res.dist < minDist) {
                minDist = res.dist;
                closest = { wall: w, index: i, list: list, isOuter: isOuter, projX: res.x, projY: res.y, t: res.t };
            }
        }
    };

    checkList(state.outerWalls, true);
    checkList(state.partitions, false);
    return closest;
}

// ----------------------------------------------------------------------------
// Wall Factory & Advanced Profile Helpers (Updates 1, 2, 4)
// ----------------------------------------------------------------------------
function createWall(x1, y1, x2, y2, options = {}) {
    const isExterior = options.classification === 'exterior' || options.type === 'outerWall';
    let thicknessInches = 4.5;
    if (options.thicknessInches !== undefined) {
        thicknessInches = parseFloat(options.thicknessInches);
    } else if (options.thickness === 'thick' || isExterior) {
        thicknessInches = 9.0;
    } else if (typeof options.thickness === 'number') {
        thicknessInches = options.thickness * 12;
    } else if (options.thickness === 'thin') {
        thicknessInches = 4.5;
    }

    const thicknessPreset = thicknessInches >= 8.5 ? 'thick' : 'thin';
    const lengthFt = parseFloat((Math.hypot(x2 - x1, y2 - y1) / (state.pixelsPerFoot || 15)).toFixed(2));

    return {
        x1: Math.round(x1 * 10) / 10,
        y1: Math.round(y1 * 10) / 10,
        x2: Math.round(x2 * 10) / 10,
        y2: Math.round(y2 * 10) / 10,
        type: options.type || (isExterior ? 'outerWall' : 'wall'),
        subType: options.subType || null,
        thickness: thicknessPreset,
        thicknessInches: thicknessInches,
        heightFt: options.heightFt !== undefined ? parseFloat(options.heightFt) : (options.type === 'balcony_wall' ? 3.0 : 11.0),
        baseElevationFt: options.baseElevationFt !== undefined ? parseFloat(options.baseElevationFt) : 0.0,
        customMaterial: options.customMaterial || null,
        classification: options.classification || (isExterior ? 'exterior' : 'interior'),
        isLocked: !!options.isLocked,
        lockedLength: options.lockedLength !== undefined && options.lockedLength !== null ? parseFloat(options.lockedLength) : (options.isLocked ? lengthFt : null),
        swing: options.swing || 1
    };
}

function getWallThicknessFt(wall) {
    if (!wall) return 0.5;
    if (wall.thicknessInches !== undefined && wall.thicknessInches > 0) {
        return wall.thicknessInches / 12;
    }
    if (typeof wall.thickness === 'number') return wall.thickness;
    if (wall.thickness === 'thick') return 0.75;
    return 0.5;
}

function getWallLengthFt(wall) {
    if (!wall) return 0;
    const dist = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
    return parseFloat((dist / (state.pixelsPerFoot || 15)).toFixed(2));
}

function getWallAngle(wall) {
    if (!wall) return 0;
    return Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
}

// ----------------------------------------------------------------------------
// Multi-Point Polygon Plot Mathematics & Presets (Update 3)
// ----------------------------------------------------------------------------
function initPolygonPreset(presetName = 'l_shape') {
    const ppf = state.pixelsPerFoot || 15;
    const w = (state.dimensions.w || 30) * ppf;
    const l = (state.dimensions.l || 50) * ppf;
    let pts = [];

    if (presetName === 'l_shape') {
        // Standard 6-corner L-shaped architectural plot
        pts = [
            { x: -w / 2, y: l / 2 },
            { x: w / 2, y: l / 2 },
            { x: w / 2, y: 0 },
            { x: 0, y: 0 },
            { x: 0, y: -l / 2 },
            { x: -w / 2, y: -l / 2 }
        ];
    } else if (presetName === 't_shape') {
        // 8-corner T-shaped plot
        const halfW = w / 2;
        const halfL = l / 2;
        const stemW = w * 0.4;
        pts = [
            { x: -halfW, y: halfL },
            { x: halfW, y: halfL },
            { x: halfW, y: halfL * 0.3 },
            { x: stemW / 2, y: halfL * 0.3 },
            { x: stemW / 2, y: -halfL },
            { x: -stemW / 2, y: -halfL },
            { x: -stemW / 2, y: halfL * 0.3 },
            { x: -halfW, y: halfL * 0.3 }
        ];
    } else if (presetName === 'pentagon') {
        // 5-corner irregular / splay-corner architectural plot
        const splay = Math.min(w, l) * 0.25;
        pts = [
            { x: -w / 2, y: l / 2 },
            { x: w / 2 - splay, y: l / 2 },
            { x: w / 2, y: l / 2 - splay },
            { x: w / 2, y: -l / 2 },
            { x: -w / 2, y: -l / 2 }
        ];
    } else if (presetName === 'hexagon') {
        // 6-corner chamfered plot
        const splay = Math.min(w, l) * 0.2;
        pts = [
            { x: -w / 2 + splay, y: l / 2 },
            { x: w / 2 - splay, y: l / 2 },
            { x: w / 2, y: 0 },
            { x: w / 2 - splay, y: -l / 2 },
            { x: -w / 2 + splay, y: -l / 2 },
            { x: -w / 2, y: 0 }
        ];
    } else if (presetName === 'octagon') {
        // 8-corner chamfered boundary plot
        const sx = w * 0.2;
        const sy = l * 0.2;
        pts = [
            { x: -w / 2 + sx, y: l / 2 },
            { x: w / 2 - sx, y: l / 2 },
            { x: w / 2, y: l / 2 - sy },
            { x: w / 2, y: -l / 2 + sy },
            { x: w / 2 - sx, y: -l / 2 },
            { x: -w / 2 + sx, y: -l / 2 },
            { x: -w / 2, y: -l / 2 + sy },
            { x: -w / 2, y: l / 2 - sy }
        ];
    } else {
        // Fallback default 5-corner
        pts = [
            { x: -w / 2, y: l / 2 },
            { x: w / 2, y: l / 2 },
            { x: w / 2, y: -l / 2 },
            { x: 0, y: -l / 2 - 10 * ppf },
            { x: -w / 2, y: -l / 2 }
        ];
    }

    state.polygonVertices = pts.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    state.plotType = 'polygon';
    calculateBoundary();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else {
        if (typeof draw2D === 'function') draw2D();
        if (state.step === 6 && typeof generate3D === 'function') generate3D();
    }
}

/**
 * Single source of truth renderer dispatcher.
 * Synchronizes 2D plan, active 3D views (orbit & walkthrough), and elevation renderers cleanly.
 */
function triggerActiveRenderers() {
    try {
        if (typeof draw2D === 'function') draw2D();
    } catch (e) {
        console.error('Error triggering draw2D:', e);
    }

    try {
        const is3DActive = (state.currentView === '3d' || state.currentView === 'walk' || state.step === 6);
        if (is3DActive && typeof generate3D === 'function') {
            generate3D();
        }
    } catch (e) {
        console.error('Error triggering generate3D:', e);
    }

    try {
        const isElevActive = (state.currentView === 'elevation');
        if (isElevActive && typeof renderActiveElevation === 'function') {
            renderActiveElevation();
        }
    } catch (e) {
        console.error('Error triggering renderActiveElevation:', e);
    }
}

/**
 * Calculates the exact interior angle in degrees at vertex index `idx` of polygon `pts`.
 */
function getPolygonInteriorAngle(pts, idx) {
    if (!pts || pts.length < 3) return 0;
    const n = pts.length;
    const prev = pts[(idx - 1 + n) % n];
    const curr = pts[idx];
    const next = pts[(idx + 1) % n];

    // Compute signed area to determine winding order (positive = counter-clockwise in math, clockwise in canvas)
    let signedArea = 0;
    for (let i = 0; i < n; i++) {
        const p1 = pts[i];
        const p2 = pts[(i + 1) % n];
        signedArea += (p1.x * p2.y - p2.x * p1.y);
    }
    const isClockwise = signedArea < 0;

    const v1 = { x: prev.x - curr.x, y: prev.y - curr.y };
    const v2 = { x: next.x - curr.x, y: next.y - curr.y };

    const a1 = Math.atan2(v1.y, v1.x);
    const a2 = Math.atan2(v2.y, v2.x);

    let diff = a2 - a1;
    while (diff < 0) diff += Math.PI * 2;
    while (diff >= Math.PI * 2) diff -= Math.PI * 2;

    const interiorRad = isClockwise ? diff : (Math.PI * 2 - diff);
    const interiorDeg = (interiorRad * 180) / Math.PI;
    return parseFloat(interiorDeg.toFixed(1));
}

/**
 * Changes individual edge length in feet by moving the destination vertex along the edge vector.
 */
function setPolygonEdgeLength(edgeIdx, newLengthFt) {
    if (!state.polygonVertices || state.polygonVertices.length < 3) return;
    const n = state.polygonVertices.length;
    const i = edgeIdx % n;
    const j = (i + 1) % n;

    const p1 = state.polygonVertices[i];
    const p2 = state.polygonVertices[j];
    const targetPx = (parseFloat(newLengthFt) || 10) * (state.pixelsPerFoot || 15);

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const curLen = Math.hypot(dx, dy);
    if (curLen < 0.1) return;

    saveHistory();
    const ux = dx / curLen;
    const uy = dy / curLen;

    state.polygonVertices[j].x = Math.round(p1.x + ux * targetPx);
    state.polygonVertices[j].y = Math.round(p1.y + uy * targetPx);

    calculateBoundary();
    triggerActiveRenderers();
}

/**
 * Inserts a new vertex along edge `edgeIdx` at `(x, y)` or edge midpoint.
 */
function addPolygonVertex(edgeIdx, x = null, y = null) {
    if (!state.polygonVertices || state.polygonVertices.length < 3) return;
    const n = state.polygonVertices.length;
    const i = edgeIdx % n;
    const j = (i + 1) % n;

    const p1 = state.polygonVertices[i];
    const p2 = state.polygonVertices[j];
    const newPt = (x !== null && y !== null) ? { x: Math.round(x), y: Math.round(y) } : {
        x: Math.round((p1.x + p2.x) / 2),
        y: Math.round((p1.y + p2.y) / 2)
    };

    saveHistory();
    state.polygonVertices.splice(i + 1, 0, newPt);
    calculateBoundary();
    triggerActiveRenderers();
    if (typeof showToast === 'function') showToast(`Added corner point #${i + 2}. Total: ${state.polygonVertices.length}`, 'success');
}

/**
 * Deletes a vertex if total vertices > 3.
 */
function deletePolygonVertex(vertexIdx) {
    if (!state.polygonVertices || state.polygonVertices.length <= 3) {
        if (typeof showToast === 'function') showToast('Cannot delete corner: Polygon requires at least 3 points.', 'error');
        return;
    }
    saveHistory();
    state.polygonVertices.splice(vertexIdx, 1);
    calculateBoundary();
    triggerActiveRenderers();
    if (typeof showToast === 'function') showToast(`Deleted corner. Remaining: ${state.polygonVertices.length}`, 'info');
}

// ----------------------------------------------------------------------------
// Boundary Calculation (Supports Rect, Tilt & Arbitrary Multi-Point Polygons)
// ----------------------------------------------------------------------------
function getCleanOuterWalls() {
    const pts = state.boundaryPolygon;
    if (!pts || pts.length < 3) return [];
    const walls = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        walls.push(createWall(pts[i].x, pts[i].y, pts[next].x, pts[next].y, {
            type: 'outerWall',
            thickness: 'thick',
            thicknessInches: 9.0,
            classification: 'exterior',
            heightFt: 11.0,
            baseElevationFt: 0.0
        }));
    }
    return walls;
}

function calculateBoundary() {
    const ppf = state.pixelsPerFoot || 15;
    let pts = [];

    if (state.plotType === 'proper') {
        const w = (state.dimensions.w || 30) * ppf;
        const l = (state.dimensions.l || 50) * ppf;
        pts = [
            { x: -w / 2, y: l / 2 },
            { x: w / 2, y: l / 2 },
            { x: w / 2, y: -l / 2 },
            { x: -w / 2, y: -l / 2 }
        ];
    } else if (state.plotType === 'tilt') {
        const f = (state.tiltDimensions.front || 30) * ppf;
        const b = (state.tiltDimensions.back || 32) * ppf;
        const l = (state.tiltDimensions.left || 50) * ppf;
        const r = (state.tiltDimensions.right || 52) * ppf;
        pts = [
            { x: -f / 2, y: Math.max(l, r) / 2 },
            { x: f / 2, y: Math.max(l, r) / 2 },
            { x: f / 2 + (b - f) / 2, y: Math.max(l, r) / 2 - r },
            { x: -f / 2 - (b - f) / 2, y: Math.max(l, r) / 2 - l }
        ];
    } else if (state.plotType === 'polygon') {
        if (!state.polygonVertices || state.polygonVertices.length < 3) {
            // Initialize from proper dimensions or 6-point L-shape
            initPolygonPreset('l_shape');
            return;
        }
        pts = state.polygonVertices.map(v => ({ x: v.x, y: v.y }));
    }

    state.boundaryPolygon = pts;
    const cleanWalls = getCleanOuterWalls();

    if (state.step <= 2) {
        state.floors.forEach(f => {
            f.outerWalls = JSON.parse(JSON.stringify(cleanWalls));
        });
    } else {
        if (!state.outerWalls || state.outerWalls.length === 0) {
            state.outerWalls = JSON.parse(JSON.stringify(cleanWalls));
        }
    }
}

/**
 * Calculates the outer compound wall boundary polygon.
 * Perimeter walls strictly stay INSIDE the plot boundaries rather than protruding outside the property line.
 * Supports both 4-sided plots and arbitrary N-point polygons.
 */
function getCompoundBoundaryPolygon() {
    if (!state.boundaryPolygon || state.boundaryPolygon.length < 3) return null;
    const p = state.boundaryPolygon;
    const ppf = state.pixelsPerFoot || 15;

    // Compound wall has 0.65-0.70 ft thickness. Inset centerline by half thickness (~0.35 ft)
    // so the exterior surface sits flush against the boundary line and 100% of the wall stays inside the plot.
    const insetPx = 0.35 * ppf;

    if (p.length === 4) {
        return [
            { x: p[0].x + insetPx, y: p[0].y - insetPx },  // 0: Front-Left (inset in-bounds)
            { x: p[1].x - insetPx, y: p[1].y - insetPx },  // 1: Front-Right
            { x: p[2].x - insetPx, y: p[2].y + insetPx },  // 2: Back-Right
            { x: p[3].x + insetPx, y: p[3].y + insetPx }   // 3: Back-Left
        ];
    }

    // For N-point polygons, inset inward towards centroid
    let cx = 0, cy = 0;
    p.forEach(v => { cx += v.x; cy += v.y; });
    cx /= p.length;
    cy /= p.length;

    return p.map(v => {
        const dx = cx - v.x;
        const dy = cy - v.y;
        const dist = Math.hypot(dx, dy) || 1;
        return {
            x: v.x + (dx / dist) * insetPx,
            y: v.y + (dy / dist) * insetPx
        };
    });
}

// ----------------------------------------------------------------------------
// Undo & History Management (Includes Full CAD State & Topology)
// ----------------------------------------------------------------------------
function saveHistory() {
    // Strip per-floor history before snapshotting floors to prevent exponential O(2^n) nesting
    const floorsSnapshot = (state.floors || []).map(f => {
        const { history, ...floorData } = f;
        return JSON.parse(JSON.stringify(floorData));
    });
    state.history.push({
        outerWalls: JSON.parse(JSON.stringify(state.outerWalls || [])),
        partitions: JSON.parse(JSON.stringify(state.partitions || [])),
        rooms: JSON.parse(JSON.stringify(state.rooms || [])),
        assets: JSON.parse(JSON.stringify(state.assets || [])),
        chajjas: JSON.parse(JSON.stringify(state.chajjas || [])),
        measurements: JSON.parse(JSON.stringify(state.measurements || [])),
        mepAssets: JSON.parse(JSON.stringify(state.mepAssets || [])),
        boundaryPolygon: JSON.parse(JSON.stringify(state.boundaryPolygon || [])),
        polygonVertices: JSON.parse(JSON.stringify(state.polygonVertices || [])),
        plotType: state.plotType,
        currentFloorIndex: state.currentFloorIndex,
        floors: floorsSnapshot
    });
    if (state.history.length > 30) state.history.shift();
}

function clearPartitions() {
    saveHistory();
    state.partitions = [];
    state.rooms = [];
    state.assets = [];
    state.chajjas = [];
    state.measurements = [];
    state.mepAssets = [];
    state.outerWalls = getCleanOuterWalls();

    if (typeof deselectObject === 'function') deselectObject();
    state.selectedObjects = [];
    state.selectedObj = null;

    if (typeof resetCanvasDrawingState === 'function') {
        resetCanvasDrawingState();
    } else {
        state.dragState = null;
        state.origItem = null;
        state.origList = null;
        state.isMarquee = false;
        state.activeSnapPoint = null;
        state.activeAngleGuide = null;
        state.activeSnapWall = null;
        state.hoverSnap = null;
        state.ghostOffsetWall = null;
        state.continuousSnap = null;
        state.drawingStartSnap = null;
    }

    const overlay = document.getElementById('edit-overlay');
    if (overlay) overlay.classList.add('hidden');

    if (typeof renderChajjaList === 'function') renderChajjaList();
    if (typeof updateVastuList === 'function') updateVastuList();
    triggerActiveRenderers();
    if (typeof showToast === 'function') showToast('Cleared all floor partitions & items', 'info');
}

function undoPartition() {
    if (state.history.length > 0) {
        const last = state.history.pop();
        const remainingHistory = state.history;
        if (last.floors && Array.isArray(last.floors)) {
            state.floors = last.floors.map(f => ({
                ...f,
                history: Array.isArray(f.history) ? f.history : []
            }));
            state.currentFloorIndex = last.currentFloorIndex !== undefined ? last.currentFloorIndex : state.currentFloorIndex;
            getCurrentFloor().history = remainingHistory;
        }
        state.outerWalls = last.outerWalls;
        state.partitions = last.partitions;
        state.rooms = last.rooms;
        state.assets = last.assets || [];
        state.chajjas = last.chajjas || [];
        state.measurements = last.measurements || [];
        state.mepAssets = last.mepAssets || [];
        if (last.boundaryPolygon) state.boundaryPolygon = last.boundaryPolygon;
        if (last.polygonVertices) state.polygonVertices = last.polygonVertices;
        if (last.plotType) state.plotType = last.plotType;

        if (typeof deselectObject === 'function') deselectObject();
        state.selectedObjects = [];
        state.selectedObj = null;

        if (typeof resetCanvasDrawingState === 'function') {
            resetCanvasDrawingState();
        }

        const overlay = document.getElementById('edit-overlay');
        if (overlay) overlay.classList.add('hidden');

        if (typeof renderChajjaList === 'function') renderChajjaList();
        if (typeof updateVastuList === 'function') updateVastuList();
        if (typeof renderFloorButtons === 'function') renderFloorButtons();
        if (typeof renderPolygonEdgeInputs === 'function') renderPolygonEdgeInputs();
        triggerActiveRenderers();
        if (typeof showToast === 'function') showToast('Undone previous action', 'info');
    } else {
        if (typeof showToast === 'function') showToast('Nothing to undo', 'info');
    }
}

// Global Exports
window.state = state;
window.MATERIAL_CATALOG = MATERIAL_CATALOG;
window.MEP_CATALOG = MEP_CATALOG;
window.showToast = showToast;
window.getMepAssetLabel = getMepAssetLabel;
window.getCurrentFloor = getCurrentFloor;
window.createStaircaseAsset = createStaircaseAsset;
window.createPillarAsset = createPillarAsset;
window.createWall = createWall;
window.getWallThicknessFt = getWallThicknessFt;
window.getWallLengthFt = getWallLengthFt;
window.getWallAngle = getWallAngle;
window.initPolygonPreset = initPolygonPreset;
window.getPolygonInteriorAngle = getPolygonInteriorAngle;
window.setPolygonEdgeLength = setPolygonEdgeLength;
window.addPolygonVertex = addPolygonVertex;
window.deletePolygonVertex = deletePolygonVertex;
window.getDistance = getDistance;
window.pointToLineDistance = pointToLineDistance;
window.getClosestWall = getClosestWall;
window.getCleanOuterWalls = getCleanOuterWalls;
window.calculateBoundary = calculateBoundary;
window.getCompoundBoundaryPolygon = getCompoundBoundaryPolygon;
window.saveHistory = saveHistory;
window.clearPartitions = clearPartitions;
window.undoPartition = undoPartition;
window.triggerActiveRenderers = triggerActiveRenderers;
window.setDrawMode = window.setDrawMode || function (mode) { state.drawMode = mode; };
