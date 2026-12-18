# Vastu Arch — Smart 2D/3D Architectural Planner & Modeler

Vastu Arch is a browser-based 2D/3D architectural planning, Vastu compliance analysis, parametric 3D modeling, elevation design, and AR/VR export studio built with **Three.js (r128)**, HTML5 Canvas, and modular vanilla JavaScript.

**Live Application:** https://babulal2007.github.io/VastuArch/  
**Repository:** https://github.com/BabuLal2007/VastuArch

---

## Key Features

- **6-Step Architectural Workflow:** Plot geometry (rectangular, tilted, custom polygon), roads & outer boundary, walls/doors/windows/rooms, structural elements (slabs, stairs, pillars, lifts, roofs), 540+ 3D furniture & architectural GLB assets, and real-time 3D Orbit & First-Person Walkthrough views.
- **Vastu Shastra Intelligence:** Automated zone alignment overlay, direction compass, and room placement compliance checks.
- **PBR Material Library:** 66 materials across wood, marble, stone, concrete, plaster, fabric, leather, metal, flooring, and tiles with normal, roughness, metalness, and AO maps.
- **Parametric Modeling & Elevation Studios:** `TopoMesh` half-edge/face topology engine, CSG booleans, Catmull-Clark subdivision, loft/revolve/sweep, and multi-view architectural elevations.
- **AR / VR & 3D Exports:** Export 1:1 scale `.glb`, `.usdz`, self-contained Mobile AR `.html`, Mobile Walkthrough `.html`, and `.zip` packages, plus `ar-viewer.html` (`<model-viewer>`).
- **Flexible Persistence:** Works out-of-the-box in **Local Guest Mode** (`localStorage`) with automatic debounced autosave & refresh recovery on static hosting, plus optional Firebase Auth + Firestore cloud sync via `server.js` and `.env`.
- **Responsive Mobile-First & PWA Support:** Adapts across desktop (`>=1280px`), tablet (`768px–1279px`), and mobile (`320px–767px`) with slide-up tool drawers, mobile bottom navigation, 1-finger touch drawing/selection, 2-finger pinch-to-zoom/pan, adaptive mobile 3D rendering, and installable PWA app-shell caching (`manifest.webmanifest` & `sw.js`).

---

## Project Structure

```text
├── digital vastuauch/          # Static web application root (deployed to GitHub Pages)
│   ├── index.html              # Main application entry point
│   ├── ar-viewer.html          # Dedicated 1:1 Mobile AR & 3D model viewer
│   ├── style.css               # Custom theme, preloader & workspace styles
│   ├── firebase-env.js         # Static fallback config (overridden dynamically by server.js)
│   ├── js/                     # Modular application scripts, catalogs, 2D/3D engines & steps
│   └── assets/                 # 3D GLB/GLTF models, PBR textures & thumbnails
├── tests/                      # Node.js unit & geometry tests
├── server.js                   # Optional local Node.js server (serves static files + /firebase-env.js)
├── firestore.rules             # Firestore security rules for optional Firebase cloud sync
├── .env.example                # Template for optional local Firebase Web App credentials
└── .github/workflows/pages.yml # Automated test & GitHub Pages deployment workflow
```

---

## Local Setup & Running

### Prerequisites
- **Node.js** 18+ (no `npm install` needed for core runtime; CDN libraries are loaded in the browser)

### Run Locally
```bash
npm start
# or: node server.js
```
Open `http://localhost:8080` in your browser.

### Optional Firebase Cloud Sync (Local Server)
1. Copy `.env.example` to `.env`.
2. Fill in your Firebase Web App credentials (`FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `FIREBASE_MEASUREMENT_ID`).
3. Restart `node server.js`. Never commit `.env` or private service account keys.

### Run Unit Tests
```bash
node tests/test_topo_stage1.js
node tests/test_topo_ops.js
node tests/test_modeling_advanced.js
```

---

## Deployment (GitHub Pages)

This repository deploys `digital vastuauch/` directly to **GitHub Pages** via `.github/workflows/pages.yml` on every push to `main`:
1. Runs all Node.js topology/modeling unit tests and JS syntax checks (`node --check`).
2. Packages `digital vastuauch/` via `actions/upload-pages-artifact` and publishes with `actions/deploy-pages`.
3. On static hosting without `server.js`, `firebase-env.js` provides a safe `{ configured: false }` fallback so users can click **Continue in Local Guest Mode** with zero console errors.

### Asset & Size Notes
- Raw source `.zip` archives (`*.zip`) are excluded via `.gitignore` because their contents are already extracted into `digital vastuauch/assets/models/`.
- `digital vastuauch/assets/models/daycare/MOT019_talking-tube-handset-set.glb` (128.76 MB) exceeds GitHub's 100 MiB individual file limit and cannot be tracked in standard Git without Git LFS (and GitHub Pages does not natively serve LFS binary pointers). The 3D loader gracefully falls back to procedural geometry if an individual external GLB is unavailable.
