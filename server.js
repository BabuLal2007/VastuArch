const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC_DIR = path.join(__dirname, 'digital vastuauch');

// Load optional .env file from project root without external dependencies
try {
    const envPath = path.join(__dirname, '.env');
    if (fs.existsSync(envPath)) {
        const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
        lines.forEach(line => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) return;
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx > 0) {
                const key = trimmed.slice(0, eqIdx).trim();
                const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
                if (key && process.env[key] === undefined) {
                    process.env[key] = val;
                }
            }
        });
    }
} catch (envErr) {
    console.warn('Could not read .env file:', envErr.message);
}

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.usdz': 'model/vnd.usdz+zip',
    '.bin': 'application/octet-stream',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2'
};

const server = http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];
    let relPath = decodeURIComponent(reqUrl);
    if (relPath === '/' || relPath === '') {
        relPath = '/index.html';
    }

    // Support requests prefixed with /digital vastuauch/ if opened from parent root
    if (relPath.startsWith('/digital vastuauch/')) {
        relPath = relPath.slice('/digital vastuauch'.length);
    }

    // Serve public Firebase client config from environment variables (never exposes private keys)
    if (relPath === '/firebase-env.js') {
        const fbCfg = {
            apiKey: process.env.FIREBASE_API_KEY || '',
            authDomain: process.env.FIREBASE_AUTH_DOMAIN || '',
            projectId: process.env.FIREBASE_PROJECT_ID || '',
            storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
            messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
            appId: process.env.FIREBASE_APP_ID || '',
            measurementId: process.env.FIREBASE_MEASUREMENT_ID || ''
        };
        const configured = !!(fbCfg.apiKey && fbCfg.authDomain && fbCfg.projectId && fbCfg.appId);
        const body = `window.__VASTU_FIREBASE_ENV__ = ${JSON.stringify({ configured, config: fbCfg })};\n`;
        res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-store'
        });
        res.end(body);
        return;
    }

    const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(PUBLIC_DIR, safePath);

    if (!filePath.startsWith(PUBLIC_DIR)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
    }

    fs.stat(filePath, (err, stats) => {
        if (err || !stats.isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end(`Not Found: ${relPath}`);
            return;
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, {
            'Content-Type': contentType,
            'Content-Length': stats.size,
            'Cache-Control': 'no-cache'
        });

        const stream = fs.createReadStream(filePath);
        stream.on('error', () => {
            if (!res.headersSent) {
                res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
            }
            res.end('Internal Server Error');
        });
        stream.pipe(res);
    });
});

function startServer(port) {
    server.once('error', (err) => {
        if (err && err.code === 'EADDRINUSE') {
            const nextPort = port + 1;
            console.warn(`Port ${port} is already in use (if Vastu Arc is already running, open http://localhost:${port}). Trying port ${nextPort}...`);
            startServer(nextPort);
            return;
        }
        throw err;
    });

    server.listen(port, '127.0.0.1', () => {
        console.log(`Vastu Arc server running at http://localhost:${port}`);
        console.log(`Serving directory: ${PUBLIC_DIR}`);
    });
}

startServer(PORT);
