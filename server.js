const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC_DIR = path.join(__dirname, 'digital vastuauch');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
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
