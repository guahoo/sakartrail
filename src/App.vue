<script setup lang="ts">
import 'leaflet/dist/leaflet.css';
import OSMMap from './components/OSMmap.vue';
</script>
function loggingStart() {
  console.log('Trail map component mounted');
}
loggingStart();

<template>
  <OSMMap />
</template>
