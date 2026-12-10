/**
 * ============================================================================
 * assetCatalog.js - Scalable 3D Asset Library Manifest & Registry
 * Integrates 104 Kenney Furniture Kit GLB Models (CC0 1.0 Universal) +
 * Vastu Arc Structural, Door, Window & MEP tools.
 * ============================================================================
 */

(function () {
    const FT_TO_M = 0.3048;

    function item(id, name, category, subcategory, drawMode, widthFt, depthFt, heightFt, icon, shape = 'cabinet', extra = {}) {
        return {
            id,
            name,
            category,
            subcategory,
            drawMode,
            shape,
            widthFt,
            depthFt,
            heightFt,
            width: +(widthFt * FT_TO_M).toFixed(2),
            depth: +(depthFt * FT_TO_M).toFixed(2),
            height: +(heightFt * FT_TO_M).toFixed(2),
            unit: 'meters',
            icon,
            modelPath: extra.modelPath || null,
            thumbnail: extra.thumbnail || null,
            license: extra.license || 'Vastu Arc Procedural PBR',
            source: extra.source || 'Vastu Arc Built-in High-Detail Engine',
            subType: extra.subType || null,
            mountYFt: extra.mountYFt !== undefined ? extra.mountYFt : 0,
            ceilingMount: !!extra.ceilingMount,
            colorHex: extra.colorHex || '#78350f',
            accentHex: extra.accentHex || '#fef3c7'
        };
    }

    function kenney(file, name, category, subcategory, folder, drawMode, wFt, dFt, hFt, icon, shape, extra = {}) {
        return item(
            `kenney_${file}`,
            name,
            category,
            subcategory,
            drawMode,
            wFt,
            dFt,
            hFt,
            icon,
            shape,
            {
                ...extra,
                modelPath: `assets/models/kenney/${folder}/${file}.glb`,
                thumbnail: `assets/thumbnails/kenney/${file}_SE.png`,
                license: 'CC0 1.0 Universal',
                source: 'Kenney Furniture Kit'
            }
        );
    }

    const VASTU_ASSET_LIBRARY = [
        // ====================================================================
        // A. FURNITURE — KENNEY GLB PACK (51 Models)
        // ====================================================================
        // Beds & Bedroom (10)
        kenney('bedDouble', 'Double Bed (GLB)', 'Furniture', 'Beds', 'furniture', 'furn_bed', 5.5, 6.5, 3.0, 'fa-bed', 'bed', { subType: 'double' }),
        kenney('bedSingle', 'Single Bed (GLB)', 'Furniture', 'Beds', 'furniture', 'furn_bed', 3.5, 6.5, 3.0, 'fa-bed', 'bed', { subType: 'single' }),
        kenney('bedBunk', 'Kids Bunk Bed (GLB)', 'Furniture', 'Beds', 'furniture', 'furn_kids_bunk_bed', 6.5, 3.3, 5.5, 'fa-bed', 'bunk_bed'),
        kenney('cabinetBed', 'Bedside Cabinet (GLB)', 'Furniture', 'Side Tables', 'furniture', 'furn_bedside_table', 1.8, 1.5, 1.8, 'fa-table-cells-large', 'cabinet'),
        kenney('cabinetBedDrawer', 'Bedside Drawer Cabinet (GLB)', 'Furniture', 'Side Tables', 'furniture', 'furn_bedside_table', 1.8, 1.5, 1.8, 'fa-inbox', 'cabinet'),
        kenney('cabinetBedDrawerTable', 'Bedside Drawer Table (GLB)', 'Furniture', 'Side Tables', 'furniture', 'furn_bedside_table', 1.8, 1.5, 1.8, 'fa-table', 'cabinet'),
        kenney('sideTable', 'Side Table (GLB)', 'Furniture', 'Side Tables', 'furniture', 'furn_side_table', 1.8, 1.8, 1.8, 'fa-square', 'table'),
        kenney('sideTableDrawers', 'Side Table w/ Drawers (GLB)', 'Furniture', 'Side Tables', 'furniture', 'furn_side_table', 1.8, 1.8, 2.0, 'fa-inbox', 'cabinet'),
        kenney('coatRack', 'Wall Coat Rack (GLB)', 'Furniture', 'Wardrobes', 'furniture', 'furn_shoe_rack', 2.5, 0.8, 1.0, 'fa-shirt', 'cabinet', { mountYFt: 5.0 }),
        kenney('coatRackStanding', 'Standing Coat Rack (GLB)', 'Furniture', 'Wardrobes', 'furniture', 'furn_shoe_rack', 1.8, 1.8, 5.8, 'fa-shirt', 'cabinet'),

        // Living & Seating (20)
        kenney('loungeSofa', 'Lounge Sofa 3-Seater (GLB)', 'Furniture', 'Sofas', 'furniture', 'furn_sofa', 6.5, 2.8, 2.8, 'fa-couch', 'sofa', { subType: '3_seater' }),
        kenney('loungeSofaLong', 'Long Lounge Sofa (GLB)', 'Furniture', 'Sofas', 'furniture', 'furn_sofa', 8.0, 2.8, 2.8, 'fa-couch', 'sofa', { subType: '3_seater' }),
        kenney('loungeSofaCorner', 'Corner Sectional Sofa (GLB)', 'Furniture', 'Sofas', 'furniture', 'furn_sofa', 8.0, 5.5, 2.8, 'fa-couch', 'sofa', { subType: 'l_shape' }),
        kenney('loungeSofaOttoman', 'Sofa Ottoman (GLB)', 'Furniture', 'Sofas', 'furniture', 'furn_ottoman', 2.5, 2.2, 1.5, 'fa-couch', 'stool'),
        kenney('loungeDesignSofa', 'Designer Modern Sofa (GLB)', 'Furniture', 'Sofas', 'furniture', 'furn_sofa', 6.5, 2.8, 2.8, 'fa-couch', 'sofa', { subType: '3_seater' }),
        kenney('loungeDesignSofaCorner', 'Designer Corner Sofa (GLB)', 'Furniture', 'Sofas', 'furniture', 'furn_sofa', 8.0, 5.5, 2.8, 'fa-couch', 'sofa', { subType: 'l_shape' }),
        kenney('loungeChair', 'Lounge Chair (GLB)', 'Furniture', 'Armchairs', 'furniture', 'furn_lounge_chair', 2.8, 2.8, 2.8, 'fa-chair', 'chair'),
        kenney('loungeChairRelax', 'Recliner Lounge Chair (GLB)', 'Furniture', 'Armchairs', 'furniture', 'furn_recliner_chair', 2.8, 3.2, 3.0, 'fa-chair', 'chair'),
        kenney('loungeDesignChair', 'Designer Armchair (GLB)', 'Furniture', 'Armchairs', 'furniture', 'furn_armchair', 2.6, 2.6, 2.8, 'fa-chair', 'chair'),
        kenney('chair', 'Wooden Dining Chair (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_accent_chair', 1.8, 1.8, 2.8, 'fa-chair', 'chair'),
        kenney('chairCushion', 'Cushioned Chair (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_accent_chair', 1.8, 1.8, 2.8, 'fa-chair', 'chair'),
        kenney('chairDesk', 'Office Desk Chair (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_office_chair', 2.0, 2.0, 3.4, 'fa-chair', 'chair'),
        kenney('chairModernCushion', 'Modern Cushion Chair (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_accent_chair', 2.0, 2.0, 2.8, 'fa-chair', 'chair'),
        kenney('chairModernFrameCushion', 'Modern Frame Chair (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_accent_chair', 2.0, 2.0, 2.8, 'fa-chair', 'chair'),
        kenney('chairRounded', 'Rounded Accent Chair (GLB)', 'Furniture', 'Armchairs', 'furniture', 'furn_accent_chair', 2.2, 2.2, 2.8, 'fa-chair', 'chair'),
        kenney('bench', 'Wooden Bench (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_bench', 4.5, 1.6, 1.6, 'fa-chair', 'table'),
        kenney('benchCushion', 'Cushioned Bench (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_bench', 4.5, 1.6, 1.7, 'fa-chair', 'table'),
        kenney('benchCushionLow', 'Low Entry Bench (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_storage_bench', 4.5, 1.6, 1.4, 'fa-chair', 'table'),
        kenney('stoolBar', 'Round Bar Stool (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_bar_stool', 1.5, 1.5, 2.6, 'fa-circle', 'stool'),
        kenney('stoolBarSquare', 'Square Bar Stool (GLB)', 'Furniture', 'Dining Chairs', 'furniture', 'furn_bar_stool', 1.5, 1.5, 2.6, 'fa-square', 'stool'),

        // Tables & Desks (12)
        kenney('table', 'Dining Table (GLB)', 'Furniture', 'Dining Tables', 'furniture', 'furn_dining', 6.0, 3.2, 2.5, 'fa-utensils', 'table', { subType: '6_seater' }),
        kenney('tableCloth', 'Dining Table w/ Cloth (GLB)', 'Furniture', 'Dining Tables', 'furniture', 'furn_dining', 6.0, 3.2, 2.5, 'fa-utensils', 'table', { subType: '6_seater' }),
        kenney('tableCross', 'Cross-Leg Dining Table (GLB)', 'Furniture', 'Dining Tables', 'furniture', 'furn_dining', 6.0, 3.2, 2.5, 'fa-utensils', 'table', { subType: '6_seater' }),
        kenney('tableCrossCloth', 'Cross-Leg Table w/ Cloth (GLB)', 'Furniture', 'Dining Tables', 'furniture', 'furn_dining', 6.0, 3.2, 2.5, 'fa-utensils', 'table', { subType: '6_seater' }),
        kenney('tableGlass', 'Glass Dining Table (GLB)', 'Furniture', 'Dining Tables', 'furniture', 'furn_dining', 5.5, 3.2, 2.5, 'fa-utensils', 'table', { subType: '4_seater' }),
        kenney('tableRound', 'Round Dining Table (GLB)', 'Furniture', 'Dining Tables', 'furniture', 'furn_dining', 4.2, 4.2, 2.5, 'fa-utensils', 'table', { subType: 'round' }),
        kenney('tableCoffee', 'Wooden Coffee Table (GLB)', 'Furniture', 'Coffee Tables', 'furniture', 'furn_coffee_table', 4.0, 2.2, 1.5, 'fa-mug-hot', 'table'),
        kenney('tableCoffeeGlass', 'Glass Coffee Table (GLB)', 'Furniture', 'Coffee Tables', 'furniture', 'furn_coffee_table', 4.0, 2.2, 1.5, 'fa-mug-hot', 'table'),
        kenney('tableCoffeeGlassSquare', 'Square Glass Coffee Table (GLB)', 'Furniture', 'Coffee Tables', 'furniture', 'furn_center_table', 3.0, 3.0, 1.5, 'fa-table', 'table'),
        kenney('tableCoffeeSquare', 'Square Coffee Table (GLB)', 'Furniture', 'Coffee Tables', 'furniture', 'furn_center_table', 3.0, 3.0, 1.5, 'fa-table', 'table'),
        kenney('desk', 'Study / Office Desk (GLB)', 'Furniture', 'Study Tables', 'furniture', 'furn_study_table', 4.5, 2.2, 2.5, 'fa-desktop', 'table'),
        kenney('deskCorner', 'L-Shape Corner Desk (GLB)', 'Furniture', 'Study Tables', 'furniture', 'furn_office_desk', 5.0, 4.5, 2.5, 'fa-briefcase', 'table'),

        // Storage & Media (9)
        kenney('bookcaseClosed', 'Closed Bookcase (GLB)', 'Furniture', 'Bookshelves', 'furniture', 'furn_book_cabinet', 3.5, 1.3, 6.2, 'fa-book', 'cabinet'),
        kenney('bookcaseClosedDoors', 'Bookcase w/ Doors (GLB)', 'Furniture', 'Bookshelves', 'furniture', 'furn_book_cabinet', 3.5, 1.3, 6.2, 'fa-book-open', 'cabinet'),
        kenney('bookcaseClosedWide', 'Wide Bookcase (GLB)', 'Furniture', 'Bookshelves', 'furniture', 'furn_bookshelf', 5.0, 1.3, 6.2, 'fa-book', 'cabinet'),
        kenney('bookcaseOpen', 'Open Bookshelf (GLB)', 'Furniture', 'Bookshelves', 'furniture', 'furn_bookshelf', 3.5, 1.3, 6.2, 'fa-book', 'cabinet'),
        kenney('bookcaseOpenLow', 'Low Open Bookshelf (GLB)', 'Furniture', 'Bookshelves', 'furniture', 'furn_bookshelf', 3.5, 1.3, 3.2, 'fa-book', 'cabinet'),
        kenney('cabinetTelevision', 'TV Console Cabinet (GLB)', 'Furniture', 'TV Units', 'furniture', 'furn_tv_unit', 5.5, 1.5, 2.0, 'fa-tv', 'tv_unit'),
        kenney('cabinetTelevisionDoors', 'TV Cabinet w/ Doors (GLB)', 'Furniture', 'TV Units', 'furniture', 'furn_tv_cabinet', 5.5, 1.5, 2.2, 'fa-tv', 'tv_unit'),
        kenney('televisionModern', 'Modern Flatscreen TV (GLB)', 'Furniture', 'TV Units', 'furniture', 'furn_tv_unit', 4.5, 0.8, 2.8, 'fa-tv', 'tv_unit'),
        kenney('televisionVintage', 'Vintage Television (GLB)', 'Furniture', 'TV Units', 'furniture', 'furn_tv_unit', 2.5, 1.8, 2.2, 'fa-tv', 'tv_unit'),

        // ====================================================================
        // B. KITCHEN & LAUNDRY — KENNEY GLB PACK (25 Models)
        // ====================================================================
        kenney('kitchenBar', 'Kitchen Island / Bar (GLB)', 'Kitchen', 'Kitchen Islands', 'kitchen', 'furn_kitchen_island', 5.5, 2.5, 3.0, 'fa-kitchen-set', 'island'),
        kenney('kitchenBarEnd', 'Kitchen Bar End Module (GLB)', 'Kitchen', 'Kitchen Islands', 'kitchen', 'furn_breakfast_counter', 2.5, 2.5, 3.0, 'fa-kitchen-set', 'island'),
        kenney('kitchenCabinet', 'Kitchen Base Cabinet (GLB)', 'Kitchen', 'Kitchen Cabinets', 'kitchen', 'furn_kitchen_pantry', 2.5, 2.0, 2.9, 'fa-boxes-stacked', 'cabinet'),
        kenney('kitchenCabinetCornerInner', 'Kitchen Corner Inner (GLB)', 'Kitchen', 'Modular Units', 'kitchen', 'furn_kitchen_pantry', 2.5, 2.5, 2.9, 'fa-boxes-stacked', 'cabinet'),
        kenney('kitchenCabinetCornerRound', 'Kitchen Corner Round (GLB)', 'Kitchen', 'Modular Units', 'kitchen', 'furn_kitchen_pantry', 2.5, 2.5, 2.9, 'fa-boxes-stacked', 'cabinet'),
        kenney('kitchenCabinetDrawer', 'Kitchen Drawer Unit (GLB)', 'Kitchen', 'Kitchen Cabinets', 'kitchen', 'furn_kitchen_trolley', 2.5, 2.0, 2.9, 'fa-inbox', 'cabinet'),
        kenney('kitchenCabinetUpper', 'Upper Wall Cabinet (GLB)', 'Kitchen', 'Kitchen Cabinets', 'kitchen', 'furn_kitchen_pantry', 2.5, 1.2, 2.4, 'fa-boxes-stacked', 'cabinet', { mountYFt: 5.0 }),
        kenney('kitchenCabinetUpperCorner', 'Upper Corner Cabinet (GLB)', 'Kitchen', 'Modular Units', 'kitchen', 'furn_kitchen_pantry', 2.5, 2.5, 2.4, 'fa-boxes-stacked', 'cabinet', { mountYFt: 5.0 }),
        kenney('kitchenCabinetUpperDouble', 'Upper Double Cabinet (GLB)', 'Kitchen', 'Kitchen Cabinets', 'kitchen', 'furn_kitchen_pantry', 3.5, 1.2, 2.4, 'fa-boxes-stacked', 'cabinet', { mountYFt: 5.0 }),
        kenney('kitchenCabinetUpperLow', 'Upper Low Cabinet (GLB)', 'Kitchen', 'Modular Units', 'kitchen', 'furn_kitchen_pantry', 2.5, 1.2, 1.6, 'fa-boxes-stacked', 'cabinet', { mountYFt: 5.8 }),
        kenney('kitchenSink', 'Kitchen Sink Unit (GLB)', 'Kitchen', 'Sinks', 'kitchen', 'furn_kitchen_pantry', 3.0, 2.0, 3.0, 'fa-faucet-drip', 'cabinet'),
        kenney('kitchenStove', 'Gas Stove & Oven (GLB)', 'Kitchen', 'Ovens', 'kitchen', 'furn_kitchen_trolley', 2.5, 2.0, 3.0, 'fa-fire-burner', 'cabinet'),
        kenney('kitchenStoveElectric', 'Electric Range & Oven (GLB)', 'Kitchen', 'Ovens', 'kitchen', 'furn_kitchen_trolley', 2.5, 2.0, 3.0, 'fa-fire-burner', 'cabinet'),
        kenney('hoodLarge', 'Large Kitchen Chimney (GLB)', 'Kitchen', 'Chimneys', 'kitchen', 'furn_kitchen_trolley', 3.0, 1.8, 2.5, 'fa-wind', 'cabinet', { mountYFt: 5.5 }),
        kenney('hoodModern', 'Modern Chimney Hood (GLB)', 'Kitchen', 'Chimneys', 'kitchen', 'furn_kitchen_trolley', 2.8, 1.8, 2.5, 'fa-wind', 'cabinet', { mountYFt: 5.5 }),
        kenney('kitchenFridge', 'Refrigerator (GLB)', 'Kitchen', 'Refrigerators', 'kitchen', 'furn_kitchen_pantry', 2.8, 2.5, 6.0, 'fa-snowflake', 'cabinet'),
        kenney('kitchenFridgeBuiltIn', 'Built-In Fridge Unit (GLB)', 'Kitchen', 'Refrigerators', 'kitchen', 'furn_kitchen_pantry', 3.0, 2.5, 6.8, 'fa-snowflake', 'cabinet'),
        kenney('kitchenFridgeLarge', 'Double-Door Fridge (GLB)', 'Kitchen', 'Refrigerators', 'kitchen', 'furn_kitchen_pantry', 3.2, 2.6, 6.2, 'fa-snowflake', 'cabinet'),
        kenney('kitchenFridgeSmall', 'Mini Fridge (GLB)', 'Kitchen', 'Refrigerators', 'kitchen', 'furn_kitchen_trolley', 2.0, 2.0, 3.0, 'fa-snowflake', 'cabinet'),
        kenney('kitchenMicrowave', 'Microwave Oven (GLB)', 'Kitchen', 'Ovens', 'kitchen', 'furn_kitchen_trolley', 1.8, 1.3, 1.1, 'fa-square', 'cabinet', { mountYFt: 2.8 }),
        kenney('kitchenCoffeeMachine', 'Espresso Coffee Maker (GLB)', 'Kitchen', 'Modular Units', 'kitchen', 'furn_kitchen_trolley', 1.2, 1.2, 1.3, 'fa-mug-hot', 'cabinet', { mountYFt: 2.8 }),
        kenney('kitchenBlender', 'Kitchen Blender (GLB)', 'Kitchen', 'Modular Units', 'kitchen', 'furn_kitchen_trolley', 0.9, 0.9, 1.4, 'fa-blender', 'cabinet', { mountYFt: 2.8 }),
        kenney('washer', 'Washing Machine (GLB)', 'Kitchen', 'Modular Units', 'kitchen', 'furn_kitchen_trolley', 2.2, 2.2, 2.9, 'fa-shirt', 'cabinet'),
        kenney('dryer', 'Clothes Dryer (GLB)', 'Kitchen', 'Modular Units', 'kitchen', 'furn_kitchen_trolley', 2.2, 2.2, 2.9, 'fa-wind', 'cabinet'),
        kenney('washerDryerStacked', 'Stacked Washer & Dryer (GLB)', 'Kitchen', 'Modular Units', 'kitchen', 'furn_kitchen_pantry', 2.2, 2.2, 5.8, 'fa-boxes-stacked', 'cabinet'),

        // ====================================================================
        // C. BATHROOM — KENNEY GLB PACK (10 Models)
        // ====================================================================
        kenney('bathtub', 'Bathtub (GLB)', 'Bathroom', 'Bathtubs', 'bathroom', 'furn_bench', 5.5, 2.6, 2.0, 'fa-bath', 'cabinet'),
        kenney('shower', 'Square Shower Enclosure (GLB)', 'Bathroom', 'Showers', 'bathroom', 'furn_shower_box', 3.0, 3.0, 7.0, 'fa-shower', 'cabinet'),
        kenney('showerRound', 'Curved Corner Shower (GLB)', 'Bathroom', 'Showers', 'bathroom', 'furn_shower_box', 3.0, 3.0, 7.0, 'fa-shower', 'cabinet'),
        kenney('toilet', 'Western Toilet WC (GLB)', 'Bathroom', 'Toilets', 'bathroom', 'furn_bath_wc', 1.6, 2.4, 2.6, 'fa-toilet', 'cabinet'),
        kenney('toiletSquare', 'Square Modern WC (GLB)', 'Bathroom', 'Toilets', 'bathroom', 'furn_bath_wc', 1.6, 2.4, 2.6, 'fa-toilet', 'cabinet'),
        kenney('bathroomSink', 'Pedestal Washbasin (GLB)', 'Bathroom', 'Washbasins', 'bathroom', 'furn_bath_sink', 2.0, 1.6, 2.8, 'fa-sink', 'cabinet'),
        kenney('bathroomSinkSquare', 'Vanity Washbasin (GLB)', 'Bathroom', 'Washbasins', 'bathroom', 'furn_bath_sink', 2.4, 1.8, 2.8, 'fa-sink', 'cabinet'),
        kenney('bathroomCabinet', 'Bathroom Wall Cabinet (GLB)', 'Bathroom', 'Bathroom Cabinets', 'bathroom', 'furn_bath_sink', 2.0, 0.9, 2.5, 'fa-cabinet-filing', 'cabinet', { mountYFt: 4.2 }),
        kenney('bathroomCabinetDrawer', 'Bathroom Vanity Cabinet (GLB)', 'Bathroom', 'Bathroom Cabinets', 'bathroom', 'furn_bath_sink', 2.4, 1.6, 2.8, 'fa-inbox', 'cabinet'),
        kenney('bathroomMirror', 'Bathroom Mirror (GLB)', 'Bathroom', 'Bathroom Accessories', 'bathroom', 'furn_bath_sink', 2.2, 0.2, 2.8, 'fa-mirror', 'cabinet', { mountYFt: 4.0 }),

        // ====================================================================
        // D. LIGHTING — KENNEY GLB PACK (7 Models)
        // ====================================================================
        kenney('ceilingFan', 'Ceiling Fan (GLB)', 'Lighting', 'Ceiling Lights', 'lighting', 'furn_ceiling_fan_glb', 4.2, 4.2, 1.2, 'fa-fan', 'fan', { ceilingMount: true }),
        kenney('lampSquareCeiling', 'Square Ceiling Lamp (GLB)', 'Lighting', 'Ceiling Lights', 'lighting', 'furn_ceiling_lamp_glb', 1.8, 1.8, 0.5, 'fa-lightbulb', 'light', { ceilingMount: true }),
        kenney('lampRoundFloor', 'Round Floor Lamp (GLB)', 'Lighting', 'Floor Lamps', 'lighting', 'furn_floor_lamp', 1.4, 1.4, 5.5, 'fa-lightbulb', 'stool'),
        kenney('lampSquareFloor', 'Square Floor Lamp (GLB)', 'Lighting', 'Floor Lamps', 'lighting', 'furn_floor_lamp', 1.4, 1.4, 5.5, 'fa-lightbulb', 'stool'),
        kenney('lampRoundTable', 'Round Table Lamp (GLB)', 'Lighting', 'Table Lamps', 'lighting', 'furn_table_lamp', 1.0, 1.0, 1.6, 'fa-lightbulb', 'stool', { mountYFt: 1.8 }),
        kenney('lampSquareTable', 'Square Table Lamp (GLB)', 'Lighting', 'Table Lamps', 'lighting', 'furn_table_lamp', 1.0, 1.0, 1.6, 'fa-lightbulb', 'stool', { mountYFt: 1.8 }),
        kenney('lampWall', 'Wall Sconce Lamp (GLB)', 'Lighting', 'Wall Lights', 'lighting', 'furn_table_lamp', 0.9, 0.8, 1.2, 'fa-lightbulb', 'stool', { mountYFt: 5.5 }),

        // ====================================================================
        // E. DECORATION & LANDSCAPE — KENNEY GLB PACK (11 Models)
        // ====================================================================
        kenney('pottedPlant', 'Large Potted Plant (GLB)', 'Decoration & Landscape', 'Indoor Plants', 'decoration', 'furn_indoor_plant', 1.8, 1.8, 4.2, 'fa-seedling', 'plant'),
        kenney('plantSmall1', 'Small Desk Plant 1 (GLB)', 'Decoration & Landscape', 'Flower Pots', 'decoration', 'furn_indoor_plant', 1.0, 1.0, 1.5, 'fa-seedling', 'plant'),
        kenney('plantSmall2', 'Small Desk Plant 2 (GLB)', 'Decoration & Landscape', 'Flower Pots', 'decoration', 'furn_indoor_plant', 1.0, 1.0, 1.5, 'fa-seedling', 'plant'),
        kenney('plantSmall3', 'Small Desk Plant 3 (GLB)', 'Decoration & Landscape', 'Flower Pots', 'decoration', 'furn_indoor_plant', 1.0, 1.0, 1.5, 'fa-seedling', 'plant'),
        kenney('rugDoormat', 'Entry Doormat (GLB)', 'Decoration & Landscape', 'Rugs', 'decoration', 'furn_area_rug', 3.0, 2.0, 0.08, 'fa-rug', 'rug'),
        kenney('rugRectangle', 'Rectangular Area Rug (GLB)', 'Decoration & Landscape', 'Rugs', 'decoration', 'furn_area_rug', 7.0, 5.0, 0.08, 'fa-rug', 'rug'),
        kenney('rugRound', 'Round Area Rug (GLB)', 'Decoration & Landscape', 'Rugs', 'decoration', 'furn_area_rug', 5.5, 5.5, 0.08, 'fa-rug', 'rug'),
        kenney('rugRounded', 'Rounded Corner Rug (GLB)', 'Decoration & Landscape', 'Rugs', 'decoration', 'furn_area_rug', 6.5, 4.5, 0.08, 'fa-rug', 'rug'),
        kenney('rugSquare', 'Square Area Rug (GLB)', 'Decoration & Landscape', 'Rugs', 'decoration', 'furn_area_rug', 5.0, 5.0, 0.08, 'fa-rug', 'rug'),
        kenney('computerScreen', 'Desktop Monitor (GLB)', 'Decoration & Landscape', 'Decorative Objects', 'decoration', 'furn_computer_table', 2.0, 0.8, 1.6, 'fa-desktop', 'table', { mountYFt: 2.5 }),
        kenney('laptop', 'Laptop Computer (GLB)', 'Decoration & Landscape', 'Decorative Objects', 'decoration', 'furn_computer_table', 1.3, 1.0, 0.9, 'fa-laptop', 'table', { mountYFt: 2.5 }),

        // ====================================================================
        // F. VASTU ARC ARCHITECTURAL, DOORS, WINDOWS & MEP TOOLS
        // ====================================================================
        item('lib_col_quad', 'Rectangular RCC Column', 'Structure & Architecture', 'Columns', 'asset_pillar', 1.0, 2.0, 11.0, 'fa-monument', 'pillar', { colorHex: '#64748b', accentHex: '#e2e8f0' }),
        item('lib_stair_u', 'U-Shape Staircase', 'Structure & Architecture', 'Staircases', 'asset_stair', 6.5, 10.5, 11.75, 'fa-stairs', 'stair', { colorHex: '#a16207', accentHex: '#fef3c7' }),
        item('lib_balcony_glass', 'Glass & Steel Railing', 'Structure & Architecture', 'Railings', 'balcony_wall', 6.0, 0.4, 3.0, 'fa-bars-staggered', 'railing', { colorHex: '#0284c7', accentHex: '#e0f2fe' }),
        item('lib_partition_wall', 'Interior Partition Wall', 'Structure & Architecture', 'Partitions', 'wall', 8.0, 0.4, 11.0, 'fa-border-all', 'wall', { colorHex: '#475569', accentHex: '#f1f5f9' }),
        item('lib_jaali_cutout', 'Roof Jaali / OTS Screen', 'Structure & Architecture', 'Jaali Panels', 'asset_void', 4.0, 4.0, 0.75, 'fa-border-none', 'jaali', { colorHex: '#0d9488', accentHex: '#ccfbf1' }),
        item('lib_roof_extent', 'Editable Roof Slab Area', 'Structure & Architecture', 'Structural Elements', 'asset_roof', 10.0, 10.0, 0.75, 'fa-vector-square', 'roof', { colorHex: '#4f46e5', accentHex: '#e0e7ff' }),

        item('lib_door_single', 'Flush Wood Single Door', 'Doors & Windows', 'Single Doors', 'door', 3.0, 0.75, 7.7, 'fa-door-open', 'door', { subType: 'room', colorHex: '#92400e', accentHex: '#fef3c7' }),
        item('lib_door_double', 'Double Leaf Panel Door', 'Doors & Windows', 'Double Doors', 'door', 5.0, 0.75, 7.7, 'fa-door-open', 'door', { subType: 'double_panel', colorHex: '#78350f', accentHex: '#fef3c7' }),
        item('lib_door_sliding', 'Sliding Glass Patio Door', 'Doors & Windows', 'Sliding Doors', 'door', 6.0, 0.75, 7.7, 'fa-door-open', 'door', { subType: 'glass_sliding', colorHex: '#0284c7', accentHex: '#e0f2fe' }),
        item('lib_door_entrance', 'Teak Main Entrance Door', 'Doors & Windows', 'Main Entrance Doors', 'door', 4.5, 0.75, 7.7, 'fa-door-closed', 'door', { subType: 'entrance', colorHex: '#5c2e0e', accentHex: '#fef3c7' }),
        item('lib_door_french', 'French Glass & Wood Door', 'Doors & Windows', 'Glass Doors', 'door', 4.0, 0.75, 7.7, 'fa-door-open', 'door', { subType: 'french_glass', colorHex: '#854d0e', accentHex: '#e0f2fe' }),
        item('lib_win_casement', 'Wooden Casement Window', 'Doors & Windows', 'Wooden Windows', 'window', 4.0, 0.75, 4.6, 'fa-table-cells-large', 'window', { subType: 'casement', colorHex: '#1e293b', accentHex: '#e0f2fe' }),
        item('lib_win_sliding', 'Aluminium Sliding Window', 'Doors & Windows', 'Sliding Windows', 'window', 5.0, 0.75, 4.6, 'fa-table-cells-large', 'window', { subType: 'sliding_2', colorHex: '#334155', accentHex: '#e0f2fe' }),
        item('lib_win_washroom', 'Washroom Ventilator', 'Doors & Windows', 'Aluminium Windows', 'window', 2.0, 0.75, 2.4, 'fa-fan', 'window', { subType: 'washroom', colorHex: '#0284c7', accentHex: '#dbeafe' }),

        item('lib_kitchen_counter', 'Kitchen Countertop', 'Kitchen', 'Countertops', 'asset_slab', 8.0, 2.0, 2.8, 'fa-kitchen-set', 'slab', { colorHex: '#334155', accentHex: '#e2e8f0' }),
        item('lib_kitchen_sink_mep', 'Double Bowl Kitchen Sink (MEP)', 'Kitchen', 'Sinks', 'mep_kitchen_sink', 3.0, 1.8, 2.8, 'fa-faucet-drip', 'sink', { colorHex: '#0d9488', accentHex: '#ccfbf1' }),
        item('lib_bath_drain', 'Floor Drain Trap', 'Bathroom', 'Bathroom Accessories', 'mep_drain_trap', 0.6, 0.6, 0.1, 'fa-filter', 'drain', { colorHex: '#475569', accentHex: '#e2e8f0' }),
        item('lib_switchboard', 'Modular Switchboard', 'Lighting', 'Wall Lights', 'mep_switchboard', 0.8, 0.3, 4.0, 'fa-toggle-on', 'switch', { colorHex: '#ca8a04', accentHex: '#fef9c3' }),
        item('lib_mcb_box', 'MCB Distribution Panel', 'Lighting', 'Wall Lights', 'mep_mcb_box', 1.5, 0.4, 5.0, 'fa-bolt', 'panel', { colorHex: '#ea580c', accentHex: '#ffedd5' }),
        item('lib_prayer_unit', 'Pooja Mandir Unit', 'Decoration & Landscape', 'Decorative Objects', 'furn_prayer_unit', 3.0, 1.8, 5.5, 'fa-om', 'prayer', { colorHex: '#b45309', accentHex: '#fef3c7' }),
        item('lib_garden_swing', 'Garden / Terrace Swing', 'Decoration & Landscape', 'Outdoor Plants', 'furn_garden_swing', 5.0, 3.2, 6.0, 'fa-couch', 'swing', { colorHex: '#78350f', accentHex: '#fef3c7' })
    ];

    // ========================================================================
    // G. REALISTIC CARS — VINISH.DEV GLB PACK (12 Models, CC BY 4.0)
    // ========================================================================
    if (window.CAR_MODELS_CATALOG && typeof window.CAR_MODELS_CATALOG === 'object') {
        Object.values(window.CAR_MODELS_CATALOG).forEach(car => {
            VASTU_ASSET_LIBRARY.push(
                item(
                    car.id,
                    `${car.name} (GLB)`,
                    'Vehicles & Parking',
                    car.subcategory,
                    'furn_car',
                    car.widthFt,
                    car.depthFt,
                    car.heightFt,
                    'fa-car',
                    'car',
                    {
                        subType: car.slug,
                        modelPath: car.modelPath,
                        thumbnail: car.thumbnail,
                        license: 'CC BY 4.0',
                        source: 'Vinish.Dev Realistic Cars',
                        colorHex: car.colorHex,
                        accentHex: car.accentHex
                    }
                )
            );
        });
    }

    if (Array.isArray(window.VASTU_ASSET_LIBRARY_EXTRA)) {
        VASTU_ASSET_LIBRARY.push(...window.VASTU_ASSET_LIBRARY_EXTRA);
    }
    if (Array.isArray(window.VASTU_ASSET_LIBRARY_HOME_PACKS)) {
        VASTU_ASSET_LIBRARY.push(...window.VASTU_ASSET_LIBRARY_HOME_PACKS);
    }

    // ========================================================================
    // H. POLY HAVEN CC0 1K PBR FURNITURE PACK (44 Photorealistic Models)
    // ========================================================================
    const polyHavenPack = [
        ['dining-table', 'dining_table_1k.gltf', 'Poly Haven Dining Table', 'Kitchen', 'Dining Tables', 'furn_dining', 6.0, 3.2, 2.5, 'fa-utensils', 'table'],
        ['sofa-02', 'sofa_02_1k.gltf', 'Modern Fabric Sofa 02', 'Furniture', 'Sofas', 'furn_sofa', 7.0, 3.2, 2.8, 'fa-couch', 'sofa'],
        ['sofa-03', 'sofa_03_1k.gltf', 'Plush Living Sofa 03', 'Furniture', 'Sofas', 'furn_sofa', 7.2, 3.3, 2.9, 'fa-couch', 'sofa'],
        ['painted-wooden-sofa', 'painted_wooden_sofa_1k.gltf', 'Painted Wooden Sofa', 'Furniture', 'Sofas', 'furn_sofa', 6.5, 3.0, 2.8, 'fa-couch', 'sofa'],
        ['mid-century-lounge-chair', 'mid_century_lounge_chair_1k.gltf', 'Mid-Century Lounge Chair', 'Furniture', 'Armchairs', 'furn_sofa', 2.8, 2.9, 2.7, 'fa-chair', 'chair'],
        ['modern-arm-chair-01', 'modern_arm_chair_01_1k.gltf', 'Modern Upholstered Armchair', 'Furniture', 'Armchairs', 'furn_sofa', 2.8, 2.8, 2.8, 'fa-chair', 'chair'],
        ['gallinera-chair', 'gallinera_chair_1k.gltf', 'Gallinera Lounge Chair', 'Furniture', 'Armchairs', 'furn_sofa', 2.7, 2.7, 2.8, 'fa-chair', 'chair'],
        ['painted-wooden-chair-01', 'painted_wooden_chair_01_1k.gltf', 'Painted Wooden Chair 01', 'Furniture', 'Dining & Accent Chairs', 'furn_bench', 1.8, 1.9, 3.0, 'fa-chair', 'chair'],
        ['painted-wooden-chair-02', 'painted_wooden_chair_02_1k.gltf', 'Painted Wooden Chair 02', 'Furniture', 'Dining & Accent Chairs', 'furn_bench', 1.8, 1.9, 3.0, 'fa-chair', 'chair'],
        ['plastic-monobloc-chair-01', 'plastic_monobloc_chair_01_1k.gltf', 'Patio Monobloc Chair', 'Decoration & Landscape', 'Outdoor Plants', 'furn_bench', 2.0, 2.0, 2.8, 'fa-chair', 'chair'],
        ['modern-coffee-table-01', 'modern_coffee_table_01_1k.gltf', 'Modern Coffee Table 01', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 4.0, 2.2, 1.5, 'fa-table', 'table'],
        ['modern-coffee-table-02', 'modern_coffee_table_02_1k.gltf', 'Modern Coffee Table 02', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 3.8, 2.2, 1.5, 'fa-table', 'table'],
        ['gothic-coffee-table', 'gothic_coffee_table_1k.gltf', 'Carved Wood Coffee Table', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 4.0, 2.4, 1.6, 'fa-table', 'table'],
        ['industrial-coffee-table', 'industrial_coffee_table_1k.gltf', 'Industrial Coffee Table', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 4.0, 2.2, 1.5, 'fa-table', 'table'],
        ['gallinera-table', 'gallinera_table_1k.gltf', 'Gallinera Side Table', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 2.5, 2.5, 1.8, 'fa-table', 'table'],
        ['round-wooden-table-01', 'round_wooden_table_01_1k.gltf', 'Round Wooden Table 01', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 3.2, 3.2, 2.4, 'fa-table', 'table'],
        ['round-wooden-table-02', 'round_wooden_table_02_1k.gltf', 'Round Wooden Table 02', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 3.0, 3.0, 2.4, 'fa-table', 'table'],
        ['side-table-01', 'side_table_01_1k.gltf', 'Wooden Side Table 01', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 1.8, 1.8, 2.0, 'fa-table', 'table'],
        ['side-table-tall-01', 'side_table_tall_01_1k.gltf', 'Tall Accent Side Table', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 1.6, 1.6, 2.6, 'fa-table', 'table'],
        ['small-wooden-table-01', 'small_wooden_table_01_1k.gltf', 'Small Wooden Table', 'Furniture', 'Coffee & Side Tables', 'furn_coffee_table', 2.4, 1.8, 2.2, 'fa-table', 'table'],
        ['painted-wooden-table', 'painted_wooden_table_1k.gltf', 'Painted Wooden Table', 'Kitchen', 'Dining Tables', 'furn_dining', 5.0, 3.0, 2.5, 'fa-table', 'table'],
        ['wooden-table-02', 'wooden_table_02_1k.gltf', 'Solid Oak Table 02', 'Kitchen', 'Dining Tables', 'furn_dining', 5.5, 3.2, 2.5, 'fa-table', 'table'],
        ['wooden-picnic-table', 'wooden_picnic_table_1k.gltf', 'Outdoor Wooden Picnic Table', 'Decoration & Landscape', 'Outdoor Plants', 'furn_dining', 6.0, 4.8, 2.5, 'fa-table', 'table'],
        ['outdoor-table-chair-set-01', 'outdoor_table_chair_set_01_1k.gltf', 'Outdoor Bistro Table & Chairs', 'Decoration & Landscape', 'Outdoor Plants', 'furn_dining', 5.5, 5.5, 2.8, 'fa-chair', 'table'],
        ['metal-office-desk', 'metal_office_desk_1k.gltf', 'Metal & Wood Office Desk', 'Furniture', 'Study & Office Desks', 'furn_study_table', 4.8, 2.4, 2.5, 'fa-desktop', 'table'],
        ['vintage-day-bed', 'vintage_day_bed_1k.gltf', 'Vintage Upholstered Daybed', 'Furniture', 'Beds', 'furn_bed', 6.5, 3.5, 2.8, 'fa-bed', 'bed'],
        ['painted-wooden-nightstand', 'painted_wooden_nightstand_1k.gltf', 'Painted Wooden Nightstand', 'Furniture', 'Wardrobes & Dressers', 'furn_wardrobe', 1.8, 1.6, 2.0, 'fa-box', 'cabinet'],
        ['painted-wooden-cabinet', 'painted_wooden_cabinet_1k.gltf', 'Painted Wooden Cabinet', 'Furniture', 'Storage & Cabinets', 'furn_wardrobe', 3.2, 1.6, 4.5, 'fa-door-closed', 'cabinet'],
        ['painted-wooden-cabinet-02', 'painted_wooden_cabinet_02_1k.gltf', 'Painted Wooden Cabinet 02', 'Furniture', 'Storage & Cabinets', 'furn_wardrobe', 3.5, 1.6, 3.2, 'fa-door-closed', 'cabinet'],
        ['vintage-cabinet-01', 'vintage_cabinet_01_1k.gltf', 'Vintage Display Cabinet', 'Furniture', 'Storage & Cabinets', 'furn_wardrobe', 3.4, 1.5, 5.5, 'fa-door-closed', 'cabinet'],
        ['vintage-wooden-drawer-01', 'vintage_wooden_drawer_01_1k.gltf', 'Vintage Wooden Chest of Drawers', 'Furniture', 'Wardrobes & Dressers', 'furn_wardrobe', 3.2, 1.8, 3.4, 'fa-box-archive', 'cabinet'],
        ['painted-wooden-shelves', 'painted_wooden_shelves_1k.gltf', 'Painted Wooden Bookshelf', 'Furniture', 'Bookshelves & Storage', 'furn_wardrobe', 3.2, 1.2, 5.8, 'fa-book', 'cabinet'],
        ['steel-frame-shelves-01', 'steel_frame_shelves_01_1k.gltf', 'Steel Frame Shelves 01', 'Furniture', 'Bookshelves & Storage', 'furn_wardrobe', 3.5, 1.3, 6.0, 'fa-layer-group', 'cabinet'],
        ['steel-frame-shelves-02', 'steel_frame_shelves_02_1k.gltf', 'Steel Frame Shelves 02', 'Furniture', 'Bookshelves & Storage', 'furn_wardrobe', 3.0, 1.3, 4.5, 'fa-layer-group', 'cabinet'],
        ['steel-frame-shelves-03', 'steel_frame_shelves_03_1k.gltf', 'Steel Frame Shelves 03', 'Furniture', 'Bookshelves & Storage', 'furn_wardrobe', 4.0, 1.3, 3.2, 'fa-layer-group', 'cabinet'],
        ['wooden-bookshelf-worn', 'wooden_bookshelf_worn_1k.gltf', 'Classic Wooden Bookshelf', 'Furniture', 'Bookshelves & Storage', 'furn_wardrobe', 3.2, 1.2, 6.0, 'fa-book', 'cabinet'],
        ['wooden-display-shelves-01', 'wooden_display_shelves_01_1k.gltf', 'Wooden Display Shelving Unit', 'Furniture', 'Bookshelves & Storage', 'furn_wardrobe', 3.6, 1.3, 5.8, 'fa-book', 'cabinet'],
        ['folding-wooden-stool', 'folding_wooden_stool_1k.gltf', 'Folding Wooden Stool', 'Furniture', 'Benches & Stools', 'furn_bench', 1.4, 1.4, 1.6, 'fa-chair', 'stool'],
        ['metal-stool-01', 'metal_stool_01_1k.gltf', 'Industrial Metal Stool 01', 'Furniture', 'Benches & Stools', 'furn_bench', 1.4, 1.4, 2.2, 'fa-chair', 'stool'],
        ['metal-stool-02', 'metal_stool_02_1k.gltf', 'Industrial Metal Stool 02', 'Furniture', 'Benches & Stools', 'furn_bench', 1.4, 1.4, 2.4, 'fa-chair', 'stool'],
        ['metal-stool-03', 'metal_stool_03_1k.gltf', 'Industrial Metal Stool 03', 'Furniture', 'Benches & Stools', 'furn_bench', 1.4, 1.4, 2.5, 'fa-chair', 'stool'],
        ['painted-wooden-stool', 'painted_wooden_stool_1k.gltf', 'Painted Wooden Stool', 'Furniture', 'Benches & Stools', 'furn_bench', 1.4, 1.4, 1.7, 'fa-chair', 'stool'],
        ['wooden-stool-01', 'wooden_stool_01_1k.gltf', 'Crafted Wooden Stool 01', 'Furniture', 'Benches & Stools', 'furn_bench', 1.4, 1.4, 1.6, 'fa-chair', 'stool'],
        ['wooden-stool-02', 'wooden_stool_02_1k.gltf', 'Crafted Wooden Stool 02', 'Furniture', 'Benches & Stools', 'furn_bench', 1.4, 1.4, 1.7, 'fa-chair', 'stool']
    ];
    polyHavenPack.forEach(([slug, file, name, cat, sub, ftype, w, d, h, icon, shape]) => {
        VASTU_ASSET_LIBRARY.push(
            item(`ph_${slug.replace(/-/g, '_')}`, `${name} (GLTF)`, cat, sub, ftype, w, d, h, icon, shape, {
                modelPath: `assets/models/blendcab/polyhaven-${slug}/${file}`,
                thumbnail: `assets/thumbnails/blendcab/polyhaven-${slug}.webp`,
                license: 'CC0',
                source: 'Poly Haven (CC0)',
                colorHex: '#78350f',
                accentHex: '#fef3c7'
            })
        );
    });

    // ========================================================================
    // I. HIGH-DETAIL ARCHITECTURAL WALL DECOR & SHOWER
    // ========================================================================
    VASTU_ASSET_LIBRARY.push(
        item('arch_wall_art', 'Framed Wall Art / Painting', 'Decoration & Landscape', 'Home Decor', 'furn_wall_art', 4.0, 0.25, 2.8, 'fa-image', 'wall_art', { elevationFt: 4.5, colorHex: '#78350f', accentHex: '#fef3c7', source: 'Vastu Arc Studio' }),
        item('arch_wall_shelf', 'Floating Wall Bookshelf', 'Decoration & Landscape', 'Home Decor', 'furn_wall_shelf', 4.0, 0.9, 0.8, 'fa-bars', 'wall_shelf', { elevationFt: 4.0, colorHex: '#92400e', accentHex: '#fde68a', source: 'Vastu Arc Studio' }),
        item('arch_wall_mirror', 'Backlit Designer Wall Mirror', 'Bathroom', 'Bathroom Accessories', 'furn_wall_mirror', 3.0, 0.2, 3.5, 'fa-mirror', 'wall_mirror', { elevationFt: 4.0, colorHex: '#334155', accentHex: '#e0f2fe', source: 'Vastu Arc Studio' }),
        item('arch_glass_shower', 'Frameless Glass Walk-In Shower', 'Bathroom', 'Showers', 'furn_glass_shower', 4.0, 3.5, 7.5, 'fa-shower', 'shower', { colorHex: '#0284c7', accentHex: '#e0f2fe', source: 'Vastu Arc Studio' })
    );

    // Purge low-quality, toy, tiny-utensil, redundant modular strip, and user-flagged bad assets
    const badAssetIds = new Set([
        'daycare_FIX002', 'daycare_FIX003', 'daycare_FIX004', 'daycare_FIX009', 'daycare_FIX010', 'daycare_FIX015',
        'daycare_ENT003', 'daycare_ENT006', 'daycare_ENT013', 'daycare_ENT014',
        'daycare_BAT001', 'daycare_BAT004', 'daycare_BAT005', 'daycare_BAT006', 'daycare_BAT011', 'daycare_BAT012', 'daycare_BAT014',
        'daycare_MAT001', 'daycare_MAT005', 'daycare_MAT006', 'daycare_MAT011', 'daycare_MAT013',
        'daycare_KIT001', 'daycare_KIT003', 'daycare_KIT009', 'daycare_KIT011', 'daycare_KIT012', 'daycare_KIT013',
        'daycare_KIT015', 'daycare_KIT016', 'daycare_KIT018', 'daycare_KIT020', 'daycare_KIT025', 'daycare_KIT034',
        'daycare_ADM003', 'daycare_ADM008', 'daycare_ADM010', 'daycare_ADM012',
        'bc_sketchfab_aquarium_bookcase_c8e90f34', 'bc_sketchfab_twin_over_full_bunk_bed_a16da813', 'bc_sketchfab_bunk_bed_e3f81d29',
        'mint_dish_drying_rack',
        'tda_38770', 'tda_38771', 'tda_38772', 'tda_38773', 'tda_38777', 'tda_38780', 'tda_38782', 'tda_38783', 'tda_38817'
    ]);
    const cleanedLibrary = VASTU_ASSET_LIBRARY.filter(entry => {
        if (!entry) return false;
        const id = String(entry.id || '');
        if (badAssetIds.has(id)) return false;
        const nm = (entry.name || '').toLowerCase();
        const src = (entry.source || '').toLowerCase();
        if (src.includes('kenney') || src.includes('interior kit v1') || src.includes('freegameui')) return false;
        if (nm.includes('low poly') || nm.includes('cartoon') || id.startsWith('ikit_')) return false;
        if (/^daycare_(ART|LRN|PLY|MOT|NAP|FUR)/i.test(id)) return false;
        if (/^daycare_BAT0(02|10|13|15|16|17)/i.test(id)) return false;
        if (/^daycare_FIX0(05|06|07|08|11|12|13|18|20|21|23|24|25|26|27|28)/i.test(id)) return false;
        if (/^daycare_ENT0(01|04|05|07|08|10|11|12|16)/i.test(id)) return false;
        if (/^tda_/i.test(id) || id === 'ph_folding_wooden_stool') return false;
        if (/^mint_(.*(fork|knife|spoon|whisk|spatula|peeler|rolling_pin|pizza_peel|tongs|tumbler|wine_glass|muffin|cupcake|baking_dish|frying_pan|saute_pan|dinner_plate|salad_bowl|cutting_board|pepper_grinder|spice_rack))/.test(id)) return false;
        return true;
    });
    VASTU_ASSET_LIBRARY.length = 0;
    VASTU_ASSET_LIBRARY.push(...cleanedLibrary);

    // Real-world architectural dimension sanity normalizer for imported pack items
    VASTU_ASSET_LIBRARY.forEach(entry => {
        if (!entry || entry.category === 'Vehicles & Parking' || entry.category === 'Structure & Architecture' || entry.category === 'Doors & Windows') return;
        const nm = (entry.name || '').toLowerCase();
        const sh = (entry.shape || '').toLowerCase();
        const isChair = (sh === 'chair' || sh === 'stool' || nm.includes('chair') || nm.includes('armchair') || nm.includes('stool') || nm.includes('pouf'));
        const isSofa = (sh === 'sofa' || nm.includes('sofa') || nm.includes('couch') || nm.includes('sectional'));
        const isLamp = (nm.includes('lamp') || nm.includes('light') || nm.includes('chandelier'));
        const isPlant = (sh === 'plant' || nm.includes('plant'));

        if (isChair && !nm.includes('dining')) {
            const maxDim = Math.max(entry.widthFt || 2.5, entry.depthFt || 2.5);
            if (maxDim > 3.8) {
                const f = 3.2 / maxDim;
                entry.widthFt = +((entry.widthFt || 2.8) * f).toFixed(2);
                entry.depthFt = +((entry.depthFt || 2.8) * f).toFixed(2);
                entry.heightFt = +Math.min(3.5, (entry.heightFt || 3.0) * f).toFixed(2);
            }
        } else if (isSofa) {
            if ((entry.widthFt || 0) > 10.5) entry.widthFt = 9.5;
            if ((entry.depthFt || 0) > 6.5) entry.depthFt = 5.5;
            if ((entry.heightFt || 0) > 3.8) entry.heightFt = 3.2;
        } else if (isLamp && (entry.widthFt || 0) > 3.5) {
            entry.widthFt = 2.0;
            entry.depthFt = 2.0;
        } else if (isPlant && (entry.widthFt || 0) > 4.0) {
            entry.widthFt = 2.2;
            entry.depthFt = 2.2;
            entry.heightFt = Math.min(entry.heightFt || 4.5, 5.5);
        }
    });

    window.VASTU_ASSET_LIBRARY = VASTU_ASSET_LIBRARY;
})();
