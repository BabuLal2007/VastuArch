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
    outerBoundary: {
        enabled: false,
        sides: { front: true, back: true, left: true, right: true },
        heightFt: 5.0
    },
    drawMode: 'wall',
    cameras: [],
    activeCameraId: null,
    cameraPath: [],
    showVastu: false,
    showDimensions: true,
    pixelsPerFoot: 15,
    stairSettings: {
        layout: 'u_shape',  // 'u_shape' | 'u_lift' | 'l_shape' | 'dog_legged' | 'spiral' | 'straight'
        numSteps: 20,       // 17, 19, 20, 21 steps for 11 ft height
        flightWidthFt: 3.0, // 3.0, 3.5, 4.0 ft
        centerWidthFt: 5.5, // Adjustable central well/lift width for u_lift (ft)
        centerDepthFt: 5.5, // Adjustable central lift depth for u_lift (ft)
        rearSteps: 5,       // Number of steps in the rear/back flight of u_lift (4-5 typical)
        hasCenterLift: true,// Install/remove center lift in u_lift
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
        textureType: 'plaster',
        roughness: 0.85,
        metalness: 0.03,
        badge: 'Matte Plaster',
        previewStyle: 'background-color: #fdfbf7; border: 1px solid #d1d5db;'
    },
    'wall_royal_blue': {
        id: 'wall_royal_blue',
        name: 'Royal Blue',
        category: 'wall',
        colorHex: '#1e3a8a',
        textureType: 'plaster',
        roughness: 0.78,
        metalness: 0.04,
        badge: 'Satin Paint',
        previewStyle: 'background-color: #1e3a8a;'
    },
    'wall_terracotta': {
        id: 'wall_terracotta',
        name: 'Terracotta',
        category: 'wall',
        colorHex: '#c2410c',
        textureType: 'plaster',
        roughness: 0.82,
        metalness: 0.03,
        badge: 'Clay Plaster',
        previewStyle: 'background-color: #c2410c;'
    },
    'wall_sage_green': {
        id: 'wall_sage_green',
        name: 'Sage Green',
        category: 'wall',
        colorHex: '#4d7c0f',
        textureType: 'plaster',
        roughness: 0.82,
        metalness: 0.03,
        badge: 'Satin Paint',
        previewStyle: 'background-color: #4d7c0f;'
    },
    'wall_charcoal_slate': {
        id: 'wall_charcoal_slate',
        name: 'Charcoal Slate',
        category: 'wall',
        colorHex: '#334155',
        textureType: 'plaster',
        roughness: 0.72,
        metalness: 0.08,
        badge: 'Matte Accent',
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
        name: 'Fluted Oak Panelling',
        category: 'wall',
        colorHex: '#8b5a2b',
        textureType: 'wood_panel',
        roughness: 0.50,
        metalness: 0.05,
        badge: 'Slats',
        previewStyle: 'background: repeating-linear-gradient(90deg, #8b5a2b, #8b5a2b 6px, #451a03 6px, #451a03 8px);'
    },
    'wall_calacatta_feature': {
        id: 'wall_calacatta_feature',
        name: 'Calacatta Gold Feature',
        category: 'wall',
        colorHex: '#f8f5ef',
        textureType: 'marble',
        roughness: 0.16,
        metalness: 0.06,
        badge: 'Marble',
        previewStyle: 'background: linear-gradient(135deg, #f8f5ef 50%, #c8b28e 100%); border: 1px solid #d6cfc2;'
    },
    'wall_concrete_arch': {
        id: 'wall_concrete_arch',
        name: 'Architectural Concrete',
        category: 'wall',
        colorHex: '#94a3b8',
        textureType: 'concrete',
        roughness: 0.86,
        metalness: 0.04,
        badge: 'Concrete',
        previewStyle: 'background-color: #94a3b8;'
    },
    'wall_subway_tile': {
        id: 'wall_subway_tile',
        name: 'Ceramic Subway Tile',
        category: 'wall',
        colorHex: '#f8fafc',
        textureType: 'tile_subway',
        roughness: 0.18,
        metalness: 0.05,
        badge: 'Gloss Tile',
        previewStyle: 'background: repeating-linear-gradient(0deg, #f8fafc 0px, #f8fafc 6px, #cbd5e1 6px, #cbd5e1 7px);'
    },
    'wall_travertine': {
        id: 'wall_travertine',
        name: 'Warm Travertine Stone',
        category: 'wall',
        colorHex: '#e5dccb',
        textureType: 'travertine',
        roughness: 0.65,
        metalness: 0.04,
        badge: 'Stone',
        previewStyle: 'background-color: #e5dccb;'
    },
    'wall_linen_wallpaper': {
        id: 'wall_linen_wallpaper',
        name: 'Textured Linen Wall',
        category: 'wall',
        colorHex: '#e7e2d8',
        textureType: 'fabric_weave',
        roughness: 0.90,
        metalness: 0.02,
        badge: 'Wallpaper',
        previewStyle: 'background-color: #e7e2d8;'
    },

    // 2. Flooring Finishes
    'floor_italian_marble': {
        id: 'floor_italian_marble',
        name: 'Italian White Marble',
        category: 'floor',
        colorHex: '#f8fafc',
        textureType: 'marble',
        roughness: 0.16,
        metalness: 0.08,
        badge: 'Gloss',
        previewStyle: 'background: linear-gradient(135deg, #ffffff 60%, #cbd5e1 100%); border: 1px solid #cbd5e1;'
    },
    'floor_calacatta_gold': {
        id: 'floor_calacatta_gold',
        name: 'Calacatta Gold Marble',
        category: 'floor',
        colorHex: '#f7f3eb',
        textureType: 'marble',
        roughness: 0.14,
        metalness: 0.08,
        badge: 'Luxury',
        previewStyle: 'background: linear-gradient(135deg, #f7f3eb 55%, #d4b483 100%); border: 1px solid #d6cfc2;'
    },
    'floor_herringbone_oak': {
        id: 'floor_herringbone_oak',
        name: 'Herringbone Oak',
        category: 'floor',
        colorHex: '#c49664',
        textureType: 'herringbone_wood',
        roughness: 0.42,
        metalness: 0.05,
        badge: 'Parquet',
        previewStyle: 'background: repeating-linear-gradient(45deg, #c49664, #c49664 4px, #a47444 4px, #a47444 8px);'
    },
    'floor_terrazzo': {
        id: 'floor_terrazzo',
        name: 'Designer Terrazzo',
        category: 'floor',
        colorHex: '#efeae2',
        textureType: 'terrazzo',
        roughness: 0.25,
        metalness: 0.05,
        badge: 'Speckled',
        previewStyle: 'background: radial-gradient(#78716c 18%, #efeae2 20%); background-size: 6px 6px;'
    },
    'floor_slate_porcelain': {
        id: 'floor_slate_porcelain',
        name: 'Matte Slate Porcelain',
        category: 'floor',
        colorHex: '#475569',
        textureType: 'tile_vitrified',
        roughness: 0.45,
        metalness: 0.08,
        badge: 'Porcelain',
        previewStyle: 'background-color: #475569;'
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
    },

    // 3. PBR Wood Material Pack (Materials_Wood_01)
    'wall_wood_02': {
        id: 'wall_wood_02',
        name: 'Natural Grain Wood 02',
        category: 'wall',
        colorHex: '#9c6b43',
        textureType: 'wood',
        roughness: 0.52,
        metalness: 0.04,
        badge: 'PBR Wood',
        maps: {
            map: 'assets/materials/wood/wood_02/Wood02_basecolor.jpg',
            normalMap: 'assets/materials/wood/wood_02/Wood02_normalOgl.jpg',
            roughnessMap: 'assets/materials/wood/wood_02/Wood02_roughness.jpg',
            metalnessMap: 'assets/materials/wood/wood_02/Wood02_metallic.jpg',
            aoMap: 'assets/materials/wood/wood_02/Wood02_ambient_occlusion.jpg'
        },
        previewStyle: "background-image: url('assets/materials/wood/wood_02/Wood02_basecolor.jpg'); background-size: cover;"
    },
    'wall_wood_04': {
        id: 'wall_wood_04',
        name: 'Dark Walnut Wood 04',
        category: 'wall',
        colorHex: '#5c3c24',
        textureType: 'wood',
        roughness: 0.48,
        metalness: 0.04,
        badge: 'PBR Wood',
        maps: {
            map: 'assets/materials/wood/wood_04/Wood04_basecolor.jpg',
            normalMap: 'assets/materials/wood/wood_04/Wood04_normalOgl.jpg',
            roughnessMap: 'assets/materials/wood/wood_04/Wood04_roughness.jpg',
            metalnessMap: 'assets/materials/wood/wood_04/Wood04_metallic.jpg',
            aoMap: 'assets/materials/wood/wood_04/Wood04_ambient_occlusion.jpg'
        },
        previewStyle: "background-image: url('assets/materials/wood/wood_04/Wood04_basecolor.jpg'); background-size: cover;"
    },
    'wall_wood_painted': {
        id: 'wall_wood_painted',
        name: 'Painted Wood Panel',
        category: 'wall',
        colorHex: '#cbd5e1',
        textureType: 'wood_panel',
        roughness: 0.55,
        metalness: 0.04,
        badge: 'PBR Wood',
        maps: {
            map: 'assets/materials/wood/wood_painted/WoodPlanksPainted_basecolor.jpg',
            normalMap: 'assets/materials/wood/wood_painted/WoodPlanksPainted_normalOgl_1.jpg',
            roughnessMap: 'assets/materials/wood/wood_painted/WoodPlanksPainted_roughness.jpg',
            metalnessMap: 'assets/materials/wood/wood_painted/WoodPlanksPainted_metallic.jpg',
            aoMap: 'assets/materials/wood/wood_painted/WoodPlanksPainted_ambient_occlusion.jpg'
        },
        previewStyle: "background-image: url('assets/materials/wood/wood_painted/WoodPlanksPainted_basecolor.jpg'); background-size: cover;"
    },
    'wall_wood_wall': {
        id: 'wall_wood_wall',
        name: 'Timber Cladding Wall',
        category: 'wall',
        colorHex: '#8a5d3b',
        textureType: 'wood_panel',
        roughness: 0.58,
        metalness: 0.04,
        badge: 'PBR Wood',
        maps: {
            map: 'assets/materials/wood/wood_wall/Wood_wall_basecolor.jpg',
            normalMap: 'assets/materials/wood/wood_wall/Wood_wall_normalOgl.jpg',
            roughnessMap: 'assets/materials/wood/wood_wall/Wood_wall_roughness.jpg',
            metalnessMap: 'assets/materials/wood/wood_wall/Wood_wall_metallic.jpg',
            aoMap: 'assets/materials/wood/wood_wall/Wood_wall_ambient_occlusion.jpg'
        },
        previewStyle: "background-image: url('assets/materials/wood/wood_wall/Wood_wall_basecolor.jpg'); background-size: cover;"
    },
    'wall_wood_wall_slits': {
        id: 'wall_wood_wall_slits',
        name: 'Slatted Wood Wall',
        category: 'wall',
        colorHex: '#7c5032',
        textureType: 'wood_panel',
        roughness: 0.56,
        metalness: 0.04,
        badge: 'PBR Slats',
        maps: {
            map: 'assets/materials/wood/wood_wall_slits/Wood_wall_basecolor.jpg',
            normalMap: 'assets/materials/wood/wood_wall_slits/Wood_wall_normalOgl.jpg',
            roughnessMap: 'assets/materials/wood/wood_wall_slits/Wood_wall_roughness.jpg',
            metalnessMap: 'assets/materials/wood/wood_wall_slits/Wood_wall_metallic.jpg',
            aoMap: 'assets/materials/wood/wood_wall_slits/Wood_wall_ambient_occlusion.jpg'
        },
        previewStyle: "background-image: url('assets/materials/wood/wood_wall_slits/Wood_wall_basecolor.jpg'); background-size: cover;"
    },
    'wall_wood_logs': {
        id: 'wall_wood_logs',
        name: 'Rustic Wood Logs',
        category: 'wall',
        colorHex: '#6b4423',
        textureType: 'wood',
        roughness: 0.72,
        metalness: 0.02,
        badge: 'PBR Logs',
        maps: {
            map: 'assets/materials/wood/wood_logs/WoodLogs_basecolor.jpg',
            normalMap: 'assets/materials/wood/wood_logs/WoodLogs_normalOgl.jpg',
            roughnessMap: 'assets/materials/wood/wood_logs/WoodLogs_roughness.jpg',
            metalnessMap: 'assets/materials/wood/wood_logs/WoodLogs_metallic.jpg',
            aoMap: 'assets/materials/wood/wood_logs/WoodLogs_ambient_occlusion.jpg'
        },
        previewStyle: "background-image: url('assets/materials/wood/wood_logs/WoodLogs_basecolor.jpg'); background-size: cover;"
    },
    'floor_wood_planks': {
        id: 'floor_wood_planks',
        name: 'Natural Wood Planks',
        category: 'floor',
        colorHex: '#a37146',
        textureType: 'wood',
        roughness: 0.45,
        metalness: 0.04,
        badge: 'PBR Planks',
        maps: {
            map: 'assets/materials/wood/wood_planks/WoodPlanks_basecolor.jpg',
            normalMap: 'assets/materials/wood/wood_planks/WoodPlanks_normalOgl.jpg',
            roughnessMap: 'assets/materials/wood/wood_planks/WoodPlanks_roughness.jpg',
            metalnessMap: 'assets/materials/wood/wood_planks/WoodPlanks_metallic.jpg',
            aoMap: 'assets/materials/wood/wood_planks/WoodPlanks_ambient_occlusion.jpg'
        },
        previewStyle: "background-image: url('assets/materials/wood/wood_planks/WoodPlanks_basecolor.jpg'); background-size: cover;"
    },
    'floor_wood_planks_painted': {
        id: 'floor_wood_planks_painted',
        name: 'Painted Wood Planks',
        category: 'floor',
        colorHex: '#d1d5db',
        textureType: 'wood',
        roughness: 0.50,
        metalness: 0.04,
        badge: 'PBR Planks',
        maps: {
            map: 'assets/materials/wood/wood_planks_painted/WoodPlanksPainted_basecolor.jpg',
            normalMap: 'assets/materials/wood/wood_planks_painted/WoodPlanksPainted_normalOgl_1.jpg',
            roughnessMap: 'assets/materials/wood/wood_planks_painted/WoodPlanksPainted_roughness.jpg',
            metalnessMap: 'assets/materials/wood/wood_planks_painted/WoodPlanksPainted_metallic.jpg',
            aoMap: 'assets/materials/wood/wood_planks_painted/WoodPlanksPainted_ambient_occlusion.jpg'
        },
        previewStyle: "background-image: url('assets/materials/wood/wood_planks_painted/WoodPlanksPainted_basecolor.jpg'); background-size: cover;"
    },
    'floor_wood_roof': {
        id: 'floor_wood_roof',
        name: 'Timber Roof Shingles',
        category: 'floor',
        colorHex: '#6b4c35',
        textureType: 'wood',
        roughness: 0.65,
        metalness: 0.03,
        badge: 'PBR Shingles',
        maps: {
            map: 'assets/materials/wood/wood_roof/WoodRoofBase_Color.jpg',
            normalMap: 'assets/materials/wood/wood_roof/WoodRoof_normalOgl.jpg',
            roughnessMap: 'assets/materials/wood/wood_roof/WoodRoof_roughness.jpg',
            metalnessMap: 'assets/materials/wood/wood_roof/WoodRoof_metallic.jpg',
            aoMap: 'assets/materials/wood/wood_roof/WoodRoof_ambient_occlusion.jpg'
        },
        previewStyle: "background-image: url('assets/materials/wood/wood_roof/WoodRoofBase_Color.jpg'); background-size: cover;"
    }
};

if (typeof window !== 'undefined' && window.VASTU_MATERIAL_CATALOG_EXTRA) {
    Object.assign(MATERIAL_CATALOG, window.VASTU_MATERIAL_CATALOG_EXTRA);
}

function showToast(message, type = 'info') {
    let toast = document.getElementById('app-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'app-toast';
        toast.className = 'fixed top-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-all duration-300 opacity-0 transform -translate-y-2';
        document.body.appendChild(toast);
    }
    const bgClass = type === 'success' ? 'bg-emerald-600' : (type === 'error' ? 'bg-red-600' : (type === 'warning' ? 'bg-amber-600' : 'bg-gray-800'));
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

function safeJsonParse(raw, fallback = null) {
    if (typeof raw !== 'string' || !raw.trim()) return fallback;
    try {
        return JSON.parse(raw);
    } catch (err) {
        console.warn('safeJsonParse failed:', err);
        return fallback;
    }
}
if (typeof window !== 'undefined') window.safeJsonParse = safeJsonParse;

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

// ============================================================================
// Extended Furniture & Decor Catalog (40 Architectural Items)
// ============================================================================
const FURNITURE_CATALOG = {
    'furn_coffee_table':      { id: 'furn_coffee_table',      name: 'Coffee Table',        category: 'Tables',       lengthFt: 3.5, depthFt: 2.0, heightFt: 1.5, shape: 'table',    colorHex: '#92400e', accentHex: '#fef3c7', icon: 'fa-mug-hot' },
    'furn_center_table':      { id: 'furn_center_table',      name: 'Center Table',        category: 'Tables',       lengthFt: 4.0, depthFt: 2.2, heightFt: 1.5, shape: 'table',    colorHex: '#78350f', accentHex: '#fef3c7', icon: 'fa-table' },
    'furn_side_table':        { id: 'furn_side_table',        name: 'Side Table',          category: 'Tables',       lengthFt: 1.8, depthFt: 1.8, heightFt: 2.0, shape: 'table',    colorHex: '#b45309', accentHex: '#fef3c7', icon: 'fa-square' },
    'furn_bedside_table':     { id: 'furn_bedside_table',     name: 'Bedside Table',       category: 'Tables',       lengthFt: 1.8, depthFt: 1.5, heightFt: 1.8, shape: 'cabinet',  colorHex: '#92400e', accentHex: '#fde68a', icon: 'fa-table-cells-large' },
    'furn_tv_unit':           { id: 'furn_tv_unit',           name: 'TV Unit',             category: 'Storage',      lengthFt: 6.0, depthFt: 1.5, heightFt: 2.2, shape: 'tv_unit',  colorHex: '#334155', accentHex: '#0f172a', icon: 'fa-tv' },
    'furn_tv_cabinet':        { id: 'furn_tv_cabinet',        name: 'TV Cabinet',          category: 'Storage',      lengthFt: 6.5, depthFt: 1.6, heightFt: 5.5, shape: 'tv_unit',  colorHex: '#475569', accentHex: '#0f172a', icon: 'fa-display' },
    'furn_shoe_rack':         { id: 'furn_shoe_rack',         name: 'Shoe Rack',           category: 'Storage',      lengthFt: 3.5, depthFt: 1.2, heightFt: 3.0, shape: 'cabinet',  colorHex: '#78350f', accentHex: '#fed7aa', icon: 'fa-shoe-prints' },
    'furn_bookshelf':         { id: 'furn_bookshelf',         name: 'Bookshelf',           category: 'Storage',      lengthFt: 3.5, depthFt: 1.2, heightFt: 6.5, shape: 'cabinet',  colorHex: '#854d0e', accentHex: '#fef08a', icon: 'fa-book' },
    'furn_book_cabinet':      { id: 'furn_book_cabinet',      name: 'Book Cabinet',        category: 'Storage',      lengthFt: 4.0, depthFt: 1.4, heightFt: 6.5, shape: 'cabinet',  colorHex: '#713f12', accentHex: '#fef08a', icon: 'fa-book-open' },
    'furn_study_table':       { id: 'furn_study_table',       name: 'Study Table',         category: 'Tables',       lengthFt: 4.0, depthFt: 2.0, heightFt: 2.5, shape: 'table',    colorHex: '#b45309', accentHex: '#e0f2fe', icon: 'fa-pen-ruler' },
    'furn_office_desk':       { id: 'furn_office_desk',       name: 'Office Desk',         category: 'Tables',       lengthFt: 5.0, depthFt: 2.5, heightFt: 2.5, shape: 'table',    colorHex: '#475569', accentHex: '#e2e8f0', icon: 'fa-briefcase' },
    'furn_office_chair':      { id: 'furn_office_chair',      name: 'Office Chair',        category: 'Seating',      lengthFt: 2.0, depthFt: 2.0, heightFt: 3.4, shape: 'chair',    colorHex: '#1e293b', accentHex: '#cbd5e1', icon: 'fa-chair' },
    'furn_dressing_table':    { id: 'furn_dressing_table',    name: 'Dressing Table',      category: 'Storage',      lengthFt: 3.0, depthFt: 1.6, heightFt: 6.0, shape: 'cabinet',  colorHex: '#92400e', accentHex: '#e0f2fe', icon: 'fa-mirror' },
    'furn_dressing_stool':    { id: 'furn_dressing_stool',    name: 'Dressing Stool',      category: 'Seating',      lengthFt: 1.5, depthFt: 1.5, heightFt: 1.6, shape: 'stool',    colorHex: '#db2777', accentHex: '#fce7f3', icon: 'fa-circle' },
    'furn_chest_of_drawers':  { id: 'furn_chest_of_drawers',  name: 'Chest of Drawers',    category: 'Storage',      lengthFt: 3.5, depthFt: 1.8, heightFt: 3.8, shape: 'cabinet',  colorHex: '#78350f', accentHex: '#fde68a', icon: 'fa-inbox' },
    'furn_console_table':     { id: 'furn_console_table',     name: 'Console Table',       category: 'Tables',       lengthFt: 4.5, depthFt: 1.3, heightFt: 2.6, shape: 'table',    colorHex: '#92400e', accentHex: '#fef3c7', icon: 'fa-border-top-left' },
    'furn_display_cabinet':   { id: 'furn_display_cabinet',   name: 'Display Cabinet',     category: 'Storage',      lengthFt: 4.0, depthFt: 1.5, heightFt: 6.5, shape: 'cabinet',  colorHex: '#475569', accentHex: '#bae6fd', icon: 'fa-cubes' },
    'furn_crockery_unit':     { id: 'furn_crockery_unit',     name: 'Crockery Unit',       category: 'Kitchen',      lengthFt: 4.5, depthFt: 1.6, heightFt: 6.5, shape: 'cabinet',  colorHex: '#78350f', accentHex: '#e0f2fe', icon: 'fa-wine-glass' },
    'furn_bar_cabinet':       { id: 'furn_bar_cabinet',       name: 'Bar Cabinet',         category: 'Storage',      lengthFt: 3.5, depthFt: 1.8, heightFt: 4.0, shape: 'cabinet',  colorHex: '#3f2e21', accentHex: '#f59e0b', icon: 'fa-martini-glass' },
    'furn_bar_stool':         { id: 'furn_bar_stool',         name: 'Bar Stool',           category: 'Seating',      lengthFt: 1.4, depthFt: 1.4, heightFt: 2.6, shape: 'stool',    colorHex: '#334155', accentHex: '#e2e8f0', icon: 'fa-stool' },
    'furn_kitchen_island':    { id: 'furn_kitchen_island',    name: 'Kitchen Island',      category: 'Kitchen',      lengthFt: 6.0, depthFt: 3.0, heightFt: 3.0, shape: 'island',   colorHex: '#1e293b', accentHex: '#f1f5f9', icon: 'fa-kitchen-set' },
    'furn_kitchen_trolley':   { id: 'furn_kitchen_trolley',   name: 'Kitchen Trolley',     category: 'Kitchen',      lengthFt: 2.5, depthFt: 1.6, heightFt: 2.8, shape: 'table',    colorHex: '#64748b', accentHex: '#e2e8f0', icon: 'fa-cart-flatbed' },
    'furn_kitchen_pantry':    { id: 'furn_kitchen_pantry',    name: 'Kitchen Pantry Unit', category: 'Kitchen',      lengthFt: 3.0, depthFt: 2.0, heightFt: 7.0, shape: 'cabinet',  colorHex: '#475569', accentHex: '#f1f5f9', icon: 'fa-door-closed' },
    'furn_breakfast_counter': { id: 'furn_breakfast_counter', name: 'Breakfast Counter',   category: 'Kitchen',      lengthFt: 5.5, depthFt: 2.0, heightFt: 3.2, shape: 'island',   colorHex: '#334155', accentHex: '#f8fafc', icon: 'fa-utensils' },
    'furn_lounge_chair':      { id: 'furn_lounge_chair',      name: 'Lounge Chair',        category: 'Seating',      lengthFt: 2.8, depthFt: 3.0, heightFt: 2.8, shape: 'chair',    colorHex: '#4338ca', accentHex: '#e0e7ff', icon: 'fa-couch' },
    'furn_recliner_chair':    { id: 'furn_recliner_chair',    name: 'Recliner Chair',      category: 'Seating',      lengthFt: 3.0, depthFt: 3.2, heightFt: 3.2, shape: 'chair',    colorHex: '#7c2d12', accentHex: '#ffedd5', icon: 'fa-couch' },
    'furn_rocking_chair':     { id: 'furn_rocking_chair',     name: 'Rocking Chair',       category: 'Seating',      lengthFt: 2.4, depthFt: 2.8, heightFt: 3.2, shape: 'chair',    colorHex: '#92400e', accentHex: '#fef3c7', icon: 'fa-chair' },
    'furn_accent_chair':      { id: 'furn_accent_chair',      name: 'Accent Chair',        category: 'Seating',      lengthFt: 2.4, depthFt: 2.4, heightFt: 2.8, shape: 'chair',    colorHex: '#0d9488', accentHex: '#ccfbf1', icon: 'fa-chair' },
    'furn_armchair':          { id: 'furn_armchair',          name: 'Armchair',            category: 'Seating',      lengthFt: 2.8, depthFt: 2.8, heightFt: 2.8, shape: 'chair',    colorHex: '#be185d', accentHex: '#fce7f3', icon: 'fa-couch' },
    'furn_ottoman':           { id: 'furn_ottoman',           name: 'Ottoman',             category: 'Seating',      lengthFt: 2.5, depthFt: 2.0, heightFt: 1.5, shape: 'bench',    colorHex: '#4f46e5', accentHex: '#e0e7ff', icon: 'fa-square' },
    'furn_pouffe':            { id: 'furn_pouffe',            name: 'Pouffe',              category: 'Seating',      lengthFt: 1.6, depthFt: 1.6, heightFt: 1.4, shape: 'stool',    colorHex: '#db2777', accentHex: '#fce7f3', icon: 'fa-circle-dot' },
    'furn_bench':             { id: 'furn_bench',             name: 'Bench',               category: 'Seating',      lengthFt: 4.5, depthFt: 1.5, heightFt: 1.6, shape: 'bench',    colorHex: '#78350f', accentHex: '#fef3c7', icon: 'fa-minus' },
    'furn_storage_bench':     { id: 'furn_storage_bench',     name: 'Storage Bench',       category: 'Seating',      lengthFt: 4.5, depthFt: 1.6, heightFt: 1.8, shape: 'bench',    colorHex: '#92400e', accentHex: '#fde68a', icon: 'fa-box' },
    'furn_folding_table':     { id: 'furn_folding_table',     name: 'Folding Table',       category: 'Tables',       lengthFt: 4.0, depthFt: 2.2, heightFt: 2.4, shape: 'table',    colorHex: '#64748b', accentHex: '#f1f5f9', icon: 'fa-table' },
    'furn_computer_table':    { id: 'furn_computer_table',    name: 'Computer Table',      category: 'Tables',       lengthFt: 4.0, depthFt: 2.0, heightFt: 2.5, shape: 'table',    colorHex: '#334155', accentHex: '#e2e8f0', icon: 'fa-computer' },
    'furn_kids_study_desk':   { id: 'furn_kids_study_desk',   name: 'Kids Study Desk',     category: 'Kids & Prayer',lengthFt: 3.2, depthFt: 1.8, heightFt: 2.2, shape: 'table',    colorHex: '#0284c7', accentHex: '#e0f2fe', icon: 'fa-child' },
    'furn_kids_bunk_bed':     { id: 'furn_kids_bunk_bed',     name: 'Kids Bunk Bed',       category: 'Kids & Prayer',lengthFt: 6.2, depthFt: 3.2, heightFt: 5.5, shape: 'bunk_bed', colorHex: '#2563eb', accentHex: '#dbeafe', icon: 'fa-bed' },
    'furn_cradle':            { id: 'furn_cradle',            name: 'Cradle',              category: 'Kids & Prayer',lengthFt: 3.2, depthFt: 2.0, heightFt: 2.8, shape: 'cradle',   colorHex: '#d97706', accentHex: '#fef3c7', icon: 'fa-baby' },
    'furn_prayer_unit':       { id: 'furn_prayer_unit',       name: 'Prayer Unit',         category: 'Kids & Prayer',lengthFt: 3.0, depthFt: 1.6, heightFt: 5.0, shape: 'prayer',   colorHex: '#b45309', accentHex: '#fef08a', icon: 'fa-om' },
    'furn_garden_swing':      { id: 'furn_garden_swing',      name: 'Garden Swing',        category: 'Kids & Prayer',lengthFt: 5.5, depthFt: 3.2, heightFt: 6.2, shape: 'swing',    colorHex: '#15803d', accentHex: '#dcfce7', icon: 'fa-tree' },
    'furn_indoor_plant':      { id: 'furn_indoor_plant',      name: 'Indoor Potted Plant', category: 'Kids & Prayer',lengthFt: 1.8, depthFt: 1.8, heightFt: 4.5, shape: 'plant',    colorHex: '#15803d', accentHex: '#dcfce7', icon: 'fa-seedling' },
    'furn_area_rug':          { id: 'furn_area_rug',          name: 'Woven Area Rug',      category: 'Tables',       lengthFt: 7.0, depthFt: 5.0, heightFt: 0.05,shape: 'rug',      colorHex: '#9a3412', accentHex: '#ffedd5', icon: 'fa-rug' },
    'furn_shower_box':        { id: 'furn_shower_box',        name: 'Shower Enclosure',    category: 'Storage',      lengthFt: 3.0, depthFt: 3.0, heightFt: 7.0, shape: 'cabinet',  colorHex: '#0284c7', accentHex: '#e0f2fe', icon: 'fa-shower' },
    'furn_bath_wc':           { id: 'furn_bath_wc',           name: 'Toilet (WC)',         category: 'Seating',      lengthFt: 1.6, depthFt: 2.4, heightFt: 2.6, shape: 'cabinet',  colorHex: '#0891b2', accentHex: '#cffafe', icon: 'fa-toilet' },
    'furn_bath_sink':         { id: 'furn_bath_sink',         name: 'Washbasin / Vanity',  category: 'Storage',      lengthFt: 2.2, depthFt: 1.6, heightFt: 2.8, shape: 'cabinet',  colorHex: '#0284c7', accentHex: '#e0f2fe', icon: 'fa-sink' },
    'furn_ceiling_fan_glb':   { id: 'furn_ceiling_fan_glb',   name: 'Ceiling Fan',         category: 'Kids & Prayer',lengthFt: 4.2, depthFt: 4.2, heightFt: 1.2, shape: 'stool',    colorHex: '#334155', accentHex: '#e2e8f0', icon: 'fa-fan' },
    'furn_ceiling_lamp_glb':  { id: 'furn_ceiling_lamp_glb',  name: 'Ceiling Lamp',        category: 'Kids & Prayer',lengthFt: 1.8, depthFt: 1.8, heightFt: 0.5, shape: 'stool',    colorHex: '#d97706', accentHex: '#fef3c7', icon: 'fa-lightbulb' },
    'furn_floor_lamp':        { id: 'furn_floor_lamp',        name: 'Floor Lamp',          category: 'Kids & Prayer',lengthFt: 1.4, depthFt: 1.4, heightFt: 5.5, shape: 'stool',    colorHex: '#d97706', accentHex: '#fef3c7', icon: 'fa-lightbulb' },
    'furn_table_lamp':        { id: 'furn_table_lamp',        name: 'Table / Wall Lamp',   category: 'Kids & Prayer',lengthFt: 1.0, depthFt: 1.0, heightFt: 1.6, shape: 'stool',    colorHex: '#d97706', accentHex: '#fef3c7', icon: 'fa-lightbulb' },
    'furn_wall_art':          { id: 'furn_wall_art',          name: 'Framed Wall Art',     category: 'Decor',        lengthFt: 4.0, depthFt: 0.25,heightFt: 2.8, shape: 'wall_art',   colorHex: '#78350f', accentHex: '#fef3c7', icon: 'fa-image' },
    'furn_wall_shelf':        { id: 'furn_wall_shelf',        name: 'Floating Wall Shelf', category: 'Decor',        lengthFt: 4.0, depthFt: 0.9, heightFt: 0.8, shape: 'wall_shelf', colorHex: '#92400e', accentHex: '#fde68a', icon: 'fa-bars' },
    'furn_wall_mirror':       { id: 'furn_wall_mirror',       name: 'Backlit Wall Mirror', category: 'Bathroom',     lengthFt: 3.0, depthFt: 0.2, heightFt: 3.5, shape: 'wall_mirror',colorHex: '#334155', accentHex: '#e0f2fe', icon: 'fa-mirror' },
    'furn_media_wall':        { id: 'furn_media_wall',        name: 'Fluted TV Media Wall',category: 'Living',       lengthFt: 8.0, depthFt: 1.6, heightFt: 6.5, shape: 'media_wall', colorHex: '#451a03', accentHex: '#cbd5e1', icon: 'fa-tv' },
    'furn_king_bed_suite':    { id: 'furn_king_bed_suite',    name: 'King Bed Suite',      category: 'Bedroom',      lengthFt: 9.5, depthFt: 7.0, heightFt: 3.8, shape: 'bed_suite',  colorHex: '#1e293b', accentHex: '#f1f5f9', icon: 'fa-bed' },
    'furn_kitchen_island':    { id: 'furn_kitchen_island',    name: 'Kitchen Island',      category: 'Kitchen',      lengthFt: 7.0, depthFt: 3.2, heightFt: 3.0, shape: 'island',     colorHex: '#1e293b', accentHex: '#f8fafc', icon: 'fa-kitchen-set' },
    'furn_freestanding_tub':  { id: 'furn_freestanding_tub',  name: 'Freestanding Tub',    category: 'Bathroom',     lengthFt: 5.8, depthFt: 2.8, heightFt: 2.0, shape: 'tub',        colorHex: '#334155', accentHex: '#ffffff', icon: 'fa-bath' },
    'furn_glass_shower':      { id: 'furn_glass_shower',      name: 'Glass Walk-In Shower',category: 'Bathroom',     lengthFt: 4.0, depthFt: 3.5, heightFt: 7.5, shape: 'shower',     colorHex: '#0284c7', accentHex: '#e0f2fe', icon: 'fa-shower' },
    'furn_double_vanity':     { id: 'furn_double_vanity',     name: 'Double-Sink Vanity',  category: 'Bathroom',     lengthFt: 5.5, depthFt: 1.8, heightFt: 2.8, shape: 'vanity',     colorHex: '#334155', accentHex: '#f8fafc', icon: 'fa-sink' },
    'furn_car':               { id: 'furn_car',               name: 'Realistic Car',       category: 'Vehicles',     lengthFt: 7.12,depthFt: 16.44,heightFt:4.92, shape: 'car',      colorHex: '#1d4ed8', accentHex: '#dbeafe', icon: 'fa-car' }
};
window.FURNITURE_CATALOG = FURNITURE_CATALOG;

const CAR_MODELS_CATALOG = {
    'executive-sedan': {
        id: 'car_executive_sedan',
        slug: 'executive-sedan',
        name: 'Executive Sedan',
        subcategory: 'Sedans & Limousines',
        widthFt: 7.12, depthFt: 16.44, heightFt: 4.92,
        colorHex: '#1e3a8a', accentHex: '#dbeafe',
        modelPath: 'assets/models/cars/executive-sedan.glb',
        thumbnail: 'assets/thumbnails/cars/executive-sedan.webp'
    },
    'sport-sedan': {
        id: 'car_sport_sedan',
        slug: 'sport-sedan',
        name: 'Sport Sedan',
        subcategory: 'Sedans & Limousines',
        widthFt: 6.89, depthFt: 15.78, heightFt: 4.76,
        colorHex: '#475569', accentHex: '#e2e8f0',
        modelPath: 'assets/models/cars/sport-sedan.glb',
        thumbnail: 'assets/thumbnails/cars/sport-sedan.webp'
    },
    'luxury-limousine': {
        id: 'car_luxury_limousine',
        slug: 'luxury-limousine',
        name: 'Luxury Limousine',
        subcategory: 'Sedans & Limousines',
        widthFt: 7.55, depthFt: 18.01, heightFt: 5.38,
        colorHex: '#0f172a', accentHex: '#cbd5e1',
        modelPath: 'assets/models/cars/luxury-limousine.glb',
        thumbnail: 'assets/thumbnails/cars/luxury-limousine.webp'
    },
    'boxy-off-roader': {
        id: 'car_boxy_off_roader',
        slug: 'boxy-off-roader',
        name: 'Boxy Off-Roader 4x4',
        subcategory: 'SUVs & Off-Road',
        widthFt: 7.51, depthFt: 15.94, heightFt: 7.25,
        colorHex: '#3f6212', accentHex: '#ecfccb',
        modelPath: 'assets/models/cars/boxy-off-roader.glb',
        thumbnail: 'assets/thumbnails/cars/boxy-off-roader.webp'
    },
    'luxury-suv': {
        id: 'car_luxury_suv',
        slug: 'luxury-suv',
        name: 'Luxury SUV',
        subcategory: 'SUVs & Off-Road',
        widthFt: 7.71, depthFt: 16.27, heightFt: 6.07,
        colorHex: '#1e293b', accentHex: '#e2e8f0',
        modelPath: 'assets/models/cars/luxury-suv.glb',
        thumbnail: 'assets/thumbnails/cars/luxury-suv.webp'
    },
    'rear-engine-sports-coupe': {
        id: 'car_rear_engine_sports_coupe',
        slug: 'rear-engine-sports-coupe',
        name: 'Rear-Engine Sports Coupe',
        subcategory: 'Sports & Coupes',
        widthFt: 6.56, depthFt: 14.21, heightFt: 4.13,
        colorHex: '#b91c1c', accentHex: '#fee2e2',
        modelPath: 'assets/models/cars/rear-engine-sports-coupe.glb',
        thumbnail: 'assets/thumbnails/cars/rear-engine-sports-coupe.webp'
    },
    'grand-tourer': {
        id: 'car_grand_tourer',
        slug: 'grand-tourer',
        name: 'Grand Tourer',
        subcategory: 'Sports & Coupes',
        widthFt: 6.82, depthFt: 15.68, heightFt: 4.36,
        colorHex: '#0369a1', accentHex: '#e0f2fe',
        modelPath: 'assets/models/cars/grand-tourer.glb',
        thumbnail: 'assets/thumbnails/cars/grand-tourer.webp'
    },
    'muscle-coupe': {
        id: 'car_muscle_coupe',
        slug: 'muscle-coupe',
        name: 'Muscle Coupe',
        subcategory: 'Sports & Coupes',
        widthFt: 6.92, depthFt: 15.98, heightFt: 4.49,
        colorHex: '#ea580c', accentHex: '#ffedd5',
        modelPath: 'assets/models/cars/muscle-coupe.glb',
        thumbnail: 'assets/thumbnails/cars/muscle-coupe.webp'
    },
    'mid-engine-supercar': {
        id: 'car_mid_engine_supercar',
        slug: 'mid-engine-supercar',
        name: 'Mid-Engine Supercar',
        subcategory: 'Sports & Coupes',
        widthFt: 7.05, depthFt: 14.63, heightFt: 3.81,
        colorHex: '#ca8a04', accentHex: '#fef9c3',
        modelPath: 'assets/models/cars/mid-engine-supercar.glb',
        thumbnail: 'assets/thumbnails/cars/mid-engine-supercar.webp'
    },
    'hot-hatchback': {
        id: 'car_hot_hatchback',
        slug: 'hot-hatchback',
        name: 'Hot Hatchback',
        subcategory: 'Hatchbacks & EVs',
        widthFt: 6.89, depthFt: 13.85, heightFt: 4.92,
        colorHex: '#dc2626', accentHex: '#fee2e2',
        modelPath: 'assets/models/cars/hot-hatchback.glb',
        thumbnail: 'assets/thumbnails/cars/hot-hatchback.webp'
    },
    'retro-city-car': {
        id: 'car_retro_city_car',
        slug: 'retro-city-car',
        name: 'Retro City Car',
        subcategory: 'Hatchbacks & EVs',
        widthFt: 6.33, depthFt: 11.78, heightFt: 5.38,
        colorHex: '#0d9488', accentHex: '#ccfbf1',
        modelPath: 'assets/models/cars/retro-city-car.glb',
        thumbnail: 'assets/thumbnails/cars/retro-city-car.webp'
    },
    'electric-fastback': {
        id: 'car_electric_fastback',
        slug: 'electric-fastback',
        name: 'Electric Fastback EV',
        subcategory: 'Hatchbacks & EVs',
        widthFt: 6.89, depthFt: 15.09, heightFt: 4.59,
        colorHex: '#0f766e', accentHex: '#ccfbf1',
        modelPath: 'assets/models/cars/electric-fastback.glb',
        thumbnail: 'assets/thumbnails/cars/electric-fastback.webp'
    }
};
window.CAR_MODELS_CATALOG = CAR_MODELS_CATALOG;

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
    if (!current.redoHistory) current.redoHistory = [];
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
    const treadIn = options.treadIn || sSet.treadIn || 10;
    const splitLanding = options.splitLanding !== undefined ? !!options.splitLanding : !!sSet.splitLanding;
    const lArmStepsOpt = options.lArmSteps !== undefined ? options.lArmSteps : sSet.lArmSteps;
    const centerWidthFt = Math.max(1.0, Math.min(12.0, parseFloat(options.centerWidthFt !== undefined ? options.centerWidthFt : (sSet.centerWidthFt !== undefined ? sSet.centerWidthFt : 5.5)) || 5.5));
    const centerDepthFt = Math.max(3.0, Math.min(10.0, parseFloat(options.centerDepthFt !== undefined ? options.centerDepthFt : (sSet.centerDepthFt !== undefined ? sSet.centerDepthFt : 5.5)) || 5.5));
    const rearSteps = Math.max(2, Math.min(10, parseInt(options.rearSteps !== undefined ? options.rearSteps : (sSet.rearSteps !== undefined ? sSet.rearSteps : 5), 10) || 5));
    const hasCenterLift = options.hasCenterLift !== undefined ? !!options.hasCenterLift : (sSet.hasCenterLift !== undefined ? !!sSet.hasCenterLift : true);
    const totalHeightFt = 11.0;
    const autoCutout = options.autoCutout !== undefined ? options.autoCutout : (sSet.autoCutout !== undefined ? sSet.autoCutout : true);
    const rotation = options.rotation !== undefined ? options.rotation : (sSet.rotation || 0);
    const flip = options.flip !== undefined ? options.flip : (sSet.flip || false);

    let widthFt = 6.5;
    let lengthFt = 10.5;
    const treadFt = treadIn / 12;
    const landingSteps = splitLanding ? 2 : 1;

    if (layout === 'u_shape') {
        const wellGapFt = 0.5;
        widthFt = flightWidthFt * 2 + wellGapFt;
        const treadsPerFlight = Math.max(1, Math.floor((numSteps - landingSteps) / 2));
        lengthFt = 3.0 + treadsPerFlight * treadFt;
    } else if (layout === 'u_lift') {
        // 3-sided wrap around central lift: [CornerLanding + RearFlight(rearSteps) + CornerLanding] on left,
        // Bottom Flight 1 & Top Flight 3 wrapping top & bottom of the central lift (door opens to +X lobby)
        const remSteps = Math.max(2, numSteps - rearSteps - landingSteps * 2);
        const f1Steps = Math.max(1, Math.ceil(remSteps / 2));
        const f3Steps = Math.max(1, remSteps - f1Steps);
        const sideRunFt = Math.max(centerWidthFt, Math.max(f1Steps, f3Steps) * treadFt);
        const rearRunFt = Math.max(centerDepthFt, rearSteps * treadFt);
        widthFt = flightWidthFt + sideRunFt;
        lengthFt = flightWidthFt * 2 + rearRunFt;
    } else if (layout === 'dog_legged') {
        widthFt = flightWidthFt * 2;
        const treadsPerFlight = Math.max(1, Math.floor((numSteps - landingSteps) / 2));
        lengthFt = 3.5 + treadsPerFlight * treadFt;
    } else if (layout === 'spiral') {
        widthFt = flightWidthFt * 2;
        lengthFt = flightWidthFt * 2;
    } else if (layout === 'l_shape') {
        const f2Steps = lArmStepsOpt ? Math.max(1, Math.min(numSteps - landingSteps - 1, parseInt(lArmStepsOpt, 10))) : Math.max(1, Math.floor((numSteps - landingSteps) / 2));
        const f1Steps = Math.max(1, numSteps - landingSteps - f2Steps);
        widthFt = flightWidthFt + f2Steps * treadFt;
        lengthFt = flightWidthFt + f1Steps * treadFt;
    } else { // straight
        widthFt = flightWidthFt;
        lengthFt = Math.max(1, numSteps - 1) * treadFt;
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
        treadIn: parseFloat(treadIn.toFixed(2)),
        splitLanding: splitLanding,
        lArmSteps: lArmStepsOpt ? parseInt(lArmStepsOpt, 10) : undefined,
        centerWidthFt: centerWidthFt,
        centerDepthFt: centerDepthFt,
        rearSteps: rearSteps,
        hasCenterLift: hasCenterLift,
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
            generate3D(state.currentView === '3d' || state.currentView === 'walk');
        } else {
            state.is3DDirty = true;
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
function getCleanOuterWalls(floorIdx = state.currentFloorIndex) {
    let pts = state.boundaryPolygon;
    if (!pts || pts.length < 3) return [];

    // When the outer compound wall is enabled, shift the house's outer walls inward by setbacks (default 4 ft)
    if (state.compound && state.compound.enabled) {
        const ppf = state.pixelsPerFoot || 15;
        const sb = state.compound.setbacks || {};
        const fPx = (Number.isFinite(sb.front) ? sb.front : 4.0) * ppf;
        const bPx = (Number.isFinite(sb.back) ? sb.back : 4.0) * ppf;
        const lPx = (Number.isFinite(sb.left) ? sb.left : 4.0) * ppf;
        const rPx = (Number.isFinite(sb.right) ? sb.right : 4.0) * ppf;
        if (pts.length === 4) {
            // pts[0]=Front-Left, pts[1]=Front-Right, pts[2]=Back-Right, pts[3]=Back-Left
            pts = [
                { x: pts[0].x + lPx, y: pts[0].y - fPx },
                { x: pts[1].x - rPx, y: pts[1].y - fPx },
                { x: pts[2].x - rPx, y: pts[2].y + bPx },
                { x: pts[3].x + lPx, y: pts[3].y + bPx }
            ];
        } else {
            const insetPx = 4.0 * ppf;
            let cx = 0, cy = 0;
            pts.forEach(v => { cx += v.x; cy += v.y; });
            cx /= pts.length;
            cy /= pts.length;
            pts = pts.map(v => {
                const dx = cx - v.x;
                const dy = cy - v.y;
                const dist = Math.hypot(dx, dy) || 1;
                return { x: v.x + (dx / dist) * insetPx, y: v.y + (dy / dist) * insetPx };
            });
        }
    }

    // Outer Boundary (4-8 ft) applies exclusively to the Ground Floor (floorIdx === 0)
    const isGround = (floorIdx === 0 || floorIdx === undefined);
    const ob = state.outerBoundary;
    const obEnabled = isGround && !!(ob && ob.enabled);
    const obHeightFt = obEnabled ? Math.max(4, Math.min(8, parseFloat(ob.heightFt) || 5)) : 11.0;
    const obSides = (ob && ob.sides) ? ob.sides : { front: true, back: true, left: true, right: true };
    const sideOrder4 = ['front', 'right', 'back', 'left'];

    const walls = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
        if (obEnabled && n === 4 && obSides[sideOrder4[i]] === false) continue;
        const next = (i + 1) % n;
        walls.push(createWall(pts[i].x, pts[i].y, pts[next].x, pts[next].y, {
            type: 'outerWall',
            thickness: 'thick',
            thicknessInches: 9.0,
            classification: 'exterior',
            heightFt: obHeightFt,
            baseElevationFt: 0.0,
            isOuterBoundary: obEnabled,
            boundarySide: (n === 4) ? sideOrder4[i] : undefined
        }));
    }
    return walls;
}

function calculateBoundary(forceOuterUpdate = false) {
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

    const prevPtsJson = JSON.stringify(state.boundaryPolygon || []);
    const nextPtsJson = JSON.stringify(pts);
    const boundaryChanged = (prevPtsJson !== nextPtsJson);

    const curCompEnabled = !!(state.compound && state.compound.enabled);
    const curCompSetbacks = JSON.stringify((state.compound && state.compound.setbacks) || {});
    const compoundChanged = (state._lastCompoundEnabled !== curCompEnabled) || (state._lastCompoundSetbacks !== curCompSetbacks);
    state._lastCompoundEnabled = curCompEnabled;
    state._lastCompoundSetbacks = curCompSetbacks;

    const curObJson = JSON.stringify(state.outerBoundary || {});
    const obChanged = (state._lastOuterBoundaryJson !== curObJson);
    state._lastOuterBoundaryJson = curObJson;

    state.boundaryPolygon = pts;

    if (state.step <= 2 || forceOuterUpdate) {
        const isHardReset = (forceOuterUpdate === 'reset' || forceOuterUpdate === 'reset_ground');
        state.floors.forEach((f, idx) => {
            if (forceOuterUpdate === 'reset_ground' && idx !== 0) return;
            const cleanWalls = getCleanOuterWalls(idx);
            const existing = f.outerWalls || [];
            const hasOpenings = existing.some(w => w && (w.type === 'door' || w.type === 'window'));
            if (isHardReset) {
                f.outerWalls = JSON.parse(JSON.stringify(cleanWalls));
                f._outerWallsCleared = false;
                f._outerWallsEdited = false;
                return;
            }
            if (f._outerWallsCleared || f._outerWallsEdited || hasOpenings) {
                // Respect user deletions, edits, and door/window openings — never overwrite!
                return;
            }
            if (existing.length === 0 || boundaryChanged || compoundChanged || (idx === 0 && obChanged) || forceOuterUpdate === true) {
                if (idx === 0 || existing.length === 0) {
                    f.outerWalls = JSON.parse(JSON.stringify(cleanWalls));
                    f._outerWallsCleared = false;
                }
            }
        });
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

    // Compound wall sits on the outer plot perimeter (inset by half wall thickness ~0.35 ft)
    // so 100% of the compound wall stays inside the plot boundary.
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
    const curFl = getCurrentFloor();
    if (curFl && !state._isRestoringHistory) {
        curFl.redoHistory = [];
    }
    // Strip per-floor history before snapshotting floors to prevent exponential O(2^n) nesting
    const floorsSnapshot = (state.floors || []).map(f => {
        const { history, redoHistory, ...floorData } = f;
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
    if (typeof saveStateData === 'function') saveStateData();
}

function clearFurnitureOnly() {
    saveHistory();
    const structTypes = ['asset_stair', 'asset_pillar', 'asset_lift', 'asset_void', 'asset_roof', 'asset_base_slab', 'asset_slab'];
    state.assets = (state.assets || []).filter(a => a && structTypes.includes(a.type));
    if (typeof deselectObject === 'function') deselectObject();
    triggerActiveRenderers();
    if (typeof showToast === 'function') showToast('Cleared all furniture on current floor', 'info');
}

function clearLightingAndPartitions() {
    saveHistory();
    state.partitions = [];
    state.rooms = [];
    state.mepAssets = [];
    if (typeof deselectObject === 'function') deselectObject();
    if (typeof updateVastuList === 'function') updateVastuList();
    triggerActiveRenderers();
    if (typeof showToast === 'function') showToast('Cleared lighting & interior partition walls', 'info');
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
        const curFloor = getCurrentFloor();
        const curFloorsSnap = (state.floors || []).map(f => {
            const { history, redoHistory, ...floorData } = f;
            return JSON.parse(JSON.stringify(floorData));
        });
        curFloor.redoHistory = curFloor.redoHistory || [];
        curFloor.redoHistory.push({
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
            floors: curFloorsSnap
        });
        if (curFloor.redoHistory.length > 30) curFloor.redoHistory.shift();
        const savedRedo = curFloor.redoHistory;

        const last = state.history.pop();
        const remainingHistory = state.history;
        if (last.floors && Array.isArray(last.floors)) {
            state.floors = last.floors.map(f => ({
                ...f,
                history: Array.isArray(f.history) ? f.history : [],
                redoHistory: Array.isArray(f.redoHistory) ? f.redoHistory : []
            }));
            state.currentFloorIndex = last.currentFloorIndex !== undefined ? last.currentFloorIndex : state.currentFloorIndex;
            getCurrentFloor().history = remainingHistory;
            getCurrentFloor().redoHistory = savedRedo;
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

function redoPartition() {
    const curFloor = getCurrentFloor();
    if (curFloor.redoHistory && curFloor.redoHistory.length > 0) {
        const curFloorsSnap = (state.floors || []).map(f => {
            const { history, redoHistory, ...floorData } = f;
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
            floors: curFloorsSnap
        });
        if (state.history.length > 30) state.history.shift();
        const savedUndo = state.history;

        const next = curFloor.redoHistory.pop();
        const remainingRedo = curFloor.redoHistory;
        if (next.floors && Array.isArray(next.floors)) {
            state.floors = next.floors.map(f => ({
                ...f,
                history: Array.isArray(f.history) ? f.history : [],
                redoHistory: Array.isArray(f.redoHistory) ? f.redoHistory : []
            }));
            state.currentFloorIndex = next.currentFloorIndex !== undefined ? next.currentFloorIndex : state.currentFloorIndex;
            getCurrentFloor().history = savedUndo;
            getCurrentFloor().redoHistory = remainingRedo;
        }
        state.outerWalls = next.outerWalls;
        state.partitions = next.partitions;
        state.rooms = next.rooms;
        state.assets = next.assets || [];
        state.chajjas = next.chajjas || [];
        state.measurements = next.measurements || [];
        state.mepAssets = next.mepAssets || [];
        if (next.boundaryPolygon) state.boundaryPolygon = next.boundaryPolygon;
        if (next.polygonVertices) state.polygonVertices = next.polygonVertices;
        if (next.plotType) state.plotType = next.plotType;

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
        if (typeof showToast === 'function') showToast('Redone action', 'info');
    } else {
        if (typeof showToast === 'function') showToast('Nothing to redo', 'info');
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
window.redoPartition = redoPartition;
window.clearFurnitureOnly = clearFurnitureOnly;
window.clearLightingAndPartitions = clearLightingAndPartitions;
window.triggerActiveRenderers = triggerActiveRenderers;
window.setDrawMode = window.setDrawMode || function (mode) { state.drawMode = mode; };
