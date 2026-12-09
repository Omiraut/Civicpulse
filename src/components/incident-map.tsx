'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { usePilot } from './pilot-context';

type Point = { lat: number; lng: number };

export default function IncidentMap({ point, onSelect }: { point?: Point; onSelect: (point: Point) => void }) {
  const { areas } = usePilot();
  const areaPolygons = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: areas.map(({ id, boundary }, index) => ({
      type: 'Feature' as const,
      properties: { id, color: ['#9ab8a1', '#b7c79d', '#9ebcc6'][index % 3] },
      geometry: boundary,
    })),
  }), [areas]);

  const mapBounds = useMemo<[number, number, number, number]>(() => [
    Math.min(...areas.map(({ bounds }) => bounds[0])),
    Math.min(...areas.map(({ bounds }) => bounds[1])),
    Math.max(...areas.map(({ bounds }) => bounds[2])),
    Math.max(...areas.map(({ bounds }) => bounds[3])),
   ], [areas]);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    try {
      const instance = new maplibregl.Map({
        container: container.current,
        bounds: mapBounds,
        fitBoundsOptions: { padding: 24 },
        attributionControl: false,
        dragRotate: false,
        scrollZoom: false,
        style: {
          version: 8,
          sources: { areas: { type: 'geojson', data: areaPolygons } },
          layers: [
            { id: 'background', type: 'background', paint: { 'background-color': '#edf0e7' } },
            { id: 'areas', source: 'areas', type: 'fill', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.75 } },
            { id: 'area-outlines', source: 'areas', type: 'line', paint: { 'line-color': '#486959', 'line-width': 1.5 } },
          ],
        },
      });
      map.current = instance;
      instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      instance.on('click', (event) => onSelect({ lng: event.lngLat.lng, lat: event.lngLat.lat }));
      areas.forEach(({ bounds: [west, south, east, north], mapLabel }) => {
        const element = document.createElement('span');
        element.textContent = mapLabel;
        element.className = 'map-label';
        new maplibregl.Marker({ element }).setLngLat([(west + east) / 2, (south + north) / 2]).addTo(instance);
      });
      return () => { marker.current?.remove(); marker.current = null; instance.remove(); map.current = null; };
    } catch {
      setError(true);
    }
  }, [onSelect, areas, areaPolygons, mapBounds]);

  useEffect(() => {
    if (!map.current) return;
    marker.current?.remove();
    marker.current = point ? new maplibregl.Marker({ color: '#204b36' }).setLngLat([point.lng, point.lat]).addTo(map.current) : null;
  }, [point]);

  return error ? <p className="field-help">The map is unavailable on this device. Select an area or enter a landmark.</p>
    : <div ref={container} className="incident-map" aria-label="Map of fictional pilot areas" />;
}
