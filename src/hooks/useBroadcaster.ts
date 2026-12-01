import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicTrackerSession, StartSessionResponse } from '../types/tracking';

export type GeoPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

interface UseBroadcasterOptions {
  sendLocationViaWs: (payload: {
    sessionId: string;
    ownerToken: string;
    lat: number;
    lng: number;
    accuracy?: number | null;
    heading?: number | null;
    reportedSpeedMs?: number | null;
    timestamp?: number;
  }) => boolean;
  startSessionViaWs: (payload: {
    name: string;
    lat: number;
    lng: number;
    accuracy?: number | null;
    heading?: number | null;
    reportedSpeedMs?: number | null;
  }) => Promise<StartSessionResponse>;
  stopSessionViaWs: (sessionId: string, ownerToken: string) => Promise<void>;
}

async function readJsonSafe<T>(res: Response): Promise<{ parsed: (T & { error?: string }) | null; rawText: string }> {
  const rawText = await res.text();
  if (!rawText) {
    return { parsed: null, rawText: '' };
  }
  try {
    return { parsed: JSON.parse(rawText) as T & { error?: string }, rawText };
  } catch {
    return { parsed: null, rawText };
  }
}

export function useBroadcaster({
  sendLocationViaWs,
  startSessionViaWs,
  stopSessionViaWs,
}: UseBroadcasterOptions) {
  const [name, setName] = useState('');
  const [permissionState, setPermissionState] = useState<GeoPermissionState>(() =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'prompt' : 'unsupported'
  );
  const [isStarting, setIsStarting] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Kept strictly in React ref memory rather than localStorage/sessionStorage
  const ownerTokenRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const keepaliveTimerRef = useRef<number | null>(null);
  const lastPositionRef = useRef<GeolocationPosition | null>(null);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermissionState('unsupported');
      return;
    }

    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      let statusObj: PermissionStatus | null = null;
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          statusObj = status;
          setPermissionState(status.state as GeoPermissionState);
          status.onchange = () => {
            setPermissionState(status.state as GeoPermissionState);
          };
        })
        .catch(() => {
          // Permissions API not supported in some browsers; fallback handled during getCurrentPosition
        });

      return () => {
        if (statusObj) {
          statusObj.onchange = null;
        }
      };
    }
  }, []);

  const clearWatchers = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (keepaliveTimerRef.current !== null) {
      window.clearInterval(keepaliveTimerRef.current);
      keepaliveTimerRef.current = null;
    }
  }, []);

  const pushPosition = useCallback(
    async (position: GeolocationPosition) => {
      const sessionId = sessionIdRef.current;
      const ownerToken = ownerTokenRef.current;
      if (!sessionId || !ownerToken) return;

      lastPositionRef.current = position;
      const payload = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy ?? null,
        heading: position.coords.heading ?? null,
        reportedSpeedMs: position.coords.speed ?? null,
        timestamp: position.timestamp,
      };

      const sent = sendLocationViaWs({
        sessionId,
        ownerToken,
        ...payload,
      });

      if (!sent) {
        try {
          await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/update`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${ownerToken}`,
            },
            body: JSON.stringify(payload),
          });
        } catch {
          // Next GPS tick or WebSocket reconnect will resume sync
        }
      }
    },
    [sendLocationViaWs]
  );

  const stopTracking = useCallback(async () => {
    const sessionId = sessionIdRef.current;
    const ownerToken = ownerTokenRef.current;

    clearWatchers();
    setIsStopping(true);
    setErrorMessage(null);

    try {
      if (sessionId && ownerToken) {
        let stopped = false;
        try {
          const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/stop`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${ownerToken}`,
            },
          });
          if (res.ok || res.status === 404) {
            stopped = true;
          }
        } catch {
          stopped = false;
        }

        if (!stopped) {
          await stopSessionViaWs(sessionId, ownerToken);
        }
      }
    } catch {
      // Server stale reaper also cleans up if network is momentarily offline
    } finally {
      ownerTokenRef.current = null;
      sessionIdRef.current = null;
      lastPositionRef.current = null;
      setActiveSessionId(null);
      setIsStopping(false);
    }
  }, [clearWatchers, stopSessionViaWs]);

  const startTracking = useCallback(
    async (overrideName?: string): Promise<PublicTrackerSession | null> => {
      const trimmedName = (overrideName ?? name).trim();
      if (!trimmedName) {
        setErrorMessage('Please enter your name before starting tracking.');
        return null;
      }

      if (!('geolocation' in navigator)) {
        setPermissionState('unsupported');
        setErrorMessage('This browser does not support device location.');
        return null;
      }

      setIsStarting(true);
      setErrorMessage(null);

      try {
        const initialPosition = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 15_000,
            maximumAge: 3_000,
          });
        });

        setPermissionState('granted');
        lastPositionRef.current = initialPosition;

        const startPayload = {
          name: trimmedName,
          lat: initialPosition.coords.latitude,
          lng: initialPosition.coords.longitude,
          accuracy: Number.isFinite(initialPosition.coords.accuracy) ? initialPosition.coords.accuracy : null,
          heading:
            initialPosition.coords.heading !== null && Number.isFinite(initialPosition.coords.heading)
              ? initialPosition.coords.heading
              : null,
          reportedSpeedMs:
            initialPosition.coords.speed !== null && Number.isFinite(initialPosition.coords.speed)
              ? initialPosition.coords.speed
              : null,
        };

        let data: StartSessionResponse | null = null;
        let restStatus = 0;

        try {
          const res = await fetch('/api/sessions/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(startPayload),
          });
          restStatus = res.status;
          const { parsed } = await readJsonSafe<StartSessionResponse>(res);
          if (res.ok && parsed?.session && parsed?.ownerToken) {
            data = parsed;
          } else if (parsed?.error) {
            throw new Error(parsed.error);
          }
        } catch (restErr) {
          if (restErr instanceof Error && restStatus >= 400 && restStatus < 500 && restStatus !== 404 && restStatus !== 405) {
            throw restErr;
          }
        }

        if (!data) {
          try {
            data = await startSessionViaWs(startPayload);
          } catch (wsErr) {
            if (restStatus > 0) {
              throw new Error(
                `Unable to reach the live tracking server (HTTP ${restStatus}). Please reload the page and try again.`
              );
            }
            throw wsErr instanceof Error
              ? wsErr
              : new Error('Unable to connect to the live tracking server.');
          }
        }

        ownerTokenRef.current = data.ownerToken;
        sessionIdRef.current = data.session.id;
        setActiveSessionId(data.session.id);

        clearWatchers();
        watchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            void pushPosition(pos);
          },
          (geoErr) => {
            if (geoErr.code === geoErr.PERMISSION_DENIED) {
              setPermissionState('denied');
              setErrorMessage('Location permission was revoked. Turn location access back on to keep sharing.');
              void stopTracking();
            }
          },
          {
            enableHighAccuracy: true,
            maximumAge: 1500,
            timeout: 15_000,
          }
        );

        // Keep session alive even when stationary at a light
        keepaliveTimerRef.current = window.setInterval(() => {
          if (lastPositionRef.current) {
            void pushPosition(lastPositionRef.current);
          }
        }, 25_000);

        return data.session;
      } catch (err) {
        if (typeof err === 'object' && err !== null && 'code' in err) {
          const geoErr = err as GeolocationPositionError;
          if (geoErr.code === geoErr.PERMISSION_DENIED) {
            setPermissionState('denied');
            setErrorMessage('Location permission is required. Please allow location access in your browser settings.');
          } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
            setErrorMessage('Device GPS signal is unavailable. Make sure Location is turned on.');
          } else {
            setErrorMessage('Timed out waiting for a GPS fix. Check that Location and internet are on.');
          }
        } else if (err instanceof Error) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage('Unable to start live tracking.');
        }
        return null;
      } finally {
        setIsStarting(false);
      }
    },
    [clearWatchers, name, pushPosition, startSessionViaWs, stopTracking]
  );

  // Cleanly end the broadcast if the broadcaster closes the browser tab
  useEffect(() => {
    const handlePageHide = () => {
      const sessionId = sessionIdRef.current;
      const ownerToken = ownerTokenRef.current;
      if (sessionId && ownerToken) {
        void fetch(`/api/sessions/${encodeURIComponent(sessionId)}/stop`, {
          method: 'POST',
          keepalive: true,
          headers: {
            Authorization: `Bearer ${ownerToken}`,
          },
        });
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      clearWatchers();
    };
  }, [clearWatchers]);

  return {
    name,
    setName,
    permissionState,
    isStarting,
    isStopping,
    isTracking: activeSessionId !== null,
    activeSessionId,
    errorMessage,
    setErrorMessage,
    startTracking,
    stopTracking,
  };
}
