<script setup lang="ts">
import { computed, ref } from 'vue';
import type { GroupedTrail } from '../types/trails';
import { estimateTime, getDifficulty } from '../utils/trails';

const props = defineProps<{
  trail: GroupedTrail;
  hoverPoint: { svgX: number; svgY: number; distKm: number; ele: number } | null;
  copiedShare: boolean;
}>();

const emit = defineEmits<{ back: []; download: []; share: []; elevationHover: [ratio: number]; elevationLeave: [] }>();

const elevationLinePath = computed(() => {
  const points = props.trail.elevationProfile;
  if (points.length < 2) return '';
  const minElevation = props.trail.minEle ?? 0;
  const maxElevation = props.trail.maxEle ?? 1;
  const elevationSpan = Math.max(10, maxElevation - minElevation);
  const maxDistance = points.at(-1)?.distKm || 1;
  return points.map((point, index) => {
    const x = (point.distKm / maxDistance) * 320;
    const y = 82 - ((point.ele - minElevation) / elevationSpan) * 70;
    return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
});

const elevationAreaPath = computed(() => elevationLinePath.value
  ? `${elevationLinePath.value} L 320 90 L 0 90 Z`
  : '');

const chart = ref<HTMLElement | null>(null);
const onMouseMove = (event: MouseEvent) => {
  if (!chart.value) return;
  const rect = chart.value.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  emit('elevationHover', ratio);
};
</script>

<template>
  <div class="detail-view">
    <div class="detail-topbar">
      <button class="back-btn" @click="$emit('back')">← All trails</button>
    </div>
    <h2 class="detail-title">{{ trail.name }}</h2>
    <p v-if="trail.description" class="detail-desc">{{ trail.description }}</p>
    <div class="kpi-grid" :class="{ 'three-cols': trail.elevationGain === null }">
      <div class="kpi-box"><span class="kpi-val">{{ trail.distance.toFixed(2) }} km</span><span class="kpi-lbl">Distance</span></div>
      <div v-if="trail.elevationGain !== null" class="kpi-box"><span class="kpi-val">↑ {{ trail.elevationGain }} m</span><span class="kpi-lbl">Elev. Gain</span></div>
      <div v-if="trail.elevationLoss !== null" class="kpi-box"><span class="kpi-val">↓ {{ Math.round(trail.elevationLoss) }} m</span><span class="kpi-lbl">Elev. Loss</span></div>
      <div class="kpi-box"><span class="kpi-val">~{{ estimateTime(trail.distance, trail.elevationGain) }}</span><span class="kpi-lbl">Est. Time</span></div>
      <div class="kpi-box"><span class="kpi-val">{{ getDifficulty(trail.distance, trail.elevationGain) }}</span><span class="kpi-lbl">Difficulty</span></div>
      <div v-if="trail.markerLabel" class="kpi-box marking-kpi">
        <span class="kpi-val marking-kpi-value">
          <img v-if="trail.markerIconUrl" :src="trail.markerIconUrl" :alt="trail.markerLabel" class="marker-svg" />
          {{ trail.markerLabel }}
        </span>
        <span class="kpi-lbl">Marking</span>
      </div>
    </div>

    <div v-if="trail.elevationProfile.length > 1" class="elevation-card">
      <div class="elevation-header">
        <span>Elevation Profile</span><span>{{ trail.minEle }} m – {{ trail.maxEle }} m</span>
      </div>
      <div ref="chart" class="elevation-chart-wrap"
        @mousemove="onMouseMove"
        @mouseleave="$emit('elevationLeave')">
        <svg viewBox="0 0 320 90" class="elevation-svg" preserveAspectRatio="none">
          <defs>
            <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#2563eb" stop-opacity="0.3" />
              <stop offset="100%" stop-color="#2563eb" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          <path :d="elevationAreaPath" fill="url(#elevFill)" />
          <path :d="elevationLinePath" fill="none" stroke="#2563eb" stroke-width="2" />
          <line v-if="hoverPoint" :x1="hoverPoint.svgX" y1="0" :x2="hoverPoint.svgX" y2="90" stroke="#2563eb" stroke-dasharray="3 3" />
          <circle v-if="hoverPoint" :cx="hoverPoint.svgX" :cy="hoverPoint.svgY" r="4" fill="#2563eb" stroke="#ffffff" stroke-width="1.5" />
        </svg>
        <div v-if="hoverPoint" class="elevation-tooltip">{{ hoverPoint.distKm.toFixed(1) }} km · {{ Math.round(hoverPoint.ele) }} m</div>
      </div>
    </div>

    <div class="detail-actions">
      <button class="primary-btn" @click="$emit('download')">Download GPX</button>
      <button class="secondary-btn" @click="$emit('share')">{{ copiedShare ? 'Copied!' : 'Share' }}</button>
    </div>
    <a v-if="trail.startPoint" class="maps-link"
      :href="`https://www.google.com/maps/search/?api=1&query=${trail.startPoint[0]},${trail.startPoint[1]}`"
      target="_blank" rel="noopener noreferrer">Open trailhead in Google Maps ↗</a>
  </div>
</template>
