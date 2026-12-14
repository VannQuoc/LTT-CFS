import { layers, namedFlavor } from '@protomaps/basemaps';
import type {
  DataDrivenPropertyValueSpecification,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import type { Basemap, GeoPoint } from '@/shared/api/campus-client';

export type MapPlace = { id: string; name: string; location: GeoPoint };
export type MapColors = { accent: string; ring: string; label: string };

export const placesSource = 'places';
export const placesLayer = 'places-dot';
const vectorSource = 'protomaps';
// Lớp điểm quan tâm của OSM trùng với quán của mình và làm rối bản đồ.
const hiddenLayers = new Set(['pois']);

/** Bản đồ chỉ bật khi admin đã cấu hình đủ nguồn PMTiles và thư mục font, sprite. */
export function basemapReady(basemap: Basemap | undefined): basemap is Basemap {
  return Boolean(basemap?.tilesUrl && basemap.assetsUrl);
}

/** Quán đang chọn to hơn và viền dày hơn. */
export function selectedPaint(selectedId: string | null): {
  radius: DataDrivenPropertyValueSpecification<number>;
  stroke: DataDrivenPropertyValueSpecification<number>;
} {
  const selected = ['==', ['get', 'id'], selectedId ?? ''] as [
    '==',
    ['get', string],
    string,
  ];
  return {
    radius: ['case', selected, 10, 7],
    stroke: ['case', selected, 3, 2],
  };
}

export function placesData(places: readonly MapPlace[]) {
  return {
    type: 'FeatureCollection' as const,
    features: places.map((place) => ({
      type: 'Feature' as const,
      id: place.id,
      properties: { id: place.id, name: place.name },
      geometry: {
        type: 'Point' as const,
        coordinates: [place.location.lng, place.location.lat],
      },
    })),
  };
}

/**
 * Style hoàn toàn tự host: tiles, font và sprite đều lấy từ URL admin cấu hình
 * (`campus.map.basemap`), không gọi máy chủ bản đồ bên thứ ba nào, để vị trí
 * người xem không lộ ra ngoài (Plan 2 §5).
 */
export function basemapStyle(
  basemap: Basemap,
  dark: boolean,
  places: readonly MapPlace[],
  selectedId: string | null,
  colors: MapColors,
): StyleSpecification {
  const flavor = dark ? 'dark' : 'light';
  const paint = selectedPaint(selectedId);
  const placeLayers: LayerSpecification[] = [
    {
      id: placesLayer,
      type: 'circle',
      source: placesSource,
      paint: {
        'circle-color': colors.accent,
        'circle-radius': paint.radius,
        'circle-stroke-color': colors.ring,
        'circle-stroke-width': paint.stroke,
      },
    },
    {
      id: 'places-label',
      type: 'symbol',
      source: placesSource,
      minzoom: 15,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Medium'],
        'text-size': 12,
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
        'text-max-width': 10,
      },
      paint: {
        'text-color': colors.label,
        'text-halo-color': colors.ring,
        'text-halo-width': 1.5,
      },
    },
  ];
  return {
    version: 8,
    glyphs: basemap.assetsUrl + '/fonts/{fontstack}/{range}.pbf',
    sprite: basemap.assetsUrl + '/sprites/v4/' + flavor,
    sources: {
      [vectorSource]: {
        type: 'vector',
        url: 'pmtiles://' + basemap.tilesUrl,
        attribution:
          '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>',
      },
      [placesSource]: { type: 'geojson', data: placesData(places) },
    },
    layers: [
      ...layers(vectorSource, namedFlavor(flavor), { lang: 'vi' }).filter(
        (layer) => !hiddenLayers.has(layer.id),
      ),
      ...placeLayers,
    ] as LayerSpecification[],
  };
}
