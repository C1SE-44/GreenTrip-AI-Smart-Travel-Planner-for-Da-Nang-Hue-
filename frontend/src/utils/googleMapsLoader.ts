export interface GoogleMapsLatLngLiteral {
  lat: number;
  lng: number;
}

export interface GoogleMapsPolylineInstance {
  setMap(map: GoogleMapsMapInstance | null): void;
}

export interface GoogleMapsMarkerInstance {
  setMap(map: GoogleMapsMapInstance | null): void;
  addListener(eventName: string, handler: () => void): void;
}

export interface GoogleMapsBoundsInstance {
  extend(latLng: GoogleMapsLatLngLiteral): void;
}

export interface GoogleMapsMapInstance {
  setCenter(latLng: GoogleMapsLatLngLiteral): void;
  setZoom(zoom: number): void;
  getZoom(): number | undefined;
  panTo(latLng: GoogleMapsLatLngLiteral): void;
  fitBounds(bounds: GoogleMapsBoundsInstance, padding?: number | { top: number; right: number; bottom: number; left: number }): void;
}

export interface GoogleAccountsNamespace {
  id?: {
    initialize: (config: Record<string, unknown>) => void;
    renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
    prompt: () => void;
  };
}

export interface GoogleMapsNamespace {
  maps: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => GoogleMapsMapInstance;
    Polyline: new (opts: Record<string, unknown>) => GoogleMapsPolylineInstance;
    Marker: new (opts: Record<string, unknown>) => GoogleMapsMarkerInstance;
    LatLngBounds: new () => GoogleMapsBoundsInstance;
    SymbolPath?: { CIRCLE: unknown };
  };
  accounts?: GoogleAccountsNamespace;
}

declare global {
  interface Window {
    google?: GoogleMapsNamespace;
    __greenTripGoogleMapsPromise?: Promise<GoogleMapsNamespace>;
  }
}

export function getGoogleMapsApiKey(): string {
  const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
  const key = meta.env?.VITE_GOOGLE_MAPS_API_KEY;
  return typeof key === 'string' ? key.trim() : '';
}

export function loadGoogleMapsApi(): Promise<GoogleMapsNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Maps chỉ khả dụng trên trình duyệt.'));
  }
  if (window.google?.maps?.Map) {
    return Promise.resolve(window.google);
  }
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    return Promise.reject(new Error('Chưa cấu hình VITE_GOOGLE_MAPS_API_KEY để hiển thị Google Maps.'));
  }
  if (window.__greenTripGoogleMapsPromise) {
    return window.__greenTripGoogleMapsPromise;
  }

  window.__greenTripGoogleMapsPromise = new Promise<GoogleMapsNamespace>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-greentrip-google-maps="true"]');
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.google?.maps?.Map) resolve(window.google);
        else reject(new Error('Không thể khởi tạo Google Maps JavaScript API.'));
      });
      existing.addEventListener('error', () => reject(new Error('Không tải được Google Maps JavaScript API.')));
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&language=vi&region=VN`;
    script.async = true;
    script.defer = true;
    script.dataset.greentripGoogleMaps = 'true';
    script.onload = () => {
      if (window.google?.maps?.Map) {
        resolve(window.google);
      } else {
        window.__greenTripGoogleMapsPromise = undefined;
        reject(new Error('Không thể khởi tạo Google Maps JavaScript API.'));
      }
    };
    script.onerror = () => {
      window.__greenTripGoogleMapsPromise = undefined;
      reject(new Error('Không tải được Google Maps JavaScript API.'));
    };
    document.head.appendChild(script);
  });

  return window.__greenTripGoogleMapsPromise;
}

export function formatRouteDistanceKm(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0.0 km';
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatRouteDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 phút';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours} giờ ${remMinutes} phút` : `${hours} giờ`;
}
