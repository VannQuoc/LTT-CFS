'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapMouseEvent,
  Marker,
} from 'maplibre-gl';
import type * as MapLibreModule from 'maplibre-gl';
import type { PMTiles } from 'pmtiles';
import { useEffect, useRef, useState } from 'react';
import type { Basemap, GeoPoint, SchoolMap } from '@/shared/api/campus-client';
import {
  basemapStyle,
  type MapColors,
  type MapPlace,
  placesData,
  placesLayer,
  placesSource,
  selectedPaint,
} from './basemap-style';

type MapLibre = typeof MapLibreModule;
type Archive = PMTiles;

export type CampusMapProps = {
  basemap: Basemap;
  viewport: SchoolMap['viewport'];
  label: string;
  className?: string;
  places?: readonly MapPlace[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Chế độ chọn vị trí: chạm lên bản đồ hoặc kéo ghim để đặt điểm. */
  pick?: { value: GeoPoint | null; onChange: (point: GeoPoint) => void };
  /** Điểm mở bản đồ ở mức zoom `focusZoom` thay cho vùng nhìn của trường. */
  focus?: GeoPoint;
  /** Vị trí người xem, chỉ vẽ trên máy, không gửi đi đâu. */
  here?: GeoPoint | null;
  /** Khung đang nhìn sau mỗi lần kéo hoặc zoom (màn quản trị đặt vùng nhìn của trường). */
  onViewChange?: (view: NonNullable<SchoolMap['viewport']>) => void;
};

// Nạp MapLibre và giao thức pmtiles:// một lần cho cả phiên (đọc tiles bằng HTTP Range).
let runtime: Promise<{
  maplibre: MapLibre;
  archive: (url: string) => Archive;
}> | null = null;
function loadRuntime() {
  runtime ??= Promise.all([import('maplibre-gl'), import('pmtiles')]).then(
    ([maplibre, pmtiles]) => {
      // Bản đóng gói không tự tìm được file worker của MapLibre 6 (nó dò theo
      // import.meta.url), nên trỏ thẳng tới file worker mà bundler phát hành kèm.
      maplibre.setWorkerUrl(
        new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url)
          .href,
      );
      const protocol = new pmtiles.Protocol();
      maplibre.addProtocol('pmtiles', protocol.tile);
      const archives = new Map<string, Archive>();
      return {
        maplibre,
        archive(url: string) {
          let archive = archives.get(url);
          if (!archive) {
            archive = new pmtiles.PMTiles(url);
            protocol.add(archive);
            archives.set(url, archive);
          }
          return archive;
        },
      };
    },
  );
  return runtime;
}

function isDark() {
  const mode = document.documentElement.dataset.theme;
  return (
    mode === 'dark' ||
    (mode !== 'light' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  );
}

function themeColors(): MapColors {
  const css = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) =>
    css.getPropertyValue(name).trim() || fallback;
  return {
    accent: read('--color-accent', '#1f6feb'),
    ring: read('--color-bg', '#ffffff'),
    label: read('--color-fg', '#1b1b1b'),
  };
}

export default function CampusMap({
  basemap,
  viewport,
  label,
  className,
  places = [],
  selectedId = null,
  onSelect,
  pick,
  focus,
  here,
  onViewChange,
}: CampusMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const libRef = useRef<MapLibre | null>(null);
  const pinRef = useRef<Marker | null>(null);
  const hereRef = useRef<Marker | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // Giá trị mới nhất cho các trình nghe đăng ký một lần lúc tạo bản đồ.
  const latest = useRef({ places, selectedId, onSelect, pick, onViewChange });
  latest.current = { places, selectedId, onSelect, pick, onViewChange };

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let observer: MutationObserver | null = null;
    let sizer: ResizeObserver | null = null;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    let dark = isDark();
    const restyle = () => {
      if (!map || isDark() === dark) return;
      dark = isDark();
      const now = latest.current;
      map.setStyle(
        basemapStyle(basemap, dark, now.places, now.selectedId, themeColors()),
      );
    };

    void (async () => {
      try {
        const { maplibre, archive } = await loadRuntime();
        const header = await archive(basemap.tilesUrl).getHeader();
        if (cancelled || !container.current) return;
        libRef.current = maplibre;
        const tiles: [number, number, number, number] = [
          header.minLon,
          header.minLat,
          header.maxLon,
          header.maxLat,
        ];
        const start = latest.current.pick?.value ?? focus;
        map = new maplibre.Map({
          container: container.current,
          style: basemapStyle(
            basemap,
            dark,
            latest.current.places,
            latest.current.selectedId,
            themeColors(),
          ),
          maxBounds: tiles,
          minZoom: header.minZoom,
          maxZoom: basemap.maxZoom,
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
          ...(start
            ? { center: [start.lng, start.lat], zoom: basemap.focusZoom }
            : viewport
              ? {
                  bounds: [
                    viewport.west,
                    viewport.south,
                    viewport.east,
                    viewport.north,
                  ],
                }
              : {
                  center: [header.centerLon, header.centerLat],
                  zoom: header.centerZoom,
                }),
        });
        mapRef.current = map;
        map.touchZoomRotate.disableRotation();
        map.addControl(
          new maplibre.NavigationControl({ showCompass: false }),
          'top-right',
        );
        map.on('click', placesLayer, (event) => {
          const id = event.features?.[0]?.properties?.id;
          if (typeof id === 'string' && !latest.current.pick)
            latest.current.onSelect?.(id);
        });
        map.on('click', (event: MapMouseEvent) => {
          const { pick: picker, onSelect: select } = latest.current;
          if (picker) {
            picker.onChange({ lat: event.lngLat.lat, lng: event.lngLat.lng });
            return;
          }
          const hit = map?.queryRenderedFeatures(event.point, {
            layers: [placesLayer],
          });
          if (!hit?.length) select?.(null);
        });
        map.on('mouseenter', placesLayer, () => {
          if (map && !latest.current.pick)
            map.getCanvas().style.cursor = 'pointer';
        });
        map.on('mouseleave', placesLayer, () => {
          if (map) map.getCanvas().style.cursor = '';
        });
        map.on('error', (event) => {
          // Lỗi tiles hoặc font lẻ không làm hỏng bản đồ; chỉ báo khi không vẽ được gì.
          if (!map?.loaded() && /pmtiles|style/iu.test(String(event.error)))
            setFailed(true);
        });
        const emitView = () => {
          const bounds = map?.getBounds();
          if (bounds)
            latest.current.onViewChange?.({
              west: bounds.getWest(),
              south: bounds.getSouth(),
              east: bounds.getEast(),
              north: bounds.getNorth(),
            });
        };
        map.on('moveend', emitView);
        map.once('load', () => {
          if (cancelled) return;
          setReady(true);
          emitView();
        });
        observer = new MutationObserver(restyle);
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-theme'],
        });
        media.addEventListener('change', restyle);
        // MapLibre chỉ tự đo lại khi cửa sổ đổi cỡ; khung đổi cỡ (CSS tải muộn,
        // thanh bên đóng mở) thì phải báo cho nó.
        sizer = new ResizeObserver(() => map?.resize());
        sizer.observe(container.current);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      sizer?.disconnect();
      media.removeEventListener('change', restyle);
      pinRef.current = null;
      hereRef.current = null;
      mapRef.current = null;
      map?.remove();
    };
    // Chỉ tạo lại bản đồ khi đổi nguồn nền hoặc vùng nhìn; `focus` chỉ dùng lúc mở.
  }, [basemap, viewport]);

  // Cập nhật lớp quán khi tập quán hoặc quán đang chọn đổi (so theo nội dung,
  // không theo tham chiếu mảng, để không vẽ lại mỗi lần trang render).
  const placesKey = places
    .map((p) => p.id + '@' + p.location.lat + ',' + p.location.lng)
    .join('|');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map
      .getSource<GeoJSONSource>(placesSource)
      ?.setData(placesData(latest.current.places));
    const paint = selectedPaint(selectedId);
    map.setPaintProperty(placesLayer, 'circle-radius', paint.radius);
    map.setPaintProperty(placesLayer, 'circle-stroke-width', paint.stroke);
  }, [placesKey, selectedId, ready]);

  // Ghim vị trí đang chọn (kéo được) ở chế độ chọn vị trí.
  const value = pick?.value ?? null;
  useEffect(() => {
    const map = mapRef.current;
    const maplibre = libRef.current;
    if (!map || !maplibre || !ready) return;
    if (!value) {
      pinRef.current?.remove();
      pinRef.current = null;
      return;
    }
    if (!pinRef.current) {
      const pin = new maplibre.Marker({
        draggable: true,
        color: themeColors().accent,
      });
      pin.on('dragend', () => {
        const at = pin.getLngLat();
        latest.current.pick?.onChange({ lat: at.lat, lng: at.lng });
      });
      pinRef.current = pin.setLngLat([value.lng, value.lat]).addTo(map);
    } else pinRef.current.setLngLat([value.lng, value.lat]);
    if (!map.getBounds().contains([value.lng, value.lat]))
      map.easeTo({
        center: [value.lng, value.lat],
        zoom: Math.max(map.getZoom(), basemap.focusZoom),
      });
  }, [value, ready, basemap.focusZoom]);

  // Chấm vị trí người xem (chỉ trên máy).
  useEffect(() => {
    const map = mapRef.current;
    const maplibre = libRef.current;
    if (!map || !maplibre || !ready) return;
    if (!here) {
      hereRef.current?.remove();
      hereRef.current = null;
      return;
    }
    if (!hereRef.current) {
      const dot = document.createElement('span');
      dot.className = 'map-here';
      dot.setAttribute('aria-hidden', 'true');
      hereRef.current = new maplibre.Marker({ element: dot });
      hereRef.current.setLngLat([here.lng, here.lat]).addTo(map);
    } else hereRef.current.setLngLat([here.lng, here.lat]);
  }, [here, ready]);

  return (
    <div className={['campus-map', className].filter(Boolean).join(' ')}>
      <div
        ref={container}
        className="campus-map-canvas"
        role="region"
        aria-label={label}
        aria-busy={!ready && !failed ? true : undefined}
      />
      {failed && (
        <p className="campus-map-note" role="status">
          Chưa tải được bản đồ. Bạn vẫn có thể dùng danh sách bên dưới.
        </p>
      )}
    </div>
  );
}
