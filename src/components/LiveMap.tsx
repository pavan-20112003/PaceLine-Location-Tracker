import { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import { LocateFixed } from 'lucide-react';
import type { PublicTrackerSession } from '../types/tracking';

interface LiveMapProps {
  session: PublicTrackerSession | null;
  emptyTitle?: string;
  emptySubtitle?: string;
}

const OPENFREEMAP_POSITRON_STYLE = 'https://tiles.openfreemap.org/styles/positron';

const OSM_RASTER_FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-tiles',
      type: 'raster',
      source: 'osm',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

function createCirclePolygon(lng: number, lat: number, radiusMeters: number, points = 36) {
  const coords: [number, number][] = [];
  const earthRadius = 6371008.8;
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const d = Math.min(Math.max(radiusMeters, 8), 2500) / earthRadius;

  for (let i = 0; i <= points; i++) {
    const bearing = (i * 2 * Math.PI) / points;
    const pLat = Math.asin(Math.sin(latRad) * Math.cos(d) + Math.cos(latRad) * Math.sin(d) * Math.cos(bearing));
    const pLng =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(d) * Math.cos(latRad),
        Math.cos(d) - Math.sin(latRad) * Math.sin(pLat)
      );
    coords.push([(pLng * 180) / Math.PI, (pLat * 180) / Math.PI]);
  }

  return {
    type: 'Feature' as const,
    properties: {},
    geometry: {
      type: 'Polygon' as const,
      coordinates: [coords],
    },
  };
}

function buildMarkerElement(label: string): HTMLDivElement {
  const root = document.createElement('div');
  root.className = 'flex flex-col items-center pointer-events-none select-none';

  const badge = document.createElement('div');
  badge.className =
    'px-2.5 py-0.5 mb-1.5 rounded-full bg-[#111C18] text-white text-[11px] font-semibold shadow-md whitespace-nowrap max-w-[140px] truncate';
  badge.textContent = label;

  const pinWrap = document.createElement('div');
  pinWrap.className = 'relative flex items-center justify-center w-9 h-9';

  const halo = document.createElement('div');
  halo.className = 'absolute inset-0 rounded-full bg-[#0D6E5C]/25';

  const core = document.createElement('div');
  core.className =
    'relative w-5 h-5 rounded-full bg-[#0D6E5C] border-[3px] border-white shadow-md flex items-center justify-center';

  pinWrap.appendChild(halo);
  pinWrap.appendChild(core);
  root.appendChild(badge);
  root.appendChild(pinWrap);
  return root;
}

export function LiveMap({
  session,
  emptyTitle = 'Waiting for a live location',
  emptySubtitle = 'Once someone taps Track Me, their position and route trail appear here.',
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const markerLabelRef = useRef<string>('');
  const styleLoadedRef = useRef(false);
  const fallbackAppliedRef = useRef(false);
  const lastCenteredIdRef = useRef<string | null>(null);

  const [followMode, setFollowMode] = useState(true);
  const followModeRef = useRef(true);
  followModeRef.current = followMode;

  const latestSessionRef = useRef<PublicTrackerSession | null>(session);
  latestSessionRef.current = session;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialCenter: [number, number] = session ? [session.lng, session.lat] : [78.4867, 17.385];
    const initialZoom = session ? 15.5 : 3.5;

    const map = new MapLibreMap({
      container,
      style: OPENFREEMAP_POSITRON_STYLE,
      center: initialCenter,
      zoom: initialZoom,
      attributionControl: { compact: true },
    });

    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    const ensureLayers = () => {
      if (!map.getSource('route-trail')) {
        map.addSource('route-trail', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: [] },
          },
        });

        map.addLayer({
          id: 'route-trail-casing',
          type: 'line',
          source: 'route-trail',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#FFFFFF',
            'line-width': 8,
            'line-opacity': 0.9,
          },
        });

        map.addLayer({
          id: 'route-trail-line',
          type: 'line',
          source: 'route-trail',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#0D6E5C',
            'line-width': 4.5,
            'line-opacity': 0.95,
          },
        });
      }

      if (!map.getSource('accuracy-halo')) {
        map.addSource('accuracy-halo', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });

        map.addLayer({
          id: 'accuracy-halo-fill',
          type: 'fill',
          source: 'accuracy-halo',
          paint: {
            'fill-color': '#0D6E5C',
            'fill-opacity': 0.12,
          },
        });

        map.addLayer({
          id: 'accuracy-halo-stroke',
          type: 'line',
          source: 'accuracy-halo',
          paint: {
            'line-color': '#0D6E5C',
            'line-width': 1.5,
            'line-opacity': 0.35,
          },
        });
      }
    };

    map.on('style.load', () => {
      styleLoadedRef.current = true;
      ensureLayers();
      const active = latestSessionRef.current;
      if (active) {
        const trailSource = map.getSource('route-trail') as GeoJSONSource | undefined;
        trailSource?.setData({
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: active.trail.length >= 2 ? active.trail : [],
          },
        });
        const haloSource = map.getSource('accuracy-halo') as GeoJSONSource | undefined;
        haloSource?.setData(
          active.accuracy && active.accuracy > 0
            ? {
                type: 'FeatureCollection',
                features: [createCirclePolygon(active.lng, active.lat, active.accuracy)],
              }
            : { type: 'FeatureCollection', features: [] }
        );
      }
    });

    map.on('error', () => {
      if (!styleLoadedRef.current && !fallbackAppliedRef.current) {
        fallbackAppliedRef.current = true;
        map.setStyle(OSM_RASTER_FALLBACK_STYLE);
      }
    });

    // If the user drags the map manually, pause auto-follow so they can inspect the area
    map.on('dragstart', () => {
      setFollowMode(false);
    });

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(container);

    mapRef.current = map;

    return () => {
      resizeObserver.disconnect();
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      styleLoadedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!session) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
        markerLabelRef.current = '';
      }
      if (styleLoadedRef.current) {
        const trailSource = map.getSource('route-trail') as GeoJSONSource | undefined;
        trailSource?.setData({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [] },
        });
        const haloSource = map.getSource('accuracy-halo') as GeoJSONSource | undefined;
        haloSource?.setData({ type: 'FeatureCollection', features: [] });
      }
      lastCenteredIdRef.current = null;
      return;
    }

    const lngLat: [number, number] = [session.lng, session.lat];

    if (!markerRef.current || markerLabelRef.current !== session.name) {
      if (markerRef.current) markerRef.current.remove();
      const el = buildMarkerElement(session.name);
      markerRef.current = new Marker({ element: el, anchor: 'bottom' }).setLngLat(lngLat).addTo(map);
      markerLabelRef.current = session.name;
    } else {
      markerRef.current.setLngLat(lngLat);
    }

    if (styleLoadedRef.current) {
      const trailSource = map.getSource('route-trail') as GeoJSONSource | undefined;
      trailSource?.setData({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: session.trail.length >= 2 ? session.trail : [],
        },
      });

      const haloSource = map.getSource('accuracy-halo') as GeoJSONSource | undefined;
      haloSource?.setData(
        session.accuracy && session.accuracy > 0
          ? {
              type: 'FeatureCollection',
              features: [createCirclePolygon(session.lng, session.lat, session.accuracy)],
            }
          : { type: 'FeatureCollection', features: [] }
      );
    }

    const switchedTraveler = lastCenteredIdRef.current !== session.id;
    if (switchedTraveler) {
      lastCenteredIdRef.current = session.id;
      setFollowMode(true);
      map.flyTo({
        center: lngLat,
        zoom: Math.max(map.getZoom(), 15.5),
        duration: 700,
        essential: true,
      });
    } else if (followModeRef.current) {
      map.easeTo({
        center: lngLat,
        duration: 450,
      });
    }
  }, [session]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map || !session) return;
    setFollowMode(true);
    map.flyTo({
      center: [session.lng, session.lat],
      zoom: Math.max(map.getZoom(), 15.5),
      duration: 500,
      essential: true,
    });
  };

  return (
    <div className="relative w-full h-full min-h-[280px] rounded-3xl overflow-hidden bg-[#E7ECEA] border border-black/[0.08]">
      <div ref={containerRef} className="w-full h-full" />

      {session && !followMode && (
        <button
          type="button"
          onClick={handleRecenter}
          className="absolute bottom-4 right-4 z-10 min-h-[44px] px-4 py-2 rounded-2xl bg-white/95 backdrop-blur-md text-[#111C18] text-sm font-medium shadow-md border border-black/[0.08] flex items-center gap-2 hover:bg-[#EFF3F1] active:scale-[0.98] transition-all cursor-pointer"
        >
          <LocateFixed className="w-4 h-4 text-[#0D6E5C]" />
          <span className="whitespace-nowrap shrink-0">Re-center</span>
        </button>
      )}

      {!session && (
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
          <div className="max-w-sm rounded-3xl bg-white/92 backdrop-blur-md p-6 text-center shadow-sm border border-black/[0.07]">
            <p className="font-display text-base font-semibold text-[#111C18]">{emptyTitle}</p>
            <p className="mt-1.5 text-sm text-[#4B5B55] leading-relaxed">{emptySubtitle}</p>
          </div>
        </div>
      )}
    </div>
  );
}
