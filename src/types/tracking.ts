export interface TrailPoint {
  lat: number;
  lng: number;
  speedKmh: number;
}

export interface PublicTrackerSession {
  id: string;
  name: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  placeName: string | null;
  currentSpeedKmh: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  totalDistanceKm: number;
  trail: [number, number][];
  trailPoints: TrailPoint[];
  startedAt: number;
  updatedAt: number;
}

export interface StartSessionResponse {
  session: PublicTrackerSession;
  ownerToken: string;
}

export type WsServerMessage =
  | { type: 'sessions:init'; sessions: PublicTrackerSession[] }
  | { type: 'session:started'; requestId: string; session: PublicTrackerSession; ownerToken: string }
  | { type: 'session:stopped'; requestId: string }
  | { type: 'session:error'; requestId: string; error: string }
  | { type: 'session:upsert'; session: PublicTrackerSession }
  | { type: 'session:ended'; sessionId: string; name: string }
  | { type: 'pong' };

export type WsClientMessage =
  | { type: 'ping' }
  | {
      type: 'session:start';
      requestId: string;
      name: string;
      lat: number;
      lng: number;
      accuracy?: number | null;
      heading?: number | null;
      reportedSpeedMs?: number | null;
    }
  | {
      type: 'session:stop';
      requestId: string;
      sessionId: string;
      ownerToken: string;
    }
  | {
      type: 'location:update';
      sessionId: string;
      ownerToken: string;
      lat: number;
      lng: number;
      accuracy?: number | null;
      heading?: number | null;
      reportedSpeedMs?: number | null;
      timestamp?: number;
    };
