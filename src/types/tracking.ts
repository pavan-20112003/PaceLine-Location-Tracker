export interface PublicTrackerSession {
  id: string;
  name: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  currentSpeedKmh: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  totalDistanceKm: number;
  trail: [number, number][];
  startedAt: number;
  updatedAt: number;
}

export interface StartSessionResponse {
  session: PublicTrackerSession;
  ownerToken: string;
}

export type WsServerMessage =
  | { type: 'sessions:init'; sessions: PublicTrackerSession[] }
  | { type: 'session:upsert'; session: PublicTrackerSession }
  | { type: 'session:ended'; sessionId: string; name: string }
  | { type: 'pong' };

export type WsClientMessage =
  | { type: 'ping' }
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
