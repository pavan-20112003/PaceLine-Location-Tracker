import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  PublicTrackerSession,
  TrailPoint,
  WsClientMessage,
  WsServerMessage,
} from './src/types/tracking.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const STALE_TIMEOUT_MS = 5 * 60 * 1000;
const MAX_TRAIL_POINTS = 600;
const MAX_ACTIVE_SESSIONS = 100;

interface InternalSessionRecord {
  id: string;
  name: string;
  tokenHash: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  placeName: string | null;
  lastGeocodedLat: number | null;
  lastGeocodedLng: number | null;
  lastGeocodeAt: number;
  currentSpeedKmh: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  totalDistanceKm: number;
  speedSamplesSum: number;
  speedSamplesCount: number;
  trailPoints: TrailPoint[];
  startedAt: number;
  updatedAt: number;
}

const sessions = new Map<string, InternalSessionRecord>();
const geocodeCache = new Map<string, { placeName: string; cachedAt: number }>();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function verifyToken(providedToken: string, expectedHash: string): boolean {
  if (!providedToken || typeof providedToken !== 'string') return false;
  const providedHash = hashToken(providedToken);
  const bufA = Buffer.from(providedHash, 'hex');
  const bufB = Buffer.from(expectedHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 32);
  return cleaned.length >= 1 ? cleaned : null;
}

function makeSessionId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 16);
  const suffix = crypto.randomBytes(3).toString('hex');
  return slug ? `${slug}-${suffix}` : `trip-${suffix}`;
}

function isValidLat(lat: unknown): lat is number {
  return typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90;
}

function isValidLng(lng: unknown): lng is number {
  return typeof lng === 'number' && Number.isFinite(lng) && lng >= -180 && lng <= 180;
}

function parseOptionalNumber(val: unknown, min: number, max: number): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

async function reverseGeocodePlace(lat: number, lng: number): Promise<string | null> {
  // Quantize to ~110m grid so nearby moves hit cache cleanly
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < 30 * 60 * 1000) {
    return cached.placeName;
  }

  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', String(lat));
    url.searchParams.set('lon', String(lng));
    url.searchParams.set('zoom', '16');
    url.searchParams.set('addressdetails', '1');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'PaceLineLiveTracker/1.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      display_name?: string;
      address?: Record<string, string | undefined>;
    };

    const addr = data.address ?? {};
    const primary =
      addr.road ||
      addr.neighbourhood ||
      addr.suburb ||
      addr.village ||
      addr.town ||
      data.name;
    const secondary =
      addr.suburb && addr.suburb !== primary
        ? addr.suburb
        : addr.city || addr.town || addr.county || addr.state_district || addr.state;

    const parts = [primary, secondary].filter((p): p is string => Boolean(p && p.trim()));
    const placeName =
      parts.length > 0
        ? parts.slice(0, 2).join(', ')
        : data.display_name
          ? data.display_name.split(',').slice(0, 2).join(',').trim()
          : null;

    if (placeName) {
      if (geocodeCache.size > 500) {
        const firstKey = geocodeCache.keys().next().value;
        if (firstKey) geocodeCache.delete(firstKey);
      }
      geocodeCache.set(cacheKey, { placeName, cachedAt: Date.now() });
    }
    return placeName;
  } catch {
    return null;
  }
}

function toPublicSession(record: InternalSessionRecord): PublicTrackerSession {
  return {
    id: record.id,
    name: record.name,
    lat: record.lat,
    lng: record.lng,
    accuracy: record.accuracy,
    heading: record.heading,
    placeName: record.placeName,
    currentSpeedKmh: Number(record.currentSpeedKmh.toFixed(1)),
    avgSpeedKmh: Number(record.avgSpeedKmh.toFixed(1)),
    maxSpeedKmh: Number(record.maxSpeedKmh.toFixed(1)),
    totalDistanceKm: Number(record.totalDistanceKm.toFixed(3)),
    trail: record.trailPoints.map((pt) => [pt.lng, pt.lat]),
    trailPoints: record.trailPoints,
    startedAt: record.startedAt,
    updatedAt: record.updatedAt,
  };
}

function getAllPublicSessions(): PublicTrackerSession[] {
  return Array.from(sessions.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(toPublicSession);
}

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') return null;
  return parts[1] || null;
}

function createSessionRecord(input: {
  name: unknown;
  lat: unknown;
  lng: unknown;
  accuracy?: unknown;
  heading?: unknown;
  reportedSpeedMs?: unknown;
}):
  | { ok: true; session: PublicTrackerSession; ownerToken: string }
  | { ok: false; status: number; error: string } {
  if (sessions.size >= MAX_ACTIVE_SESSIONS) {
    return {
      ok: false,
      status: 429,
      error: 'Maximum active broadcasts reached. Please try again shortly.',
    };
  }

  const name = sanitizeName(input.name);
  if (!name) {
    return {
      ok: false,
      status: 400,
      error: 'Please enter a valid display name (1–32 characters).',
    };
  }

  if (!isValidLat(input.lat) || !isValidLng(input.lng)) {
    return {
      ok: false,
      status: 400,
      error: 'Valid GPS coordinates are required to start tracking.',
    };
  }

  const accuracy = parseOptionalNumber(input.accuracy, 0, 50000);
  const heading = parseOptionalNumber(input.heading, 0, 360);
  const reportedSpeedMs = parseOptionalNumber(input.reportedSpeedMs, 0, 400);
  const initialSpeedKmh =
    reportedSpeedMs !== null && reportedSpeedMs * 3.6 >= 1.2
      ? Math.min(reportedSpeedMs * 3.6, 450)
      : 0;

  const now = Date.now();
  const id = makeSessionId(name);
  const ownerToken = crypto.randomBytes(32).toString('hex');

  const record: InternalSessionRecord = {
    id,
    name,
    tokenHash: hashToken(ownerToken),
    lat: input.lat,
    lng: input.lng,
    accuracy,
    heading,
    placeName: null,
    lastGeocodedLat: null,
    lastGeocodedLng: null,
    lastGeocodeAt: 0,
    currentSpeedKmh: initialSpeedKmh,
    avgSpeedKmh: initialSpeedKmh,
    maxSpeedKmh: initialSpeedKmh,
    totalDistanceKm: 0,
    speedSamplesSum: initialSpeedKmh,
    speedSamplesCount: 1,
    trailPoints: [
      {
        lat: input.lat,
        lng: input.lng,
        speedKmh: Number(initialSpeedKmh.toFixed(1)),
      },
    ],
    startedAt: now,
    updatedAt: now,
  };

  sessions.set(id, record);
  return {
    ok: true,
    session: toPublicSession(record),
    ownerToken,
  };
}

function applyLocationUpdate(
  record: InternalSessionRecord,
  payload: {
    lat: number;
    lng: number;
    accuracy: number | null;
    heading: number | null;
    reportedSpeedMs: number | null;
  }
): PublicTrackerSession {
  const now = Date.now();
  const dtSeconds = Math.max((now - record.updatedAt) / 1000, 0.25);
  const deltaKm = haversineKm(record.lat, record.lng, payload.lat, payload.lng);
  const deltaMeters = deltaKm * 1000;

  const impliedKmh = (deltaKm / dtSeconds) * 3600;
  const isPlausibleStep = impliedKmh <= 1400;

  const minMoveMeters =
    payload.accuracy && payload.accuracy > 15 ? Math.min(payload.accuracy * 0.35, 18) : 3.5;

  let nextCurrentSpeed = 0;
  if (payload.reportedSpeedMs !== null && payload.reportedSpeedMs >= 0) {
    const hardwareKmh = payload.reportedSpeedMs * 3.6;
    nextCurrentSpeed = hardwareKmh < 1.2 ? 0 : Math.min(hardwareKmh, 450);
  } else if (isPlausibleStep && deltaMeters >= minMoveMeters) {
    nextCurrentSpeed = impliedKmh < 1.5 ? 0 : Math.min(impliedKmh, 450);
  }

  if (record.updatedAt > record.startedAt) {
    record.currentSpeedKmh =
      nextCurrentSpeed === 0 && record.currentSpeedKmh < 2.5
        ? 0
        : record.currentSpeedKmh * 0.3 + nextCurrentSpeed * 0.7;
  } else {
    record.currentSpeedKmh = nextCurrentSpeed;
  }

  if (isPlausibleStep && deltaMeters >= minMoveMeters) {
    record.totalDistanceKm += deltaKm;
    const lastPoint = record.trailPoints[record.trailPoints.length - 1];
    if (!lastPoint || lastPoint.lat !== payload.lat || lastPoint.lng !== payload.lng) {
      record.trailPoints.push({
        lat: payload.lat,
        lng: payload.lng,
        speedKmh: Number(record.currentSpeedKmh.toFixed(1)),
      });
      if (record.trailPoints.length > MAX_TRAIL_POINTS) {
        const head = record.trailPoints[0];
        const tail = record.trailPoints.slice(1).filter((_, idx) => idx % 2 === 1);
        record.trailPoints = [head, ...tail];
      }
    }
  }

  record.lat = payload.lat;
  record.lng = payload.lng;
  record.accuracy = payload.accuracy;
  record.heading = payload.heading;
  record.updatedAt = now;

  if (record.currentSpeedKmh > record.maxSpeedKmh) {
    record.maxSpeedKmh = record.currentSpeedKmh;
  }

  record.speedSamplesSum += record.currentSpeedKmh;
  record.speedSamplesCount += 1;

  const elapsedHours = (now - record.startedAt) / 3_600_000;
  if (record.totalDistanceKm >= 0.01 && elapsedHours > 1 / 3600) {
    record.avgSpeedKmh = Math.min(record.totalDistanceKm / elapsedHours, 450);
  } else {
    record.avgSpeedKmh = record.speedSamplesSum / record.speedSamplesCount;
  }

  return toPublicSession(record);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb', type: ['application/json', 'application/*+json', 'text/plain'] }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

  function broadcast(message: WsServerMessage) {
    const encoded = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  }

  function schedulePlaceEnrichment(sessionId: string) {
    const record = sessions.get(sessionId);
    if (!record) return;

    const now = Date.now();
    const movedKm =
      record.lastGeocodedLat !== null && record.lastGeocodedLng !== null
        ? haversineKm(record.lastGeocodedLat, record.lastGeocodedLng, record.lat, record.lng)
        : Infinity;

    if (record.placeName && movedKm < 0.08 && now - record.lastGeocodeAt < 45_000) {
      return;
    }
    if (now - record.lastGeocodeAt < 8_000) {
      return;
    }

    record.lastGeocodeAt = now;
    const targetLat = record.lat;
    const targetLng = record.lng;

    void reverseGeocodePlace(targetLat, targetLng).then((placeName) => {
      const current = sessions.get(sessionId);
      if (!current || !placeName) return;
      current.lastGeocodedLat = targetLat;
      current.lastGeocodedLng = targetLng;
      if (current.placeName !== placeName) {
        current.placeName = placeName;
        broadcast({ type: 'session:upsert', session: toPublicSession(current) });
      }
    });
  }

  wss.on('connection', (ws) => {
    const initPayload: WsServerMessage = {
      type: 'sessions:init',
      sessions: getAllPublicSessions(),
    };
    ws.send(JSON.stringify(initPayload));

    ws.on('message', (rawData) => {
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        const msg = JSON.parse(text) as WsClientMessage;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' } satisfies WsServerMessage));
          return;
        }

        if (msg.type === 'session:start') {
          const requestId = typeof msg.requestId === 'string' ? msg.requestId : '';
          const result = createSessionRecord({
            name: msg.name,
            lat: msg.lat,
            lng: msg.lng,
            accuracy: msg.accuracy,
            heading: msg.heading,
            reportedSpeedMs: msg.reportedSpeedMs,
          });
          if (!result.ok) {
            ws.send(
              JSON.stringify({
                type: 'session:error',
                requestId,
                error: result.error,
              } satisfies WsServerMessage)
            );
            return;
          }
          ws.send(
            JSON.stringify({
              type: 'session:started',
              requestId,
              session: result.session,
              ownerToken: result.ownerToken,
            } satisfies WsServerMessage)
          );
          broadcast({ type: 'session:upsert', session: result.session });
          schedulePlaceEnrichment(result.session.id);
          return;
        }

        if (msg.type === 'session:stop') {
          const requestId = typeof msg.requestId === 'string' ? msg.requestId : '';
          if (typeof msg.sessionId !== 'string' || typeof msg.ownerToken !== 'string') return;
          const record = sessions.get(msg.sessionId);
          if (!record) {
            ws.send(JSON.stringify({ type: 'session:stopped', requestId } satisfies WsServerMessage));
            return;
          }
          if (!verifyToken(msg.ownerToken, record.tokenHash)) {
            ws.send(
              JSON.stringify({
                type: 'session:error',
                requestId,
                error: 'Only the broadcaster browser can end this session.',
              } satisfies WsServerMessage)
            );
            return;
          }
          sessions.delete(msg.sessionId);
          broadcast({ type: 'session:ended', sessionId: msg.sessionId, name: record.name });
          ws.send(JSON.stringify({ type: 'session:stopped', requestId } satisfies WsServerMessage));
          return;
        }

        if (msg.type === 'location:update') {
          if (typeof msg.sessionId !== 'string' || typeof msg.ownerToken !== 'string') return;
          const record = sessions.get(msg.sessionId);
          if (!record) return;
          if (!verifyToken(msg.ownerToken, record.tokenHash)) return;
          if (!isValidLat(msg.lat) || !isValidLng(msg.lng)) return;

          const updated = applyLocationUpdate(record, {
            lat: msg.lat,
            lng: msg.lng,
            accuracy: parseOptionalNumber(msg.accuracy, 0, 50000),
            heading: parseOptionalNumber(msg.heading, 0, 360),
            reportedSpeedMs: parseOptionalNumber(msg.reportedSpeedMs, 0, 400),
          });
          broadcast({ type: 'session:upsert', session: updated });
          schedulePlaceEnrichment(record.id);
        }
      } catch {
        // Ignore malformed WebSocket frames safely
      }
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeSessions: sessions.size });
  });

  app.get('/api/geocode', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!isValidLat(lat) || !isValidLng(lng)) {
      res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
      return;
    }
    const placeName = await reverseGeocodePlace(lat, lng);
    res.json({ placeName });
  });

  app.get('/api/sessions', (_req, res) => {
    res.json({ sessions: getAllPublicSessions() });
  });

  app.post('/api/sessions/start', (req, res) => {
    const body = req.body ?? {};
    const result = createSessionRecord({
      name: body.name,
      lat: body.lat,
      lng: body.lng,
      accuracy: body.accuracy,
      heading: body.heading,
      reportedSpeedMs: body.reportedSpeedMs,
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    broadcast({ type: 'session:upsert', session: result.session });
    schedulePlaceEnrichment(result.session.id);

    res.status(201).json({
      session: result.session,
      ownerToken: result.ownerToken,
    });
  });

  app.post('/api/sessions/:id/update', (req, res) => {
    const id = req.params.id;
    const record = sessions.get(id);
    if (!record) {
      res.status(404).json({ error: 'Tracking session not found or already ended.' });
      return;
    }

    const token = extractBearerToken(req.headers.authorization);
    if (!token || !verifyToken(token, record.tokenHash)) {
      res.status(403).json({ error: 'Only the broadcaster browser can update this session.' });
      return;
    }

    const body = req.body ?? {};
    if (!isValidLat(body.lat) || !isValidLng(body.lng)) {
      res.status(400).json({ error: 'Invalid GPS coordinates.' });
      return;
    }

    const updated = applyLocationUpdate(record, {
      lat: body.lat,
      lng: body.lng,
      accuracy: parseOptionalNumber(body.accuracy, 0, 50000),
      heading: parseOptionalNumber(body.heading, 0, 360),
      reportedSpeedMs: parseOptionalNumber(body.reportedSpeedMs, 0, 400),
    });

    broadcast({ type: 'session:upsert', session: updated });
    schedulePlaceEnrichment(record.id);
    res.json({ session: updated });
  });

  app.post('/api/sessions/:id/stop', (req, res) => {
    const id = req.params.id;
    const record = sessions.get(id);
    if (!record) {
      res.status(404).json({ error: 'Tracking session not found or already ended.' });
      return;
    }

    const token = extractBearerToken(req.headers.authorization);
    if (!token || !verifyToken(token, record.tokenHash)) {
      res.status(403).json({ error: 'Only the broadcaster browser can end this session.' });
      return;
    }

    sessions.delete(id);
    broadcast({ type: 'session:ended', sessionId: id, name: record.name });
    res.json({ ok: true });
  });

  // Clean up abandoned sessions whose browser closed without clicking Untrack Me
  setInterval(() => {
    const cutoff = Date.now() - STALE_TIMEOUT_MS;
    for (const [id, record] of sessions.entries()) {
      if (record.updatedAt < cutoff) {
        sessions.delete(id);
        broadcast({ type: 'session:ended', sessionId: id, name: record.name });
      }
    }
  }, 30_000).unref();

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(400).json({ error: message });
      return;
    }
    next(err);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PaceLine server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
