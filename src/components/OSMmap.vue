<template>
  <div class="map-container">
   <div id="map" :class="`layer-${activeLayer}`"></div>

    <!-- Loading Overlay -->
    <div v-if="isLoading" class="loading-pill">
      <span class="spinner"></span>
      <span>Loading trails...</span>
    </div>

    <!-- Mobile Sheet Toggle -->
    <button
      class="mobile-toggle-btn"
      @click="isSidebarCollapsed = !isSidebarCollapsed"
      :aria-label="isSidebarCollapsed ? 'Show trails' : 'Hide trails'"
    >
      {{ isSidebarCollapsed ? `Show trails (${filteredTrails.length})` : 'Show map' }}
    </button>

    <!-- Floating Sidebar -->
    <aside
      class="sidebar"
      :class="{ collapsed: isSidebarCollapsed }"
      :style="dragOffsetY > 0 ? { transform: `translateY(${dragOffsetY}px)`, transition: 'none' } : undefined"
      @touchstart="onSheetTouchStart"
      @touchmove="onSheetTouchMove"
      @touchend="onSheetTouchEnd"
      @touchcancel="onSheetTouchEnd"
    >
      <div class="sheet-handle" aria-hidden="true"><span></span></div>

      <!-- LIST MODE -->
      <template v-if="!selectedTrail">
        <div class="sidebar-header">
          <div class="brand-row">
            <div>
              <h1 class="brand-title">Sakartrail</h1>
              <p class="brand-subtitle">Hiking & Trail Map of Georgia</p>
            </div>
            <span class="trail-count">{{ filteredTrails.length }} trails</span>
          </div>

          <div class="search-box">
            <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              class="search-input"
              placeholder="Search trails or areas..."
            />
            <button v-if="searchQuery" class="clear-btn" @click="searchQuery = ''" aria-label="Clear search">
              ×
            </button>
          </div>

          <!-- Distance & Marker Filters -->
          <div class="filters-row">
            <button
              v-for="dist in distanceFilters"
              :key="dist.value"
              class="filter-chip"
              :class="{ active: distanceFilter === dist.value }"
              @click="distanceFilter = dist.value"
            >
              {{ dist.label }}
            </button>
          </div>
          <div class="filters-row">
            <button
              v-for="mark in markerFilters"
              :key="mark.value"
              class="filter-chip"
              :class="{ active: markerFilter === mark.value }"
              @click="markerFilter = mark.value"
            >
              <span v-if="mark.dot" class="marker-dot" :style="{ background: mark.dot }"></span>
              {{ mark.label }}
            </button>
          </div>
        </div>

        <div class="trail-list">
          <div v-if="filteredTrails.length === 0 && !isLoading" class="empty-state">
            <p>No trails match your filters.</p>
            <button class="secondary-btn" @click="resetFilters">Reset filters</button>
          </div>

          <button
            v-for="trail in filteredTrails"
            :key="trail.groupId"
            class="trail-card"
            @mouseenter="highlightGroup(trail.groupId)"
            @mouseleave="resetHoverHighlight()"
            @click="selectTrail(trail)"
          >
            <div class="trail-card-top">
              <span class="trail-color-bar" :style="{ background: trail.color }"></span>
              <span class="trail-name">{{ trail.name }}</span>
              <img
                v-if="trail.markerIconUrl"
                :src="trail.markerIconUrl"
                :alt="trail.markerLabel"
                class="marker-svg"
              />
            </div>
            <div class="trail-card-meta">
              <span>{{ trail.distance.toFixed(2) }} km</span>
              <span v-if="trail.elevationGain !== null">↑ {{ trail.elevationGain }} m</span>
              <span>~{{ estimateTime(trail.distance, trail.elevationGain) }}</span>
            </div>
          </button>
        </div>
      </template>

      <!-- DETAIL MODE -->
      <template v-else>
        <div ref="detailViewRef" class="detail-view">
          <div class="detail-topbar">
            <button class="back-btn" @click="clearSelection">← All trails</button>
            <span v-if="selectedTrail.markerLabel" class="marking-badge">
              <img
                v-if="selectedTrail.markerIconUrl"
                :src="selectedTrail.markerIconUrl"
                :alt="selectedTrail.markerLabel"
                class="marker-svg"
              />
              {{ selectedTrail.markerLabel }}
            </span>
          </div>

          <h2 class="detail-title">{{ selectedTrail.name }}</h2>
          <p v-if="selectedTrail.description" class="detail-desc">
            {{ selectedTrail.description }}
          </p>

          <div class="kpi-grid" :class="{ 'three-cols': selectedTrail.elevationGain === null }">
            <div class="kpi-box">
              <span class="kpi-val">{{ selectedTrail.distance.toFixed(2) }} km</span>
              <span class="kpi-lbl">Distance</span>
            </div>
            <div v-if="selectedTrail.elevationGain !== null" class="kpi-box">
              <span class="kpi-val">↑ {{ selectedTrail.elevationGain }} m</span>
              <span class="kpi-lbl">Elev. Gain</span>
            </div>
            <div class="kpi-box">
              <span class="kpi-val">~{{ estimateTime(selectedTrail.distance, selectedTrail.elevationGain) }}</span>
              <span class="kpi-lbl">Est. Time</span>
            </div>
            <div class="kpi-box">
              <span class="kpi-val">{{ getDifficulty(selectedTrail.distance, selectedTrail.elevationGain) }}</span>
              <span class="kpi-lbl">Difficulty</span>
            </div>
          </div>

          <!-- Elevation Profile (shown when GeoJSON contains 3D [lon, lat, ele] coords) -->
          <div v-if="selectedTrail.elevationProfile.length > 1" class="elevation-card">
            <div class="elevation-header">
              <span>Elevation Profile</span>
              <span>
                {{ selectedTrail.minEle }} m – {{ selectedTrail.maxEle }} m
              </span>
            </div>
            <div
              class="elevation-chart-wrap"
              @mousemove="onElevationHover"
              @mouseleave="onElevationLeave"
            >
              <svg viewBox="0 0 320 90" class="elevation-svg" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#2563eb" stop-opacity="0.3" />
                    <stop offset="100%" stop-color="#2563eb" stop-opacity="0.02" />
                  </linearGradient>
                </defs>
                <path :d="elevationAreaPath" fill="url(#elevFill)" />
                <path :d="elevationLinePath" fill="none" stroke="#2563eb" stroke-width="2" />
                <line
                  v-if="hoverPoint"
                  :x1="hoverPoint.svgX"
                  y1="0"
                  :x2="hoverPoint.svgX"
                  y2="90"
                  stroke="#2563eb"
                  stroke-dasharray="3 3"
                  stroke-width="1"
                />
                <circle
                  v-if="hoverPoint"
                  :cx="hoverPoint.svgX"
                  :cy="hoverPoint.svgY"
                  r="4"
                  fill="#2563eb"
                  stroke="#ffffff"
                  stroke-width="1.5"
                />
              </svg>
              <div v-if="hoverPoint" class="elevation-tooltip">
                {{ hoverPoint.distKm.toFixed(1) }} km · {{ Math.round(hoverPoint.ele) }} m
              </div>
            </div>
          </div>

          <div class="detail-actions">
            <button class="primary-btn" @click="downloadSelectedGpx">
              Download GPX
            </button>
            <button class="secondary-btn" @click="shareTrail(selectedTrail.groupId)">
              {{ copiedShare ? 'Copied!' : 'Share' }}
            </button>
          </div>

          <a
            v-if="selectedTrail.startPoint"
            class="maps-link"
            :href="`https://www.google.com/maps/search/?api=1&query=${selectedTrail.startPoint[0]},${selectedTrail.startPoint[1]}`"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open trailhead in Google Maps ↗
          </a>
        </div>
      </template>
    </aside>

    <!-- Floating Map Controls (Top Right & Bottom Right) -->
    <div class="map-controls-top">
      <div class="layer-switcher">
        <button
          v-for="layer in mapLayers"
          :key="layer.id"
          class="layer-btn"
          :class="{ active: activeLayer === layer.id }"
          @click="switchBaseLayer(layer.id)"
        >
          {{ layer.label }}
        </button>
      </div>
    </div>

    <div class="map-controls-bottom">
      <button class="control-btn" @click="locateUser" title="My location" aria-label="My location">
        ◎
      </button>
      <div class="zoom-stack">
        <button class="control-btn" @click="zoomIn" title="Zoom in" aria-label="Zoom in">+</button>
        <div class="control-divider"></div>
        <button class="control-btn" @click="zoomOut" title="Zoom out" aria-label="Zoom out">−</button>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, onMounted, onBeforeUnmount, ref, computed } from 'vue';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-textpath';

interface TrackProperties {
  id: number;
  groupId: number;
  name: string;
  description: string;
  label: string;
  distance: number;
  color: string;
}

interface TrackFeature {
  type: 'Feature';
  id: number;
  geometry: {
    type: 'LineString';
    coordinates: ([number, number] | [number, number, number])[];
  };
  properties: TrackProperties;
}

interface TracksGeoJSON {
  type: 'FeatureCollection';
  features: TrackFeature[];
}

interface ElevationSample {
  distKm: number;
  ele: number;
  lat: number;
  lon: number;
}

interface GroupedTrail {
  groupId: number;
  name: string;
  description: string;
  distance: number;
  color: string;
  markerKey: 'yellow' | 'red' | 'blue' | 'none';
  markerLabel: string;
  markerIconUrl: string;
  segments: { name: string; points: ([number, number] | [number, number, number])[] }[];
  startPoint: [number, number] | null;
  elevationProfile: ElevationSample[];
  elevationGain: number | null;
  minEle: number | null;
  maxEle: number | null;
}

type LayerId = 'light' | 'topo' | 'satellite';

export default defineComponent({
  name: 'OSMMap',
  setup() {
    const isLoading = ref(true);
    const baseUrl = import.meta.env.BASE_URL;

    const trails = ref<GroupedTrail[]>([]);
    const selectedTrail = ref<GroupedTrail | null>(null);
    const searchQuery = ref('');
    const distanceFilter = ref<'all' | 'short' | 'medium' | 'long'>('all');
    const markerFilter = ref<'all' | 'yellow' | 'red' | 'blue'>('all');
    const isSidebarCollapsed = ref(false);
    const activeLayer = ref<LayerId>('light');
    const copiedShare = ref(false);

    const hoverPoint = ref<{
      svgX: number;
      svgY: number;
      distKm: number;
      ele: number;
    } | null>(null);

    let map: L.Map | null = null;
    let currentBaseLayer: L.TileLayer | null = null;
    let userLocationMarker: L.CircleMarker | null = null;
    let elevationHoverMarker: L.CircleMarker | null = null;

    const groupPolylines = new Map<number, L.Polyline[]>();

    const distanceFilters = [
      { value: 'all', label: 'All distances' },
      { value: 'short', label: '< 5 km' },
      { value: 'medium', label: '5–15 km' },
      { value: 'long', label: '> 15 km' },
    ] as const;

    const markerFilters = [
      { value: 'all', label: 'All marks', dot: '' },
      { value: 'yellow', label: 'Yellow', dot: '#eab308' },
      { value: 'red', label: 'Red', dot: '#ef4444' },
      { value: 'blue', label: 'Blue', dot: '#3b82f6' },
    ] as const;

    const mapLayers: { id: LayerId; label: string }[] = [
      { id: 'light', label: 'Light' },
      { id: 'topo', label: 'Topo' },
      { id: 'satellite', label: 'Satellite' },
    ];

    const createTileLayer = (id: LayerId): L.TileLayer => {
      if (id === 'topo') {
        return L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
          maxZoom: 17,
          attribution: '© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)',
        });
      }
      if (id === 'satellite') {
        return L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 19,
            attribution: '© Esri, Maxar, Earthstar Geographics',
          }
        );
      }
      return L.tileLayer('https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}{r}.{ext}', {
        minZoom: 0,
        maxZoom: 20,
        attribution:
          '© <a href="https://www.stadiamaps.com/" target="_blank">Stadia Maps</a> © <a href="https://openmaptiles.org/" target="_blank">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        ext: 'png',
      } as L.TileLayerOptions);
    };

    const detailViewRef = ref<HTMLElement | null>(null);
    const dragOffsetY = ref(0);
    let touchStartY = 0;
    let canDragSheet = false;

    const onSheetTouchStart = (e: TouchEvent) => {
      if (window.innerWidth > 768 || !selectedTrail.value) return;
      const target = e.target as HTMLElement;
      const isHandle = Boolean(target.closest('.sheet-handle, .detail-topbar'));
      const isScrolledToTop = (detailViewRef.value?.scrollTop ?? 0) <= 0;

      if (isHandle || isScrolledToTop) {
        touchStartY = e.touches[0].clientY;
        canDragSheet = true;
      }
    };

    const onSheetTouchMove = (e: TouchEvent) => {
      if (!canDragSheet) return;
      const delta = e.touches[0].clientY - touchStartY;
      if (delta > 0) {
        if (e.cancelable) e.preventDefault();
        dragOffsetY.value = delta;
      } else {
        dragOffsetY.value = 0;
      }
    };

    const onSheetTouchEnd = () => {
      if (!canDragSheet) return;
      canDragSheet = false;
      if (dragOffsetY.value > 60) {
        clearSelection();
      }
      dragOffsetY.value = 0;
    };

    const switchBaseLayer = (id: LayerId) => {
      if (!map || activeLayer.value === id) return;
      if (currentBaseLayer) {
        map.removeLayer(currentBaseLayer);
      }
      currentBaseLayer = createTileLayer(id).addTo(map);
      currentBaseLayer.bringToBack();
      activeLayer.value = id;
    };

    const filteredTrails = computed(() => {
      const q = searchQuery.value.trim().toLowerCase();
      return trails.value.filter((t) => {
        if (q) {
          const hay = `${t.name} ${t.description}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (distanceFilter.value === 'short' && t.distance >= 5) return false;
        if (distanceFilter.value === 'medium' && (t.distance < 5 || t.distance > 15)) return false;
        if (distanceFilter.value === 'long' && t.distance <= 15) return false;
        if (markerFilter.value !== 'all' && t.markerKey !== markerFilter.value) return false;
        return true;
      });
    });

    const resetFilters = () => {
      searchQuery.value = '';
      distanceFilter.value = 'all';
      markerFilter.value = 'all';
    };

    const applyMapStyles = (activeGroupId: number | null) => {
      groupPolylines.forEach((polys, gId) => {
        const isActive = activeGroupId === gId;
        const isDimmed = activeGroupId !== null && !isActive;
        polys.forEach((poly) => {
          poly.setStyle({
            weight: isActive ? 6 : isDimmed ? 2.5 : 3.5,
            opacity: isDimmed ? 0.3 : 0.95,
          });
          if (isActive) {
            poly.bringToFront();
          }
        });
      });
    };

    const highlightGroup = (groupId: number) => {
      if (selectedTrail.value) return;
      applyMapStyles(groupId);
    };

    const resetHoverHighlight = () => {
      if (selectedTrail.value) return;
      applyMapStyles(null);
    };

    const selectTrail = (trail: GroupedTrail) => {
      selectedTrail.value = trail;
      applyMapStyles(trail.groupId);

      const polys = groupPolylines.get(trail.groupId);
      if (map && polys && polys.length > 0) {
        const bounds = L.featureGroup(polys).getBounds();
        map.fitBounds(bounds, {
          paddingTopLeft: window.innerWidth > 768 ? [400, 48] : [24, 24],
          paddingBottomRight: window.innerWidth > 768 ? [48, 48] : [24, 300],
          maxZoom: 15,
        });
      }

      const url = new URL(window.location.href);
      url.searchParams.set('trail', String(trail.groupId));
      window.history.replaceState({}, '', url.toString());
    };

    const clearSelection = () => {
      selectedTrail.value = null;
      hoverPoint.value = null;
      if (elevationHoverMarker && map) {
        map.removeLayer(elevationHoverMarker);
        elevationHoverMarker = null;
      }
      applyMapStyles(null);

      const url = new URL(window.location.href);
      url.searchParams.delete('trail');
      window.history.replaceState({}, '', url.toString());
    };

    const estimateTime = (distKm: number, gainM: number | null): string => {
      const hours = distKm / 2.5 + (gainM ? gainM / 600 : 0);
      const totalMins = Math.max(15, Math.round((hours * 60) / 15) * 15);
      const h = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      if (h === 0) return `${m}m`;
      return m === 0 ? `${h}h` : `${h}h ${m}m`;
    };

    const getDifficulty = (distKm: number, gainM: number | null): string => {
      const score = distKm + (gainM ? gainM / 100 : 0);
      if (score < 8) return 'Easy';
      if (score < 18) return 'Moderate';
      return 'Hard';
    };

    // Elevation SVG paths
    const elevationLinePath = computed(() => {
      const pts = selectedTrail.value?.elevationProfile ?? [];
      if (pts.length < 2) return '';
      const minE = selectedTrail.value?.minEle ?? 0;
      const maxE = selectedTrail.value?.maxEle ?? 1;
      const spanE = Math.max(10, maxE - minE);
      const maxD = pts[pts.length - 1].distKm || 1;

      return pts
        .map((p, idx) => {
          const x = (p.distKm / maxD) * 320;
          const y = 82 - ((p.ele - minE) / spanE) * 70;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
    });

    const elevationAreaPath = computed(() => {
      if (!elevationLinePath.value) return '';
      return `${elevationLinePath.value} L 320 90 L 0 90 Z`;
    });

    const onElevationHover = (e: MouseEvent) => {
      const pts = selectedTrail.value?.elevationProfile ?? [];
      if (pts.length < 2 || !map) return;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const maxD = pts[pts.length - 1].distKm || 1;
      const targetD = ratio * maxD;

      let closest = pts[0];
      let minDiff = Infinity;
      for (const p of pts) {
        const diff = Math.abs(p.distKm - targetD);
        if (diff < minDiff) {
          minDiff = diff;
          closest = p;
        }
      }

      const minE = selectedTrail.value?.minEle ?? 0;
      const maxE = selectedTrail.value?.maxEle ?? 1;
      const spanE = Math.max(10, maxE - minE);

      hoverPoint.value = {
        svgX: (closest.distKm / maxD) * 320,
        svgY: 82 - ((closest.ele - minE) / spanE) * 70,
        distKm: closest.distKm,
        ele: closest.ele,
      };

      if (!elevationHoverMarker) {
        elevationHoverMarker = L.circleMarker([closest.lat, closest.lon], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#2563eb',
          fillOpacity: 1,
        }).addTo(map);
      } else {
        elevationHoverMarker.setLatLng([closest.lat, closest.lon]);
      }
    };

    const onElevationLeave = () => {
      hoverPoint.value = null;
      if (elevationHoverMarker && map) {
        map.removeLayer(elevationHoverMarker);
        elevationHoverMarker = null;
      }
    };

    const downloadSelectedGpx = () => {
      if (!selectedTrail.value) return;
      downloadGpxGroup(selectedTrail.value.name, selectedTrail.value.segments);
    };

    const shareTrail = async (groupId: number) => {
      const url = new URL(window.location.href);
      url.searchParams.set('trail', String(groupId));
      try {
        await navigator.clipboard.writeText(url.toString());
        copiedShare.value = true;
        setTimeout(() => {
          copiedShare.value = false;
        }, 2000);
      } catch {
        window.prompt('Copy trail link:', url.toString());
      }
    };

    const zoomIn = () => map?.zoomIn();
    const zoomOut = () => map?.zoomOut();

    const locateUser = () => {
      if (!map || !navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition((pos) => {
        if (!map) return;
        const { latitude, longitude } = pos.coords;
        if (!userLocationMarker) {
          userLocationMarker = L.circleMarker([latitude, longitude], {
            radius: 7,
            color: '#ffffff',
            weight: 2.5,
            fillColor: '#2563eb',
            fillOpacity: 1,
          }).addTo(map);
        } else {
          userLocationMarker.setLatLng([latitude, longitude]);
        }
        map.setView([latitude, longitude], 14);
      });
    };

    const fetchTracks = async (): Promise<TrackFeature[]> => {
      try {
        isLoading.value = true;
        const response = await fetch(`${baseUrl}data/tracks.geojson`);
        if (!response.ok) throw new Error(`Failed to fetch tracks: ${response.status}`);
        const data = (await response.json()) as TracksGeoJSON;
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
      const mapContainer = document.getElementById('map');
      if (!mapContainer) return;

      map = L.map(mapContainer, {
        preferCanvas: true,
        zoomControl: false,
      }).setView([41.6938, 44.8015], 12);

      currentBaseLayer = createTileLayer('light').addTo(map);
      L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);

      if (features.length === 0) return;

      const groupedMap = new Map<number, GroupedTrail>();

      features.forEach((feature) => {
        const coords = feature.geometry?.coordinates;
        if (!coords || coords.length < 2) return;

        const props = feature.properties;
        const groupId = props.groupId;

        const trackPoints = coords.map((c) =>
          c.length >= 3 ? ([c[1], c[0], c[2]] as [number, number, number]) : ([c[1], c[0]] as [number, number])
        );
        const latLngPoints: [number, number][] = trackPoints.map(([lat, lon]) => [lat, lon]);

        const rawLabel = (props.label || '').toLowerCase();
        let markerKey: GroupedTrail['markerKey'] = 'none';
        let markerLabel = '';
        let markerIconUrl = '';

        if (rawLabel.includes('yellow')) {
          markerKey = 'yellow';
          markerLabel = 'Yellow marker';
          markerIconUrl = `${baseUrl}yellow_marker.svg`;
        } else if (rawLabel.includes('red')) {
          markerKey = 'red';
          markerLabel = 'Red marker';
          markerIconUrl = `${baseUrl}red_marker.svg`;
        } else if (rawLabel.includes('blue')) {
          markerKey = 'blue';
          markerLabel = 'Blue marker';
          markerIconUrl = `${baseUrl}blue_marker.svg`;
        }

        if (!groupedMap.has(groupId)) {
          groupedMap.set(groupId, {
            groupId,
            name: props.name || 'Unnamed Trail',
            description: props.description || '',
            distance: props.distance || 0,
            color: props.color || '#2563eb',
            markerKey,
            markerLabel,
            markerIconUrl,
            segments: [],
            startPoint: latLngPoints[0] ?? null,
            elevationProfile: [],
            elevationGain: null,
            minEle: null,
            maxEle: null,
          });
        }

        const trailGroup = groupedMap.get(groupId)!;
        trailGroup.segments.push({ name: props.name, points: trackPoints });
        if (!trailGroup.description && props.description) {
          trailGroup.description = props.description;
        }

        const visiblePolyline = L.polyline(latLngPoints, {
          color: trailGroup.color,
          weight: 3.5,
          opacity: 0.95,
          lineCap: 'round',
        }).addTo(map!);

        const hitbox = L.polyline(latLngPoints, {
          color: '#000',
          weight: 20,
          opacity: 0,
          interactive: true,
        }).addTo(map!);

        if (!groupPolylines.has(groupId)) {
          groupPolylines.set(groupId, []);
        }
        groupPolylines.get(groupId)!.push(visiblePolyline);

        hitbox.on('click', () => {
          const target = trails.value.find((t) => t.groupId === groupId);
          if (target) selectTrail(target);
        });
      });

      // Compute 3D elevation profile if coordinates include altitude
      groupedMap.forEach((trail) => {
        const allPts = trail.segments.flatMap((s) => s.points);
        const hasElevation = allPts.some((p) => p.length >= 3 && typeof p[2] === 'number');
        if (!hasElevation) return;

        let cumDist = 0;
        let gain = 0;
        let minEle = Infinity;
        let maxEle = -Infinity;
        const samples: ElevationSample[] = [];

        for (let i = 0; i < allPts.length; i++) {
          const pt = allPts[i];
          const ele = pt[2] ?? 0;
          if (i > 0) {
            const prev = allPts[i - 1];
            cumDist += haversineKm(prev[0], prev[1], pt[0], pt[1]);
            const diff = ele - (prev[2] ?? ele);
            if (diff > 1.5) gain += diff;
          }
          if (ele < minEle) minEle = ele;
          if (ele > maxEle) maxEle = ele;
          samples.push({ distKm: cumDist, ele, lat: pt[0], lon: pt[1] });
        }

        trail.elevationProfile = downsample(samples, 80);
        trail.elevationGain = Math.round(gain);
        trail.minEle = Math.round(minEle);
        trail.maxEle = Math.round(maxEle);
      });

      trails.value = Array.from(groupedMap.values());

      // Deep-link support (?trail=123)
      const trailParam = new URLSearchParams(window.location.search).get('trail');
      if (trailParam) {
        const matched = trails.value.find((t) => String(t.groupId) === trailParam);
        if (matched) selectTrail(matched);
      }
    });

    onBeforeUnmount(() => {
      map?.remove();
    });

    return {
      isLoading,
      trails,
      filteredTrails,
      selectedTrail,
      searchQuery,
      distanceFilter,
      markerFilter,
      distanceFilters,
      markerFilters,
      mapLayers,
      activeLayer,
      isSidebarCollapsed,
      copiedShare,
      hoverPoint,
      elevationLinePath,
      elevationAreaPath,
      detailViewRef,
      dragOffsetY,
      switchBaseLayer,
      resetFilters,
      highlightGroup,
      resetHoverHighlight,
      selectTrail,
      clearSelection,
      estimateTime,
      getDifficulty,
      onElevationHover,
      onElevationLeave,
      downloadSelectedGpx,
      shareTrail,
      zoomIn,
      zoomOut,
      locateUser,
      onSheetTouchStart,
      onSheetTouchMove,
      onSheetTouchEnd,
    };
  },
});

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function downsample<T>(arr: T[], maxLen: number): T[] {
  if (arr.length <= maxLen) return arr;
  const step = (arr.length - 1) / (maxLen - 1);
  return Array.from({ length: maxLen }, (_, i) => arr[Math.round(i * step)]);
}

function downloadGpxGroup(
  trackName: string,
  tracks: { name: string; points: ([number, number] | [number, number, number])[] }[]
) {
  const gpxHeader = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Sakartrail" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>${trackName}</name>`;

  const gpxSegments = tracks
    .map(
      (track) =>
        `<trkseg>
${track.points
  .map(([lat, lon, ele]) =>
    ele !== undefined
      ? `<trkpt lat="${lat}" lon="${lon}"><ele>${ele}</ele></trkpt>`
      : `<trkpt lat="${lat}" lon="${lon}"></trkpt>`
  )
  .join('\n')}
</trkseg>`
    )
    .join('\n');

  const gpxFooter = `</trk></gpx>`;
  const blob = new Blob([`${gpxHeader}\n${gpxSegments}\n${gpxFooter}`], {
    type: 'application/gpx+xml',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${trackName || 'track'}.gpx`;
  link.click();
  URL.revokeObjectURL(url);
}
</script>

<style>
.map-container {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

#map {
  width: 100%;
  height: 100%;
  background: #e9ecef;
}

.map-container .leaflet-container {
  font-family: inherit;
}
#map.layer-light .leaflet-tile-pane {
  filter: saturate(0.45) contrast(0.92) brightness(1.03);
  transition: filter 0.25s ease;
}

#map.layer-topo .leaflet-tile-pane {
  filter: saturate(0.75) contrast(0.95);
  transition: filter 0.25s ease;
}
</style>

<style scoped>
.loading-pill {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1200;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
  font-size: 13px;
  font-weight: 500;
  color: #1f2937;
}

.spinner {
  width: 14px;
  height: 14px;
  border: 2px solid #cbd5e1;
  border-top-color: #2563eb;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.sidebar {
  position: fixed;
  top: 16px;
  left: 16px;
  bottom: 16px;
  width: 360px;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(14px);
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.12);
  overflow: hidden;
  transition: transform 0.25s ease;
}

.sheet-handle {
  display: none;
}

.sidebar-header {
  padding: 16px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.brand-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.brand-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
}

.brand-subtitle {
  margin: 2px 0 0;
  font-size: 12px;
  color: #64748b;
}

.trail-count {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
  background: #f1f5f9;
  padding: 4px 10px;
  border-radius: 999px;
}

.search-box {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 12px;
  width: 15px;
  height: 15px;
  color: #64748b;
  pointer-events: none;
}

.search-input {
  width: 100%;
  padding: 9px 32px 9px 34px;
  border-radius: 12px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  font-size: 13px;
  color: #0f172a;
  outline: none;
}

.search-input:focus {
  border-color: #2563eb;
  background: #ffffff;
}

.clear-btn {
  position: absolute;
  right: 8px;
  border: none;
  background: transparent;
  font-size: 16px;
  color: #64748b;
  cursor: pointer;
}

.filters-row {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
}

.filters-row::-webkit-scrollbar {
  display: none;
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 12px;
  color: #475569;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.15s ease;
}

.filter-chip.active {
  background: #eff6ff;
  border-color: #2563eb;
  color: #1d4ed8;
  font-weight: 500;
}

.marker-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.trail-list {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.trail-card {
  width: 100%;
  text-align: left;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  cursor: pointer;
  transition: border-color 0.15s ease, transform 0.12s ease;
}

.trail-card:hover {
  border-color: #2563eb;
  transform: translateY(-1px);
}

.trail-card-top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.trail-color-bar {
  width: 4px;
  height: 16px;
  border-radius: 2px;
  flex-shrink: 0;
}

.trail-name {
  flex: 1;
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}

.marker-svg {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.trail-card-meta {
  margin-top: 6px;
  padding-left: 12px;
  display: flex;
  gap: 12px;
  font-size: 12px;
  color: #64748b;
}

.empty-state {
  text-align: center;
  padding: 32px 16px;
  font-size: 13px;
  color: #64748b;
}

/* Detail View */
.detail-view {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.detail-topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.back-btn {
  border: none;
  background: #f1f5f9;
  color: #334155;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.marking-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  font-size: 12px;
  color: #334155;
}

.detail-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
}

.detail-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: #475569;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.kpi-grid.three-cols {
  grid-template-columns: repeat(3, 1fr);
}

.kpi-box {
  padding: 10px 12px;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
}

.kpi-val {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
}

.kpi-lbl {
  font-size: 11px;
  color: #64748b;
  margin-top: 2px;
}

.elevation-card {
  padding: 12px;
  border-radius: 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.elevation-header {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #64748b;
  margin-bottom: 8px;
}

.elevation-chart-wrap {
  position: relative;
  height: 90px;
  cursor: crosshair;
}

.elevation-svg {
  width: 100%;
  height: 100%;
}

.elevation-tooltip {
  position: absolute;
  top: 0;
  right: 0;
  padding: 2px 8px;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  font-size: 11px;
  font-weight: 600;
  color: #1d4ed8;
}

.detail-actions {
  display: flex;
  gap: 8px;
}

.primary-btn {
  flex: 1;
  padding: 10px 14px;
  border: none;
  border-radius: 12px;
  background: #2563eb;
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.primary-btn:hover {
  background: #1d4ed8;
}

.secondary-btn {
  padding: 10px 14px;
  border: 1px solid #cbd5e1;
  border-radius: 12px;
  background: #ffffff;
  color: #334155;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.maps-link {
  font-size: 12px;
  color: #2563eb;
  text-decoration: none;
  text-align: center;
}

.maps-link:hover {
  text-decoration: underline;
}

/* Map Controls */
.map-controls-top {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 1000;
}

.layer-switcher {
  display: flex;
  padding: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.12);
}

.layer-btn {
  border: none;
  background: transparent;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  color: #475569;
  cursor: pointer;
}

.layer-btn.active {
  background: #0f172a;
  color: #ffffff;
}

.map-controls-bottom {
  position: fixed;
  right: 16px;
  bottom: 42px;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.zoom-stack {
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.12);
  overflow: hidden;
}

.control-btn {
  width: 36px;
  height: 36px;
  border: none;
  background: rgba(255, 255, 255, 0.92);
  font-size: 18px;
  color: #0f172a;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.12);
}

.zoom-stack .control-btn {
  border-radius: 0;
  box-shadow: none;
  background: transparent;
}

.control-divider {
  height: 1px;
  background: #e2e8f0;
}

.mobile-toggle-btn {
  display: none;
}

@media (max-width: 768px) {
  .sidebar {
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    max-height: 55vh;
    border-radius: 20px 20px 0 0;
  }

  .sidebar.collapsed {
    transform: translateY(100%);
  }

  .mobile-toggle-btn {
    display: block;
    position: fixed;
    left: 50%;
    bottom: 20px;
    transform: translateX(-50%);
    z-index: 1100;
    padding: 10px 18px;
    border-radius: 999px;
    border: none;
    background: #0f172a;
    color: #ffffff;
    font-size: 13px;
    font-weight: 600;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
    cursor: pointer;
  }

  .sheet-handle {
    display: flex;
    justify-content: center;
    padding: 10px 0 4px;
    flex-shrink: 0;
    touch-action: none;
  }

  .sheet-handle span {
    width: 36px;
    height: 4px;
    border-radius: 999px;
    background: #cbd5e1;
  }

  .detail-topbar {
    touch-action: none;
  }

  .detail-view {
    overscroll-behavior-y: contain;
  }
}
</style>