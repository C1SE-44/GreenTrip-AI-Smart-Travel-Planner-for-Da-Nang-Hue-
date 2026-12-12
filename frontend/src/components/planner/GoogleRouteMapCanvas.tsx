import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Plus, Minus, LocateFixed } from 'lucide-react';
import {
  loadGoogleMapsApi,
  type GoogleMapsMapInstance,
  type GoogleMapsMarkerInstance,
  type GoogleMapsNamespace,
  type GoogleMapsPolylineInstance,
} from '@/utils/googleMapsLoader';
import type { RouteStop, RouteTransportMode } from '@/services/itineraryService';

export interface GoogleRouteLegOverlay {
  index: number;
  geometry: [number, number][]; // [lat, lng]
  color: string;
  weight: number;
  dashed?: boolean;
}

interface GoogleRouteMapCanvasProps {
  stops: RouteStop[];
  legs: GoogleRouteLegOverlay[];
  focusedPositions?: [number, number][] | null;
  selectedStopId?: string | null;
  onSelectStop?: (stop: RouteStop) => void;
  transportMode: RouteTransportMode;
  plannerControls?: boolean;
  onRecenterReady?: (recenterFn: () => void) => void;
}

export default function GoogleRouteMapCanvas({
  stops,
  legs,
  focusedPositions,
  selectedStopId,
  onSelectStop,
  plannerControls = false,
  onRecenterReady,
}: GoogleRouteMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapsMapInstance | null>(null);
  const gMapsRef = useRef<GoogleMapsNamespace | null>(null);
  const polylinesRef = useRef<GoogleMapsPolylineInstance[]>([]);
  const markersRef = useRef<GoogleMapsMarkerInstance[]>([]);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let active = true;
    loadGoogleMapsApi()
      .then((gMaps) => {
        if (!active || !containerRef.current) return;
        gMapsRef.current = gMaps;
        if (!mapRef.current) {
          const initialCenter =
            stops.length > 0 && Number.isFinite(stops[0].latitude) && Number.isFinite(stops[0].longitude)
              ? { lat: stops[0].latitude, lng: stops[0].longitude }
              : { lat: 16.0544, lng: 108.2022 };
          mapRef.current = new gMaps.maps.Map(containerRef.current, {
            center: initialCenter,
            zoom: 13,
            disableDefaultUI: true,
            zoomControl: false,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
            clickableIcons: true,
          });
        }
        setMapError(null);
        setMapReady(true);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setMapError(err instanceof Error ? err.message : 'Không tải được Google Maps.');
      });
    return () => {
      active = false;
    };
  }, []);

  const fitToRoute = React.useCallback(() => {
    const map = mapRef.current;
    const gMaps = gMapsRef.current;
    if (!map || !gMaps) return;
    const points: [number, number][] = [];
    legs.forEach((leg) => leg.geometry.forEach((pt) => points.push(pt)));
    stops.forEach((s) => {
      if (Number.isFinite(s.latitude) && Number.isFinite(s.longitude)) {
        points.push([s.latitude, s.longitude]);
      }
    });
    if (points.length === 0) return;
    if (points.length === 1) {
      map.panTo({ lat: points[0][0], lng: points[0][1] });
      map.setZoom(15);
      return;
    }
    const bounds = new gMaps.maps.LatLngBounds();
    points.forEach(([lat, lng]) => bounds.extend({ lat, lng }));
    map.fitBounds(bounds, { top: 64, right: 48, bottom: 72, left: 48 });
  }, [legs, stops]);

  useEffect(() => {
    onRecenterReady?.(fitToRoute);
  }, [fitToRoute, onRecenterReady]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !gMapsRef.current) return;
    const map = mapRef.current;
    const gMaps = gMapsRef.current;

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];

    legs.forEach((leg) => {
      if (leg.geometry.length < 2) return;
      const path = leg.geometry.map(([lat, lng]) => ({ lat, lng }));
      // White halo casing for clear contrast on Google Maps
      const halo = new gMaps.maps.Polyline({
        path,
        strokeColor: '#FFFFFF',
        strokeOpacity: 0.92,
        strokeWeight: leg.weight + 4,
        zIndex: 1,
        map,
      });
      const mainLine = new gMaps.maps.Polyline({
        path,
        strokeColor: leg.color,
        strokeOpacity: focusedPositions && focusedPositions.length >= 2 ? 0.35 : 0.95,
        strokeWeight: leg.weight,
        zIndex: 2,
        map,
      });
      polylinesRef.current.push(halo, mainLine);
    });

    if (focusedPositions && focusedPositions.length >= 2) {
      const fPath = focusedPositions.map(([lat, lng]) => ({ lat, lng }));
      const fHalo = new gMaps.maps.Polyline({
        path: fPath,
        strokeColor: '#FFFFFF',
        strokeOpacity: 0.98,
        strokeWeight: 10,
        zIndex: 4,
        map,
      });
      const fMain = new gMaps.maps.Polyline({
        path: fPath,
        strokeColor: '#1a73e8',
        strokeOpacity: 1,
        strokeWeight: 6,
        zIndex: 5,
        map,
      });
      polylinesRef.current.push(fHalo, fMain);
    }

    stops.forEach((stop, index) => {
      if (!Number.isFinite(stop.latitude) || !Number.isFinite(stop.longitude)) return;
      const isStart = index === 0;
      const isEnd = index === stops.length - 1 && stops.length > 1;
      const isSelected = selectedStopId === stop.poi_id;
      const marker = new gMaps.maps.Marker({
        position: { lat: stop.latitude, lng: stop.longitude },
        map,
        title: `${stop.order}. ${stop.name}`,
        label: {
          text: String(stop.order),
          color: '#FFFFFF',
          fontWeight: '700',
          fontSize: '12px',
        },
        icon: gMaps.maps.SymbolPath
          ? {
              path: gMaps.maps.SymbolPath.CIRCLE,
              scale: isSelected ? 15 : 12,
              fillColor: isStart ? '#1a73e8' : isEnd ? '#EA4335' : '#047857',
              fillOpacity: 1,
              strokeColor: '#FFFFFF',
              strokeWeight: 2.5,
            }
          : undefined,
        zIndex: isSelected ? 20 : 10,
      });
      if (onSelectStop) {
        marker.addListener('click', () => onSelectStop(stop));
      }
      markersRef.current.push(marker);
    });

    fitToRoute();
  }, [mapReady, stops, legs, focusedPositions, selectedStopId, onSelectStop, fitToRoute]);

  if (mapError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-stone-50 p-6 text-center">
        <AlertCircle size={24} className="text-red-600" />
        <p className="text-sm font-semibold text-stone-900">Không thể hiển thị Google Maps</p>
        <p className="max-w-md text-xs text-stone-600">{mapError}</p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" aria-label="Bản đồ lộ trình Google Maps" />
      {!plannerControls && (
        <div className="pointer-events-auto absolute bottom-5 right-3 z-20 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => {
              const map = mapRef.current;
              if (map) map.setZoom((map.getZoom() ?? 13) + 1);
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 bg-white text-stone-700 shadow-md hover:bg-stone-50"
            title="Phóng to"
            aria-label="Phóng to"
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            onClick={() => {
              const map = mapRef.current;
              if (map) map.setZoom(Math.max(3, (map.getZoom() ?? 13) - 1));
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 bg-white text-stone-700 shadow-md hover:bg-stone-50"
            title="Thu nhỏ"
            aria-label="Thu nhỏ"
          >
            <Minus size={16} />
          </button>
          <button
            type="button"
            onClick={fitToRoute}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 bg-white text-stone-700 shadow-md hover:bg-stone-50"
            title="Căn giữa toàn tuyến"
            aria-label="Căn giữa toàn tuyến"
          >
            <LocateFixed size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
