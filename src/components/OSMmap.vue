<script setup lang="ts">
import { computed, ref } from 'vue';
import 'leaflet/dist/leaflet.css';
import './osm-map.css';
import { useTrailMap } from '../composables/useTrailMap';
import type { GroupedTrail } from '../types/trails';
import { downloadGpxGroup, estimateTime } from '../utils/trails';
import TrailList from './TrailList.vue';
import TrailDetail from './TrailDetail.vue';
import MapControls from './MapControls.vue';

const baseUrl = import.meta.env.BASE_URL;
const isSidebarCollapsed = ref(false);
const {
  isLoading, trails, selectedTrail, activeLayer, selectTrail, clearSelection,
  highlightGroup, resetHoverHighlight, switchBaseLayer, zoomIn, zoomOut, locateUser,
  elevationHover, clearElevationHover,
} = useTrailMap(() => {
  isSidebarCollapsed.value = false;
});

const searchQuery = ref('');
const distanceFilter = ref<'all' | 'short' | 'medium' | 'long'>('all');
const markerFilter = ref<'all' | 'yellow' | 'red' | 'blue'>('all');
const copiedShare = ref(false);
const detailViewRef = ref<InstanceType<typeof TrailDetail> | null>(null);
const dragOffsetY = ref(0);
let touchStartY = 0;
let canDragSheet = false;



const distanceFilters = [
  { value: 'all', label: 'All distances' }, { value: 'short', label: '< 5 km' },
  { value: 'medium', label: '5–15 km' }, { value: 'long', label: '> 15 km' },
] as const;
const markerFilters = [
  { value: 'all', label: 'All marks', dot: '' }, { value: 'yellow', label: 'Yellow', dot: '#eab308' },
  { value: 'red', label: 'Red', dot: '#ef4444' }, { value: 'blue', label: 'Blue', dot: '#3b82f6' },
] as const;

const filteredTrails = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return trails.value.filter((trail) => {
    if (query && !`${trail.name} ${trail.description}`.toLowerCase().includes(query)) return false;
    if (distanceFilter.value === 'short' && trail.distance >= 5) return false;
    if (distanceFilter.value === 'medium' && (trail.distance < 5 || trail.distance > 15)) return false;
    if (distanceFilter.value === 'long' && trail.distance <= 15) return false;
    if (markerFilter.value !== 'all' && trail.markerKey !== markerFilter.value) return false;
    return true;
  });
});

const resetFilters = () => {
  searchQuery.value = '';
  distanceFilter.value = 'all';
  markerFilter.value = 'all';
};

const hoverPoint = ref<{ svgX: number; svgY: number; distKm: number; ele: number } | null>(null);
const onElevationHover = (ratio: number) => {
  const point = elevationHover(ratio);
  const trail = selectedTrail.value;
  if (!point || !trail) return;
  const profile = trail.elevationProfile;
  const minElevation = trail.minEle ?? 0;
  const maxElevation = trail.maxEle ?? 1;
  const elevationSpan = Math.max(10, maxElevation - minElevation);
  const maxDistance = profile.at(-1)?.distKm || 1;
  hoverPoint.value = {
    svgX: (point.distKm / maxDistance) * 320,
    svgY: 82 - ((point.ele - minElevation) / elevationSpan) * 70,
    distKm: point.distKm,
    ele: point.ele,
  };
};
const onElevationLeave = () => {
  hoverPoint.value = null;
  clearElevationHover();
};

const downloadSelectedGpx = () => {
  if (selectedTrail.value) downloadGpxGroup(selectedTrail.value.name, selectedTrail.value.segments);
};

const shareTrail = async (groupId: number) => {
  const url = new URL(window.location.href);
  url.searchParams.set('trail', String(groupId));
  try {
    await navigator.clipboard.writeText(url.toString());
    copiedShare.value = true;
    window.setTimeout(() => { copiedShare.value = false; }, 2000);
  } catch {
    window.prompt('Copy trail link:', url.toString());
  }
};

const onSheetTouchStart = (event: TouchEvent) => {
  if (window.innerWidth > 768 || !selectedTrail.value) return;
  const target = event.target as HTMLElement;
  const isHandle = Boolean(target.closest('.sheet-handle, .detail-topbar'));
  if (isHandle) {
    touchStartY = event.touches[0].clientY;
    canDragSheet = true;
  }
};
const onSheetTouchMove = (event: TouchEvent) => {
  if (!canDragSheet) return;
  const delta = event.touches[0].clientY - touchStartY;
  if (delta > 0) {
    if (event.cancelable) event.preventDefault();
    dragOffsetY.value = delta;
  } else dragOffsetY.value = 0;
};
const onSheetTouchEnd = () => {
  if (!canDragSheet) return;
  canDragSheet = false;
  if (dragOffsetY.value > 60) clearSelection();
  dragOffsetY.value = 0;
};
</script>

<template>
  <div class="map-container">
    <div id="map" :class="`layer-${activeLayer}`"></div>
    <div v-if="isLoading" class="loading-pill"><span class="spinner"></span><span>Loading trails...</span></div>
    <button v-if="isSidebarCollapsed" class="sidebar-toggle-btn" @click="isSidebarCollapsed = false"
      :aria-label="`Show trails (${filteredTrails.length})`">
      Show trails ({{ filteredTrails.length }})
    </button>

    <aside class="sidebar" :class="{ collapsed: isSidebarCollapsed }"
      :style="dragOffsetY > 0 ? { transform: `translateY(${dragOffsetY}px)`, transition: 'none' } : undefined"
      @touchstart="onSheetTouchStart" @touchmove="onSheetTouchMove" @touchend="onSheetTouchEnd" @touchcancel="onSheetTouchEnd">
      <div class="sheet-handle">
        <span aria-hidden="true"></span>
        <button class="sheet-collapse-btn" type="button" aria-label="Hide trails"
          @click="isSidebarCollapsed = true">
          <img :src="`${baseUrl}sheet_collapse.png`" alt="" />
        </button>
      </div>
      <TrailList v-if="!selectedTrail" :trails="filteredTrails" :is-loading="isLoading"
        @select="selectTrail" @highlight="highlightGroup" @reset-highlight="resetHoverHighlight" @reset-filters="resetFilters">
        <template #filters>
          <div class="search-box">
            <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
            </svg>
            <input v-model="searchQuery" type="text" class="search-input" placeholder="Search trails or areas..." />
            <button v-if="searchQuery" class="clear-btn" @click="searchQuery = ''" aria-label="Clear search">×</button>
          </div>
          <div class="filters-row">
            <button v-for="distance in distanceFilters" :key="distance.value" class="filter-chip"
              :class="{ active: distanceFilter === distance.value }" @click="distanceFilter = distance.value">{{ distance.label }}</button>
          </div>
          <div class="filters-row">
            <button v-for="marker in markerFilters" :key="marker.value" class="filter-chip"
              :class="{ active: markerFilter === marker.value }" @click="markerFilter = marker.value">
              <span v-if="marker.dot" class="marker-dot" :style="{ background: marker.dot }"></span>{{ marker.label }}
            </button>
          </div>
        </template>
        <template #trail-meta="{ trail }">
          <span>{{ trail.distance.toFixed(2) }} km</span>
          <span v-if="trail.elevationGain !== null">↑ {{ trail.elevationGain }} m</span>
          <span>~{{ estimateTime(trail.distance, trail.elevationGain) }}</span>
        </template>
      </TrailList>
      <TrailDetail v-else ref="detailViewRef" :trail="selectedTrail" :hover-point="hoverPoint" :copied-share="copiedShare"
        @back="clearSelection" @download="downloadSelectedGpx" @share="shareTrail(selectedTrail.groupId)"
        @elevation-hover="onElevationHover" @elevation-leave="onElevationLeave" />
    </aside>

    <MapControls :active-layer="activeLayer" @switch-layer="switchBaseLayer"
      @locate="locateUser" @zoom-in="zoomIn" @zoom-out="zoomOut" />
  </div>
</template>
