import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { PORT, CLIENT_ORIGIN } from './config/index.js';
import { db } from './models/db.js';
import { setIo } from './services/socketBus.js';
import { scheduleRetention } from './services/callRetentionService.js';
import { UPLOADS_DIR } from './services/storageService.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import ngoRoutes from './routes/ngo.js';
import districtRoutes from './routes/district.js';
import disasterRoutes from './routes/disasters.js';

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json({ limit: '10mb' }));

// Serve uploaded media (photos / videos / triage footage).
app.use('/uploads', express.static(path.join(UPLOADS_DIR)));

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'suraksha-ai', time: new Date().toISOString() }));
app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/disasters', disasterRoutes);
app.use('/api/ngo', ngoRoutes);
app.use('/api/district', districtRoutes);

// --- Serve the built React client (single-service deploy, e.g. Render) ---
// The client calls /api, /socket.io and /uploads with relative paths, so when
// Express serves the production build from the same origin everything works
// with no CORS and no extra env vars.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  // SPA fallback: any non-API GET returns index.html so client-side routes work.
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
} else {
  console.warn('[static] client/dist not found — only API is being served (run the client build first).');
}

// Central error handler
app.use((err, _req, res, _next) => {
  console.error('[error]', err);
  res.status(500).json({ error: 'Internal server error' }).send();
});

export const server = http.createServer(app);

// --- Crash-proofing -------------------------------------------------------
// Aborted / half-open client connections (browser tab closed, Vite ws proxy
// resetting, client killed mid-upload) must NEVER crash the process. By default
// Node throws on an unhandled 'error'/'clientError', and with `node --watch`
// that leaves the server dead waiting for a file change.
server.on('clientError', (err, socket) => {
  if (err.code === 'ECONNRESET' || !socket.writable) return;
  console.warn('[http] clientError:', err.message);
  socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});
server.on('error', (err) => {
  // Bind failures (e.g. EADDRINUSE) are config problems — surface them loudly.
  if (err.code === 'EADDRINUSE' || err.code === 'EACCES') {
    console.error(`[http] cannot listen: ${err.message}`);
    return;
  }
  // Runtime socket errors are transient client behaviour — log and keep going.
  console.warn('[http] server error:', err.message);
});

// Last-resort guards so a single bad request/promise never takes the API down.
process.on('uncaughtException', (err) => console.error('[process] uncaughtException:', err));
process.on('unhandledRejection', (reason) => console.error('[process] unhandledRejection:', reason));

// --- Socket.IO ---
export const io = new Server(server, {
  cors: { origin: CLIENT_ORIGIN, methods: ['GET', 'POST'] },
});
setIo(io);

io.on('connection', (socket) => {
  // Transport-level socket errors must not bubble up as unhandled 'error' events.
  socket.on('error', (err) => console.warn(`[socket] ${socket.id} error: ${err.message}`));

  const auth = socket.handshake.auth || {};
  const token = auth.trackingToken || null;
  const role = auth.role;
  const ngoId = auth.ngoId;

  console.log(`[socket] connected: ${socket.id}${token ? ` (tracking ${token})` : ''}${role ? ` (${role})` : ''}`);

  // Any visitor may join a room scoped to their tracking_token to receive live
  // updates on their report.
  socket.on('join:tracking', (t, cb) => {
    if (typeof t === 'string' && t) socket.join(`track:${t}`);
    if (typeof cb === 'function') cb({ ok: true });
  });

  // NGO / district officials join role-scoped rooms; NGOs also join their own
  // id-scoped room to receive only their matched alerts. Anonymous citizens
  // join a shared room so public broadcasts reach them live.
  if (role === 'ngo') socket.join('role:ngo');
  if (role === 'district_official') socket.join('role:district_official');
  if (role === 'ngo' && ngoId) socket.join(`ngo:${ngoId}`);
  if (role === 'citizen' || !role) socket.join('role:citizen');

  // Proof-of-pipe ping test.
  socket.on('ping', (_data, cb) => {
    const payload = { pong: true, at: new Date().toISOString() };
    if (typeof cb === 'function') cb(payload);
    socket.emit('ping:result', payload);
  });

  socket.on('disconnect', () => console.log(`[socket] disconnected: ${socket.id}`));
});

server.listen(PORT, () => {
  console.log(`[api] Suraksha AI server listening on http://localhost:${PORT}`);
  db.execute('SELECT 1').then(
    () => console.log('[db] connected.'),
    () => console.warn('[db] WARNING: could not reach Turso. Check TURSO_DATABASE_URL / TURSO_AUTH_TOKEN.')
  );
});

// --- Call-data retention scheduler -------------------------------
// Purges completed/expired AI voice-call data older than
// CALL_DATA_RETENTION_HOURS (default 48h), on an hourly idle and at boot.
scheduleRetention({ intervalMs: 3600 * 1000 });