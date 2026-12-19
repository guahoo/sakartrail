<script setup lang="ts">
import type { GroupedTrail } from '../types/trails';

defineProps<{ trails: GroupedTrail[]; isLoading: boolean }>();

defineEmits<{
  select: [trail: GroupedTrail];
  highlight: [groupId: number];
  resetHighlight: [];
  resetFilters: [];
}>();
</script>

<template>
  <div class="sidebar-header">
    <div class="brand-row">
      <div>
        <h1 class="brand-title">Sakartrail</h1>
        <p class="brand-subtitle">Hiking & Trail Map of Georgia</p>
      </div>
      <span class="trail-count">{{ trails.length }} trails</span>
    </div>
    <slot name="filters" />
  </div>
  <div class="trail-list">
    <div v-if="trails.length === 0 && !isLoading" class="empty-state">
      <p>No trails match your filters.</p>
      <button class="secondary-btn" @click="$emit('resetFilters')">Reset filters</button>
    </div>
    <button
      v-for="trail in trails"
      :key="trail.groupId"
      class="trail-card"
      @mouseenter="$emit('highlight', trail.groupId)"
      @mouseleave="$emit('resetHighlight')"
      @click="$emit('select', trail)"
    >
      <div class="trail-card-top">
        <span class="trail-color-bar" :style="{ background: trail.color }"></span>
        <span class="trail-name">{{ trail.name }}</span>
        <img v-if="trail.markerIconUrl" :src="trail.markerIconUrl" :alt="trail.markerLabel" class="marker-svg" />
      </div>
      <div class="trail-card-meta">
        <slot name="trail-meta" :trail="trail" />
      </div>
    </button>
  </div>
</template>
