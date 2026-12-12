export interface TileProviderConfig {
  id: string;
  label: string;
  url: string;
  attribution: string;
  subdomains?: string[];
  maxNativeZoom: number;
  maxZoom: number;
  keepBuffer: number;
  updateWhenIdle: boolean;
  updateWhenZooming: boolean;
  updateInterval: number;
  isCommercialSafe: boolean;
}

function readEnv(key: string): string | undefined {
  const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
  const val = meta.env?.[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

const STANDARD_TILE_OPTS = {
  maxNativeZoom: 19,
  maxZoom: 19,
  // Giữ keepBuffer=2 (mặc định Leaflet) để tránh prefetch hàng loạt tile ngoài khung nhìn
  keepBuffer: 2,
  updateWhenIdle: false,
  updateWhenZooming: false,
  updateInterval: 200,
} as const;

export const OSM_STANDARD_PROVIDER: TileProviderConfig = {
  id: 'osm',
  label: 'OpenStreetMap Chuẩn',
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  ...STANDARD_TILE_OPTS,
  isCommercialSafe: false,
};

export const HOT_OSM_PROVIDER: TileProviderConfig = {
  id: 'hot',
  label: 'Humanitarian OSM',
  url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
  subdomains: ['a', 'b', 'c'],
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, Tiles style by <a href="https://www.hotosm.org/">HOT</a>',
  ...STANDARD_TILE_OPTS,
  isCommercialSafe: false,
};

/**
 * Trả về danh sách các nguồn tile hợp lệ dựa trên biến môi trường hiện có.
 * Không hardcode API key; chỉ kích hoạt provider thương mại khi có key hợp lệ.
 */
export function getAvailableTileProviders(): TileProviderConfig[] {
  const providers: TileProviderConfig[] = [];

  const customUrl = readEnv('VITE_MAP_TILE_URL');
  if (customUrl) {
    providers.push({
      id: 'custom',
      label: readEnv('VITE_MAP_TILE_LABEL') || 'Bản đồ tùy chỉnh',
      url: customUrl,
      attribution:
        readEnv('VITE_MAP_TILE_ATTRIBUTION') ||
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      ...STANDARD_TILE_OPTS,
      isCommercialSafe: true,
    });
  }

  const maptilerKey = readEnv('VITE_MAPTILER_API_KEY');
  if (maptilerKey) {
    providers.push({
      id: 'maptiler',
      label: 'MapTiler Streets',
      url: `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${encodeURIComponent(maptilerKey)}`,
      attribution:
        '&copy; <a href="https://www.maptiler.com/copyright/">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      ...STANDARD_TILE_OPTS,
      isCommercialSafe: true,
    });
  }

  const stadiaKey = readEnv('VITE_STADIA_API_KEY');
  if (stadiaKey) {
    providers.push({
      id: 'stadia',
      label: 'Stadia Alidade Smooth',
      url: `https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png?api_key=${encodeURIComponent(stadiaKey)}`,
      attribution:
        '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      ...STANDARD_TILE_OPTS,
      maxNativeZoom: 20,
      maxZoom: 20,
      isCommercialSafe: true,
    });
  }

  const mapboxToken = readEnv('VITE_MAPBOX_ACCESS_TOKEN');
  if (mapboxToken) {
    providers.push({
      id: 'mapbox',
      label: 'Mapbox Streets',
      url: `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}?access_token=${encodeURIComponent(mapboxToken)}`,
      attribution:
        '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      ...STANDARD_TILE_OPTS,
      isCommercialSafe: true,
    });
  }

  // Giữ khả năng dùng OSM Standard cho môi trường dev/demo học thuật khi chưa cấu hình provider thương mại
  const preferred = readEnv('VITE_MAP_TILE_PROVIDER');
  if (providers.length === 0 || preferred === 'osm') {
    providers.push(OSM_STANDARD_PROVIDER);
  }

  // Chỉ bật HOT khi không bị tắt tường minh qua env (tránh dùng cho sản phẩm thương mại)
  if (readEnv('VITE_ENABLE_HOT_TILE_LAYER') !== 'false') {
    providers.push(HOT_OSM_PROVIDER);
  }

  return providers;
}

export function getPrimaryTileProvider(): TileProviderConfig {
  const providers = getAvailableTileProviders();
  return providers[0] || OSM_STANDARD_PROVIDER;
}
