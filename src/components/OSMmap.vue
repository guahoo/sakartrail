<template>
  <div class="map-container">

    <div id="map"></div>
  </div>
</template>

<script lang="ts">
import { defineComponent, onMounted, ref } from 'vue';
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
    coordinates: [number, number][]; // [lon, lat] из GeoJSON
  };
  properties: TrackProperties;
}

interface TracksGeoJSON {
  type: 'FeatureCollection';
  features: TrackFeature[];
}

export default defineComponent({
  name: 'OSMMap',
  setup() {
    const isLoading = ref(true);
    // Учитывает base: '/sakartrailo/' из vite.config.ts
    const baseUrl = import.meta.env.BASE_URL;

    const fetchTracks = async (): Promise<TrackFeature[]> => {
      try {
        isLoading.value = true;
        const response = await fetch(`${baseUrl}data/tracks.geojson`);

        if (!response.ok) {
          throw new Error(`Failed to fetch tracks: ${response.status}`);
        }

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

      // preferCanvas: true ускоряет отрисовку 1000+ линий и хитбоксов в разы
      const map = L.map(mapContainer, { preferCanvas: true }).setView([41.6938, 44.8015], 12);

      L.tileLayer('https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}{r}.{ext}', {
        minZoom: 0,
        maxZoom: 20,
        attribution:
          '© <a href="https://www.stadiamaps.com/" target="_blank">Stadia Maps</a> © <a href="https://openmaptiles.org/" target="_blank">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        ext: 'png',
      } as L.TileLayerOptions).addTo(map);

      if (features.length === 0) return;

      const groupPolylines = new Map<number, L.Polyline[]>();
      const groupTrackPoints = new Map<number, { name: string; points: [number, number][] }[]>();

      const labelIcons = {
        yellow: `<img src="${baseUrl}yellow_marker.svg" width="16" style="margin-left: 4px;">`,
        red: `<img src="${baseUrl}red_marker.svg" width="16" style="margin-left: 4px;">`,
        blue: `<img src="${baseUrl}blue_marker.svg" width="16" style="margin-left: 4px;">`,
      };

      const initialWeight = 3;
      const highlightWeight = initialWeight * 2;

      features.forEach((feature) => {
        const coords = feature.geometry?.coordinates;
        if (!coords || coords.length < 2) return;

        // GeoJSON хранит [lon, lat], Leaflet ждёт [lat, lon]
        const trackPoints: [number, number][] = coords.map(([lon, lat]) => [lat, lon]);
        const props = feature.properties;
        const groupId = props.groupId;

        if (!groupTrackPoints.has(groupId)) {
          groupTrackPoints.set(groupId, []);
        }
        groupTrackPoints.get(groupId)!.push({
          name: props.name,
          points: trackPoints,
        });

        const label = props.label?.toLowerCase() || '';
        let icon = '';
        if (label.includes('yellow')) {
          icon = labelIcons.yellow;
        } else if (label.includes('red')) {
          icon = labelIcons.red;
        } else if (label.includes('blue')) {
          icon = labelIcons.blue;
        }

        const visiblePolyline = L.polyline(trackPoints, {
          color: props.color || '#e63946',
          weight: initialWeight,
          lineCap: 'round',
        }).addTo(map);

        const invisibleHitboxPolyline = L.polyline(trackPoints, {
          color: '#000',
          weight: 20,
          opacity: 0,
          interactive: true,
        }).addTo(map);

        if (!groupPolylines.has(groupId)) {
          groupPolylines.set(groupId, []);
        }
        groupPolylines.get(groupId)!.push(visiblePolyline);

        const btnId = `download-gpx-${props.id}`;
        const popupContent = `
          <span style="font-weight: bold;">${props.name || 'No Name'}</span><br>
          ${props.description ? `<i>${props.description}</i><br>` : ''}
          Distance: ${props.distance ? props.distance.toFixed(2) : 'N/A'} km<br>
          ${
            icon
              ? `<span style="display: flex; align-items: center; margin: 4px 0;">
                  <span>Marked by:</span>
                  ${icon}
                </span>`
              : ''
          }
          <button id="${btnId}" style="margin-top: 6px; cursor: pointer;">Download GPX</button>
        `;

        visiblePolyline.bindPopup(popupContent);

        visiblePolyline.on('popupopen', () => {
          groupPolylines.get(groupId)?.forEach((poly) => {
            poly.setStyle({ weight: highlightWeight });
            poly.bringToFront();
          });

          const btn = document.getElementById(btnId);
          btn?.addEventListener(
            'click',
            () => {
              const groupTracks = groupTrackPoints.get(groupId);
              if (groupTracks) {
                downloadGpxGroup(props.name, groupTracks);
              }
            },
            { once: true }
          );
        });

        visiblePolyline.on('popupclose', () => {
          groupPolylines.get(groupId)?.forEach((poly) => {
            poly.setStyle({ weight: initialWeight });
            poly.bringToBack();
          });
        });

        invisibleHitboxPolyline.on('click', () => {
          visiblePolyline.openPopup();
        });
      });
    });

    return { isLoading, baseUrl };
  },
});

function downloadGpxGroup(trackName: string, tracks: { name: string; points: [number, number][] }[]) {
  const gpxHeader = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Sakartrailo" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>${trackName}</name>`;

  const gpxSegments = tracks
    .map(
      (track) =>
        `<trkseg>
${track.points.map(([lat, lon]) => `<trkpt lat="${lat}" lon="${lon}"></trkpt>`).join('\n')}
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
  width: 100vw;
  height: 100vh;
}

#map {
  width: 100%;
  height: 100%;
}
</style>

<style scoped>
#loading-indicator {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
  flex-direction: column;
}

#loading-indicator img {
  width: 300px;
  height: 300px;
}

#loading-indicator p {
  font-size: 30px;
  color: #d0d0d0;
  margin-top: 20px;
  white-space: nowrap;
}

@media (max-width: 768px) {
  #loading-indicator p {
    font-size: 24px;
  }
}

@media (max-width: 480px) {
  #loading-indicator p {
    font-size: 18px;
  }
}
</style>