<script setup lang="ts">
import type { LayerId } from '../types/trails';

defineProps<{ activeLayer: LayerId }>();
defineEmits<{
  switchLayer: [id: LayerId];
  locate: [];
  zoomIn: [];
  zoomOut: [];
}>();

const layers: { id: LayerId; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'topo', label: 'Topo' },
  { id: 'satellite', label: 'Satellite' },
];
</script>

<template>
  <div class="map-controls-top">
    <div class="layer-switcher">
      <button
        v-for="layer in layers"
        :key="layer.id"
        class="layer-btn"
        :class="{ active: activeLayer === layer.id }"
        @click="$emit('switchLayer', layer.id)"
      >
        {{ layer.label }}
      </button>
    </div>
  </div>
  <div class="map-controls-bottom">
    <button class="control-btn" @click="$emit('locate')" title="My location" aria-label="My location">◎</button>
    <div class="zoom-stack">
      <button class="control-btn" @click="$emit('zoomIn')" title="Zoom in" aria-label="Zoom in">+</button>
      <div class="control-divider"></div>
      <button class="control-btn" @click="$emit('zoomOut')" title="Zoom out" aria-label="Zoom out">−</button>
    </div>
  </div>
</template>
