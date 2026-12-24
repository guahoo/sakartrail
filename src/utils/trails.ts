import type { ElevationSample, MarkerKey } from '../types/trails';

export const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const earthRadiusKm = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const downsample = <T>(items: T[], maxLength: number): T[] => {
  if (items.length <= maxLength) return items;
  const step = (items.length - 1) / (maxLength - 1);
  return Array.from({ length: maxLength }, (_, index) => items[Math.round(index * step)]);
};

export const markerFromLabel = (label: string, baseUrl: string): {
  markerKey: MarkerKey;
  markerLabel: string;
  markerIconUrl: string;
} => {
  const markerKey = (['yellow', 'red', 'blue'].find((key) => label.toLowerCase().startsWith(`${key}:`)) ??
    'none') as MarkerKey;
  if (markerKey === 'none') return { markerKey, markerLabel: '', markerIconUrl: '' };

  const markerLabel = label
    .split(':')
    .filter(Boolean)
    .map((part) => part.replaceAll('_', ' '))
    .join(' · ');

  return {
    markerKey,
    markerLabel,
    markerIconUrl: `${baseUrl}${markerKey}_marker.svg`,
  };
};

export const estimateTime = (distKm: number, gainM: number | null): string => {
  const hours = distKm / 2.5 + (gainM ? gainM / 600 : 0);
  const totalMinutes = Math.max(15, Math.round((hours * 60) / 15) * 15);
  const hoursPart = Math.floor(totalMinutes / 60);
  const minutesPart = totalMinutes % 60;
  if (hoursPart === 0) return `${minutesPart}m`;
  return minutesPart === 0 ? `${hoursPart}h` : `${hoursPart}h ${minutesPart}m`;
};

export type DifficultyLevel = 'easy' | 'moderate' | 'hard';

export const getDifficulty = (
  distKm: number,
  gainM: number | null
): DifficultyLevel => {
  const safeDist = Math.max(0, distKm);
  const safeGain = gainM !== null && gainM > 0 ? gainM : 0;

  if (safeDist > 20 || safeGain > 1000) {
    return 'hard';
  }

  if (safeDist >= 10 || safeGain >= 500) {
    return 'moderate';
  }

  return 'easy';
};


export const downloadGpxGroup = (
  trackName: string,
  tracks: { name: string; points: ([number, number] | [number, number, number])[] }[]
) => {
  const gpxHeader = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Sakartrail" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>${trackName}</name>`;
  const gpxSegments = tracks.map((track) => `<trkseg>
${track.points.map(([lat, lon, ele]) =>
  ele !== undefined
    ? `<trkpt lat="${lat}" lon="${lon}"><ele>${ele}</ele></trkpt>`
    : `<trkpt lat="${lat}" lon="${lon}"></trkpt>`
).join('\n')}
</trkseg>`).join('\n');
  const blob = new Blob([`${gpxHeader}\n${gpxSegments}\n</trk></gpx>`], { type: 'application/gpx+xml' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${trackName || 'track'}.gpx`;
  link.click();
  URL.revokeObjectURL(url);
};

export const elevationBounds = (profile: ElevationSample[]) => {
  if (!profile.length) return { minEle: null, maxEle: null };
  const elevations = profile.map((point) => point.ele);
  return { minEle: Math.min(...elevations), maxEle: Math.max(...elevations) };
};
