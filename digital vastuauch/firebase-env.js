// Static hosting fallback when server.js is not running (contains no secrets).
// Local dev server.js dynamically intercepts /firebase-env.js when .env is configured.
window.__VASTU_FIREBASE_ENV__ = window.__VASTU_FIREBASE_ENV__ || { configured: false, config: {} };
