require('dotenv').config();
const express    = require('express');
const http       = require('http');
const path       = require('path');
const fs         = require('fs');
const { Server } = require('socket.io');
const cors       = require('cors');
const rateLimit  = require('express-rate-limit');

const authRoutes   = require('./routes/auth');
const roomRoutes   = require('./routes/rooms');
const vaultRoutes  = require('./routes/vault');
const secretRoutes = require('./routes/secrets');
const setupSocket  = require('./socket/index');

const app    = express();
const server = http.createServer(app);

const isProd        = process.env.NODE_ENV === 'production';
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const CLIENT_BUILD  = process.env.CLIENT_BUILD_PATH || null;

// ── Socket.io ─────────────────────────────────────────────────────────────────

// In production (Electron), both client and server are on the same origin,
// so allow it; also allow the dev port when running in dev mode.
const allowedOrigins = [CLIENT_ORIGIN, 'http://localhost:3001', 'http://localhost:5173'];

const io = new Server(server, {
  cors: {
    origin:      (origin, cb) => cb(null, true), // local only — gated by host binding
    methods:     ['GET', 'POST'],
    credentials: true,
  },
});

// ── Middleware ────────────────────────────────────────────────────────────────

// In production the server and client are same-origin; in dev allow the Vite port.
app.use(cors({
  origin:      isProd ? true : CLIENT_ORIGIN,
  credentials: true,
}));

app.use(express.json({ limit: '2mb' }));

// Trust proxy (needed for rate-limiter behind reverse proxy / Electron's net module)
app.set('trust proxy', 1);

// Global rate limit
app.use(rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max:      Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 300,
  standardHeaders: true,
  legacyHeaders:   false,
  message: { error: 'Too many requests, please try again later.' },
}));

// Tight rate limit for auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max:      Number(process.env.AUTH_RATE_LIMIT_MAX) || 10,
  message:  { error: 'Too many auth attempts, please try again later.' },
});

// ── API routes ────────────────────────────────────────────────────────────────

app.use('/api/auth',    authLimiter, authRoutes);
app.use('/api/rooms',   roomRoutes);
app.use('/api/vault',   vaultRoutes);
app.use('/api/secrets', secretRoutes);

app.get('/api/health', (_req, res) => res.json({ status: 'ok', ts: Date.now() }));

// ── Static file serving (production / Electron) ───────────────────────────────

if (isProd && CLIENT_BUILD && fs.existsSync(CLIENT_BUILD)) {
  console.log(`Serving React app from ${CLIENT_BUILD}`);
  app.use(express.static(CLIENT_BUILD, { maxAge: '1d' }));

  // SPA fallback — send index.html for all non-API, non-socket routes
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    const indexPath = path.join(CLIENT_BUILD, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
    } else {
      res.status(404).send('Client build not found. Run: npm run build');
    }
  });
}

// ── Socket.io ─────────────────────────────────────────────────────────────────

setupSocket(io);

// ── Start server ──────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3001;

server.listen(PORT, '127.0.0.1', () => {
  // Bind to loopback only — no external network access
  console.log(`VaultChat server listening on http://127.0.0.1:${PORT}`);
  if (!isProd) console.log(`Dev client expected at ${CLIENT_ORIGIN}`);
});
