import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import * as L from 'leaflet';
import type { GroupedTrail, LayerId, TrackFeature } from '../types/trails';
import { downsample, haversineKm, markerFromLabel } from '../utils/trails';

export const useTrailMap = (onTrailSelected?: () => void) => {
  const isLoading = ref(true);
  const trails = ref<GroupedTrail[]>([]);
  const selectedTrail = ref<GroupedTrail | null>(null);
  const activeLayer = ref<LayerId>('light');
  const baseUrl = import.meta.env.BASE_URL;

  let map: L.Map | null = null;
  let baseLayer: L.TileLayer | null = null;
  let userMarker: L.CircleMarker | null = null;
  let elevationMarker: L.CircleMarker | null = null;
  const groupPolylines = new Map<number, L.Polyline[]>();

  const createTileLayer = (id: LayerId): L.TileLayer => {
    if (id === 'topo') {
      return L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: '© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)',
      });
    }
    if (id === 'satellite') {
      return L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: '© Esri, Maxar, Earthstar Geographics',
      });
    }
    return L.tileLayer('https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}{r}.{ext}', {
      maxZoom: 20,
      attribution: '© Stadia Maps © OpenMapTiles © OpenStreetMap',
      ext: 'png',
    } as L.TileLayerOptions);
  };

  const applyMapStyles = (activeGroupId: number | null) => {
    groupPolylines.forEach((polylines, groupId) => {
      const isActive = activeGroupId === groupId;
      const isDimmed = activeGroupId !== null && !isActive;
      polylines.forEach((polyline) => {
        polyline.setStyle({ weight: isActive ? 6 : isDimmed ? 2.5 : 3.5, opacity: isDimmed ? 0.3 : 0.95 });
        if (isActive) polyline.bringToFront();
      });
    });
  };

  const updateTrailParam = (groupId?: number) => {
    const url = new URL(window.location.href);
    if (groupId === undefined) url.searchParams.delete('trail');
    else url.searchParams.set('trail', String(groupId));
    window.history.replaceState({}, '', url.toString());
  };

  const selectTrail = (trail: GroupedTrail) => {
    selectedTrail.value = trail;
    onTrailSelected?.();
    applyMapStyles(trail.groupId);
    const polylines = groupPolylines.get(trail.groupId);
    if (map && polylines?.length) {
      map.fitBounds(L.featureGroup(polylines).getBounds(), {
        paddingTopLeft: window.innerWidth > 768 ? [400, 48] : [24, 24],
        paddingBottomRight: window.innerWidth > 768 ? [48, 48] : [24, 300],
        maxZoom: 15,
      });
    }
    updateTrailParam(trail.groupId);
  };

  const clearSelection = () => {
    selectedTrail.value = null;
    if (elevationMarker && map) map.removeLayer(elevationMarker);
    elevationMarker = null;
    applyMapStyles(null);
    updateTrailParam();
  };

  const highlightGroup = (groupId: number) => {
    if (!selectedTrail.value) applyMapStyles(groupId);
  };

  const resetHoverHighlight = () => {
    if (!selectedTrail.value) applyMapStyles(null);
  };

  const switchBaseLayer = (id: LayerId) => {
    if (!map || activeLayer.value === id) return;
    if (baseLayer) map.removeLayer(baseLayer);
    baseLayer = createTileLayer(id).addTo(map);
    baseLayer.bringToBack();
    activeLayer.value = id;
  };

  const zoomIn = () => map?.zoomIn();
  const zoomOut = () => map?.zoomOut();

  const locateUser = () => {
    if (!map || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((position) => {
      if (!map) return;
      const [latitude, longitude] = [position.coords.latitude, position.coords.longitude];
      if (!userMarker) {
        userMarker = L.circleMarker([latitude, longitude], {
          radius: 7, color: '#ffffff', weight: 2.5, fillColor: '#2563eb', fillOpacity: 1,
        }).addTo(map);
      } else userMarker.setLatLng([latitude, longitude]);
      map.setView([latitude, longitude], 14);
    });
  };

  const elevationProfile = computed(() => selectedTrail.value?.elevationProfile ?? []);

  const elevationHover = (ratio: number) => {
    const profile = elevationProfile.value;
    if (!map || profile.length < 2) return null;
    const targetDistance = ratio * (profile.at(-1)?.distKm ?? 1);
    const closest = profile.reduce((best, point) =>
      Math.abs(point.distKm - targetDistance) < Math.abs(best.distKm - targetDistance) ? point : best
    );
    if (!elevationMarker) {
      elevationMarker = L.circleMarker([closest.lat, closest.lon], {
        radius: 7, color: '#ffffff', weight: 2, fillColor: '#2563eb', fillOpacity: 1,
      }).addTo(map);
    } else elevationMarker.setLatLng([closest.lat, closest.lon]);
    return closest;
  };

  const clearElevationHover = () => {
    if (elevationMarker && map) map.removeLayer(elevationMarker);
    elevationMarker = null;
  };

  const fetchTracks = async (): Promise<TrackFeature[]> => {
    try {
      isLoading.value = true;
      const response = await fetch(`${baseUrl}data/tracks.geojson`);
      if (!response.ok) throw new Error(`Failed to fetch tracks: ${response.status}`);
      const data = await response.json() as { features?: TrackFeature[] };
      return data.features ?? [];
    } catch (error) {
      console.error('Error fetching tracks:', error);
      return [];
    } finally {
      isLoading.value = false;
    }
  };

  onMounted(async () => {
    const features = await fetchTracks();
    const container = document.getElementById('map');
    if (!container) return;
    map = L.map(container, { preferCanvas: true, zoomControl: false }).setView([41.6938, 44.8015], 12);
    baseLayer = createTileLayer('light').addTo(map);
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);

    const groupedMap = new Map<number, GroupedTrail>();
    features.forEach((feature) => {
      if (!feature.geometry || !Array.isArray(feature.geometry.coordinates)) return;
      const rawSegments = feature.geometry.type === 'MultiLineString'
        ? feature.geometry.coordinates as unknown as number[][][]
        : [feature.geometry.coordinates as unknown as number[][]];
      const segments = rawSegments
        .map((segment) => segment.filter((coordinate) =>
          Array.isArray(coordinate) && coordinate.length >= 2 &&
          typeof coordinate[0] === 'number' && typeof coordinate[1] === 'number' &&
          !Number.isNaN(coordinate[0]) && !Number.isNaN(coordinate[1])
        ))
        .filter((segment) => segment.length >= 2);
      if (!segments.length) {
        console.warn('Skipping track feature with invalid geometry:', feature);
        return;
      }

      const properties = feature.properties;
      const groupId = properties.groupId;
      const marker = markerFromLabel(properties.label ?? '', baseUrl);
      const elevationLoss = properties.track_info?.elevation_loss_m ?? properties.elevation_loss_m ?? null;
      const firstPoint = segments[0][0];
      if (!groupedMap.has(groupId)) {
        groupedMap.set(groupId, {
          groupId, name: properties.name || 'Unnamed Trail', description: properties.description || '',
          distance: properties.distance || 0, color: properties.color || '#2563eb',
          ...marker, segments: [], startPoint: [firstPoint[1], firstPoint[0]],
          elevationProfile: [], elevationGain: null, elevationLoss,
          minEle: null, maxEle: null,
        });
      }
      const trail = groupedMap.get(groupId)!;
      if (!trail.description && properties.description) trail.description = properties.description;

      segments.forEach((segment) => {
        const points = segment.map((coordinate) => coordinate.length >= 3
          ? [coordinate[1], coordinate[0], coordinate[2]] as [number, number, number]
          : [coordinate[1], coordinate[0]] as [number, number]);
        trail.segments.push({ name: properties.name, points });
        const latLngPoints = points.map(([lat, lon]) => [lat, lon] as [number, number]);
        const hitbox = L.polyline(latLngPoints, { color: '#000', weight: 72, opacity: 0, interactive: true, className: 'trail-hitbox' }).addTo(map!);
        if (!groupPolylines.has(groupId)) groupPolylines.set(groupId, []);
        groupPolylines.get(groupId)!.push(L.polyline(latLngPoints, { color: trail.color, weight: 3.5, opacity: 0.95 }).addTo(map!));
        hitbox.on('click', () => {
          const target = trails.value.find((item) => item.groupId === groupId);
          console.log('Trail clicked:', target?.name);
          if (target) selectTrail(target);
        });
      });
    });

    groupedMap.forEach((trail) => {
      const points = trail.segments.flatMap((segment) => segment.points);
      if (!points.some((point) => point.length >= 3 && typeof point[2] === 'number')) return;
      let cumulativeDistance = 0;
      let gain = 0;
      let minElevation = Infinity;
      let maxElevation = -Infinity;
      const samples = points.map((point, index) => {
        const elevation = point[2] ?? 0;
        if (index > 0) {
          const previous = points[index - 1];
          cumulativeDistance += haversineKm(previous[0], previous[1], point[0], point[1]);
          const difference = elevation - (previous[2] ?? elevation);
          if (difference > 1.5) gain += difference;
        }
        minElevation = Math.min(minElevation, elevation);
        maxElevation = Math.max(maxElevation, elevation);
        return { distKm: cumulativeDistance, ele: elevation, lat: point[0], lon: point[1] };
      });
      trail.elevationProfile = downsample(samples, 80);
      trail.elevationGain = Math.round(gain);
      trail.minEle = Math.round(minElevation);
      trail.maxEle = Math.round(maxElevation);
    });

    groupedMap.forEach((trail) => {
      if (!trail.startPoint) return;
      L.circleMarker(trail.startPoint, {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: trail.color,
        fillOpacity: 1,
        className: 'trail-start-marker',
      }).addTo(map!).bindTooltip(trail.name, { direction: 'top', offset: [0, -8] }).on('click', () => selectTrail(trail));
    });

    trails.value = Array.from(groupedMap.values());
    const trailParam = new URLSearchParams(window.location.search).get('trail');
    if (trailParam) {
      const matched = trails.value.find((trail) => String(trail.groupId) === trailParam);
      if (matched) selectTrail(matched);
    }
  });

  onBeforeUnmount(() => map?.remove());

  return {
    isLoading, trails, selectedTrail, activeLayer, selectTrail, clearSelection,
    highlightGroup, resetHoverHighlight, switchBaseLayer, zoomIn, zoomOut, locateUser,
    elevationHover, clearElevationHover,
  };
};
