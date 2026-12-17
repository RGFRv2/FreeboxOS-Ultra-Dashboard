import 'dotenv/config';
import express from 'express';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { publicLogoToken } from '../src/utils/logoDev.js';
import cors from 'cors';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import { config } from './config.js';
import { errorHandler } from './middleware/errorHandler.js';
import { FreeboxApiService } from './services/freeboxApi.js';
import { requireDashboardAuth, dashboardAuthRouter, setProxyTrust } from './middleware/dashboardAuth.js';
import { connectionWebSocket } from './services/connectionWebSocket.js';
import { freeboxNativeWebSocket } from './services/freeboxNativeWebSocket.js';
import { outageMonitor } from './services/outageMonitor.js';
import { createUpdateCheck } from './services/dashboardUpdates.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Routes
import authRoutes from './routes/auth.js';
import systemRoutes from './routes/system.js';
import connectionRoutes from './routes/connection.js';
import wifiRoutes from './routes/wifi.js';
import lanRoutes from './routes/lan.js';
import downloadsRoutes from './routes/downloads.js';
import vmRoutes from './routes/vm.js';
import callsRoutes from './routes/calls.js';
import contactsRoutes from './routes/contacts.js';
import fsRoutes from './routes/fs.js';
import tvRoutes from './routes/tv.js';
import parentalRoutes from './routes/parental.js';
import settingsRoutes from './routes/settings.js';
import notificationsRoutes from './routes/notifications.js';
import speedtestRoutes from './routes/speedtest.js';
import capabilitiesRoutes from './routes/capabilities.js';
import dhcpRoutes from './routes/dhcp.js';
import iconsRoutes from './routes/icons.js';

const app = express();

// Trust X-Forwarded-* only when explicitly behind a reverse proxy
// TRUST_PROXY accepts what Express does: "true", a hop count ("1"), or a
// comma-separated list of proxy addresses/subnets ("loopback", "10.0.0.0/8").
const trustProxy = process.env.TRUST_PROXY?.trim();
if (trustProxy) {
  app.set(
    'trust proxy',
    trustProxy === 'true' ? true : /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy
  );
}
setProxyTrust(app.get('trust proxy fn'));
app.disable('x-powered-by');

// SECURITY: the frontend is served from the same origin in production, so no
// CORS is needed there. Upstream used `origin: true` (reflect any origin with
// credentials), which let any website read the API. Dev keeps the Vite ports.
if (process.env.NODE_ENV !== 'production') {
  app.use(cors({
    origin: ['http://localhost:3000', 'http://localhost:5173'],
    credentials: true
  }));
}

// Freebox origins allowed for images (TV channel logos are served by the box).
// Same list as the base URLs accepted by setBaseUrl, FREEBOX_ALLOWED_URLS included.
const freeboxImgSources = Array.from(new Set(
  Array.from(FreeboxApiService.allowedBaseUrls()).flatMap((u) => {
    try {
      return [new URL(u).origin];
    } catch {
      console.warn('[Config] Ignoring invalid Freebox URL in the allowlist');
      return [];
    }
  })
)).join(' ');

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob: https://img.logo.dev https://cdn.jsdelivr.net ${freeboxImgSources}`,
      "connect-src 'self' ws: wss:",
      "media-src 'self' blob:",
      "font-src 'self' data:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'"
    ].join('; ')
  );
  next();
});

// Request logging
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// SECURITY: every /api route requires a dashboard session (except health + login).
// It runs BEFORE body parsing, so unauthenticated clients cannot make the server
// parse (or decompress) large JSON bodies.
app.use('/api', requireDashboardAuth);

// SECURITY: Express decodes route params, and several routes concatenate them
// into Freebox endpoints. An encoded "?" or "#" in the path ("/share/x%3Fa=b")
// would become a query string or fragment on the Freebox request. No legitimate
// route needs them (encoded "/" is still allowed: base64 file paths use it).
app.use('/api', (req, res, next) => {
  const rawPath = req.originalUrl.split('?')[0];
  if (/%(3f|23)/i.test(rawPath)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_PARAM', message: 'Invalid parameter in request path' }
    });
  }
  next();
});

// Body parsing: torrent uploads (base64, max 5 MB file) and bulk file operations
// (copy/move/delete of large selections) need a large limit
app.use(['/api/downloads', '/api/fs'], express.json({ limit: '10mb' }));
app.use(express.json({ limit: '1mb' }));

app.use('/api/dashboard-auth', dashboardAuthRouter);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/connection', connectionRoutes);
app.use('/api/wifi', wifiRoutes);
app.use('/api/lan', lanRoutes);
app.use('/api/downloads', downloadsRoutes);
app.use('/api/vm', vmRoutes);
app.use('/api/calls', callsRoutes);
app.use('/api/contacts', contactsRoutes);
app.use('/api/fs', fsRoutes);
app.use('/api/tv', tvRoutes);
app.use('/api/parental', parentalRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/speedtest', speedtestRoutes);
app.use('/api/capabilities', capabilitiesRoutes);
app.use('/api/dhcp', dhcpRoutes);
app.use('/api/icons', iconsRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve static files from dist folder (production build only)
// IMPORTANT: Must be BEFORE error handler for SPA fallback to work
if (process.env.NODE_ENV === 'production') {
  const distPath = path.join(__dirname, '..', 'dist');
  // Read once per container. An explicit empty value disables a baked-in key.
  const runtimeToken = process.env.VITE_LOGO_DEV_TOKEN;
  const template = readFileSync(path.join(distPath, 'index.html'), 'utf8');

  // Installed version: package.json is copied into the production image.
  let installed = '';
  try {
    installed = String(JSON.parse(readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version ?? '');
  } catch {
    console.warn('[Update] Could not read the installed version from package.json');
  }
  // DASHBOARD_REPOSITORY is baked in by CI; empty (local builds) or disabled = no GitHub call.
  const repository = process.env.DASHBOARD_UPDATE_CHECK === 'false' ? '' : process.env.DASHBOARD_REPOSITORY?.trim() || '';
  const checkUpdate = createUpdateCheck(repository, installed);
  // Changes whenever the frontend or the server is redeployed: open tabs offer to reload.
  const build = createHash('sha256').update(template).update(readFileSync(__filename))
    .update(installed).digest('hex').slice(0, 20);
  // Behind requireDashboardAuth like every /api route.
  app.get('/api/dashboard/version', async (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ build, update: await checkUpdate() });
  });

  const html = template.replace(
    '</head>',
    `<meta name="dashboard-build" content="${build}">` +
    (runtimeToken === undefined ? '' : `<meta name="logo-dev-token" content="${publicLogoToken(runtimeToken)}">`) +
    '</head>'
  );
  const serveDashboard = (_req: express.Request, res: express.Response) => {
    res.set('Cache-Control', 'no-cache').type('html').send(html);
  };
  app.get(['/', '/index.html'], serveDashboard);
  app.use(express.static(distPath, { index: false }));

  // SPA fallback - serve index.html for all non-API routes
  // Express 5 requires named wildcards, use middleware instead for compatibility
  app.use((req, res, next) => {
    // Skip API routes
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
      return next();
    }
    serveDashboard(req, res);
  });
}

// Error handler - must be AFTER static files and SPA fallback
app.use(errorHandler);

// Create HTTP server (needed for WebSocket)
const server = http.createServer(app);

// Log upgrade requests for debugging
server.on('upgrade', (request, socket, head) => {
  console.log('[HTTP] Upgrade request received:', request.url);
});

// Initialize WebSocket server (our internal dashboard WS)
connectionWebSocket.init(server);

// Record box restarts and outages even when no browser is open
outageMonitor.start();

// Start server
const port = config.port;
// Bind to all interfaces by default (needed inside Docker); set HOST=127.0.0.1
// when running directly on a machine to keep the dashboard local-only.
const host = process.env.HOST || '0.0.0.0';
server.listen(port, host, () => {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║           Freebox Dashboard Backend Server                ║
╠═══════════════════════════════════════════════════════════╣
║  Local:   http://localhost:${port}                        ║
║  Network: http://IP_DU_SERVEUR:${port}                    ║
║  Freebox: ${config.freebox.url}                           ║
║  WebSocket: ws://localhost:${port}/ws/connection          ║
╚═══════════════════════════════════════════════════════════╝
  `);
});

export default app;