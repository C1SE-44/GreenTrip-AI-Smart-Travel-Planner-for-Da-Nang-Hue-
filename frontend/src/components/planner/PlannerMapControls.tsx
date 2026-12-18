import { createPortal } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { Crosshair, Layers, LocateFixed, Minus, Plus, X } from 'lucide-react';
import { plannerScopeNeedsFit } from './plannerMapScope';

type MapStyle = 'street' | 'satellite';
interface Preferences { style: MapStyle; setStyle: (style: MapStyle) => void; markers: boolean; setMarkers: (visible: boolean) => void; }
const PreferencesContext = createContext<Preferences | null>(null);

/** Keep presentation preferences when the existing point/route engine changes. */
export function PlannerMapControlProvider({ children }: { children: ReactNode }) {
  const [style, setStyle] = useState<MapStyle>('street');
  const [markers, setMarkers] = useState(true);
  return <PreferencesContext.Provider value={{ style, setStyle, markers, setMarkers }}>{children}</PreferencesContext.Provider>;
}

export default function PlannerMapControls({ locations, baseTileUrl, onLocateUser, status, scopeKey = '', isVisible = true, selection }: {
  locations: [number, number][];
  baseTileUrl: string;
  onLocateUser?: () => void;
  status?: ReactNode;
  scopeKey?: string;
  isVisible?: boolean;
  selection?: { id: string; point: [number, number] } | null;
}) {
  const map = useMap();
  const preferences = useContext(PreferencesContext);
  const [open, setOpen] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [tilesLoading, setTilesLoading] = useState(false);
  const [coverage, setCoverage] = useState({ total: 0, visible: 0, height: 0, key: '', bounds: '' });
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const valid = locations.filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180);
  const locationsRef = useRef(valid);
  locationsRef.current = valid;
  const coordinateKey = [...new Set(valid.map((point) => point.join(',')))].sort().join('|');
  const fittedScope = useRef('');
  const fittedCoordinates = useRef('');
  const fittedSize = useRef('');
  const requestedScope = useRef('');
  const previousSelection = useRef<string | null>(null);
  requestedScope.current = scopeKey + ':' + coordinateKey;
  const style = preferences?.style ?? 'street';
  const markers = preferences?.markers ?? true;

  const reportCoverage = useCallback(() => {
    const points = locationsRef.current;
    const bounds = map.getBounds();
    const visible = points.filter((point) => bounds.contains(point)).length;
    const key = [...new Set(points.map((point) => point.join(',')))].sort().join('|');
    const box = bounds.toBBoxString();
    setCoverage((previous) => previous.total === points.length && previous.visible === visible && previous.height === map.getSize().y && previous.key === key && previous.bounds === box ? previous : { total: points.length, visible, height: map.getSize().y, key, bounds: box });
  }, [map]);
  const fit = useCallback(() => {
    const container = map.getContainer();
    const points = locationsRef.current;
    if (!container.isConnected || !container.clientWidth || !container.clientHeight || !points.length || container.getClientRects().length === 0) return;
    // Stop a previous camera animation before a resize/scope fit, not the routing engine.
    map.stop();
    map.invalidateSize({ pan: false });
    if (points.length === 1) map.setView(points[0], 14, { animate: false });
    else map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [44, 76], paddingBottomRight: [72, 76], maxZoom: 16, animate: false });
    fittedCoordinates.current = [...new Set(points.map((point) => point.join(',')))].sort().join('|');
    fittedScope.current = requestedScope.current;
    fittedSize.current = container.clientWidth + ':' + container.clientHeight;
    reportCoverage();
  }, [map, reportCoverage]);

  useEffect(() => {
    const node = root.current;
    if (node) { L.DomEvent.disableClickPropagation(node); L.DomEvent.disableScrollPropagation(node); }
  }, []);

  useEffect(() => {
    if (!isVisible) {
      fittedScope.current = '';
      return;
    }
    const timer = setTimeout(() => {
      if (requestedScope.current !== fittedScope.current) fit();
      else { map.invalidateSize({ pan: false }); reportCoverage(); }
    }, 0);
    // The calendar/list transition may change Leaflet's pane offset after its initial fit.
    // Recheck once the workspace transition has settled, without overriding later manual panning.
    const settledTimer = setTimeout(() => {
      const container = map.getContainer();
      if (!container.isConnected || !container.clientWidth || !container.clientHeight) return;
      map.invalidateSize({ pan: false });
      const bounds = map.getBounds();
      if (locationsRef.current.some((point) => !bounds.contains(point))) fit();
      else reportCoverage();
    }, 350);
    return () => { clearTimeout(timer); clearTimeout(settledTimer); };
  }, [fit, coordinateKey, scopeKey, isVisible, map, reportCoverage]);
  useEffect(() => {
    const changed = previousSelection.current !== (selection?.id || null);
    previousSelection.current = selection?.id || null;
    if (!changed || !selection || !isVisible || fittedScope.current !== requestedScope.current) return;
    map.panInside(selection.point, { paddingTopLeft: [40, 40], paddingBottomRight: [Math.min(210, map.getSize().x * .45), 90], animate: false });
  }, [selection, isVisible, map]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const node = map.getContainer();
        if (!node.isConnected || !node.clientWidth || !node.clientHeight) {
          fittedSize.current = '';
          return;
        }
        const size = node.clientWidth + ':' + node.clientHeight;
        map.invalidateSize({ pan: false });
        if (plannerScopeNeedsFit(fittedScope.current, requestedScope.current, fittedSize.current, size)) fit();
        else reportCoverage();
      }, 100);
    });
    observer.observe(map.getContainer());
    map.on('moveend', reportCoverage);
    return () => { clearTimeout(timer); observer.disconnect(); map.off('moveend', reportCoverage); };
  }, [map, fit, reportCoverage]);

  useEffect(() => {
    const url = style === 'satellite' ? baseTileUrl.replace('lyrs=m', 'lyrs=y') : baseTileUrl;
    const layers: L.TileLayer[] = [];
    let failed = false;
    const onLoading = () => { failed = false; setTileError(false); setTilesLoading(true); };
    const onError = () => { failed = true; setTileError(true); };
    const onLoad = () => { setTilesLoading(false); if (!failed) setTileError(false); };
    map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer) {
        layers.push(layer); layer.on('loading', onLoading); layer.on('tileerror', onError); layer.on('load', onLoad); layer.setUrl(url);
      }
    });
    setTilesLoading(layers.some((layer) => layer.isLoading()));
    return () => { layers.forEach((layer) => { layer.off('loading', onLoading); layer.off('tileerror', onError); layer.off('load', onLoad); }); };
  }, [map, style, baseTileUrl]);

  useEffect(() => {
    const pane = map.getPane('markerPane');
    if (pane) pane.style.visibility = markers ? '' : 'hidden';
    return () => { if (pane) pane.style.visibility = ''; };
  }, [map, markers]);

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const pointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', pointer); document.removeEventListener('keydown', key); };
  }, [open]);

  return <div ref={root} className="planner-map-utilities" role="group" aria-label="Điều khiển bản đồ"
    data-location-count={coverage.total} data-locations-in-view={coverage.visible} data-coordinate-key={coordinateKey} data-fitted-coordinate-key={fittedCoordinates.current} data-map-scope={scopeKey} data-map-bounds={coverage.bounds} style={{ '--planner-map-height': `${coverage.height || 350}px` } as CSSProperties}
    onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
    {open && <div className="planner-map-options" role="dialog" aria-label="Tùy chọn bản đồ">
      <header><strong>Tùy chọn bản đồ</strong><button ref={closeButton} type="button" aria-label="Đóng tùy chọn bản đồ" onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={16} /></button></header>
      <fieldset><legend>Nền bản đồ</legend>
        <label><input type="radio" name="planner-map-style" checked={style === 'street'} onChange={() => preferences?.setStyle('street')} />Đường phố</label>
        <label><input type="radio" name="planner-map-style" checked={style === 'satellite'} onChange={() => preferences?.setStyle('satellite')} />Vệ tinh</label>
      </fieldset>
      <label><input type="checkbox" checked={markers} onChange={(event) => preferences?.setMarkers(event.target.checked)} />Hiện các điểm trên bản đồ</label>
      {onLocateUser && <button type="button" className="planner-map-option-action" onClick={() => { setOpen(false); onLocateUser(); }}>Vị trí của tôi</button>}
    </div>}
    {(status || tileError || tilesLoading || (valid.length > 0 && fittedCoordinates.current !== coordinateKey)) && createPortal(
      <div className="planner-map-status" role="status" onClick={(event) => event.stopPropagation()}>
        {status || (tileError ? <>Nền bản đồ chưa tải đủ. <button type="button" onClick={() => { setTileError(false); map.eachLayer((layer) => { if (layer instanceof L.TileLayer) layer.redraw(); }); }}>Thử lại</button></> : fittedCoordinates.current !== coordinateKey ? 'Đang căn khung các địa điểm…' : 'Đang tải nền bản đồ…')}
      </div>, map.getContainer())}
    <button ref={trigger} type="button" className="planner-map-utility" aria-label="Tùy chọn bản đồ" title="Tùy chọn bản đồ" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((previous) => !previous)}><Layers size={18} aria-hidden="true" /></button>
    {onLocateUser && <button type="button" className="planner-map-utility" aria-label="Vị trí của tôi" title="Định vị vị trí của tôi" onClick={onLocateUser}><LocateFixed size={18} aria-hidden="true" /></button>}
    <button type="button" className="planner-map-utility" aria-label="Căn vừa các địa điểm" title="Căn vừa các địa điểm đang xem" onClick={fit} disabled={!valid.length}><Crosshair size={18} aria-hidden="true" /></button>
    <button type="button" className="planner-map-utility" aria-label="Phóng to bản đồ" title="Phóng to" onClick={() => map.zoomIn()}><Plus size={18} aria-hidden="true" /></button>
    <button type="button" className="planner-map-utility" aria-label="Thu nhỏ bản đồ" title="Thu nhỏ" onClick={() => map.zoomOut()}><Minus size={18} aria-hidden="true" /></button>
  </div>;
}
