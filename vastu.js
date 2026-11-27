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
        let badge = r.vastuInfo.color === 'green' ? 'bg-green-100 text-green-800' :
            (r.vastuInfo.color === 'red' ? 'bg-red-100 text-red-800' :
                (r.vastuInfo.color === 'blue' ? 'bg-blue-100 text-blue-800' : 'bg-yellow-100 text-yellow-800'));
        return `<li class="flex flex-col p-2 border-b border-gray-100 bg-white rounded shadow-sm relative pr-6">
            <span class="font-bold text-gray-700 text-sm mb-1">${r.type}</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full font-medium inline-block w-fit ${badge}">${r.vastuInfo.text}</span>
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
    const p = state.boundaryPolygon;
    if (!p || p.length < 3) {
        console.warn('Cannot generate AI layout: boundary polygon not ready');
        if (typeof showToast === 'function') showToast('Please define plot boundary first', 'error');
        return;
    }
    const minX = Math.min(...p.map(pt => pt.x));
    const maxX = Math.max(...p.map(pt => pt.x));
    const minY = Math.min(...p.map(pt => pt.y));
    const maxY = Math.max(...p.map(pt => pt.y));
    const W = maxX - minX;
    const H = maxY - minY;
    const W_ft = W / ppf;
    const H_ft = H / ppf;

    const doorS = 3 * ppf;
    const mainDoorS = 4 * ppf;
    const winS = 4 * ppf;
    const b = (ft) => ft * ppf;
    const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

    const layoutType = document.getElementById('ai-layout-type')?.value || '2bhk_vastu';

    const addCut = (isVertical, start, end, pos, gapType = null, gapDist = null, gapSize = doorS, gapSubType = 'room') => {
        let x1 = isVertical ? pos : start;
        let y1 = isVertical ? start : pos;
        let x2 = isVertical ? pos : end;
        let y2 = isVertical ? end : pos;

        if (gapType && gapDist !== null) {
            let gx = isVertical ? pos : start + gapDist;
            let gy = isVertical ? start + gapDist : pos;

            if (gapDist - gapSize / 2 > 0.5 * ppf) {
                state.partitions.push({
                    x1: x1, y1: y1,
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
            let rem = (end - start) - (gapDist + gapSize / 2);
            if (rem > 0.5 * ppf) {
                state.partitions.push({
                    x1: isVertical ? pos : gx + gapSize / 2,
                    y1: isVertical ? gy + gapSize / 2 : pos,
                    x2: x2, y2: y2,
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

    // Preserve exact outer walls from plot boundary instead of destroying custom geometry
    state.outerWalls = getCleanOuterWalls();

    // Place Main Entrance Door and Windows along suitable outer walls
    let bed_l = clamp(rand(10, 13), 9, H_ft * 0.42);
    let bed_w = clamp(rand(10, 13), 9, W_ft * 0.42);
    let bath_w = clamp(rand(5, 7), 4.5, W_ft * 0.22);
    let kit_l = clamp(rand(8, 11), 7, H_ft * 0.32);
    let kit_w = clamp(rand(8, 10), 7, W_ft * 0.35);

    if (layoutType === '1bhk') {
        let y_cut = minY + b(bed_l);
        addCut(false, minX, maxX, y_cut, 'door', b(bed_w) - b(2));
        addCut(true, minY, y_cut, minX + b(bed_w), 'door', b(bed_l / 2));

        let x_kit = maxX - b(kit_w);
        let y_kit = y_cut + b(kit_l);
        addCut(false, x_kit, maxX, y_kit, 'door', b(kit_w / 2));
        addCut(true, y_cut, y_kit, x_kit);

        addRoom('Master Bedroom', minX + b(bed_w / 2), minY + b(bed_l / 2));
        addRoom('Bathroom', minX + b(bed_w) + b(bath_w / 2), minY + b(bed_l / 2));
        addRoom('Kitchen', maxX - b(kit_w / 2), y_cut + b(kit_l / 2));
        addRoom('Living Room', minX + b(W_ft / 3), y_cut + b((H_ft - bed_l) / 2));
        addRoom('Pooja Room', maxX - b(3), minY + b(3));
        state.assets.push({ x1: x_kit + b(1), y1: y_cut + b(1), x2: maxX - b(1), y2: y_cut + b(1), type: 'asset_slab' });
    } else if (layoutType === '2bhk_vastu' || layoutType === 'auto') {
        let y_cut = minY + b(bed_l);
        addCut(false, minX, maxX, y_cut, 'door', b(3));
        let x_cut1 = minX + b(bed_w);
        addCut(true, minY, y_cut, x_cut1, 'door', b(3));
        let x_cut2 = x_cut1 + b(bath_w);
        addCut(true, minY, y_cut, x_cut2, 'door', b(3));

        let y_kit = maxY - b(kit_l);
        let x_kit = maxX - b(kit_w);
        addCut(false, x_kit, maxX, y_kit, 'door', b(kit_w / 2));
        addCut(true, y_kit, maxY, x_kit);

        addRoom('Master Bedroom', minX + b(bed_w / 2), minY + b(bed_l / 2));
        addRoom('Bathroom', x_cut1 + b(bath_w / 2), minY + b(bed_l / 2));
        addRoom('Bedroom', x_cut2 + b((W_ft - bed_w - bath_w) / 2), minY + b(bed_l / 2));
        addRoom('Kitchen', maxX - b(kit_w / 2), maxY - b(kit_l / 2));
        addRoom('Living Room', minX + b(bed_w / 2), y_cut + b((H_ft - bed_l) / 2));
        addRoom('Pooja Room', maxX - b(3), minY + b(3));
        state.assets.push({ x1: x_kit + b(0.5), y1: y_kit + b(1), x2: maxX - b(0.5), y2: y_kit + b(1), type: 'asset_slab' });
    } else if (layoutType === '3bhk') {
        let y_cut1 = minY + b(bed_l);
        addCut(false, minX, maxX, y_cut1, 'door', b(W_ft / 2));
        addCut(true, minY, y_cut1, minX + b(bed_w), 'door', b(3));
        addCut(true, minY, y_cut1, minX + b(bed_w) + b(bath_w), 'door', b(3));

        let y_cut2 = maxY - b(bed_l);
        addCut(false, minX, maxX, y_cut2, 'door', b(W_ft / 2));
        addCut(true, y_cut2, maxY, minX + b(bed_w), 'door', b(3));

        let x_kit = maxX - b(kit_w);
        addCut(true, y_cut1, y_cut2, x_kit, 'door', b(3));

        addRoom('Master Bedroom', minX + b(bed_w / 2), minY + b(bed_l / 2));
        addRoom('Bathroom', minX + b(bed_w) + b(bath_w / 2), minY + b(bed_l / 2));
        addRoom('Bedroom', maxX - b(bed_w / 2), minY + b(bed_l / 2));
        addRoom('Bedroom', minX + b(bed_w / 2), maxY - b(bed_l / 2));
        addRoom('Kitchen', maxX - b(kit_w / 2), y_cut1 + b((y_cut2 - y_cut1) / 2));
        addRoom('Living Room', minX + b(W_ft / 2), y_cut1 + b((y_cut2 - y_cut1) / 2));
        addRoom('Pooja Room', maxX - b(3), minY + b(3));
    }

    updateVastuList();
    if (typeof triggerActiveRenderers === 'function') triggerActiveRenderers();
    else if (typeof draw2D === 'function') draw2D();
    if (typeof showToast === 'function') showToast(`AI generated functional ${layoutType.toUpperCase().replace('_', ' ')} plan!`, 'success');
}

// Global Exports
window.VASTU_ZONES_DATA = VASTU_ZONES_DATA;
window.showVastuZoneDetails = showVastuZoneDetails;
window.closeVastuZonePopup = closeVastuZonePopup;
window.evaluateVastu = evaluateVastu;
window.updateVastuList = updateVastuList;
window.removeRoom = removeRoom;
window.generateAILayout = generateAILayout;
