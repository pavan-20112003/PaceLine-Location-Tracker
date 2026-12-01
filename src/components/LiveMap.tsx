import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, LocateFixed } from 'lucide-react';
import type { PublicTrackerSession } from '../types/tracking';
import { formatSpeed } from '../utils/formatters';
import { getSpeedColorInfo } from '../utils/speedColor';

interface LiveMapProps {
  session: PublicTrackerSession | null;
  emptyTitle?: string;
  emptySubtitle?: string;
}

type MapStyleMode = 'voyager' | 'osm';

function createMarkerNode(session: PublicTrackerSession): HTMLElement {
  const speedInfo = getSpeedColorInfo(session.currentSpeedKmh);

  const root = document.createElement('div');
  root.className = 'flex flex-col items-center pointer-events-none select-none';
  root.style.transform = 'translate(-50%, -100%)';

  const card = document.createElement('div');
  card.className =
    'mb-1.5 px-2.5 py-1 rounded-xl bg-white/95 backdrop-blur-sm shadow-md border border-black/10 text-center max-w-[190px]';

  const topLine = document.createElement('div');
  topLine.className = 'flex items-center justify-center gap-1.5 whitespace-nowrap';

  const nameSpan = document.createElement('span');
  nameSpan.className = 'text-[11px] font-bold text-[#111C18] truncate max-w-[95px]';
  nameSpan.textContent = session.name;

  const sepSpan = document.createElement('span');
  sepSpan.className = 'text-[10px] text-[#4B5B55]';
  sepSpan.textContent = '·';

  const speedSpan = document.createElement('span');
  speedSpan.className = 'font-telemetry text-[11px] font-bold';
  speedSpan.style.color = speedInfo.hex;
  speedSpan.textContent = `${formatSpeed(session.currentSpeedKmh)} km/h`;

  topLine.appendChild(nameSpan);
  topLine.appendChild(sepSpan);
  topLine.appendChild(speedSpan);
  card.appendChild(topLine);

  if (session.placeName) {
    const placeLine = document.createElement('div');
    placeLine.className = 'text-[10px] text-[#4B5B55] truncate max-w-[170px] mt-0.5';
    placeLine.textContent = session.placeName;
    card.appendChild(placeLine);
  }

  const pinWrap = document.createElement('div');
  pinWrap.className = 'relative flex items-center justify-center w-8 h-8';

  const halo = document.createElement('div');
  halo.className = 'absolute inset-0 rounded-full';
  halo.style.backgroundColor = `${speedInfo.hex}38`;

  const core = document.createElement('div');
  core.className = 'relative w-4 h-4 rounded-full border-[3px] border-white shadow-md';
  core.style.backgroundColor = speedInfo.hex;

  pinWrap.appendChild(halo);
  pinWrap.appendChild(core);
  root.appendChild(card);
  root.appendChild(pinWrap);
  return root;
}

export function LiveMap({
  session,
  emptyTitle = 'Waiting for a live location',
  emptySubtitle = 'Once someone taps Track Me, their live position, street name, and speed-colored trail appear here.',
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const trailGroupRef = useRef<L.LayerGroup | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const lastCenteredIdRef = useRef<string | null>(null);
  const tileErrorsRef = useRef(0);

  const [mapStyle, setMapStyle] = useState<MapStyleMode>('voyager');
  const [followMode, setFollowMode] = useState(true);
  const followModeRef = useRef(true);
  followModeRef.current = followMode;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialLat = session ? session.lat : 20.5937;
    const initialLng = session ? session.lng : 78.9629;
    const initialZoom = session ? 16 : 4;

    const map = L.map(container, {
      center: [initialLat, initialLng],
      zoom: initialZoom,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    const trailGroup = L.layerGroup().addTo(map);
    trailGroupRef.current = trailGroup;
    mapRef.current = map;

    map.on('dragstart', () => {
      setFollowMode(false);
    });

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(container);

    // Ensure Leaflet measures container accurately after initial layout paint
    const paintTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 80);

    return () => {
      window.clearTimeout(paintTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      trailGroupRef.current = null;
      accuracyCircleRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Switch between Carto Voyager (Google-style light streets & names) and OpenStreetMap Standard (all paths & ways)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    tileErrorsRef.current = 0;

    const layer =
      mapStyle === 'voyager'
        ? L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
            subdomains: 'abcd',
            maxZoom: 20,
            attribution: '© OpenStreetMap · © CARTO',
          })
        : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '© OpenStreetMap contributors',
          });

    layer.on('tileerror', () => {
      tileErrorsRef.current += 1;
      if (mapStyle === 'voyager' && tileErrorsRef.current >= 4) {
        setMapStyle('osm');
      }
    });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [mapStyle]);

  // Update live marker, accuracy ring, and speed-colored trail segments
  useEffect(() => {
    const map = mapRef.current;
    const trailGroup = trailGroupRef.current;
    if (!map || !trailGroup) return;

    trailGroup.clearLayers();

    if (!session) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      if (accuracyCircleRef.current) {
        map.removeLayer(accuracyCircleRef.current);
        accuracyCircleRef.current = null;
      }
      lastCenteredIdRef.current = null;
      return;
    }

    const speedInfo = getSpeedColorInfo(session.currentSpeedKmh);
    const latLng: [number, number] = [session.lat, session.lng];

    // Draw speed-colored route path segments
    const points =
      session.trailPoints && session.trailPoints.length > 0
        ? session.trailPoints
        : session.trail.map(([lng, lat]) => ({
            lat,
            lng,
            speedKmh: session.currentSpeedKmh,
          }));

    if (points.length >= 2) {
      const fullCoords: [number, number][] = points.map((p) => [p.lat, p.lng]);
      L.polyline(fullCoords, {
        color: '#FFFFFF',
        weight: 8,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(trailGroup);

      for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1];
        const curr = points[i];
        const segColor = getSpeedColorInfo(curr.speedKmh).hex;
        L.polyline(
          [
            [prev.lat, prev.lng],
            [curr.lat, curr.lng],
          ],
          {
            color: segColor,
            weight: 5,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round',
          }
        ).addTo(trailGroup);
      }
    }

    // Accuracy halo
    if (session.accuracy && session.accuracy > 0) {
      const clampedRadius = Math.min(Math.max(session.accuracy, 10), 2000);
      if (!accuracyCircleRef.current) {
        accuracyCircleRef.current = L.circle(latLng, {
          radius: clampedRadius,
          color: speedInfo.hex,
          weight: 1.5,
          opacity: 0.4,
          fillColor: speedInfo.hex,
          fillOpacity: 0.12,
        }).addTo(map);
      } else {
        accuracyCircleRef.current.setLatLng(latLng);
        accuracyCircleRef.current.setRadius(clampedRadius);
        accuracyCircleRef.current.setStyle({
          color: speedInfo.hex,
          fillColor: speedInfo.hex,
        });
      }
    } else if (accuracyCircleRef.current) {
      map.removeLayer(accuracyCircleRef.current);
      accuracyCircleRef.current = null;
    }

    // Safe DOM marker
    const icon = L.divIcon({
      className: 'paceline-marker-icon',
      html: createMarkerNode(session),
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });

    if (!markerRef.current) {
      markerRef.current = L.marker(latLng, { icon, interactive: false }).addTo(map);
    } else {
      markerRef.current.setLatLng(latLng);
      markerRef.current.setIcon(icon);
    }

    const switchedTraveler = lastCenteredIdRef.current !== session.id;
    if (switchedTraveler) {
      lastCenteredIdRef.current = session.id;
      setFollowMode(true);
      map.flyTo(latLng, Math.max(map.getZoom(), 16), { duration: 0.65 });
    } else if (followModeRef.current) {
      map.panTo(latLng, { animate: true, duration: 0.45 });
    }
  }, [session]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map || !session) return;
    setFollowMode(true);
    map.flyTo([session.lat, session.lng], Math.max(map.getZoom(), 16), { duration: 0.5 });
  };

  return (
    <div className="relative w-full h-full flex-1 min-h-[340px] sm:min-h-[420px] lg:min-h-[520px] rounded-3xl overflow-hidden bg-[#E7ECEA] border border-black/[0.08]">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Map Style Switcher (Google-style Roads vs Detailed OSM Paths & Ways) */}
      <div className="absolute top-3 left-3 z-[400] flex items-center gap-1 p-1 rounded-2xl bg-white/94 backdrop-blur-md shadow-sm border border-black/[0.08]">
        <button
          type="button"
          onClick={() => setMapStyle('voyager')}
          className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            mapStyle === 'voyager'
              ? 'bg-[#CBECE3] text-[#06382E] font-semibold'
              : 'text-[#4B5B55] hover:text-[#111C18]'
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span>Google-style</span>
        </button>
        <button
          type="button"
          onClick={() => setMapStyle('osm')}
          className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            mapStyle === 'osm'
              ? 'bg-[#CBECE3] text-[#06382E] font-semibold'
              : 'text-[#4B5B55] hover:text-[#111C18]'
          }`}
        >
          <span>Paths &amp; Ways</span>
        </button>
      </div>

      {/* Speed Color Legend */}
      {session && (
        <div className="absolute bottom-3 left-3 z-[400] px-3 py-2 rounded-2xl bg-white/92 backdrop-blur-md shadow-sm border border-black/[0.08] flex items-center gap-3 text-[11px] text-[#4B5B55]">
          <span className="flex items-center gap-1 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0D6E5C]" />
            <span>&lt;15</span>
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8]" />
            <span>15–45</span>
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" />
            <span>45–80</span>
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" />
            <span>80+ km/h</span>
          </span>
        </div>
      )}

      {session && !followMode && (
        <button
          type="button"
          onClick={handleRecenter}
          className="absolute bottom-3 right-3 z-[400] min-h-[44px] px-4 py-2 rounded-2xl bg-white/95 backdrop-blur-md text-[#111C18] text-sm font-medium shadow-md border border-black/[0.08] flex items-center gap-2 hover:bg-[#EFF3F1] active:scale-[0.98] transition-all cursor-pointer"
        >
          <LocateFixed className="w-4 h-4 text-[#0D6E5C]" />
          <span className="whitespace-nowrap shrink-0">Re-center</span>
        </button>
      )}

      {!session && (
        <div className="absolute inset-0 z-[400] flex items-center justify-center p-6 pointer-events-none">
          <div className="max-w-sm rounded-3xl bg-white/92 backdrop-blur-md p-6 text-center shadow-sm border border-black/[0.07]">
            <p className="font-display text-base font-semibold text-[#111C18]">{emptyTitle}</p>
            <p className="mt-1.5 text-sm text-[#4B5B55] leading-relaxed">{emptySubtitle}</p>
          </div>
        </div>
      )}
    </div>
  );
}
