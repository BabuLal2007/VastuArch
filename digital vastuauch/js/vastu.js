/**
 * ============================================================================
 * vastu.js - 9-Zone Vastu Shastra Calculation Engine & AI Floor Plan Designer
 * ============================================================================
 */

// ----------------------------------------------------------------------------
// Vastu Shastra Calculation Engine & 9-Zone Interactive Knowledge Base (Item 3)
// ----------------------------------------------------------------------------
const VASTU_ZONES_DATA = {
    'NE': {
        key: 'NE',
        title: 'North-East (Ishanya Kon) 💧',
        sanskrit: 'Ishanya',
        deity: 'Lord Shiva / Ishanya',
        element: 'Water (Jal)',
        icon: 'fa-water',
        color: '#0284c7',
        recommended: 'Pooja Room / Mandir, Living Room, Underground Water Tank, Borewell, Meditation / Study Room, Main Entrance.',
        avoid: 'Toilet / Septic Tank (severe defect), Main Kitchen (fire vs water conflict), Heavy Staircase, Master Bedroom.',
        tip: 'Keep this zone open, light, and spotlessly clean. Maximum natural morning light should enter here.'
    },
    'E': {
        key: 'E',
        title: 'East (Indra / Surya) ☀️',
        sanskrit: 'Purva',
        deity: 'Lord Indra & Surya (Sun)',
        element: 'Solar Energy',
        icon: 'fa-sun',
        color: '#ea580c',
        recommended: 'Living Room, Guest Room, Verandah, Large Windows, Study Room, Entrance.',
        avoid: 'Heavy Storeroom, Toilet, Blocking morning sun with tall solid walls.',
        tip: 'Excellent for main entrances and windows to receive refreshing morning ultraviolet rays.'
    },
    'SE': {
        key: 'SE',
        title: 'South-East (Agneya Kon) 🔥',
        sanskrit: 'Agneya',
        deity: 'Lord Agni (God of Fire)',
        element: 'Fire (Agni)',
        icon: 'fa-fire-flame-curved',
        color: '#dc2626',
        recommended: 'Modular Kitchen (Cook facing East), Electrical Meter Board, Inverter / Solar, Geysers, Heating Equipment.',
        avoid: 'Master Bedroom, Underground Water Tank (dampens fire), Pooja Room, Main Door.',
        tip: 'The primary fire quarter of the home. Ensures family health, vitality and prosperous kitchens.'
    },
    'S': {
        key: 'S',
        title: 'South (Yama / Dharma) 🛡️',
        sanskrit: 'Dakshin',
        deity: 'Lord Yama',
        element: 'Earth / Fire',
        icon: 'fa-shield-halved',
        color: '#b45309',
        recommended: 'Bedrooms, Storeroom, Staircases, Heavy Structural Columns & Slabs.',
        avoid: 'Underground Water Tanks, Septic Pits, Main Entrance without remedial threshold.',
        tip: 'Build higher and heavier walls here to anchor the home and block harsh afternoon solar radiation.'
    },
    'SW': {
        key: 'SW',
        title: 'South-West (Nairutya Kon) ⛰️',
        sanskrit: 'Nairutya',
        deity: 'Lord Nairutya',
        element: 'Earth (Prithvi)',
        icon: 'fa-mountain',
        color: '#78350f',
        recommended: 'Master Bedroom (for head of family), Heavy Wardrobes, Cash Locker (opens North), Overhead Water Tank (highest spot).',
        avoid: 'Underground Water Tank, Main Entrance, Pooja Room, Toilet, Kitchen.',
        tip: 'The stability anchor. Must be the heaviest, tallest and most solid part of the building.'
    },
    'W': {
        key: 'W',
        title: 'West (Varuna) 🌬️',
        sanskrit: 'Pashchim',
        deity: 'Lord Varuna',
        element: 'Air / Water',
        icon: 'fa-wind',
        color: '#475569',
        recommended: 'Dining Hall, Children Bedroom, Study Room, Overhead Water Tank.',
        avoid: 'Kitchen, Underground Borewell.',
        tip: 'Ideal for dining areas so families gather peacefully for evening meals.'
    },
    'NW': {
        key: 'NW',
        title: 'North-West (Vayavya Kon) 🍃',
        sanskrit: 'Vayavya',
        deity: 'Lord Vayu (Wind)',
        element: 'Air (Vayu)',
        icon: 'fa-feather',
        color: '#0d9488',
        recommended: 'Guest Bedroom, Unmarried Daughter Room, Bathroom / Toilet, Finished Goods Storage, Garage / Car Porch.',
        avoid: 'Master Bedroom (causes restlessness), Pooja Room.',
        tip: 'Governs movement and transition. Excellent for welcoming guests and vehicles.'
    },
    'N': {
        key: 'N',
        title: 'North (Kubera / Mercury) 💰',
        sanskrit: 'Uttara',
        deity: 'Lord Kubera (Wealth) & Mercury',
        element: 'Water (Jal)',
        icon: 'fa-coins',
        color: '#16a34a',
        recommended: 'Living Room, Home Office / Cash Safe, Balcony, Open Lawn, Front Entrance.',
        avoid: 'Heavy Storage, Kitchen, Toilet, Tall heavy staircases.',
        tip: 'Channel of financial prosperity. Keep spacious, open and well-lit with light decor.'
    },
    'Brahmasthan': {
        key: 'Brahmasthan',
        title: 'Center (Brahmasthan / Navel) ☸️',
        sanskrit: 'Brahmasthan',
        deity: 'Lord Brahma (Creator)',
        element: 'Space / Cosmic Void (Akasha)',
        icon: 'fa-certificate',
        color: '#9333ea',
        recommended: 'Open Central Hall, Courtyard (Aangan), Skylight, Circulation Lobby, Living Area.',
        avoid: 'Pillars / Columns, Staircase, Kitchen, Toilets, Beams, Heavy machinery.',
        tip: 'The spiritual heart of the home. Must be kept unobstructed and open to cosmic circulation.'
    }
};

function showVastuZoneDetails(zoneKey) {
    const data = VASTU_ZONES_DATA[zoneKey];
    if (!data) return;

    state.selectedVastuZone = zoneKey;
    const card = document.getElementById('vastu-zone-popup-card');
    const title = document.getElementById('vzone-title');
    const deity = document.getElementById('vzone-deity');
    const rec = document.getElementById('vzone-recommended');
    const avoid = document.getElementById('vzone-avoid');
    const tip = document.getElementById('vzone-tip');
    const icon = document.getElementById('vzone-icon');

    if (title) title.innerText = data.title;
    if (deity) deity.innerText = `Element: ${data.element} • Deity: ${data.deity}`;
    if (rec) rec.innerText = data.recommended;
    if (avoid) avoid.innerText = data.avoid;
    if (tip) tip.innerText = `💡 ${data.tip}`;
    if (icon) icon.innerHTML = `<i class="fa-solid ${data.icon}"></i>`;

    if (card) {
        card.classList.remove('hidden');
    }
    if (typeof draw2D === 'function') draw2D();
}

function closeVastuZonePopup() {
    state.selectedVastuZone = null;
    const card = document.getElementById('vastu-zone-popup-card');
    if (card) card.classList.add('hidden');
    if (typeof draw2D === 'function') draw2D();
}

function evaluateVastu(roomType, x, y) {
    roomType = roomType || 'Room';
    const p = state.boundaryPolygon;
    if (!p || p.length < 3) return { text: 'Unknown', color: 'gray' };

    const minX = Math.min(...p.map(pt => pt.x));
    const maxX = Math.max(...p.map(pt => pt.x));
    const minY = Math.min(...p.map(pt => pt.y));
    const maxY = Math.max(...p.map(pt => pt.y));
    const w = maxX - minX;
    const h = maxY - minY;

    let col = x < minX + w / 3 ? 'W' : (x > minX + 2 * w / 3 ? 'E' : 'C');
    let row = y < minY + h / 3 ? 'N' : (y > minY + 2 * h / 3 ? 'S' : 'C');
    let zone = row + col;

    if (zone === 'CC') zone = 'Brahmasthan';
    if (zone === 'NC') zone = 'N';
    if (zone === 'SC') zone = 'S';
    if (zone === 'CW') zone = 'W';
    if (zone === 'CE') zone = 'E';

    if (roomType === 'Open Space' || roomType === 'Ventilation') {
        return { text: 'Light & Air Source', color: 'blue', zone: zone };
    }
    if (roomType === 'Kitchen') {
        if (zone === 'SE') return { text: 'Perfect (Agneya Kon)', color: 'green', zone: zone };
        if (zone === 'NW' || zone === 'E') return { text: 'Acceptable', color: 'yellow', zone: zone };
        return { text: 'Avoid in ' + zone, color: 'red', zone: zone };
    }
    if (roomType.includes('Bedroom')) {
        if (zone === 'SW' && roomType === 'Master Bedroom') return { text: 'Perfect (Nairutya)', color: 'green', zone: zone };
        if (zone === 'S' || zone === 'W') return { text: 'Good', color: 'yellow', zone: zone };
        if (zone === 'NW') return { text: 'Good for Guests', color: 'green', zone: zone };
        return { text: 'Avoid in ' + zone, color: 'red', zone: zone };
    }
    if (roomType === 'Pooja Room') {
        if (zone === 'NE') return { text: 'Perfect (Ishan)', color: 'green', zone: zone };
        if (zone === 'E' || zone === 'N') return { text: 'Good', color: 'green', zone: zone };
        return { text: 'Avoid in ' + zone, color: 'red', zone: zone };
    }
    if (roomType === 'Bathroom') {
        if (zone === 'NW' || zone === 'W' || zone === 'S') return { text: 'Good Zone', color: 'green', zone: zone };
        if (zone === 'NE' || zone === 'SW' || zone === 'Brahmasthan') return { text: 'Strictly Avoid', color: 'red', zone: zone };
        return { text: 'Neutral', color: 'yellow', zone: zone };
    }
    if (roomType === 'Stairs') {
        if (zone === 'S' || zone === 'W' || zone === 'SW') return { text: 'Perfect for Weight', color: 'green', zone: zone };
        if (zone === 'NE' || zone === 'Brahmasthan') return { text: 'Strictly Avoid', color: 'red', zone: zone };
        return { text: 'Acceptable', color: 'yellow', zone: zone };
    }
    if (roomType === 'Entrance') {
        if (zone === 'N' || zone === 'E' || zone === 'NE') return { text: 'Auspicious Entry', color: 'green', zone: zone };
        if (zone === 'SW') return { text: 'Avoid Entry Here', color: 'red', zone: zone };
        return { text: 'Acceptable', color: 'yellow', zone: zone };
    }
    if (roomType === 'Living Room') {
        if (zone === 'N' || zone === 'E' || zone === 'NE' || zone === 'NW' || zone === 'Brahmasthan') return { text: 'Good Vastu', color: 'green', zone: zone };
        return { text: 'Acceptable', color: 'yellow', zone: zone };
    }
    return { text: 'Placed in ' + zone, color: 'gray', zone: zone };
}

function updateVastuList() {
    const list = document.getElementById('vastu-list');
    if (!list) return;
    if (!state.rooms || state.rooms.length === 0) {
        list.innerHTML = '<li class="text-gray-500 italic">Place rooms or use AI to see scores.</li>';
        return;
    }
    list.innerHTML = state.rooms.map((r, i) => {
        const label = (r && (r.name || r.type)) || 'Room';
        const vInfo = (r && r.vastuInfo) || evaluateVastu(label, r ? r.x : 0, r ? r.y : 0);
        let badge = vInfo.color === 'green' ? 'bg-green-100 text-green-800' :
            (vInfo.color === 'red' ? 'bg-red-100 text-red-800' :
                (vInfo.color === 'blue' ? 'bg-blue-100 text-blue-800' : 'bg-yellow-100 text-yellow-800'));
        return `<li class="flex flex-col p-2 border-b border-gray-100 bg-white rounded shadow-sm relative pr-6">
            <span class="font-bold text-gray-700 text-sm mb-1">${label}</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full font-medium inline-block w-fit ${badge}">${vInfo.text || ''}</span>
            <button onclick="removeRoom(${i})" class="absolute right-2 top-2 text-gray-400 hover:text-red-500"><i class="fa-solid fa-xmark"></i></button>
        </li>`;
    }).join('');
}

function removeRoom(index) {
    if (typeof saveHistory === 'function') saveHistory();
    state.rooms.splice(index, 1);
    updateVastuList();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
}

// ----------------------------------------------------------------------------
// Procedural AI Floor Plan Designer (Preserves Plot Geometry & Strict Vastu)
// ----------------------------------------------------------------------------
function generateAILayout() {
    if (typeof saveHistory === 'function') saveHistory();
    state.partitions = [];
    state.rooms = [];
    state.assets = [];
    if (typeof calculateBoundary === 'function') calculateBoundary();

    const ppf = state.pixelsPerFoot || 15;
    // Preserve exact outer walls from plot boundary / compound setback
    state.outerWalls = getCleanOuterWalls();
    const ow = state.outerWalls;
    if (!ow || ow.length < 3) {
        console.warn('Cannot generate AI layout: outer walls not ready');
        if (typeof showToast === 'function') showToast('Please define plot boundary first', 'error');
        return;
    }

    // Use actual outerWalls bounds so partitions never protrude outside when compound inset is active
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    ow.forEach(w => {
        minX = Math.min(minX, w.x1, w.x2);
        maxX = Math.max(maxX, w.x1, w.x2);
        minY = Math.min(minY, w.y1, w.y2);
        maxY = Math.max(maxY, w.y1, w.y2);
    });

    const W = maxX - minX;
    const H = maxY - minY;
    const W_ft = W / ppf;
    const H_ft = H / ppf;

    if (W_ft < 14 || H_ft < 14) {
        if (typeof showToast === 'function') showToast('Plot too small for AI room partitioning', 'error');
        return;
    }

    const doorS = 3 * ppf;
    const clamp = (val, min, max) => Math.max(min, Math.min(max, val));
    const b = (ft) => ft * ppf;

    let layoutType = document.getElementById('ai-layout-type')?.value || '2bhk_vastu';
    if (layoutType === 'auto') {
        if (W_ft < 26 || H_ft < 34) layoutType = '1bhk';
        else if (W_ft >= 38 && H_ft >= 46) layoutType = '3bhk';
        else layoutType = '2bhk_vastu';
    }

    // Helper: add interior wall with optional centered or offset door gap
    const addCut = (isVertical, start, end, pos, gapType = null, gapDist = null, gapSize = doorS, gapSubType = 'room') => {
        const span = end - start;
        if (span < 1 * ppf) return;
        const x1 = isVertical ? pos : start;
        const y1 = isVertical ? start : pos;
        const x2 = isVertical ? pos : end;
        const y2 = isVertical ? end : pos;

        if (gapType && gapDist !== null && span > gapSize + 0.8 * ppf) {
            const safeDist = clamp(gapDist, gapSize / 2 + 0.4 * ppf, span - gapSize / 2 - 0.4 * ppf);
            const gx = isVertical ? pos : start + safeDist;
            const gy = isVertical ? start + safeDist : pos;

            if (safeDist - gapSize / 2 > 0.3 * ppf) {
                state.partitions.push({
                    x1, y1,
                    x2: isVertical ? pos : gx - gapSize / 2,
                    y2: isVertical ? gy - gapSize / 2 : pos,
                    type: 'wall', thickness: 'thin',
                    thicknessInches: 4.5, heightFt: 11.0, baseElevationFt: 0.0,
                    classification: 'interior'
                });
            }
            state.partitions.push({
                x1: isVertical ? pos : gx - gapSize / 2,
                y1: isVertical ? gy - gapSize / 2 : pos,
                x2: isVertical ? pos : gx + gapSize / 2,
                y2: isVertical ? gy + gapSize / 2 : pos,
                type: gapType, subType: gapSubType, thickness: 'thin',
                thicknessInches: 4.5, heightFt: 11.0, baseElevationFt: 0.0,
                classification: 'interior'
            });
            const rem = span - (safeDist + gapSize / 2);
            if (rem > 0.3 * ppf) {
                state.partitions.push({
                    x1: isVertical ? pos : gx + gapSize / 2,
                    y1: isVertical ? gy + gapSize / 2 : pos,
                    x2, y2,
                    type: 'wall', thickness: 'thin',
                    thicknessInches: 4.5, heightFt: 11.0, baseElevationFt: 0.0,
                    classification: 'interior'
                });
            }
        } else {
            state.partitions.push({
                x1, y1, x2, y2, type: 'wall', thickness: 'thin',
                thicknessInches: 4.5, heightFt: 11.0, baseElevationFt: 0.0,
                classification: 'interior'
            });
        }
    };

    const addRoom = (type, rx, ry) => {
        state.rooms.push({ type, x: rx, y: ry, vastuInfo: evaluateVastu(type, rx, ry) });
    };

    // Place Main Entrance Door & Exterior Windows on outerWalls
    const addOuterOpening = (side, tCenter, spanFt, type, subType) => {
        const edgeIdx = side === 'front' ? 0 : (side === 'right' ? 1 : (side === 'back' ? 2 : 3));
        const target = state.outerWalls.find(w => {
            if (!w || w.type === 'door' || w.type === 'window') return false;
            const mx = (w.x1 + w.x2) / 2;
            const my = (w.y1 + w.y2) / 2;
            if (edgeIdx === 0) return Math.abs(my - maxY) < 2;
            if (edgeIdx === 1) return Math.abs(mx - maxX) < 2;
            if (edgeIdx === 2) return Math.abs(my - minY) < 2;
            return Math.abs(mx - minX) < 2;
        });
        if (!target) return;
        const wLen = Math.hypot(target.x2 - target.x1, target.y2 - target.y1);
        const spanPx = spanFt * ppf;
        if (wLen < spanPx + 1.5 * ppf) return;
        const px = target.x1 + (target.x2 - target.x1) * tCenter;
        const py = target.y1 + (target.y2 - target.y1) * tCenter;
        if (typeof insertOpening === 'function') {
            insertOpening(target, px, py, type, spanPx, subType);
        }
    };

    const doorSide = state.door || 'front';
    addOuterOpening(doorSide, 0.5, 4.0, 'door', 'main');
    if (doorSide !== 'back') addOuterOpening('back', 0.25, 4.0, 'window', 'standard');
    if (doorSide !== 'back') addOuterOpening('back', 0.75, 4.0, 'window', 'standard');
    if (doorSide !== 'left') addOuterOpening('left', 0.5, 4.0, 'window', 'standard');
    if (doorSide !== 'right') addOuterOpening('right', 0.5, 4.0, 'window', 'standard');

    // Proportional Vastu-Compliant Room Dimensions (N = minY, S = maxY, W = minX, E = maxX)
    const swBedW = clamp(W_ft * 0.42, 9.5, 14);
    const swBedL = clamp(H_ft * 0.34, 9.5, 14);
    const kitW = clamp(W_ft * 0.34, 7.5, 11.5);
    const kitL = clamp(H_ft * 0.26, 7.5, 11);
    const bathW = clamp(W_ft * 0.24, 5, 7.5);
    const bathL = clamp(H_ft * 0.16, 4.5, 6.5);
    const poojaW = clamp(W_ft * 0.22, 4.5, 6.5);
    const poojaL = clamp(H_ft * 0.14, 4.5, 6);

    if (layoutType === '1bhk') {
        // SW: Master Bedroom | SE: Kitchen | W: Bathroom | NE: Pooja | N/Center: Living Room
        const ySouthTop = maxY - b(swBedL);
        const xSwRight = minX + b(swBedW);
        const xKitLeft = maxX - b(kitW);
        const yKitTop = maxY - b(kitL);

        // Master Bedroom (SW) with door opening East into Hall
        addCut(false, minX, xSwRight, ySouthTop);
        addCut(true, ySouthTop, maxY, xSwRight, 'door', b(swBedL * 0.4));

        // Bathroom (W, just North of Master Bedroom) with door opening East
        const yBathTop = ySouthTop - b(bathL);
        addCut(false, minX, minX + b(bathW), yBathTop);
        addCut(true, yBathTop, ySouthTop, minX + b(bathW), 'door', b(bathL * 0.5));

        // Kitchen (SE) with door opening West into Hall + Linear Countertop
        addCut(false, xKitLeft, maxX, yKitTop);
        addCut(true, yKitTop, maxY, xKitLeft, 'door', b(kitL * 0.4));
        state.assets.push({ x1: xKitLeft + b(0.5), y1: maxY - b(2.2), x2: maxX - b(0.5), y2: maxY - b(2.2), type: 'asset_slab' });

        // Pooja Room (NE)
        const xPoojaLeft = maxX - b(poojaW);
        const yPoojaBot = minY + b(poojaL);
        addCut(false, xPoojaLeft, maxX, yPoojaBot, 'door', b(poojaW * 0.5));
        addCut(true, minY, yPoojaBot, xPoojaLeft);

        addRoom('Master Bedroom', minX + b(swBedW / 2), maxY - b(swBedL / 2));
        addRoom('Bathroom', minX + b(bathW / 2), ySouthTop - b(bathL / 2));
        addRoom('Kitchen', maxX - b(kitW / 2), maxY - b(kitL / 2));
        addRoom('Pooja Room', maxX - b(poojaW / 2), minY + b(poojaL / 2));
        addRoom('Living Room', minX + W * 0.5, minY + H * 0.32);

    } else if (layoutType === '2bhk_vastu') {
        // SW: Master Bedroom | SE: Kitchen | W: Bathroom | NW: Bedroom 2 | NE: Pooja | Center/N: Living Room
        const ySouthTop = maxY - b(swBedL);
        const xSwRight = minX + b(swBedW);
        const xKitLeft = maxX - b(kitW);
        const yKitTop = maxY - b(kitL);

        const nwBedW = clamp(W_ft * 0.38, 9, 13);
        const nwBedL = clamp(H_ft * 0.28, 9, 12);
        const yNwBot = minY + b(nwBedL);
        const xNwRight = minX + b(nwBedW);

        // Master Bedroom (SW)
        addCut(false, minX, xSwRight, ySouthTop);
        addCut(true, ySouthTop, maxY, xSwRight, 'door', b(swBedL * 0.35));

        // Kitchen (SE) + Linear Countertop
        addCut(false, xKitLeft, maxX, yKitTop);
        addCut(true, yKitTop, maxY, xKitLeft, 'door', b(kitL * 0.35));
        state.assets.push({ x1: xKitLeft + b(0.5), y1: maxY - b(2.2), x2: maxX - b(0.5), y2: maxY - b(2.2), type: 'asset_slab' });

        // Bedroom 2 (NW)
        addCut(false, minX, xNwRight, yNwBot, 'door', b(nwBedW * 0.72));
        addCut(true, minY, yNwBot, xNwRight);

        // Bathroom (W, between NW Bedroom and SW Master Bedroom)
        const yBathBot = Math.min(ySouthTop, yNwBot + b(bathL));
        if (ySouthTop - yNwBot >= 4 * ppf) {
            addCut(false, minX, minX + b(bathW), ySouthTop - (ySouthTop - yNwBot) * 0.5);
            addCut(true, yNwBot, ySouthTop, minX + b(bathW), 'door', (ySouthTop - yNwBot) * 0.5);
            addRoom('Bathroom', minX + b(bathW / 2), (yNwBot + ySouthTop) / 2);
        } else {
            addRoom('Bathroom', minX + b(bathW / 2), yNwBot + b(2));
        }

        // Pooja Room (NE)
        const xPoojaLeft = maxX - b(poojaW);
        const yPoojaBot = minY + b(poojaL);
        addCut(false, xPoojaLeft, maxX, yPoojaBot, 'door', b(poojaW * 0.5));
        addCut(true, minY, yPoojaBot, xPoojaLeft);

        addRoom('Master Bedroom', minX + b(swBedW / 2), maxY - b(swBedL / 2));
        addRoom('Bedroom', minX + b(nwBedW / 2), minY + b(nwBedL / 2));
        addRoom('Kitchen', maxX - b(kitW / 2), maxY - b(kitL / 2));
        addRoom('Pooja Room', maxX - b(poojaW / 2), minY + b(poojaL / 2));
        addRoom('Living Room', minX + W * 0.55, minY + H * 0.38);

    } else { // 3bhk
        const ySouthTop = maxY - b(swBedL);
        const xSwRight = minX + b(swBedW);
        const xKitLeft = maxX - b(kitW);
        const yKitTop = maxY - b(kitL);

        const nwBedW = clamp(W_ft * 0.36, 9, 13);
        const nwBedL = clamp(H_ft * 0.28, 9, 12);
        const yNwBot = minY + b(nwBedL);
        const xNwRight = minX + b(nwBedW);

        // Master Bedroom (SW)
        addCut(false, minX, xSwRight, ySouthTop);
        addCut(true, ySouthTop, maxY, xSwRight, 'door', b(swBedL * 0.35));

        // 3rd Bedroom (S / Center-South between SW Master & SE Kitchen)
        if (xKitLeft - xSwRight >= 8 * ppf) {
            addCut(false, xSwRight, xKitLeft, ySouthTop, 'door', (xKitLeft - xSwRight) * 0.5);
            addRoom('Bedroom', (xSwRight + xKitLeft) / 2, maxY - b(swBedL / 2));
        }

        // Kitchen (SE) + Linear Countertop
        addCut(false, xKitLeft, maxX, yKitTop);
        addCut(true, yKitTop, maxY, xKitLeft, 'door', b(kitL * 0.35));
        state.assets.push({ x1: xKitLeft + b(0.5), y1: maxY - b(2.2), x2: maxX - b(0.5), y2: maxY - b(2.2), type: 'asset_slab' });

        // Bedroom 2 (NW)
        addCut(false, minX, xNwRight, yNwBot, 'door', b(nwBedW * 0.72));
        addCut(true, minY, yNwBot, xNwRight);

        // Bathroom (W, between NW & SW)
        if (ySouthTop - yNwBot >= 4 * ppf) {
            addCut(true, yNwBot, ySouthTop, minX + b(bathW), 'door', (ySouthTop - yNwBot) * 0.5);
            addRoom('Bathroom', minX + b(bathW / 2), (yNwBot + ySouthTop) / 2);
        }

        // Pooja Room (NE)
        const xPoojaLeft = maxX - b(poojaW);
        const yPoojaBot = minY + b(poojaL);
        addCut(false, xPoojaLeft, maxX, yPoojaBot, 'door', b(poojaW * 0.5));
        addCut(true, minY, yPoojaBot, xPoojaLeft);

        addRoom('Master Bedroom', minX + b(swBedW / 2), maxY - b(swBedL / 2));
        addRoom('Bedroom', minX + b(nwBedW / 2), minY + b(nwBedL / 2));
        addRoom('Kitchen', maxX - b(kitW / 2), maxY - b(kitL / 2));
        addRoom('Pooja Room', maxX - b(poojaW / 2), minY + b(poojaL / 2));
        addRoom('Living Room', minX + W * 0.55, minY + H * 0.38);
    }

    updateVastuList();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') showToast(`AI generated Vastu-compliant ${layoutType.toUpperCase().replace('_', ' ')} plan!`, 'success');
}

// Global Exports
window.VASTU_ZONES_DATA = VASTU_ZONES_DATA;
window.showVastuZoneDetails = showVastuZoneDetails;
window.closeVastuZonePopup = closeVastuZonePopup;
window.evaluateVastu = evaluateVastu;
window.updateVastuList = updateVastuList;
window.removeRoom = removeRoom;
window.generateAILayout = generateAILayout;
